import ARCHETYPES from './data/heroes.json';
import { DISEASE_TOKENS, DISEASE_TOKEN_ORDER, FROSTBITE_TOKEN, RUNECHANT_TOKEN } from './data/tokens.js';
import { renderFabCard } from './cards.js';
import {
  addLog,
  clearHistory,
  cloneState,
  getHeroIntellect,
  getHeroLife,
  popHistory,
  pushHistory,
  setState,
  setupConfig,
  state,
} from './state.js';
import {
  closeGameOverModal,
  renderAll,
  renderChainArea,
  showGameOverModal,
  updateHeaderFormatBadge,
  updateUndoButton,
} from './render.js';

function saveUndoSnapshot() {
  pushHistory();
  updateUndoButton();
}

export function undoAction() {
  if (!popHistory()) return;
  updateUndoButton();
  renderAll();
}

export function buildAIDeck(archetypeId, format) {
  const pool = ARCHETYPES[archetypeId].cardPool;
  const deckSize = format === 'sage' ? 40 : 60;
  const deck = [];
  for (let i = 0; i < deckSize; i++) {
    const template = pool[i % pool.length];
    deck.push({
      uid: `card_${i}_${Math.random().toString(36).slice(2, 7)}`,
      ...template,
    });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function drawAICards(st, targetHandSize = st.ai?.intellect ?? 4) {
  while (st.ai.hand.length < targetHandSize) {
    if (st.ai.deck.length === 0) {
      if (st.ai.pitchZone.length === 0) break;
      st.ai.deck = [...st.ai.pitchZone];
      st.ai.pitchZone = [];
      for (let i = st.ai.deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [st.ai.deck[i], st.ai.deck[j]] = [st.ai.deck[j], st.ai.deck[i]];
      }
      st.ai.topDeckKnown = null;
      addLog(st, 'AI reshuffles pitched cards back into deck.', 'system');
    }
    st.ai.hand.push(st.ai.deck.pop());
    st.ai.topDeckKnown = null;
  }
}

export function startMatch() {
  const nameVal = document.getElementById('playerHeroInput').value.trim();
  setupConfig.playerName = nameVal || 'Your Hero';
  const arch = ARCHETYPES[setupConfig.archetypeId];
  const isSage = setupConfig.format === 'sage';
  const aiHeroTitle = isSage ? arch.youngName : arch.adultName;
  const aiStartingLife = getHeroLife(arch, setupConfig.format);
  const aiIntellect = getHeroIntellect(arch, setupConfig.format);

  clearHistory();
  updateUndoButton();
  updateHeaderFormatBadge();

  const initialState = {
    format: setupConfig.format,
    turnNumber: 1,
    isTurnZero: true,
    activeTurn: setupConfig.firstPlayer,
    awaitingPlayerTurnStart: false,
    aiTurnSummary: [],
    awaitingAITurnStart: false,
    playerEndSummary: [],
    gameOver: false,
    winner: null,
    player: {
      name: setupConfig.playerName,
      life: setupConfig.startingLife,
      maxLife: setupConfig.startingLife,
      ap: 1,
      pitch: 0,
      arsenal: false,
      intimidatedThisTurn: 0,
      frostbites: 0,
      bloodrots: 0,
      pendingAttack: null,
    },
    ai: {
      archetypeId: arch.id,
      name: aiHeroTitle,
      shortName: arch.shortName,
      heroArt: arch.heroArt,
      subtitle: arch.subtitle,
      life: aiStartingLife,
      maxLife: aiStartingLife,
      intellect: aiIntellect,
      deck: buildAIDeck(arch.id, setupConfig.format),
      hand: [],
      pitchZone: [],
      pitchedThisTurn: [],
      graveyard: [],
      banished: [],
      intimidated: [],
      arsenal: null,
      arsenalFaceUp: false,
      arsenalBonusPower: 0,
      arsenalBonusSources: [],
      arsenalDominate: false,
      arsenalLoadedFaceUpThisTurn: false,
      floatingPitch: 0,
      ap: 1,
      weaponUsedThisTurn: false,
      heroAbilityUsedThisTurn: false,
      crosswrapUsedThisTurn: false,
      topDeckKnown: null,
      castInstantThisTurn: false,
      equipment: cloneState(arch.equipment),
      revealedCards: [],
      tokens: {
        bloodrot: 0,
        frailty: 0,
        inertia: 0,
      },
      runechants: 0,
      playedNonAttackThisTurn: false,
      mordredTideBonus: 0,
      highOctaneActive: false,
      nextAttackBuff: null,
      nextWeaponBuff: null,
      pendingChainAttack: null,
      discardedSixThisTurn: false,
      turnHitTriggers: [],
    },
    attackForm: {
      power: 4,
      arcane: false,
      goAgain: false,
      dominate: false,
      overpower: false,
      onHit: false,
      onHitTokens: {
        bloodrot: false,
        frailty: false,
        inertia: false,
      },
    },
    chain: {
      active: false,
      linkNumber: 0,
      attacker: null,
      cardName: '',
      cardObj: null,
      attackPower: 0,
      frailtyPenalty: 0,
      fromArsenal: false,
      arcane: false,
      goAgain: false,
      goAgainOnHit: false,
      dominate: false,
      overpower: false,
      onHit: false,
      onHitDesc: '',
      onHitTokens: {
        bloodrot: false,
        frailty: false,
        inertia: false,
      },
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      aiAttackPhase: 'defend',
      aiAtkReactCards: [],
      aiAtkReactBonus: 0,
      playerAtkReactBonus: 0,
      playerBlockInput: 0,
      playerDefReactInput: 0,
    },
    logs: [],
  };

  setState(initialState);
  drawAICards(state, state.ai.intellect);
  const formatLabel = isSage
    ? `Silver Age (${setupConfig.startingLife} HP vs ${aiStartingLife} HP)`
    : `Classic Constructed (${setupConfig.startingLife} HP vs ${aiStartingLife} HP)`;
  addLog(state, `${formatLabel} match started: ${state.player.name} vs ${state.ai.name}.`, 'system');

  if (state.activeTurn === 'ai') {
    addLog(state, `${state.ai.name} won the opening roll and goes first (Turn 0)!`, 'ai');
    initiateAITurnLogic(state);
  } else {
    addLog(state, 'You go first (Turn 0)! Remember: both players draw up at the end of Turn 0.', 'player');
  }

  document.getElementById('setupScreen').classList.add('hidden');
  document.getElementById('gameScreen').classList.remove('hidden');
  document.getElementById('headerControls').classList.remove('hidden');

  renderAll();
}

export function confirmNewMatch() {
  document.getElementById('gameScreen').classList.add('hidden');
  document.getElementById('headerControls').classList.add('hidden');
  document.getElementById('setupScreen').classList.remove('hidden');
}

export function rematch() {
  closeGameOverModal();
  startMatch();
}

export function checkVictoryCondition() {
  if (state.gameOver) return;
  if (state.ai.life <= 0) {
    state.gameOver = true;
    state.winner = 'player';
    addLog(state, `🏆 ${state.ai.name} has been defeated! Victory!`, 'player');
    showGameOverModal(true);
  } else if (state.player.life <= 0) {
    state.gameOver = true;
    state.winner = 'ai';
    addLog(state, `💀 You have been reduced to 0 HP. ${state.ai.name} wins!`, 'ai');
    showGameOverModal(false);
  }
}

export function adjustLife(who, delta) {
  saveUndoSnapshot();
  state[who].life = Math.max(0, state[who].life + delta);
  const label = who === 'player' ? state.player.name : state.ai.name;
  addLog(state, `${label} life ${delta >= 0 ? '+' : ''}${delta} → ${state[who].life} HP.`, who);
  checkVictoryCondition();
  renderAll();
}

export function adjustPlayerStat(stat, delta) {
  saveUndoSnapshot();
  state.player[stat] = Math.max(0, state.player[stat] + delta);
  renderAll();
}

export function togglePlayerArsenal() {
  saveUndoSnapshot();
  state.player.arsenal = !state.player.arsenal;
  addLog(state, `Your Arsenal is now ${state.player.arsenal ? 'Occupied (face-down card)' : 'Empty'}.`, 'player');
  renderAll();
}

export function setAttackPower(val) {
  state.attackForm.power = Math.max(1, val);
  renderChainArea();
}

export function adjustAttackPower(delta) {
  state.attackForm.power = Math.max(1, state.attackForm.power + delta);
  renderChainArea();
}

export function toggleAttackKeyword(key) {
  state.attackForm[key] = !state.attackForm[key];
  renderChainArea();
}

export function toggleAttackOnHitToken(tokenKey) {
  if (!state.attackForm.onHitTokens) {
    state.attackForm.onHitTokens = { bloodrot: false, frailty: false, inertia: false };
  }
  state.attackForm.onHitTokens[tokenKey] = !state.attackForm.onHitTokens[tokenKey];
  if (state.attackForm.onHitTokens[tokenKey]) {
    state.attackForm.onHit = true;
  }
  renderChainArea();
}

export function closePeekDeckModal() {
  const dlg = document.getElementById('peekDeckModal');
  if (!dlg) return;
  try {
    if (typeof dlg.close === 'function' && dlg.open) {
      dlg.close();
    } else {
      dlg.removeAttribute('open');
    }
  } catch {
    dlg.removeAttribute('open');
  }
}

export function openPeekAIDeck() {
  if (!state) return;
  const dlg = document.getElementById('peekDeckModal');
  const slot = document.getElementById('peekDeckCardSlot');
  const actions = document.getElementById('peekDeckActions');
  const countBadge = document.getElementById('peekDeckCountBadge');
  if (!dlg || !slot || !actions) return;

  const deckLen = state.ai.deck.length;
  if (countBadge) {
    countBadge.textContent = `${deckLen} card${deckLen === 1 ? '' : 's'} in AI deck`;
  }

  if (deckLen === 0) {
    slot.innerHTML = `
      <div class="py-8 px-4 text-center rounded-xl bg-obsidian/70 border border-dashed border-slate-700 text-xs text-slate-400">
        ${state.ai.name}'s deck is currently empty.
      </div>
    `;
    actions.innerHTML = `
      <button type="button" onclick="closePeekDeckModal()"
        class="col-span-2 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-100 transition cursor-pointer">
        Close
      </button>
    `;
  } else {
    const topCard = state.ai.deck[deckLen - 1];
    slot.innerHTML = renderFabCard(topCard, 'full', {
      badgeText: 'TOP OF AI DECK',
      badgeColor: 'bg-sky-400 text-slate-950',
    });
    actions.innerHTML = `
      <button type="button" onclick="resolvePeekAIDeck('top')"
        class="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-100 transition cursor-pointer">
        ⬆️ Keep on Top
      </button>
      <button type="button" onclick="resolvePeekAIDeck('bottom')"
        class="py-2.5 px-3 rounded-xl bg-sky-700 hover:bg-sky-600 text-xs font-bold text-white shadow transition cursor-pointer">
        ⬇️ Put on Bottom
      </button>
      <button type="button" onclick="resolvePeekAIDeck('banish')"
        class="py-2.5 px-3 rounded-xl bg-gradient-to-r from-rose-700 to-orange-600 hover:from-rose-600 hover:to-orange-500 text-xs font-bold text-white shadow transition cursor-pointer">
        🔥 Banish Card
      </button>
      <button type="button" onclick="resolvePeekAIDeck('graveyard')"
        class="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-purple-500/50 text-xs font-bold text-purple-200 transition cursor-pointer">
        🪦 Put in Graveyard
      </button>
    `;
  }

  try {
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  } catch {
    dlg.setAttribute('open', '');
  }
}

export function resolvePeekAIDeck(action) {
  if (!state || state.ai.deck.length === 0) {
    closePeekDeckModal();
    return;
  }

  // Backward-compatible boolean handling just in case
  const mode = action === true ? 'bottom' : action === false ? 'top' : action;
  const topCard = state.ai.deck[state.ai.deck.length - 1];

  if (mode === 'bottom') {
    saveUndoSnapshot();
    const moved = state.ai.deck.pop();
    state.ai.deck.unshift(moved);
    state.ai.topDeckKnown = null;
    addLog(
      state,
      `👁️ Peeked at top of ${state.ai.name}'s deck (${moved.name}) and put it on the bottom.`,
      'player',
      moved,
    );
  } else if (mode === 'banish') {
    saveUndoSnapshot();
    const moved = state.ai.deck.pop();
    state.ai.topDeckKnown = null;
    if (!state.ai.banished) state.ai.banished = [];
    state.ai.banished.push(moved);
    addLog(
      state,
      `🔥 Banished top card of ${state.ai.name}'s deck: ${moved.name} (${state.ai.banished.length} banished).`,
      'player',
      moved,
    );
  } else if (mode === 'graveyard') {
    saveUndoSnapshot();
    const moved = state.ai.deck.pop();
    state.ai.topDeckKnown = null;
    if (!state.ai.graveyard) state.ai.graveyard = [];
    state.ai.graveyard.push(moved);
    addLog(
      state,
      `🪦 Sent top card of ${state.ai.name}'s deck to graveyard: ${moved.name} (${state.ai.graveyard.length} in GY).`,
      'player',
      moved,
    );
  } else {
    addLog(
      state,
      `👁️ Peeked at top of ${state.ai.name}'s deck (${topCard.name}) and left it on top.`,
      'player',
      topCard,
    );
  }

  closePeekDeckModal();
  renderAll();
}

export function forceAIHandToArsenal() {
  if (!state) return;
  if (state.ai.arsenal) {
    addLog(state, `📥 ${state.ai.name}'s Arsenal is already occupied — cannot put a card from hand into Arsenal.`, 'system');
    renderAll();
    return;
  }
  if (state.ai.hand.length === 0) {
    addLog(state, `📥 ${state.ai.name} has no cards in hand to put into Arsenal.`, 'system');
    renderAll();
    return;
  }

  saveUndoSnapshot();

  // AI chooses its best non-blue / highest-impact card to stash face-down in Arsenal
  let bestIdx = 0;
  let bestScore = -Infinity;
  state.ai.hand.forEach((card, idx) => {
    const score = (card.attack || 0) + (card.reactBonus || 0) + (card.pitch === 1 ? 2 : 0) - (card.pitch === 3 ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  const [chosen] = state.ai.hand.splice(bestIdx, 1);
  state.ai.arsenal = chosen;
  state.ai.arsenalFaceUp = false;
  state.ai.arsenalBonusPower = 0;
  state.ai.arsenalBonusSources = [];
  state.ai.arsenalDominate = false;
  state.ai.arsenalLoadedFaceUpThisTurn = false;
  addLog(state, `📥 ${state.ai.name} chooses a card from hand and places it face-down into Arsenal.`, 'ai');
  renderAll();
}

export function forceAIBanishFromHand() {
  if (!state) return;
  if (state.ai.hand.length === 0) {
    addLog(state, `🔥 ${state.ai.name} has no cards in hand to banish.`, 'system');
    renderAll();
    return;
  }

  saveUndoSnapshot();

  // AI chooses its least impactful card in hand to banish
  let worstIdx = 0;
  let worstScore = Infinity;
  state.ai.hand.forEach((card, idx) => {
    const score = (card.attack || 0) + (card.reactBonus || 0) + (card.goAgain ? 2 : 0) + (card.pitch === 3 ? 2 : 0);
    if (score < worstScore) {
      worstScore = score;
      worstIdx = idx;
    }
  });

  const [chosen] = state.ai.hand.splice(worstIdx, 1);
  if (!state.ai.banished) state.ai.banished = [];
  state.ai.banished.push(chosen);
  state.ai.revealedCards.push({
    card: chosen,
    role: 'BANISHED (HAND)',
    badgeColor: 'bg-orange-600 text-white',
  });
  addLog(
    state,
    `🔥 ${state.ai.name} chooses ${chosen.name} from hand and banishes it (${state.ai.banished.length} banished).`,
    'player',
    chosen,
  );
  renderAll();
}

export function forceAIDiscardFromHand() {
  if (!state || state.gameOver) return;
  if (state.ai.hand.length === 0) {
    addLog(state, `🪦 ${state.ai.name} has no cards in hand to discard.`, 'system');
    renderAll();
    return;
  }

  saveUndoSnapshot();

  // AI chooses its least impactful card in hand to discard
  let worstIdx = 0;
  let worstScore = Infinity;
  state.ai.hand.forEach((card, idx) => {
    const score = (card.attack || 0) + (card.reactBonus || 0) + (card.goAgain ? 2 : 0) + (card.pitch === 3 ? 2 : 0);
    if (score < worstScore) {
      worstScore = score;
      worstIdx = idx;
    }
  });

  const [chosen] = state.ai.hand.splice(worstIdx, 1);
  if (!state.ai.graveyard) state.ai.graveyard = [];
  state.ai.graveyard.push(chosen);
  state.ai.revealedCards.push({
    card: chosen,
    role: 'DISCARDED (HAND)',
    badgeColor: 'bg-purple-600 text-white',
  });
  addLog(
    state,
    `🪦 ${state.ai.name} discards ${chosen.name} from hand (${state.ai.graveyard.length} in GY, ${state.ai.hand.length} left in hand).`,
    'player',
    chosen,
  );
  renderAll();
}

export function intimidateAI() {
  if (!state || state.gameOver) return;
  if (state.ai.hand.length === 0) {
    addLog(state, `😱 ${state.ai.name} has no cards in hand to Intimidate.`, 'system');
    renderAll();
    return;
  }

  saveUndoSnapshot();

  const randIdx = Math.floor(Math.random() * state.ai.hand.length);
  const [chosen] = state.ai.hand.splice(randIdx, 1);
  if (!state.ai.intimidated) state.ai.intimidated = [];
  state.ai.intimidated.push(chosen);

  addLog(
    state,
    `😱 Intimidate! ${state.ai.name} banishes a random card from hand face-down (${state.ai.intimidated.length} intimidated, ${state.ai.hand.length} left in hand — returns at end of turn).`,
    'player',
  );
  renderAll();
}

function returnIntimidatedCards(st) {
  if (!st.ai.intimidated || st.ai.intimidated.length === 0) return;
  const count = st.ai.intimidated.length;
  while (st.ai.intimidated.length > 0) {
    st.ai.hand.push(st.ai.intimidated.pop());
  }
  addLog(
    st,
    `😱 End of Turn: ${count} Intimidated card${count === 1 ? '' : 's'} returned to ${st.ai.name}'s hand (${st.ai.hand.length} in hand).`,
    'system',
  );
}

export function adjustAIToken(tokenKey, delta) {
  if (!state || !DISEASE_TOKENS[tokenKey]) return;
  saveUndoSnapshot();
  if (!state.ai.tokens) {
    state.ai.tokens = { bloodrot: 0, frailty: 0, inertia: 0 };
  }
  const prev = state.ai.tokens[tokenKey] || 0;
  const next = Math.max(0, prev + delta);
  state.ai.tokens[tokenKey] = next;

  const token = DISEASE_TOKENS[tokenKey];
  if (next > prev) {
    addLog(
      state,
      `${token.icon} Created ${token.name} under ${state.ai.name}'s control (${next} active).`,
      'player',
      token,
    );
  } else if (next < prev) {
    addLog(
      state,
      `Removed ${token.name} from ${state.ai.name} (${next} remaining).`,
      'system',
    );
  }
  renderAll();
}

function getActiveWeapon(arch, format) {
  if (!arch) return null;
  return (format === 'sage' && arch.sageWeapon) ? arch.sageWeapon : arch.weapon;
}

function tryActivateCrucibleBoost(st) {
  const arch = ARCHETYPES[st.ai.archetypeId];
  const weapon = getActiveWeapon(arch, st.format);
  if (!weapon || !weapon.isArcaneBoost || st.ai.weaponUsedThisTurn) return 0;
  const cost = weapon.cost || 1;
  if (st.ai.floatingPitch < cost) return 0;

  st.ai.floatingPitch -= cost;
  st.ai.weaponUsedThisTurn = true;
  st.ai.revealedCards.push({
    card: weapon,
    role: 'BOOST (+1 ARCANE)',
    badgeColor: 'bg-purple-500 text-white',
  });
  addLog(
    st,
    `🔮 ${weapon.name}: ${st.ai.name} pays ${cost} floating pitch → +1 Arcane Damage!`,
    'ai',
    weapon,
  );
  return 1;
}

function isIceCard(card) {
  if (!card) return false;
  return card.element === 'ice' || (card.cardType || '').toLowerCase().includes('ice');
}

function isIyslanderArsenalInstant(card) {
  if (!card) return false;
  return card.pitch === 3 && !!card.arcane;
}

function createPlayerFrostbite(st, count, sourceLabel) {
  if (!count || count <= 0) return 0;
  st.player.frostbites = (st.player.frostbites || 0) + count;
  const total = st.player.frostbites;
  addLog(
    st,
    `❄️ CREATE ${count > 1 ? `${count} FROSTBITE TOKENS` : 'A FROSTBITE TOKEN'} under YOUR control (${sourceLabel})! Your next card or activated ability costs +${total} resource.`,
    'ai',
    FROSTBITE_TOKEN,
  );
  return count;
}

export function resolvePlayerFrostbites() {
  if (!state || !(state.player.frostbites > 0)) return;
  saveUndoSnapshot();
  const count = state.player.frostbites;
  state.player.frostbites = 0;
  addLog(
    state,
    `❄️ Paid +${count} Frostbite tax and destroyed ${count > 1 ? `${count} Frostbite tokens` : 'Frostbite token'}.`,
    'player',
    FROSTBITE_TOKEN,
  );
  renderAll();
}

function createPlayerBloodrot(st, count, sourceLabel) {
  if (!count || count <= 0) return 0;
  st.player.bloodrots = (st.player.bloodrots || 0) + count;
  addLog(
    st,
    `🩸 CREATE ${count > 1 ? `${count} BLOODROT POX TOKENS` : 'A BLOODROT POX TOKEN'} under YOUR control (${sourceLabel})! At the beginning of your End Phase, destroy it and take 2 damage unless you pay 3 resources.`,
    'ai',
    DISEASE_TOKENS.bloodrot,
  );
  return count;
}

export function resolvePlayerBloodrot(paidResources = true) {
  if (!state || !(state.player.bloodrots > 0)) return;
  saveUndoSnapshot();
  state.player.bloodrots = Math.max(0, state.player.bloodrots - 1);
  if (paidResources) {
    addLog(
      state,
      `🩸 Bloodrot Pox destroyed — You paid 3 resources to prevent 2 damage (${state.player.bloodrots} remaining).`,
      'player',
      DISEASE_TOKENS.bloodrot,
    );
  } else {
    state.player.life = Math.max(0, state.player.life - 2);
    addLog(
      state,
      `🩸 Bloodrot Pox destroyed — You took 2 damage (${state.player.life} HP left, ${state.player.bloodrots} remaining).`,
      'ai',
      DISEASE_TOKENS.bloodrot,
    );
    checkVictoryCondition();
  }
  renderAll();
}

function canIyslanderCastArsenalInstant(st) {
  if (st.ai.archetypeId !== 'wizard') return false;
  const ars = st.ai.arsenal;
  if (!isIyslanderArsenalInstant(ars)) return false;
  const cost = getEffectiveCardCost(st, ars);
  const availPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + c.pitch, 0);
  return availPitch >= cost;
}

function canIyslanderCastWaningMoon(st, isFollowUp = false) {
  if (st.ai.archetypeId !== 'wizard' || st.ai.weaponUsedThisTurn) return false;
  // Waning Moon can ONLY be activated if Iyslander played a non-attack action card this turn!
  if (!st.ai.playedNonAttackThisTurn) return false;
  const weapon = getActiveWeapon(ARCHETYPES.wizard, st.format);
  if (!weapon || weapon.name !== 'Waning Moon') return false;
  const cost = weapon.cost || 2;
  const availPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + c.pitch, 0);
  if (availPitch < cost) return false;

  const expectedDmg = st.activeTurn === 'player' ? 3 : 2;
  const isLethal = st.player.life <= expectedDmg;
  if (isLethal) return true;

  if (isFollowUp) {
    // Free from leftover floating pitch!
    if (st.ai.floatingPitch >= cost) return true;
    // Otherwise only pitch at most 1 card and still keep >= 1 card in hand for her turn
    const maxSingleCardPitch = st.ai.hand.reduce((m, c) => Math.max(m, c.pitch || 0), 0);
    return (st.ai.floatingPitch + maxSingleCardPitch >= cost) && st.ai.hand.length >= 2;
  }
  return false;
}

function findStormStridersInstantCandidate(st) {
  if (st.ai.archetypeId !== 'wizard' || st.format === 'sage') return null;
  const striders = (st.ai.equipment || []).find((eq) => eq.name === 'Storm Striders' && !eq.broken);
  if (!striders) return null;

  // Storm Striders: Instant — 1, Destroy this: Play next Wizard non-attack action as an Instant
  const wizardIndices = [];
  st.ai.hand.forEach((card, idx) => {
    const isWizardAction = (card.cardType || '').toLowerCase().includes('wizard') && card.arcane;
    if (!isWizardAction) return;
    const totalCost = 1 + getEffectiveCardCost(st, card);
    const otherPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c, i) => (i === idx ? s : s + c.pitch), 0);
    if (otherPitch >= totalCost) {
      const dmg = (card.attack || 0) + (card.opponentTurnBonus || 0);
      wizardIndices.push({ idx, card, totalCost, dmg });
    }
  });
  if (wizardIndices.length === 0) return null;

  // 1. Check lethal from hand via Storm Striders
  const lethalCand = wizardIndices
    .sort((a, b) => b.dmg - a.dmg)
    .find((c) => c.dmg >= st.player.life);
  if (lethalCand) return { striders, ...lethalCand };

  // 2. If Arsenal was empty on Turn 2+ and hand has >= 3 cards, crack Storm Striders to cast an Ice Wizard spell on player's turn!
  if (!st.isTurnZero && !st.ai.arsenal && st.ai.hand.length >= 3) {
    const iceCand = wizardIndices
      .filter((c) => isIceCard(c.card))
      .sort((a, b) => b.dmg - a.dmg)[0];
    if (iceCand) return { striders, ...iceCand };
  }
  return null;
}

function executeIyslanderInstantSpellCard(st, card, interruptContext, fromLabel, extraCost = 0) {
  if (!st.ai.graveyard) st.ai.graveyard = [];
  st.ai.graveyard.push(card);

  const effectiveCost = getEffectiveCardCost(st, card) + extraCost;

  // Check Ice Fusion if applicable
  let wasFused = false;
  const fusionEl = card.fusion || null;
  if (fusionEl) {
    const fuseCard = st.ai.hand.find((c) => c.element === fusionEl);
    if (fuseCard) {
      wasFused = true;
      st.ai.revealedCards.push({
        card: fuseCard,
        role: `FUSED (${fusionEl.toUpperCase()})`,
        badgeColor: 'bg-cyan-400 text-slate-950',
      });
      addLog(st, `❄️ ${st.ai.name} fuses ${card.name} by revealing ${fuseCard.name} from hand!`, 'ai', fuseCard);
    }
  }

  const pitchedNames = [];
  while (st.ai.floatingPitch < effectiveCost && st.ai.hand.length > 0) {
    st.ai.hand.sort((a, b) => b.pitch - a.pitch);
    const toPitch = st.ai.hand.shift();
    st.ai.floatingPitch += toPitch.pitch;
    st.ai.pitchZone.push(toPitch);
    if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
    st.ai.pitchedThisTurn.push(toPitch);
    pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
    st.ai.revealedCards.push({
      card: toPitch,
      role: `PITCHED (+${toPitch.pitch})`,
      badgeColor: 'bg-amber-500 text-slate-950',
    });
  }

  st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - effectiveCost);
  st.ai.playedNonAttackThisTurn = true;
  st.ai.castInstantThisTurn = true;

  if (pitchedNames.length > 0) {
    addLog(st, `❄️ ${st.ai.name} pitches ${pitchedNames.join(', ')} on YOUR turn.`, 'ai');
  }

  const isPureDisruption = !!card.isPureDisruptionSpell;
  const oppBonus = card.opponentTurnBonus || 0;
  const crucibleBonus = isPureDisruption ? 0 : tryActivateCrucibleBoost(st);
  const effectivePower = isPureDisruption ? 0 : ((card.attack || 0) + oppBonus + crucibleBonus);

  st.ai.revealedCards.push({
    card,
    role: fromLabel,
    badgeColor: 'bg-cyan-500 text-slate-950',
  });

  if (isPureDisruption) {
    addLog(
      st,
      `❄️ INSTANT ON YOUR TURN: ${st.ai.name} plays ${card.name} (${fromLabel}) as an Instant!`,
      'ai',
      card,
    );
  } else {
    const bonusParts = [];
    if (oppBonus > 0) bonusParts.push(`+${oppBonus} opponent's turn bonus`);
    if (crucibleBonus > 0) bonusParts.push(`+${crucibleBonus} Crucible of Aetherweave`);
    addLog(
      st,
      `❄️ INSTANT ON YOUR TURN: ${st.ai.name} plays ${card.name} (${fromLabel}) as an Instant for ${effectivePower} Arcane Damage${bonusParts.length ? ` (${bonusParts.join(', ')})` : ''}!`,
      'ai',
      card,
    );
  }

  let createdFrostbite = 0;
  const fbSources = [];
  // 1. Iyslander Hero Ability: Whenever you play an Ice card during an opponent's turn, create a Frostbite token under their control!
  if (isIceCard(card)) {
    createdFrostbite += createPlayerFrostbite(
      st,
      1,
      `${st.ai.name} Hero Ability — Ice card (${card.name}) played on your turn`,
    );
    fbSources.push(`${st.ai.name} Hero Ability`);
  }
  // 2. Card's own Frostbite creation (e.g. Arctic Incarceration)
  if ((card.createsFrostbiteOnPlay || 0) > 0) {
    createdFrostbite += createPlayerFrostbite(
      st,
      card.createsFrostbiteOnPlay,
      `${card.name} card effect`,
    );
    fbSources.push(card.name);
  }

  const effectiveOnHit = !!card.onHit || (wasFused && !!card.fusedOnHit);
  const effectiveOnHitDesc = fusionEl
    ? (wasFused ? (card.fusedOnHitDesc || '') : '')
    : (card.onHitDesc || '');

  st.chain = {
    active: true,
    linkNumber: st.chain.linkNumber,
    attacker: 'ai',
    isInstantInterrupt: true,
    isPureDisruptionSpell: isPureDisruption,
    interruptContext,
    createdFrostbite,
    frostbiteSource: fbSources.join(' + '),
    createsFrostbiteOnHit: !!card.createsFrostbiteOnHit || (wasFused && !!card.fusedCreatesFrostbite),
    cardName: card.name,
    cardObj: card,
    attackPower: effectivePower,
    frailtyPenalty: 0,
    fromArsenal: fromLabel.includes('ARSENAL'),
    arcane: true,
    goAgain: false,
    goAgainOnHit: false,
    dominate: false,
    overpower: false,
    fusionElement: fusionEl,
    wasFused,
    onHit: effectiveOnHit,
    onHitDesc: effectiveOnHitDesc,
    onHitTokens: { bloodrot: false, frailty: false, inertia: false },
    aiBlockedTotal: 0,
    aiBlockBreakdown: [],
    awaitingPlayerConfirm: false,
    aiAttackPhase: 'defend',
    aiAtkReactCards: [],
    aiAtkReactBonus: 0,
    playerAtkReactBonus: 0,
    playerBlockInput: 0,
    playerDefReactInput: 0,
  };
}

function executeIyslanderArsenalInstant(st, interruptContext) {
  const card = st.ai.arsenal;
  st.ai.arsenal = null;
  st.ai.revealedCards = [];
  executeIyslanderInstantSpellCard(st, card, interruptContext, 'INSTANT (ARSENAL)', 0);
}

function executeIyslanderStormStridersInstant(st, cand, interruptContext) {
  const { striders, idx } = cand;
  const [card] = st.ai.hand.splice(idx, 1);
  striders.broken = true;
  st.ai.revealedCards = [];

  const stridersCardObj = {
    name: striders.name,
    cost: 1,
    block: 0,
    art: striders.art || 'armor_gear',
    img: striders.img || '',
    rarity: striders.rarity || 'L',
    cardType: 'Equipment • Legs',
    text: striders.text,
  };
  st.ai.revealedCards.push({
    card: stridersCardObj,
    role: 'STORM STRIDERS (⚡)',
    badgeColor: 'bg-violet-500 text-white',
  });
  addLog(
    st,
    `⚡ ${st.ai.name} pays 1 & destroys Storm Striders to cast ${card.name} from hand as an Instant!`,
    'ai',
    stridersCardObj,
  );

  executeIyslanderInstantSpellCard(st, card, interruptContext, 'INSTANT (STRIDERS)', 1);
}

function executeIyslanderWaningMoonInstant(st, interruptContext) {
  const weapon = ARCHETYPES.wizard.weapon;
  const cost = weapon.cost || 2;
  const pitchedNames = [];

  while (st.ai.floatingPitch < cost && st.ai.hand.length > 0) {
    const needed = cost - st.ai.floatingPitch;
    const blueIceCount = st.ai.hand.filter((c) => isIyslanderArsenalInstant(c) && isIceCard(c)).length;
    // Prefer a card that cleanly covers `needed` without burning her last Blue Ice card!
    let bestIdx = 0;
    let bestScore = -Infinity;
    st.ai.hand.forEach((c, idx) => {
      const coversNeeded = c.pitch >= needed ? 20 : 0;
      const isLastBlueIce = blueIceCount === 1 && isIyslanderArsenalInstant(c) && isIceCard(c) ? -30 : 0;
      const efficiency = coversNeeded ? -(c.pitch - needed) : c.pitch;
      const score = coversNeeded + isLastBlueIce + efficiency;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });
    const [toPitch] = st.ai.hand.splice(bestIdx, 1);
    st.ai.floatingPitch += toPitch.pitch;
    st.ai.pitchZone.push(toPitch);
    if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
    st.ai.pitchedThisTurn.push(toPitch);
    pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
    st.ai.revealedCards.push({
      card: toPitch,
      role: `PITCHED (+${toPitch.pitch})`,
      badgeColor: 'bg-amber-500 text-slate-950',
    });
  }

  st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - cost);
  st.ai.weaponUsedThisTurn = true;
  st.ai.castInstantThisTurn = true;

  if (pitchedNames.length > 0) {
    addLog(st, `🌙 ${st.ai.name} pitches ${pitchedNames.join(', ')} for Waning Moon.`, 'ai');
  }

  const isOpponentTurn = st.activeTurn === 'player';
  const effectivePower = isOpponentTurn ? 3 : 2;

  st.ai.revealedCards.push({
    card: weapon,
    role: 'INSTANT (WEAPON)',
    badgeColor: 'bg-indigo-500 text-white',
  });

  addLog(
    st,
    `🌙 INSTANT ON YOUR TURN: ${st.ai.name} activates ${weapon.name} for ${effectivePower} Arcane Damage${isOpponentTurn ? " (3 on opponent's turn)" : ''}!`,
    'ai',
    weapon,
  );

  st.chain = {
    active: true,
    linkNumber: st.chain.linkNumber,
    attacker: 'ai',
    isInstantInterrupt: true,
    interruptContext,
    createdFrostbite: 0,
    frostbiteSource: '',
    createsFrostbiteOnHit: false,
    cardName: weapon.name,
    cardObj: weapon,
    attackPower: effectivePower,
    frailtyPenalty: 0,
    fromArsenal: false,
    arcane: true,
    goAgain: false,
    goAgainOnHit: false,
    dominate: false,
    overpower: false,
    onHit: false,
    onHitDesc: '',
    onHitTokens: { bloodrot: false, frailty: false, inertia: false },
    aiBlockedTotal: 0,
    aiBlockBreakdown: [],
    awaitingPlayerConfirm: false,
    aiAttackPhase: 'defend',
    aiAtkReactCards: [],
    aiAtkReactBonus: 0,
    playerAtkReactBonus: 0,
    playerBlockInput: 0,
    playerDefReactInput: 0,
  };
}

export function triggerIyslanderInstantCheck() {
  if (!state || state.activeTurn !== 'player' || state.gameOver || state.chain.active) return;
  if (state.ai.archetypeId !== 'wizard') return;

  saveUndoSnapshot();

  if (!state.ai.castInstantThisTurn && canIyslanderCastArsenalInstant(state)) {
    executeIyslanderArsenalInstant(state, 'manual');
    renderAll();
    return;
  }
  if (!state.ai.castInstantThisTurn) {
    const stridersCand = findStormStridersInstantCandidate(state);
    if (stridersCand) {
      executeIyslanderStormStridersInstant(state, stridersCand, 'manual');
      renderAll();
      return;
    }
  }
  if (!state.ai.castInstantThisTurn && canIyslanderCastWaningMoon(state, false)) {
    state.ai.revealedCards = [];
    executeIyslanderWaningMoonInstant(state, 'manual');
    renderAll();
    return;
  }

  addLog(state, `❄️ ${state.ai.name} has no Instant response and passes priority.`, 'system');
  renderAll();
}

function finishDeclarePlayerAttack(st, atkPayload) {
  const { power, arcane, goAgain, dominate, overpower, onHit, onHitTokens } = atkPayload;
  const activeTokenNames = DISEASE_TOKEN_ORDER
    .filter((k) => onHitTokens[k])
    .map((k) => DISEASE_TOKENS[k].name);
  const effectiveOnHit = onHit || activeTokenNames.length > 0;
  const nextLink = st.chain.linkNumber + 1;

  if (st.player.ap > 0) {
    st.player.ap -= 1;
  }

  st.ai.revealedCards = [];
  const blockResult = computeAIBlocks(st, { power, arcane, goAgain, dominate, overpower, onHit: effectiveOnHit });

  st.chain = {
    active: true,
    linkNumber: nextLink,
    attacker: 'player',
    cardName: arcane ? `Arcane Spell (${power})` : `Physical Attack (${power})`,
    cardObj: null,
    attackPower: power,
    frailtyPenalty: 0,
    fromArsenal: false,
    arcane,
    goAgain,
    goAgainOnHit: false,
    dominate,
    overpower,
    onHit: effectiveOnHit,
    onHitDesc: activeTokenNames.length > 0
      ? `On-Hit: Create ${activeTokenNames.join(', ')}`
      : (effectiveOnHit ? 'Dangerous On-Hit Trigger' : ''),
    onHitTokens,
    aiBlockedTotal: blockResult.totalBlock,
    aiBlockBreakdown: blockResult.breakdown,
    awaitingPlayerConfirm: true,
    playerAtkReactBonus: 0,
    playerBlockInput: 0,
    playerDefReactInput: 0,
  };

  // Reset per-attack on-hit token toggles for the next chain link
  st.attackForm.onHitTokens = { bloodrot: false, frailty: false, inertia: false };

  const tags = [
    arcane ? 'Arcane' : null,
    goAgain ? 'Go Again' : null,
    dominate ? 'Dominate' : null,
    overpower ? 'Overpower' : null,
    effectiveOnHit ? (activeTokenNames.length > 0 ? `On-Hit: ${activeTokenNames.join(' + ')}` : 'On-Hit') : null,
  ].filter(Boolean).join(', ');

  addLog(
    st,
    `Chain Link ${nextLink}: You attack for ${power}${tags ? ` [${tags}]` : ''}. AI blocks for ${blockResult.totalBlock}.`,
    'player',
    blockResult.firstRevealedCard,
  );
}

export function declarePlayerAttack() {
  if (state.activeTurn !== 'player' || state.gameOver) return;
  saveUndoSnapshot();

  // Playing an attack card triggers & destroys any active Frostbites on the player
  if ((state.player.frostbites || 0) > 0) {
    const fbCount = state.player.frostbites;
    state.player.frostbites = 0;
    addLog(
      state,
      `❄️ Frostbite ×${fbCount} triggered on your attack (+${fbCount} extra resource cost) and destroyed.`,
      'player',
      FROSTBITE_TOKEN,
    );
  }

  const { power, arcane, goAgain, dominate, overpower, onHit } = state.attackForm;
  const onHitTokens = {
    bloodrot: !!state.attackForm.onHitTokens?.bloodrot,
    frailty: !!state.attackForm.onHitTokens?.frailty,
    inertia: !!state.attackForm.onHitTokens?.inertia,
  };
  const atkPayload = { power, arcane, goAgain, dominate, overpower, onHit, onHitTokens };

  // Iyslander responds on the stack with an Instant from Arsenal, Storm Striders, or Waning Moon if available!
  if (state.ai.archetypeId === 'wizard' && !state.ai.castInstantThisTurn) {
    if (canIyslanderCastArsenalInstant(state)) {
      state.player.pendingAttack = atkPayload;
      executeIyslanderArsenalInstant(state, 'attack');
      renderAll();
      return;
    }
    const stridersCand = findStormStridersInstantCandidate(state);
    if (stridersCand) {
      state.player.pendingAttack = atkPayload;
      executeIyslanderStormStridersInstant(state, stridersCand, 'attack');
      renderAll();
      return;
    }
    if (canIyslanderCastWaningMoon(state, false)) {
      state.player.pendingAttack = atkPayload;
      state.ai.revealedCards = [];
      executeIyslanderWaningMoonInstant(state, 'attack');
      renderAll();
      return;
    }
  }

  finishDeclarePlayerAttack(state, atkPayload);
  renderAll();
}

export function computeAIBlocks(st, attack) {
  const breakdown = [];
  let totalBlock = 0;
  let firstRevealedCard = null;
  const isTurnZero = !!st.isTurnZero;

  if (attack.arcane) {
    const equipHasABField = (st.ai.equipment || []).some((eq) => typeof eq.arcaneBarrier === 'number');
    if (equipHasABField) {
      const activeABGear = (st.ai.equipment || []).filter((eq) => !eq.broken && (eq.arcaneBarrier || 0) > 0);
      const maxAB = activeABGear.reduce((sum, eq) => sum + (eq.arcaneBarrier || 0), 0);
      if (maxAB <= 0) {
        breakdown.push('Takes full Arcane damage (0 active Arcane Barrier)');
        return { totalBlock, breakdown, firstRevealedCard };
      }
      if (isTurnZero || st.ai.life <= attack.power + 3 || attack.onHit) {
        const wantPrevent = Math.min(attack.power, maxAB);
        const availPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);
        const targetPay = Math.min(wantPrevent, availPitch);
        if (targetPay > 0) {
          const pitchedNames = [];
          while (st.ai.floatingPitch < targetPay && st.ai.hand.length > 0) {
            const needed = targetPay - st.ai.floatingPitch;
            let bestIdx = 0;
            let bestScore = -Infinity;
            st.ai.hand.forEach((c, idx) => {
              const covers = (c.pitch || 0) >= needed ? 20 - ((c.pitch || 0) - needed) : (c.pitch || 0);
              if (covers > bestScore) {
                bestScore = covers;
                bestIdx = idx;
              }
            });
            const [pitched] = st.ai.hand.splice(bestIdx, 1);
            st.ai.floatingPitch += pitched.pitch || 0;
            st.ai.pitchZone.push(pitched);
            pitchedNames.push(`${pitched.name} (+${pitched.pitch})`);
            st.ai.revealedCards.push({
              card: pitched,
              role: `PITCHED (+${pitched.pitch})`,
              badgeColor: 'bg-amber-500 text-slate-950',
            });
            if (!firstRevealedCard) firstRevealedCard = pitched;
          }
          const prevented = Math.min(targetPay, st.ai.floatingPitch);
          st.ai.floatingPitch -= prevented;
          totalBlock += prevented;
          const gearLabel = activeABGear.slice(0, prevented).map((eq) => eq.name).join(' + ');
          breakdown.push(
            `Arcane Barrier (${gearLabel}): Paid ${prevented}${pitchedNames.length ? ` via ${pitchedNames.join(', ')}` : ''} → Prevented ${prevented}`,
          );
          return { totalBlock, breakdown, firstRevealedCard };
        }
      }
      breakdown.push('Takes full Arcane damage (declined Arcane Barrier)');
      return { totalBlock, breakdown, firstRevealedCard };
    }

    const pitchCardIdx = isTurnZero
      ? st.ai.hand.reduce((best, c, i, arr) => ((c.pitch || 0) > (arr[best]?.pitch || 0) ? i : best), st.ai.hand.length > 0 ? 0 : -1)
      : st.ai.hand.findIndex((c) => c.pitch >= 2);
    if (pitchCardIdx !== -1 && (st.ai.hand[pitchCardIdx]?.pitch || 0) > 0 && (isTurnZero || st.ai.life <= attack.power + 3 || attack.onHit)) {
      const pitched = st.ai.hand.splice(pitchCardIdx, 1)[0];
      st.ai.pitchZone.push(pitched);
      const prevented = Math.min(attack.power, pitched.pitch);
      totalBlock += prevented;
      breakdown.push(`Pitched ${pitched.name} for Arcane Barrier (${prevented})`);
      st.ai.revealedCards.push({
        card: pitched,
        role: `PITCHED (+${pitched.pitch})`,
        badgeColor: 'bg-amber-500 text-slate-950',
      });
      if (!firstRevealedCard) firstRevealedCard = pitched;
    } else {
      breakdown.push('Takes full Arcane damage (no barrier pitch)');
    }
    return { totalBlock, breakdown, firstRevealedCard };
  }

  const isLethal = attack.power >= st.ai.life;
  const isLowLife = st.ai.life <= 7;
  const arch = ARCHETYPES[st.ai.archetypeId];
  const defStyle = (arch && arch.defenseStyle) || 'midrange';

  // On Turn 0, both players draw back up to full Intellect at end of turn, so blocking with hand cards is free!
  let maxHandCardsToBlock = (attack.dominate || attack.overpower) ? 1 : st.ai.hand.length;
  if (!isTurnZero && !isLethal && !isLowLife) {
    if (defStyle === 'aggro' || defStyle === 'arcane') {
      maxHandCardsToBlock = attack.onHit ? Math.min(maxHandCardsToBlock, 1) : 0;
    } else if (defStyle === 'bruiser') {
      maxHandCardsToBlock = attack.onHit ? Math.min(maxHandCardsToBlock, 1) : (attack.power >= 6 ? 1 : 0);
    } else if (defStyle === 'midrange') {
      maxHandCardsToBlock = attack.onHit ? Math.min(maxHandCardsToBlock, 1) : (attack.power >= 5 ? 1 : 0);
    } else if (defStyle === 'control') {
      maxHandCardsToBlock = Math.min(maxHandCardsToBlock, 2);
    }
  }

  const runEquipmentBlocks = () => {
    for (const eq of st.ai.equipment) {
      if (eq.broken || eq.block <= 0) continue;
      if (totalBlock >= attack.power) break;

      const needed = attack.power - totalBlock;
      const worthUsingArmor =
        isLethal ||
        isLowLife ||
        (attack.onHit && needed <= eq.block) ||
        (!isTurnZero && eq.type === 'Temper' && attack.power >= 5 && defStyle === 'control');

      if (worthUsingArmor) {
        const usedBlockVal = eq.block;
        totalBlock += usedBlockVal;
        breakdown.push(`${eq.name} (${usedBlockVal} def - ${eq.type})`);

        const eqCardSnapshot = {
          name: eq.name,
          cost: 0,
          block: usedBlockVal,
          art: eq.art || 'armor_gear',
          img: eq.img || '',
          rarity: eq.rarity || 'R',
          cardType: `Equipment • ${eq.slot}`,
          text: eq.text,
        };
        st.ai.revealedCards.push({
          card: eqCardSnapshot,
          role: `BLOCK (${usedBlockVal} DEF)`,
          badgeColor: 'bg-sky-400 text-slate-950',
        });
        if (!firstRevealedCard) firstRevealedCard = eqCardSnapshot;

        if (eq.type === 'Blade Break') {
          eq.broken = true;
          eq.block = 0;
        } else if (eq.type === 'Temper') {
          eq.block -= 1;
          if (eq.block <= 0) eq.broken = true;
        } else if (eq.type === 'Battleworn') {
          eq.block -= 1;
        }
      }
    }
  };

  const runHandBlocks = () => {
    if (maxHandCardsToBlock <= 0 || st.ai.hand.length === 0 || totalBlock >= attack.power) return;
    const isWizard = st.ai.archetypeId === 'wizard';
    let cardsUsed = 0;

    while (cardsUsed < maxHandCardsToBlock && st.ai.hand.length > 0 && totalBlock < attack.power) {
      // On Turn 1+, Iyslander (or non-On-Hit defenders) preserves 1 card in hand unless blocking lethal.
      // On Turn 0, hand refills to full Intellect at end of turn, so never hold back cards against unblocked damage!
      if (!isTurnZero && st.ai.hand.length <= 1 && !isLethal && (isWizard || !attack.onHit)) break;

      const needed = attack.power - totalBlock;
      let bestIdx = -1;
      let bestScore = -Infinity;

      st.ai.hand.forEach((card, idx) => {
        const blk = card.block || 0;
        if (blk <= 0) return;

        let keepPenalty = 0;
        if (isWizard && isIyslanderArsenalInstant(card)) {
          keepPenalty = isIceCard(card) ? 8 : 4;
        } else if (isTurnZero) {
          // On Turn 0, prefer keeping Mythic/Specialization/Blue cards in hand when another card blocks just as well
          keepPenalty = (card.rarity === 'M' ? 3 : 0) + (card.pitch === 3 ? 2 : 0);
        }

        // If a single card cleanly covers the remaining damage, avoid over-blocking with a larger card if a smaller one suffices
        const exactFitScore = isTurnZero && blk >= needed ? (100 - (blk - needed) * 10) : (blk * 10);
        const score = exactFitScore - keepPenalty;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      });

      if (bestIdx === -1) break;

      const [usedCard] = st.ai.hand.splice(bestIdx, 1);
      if (!st.ai.graveyard) st.ai.graveyard = [];
      st.ai.graveyard.push(usedCard);

      totalBlock += usedCard.block;
      breakdown.push(`${usedCard.name} (${usedCard.block} def)`);
      cardsUsed++;

      st.ai.revealedCards.push({
        card: usedCard,
        role: `BLOCK (${usedCard.block} DEF)`,
        badgeColor: 'bg-sky-400 text-slate-950',
      });
      if (!firstRevealedCard) firstRevealedCard = usedCard;
    }
  };

  if (isTurnZero) {
    // On Turn 0, spend free hand blocks FIRST before breaking permanent equipment!
    runHandBlocks();
    runEquipmentBlocks();
  } else {
    runEquipmentBlocks();
    runHandBlocks();
  }

  if (breakdown.length === 0) {
    breakdown.push('No blocks — AI takes the hit to preserve full hand!');
  }

  return { totalBlock, breakdown, firstRevealedCard };
}

export function adjustPlayerAtkReact(delta) {
  if (!state?.chain?.active || state.chain.attacker !== 'player') return;
  const minDelta = -(state.chain.attackPower || 0);
  state.chain.playerAtkReactBonus = Math.max(minDelta, (state.chain.playerAtkReactBonus || 0) + delta);
  renderChainArea();
}

export function resetPlayerAtkReact() {
  if (!state?.chain?.active || state.chain.attacker !== 'player') return;
  state.chain.playerAtkReactBonus = 0;
  renderChainArea();
}

export function toggleChainGoAgain() {
  if (!state?.chain?.active || state.chain.attacker !== 'player') return;
  state.chain.goAgain = !state.chain.goAgain;
  renderChainArea();
}

export function toggleChainOnHitToken(tokenKey) {
  if (!state?.chain?.active || state.chain.attacker !== 'player') return;
  if (!state.chain.onHitTokens) {
    state.chain.onHitTokens = { bloodrot: false, frailty: false, inertia: false };
  }
  state.chain.onHitTokens[tokenKey] = !state.chain.onHitTokens[tokenKey];
  if (state.chain.onHitTokens[tokenKey]) {
    state.chain.onHit = true;
  }
  renderChainArea();
}

export function resolvePlayerAttackChainLink() {
  if (!state.chain.active || state.chain.attacker !== 'player') return;
  saveUndoSnapshot();

  const reactBonus = state.chain.playerAtkReactBonus || 0;
  const totalAtk = state.chain.attackPower + reactBonus;
  const netDamage = Math.max(0, totalAtk - state.chain.aiBlockedTotal);
  const reactNote = reactBonus > 0 ? `Attack Reaction (+${reactBonus}) → ${totalAtk} Atk vs ${state.chain.aiBlockedTotal} Block. ` : '';

  if (netDamage > 0) {
    state.ai.life = Math.max(0, state.ai.life - netDamage);
    addLog(
      state,
      `${reactNote}Hit! ${state.ai.name} takes ${netDamage} damage (${state.ai.life} HP left).${state.chain.onHit ? ' Resolve your On-Hit effect!' : ''}`,
      'player',
    );
    if (state.chain.onHitTokens) {
      if (!state.ai.tokens) state.ai.tokens = { bloodrot: 0, frailty: 0, inertia: 0 };
      for (const tokenKey of DISEASE_TOKEN_ORDER) {
        if (state.chain.onHitTokens[tokenKey]) {
          state.ai.tokens[tokenKey] = (state.ai.tokens[tokenKey] || 0) + 1;
          const token = DISEASE_TOKENS[tokenKey];
          addLog(
            state,
            `${token.icon} On-Hit: Created ${token.name} under ${state.ai.name}'s control (${state.ai.tokens[tokenKey]} active)!`,
            'player',
            token,
          );
        }
      }
    }
  } else {
    addLog(state, `${reactNote}${state.ai.name} fully blocked your attack (0 damage).`, 'system');
  }

  if (state.chain.goAgain) {
    state.player.ap += 1;
    addLog(state, `Go Again resolved → You gain +1 Action Point (${state.player.ap} AP).`, 'player');
  }

  state.chain.active = false;
  state.chain.awaitingPlayerConfirm = false;

  checkVictoryCondition();
  renderAll();
}

export function closePlayerCombatChain() {
  saveUndoSnapshot();
  state.chain.active = false;
  state.chain.linkNumber = 0;
  state.ai.revealedCards = [];
  addLog(state, 'Combat chain closed.', 'system');
  renderAll();
}

function finishEndPlayerTurn(st) {
  st.chain.active = false;
  st.chain.linkNumber = 0;

  const summary = [];
  if ((st.player.bloodrots || 0) > 0) {
    const br = st.player.bloodrots;
    const totalDmg = br * 2;
    st.player.bloodrots = 0;
    st.player.life = Math.max(0, st.player.life - totalDmg);
    const brMsg = `🩸 End Phase: ${br > 1 ? `${br}× ` : ''}Bloodrot Pox destroyed — you took ${totalDmg} damage (${st.player.life} HP left)!`;
    summary.push(brMsg);
    addLog(st, brMsg, 'ai', DISEASE_TOKENS.bloodrot);
    checkVictoryCondition();
    if (st.gameOver) return;
  }
  if ((st.player.frostbites || 0) > 0) {
    const fb = st.player.frostbites;
    st.player.frostbites = 0;
    const fbMsg = `❄️ End Phase: Destroyed ${fb} remaining Frostbite token${fb > 1 ? 's' : ''} under your control.`;
    summary.push(fbMsg);
    addLog(st, fbMsg, 'system', FROSTBITE_TOKEN);
  }

  if (st.ai.intimidated && st.ai.intimidated.length > 0) {
    const ic = st.ai.intimidated.length;
    returnIntimidatedCards(st);
    summary.push(`😱 ${ic} Intimidated card${ic === 1 ? '' : 's'} returned to ${st.ai.name}'s hand.`);
  }

  if (st.isTurnZero) {
    drawAICards(st, st.ai.intellect);
    summary.push(`🃏 End of Turn 0: Draw back up to your Hero's Intellect (${st.ai.name} draws to Intellect ${st.ai.intellect})!`);
    addLog(st, `End of Turn 0: Both players draw back up to Intellect (${st.ai.name} to ${st.ai.intellect})!`, 'system');
    st.isTurnZero = false;
  } else {
    summary.push('📥 Place a card face-down into your physical Arsenal (if desired).');
    summary.push("🃏 Draw your physical hand back up to your Hero's Intellect.");
  }

  st.player.ap = 1;
  st.player.pitch = 0;
  st.player.pendingAttack = null;
  st.ai.floatingPitch = 0;
  st.ai.weaponUsedThisTurn = false;
  st.ai.playedNonAttackThisTurn = false;
  st.ai.castInstantThisTurn = false;
  st.awaitingAITurnStart = true;
  st.playerEndSummary = summary;

  addLog(st, `You end Turn ${st.turnNumber}. Draw your cards and click Start ${st.ai.name}'s Turn when ready.`, 'player');
}

export function endPlayerTurn() {
  if (state.activeTurn !== 'player' || state.awaitingAITurnStart || state.gameOver) return;
  saveUndoSnapshot();

  // If Iyslander still has an uncast Blue Arsenal instant (or Storm Striders / Waning Moon), she fires before your turn ends!
  if (state.ai.archetypeId === 'wizard' && !state.ai.castInstantThisTurn) {
    if (canIyslanderCastArsenalInstant(state)) {
      executeIyslanderArsenalInstant(state, 'endTurn');
      renderAll();
      return;
    }
    const stridersCand = findStormStridersInstantCandidate(state);
    if (stridersCand) {
      executeIyslanderStormStridersInstant(state, stridersCand, 'endTurn');
      renderAll();
      return;
    }
    if (canIyslanderCastWaningMoon(state, false)) {
      state.ai.revealedCards = [];
      executeIyslanderWaningMoonInstant(state, 'endTurn');
      renderAll();
      return;
    }
  }

  finishEndPlayerTurn(state);
  renderAll();
}

export function beginAITurn() {
  if (!state || !state.awaitingAITurnStart || state.gameOver) return;
  saveUndoSnapshot();

  state.awaitingAITurnStart = false;
  state.playerEndSummary = [];
  state.activeTurn = 'ai';
  state.turnNumber += 1;
  state.ai.ap = 1;
  state.ai.floatingPitch = 0;
  state.ai.pitchedThisTurn = [];
  state.ai.weaponUsedThisTurn = false;
  state.ai.heroAbilityUsedThisTurn = false;
  state.ai.crosswrapUsedThisTurn = false;
  state.ai.arsenalLoadedFaceUpThisTurn = false;
  state.ai.playedNonAttackThisTurn = false;
  state.ai.castInstantThisTurn = false;
  state.ai.revealedCards = [];
  state.ai.turnHitTriggers = [];

  addLog(state, `--- Turn ${state.turnNumber}: ${state.ai.name}'s Turn ---`, 'ai');
  initiateAITurnLogic(state);
  renderAll();
}

export function initiateAITurnLogic(st) {
  if (st.turnNumber === 1 && st.isTurnZero && st.ai.hand.length === 0 && !st.ai.arsenal) {
    drawAICards(st, st.ai.intellect);
  }
  executeNextAIStep(st);
}

function getEffectiveCardCost(st, card) {
  const baseCost = card.cost || 0;
  if (card.costReductionPerRunechant) {
    return Math.max(0, baseCost - (st.ai.runechants || 0));
  }
  return baseCost;
}

function createAIRunechants(st, baseCount, reasonLabel) {
  if (baseCount <= 0) return 0;
  const bonus = st.ai.mordredTideBonus || 0;
  const total = baseCount + bonus;
  st.ai.runechants = (st.ai.runechants || 0) + total;
  const bonusNote = bonus > 0 ? ` (+${bonus} Mordred Tide)` : '';
  addLog(
    st,
    `✨ ${reasonLabel}: ${st.ai.name} creates ${total} Runechant token${total === 1 ? '' : 's'}${bonusNote} (${st.ai.runechants} active).`,
    'ai',
    RUNECHANT_TOKEN,
  );
  return total;
}

function resolveNonAttackAction(st, card, fromArsenal) {
  st.ai.revealedCards.push({
    card,
    role: fromArsenal ? 'NON-ATK (ARSENAL)' : 'NON-ATTACK ACTION',
    badgeColor: 'bg-violet-500 text-white',
  });
  if (!st.ai.graveyard) st.ai.graveyard = [];
  st.ai.graveyard.push(card);
  st.ai.playedNonAttackThisTurn = true;

  const eff = card.nonAttackEffect || {};
  const fromTag = fromArsenal ? ' from Arsenal' : '';

  if (eff.type === 'mordredTide') {
    const bonus = eff.bonus || 1;
    st.ai.mordredTideBonus = (st.ai.mordredTideBonus || 0) + bonus;
    addLog(
      st,
      `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — Whenever Runechants are created this turn, create +${bonus} extra!`,
      'ai',
      card,
    );
  } else if (eff.type === 'createRunechants') {
    addLog(
      st,
      `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action).`,
      'ai',
      card,
    );
    createAIRunechants(st, eff.count || 1, card.name);
  } else if (eff.type === 'tutorAndRunechant') {
    let tutorNote = '';
    const atkIdx = st.ai.deck.findIndex((c) => !c.isNonAttackAction && !c.isAttackReaction);
    if (atkIdx !== -1) {
      const [tutored] = st.ai.deck.splice(atkIdx, 1);
      if (st.ai.hand.length > 0) {
        st.ai.hand.sort((a, b) => (a.attack || 0) - (b.attack || 0));
        const discarded = st.ai.hand.shift();
        st.ai.graveyard.push(discarded);
        tutorNote = ` — Discards ${discarded.name} to tutor ${tutored.name}!`;
      } else {
        tutorNote = ` — Tutors ${tutored.name}!`;
      }
      st.ai.hand.push(tutored);
    }
    addLog(
      st,
      `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action)${tutorNote}`,
      'ai',
      card,
    );
    createAIRunechants(st, eff.runechants || 1, card.name);
  } else if (eff.type === 'nextWeaponBuff') {
    const prev = st.ai.nextWeaponBuff || { power: 0, goAgain: false, onHitGoAgain: false, onHitDraw: false, onHitDesc: '', sources: [] };
    prev.power += eff.power || 0;
    if (eff.goAgain) prev.goAgain = true;
    if (eff.onHitGoAgain) prev.onHitGoAgain = true;
    if (eff.onHitDraw) prev.onHitDraw = true;
    if (eff.onHitDesc) prev.onHitDesc = prev.onHitDesc ? `${prev.onHitDesc} | ${eff.onHitDesc}` : eff.onHitDesc;
    prev.sources.push(card.name);
    st.ai.nextWeaponBuff = prev;

    const parts = [];
    if (eff.power) parts.push(`+${eff.power} Power`);
    if (eff.goAgain) parts.push('Go Again');
    if (eff.onHitDraw) parts.push('On-Hit: Draw & Go Again');
    addLog(
      st,
      `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — Next weapon attack gains ${parts.join(', ') || 'a buff'}!`,
      'ai',
      card,
    );
  } else if (eff.type === 'nextAttackBuff') {
    const prev = st.ai.nextAttackBuff || {
      power: 0,
      dominate: false,
      arrowOnly: false,
      onHit: false,
      createsBloodrotOnHit: false,
      onHitDesc: '',
      sources: [],
    };
    prev.power += eff.power || 0;
    if (eff.dominate) prev.dominate = true;
    if (eff.arrowOnly) prev.arrowOnly = true;
    if (eff.onHit) prev.onHit = true;
    if (eff.createsBloodrotOnHit) prev.createsBloodrotOnHit = true;
    if (eff.onHitDesc) prev.onHitDesc = prev.onHitDesc ? `${prev.onHitDesc} | ${eff.onHitDesc}` : eff.onHitDesc;
    prev.sources.push(card.name);
    st.ai.nextAttackBuff = prev;

    let optNote = '';
    if (eff.opt) {
      optNote = performAIOpt1(st, card.name);
    }

    const parts = [];
    if (eff.power) parts.push(`+${eff.power} Power`);
    if (eff.dominate) parts.push('Dominate');
    if (eff.onHitDesc) parts.push(eff.onHitDesc);
    const targetWord = eff.arrowOnly ? 'Next arrow attack' : 'Next attack';
    addLog(
      st,
      `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — ${targetWord} gains ${parts.join(', ') || 'a buff'}${optNote}!`,
      'ai',
      card,
    );
  } else if (eff.type === 'highOctane') {
    st.ai.highOctaneActive = true;
    addLog(
      st,
      `⚡ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — Gains +1 AP whenever Boosting this turn!`,
      'ai',
      card,
    );
  } else if (eff.type === 'nockTheDeathwhistle' || eff.type === 'tutorArrowToArsenal') {
    // Official Nock the Deathwhistle:
    // "Search your deck for an arrow card, reveal it, then shuffle your deck and put it on top of your deck.
    //  Reload (If you have no cards in your arsenal, you may put a card from your hand face-down into your arsenal.)
    //  Go again."
    const willReloadOneCard = !st.ai.arsenal && st.ai.hand.length > 0 && !st.ai.heroAbilityUsedThisTurn;
    const sortedHandPitches = [...st.ai.hand].map((c) => c.pitch || 0).sort((a, b) => a - b);
    const handAfterReload = willReloadOneCard ? sortedHandPitches.slice(1) : sortedHandPitches;
    const projectedPitch = st.ai.floatingPitch + handAfterReload.reduce((s, p) => s + p, 0);
    const hasPumpActive = (st.ai.nextAttackBuff?.power || 0) > 0;

    let bestArrowIdx = -1;
    let bestArrowScore = -Infinity;
    st.ai.deck.forEach((c, idx) => {
      if (!isArrowCard(c)) return;
      const affordable = (c.cost || 0) <= projectedPitch ? 50 : -20;
      const boltnBonus = c.isBoltnShot && hasPumpActive ? 15 : 0;
      const ledgerBonus = c.name.includes('Red in the Ledger') ? 10 : 0;
      const onHitBonus = c.onHit ? 6 : 0;
      const score = affordable + (c.attack || 0) * 3 + boltnBonus + ledgerBonus + onHitBonus;
      if (score > bestArrowScore) {
        bestArrowScore = score;
        bestArrowIdx = idx;
      }
    });

    let tutorNote = ' — No Arrow cards remaining in deck.';
    if (bestArrowIdx !== -1) {
      const [tutoredArrow] = st.ai.deck.splice(bestArrowIdx, 1);
      shuffleAIDeck(st);
      st.ai.deck.push(tutoredArrow);
      st.ai.topDeckKnown = 'arrow';
      st.ai.revealedCards.push({
        card: tutoredArrow,
        role: 'TUTORED (TOP DECK)',
        badgeColor: 'bg-sky-400 text-slate-950',
      });
      tutorNote = ` — Searches deck, reveals ${tutoredArrow.name}, shuffles deck, and puts ${tutoredArrow.name} on top of deck!`;
    } else {
      shuffleAIDeck(st);
    }

    addLog(
      st,
      `🏹 ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action)${tutorNote}`,
      'ai',
      card,
    );

    performAIReload(st, card.name);
  } else {
    addLog(
      st,
      `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action).`,
      'ai',
      card,
    );
  }

  if (card.goAgain) {
    st.ai.ap += 1;
    addLog(st, `${card.name} has Go Again → AI gains +1 AP.`, 'ai');
  }
}

function triggerRunechantsOrActivateChain(st, attackChain, bonusArcane = 0) {
  const rcCount = st.ai.runechants || 0;
  const totalArcane = rcCount + (bonusArcane || 0);
  if (totalArcane > 0) {
    st.ai.runechants = 0;
    st.ai.pendingChainAttack = attackChain;

    let triggerLabel;
    if (rcCount > 0 && bonusArcane > 0) {
      triggerLabel = `${attackChain.cardName} (${bonusArcane} Arcane) + Runechants (×${rcCount})`;
    } else if (bonusArcane > 0) {
      triggerLabel = `${attackChain.cardName} (Arcane Trigger)`;
    } else {
      triggerLabel = `Runechant Tokens (×${rcCount})`;
    }

    st.chain = {
      active: true,
      linkNumber: attackChain.linkNumber,
      attacker: 'ai',
      cardName: triggerLabel,
      cardObj: rcCount > 0 ? RUNECHANT_TOKEN : attackChain.cardObj,
      attackPower: totalArcane,
      frailtyPenalty: 0,
      fromArsenal: false,
      arcane: true,
      isRunechantTrigger: true,
      goAgain: false,
      goAgainOnHit: false,
      dominate: false,
      overpower: false,
      onHit: false,
      onHitDesc: `Triggered by ${attackChain.cardName}! Resolve Arcane Barrier before blocking the ${attackChain.attackPower}-power physical attack.`,
      onHitTokens: { bloodrot: false, frailty: false, inertia: false },
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      aiAttackPhase: 'defend',
      aiAtkReactCards: [],
      aiAtkReactBonus: 0,
      playerAtkReactBonus: 0,
      playerBlockInput: 0,
      playerDefReactInput: 0,
    };
    addLog(
      st,
      `✨ ${triggerLabel} triggers for ${totalArcane} Arcane Damage before ${attackChain.cardName}'s physical attack!`,
      'ai',
      rcCount > 0 ? RUNECHANT_TOKEN : attackChain.cardObj,
    );
  } else {
    st.chain = attackChain;
  }
}

function canAffordCard(st, cand, reservedUid = null) {
  const otherHandCards = st.ai.hand.filter(
    (c, i) => !(cand.source === 'hand' && i === cand.index) && (!reservedUid || c.uid !== reservedUid),
  );
  const effectiveCost = getEffectiveCardCost(st, cand.card);

  if (cand.card.discardRandom) {
    // Must leave at least 1 card in hand to fulfill the additional random discard cost
    if (otherHandCards.length === 0) return false;
    const sortedByPitchDesc = [...otherHandCards].sort((a, b) => b.pitch - a.pitch);
    const pitchableCards = sortedByPitchDesc.slice(0, -1);
    const maxPitchKeepingOne = st.ai.floatingPitch + pitchableCards.reduce((sum, c) => sum + c.pitch, 0);
    return maxPitchKeepingOne >= effectiveCost;
  }

  const maxAvailablePitch = st.ai.floatingPitch + otherHandCards.reduce((sum, c) => sum + c.pitch, 0);
  return maxAvailablePitch >= effectiveCost;
}

function pickIyslanderReservedArsenalUid(st) {
  if (st.ai.archetypeId !== 'wizard') return null;
  // Already has a Blue Instant ready in Arsenal!
  if (isIyslanderArsenalInstant(st.ai.arsenal)) return null;
  // If she has guaranteed lethal from hand/arsenal right now using her full hand, go for lethal!
  const hasLethalNow = st.ai.hand.some(
    (card, index) => (card.attack || 0) >= st.player.life && canAffordCard(st, { source: 'hand', index, card }),
  );
  if (hasLethalNow) return null;

  // Pick the best Blue card in hand to reserve strictly for Arsenal (Blue Ice first, lowest cost first)
  const blueCandidates = st.ai.hand.filter((c) => isIyslanderArsenalInstant(c));
  if (blueCandidates.length === 0) return null;

  blueCandidates.sort((a, b) => {
    const aIce = isIceCard(a) ? 1 : 0;
    const bIce = isIceCard(b) ? 1 : 0;
    if (aIce !== bIce) return bIce - aIce;
    return (a.cost || 0) - (b.cost || 0);
  });
  return blueCandidates[0].uid || null;
}

function isArrowCard(card) {
  if (!card) return false;
  return (card.cardType || '').toLowerCase().includes('arrow');
}

function clearAIArsenalModifiers(st) {
  st.ai.arsenalFaceUp = false;
  st.ai.arsenalBonusPower = 0;
  st.ai.arsenalBonusSources = [];
  st.ai.arsenalDominate = false;
  st.ai.arsenalLoadedFaceUpThisTurn = false;
}

function shuffleAIDeck(st) {
  for (let i = st.ai.deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [st.ai.deck[i], st.ai.deck[j]] = [st.ai.deck[j], st.ai.deck[i]];
  }
  st.ai.topDeckKnown = null;
}

function performAIOpt1(st, sourceLabel) {
  if (!st.ai.deck || st.ai.deck.length === 0) return '';
  const topCard = st.ai.deck[st.ai.deck.length - 1];
  const wantsArrowForHeroAbility = st.ai.archetypeId === 'ranger' && !st.ai.heroAbilityUsedThisTurn;
  const keepOnTop = wantsArrowForHeroAbility
    ? isArrowCard(topCard)
    : (isArrowCard(topCard) || (topCard.pitch || 0) >= 3);

  if (keepOnTop) {
    st.ai.topDeckKnown = isArrowCard(topCard) ? 'arrow' : 'nonArrow';
    return ` (${sourceLabel} Opt 1: kept top card on top)`;
  }
  const moved = st.ai.deck.pop();
  st.ai.deck.unshift(moved);
  st.ai.topDeckKnown = null;
  return ` (${sourceLabel} Opt 1: put top card on bottom)`;
}

function performAIReload(st, sourceLabel) {
  // Reload: "If you have no cards in your arsenal, you may put a card from your hand face-down into your arsenal."
  if (st.ai.arsenal || st.ai.hand.length === 0) return false;

  const isAzalea = st.ai.archetypeId === 'ranger';
  const willSpinHeroAbility = isAzalea && !st.ai.heroAbilityUsedThisTurn && st.ai.deck.length > 0;

  if (isAzalea && !willSpinHeroAbility) {
    // Hero ability already used this turn: check if Azalea prefers loading face-up via Bull's Eye Bracers (+1 Power)
    // or Death Dealer (+1 card draw — e.g. drawing the arrow Nock just put on top of deck!) instead of face-down Reload.
    const handArrows = st.ai.hand.filter((c) => isArrowCard(c));
    if (handArrows.length > 0) {
      const bracers = (st.ai.equipment || []).find((eq) => eq.name === "Bull's Eye Bracers" && !eq.broken);
      const hasBoltnShot = handArrows.some((c) => c.isBoltnShot);
      if (bracers && (hasBoltnShot || st.ai.weaponUsedThisTurn)) {
        return false;
      }
      if (!st.ai.weaponUsedThisTurn) {
        const bestPitchExcludingOneArrow = (() => {
          const arrowUid = handArrows[0].uid;
          return st.ai.floatingPitch + st.ai.hand.filter((c) => c.uid !== arrowUid).reduce((s, c) => s + (c.pitch || 0), 0);
        })();
        if (bestPitchExcludingOneArrow >= 1) {
          return false;
        }
      }
    }
  }

  let chosenIdx = 0;
  if (willSpinHeroAbility) {
    // Put lowest-value fodder card into Arsenal so Azalea's Hero Ability swaps it to bottom of deck for top-of-deck Dominate Arrow!
    let worstScore = Infinity;
    st.ai.hand.forEach((c, idx) => {
      const isPump = c.isNonAttackAction ? 25 : 0;
      const pitchVal = (c.pitch || 0) * 8;
      const zeroCostArrow = isArrowCard(c) && (c.cost || 0) === 0 ? 4 : 0;
      const score = isPump + pitchVal + zeroCostArrow + (c.attack || 0);
      if (score < worstScore) {
        worstScore = score;
        chosenIdx = idx;
      }
    });
  } else {
    // Put best playable Arrow (or highest-impact card for next turn) face-down into Arsenal
    let bestScore = -Infinity;
    st.ai.hand.forEach((c, idx) => {
      const otherPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, x, i) => (i === idx ? s : s + (x.pitch || 0)), 0);
      const arrowBonus = isArrowCard(c) ? 40 : 0;
      const affordBonus = (c.cost || 0) <= otherPitch ? 25 : 0;
      const boltnBonus = c.isBoltnShot && (st.ai.nextAttackBuff?.power || 0) > 0 ? 20 : 0;
      const score = arrowBonus + affordBonus + boltnBonus + (c.attack || 0) * 3 - (c.pitch === 3 ? 10 : 0);
      if (score > bestScore) {
        bestScore = score;
        chosenIdx = idx;
      }
    });
  }

  const [reloaded] = st.ai.hand.splice(chosenIdx, 1);
  st.ai.arsenal = reloaded;
  clearAIArsenalModifiers(st);
  addLog(
    st,
    `📥 Reload (${sourceLabel}): ${st.ai.name} puts a card from hand face-down into Arsenal.`,
    'ai',
  );
  return true;
}

function syncBoltnShotChainState(chain) {
  if (!chain || !chain.cardObj || !chain.cardObj.isBoltnShot) return;
  const basePower = chain.baseAttackPower ?? (chain.cardObj.attack || 4);
  const isBuffedAboveBase = chain.attackPower > basePower;
  chain.goAgain = isBuffedAboveBase || !!chain.goAgainFromEffect;
  chain.reloadOnHit = isBuffedAboveBase;
  const baseHitDesc = chain.baseOnHitDesc || '';
  const reloadDesc = `Hit (Bolt'n' Shot > ${basePower} base): Reload (put a card from hand face-down into empty Arsenal)!`;
  if (isBuffedAboveBase) {
    chain.onHit = true;
    chain.onHitDesc = baseHitDesc ? `${baseHitDesc} | ${reloadDesc}` : reloadDesc;
  } else {
    chain.onHit = !!chain.baseOnHit;
    chain.onHitDesc = baseHitDesc;
  }
}

function canAzaleaStillFireArrowAfterBuff(st, buffHandIdx) {
  const remHand = st.ai.hand.filter((_, i) => i !== buffHandIdx);
  const remPitch = st.ai.floatingPitch + remHand.reduce((s, c) => s + (c.pitch || 0), 0);
  const deepBlue = (st.ai.equipment || []).find((eq) => eq.name === 'Deep Blue' && !eq.broken);
  const bracers = (st.ai.equipment || []).find((eq) => eq.name === "Bull's Eye Bracers" && !eq.broken);

  if (st.ai.arsenal && isArrowCard(st.ai.arsenal)) {
    const cost = st.ai.arsenal.cost || 0;
    return remPitch >= cost || (!!deepBlue && remHand.length >= 1);
  }
  if (!st.ai.heroAbilityUsedThisTurn && st.ai.arsenal && st.ai.deck.length > 0) {
    return remPitch >= 1 || st.ai.deck.some((c) => isArrowCard(c) && (c.cost || 0) === 0);
  }
  if (!st.ai.arsenal) {
    const arrows = remHand.filter((c) => isArrowCard(c));
    if (arrows.length === 0) return false;
    return arrows.some((arr) => {
      const pitchExcl = st.ai.floatingPitch + remHand.filter((c) => c.uid !== arr.uid).reduce((s, c) => s + (c.pitch || 0), 0);
      const cost = arr.cost || 0;
      if (bracers && pitchExcl >= cost) return true;
      if (!st.ai.weaponUsedThisTurn && (pitchExcl >= 1 + cost || (!!deepBlue && remHand.length >= 2))) return true;
      return false;
    });
  }
  return false;
}

function activateAzaleaDeepBlue(st, protectedUid = null) {
  const deepBlue = (st.ai.equipment || []).find((eq) => eq.name === 'Deep Blue' && !eq.broken);
  if (!deepBlue || st.ai.hand.length === 0) return false;

  let bottomIdx = -1;
  let worstScore = Infinity;
  st.ai.hand.forEach((c, idx) => {
    if (protectedUid && c.uid === protectedUid) return;
    const score = (c.pitch || 0) * 10 + (c.isNonAttackAction ? 15 : 0) + (c.attack || 0);
    if (score < worstScore) {
      worstScore = score;
      bottomIdx = idx;
    }
  });
  if (bottomIdx === -1) return false;

  const [bottomed] = st.ai.hand.splice(bottomIdx, 1);
  st.ai.deck.unshift(bottomed);
  deepBlue.broken = true;
  st.ai.floatingPitch += 3;

  const eqSnap = {
    name: deepBlue.name,
    cost: 0,
    block: 0,
    art: deepBlue.art || 'armor_gear',
    img: deepBlue.img || '',
    rarity: deepBlue.rarity || 'C',
    cardType: 'Equipment • Chest',
    text: deepBlue.text,
  };
  st.ai.revealedCards.push({
    card: eqSnap,
    role: 'DEEP BLUE (+3●)',
    badgeColor: 'bg-sky-500 text-slate-950',
  });
  addLog(
    st,
    `🌊 Deep Blue: ${st.ai.name} puts a card from hand on the bottom of her deck & destroys Deep Blue → gains 3 resources (${st.ai.floatingPitch} floating). Go again.`,
    'ai',
    eqSnap,
  );
  return true;
}

function runAzaleaPreAttackStep(st) {
  if (st.ai.archetypeId !== 'ranger' || st.ai.ap <= 0) return false;

  // 1. If a Non-Attack Action (Nock / Lace / Read the Glide Path) is sitting in Arsenal, play it immediately to free Arsenal!
  if (st.ai.arsenal && st.ai.arsenal.isNonAttackAction) {
    const arsCand = { source: 'arsenal', index: -1, card: st.ai.arsenal };
    if (canAffordCard(st, arsCand, null)) {
      const card = st.ai.arsenal;
      st.ai.arsenal = null;
      clearAIArsenalModifiers(st);
      const cost = getEffectiveCardCost(st, card);
      while (st.ai.floatingPitch < cost && st.ai.hand.length > 0) {
        st.ai.hand.sort((a, b) => (b.pitch || 0) - (a.pitch || 0));
        const toPitch = st.ai.hand.shift();
        st.ai.floatingPitch += toPitch.pitch;
        st.ai.pitchZone.push(toPitch);
        if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
        st.ai.pitchedThisTurn.push(toPitch);
        st.ai.revealedCards.push({
          card: toPitch,
          role: `PITCHED (+${toPitch.pitch})`,
          badgeColor: 'bg-amber-500 text-slate-950',
        });
      }
      st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - cost);
      st.ai.ap -= 1;
      resolveNonAttackAction(st, card, true);
      return true;
    }
  }

  // 2. Check Nock the Deathwhistle in Hand (play BEFORE Azalea Hero Ability when Arsenal is empty or not yet Dominate-locked!)
  const nockIdx = st.ai.hand.findIndex(
    (c) => c.isNonAttackAction && (c.nonAttackEffect?.type === 'nockTheDeathwhistle' || c.nonAttackEffect?.type === 'tutorArrowToArsenal'),
  );
  if (nockIdx !== -1) {
    const arsenalLockedReadyArrow =
      st.ai.arsenal &&
      isArrowCard(st.ai.arsenal) &&
      (st.ai.arsenalDominate || st.ai.arsenalLoadedFaceUpThisTurn || st.ai.heroAbilityUsedThisTurn);
    if (!arsenalLockedReadyArrow) {
      const otherCards = st.ai.hand.filter((_, i) => i !== nockIdx);
      const willReload = !st.ai.arsenal && otherCards.length > 0 && !st.ai.heroAbilityUsedThisTurn;
      const sortedPitches = otherCards.map((c) => c.pitch || 0).sort((a, b) => a - b);
      const pitchAfter = st.ai.floatingPitch + (willReload ? sortedPitches.slice(1) : sortedPitches).reduce((s, p) => s + p, 0);
      const deckHasAffordableArrow = st.ai.deck.some((c) => isArrowCard(c) && (c.cost || 0) <= pitchAfter);
      if (deckHasAffordableArrow || (!st.ai.arsenal && otherCards.length === 0)) {
        const [nockCard] = st.ai.hand.splice(nockIdx, 1);
        st.ai.ap -= 1;
        resolveNonAttackAction(st, nockCard, false);
        return true;
      }
    }
  }

  // 3. Check 0-cost Arrow Buff Non-Attack Actions in Hand!
  //    Play Red buffs (e.g. Lace with Bloodrot) before spending Yellow/Blue pitch cards if that pitch is needed for a 2-arrow turn!
  const buffIndices = st.ai.hand
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => c.isNonAttackAction && c.nonAttackEffect?.type === 'nextAttackBuff' && (c.cost || 0) <= st.ai.floatingPitch)
    .sort((a, b) => (a.c.pitch || 1) - (b.c.pitch || 1) || (b.c.nonAttackEffect?.power || 0) - (a.c.nonAttackEffect?.power || 0));

  for (const { c, idx } of buffIndices) {
    if ((c.pitch || 1) >= 2) {
      const alreadyBuffed = (st.ai.nextAttackBuff?.power || 0) > 0;
      const boots = (st.ai.equipment || []).find((eq) => eq.name === "Bolt'n Boots" && !eq.broken);
      const remHand = st.ai.hand.filter((_, i) => i !== idx);
      const remArrows = remHand.filter((x) => isArrowCard(x));
      if (alreadyBuffed && boots && st.ai.arsenal && isArrowCard(st.ai.arsenal) && !st.ai.arsenal.isBoltnShot && remArrows.length >= 1) {
        // Check if playing this Yellow/Blue buff would leave insufficient pitch to fire Arsenal Arrow + pay 1 for Bolt'n Boots while keeping a follow-up Arrow!
        const keepUid = remArrows[0].uid;
        const pitchWithoutThisCard = st.ai.floatingPitch + remHand.filter((x) => x.uid !== keepUid).reduce((s, x) => s + (x.pitch || 0), 0);
        const neededForArrowAndBoots = (st.ai.arsenal.cost || 0) + 1;
        if (pitchWithoutThisCard < neededForArrowAndBoots) {
          continue;
        }
      }
    }
    if (canAzaleaStillFireArrowAfterBuff(st, idx)) {
      st.ai.hand.splice(idx, 1);
      st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - (c.cost || 0));
      st.ai.ap -= 1;
      resolveNonAttackAction(st, c, false);
      return true;
    }
  }

  // 4. Skullbone Crosswrap: "Once per Turn Action — Turn a face-down card in your arsenal face-up: Opt 1. Go again."
  const crosswrap = (st.ai.equipment || []).find((eq) => eq.name === 'Skullbone Crosswrap' && !eq.broken);
  if (crosswrap && !st.ai.crosswrapUsedThisTurn && st.ai.arsenal && !st.ai.arsenalFaceUp) {
    const skipBecauseNockAlreadySetTopArrow = !st.ai.heroAbilityUsedThisTurn && st.ai.topDeckKnown === 'arrow';
    if (!skipBecauseNockAlreadySetTopArrow) {
      st.ai.crosswrapUsedThisTurn = true;
      st.ai.arsenalFaceUp = true;
      const eqSnap = {
        name: crosswrap.name,
        cost: 0,
        block: crosswrap.block,
        art: crosswrap.art || 'armor_gear',
        img: crosswrap.img || '',
        rarity: crosswrap.rarity || 'L',
        cardType: 'Equipment • Head',
        text: crosswrap.text,
      };
      st.ai.revealedCards.push({
        card: eqSnap,
        role: 'CROSSWRAP (OPT 1)',
        badgeColor: 'bg-violet-500 text-white',
      });
      st.ai.revealedCards.push({
        card: st.ai.arsenal,
        role: 'ARSENAL (FACE-UP)',
        badgeColor: 'bg-amber-500 text-slate-950',
      });
      const optNote = performAIOpt1(st, 'Skullbone Crosswrap');
      addLog(
        st,
        `💀 Skullbone Crosswrap: ${st.ai.name} turns ${st.ai.arsenal.name} face-up in Arsenal${optNote}. Go again.`,
        'ai',
        st.ai.arsenal,
      );
      return true;
    }
  }

  // 5. Azalea Hero Ability: "Once per Turn Action — 0: Put a card from your arsenal on the bottom of your deck.
  //    If you do, put the top card of your deck face-up into your arsenal. If it's an arrow card, it gains dominate until end of turn. Go again."
  if (!st.ai.heroAbilityUsedThisTurn && st.ai.arsenal && st.ai.deck.length > 0 && !st.ai.arsenalLoadedFaceUpThisTurn) {
    const availPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);
    const arsIsPlayableArrow = isArrowCard(st.ai.arsenal) && (st.ai.arsenal.cost || 0) <= availPitch;
    const topCard = st.ai.deck[st.ai.deck.length - 1];
    const knownTopPlayableArrow = st.ai.topDeckKnown === 'arrow' && isArrowCard(topCard) && (topCard.cost || 0) <= availPitch;

    if (knownTopPlayableArrow || (!arsIsPlayableArrow && st.ai.topDeckKnown !== 'nonArrow')) {
      st.ai.heroAbilityUsedThisTurn = true;
      const oldArs = st.ai.arsenal;
      const oldArsWasFaceUp = !!st.ai.arsenalFaceUp;
      clearAIArsenalModifiers(st);
      st.ai.deck.unshift(oldArs);

      const newArs = st.ai.deck.pop();
      st.ai.topDeckKnown = null;
      st.ai.arsenal = newArs;
      st.ai.arsenalFaceUp = true;
      const gainsDominate = isArrowCard(newArs);
      st.ai.arsenalDominate = gainsDominate;

      st.ai.revealedCards.push({
        card: newArs,
        role: gainsDominate ? 'AZALEA (DOMINATE)' : 'AZALEA (FACE-UP)',
        badgeColor: gainsDominate ? 'bg-amber-500 text-slate-950' : 'bg-slate-600 text-white',
      });

      addLog(
        st,
        `🎯 ${st.ai.name} Hero Ability: Puts ${oldArsWasFaceUp ? oldArs.name : 'Arsenal card'} on bottom of deck and flips ${newArs.name} face-up into Arsenal${
          gainsDominate ? ' — Arrow gains DOMINATE until end of turn!' : ' (not an Arrow — no Dominate).'
        } Go again.`,
        'ai',
        newArs,
      );
      return true;
    }
  }

  // 6. If Arsenal is empty, load an Arrow from Hand via Bull's Eye Bracers or (Deep Blue +) Death Dealer!
  if (!st.ai.arsenal) {
    const arrowEntries = st.ai.hand
      .map((card, idx) => ({ card, idx }))
      .filter(({ card }) => isArrowCard(card));
    if (arrowEntries.length === 0) return false;

    const hasActivePump = (st.ai.nextAttackBuff?.power || 0) > 0;
    const bracers = (st.ai.equipment || []).find((eq) => eq.name === "Bull's Eye Bracers" && !eq.broken);
    const deepBlue = (st.ai.equipment || []).find((eq) => eq.name === 'Deep Blue' && !eq.broken);

    const scoreArrowToLoad = (card, bonusPowerFromLoader = 0) => {
      const totalBuff = (st.ai.nextAttackBuff?.power || 0) + bonusPowerFromLoader;
      const boltnActive = card.isBoltnShot && totalBuff > 0 ? 30 : 0;
      const ledgerBonus = card.name.includes('Red in the Ledger') ? 8 : 0;
      const onHitBonus = card.onHit ? 5 : 0;
      return boltnActive + (card.attack || 0) * 3 + ledgerBonus + onHitBonus;
    };

    // Check if Bull's Eye Bracers should be used (0 cost, +1 Power, face-up, Go again)
    const affordableForBracers = arrowEntries
      .filter(({ card, idx }) => {
        const otherPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c, i) => (i === idx ? s : s + (c.pitch || 0)), 0);
        return otherPitch >= (card.cost || 0);
      })
      .sort((a, b) => scoreArrowToLoad(b.card, 1) - scoreArrowToLoad(a.card, 1));

    const canAffordDeathDealerPlusAnArrow = !st.ai.weaponUsedThisTurn && arrowEntries.some(({ card, idx }) => {
      const otherPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c, i) => (i === idx ? s : s + (c.pitch || 0)), 0);
      return otherPitch >= 1 + (card.cost || 0) || (!!deepBlue && st.ai.hand.length >= 2);
    });

    const wantsBracersNow =
      bracers &&
      affordableForBracers.length > 0 &&
      ((affordableForBracers[0].card.isBoltnShot && !hasActivePump) ||
        st.ai.weaponUsedThisTurn ||
        !canAffordDeathDealerPlusAnArrow);

    if (wantsBracersNow) {
      const pick = affordableForBracers[0];
      const [loadedArrow] = st.ai.hand.splice(pick.idx, 1);
      bracers.broken = true;
      st.ai.arsenal = loadedArrow;
      st.ai.arsenalFaceUp = true;
      st.ai.arsenalLoadedFaceUpThisTurn = true;
      st.ai.arsenalBonusPower = 1;
      st.ai.arsenalBonusSources = ["Bull's Eye Bracers"];
      st.ai.arsenalDominate = false;

      const eqSnap = {
        name: bracers.name,
        cost: 0,
        block: 0,
        art: bracers.art || 'armor_gear',
        img: bracers.img || '',
        rarity: bracers.rarity || 'C',
        cardType: 'Equipment • Arms',
        text: bracers.text,
      };
      st.ai.revealedCards.push({
        card: eqSnap,
        role: 'BRACERS (+1⚔️)',
        badgeColor: 'bg-amber-500 text-slate-950',
      });
      st.ai.revealedCards.push({
        card: loadedArrow,
        role: 'ARSENAL (+1⚔️ UP)',
        badgeColor: 'bg-red-500 text-white',
      });
      addLog(
        st,
        `🏹 Bull's Eye Bracers: ${st.ai.name} destroys Bull's Eye Bracers to load ${loadedArrow.name} face-up into Arsenal with +1 Power until end of turn! Go again.`,
        'ai',
        loadedArrow,
      );
      return true;
    }

    // Otherwise use Death Dealer: "Once per Turn Action — 1: If you have no cards in your arsenal,
    // you may put an arrow card from your hand face-up into your arsenal. If you do, draw a card. Go again."
    if (!st.ai.weaponUsedThisTurn) {
      const sortedForBow = [...arrowEntries].sort((a, b) => scoreArrowToLoad(b.card, 0) - scoreArrowToLoad(a.card, 0));
      let bowPick = sortedForBow.find(({ card, idx }) => {
        const otherPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c, i) => (i === idx ? s : s + (c.pitch || 0)), 0);
        return otherPitch >= 1 + (card.cost || 0);
      });

      // Crack Deep Blue first if we have >= 2 cards in hand and need 2+ resources for Death Dealer (1) + 1-cost Arrow (1)
      if (!bowPick && deepBlue && st.ai.hand.length >= 2) {
        const targetArrow = sortedForBow[0].card;
        if (activateAzaleaDeepBlue(st, targetArrow.uid)) {
          return true;
        }
      }

      if (!bowPick) {
        // Fallback: can at least pay 1 for Death Dealer (the drawn card may pay for a 1-cost arrow, or arrow costs 0)
        bowPick = sortedForBow.find(({ idx }) => {
          const otherPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c, i) => (i === idx ? s : s + (c.pitch || 0)), 0);
          return otherPitch >= 1;
        });
      }

      if (bowPick) {
        const targetUid = bowPick.card.uid;
        const pitchedNames = [];
        while (st.ai.floatingPitch < 1 && st.ai.hand.length > 1) {
          let pitchIdx = -1;
          let bestPitchScore = -Infinity;
          st.ai.hand.forEach((c, idx) => {
            if (c.uid === targetUid) return;
            const score = (c.pitch || 0) * 10 - (isArrowCard(c) ? 2 : 0);
            if (score > bestPitchScore) {
              bestPitchScore = score;
              pitchIdx = idx;
            }
          });
          if (pitchIdx === -1) break;
          const [toPitch] = st.ai.hand.splice(pitchIdx, 1);
          st.ai.floatingPitch += toPitch.pitch;
          st.ai.pitchZone.push(toPitch);
          if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
          st.ai.pitchedThisTurn.push(toPitch);
          pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
          st.ai.revealedCards.push({
            card: toPitch,
            role: `PITCHED (+${toPitch.pitch})`,
            badgeColor: 'bg-amber-500 text-slate-950',
          });
        }

        const loadIdx = st.ai.hand.findIndex((c) => c.uid === targetUid);
        if (st.ai.floatingPitch >= 1 && loadIdx !== -1) {
          const [loadedArrow] = st.ai.hand.splice(loadIdx, 1);
          st.ai.floatingPitch -= 1;
          st.ai.weaponUsedThisTurn = true;
          st.ai.arsenal = loadedArrow;
          clearAIArsenalModifiers(st);
          st.ai.arsenalFaceUp = true;
          st.ai.arsenalLoadedFaceUpThisTurn = true;

          const weapon = getActiveWeapon(ARCHETYPES[st.ai.archetypeId], st.format);
          if (pitchedNames.length > 0) {
            addLog(st, `${st.ai.name} pitches ${pitchedNames.join(', ')} for ${weapon.name}.`, 'ai');
          }
          drawAICards(st, st.ai.hand.length + 1);

          st.ai.revealedCards.push({
            card: weapon,
            role: 'DEATH DEALER (🏹)',
            badgeColor: 'bg-amber-500 text-slate-950',
          });
          st.ai.revealedCards.push({
            card: loadedArrow,
            role: 'ARSENAL (FACE-UP)',
            badgeColor: 'bg-red-500 text-white',
          });
          addLog(
            st,
            `🏹 ${weapon.name}: ${st.ai.name} pays 1, loads ${loadedArrow.name} face-up into Arsenal, draws 1 card (${st.ai.hand.length} in hand), and gains Go Again!`,
            'ai',
            loadedArrow,
          );
          return true;
        }
      }
    }
  }

  // 7. If Arsenal has a buffed 1-cost Arrow (eligible for Bolt'n Boots Go Again!) + another Arrow in hand,
  //    crack Deep Blue if needed to fund Arrow (1) + Bolt'n Boots (1) + follow-up!
  if (st.ai.arsenal && isArrowCard(st.ai.arsenal)) {
    const boots = (st.ai.equipment || []).find((eq) => eq.name === "Bolt'n Boots" && !eq.broken);
    const deepBlue = (st.ai.equipment || []).find((eq) => eq.name === 'Deep Blue' && !eq.broken);
    const totalBuff = (st.ai.nextAttackBuff?.power || 0) + (st.ai.arsenalBonusPower || 0);
    const arsCost = st.ai.arsenal.cost || 0;
    const handArrows = st.ai.hand.filter((c) => isArrowCard(c));
    if (
      deepBlue &&
      boots &&
      !st.ai.arsenal.isBoltnShot &&
      totalBuff > 0 &&
      arsCost >= 1 &&
      st.ai.floatingPitch < 2 &&
      handArrows.length >= 1 &&
      st.ai.hand.length >= 2 &&
      !st.ai.hand.some((c) => (c.pitch || 0) >= 2)
    ) {
      if (activateAzaleaDeepBlue(st, handArrows[0].uid)) {
        return true;
      }
    }
  }

  return false;
}

export function executeNextAIStep(st, depth = 0) {
  if (st.gameOver || st.activeTurn !== 'ai') return;

  if (st.ai.ap <= 0 || depth > 14) {
    finishAITurn(st);
    return;
  }

  const isAzalea = st.ai.archetypeId === 'ranger';
  if (isAzalea && runAzaleaPreAttackStep(st)) {
    executeNextAIStep(st, depth + 1);
    return;
  }

  const isIyslander = st.ai.archetypeId === 'wizard';
  const reservedArsenalUid = isIyslander ? pickIyslanderReservedArsenalUid(st) : null;
  const hasNonBlueArsenalToClear = isIyslander && st.ai.arsenal && !isIyslanderArsenalInstant(st.ai.arsenal);

  const candidates = [];
  if (!isAzalea) {
    st.ai.hand.forEach((card, idx) => {
      if (!card.isAttackReaction && (!reservedArsenalUid || card.uid !== reservedArsenalUid)) {
        candidates.push({ source: 'hand', index: idx, card });
      }
    });
  }
  if (st.ai.arsenal && !st.ai.arsenal.isAttackReaction) {
    // Iyslander keeps Blue non-attack actions in Arsenal to cast as Instants on the player's turn!
    if (!(isIyslander && isIyslanderArsenalInstant(st.ai.arsenal))) {
      candidates.push({ source: 'arsenal', index: -1, card: st.ai.arsenal });
    }
  }

  candidates.sort((a, b) => {
    if (isIyslander) {
      // #1 Priority: If a non-Blue card ever landed in Iyslander's Arsenal, clear it immediately so Arsenal opens up!
      if (hasNonBlueArsenalToClear && a.source !== b.source) {
        return a.source === 'arsenal' ? -1 : 1;
      }
      // Prefer playing Red/Yellow cards before extra Blue cards on her own turn
      const aSaveForArsenal = isIyslanderArsenalInstant(a.card) ? (isIceCard(a.card) ? 2 : 1) : 0;
      const bSaveForArsenal = isIyslanderArsenalInstant(b.card) ? (isIceCard(b.card) ? 2 : 1) : 0;
      if (aSaveForArsenal !== bSaveForArsenal) return aSaveForArsenal - bSaveForArsenal;
    }

    const aNonAtkGA = a.card.isNonAttackAction && a.card.goAgain ? 1 : 0;
    const bNonAtkGA = b.card.isNonAttackAction && b.card.goAgain ? 1 : 0;
    if (aNonAtkGA !== bNonAtkGA) return bNonAtkGA - aNonAtkGA;

    const aNonAtkNoGA = a.card.isNonAttackAction && !a.card.goAgain ? 1 : 0;
    const bNonAtkNoGA = b.card.isNonAttackAction && !b.card.goAgain ? 1 : 0;
    if (aNonAtkNoGA !== bNonAtkNoGA) return aNonAtkNoGA - bNonAtkNoGA;

    const aHasGA = !!(a.card.goAgain || a.card.goAgainOnSixDiscard);
    const bHasGA = !!(b.card.goAgain || b.card.goAgainOnSixDiscard);
    if (aHasGA !== bHasGA) return aHasGA ? -1 : 1;
    return (b.card.attack || 0) - (a.card.attack || 0);
  });

  let chosen = null;
  for (const cand of candidates) {
    if (canAffordCard(st, cand, reservedArsenalUid)) {
      chosen = cand;
      break;
    }
  }
  // Fallback: if Iyslander has a non-Blue card clogging Arsenal and couldn't afford it without pitching her reserved Blue, allow pitching to unclog Arsenal!
  if (!chosen && hasNonBlueArsenalToClear) {
    const arsCand = candidates.find((c) => c.source === 'arsenal');
    if (arsCand && canAffordCard(st, arsCand, null)) {
      chosen = arsCand;
    }
  }

  if (chosen) {
    const effectiveCost = getEffectiveCardCost(st, chosen.card);
    const arsenalBonusPower = chosen.source === 'arsenal' ? (st.ai.arsenalBonusPower || 0) : 0;
    const arsenalBonusSources = chosen.source === 'arsenal' ? [...(st.ai.arsenalBonusSources || [])] : [];
    const arsenalDominate = chosen.source === 'arsenal' ? !!st.ai.arsenalDominate : false;
    if (chosen.source === 'hand') {
      st.ai.hand.splice(chosen.index, 1);
    } else {
      st.ai.arsenal = null;
      clearAIArsenalModifiers(st);
    }

    // Check Elemental Fusion (reveal a matching element card from hand before pitching)
    let wasFused = false;
    const fusionEl = chosen.card.fusion || null;
    if (fusionEl) {
      const fuseCard = st.ai.hand.find((c) => c.element === fusionEl);
      if (fuseCard) {
        wasFused = true;
        const fuseIcon = fusionEl === 'ice' ? '❄️' : fusionEl === 'lightning' ? '⚡' : '🌿';
        st.ai.revealedCards.push({
          card: fuseCard,
          role: `FUSED (${fusionEl.toUpperCase()})`,
          badgeColor: fusionEl === 'ice' ? 'bg-cyan-400 text-slate-950' : 'bg-yellow-400 text-slate-950',
        });
        addLog(
          st,
          `${fuseIcon} ${st.ai.name} fuses ${chosen.card.name} by revealing ${fuseCard.name} from hand!`,
          'ai',
          fuseCard,
        );
      }
    }

    const pitchedNames = [];
    while (st.ai.floatingPitch < effectiveCost && st.ai.hand.length > 0) {
      let pitchIdx = -1;
      let bestPitchScore = -Infinity;
      st.ai.hand.forEach((c, idx) => {
        if (reservedArsenalUid && c.uid === reservedArsenalUid && st.ai.hand.length > 1) return;
        const score = (c.pitch || 0) * 10 - (isIyslander && isIceCard(c) ? 1 : 0);
        if (score > bestPitchScore) {
          bestPitchScore = score;
          pitchIdx = idx;
        }
      });
      if (pitchIdx === -1) pitchIdx = 0;
      const [toPitch] = st.ai.hand.splice(pitchIdx, 1);
      st.ai.floatingPitch += toPitch.pitch;
      st.ai.pitchZone.push(toPitch);
      if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
      st.ai.pitchedThisTurn.push(toPitch);
      pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);

      st.ai.revealedCards.push({
        card: toPitch,
        role: `PITCHED (+${toPitch.pitch})`,
        badgeColor: 'bg-amber-500 text-slate-950',
      });
    }

    st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - effectiveCost);
    st.ai.ap -= 1;

    if (pitchedNames.length > 0) {
      addLog(st, `${st.ai.name} pitches ${pitchedNames.join(', ')}.`, 'ai');
    }

    // Pure Frostbite disruption non-attack spell (e.g. Arctic Incarceration played on AI's own turn)
    if (chosen.card.isPureDisruptionSpell) {
      if (!st.ai.graveyard) st.ai.graveyard = [];
      st.ai.graveyard.push(chosen.card);
      st.ai.playedNonAttackThisTurn = true;
      st.ai.revealedCards.push({
        card: chosen.card,
        role: chosen.source === 'arsenal' ? 'ACTION (ARSENAL)' : 'ICE ACTION',
        badgeColor: 'bg-cyan-500 text-slate-950',
      });
      addLog(st, `❄️ ${st.ai.name} plays ${chosen.card.name}${chosen.source === 'arsenal' ? ' from Arsenal' : ''}!`, 'ai', chosen.card);
      if ((chosen.card.createsFrostbiteOnPlay || 0) > 0) {
        createPlayerFrostbite(st, chosen.card.createsFrostbiteOnPlay, chosen.card.name);
        if (!st.ai.turnHitTriggers) st.ai.turnHitTriggers = [];
        st.ai.turnHitTriggers.push(
          `❄️ FROSTBITE CREATED (${chosen.card.name}): Create ${chosen.card.createsFrostbiteOnPlay} Frostbite token under YOUR control (+1 cost to your next card or ability)!`,
        );
      }
      executeNextAIStep(st, depth + 1);
      return;
    }

    // Non-Attack Action: resolve effect directly without opening a combat chain / block step
    if (chosen.card.isNonAttackAction) {
      resolveNonAttackAction(st, chosen.card, chosen.source === 'arsenal');
      executeNextAIStep(st, depth + 1);
      return;
    }

    // Viserai hero ability: playing a Runeblade attack after a non-attack action creates a Runechant
    if (st.ai.archetypeId === 'runeblade' && st.ai.playedNonAttackThisTurn) {
      createAIRunechants(st, 1, `${st.ai.name} Ability`);
    }

    // Brute random discard & Rhinar Intimidate triggers
    let intimidateTriggers = chosen.card.intimidateOnPlay || 0;
    let gainedGoAgainFromDiscard = false;
    const intimidateSources = [];
    if (chosen.card.intimidateOnPlay) {
      intimidateSources.push(chosen.card.name);
    }

    if (chosen.card.discardRandom && st.ai.hand.length > 0) {
      const randIdx = Math.floor(Math.random() * st.ai.hand.length);
      const [discarded] = st.ai.hand.splice(randIdx, 1);
      if (!st.ai.graveyard) st.ai.graveyard = [];
      st.ai.graveyard.push(discarded);
      const isSixPlus = (discarded.attack || 0) >= 6;
      st.ai.revealedCards.push({
        card: discarded,
        role: isSixPlus ? 'DISCARDED (6+⚡)' : 'DISCARDED',
        badgeColor: isSixPlus ? 'bg-red-600 text-white' : 'bg-slate-600 text-white',
      });
      addLog(
        st,
        `🎲 ${st.ai.name} randomly discards ${discarded.name} (${discarded.attack || 0} Power)${isSixPlus ? ' — 6+ Power!' : ''}.`,
        'ai',
        discarded,
      );

      if (isSixPlus) {
        st.ai.discardedSixThisTurn = true;
        if (st.ai.archetypeId === 'brute') {
          intimidateTriggers += 1;
          intimidateSources.push(`${st.ai.name} Hero Ability (6+ discard)`);
        }
        if (chosen.card.goAgainOnSixDiscard) {
          gainedGoAgainFromDiscard = true;
          addLog(st, `⚡ ${chosen.card.name}: Discarded 6+ Power → gains Go Again!`, 'ai');
        }
        if (chosen.card.drawOnSixDiscard) {
          drawAICards(st, st.ai.hand.length + 1);
          addLog(st, `${chosen.card.name}: Discarded 6+ Power → ${st.ai.name} draws 1 card!`, 'ai');
        }
      } else if (chosen.card.goAgainOnSixDiscard) {
        addLog(st, `${chosen.card.name}: Discarded <6 Power → does NOT gain Go Again.`, 'system');
      }
    }

    if (intimidateTriggers > 0) {
      st.player.intimidatedThisTurn = (st.player.intimidatedThisTurn || 0) + intimidateTriggers;
      addLog(
        st,
        `😱 INTIMIDATE ×${intimidateTriggers} (${intimidateSources.join(' + ')})! Banish ${intimidateTriggers} random card${intimidateTriggers > 1 ? 's' : ''} from YOUR hand face-down before blocking (returns at end of ${st.ai.name}'s turn)!`,
        'ai',
        chosen.card,
      );
    }

    const nextLink = st.chain.linkNumber + 1;
    const fromArsenal = chosen.source === 'arsenal';
    const rawBuff = !chosen.card.arcane ? st.ai.nextAttackBuff : null;
    const attackBuff = rawBuff && (!rawBuff.arrowOnly || isArrowCard(chosen.card)) ? rawBuff : null;
    if (attackBuff) {
      st.ai.nextAttackBuff = null;
    }

    const baseCardAttack = chosen.card.attack || 0;
    const crucibleBonus = chosen.card.arcane ? tryActivateCrucibleBoost(st) : 0;
    const baseAttack = baseCardAttack + arsenalBonusPower + (attackBuff?.power || 0) + crucibleBonus;
    const frailtyCount = (!chosen.card.arcane && fromArsenal) ? (st.ai.tokens?.frailty || 0) : 0;
    const effectivePower = Math.max(0, baseAttack - frailtyCount);
    const actualPenalty = baseAttack - effectivePower;

    st.ai.revealedCards.push({
      card: chosen.card,
      role: fromArsenal ? `LINK #${nextLink} ARSENAL` : `LINK #${nextLink} ATTACK`,
      badgeColor: 'bg-red-500 text-white',
    });

    const effectiveGoAgain = !!chosen.card.goAgain || (wasFused && !!chosen.card.fusedGoAgain) || gainedGoAgainFromDiscard;
    const effectiveDominate = !!chosen.card.dominate || arsenalDominate || !!attackBuff?.dominate;
    const effectiveOnHit = !!chosen.card.onHit || (wasFused && !!chosen.card.fusedOnHit) || !!attackBuff?.onHit;
    let effectiveOnHitDesc = fusionEl
      ? (wasFused ? (chosen.card.fusedOnHitDesc || '') : '')
      : (chosen.card.onHitDesc || '');
    if (attackBuff?.onHitDesc) {
      effectiveOnHitDesc = effectiveOnHitDesc ? `${effectiveOnHitDesc} | ${attackBuff.onHitDesc}` : attackBuff.onHitDesc;
    }

    const highOctaneBonusAP = !!(st.ai.highOctaneActive && chosen.card.goAgain && !chosen.card.arcane);
    if (isIyslander && chosen.card.arcane) {
      st.ai.playedNonAttackThisTurn = true;
    }

    const attackChain = {
      active: true,
      linkNumber: nextLink,
      attacker: 'ai',
      cardName: chosen.card.name,
      cardObj: chosen.card,
      baseAttackPower: baseCardAttack,
      attackPower: effectivePower,
      frailtyPenalty: actualPenalty,
      fromArsenal,
      arcane: !!chosen.card.arcane,
      goAgain: effectiveGoAgain,
      goAgainFromEffect: effectiveGoAgain,
      goAgainOnHit: !!chosen.card.goAgainOnHit,
      reloadOnHit: false,
      highOctaneBonusAP,
      intimidatedPlayer: intimidateTriggers,
      intimidateSources,
      dominate: effectiveDominate,
      overpower: !!chosen.card.overpower,
      fusionElement: fusionEl,
      wasFused,
      baseOnHit: effectiveOnHit,
      baseOnHitDesc: effectiveOnHitDesc,
      onHit: effectiveOnHit,
      onHitDesc: effectiveOnHitDesc,
      createsFrostbiteOnHit: !!chosen.card.createsFrostbiteOnHit || (wasFused && !!chosen.card.fusedCreatesFrostbite),
      createsBloodrotOnHit: !!chosen.card.createsBloodrotOnHit || !!attackBuff?.createsBloodrotOnHit,
      onHitTokens: { bloodrot: false, frailty: false, inertia: false },
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      aiAttackPhase: 'defend',
      aiAtkReactCards: [],
      aiAtkReactBonus: 0,
      playerAtkReactBonus: 0,
      playerBlockInput: 0,
      playerDefReactInput: 0,
    };

    syncBoltnShotChainState(attackChain);

    const powerSources = [...arsenalBonusSources, ...(attackBuff?.sources || [])];
    const totalPowerBuff = arsenalBonusPower + (attackBuff?.power || 0);
    const buffTag = powerSources.length > 0 ? ` (+${totalPowerBuff} from ${powerSources.join(', ')})` : '';
    const domTag = arsenalDominate ? ' [Dominate — Azalea]' : '';
    const boltnTag = chosen.card.isBoltnShot
      ? (attackChain.attackPower > baseCardAttack
          ? ` [${attackChain.attackPower} > ${baseCardAttack} Base → Go Again & Hit: Reload!]`
          : ` [${attackChain.attackPower} ≤ ${baseCardAttack} Base → No Go Again]`)
      : '';
    const fusionLogTag = fusionEl ? (wasFused ? ' [Fused]' : ' (Unfused)') : '';
    addLog(
      st,
      `Chain Link ${nextLink}: ${st.ai.name} plays ${chosen.card.name}${fromArsenal ? ' from Arsenal' : ''} for ${effectivePower} ${chosen.card.arcane ? 'Arcane' : 'Attack'}${buffTag}${domTag}${boltnTag}${fusionLogTag}${actualPenalty > 0 ? ` (-${actualPenalty} from Frailty)` : ''}!`,
      'ai',
      chosen.card,
    );

    triggerRunechantsOrActivateChain(st, attackChain, chosen.card.bonusArcaneOnPlay || 0);
    return;
  }

  // Check Weapon Attack
  const arch = ARCHETYPES[st.ai.archetypeId];
  const weapon = getActiveWeapon(arch, st.format);
  const nonReservedHand = reservedArsenalUid
    ? st.ai.hand.filter((c) => c.uid !== reservedArsenalUid)
    : st.ai.hand;
  const totalPitchAvailable = st.ai.floatingPitch + nonReservedHand.reduce((s, c) => s + c.pitch, 0);

  const waningMoonLocked = weapon.name === 'Waning Moon' && !st.ai.playedNonAttackThisTurn;

  if (!st.ai.weaponUsedThisTurn && !weapon.isArcaneBoost && !weapon.isBow && !waningMoonLocked && totalPitchAvailable >= weapon.cost) {
    const pitchedNames = [];
    while (st.ai.floatingPitch < weapon.cost && st.ai.hand.length > 0) {
      let pitchIdx = -1;
      let bestPitch = -Infinity;
      st.ai.hand.forEach((c, idx) => {
        if (reservedArsenalUid && c.uid === reservedArsenalUid) return;
        if (c.pitch > bestPitch) {
          bestPitch = c.pitch;
          pitchIdx = idx;
        }
      });
      if (pitchIdx === -1) break;
      const [toPitch] = st.ai.hand.splice(pitchIdx, 1);
      st.ai.floatingPitch += toPitch.pitch;
      st.ai.pitchZone.push(toPitch);
      if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
      st.ai.pitchedThisTurn.push(toPitch);
      pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);

      st.ai.revealedCards.push({
        card: toPitch,
        role: `PITCHED (+${toPitch.pitch})`,
        badgeColor: 'bg-amber-500 text-slate-950',
      });
    }

    st.ai.floatingPitch -= weapon.cost;
    st.ai.ap -= 1;
    st.ai.weaponUsedThisTurn = true;

    if (pitchedNames.length > 0) {
      addLog(st, `${st.ai.name} pitches ${pitchedNames.join(', ')} for weapon.`, 'ai');
    }

    const nextLink = st.chain.linkNumber + 1;
    let weaponBonus = 0;
    let weaponBonusNote = '';
    const pitchedTurn = st.ai.pitchedThisTurn || [];
    if (weapon.bonusRule === 'earthPitch') {
      const pitchedEarth = pitchedTurn.some((c) => (c.cardType || '').toLowerCase().includes('earth') || c.isEarth);
      if (pitchedEarth) {
        weaponBonus = 1;
        weaponBonusNote = ' (+1 Earth pitch)';
      }
    } else if (weapon.bonusRule === 'twoCost3InPitch') {
      const highCostCount = pitchedTurn.filter((c) => (c.cost || 0) >= 3).length;
      if (highCostCount >= 2) {
        weaponBonus = 2;
        weaponBonusNote = ' (+2 from 2+ cost-3 pitch)';
      }
    } else if (weapon.name === 'Romping Club' && st.ai.discardedSixThisTurn) {
      weaponBonus = 1;
      weaponBonusNote = ' (+1 from 6+ power discarded)';
    }

    const weaponBuff = st.ai.nextWeaponBuff;
    if (weaponBuff) {
      st.ai.nextWeaponBuff = null;
      if (weaponBuff.power) {
        weaponBonus += weaponBuff.power;
        weaponBonusNote += ` (+${weaponBuff.power} from ${weaponBuff.sources.join(', ')})`;
      }
    }

    const basePlusBonus = weapon.attack + weaponBonus;
    const frailtyCount = !weapon.arcane ? (st.ai.tokens?.frailty || 0) : 0;
    const effectiveWeaponPower = Math.max(0, basePlusBonus - frailtyCount);
    const actualPenalty = basePlusBonus - effectiveWeaponPower;

    st.ai.revealedCards.push({
      card: weapon,
      role: `LINK #${nextLink} WEAPON`,
      badgeColor: 'bg-orange-500 text-white',
    });

    const weaponOnHitDesc = weaponBuff?.onHitDesc
      ? (weapon.text ? `${weapon.text} | ${weaponBuff.onHitDesc}` : weaponBuff.onHitDesc)
      : weapon.text;

    const weaponChain = {
      active: true,
      linkNumber: nextLink,
      attacker: 'ai',
      cardName: weapon.name,
      cardObj: weapon,
      attackPower: effectiveWeaponPower,
      frailtyPenalty: actualPenalty,
      fromArsenal: false,
      arcane: !!weapon.arcane,
      goAgain: !!weapon.goAgain || !!weaponBuff?.goAgain,
      goAgainOnHit: !!weaponBuff?.onHitGoAgain,
      onHitDraw: !!weaponBuff?.onHitDraw,
      dominate: false,
      overpower: false,
      onHit: !!weapon.onHit || !!weaponBuff?.onHitGoAgain || !!weaponBuff?.onHitDraw,
      onHitDesc: weaponOnHitDesc,
      onHitTokens: { bloodrot: false, frailty: false, inertia: false },
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      aiAttackPhase: 'defend',
      aiAtkReactCards: [],
      aiAtkReactBonus: 0,
      playerAtkReactBonus: 0,
      playerBlockInput: 0,
      playerDefReactInput: 0,
    };

    addLog(
      st,
      `Chain Link ${nextLink}: ${st.ai.name} attacks with ${weapon.name} for ${effectiveWeaponPower}${weaponBonusNote}${actualPenalty > 0 ? ` (-${actualPenalty} from Frailty)` : ''}!`,
      'ai',
      weapon,
    );

    triggerRunechantsOrActivateChain(st, weaponChain);
    return;
  }

  finishAITurn(st);
}

export function setPlayerBlockInput(val) {
  state.chain.playerBlockInput = Math.max(0, val);
  renderChainArea();
}

export function adjustPlayerBlockInput(delta) {
  state.chain.playerBlockInput = Math.max(0, state.chain.playerBlockInput + delta);
  renderChainArea();
}

export function adjustPlayerDefReact(delta) {
  state.chain.playerDefReactInput = Math.max(0, state.chain.playerDefReactInput + delta);
  renderChainArea();
}

export function resetPlayerDefReact() {
  state.chain.playerDefReactInput = 0;
  renderChainArea();
}

export function adjustAIAttackPower(delta) {
  if (!state?.chain?.active || state.chain.attacker !== 'ai') return;
  const nextPower = Math.max(0, state.chain.attackPower + delta);
  const actualDelta = nextPower - state.chain.attackPower;
  if (actualDelta === 0) return;
  state.chain.attackPower = nextPower;
  state.chain.playerAttackAdj = (state.chain.playerAttackAdj || 0) + actualDelta;
  syncBoltnShotChainState(state.chain);
  renderChainArea();
}

export function resetAIAttackPowerAdj() {
  if (!state?.chain?.active || state.chain.attacker !== 'ai') return;
  const adj = state.chain.playerAttackAdj || 0;
  if (adj === 0) return;
  state.chain.attackPower = Math.max(0, state.chain.attackPower - adj);
  state.chain.playerAttackAdj = 0;
  syncBoltnShotChainState(state.chain);
  renderChainArea();
}

function canAzaleaFollowUpAfterBoltnBoots(st) {
  // Check if Azalea can pay 1 resource for Bolt'n Boots AND still execute a follow-up action with the gained AP!
  const bracers = (st.ai.equipment || []).find((eq) => eq.name === "Bull's Eye Bracers" && !eq.broken);
  const deepBlue = (st.ai.equipment || []).find((eq) => eq.name === 'Deep Blue' && !eq.broken);

  const hasFollowUpWith = (remHand, remFloat) => {
    if (st.ai.arsenal) return true;
    if (remHand.some((c) => c.isNonAttackAction && (c.cost || 0) <= remFloat)) return true;
    const arrows = remHand.filter((c) => isArrowCard(c));
    if (arrows.length === 0) return false;
    return arrows.some((arr) => {
      const pitchExcl = remFloat + remHand.filter((c) => c.uid !== arr.uid).reduce((s, c) => s + (c.pitch || 0), 0);
      const cost = arr.cost || 0;
      if (bracers && pitchExcl >= cost) return true;
      if (!st.ai.weaponUsedThisTurn && (pitchExcl >= 1 + cost || (!!deepBlue && remHand.length >= 2))) return true;
      return false;
    });
  };

  if (st.ai.floatingPitch >= 1) {
    return hasFollowUpWith(st.ai.hand, st.ai.floatingPitch - 1);
  }
  return st.ai.hand.some((pitchCard, idx) => {
    if ((pitchCard.pitch || 0) < 1) return false;
    const remHand = st.ai.hand.filter((_, i) => i !== idx);
    const remFloat = (pitchCard.pitch || 0) - 1;
    return hasFollowUpWith(remHand, remFloat);
  });
}

function tryActivateBoltnBootsReaction(st) {
  // Official Bolt'n Boots:
  // "Attack Reaction — 1, destroy this: Target arrow attack with Power greater than its base gets go again. Battleworn."
  const boots = (st.ai.equipment || []).find((eq) => eq.name === "Bolt'n Boots" && !eq.broken);
  if (!boots || !isArrowCard(st.chain.cardObj) || st.chain.goAgain) return false;

  const basePwr = st.chain.baseAttackPower ?? (st.chain.cardObj?.attack || 0);
  if (st.chain.attackPower <= basePwr) return false;
  if (!canAzaleaFollowUpAfterBoltnBoots(st)) return false;

  const pitchedNames = [];
  if (st.ai.floatingPitch < 1 && st.ai.hand.length > 0) {
    // Pitch highest-pitch card that still leaves an Arrow (or non-attack action) in hand for follow-up!
    const arrowCount = st.ai.hand.filter((c) => isArrowCard(c)).length;
    let bestIdx = 0;
    let bestScore = -Infinity;
    st.ai.hand.forEach((c, idx) => {
      const isLastArrowPenalty = arrowCount === 1 && isArrowCard(c) ? -50 : 0;
      const score = (c.pitch || 0) * 10 + isLastArrowPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });
    const [toPitch] = st.ai.hand.splice(bestIdx, 1);
    st.ai.floatingPitch += toPitch.pitch;
    st.ai.pitchZone.push(toPitch);
    if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
    st.ai.pitchedThisTurn.push(toPitch);
    pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
    st.ai.revealedCards.push({
      card: toPitch,
      role: `PITCHED (+${toPitch.pitch})`,
      badgeColor: 'bg-amber-500 text-slate-950',
    });
  }

  if (st.ai.floatingPitch < 1) return false;
  st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - 1);
  boots.broken = true;
  st.chain.goAgain = true;
  st.chain.goAgainFromEffect = true;

  if (pitchedNames.length > 0) {
    addLog(st, `${st.ai.name} pitches ${pitchedNames.join(', ')} for Bolt'n Boots.`, 'ai');
  }

  const bootsCardObj = {
    name: boots.name,
    cost: 1,
    block: boots.block,
    reactBonus: 0,
    grantsGoAgain: true,
    art: boots.art || 'armor_gear',
    img: boots.img || '',
    rarity: boots.rarity || 'R',
    cardType: 'Equipment • Legs',
    text: boots.text,
  };
  if (!st.chain.aiAtkReactCards) st.chain.aiAtkReactCards = [];
  st.chain.aiAtkReactCards.push(bootsCardObj);
  st.ai.revealedCards.push({
    card: bootsCardObj,
    role: `LINK #${st.chain.linkNumber} BOLT'N BOOTS (⚡)`,
    badgeColor: 'bg-emerald-500 text-slate-950',
  });
  addLog(
    st,
    `⚡ Reaction Step: ${st.ai.name} pays 1 & destroys Bolt'n Boots — ${st.chain.cardName} (${st.chain.attackPower} > ${basePwr} base Power) gains Go Again!`,
    'ai',
    bootsCardObj,
  );
  return true;
}

function evaluateAIAttackReactions(st) {
  if (!st.chain.active || st.chain.attacker !== 'ai' || st.chain.arcane) return;

  const usedBoltnBoots = tryActivateBoltnBootsReaction(st);

  const reactCandidates = [];
  st.ai.hand.forEach((card, idx) => {
    if (card.isAttackReaction) {
      reactCandidates.push({ source: 'hand', index: idx, card });
    }
  });
  if (st.ai.arsenal && st.ai.arsenal.isAttackReaction) {
    reactCandidates.push({ source: 'arsenal', index: -1, card: st.ai.arsenal });
  }

  if (reactCandidates.length === 0) {
    if (!usedBoltnBoots) {
      addLog(st, `Reaction Step: ${st.ai.name} passes Attack Reaction.`, 'system');
    }
    return;
  }

  // Prefer highest reactBonus first
  reactCandidates.sort((a, b) => (b.card.reactBonus || 3) - (a.card.reactBonus || 3));

  let chosen = null;
  for (const cand of reactCandidates) {
    const otherHandCards = st.ai.hand.filter((_, i) => !(cand.source === 'hand' && i === cand.index));
    const maxAvailPitch = st.ai.floatingPitch + otherHandCards.reduce((sum, c) => sum + c.pitch, 0);
    const bonus = cand.card.reactBonus || 3;
    const wouldDealDamage = (st.chain.attackPower + bonus) > st.chain.playerBlockInput;
    if (maxAvailPitch >= cand.card.cost && wouldDealDamage) {
      chosen = cand;
      break;
    }
  }

  if (!chosen) {
    if (!usedBoltnBoots) {
      addLog(st, `Reaction Step: ${st.ai.name} passes Attack Reaction.`, 'system');
    }
    return;
  }

  if (chosen.source === 'hand') {
    st.ai.hand.splice(chosen.index, 1);
  } else {
    st.ai.arsenal = null;
    clearAIArsenalModifiers(st);
  }
  if (!st.ai.graveyard) st.ai.graveyard = [];
  st.ai.graveyard.push(chosen.card);

  const pitchedNames = [];
  while (st.ai.floatingPitch < chosen.card.cost && st.ai.hand.length > 0) {
    st.ai.hand.sort((a, b) => b.pitch - a.pitch);
    const toPitch = st.ai.hand.shift();
    st.ai.floatingPitch += toPitch.pitch;
    st.ai.pitchZone.push(toPitch);
    pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
    st.ai.revealedCards.push({
      card: toPitch,
      role: `PITCHED (+${toPitch.pitch})`,
      badgeColor: 'bg-amber-500 text-slate-950',
    });
  }

  st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - chosen.card.cost);

  if (pitchedNames.length > 0) {
    addLog(st, `${st.ai.name} pitches ${pitchedNames.join(', ')} for Attack Reaction.`, 'ai');
  }

  const bonus = chosen.card.reactBonus || 3;
  st.chain.attackPower += bonus;
  st.chain.aiAtkReactBonus = (st.chain.aiAtkReactBonus || 0) + bonus;
  if (!st.chain.aiAtkReactCards) st.chain.aiAtkReactCards = [];
  st.chain.aiAtkReactCards.push(chosen.card);
  syncBoltnShotChainState(st.chain);

  if (chosen.card.dominate) st.chain.dominate = true;
  if (chosen.card.grantsGoAgainOnHit) st.chain.goAgainOnHit = true;
  if (chosen.card.onHit) {
    st.chain.onHit = true;
    if (chosen.card.onHitDesc) {
      st.chain.onHitDesc = st.chain.onHitDesc
        ? `${st.chain.onHitDesc} | ${chosen.card.onHitDesc}`
        : chosen.card.onHitDesc;
    }
  }

  st.ai.revealedCards.push({
    card: chosen.card,
    role: `LINK #${st.chain.linkNumber} ATK REACT (+${bonus})`,
    badgeColor: 'bg-amber-500 text-slate-950',
  });

  addLog(
    st,
    `⚡ Reaction Step: ${st.ai.name} plays ${chosen.card.name} (+${bonus} Power → ${st.chain.attackPower} total)!`,
    'ai',
    chosen.card,
  );
}

export function proceedToAIReactionStep() {
  if (!state?.chain?.active || state.chain.attacker !== 'ai' || state.chain.aiAttackPhase === 'reaction') return;
  saveUndoSnapshot();

  addLog(state, `Defend Step: You declare ${state.chain.playerBlockInput} Block. Moving to Reaction Step.`, 'player');
  state.chain.aiAttackPhase = 'reaction';
  evaluateAIAttackReactions(state);
  renderAll();
}

export function resolveAIAttackAgainstPlayer() {
  if (!state.chain.active || state.chain.attacker !== 'ai') return;
  saveUndoSnapshot();

  syncBoltnShotChainState(state.chain);

  const totalDef = state.chain.playerBlockInput + state.chain.playerDefReactInput;
  const netDamage = Math.max(0, state.chain.attackPower - totalDef);

  if (state.chain.isRunechantTrigger) {
    if (netDamage > 0) {
      state.player.life = Math.max(0, state.player.life - netDamage);
      addLog(
        state,
        `✨ ${state.chain.cardName}: Prevented ${totalDef} Arcane and took ${netDamage} Arcane damage (${state.player.life} HP left).`,
        'ai',
      );
    } else {
      addLog(state, `✨ You prevented all ${state.chain.attackPower} Arcane damage from ${state.chain.cardName}!`, 'player');
    }

    checkVictoryCondition();
    if (state.gameOver) {
      state.chain.active = false;
      state.ai.pendingChainAttack = null;
      renderAll();
      return;
    }

    if (state.ai.pendingChainAttack) {
      state.chain = state.ai.pendingChainAttack;
      state.ai.pendingChainAttack = null;
      renderAll();
      return;
    }

    state.chain.active = false;
    executeNextAIStep(state);
    renderAll();
    return;
  }

  let returnedToHand = false;

  if (netDamage > 0) {
    state.player.life = Math.max(0, state.player.life - netDamage);
    addLog(
      state,
      `You ${state.chain.arcane ? 'prevented' : 'blocked'} ${totalDef} and took ${netDamage} ${state.chain.arcane ? 'Arcane ' : ''}damage (${state.player.life} HP left).${state.chain.onHit ? ` Trigger: ${state.chain.onHitDesc}` : ''}`,
      'ai',
    );
    if (state.chain.createsFrostbiteOnHit) {
      createPlayerFrostbite(state, 1, `${state.chain.cardName} On-Hit`);
      if (state.activeTurn === 'ai') {
        if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
        state.ai.turnHitTriggers.push(
          `❄️ FROSTBITE CREATED (${state.chain.cardName} Hit): Create a Frostbite token under YOUR control (+1 cost to your next card or ability)!`,
        );
      }
    }
    if (state.chain.createsBloodrotOnHit) {
      createPlayerBloodrot(state, 1, `${state.chain.cardName} On-Hit`);
      if (state.activeTurn === 'ai') {
        if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
        state.ai.turnHitTriggers.push(
          `🩸 BLOODROT POX CREATED (${state.chain.cardName} Hit): Create a Bloodrot Pox token under YOUR control (End Phase: pay 3 resources or take 2 damage)!`,
        );
      }
    }
    if (state.chain.onHit && !state.chain.createsFrostbiteOnHit) {
      if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
      const hadPummel = (state.chain.aiAtkReactCards || []).some((c) => c.name.toLowerCase().includes('pummel'));
      if (hadPummel) {
        const pummelMsg = '🪦 Pummel Hit! Discard 1 card from YOUR hand!';
        state.ai.turnHitTriggers.push(pummelMsg);
        addLog(state, pummelMsg, 'ai');
      } else if (!state.chain.createsBloodrotOnHit && state.chain.onHitDesc) {
        if (state.activeTurn === 'ai') {
          state.ai.turnHitTriggers.push(`⚠️ On-Hit (${state.chain.cardName}): ${state.chain.onHitDesc}`);
        } else {
          addLog(state, `⚠️ On-Hit (${state.chain.cardName}): ${state.chain.onHitDesc}`, 'ai');
        }
      } else if (state.chain.createsBloodrotOnHit && !state.chain.cardObj?.createsBloodrotOnHit && state.chain.cardObj?.onHitDesc) {
        // e.g. Lace with Bloodrot buffed Red in the Ledger / Sleep Dart: record the arrow's own On-Hit too!
        state.ai.turnHitTriggers.push(`⚠️ On-Hit (${state.chain.cardName}): ${state.chain.cardObj.onHitDesc}`);
      }
    }
    if (state.chain.cardObj?.returnsToHandOnHit) {
      state.ai.hand.push(state.chain.cardObj);
      returnedToHand = true;
      addLog(
        state,
        `🏹 ${state.chain.cardName} hit → returns directly to ${state.ai.name}'s hand (${state.ai.hand.length} in hand)!`,
        'ai',
        state.chain.cardObj,
      );
    }
    if (state.chain.reloadOnHit) {
      performAIReload(state, `${state.chain.cardName} Hit`);
    }
    if (state.chain.onHitDraw) {
      drawAICards(state, state.ai.hand.length + 1);
      addLog(state, `${state.chain.cardName} hit (Steelblade Supremacy) → ${state.ai.name} draws 1 card!`, 'ai');
    }
    if (state.ai.archetypeId === 'runeblade') {
      if (state.chain.cardName === 'Nebula Blade') {
        createAIRunechants(state, 1, 'Nebula Blade On-Hit');
      } else if (state.chain.cardName === 'Runic Reclamation (Red)') {
        createAIRunechants(state, 2, 'Runic Reclamation On-Hit');
      }
    }
  } else if (!state.chain.isPureDisruptionSpell) {
    addLog(state, `You completely ${state.chain.arcane ? 'prevented' : 'blocked'} ${state.chain.cardName} (${totalDef} def vs ${state.chain.attackPower} ${state.chain.arcane ? 'arcane' : 'atk'})!`, 'player');
  }

  const isWeaponAttack = !!(state.chain.cardObj && (state.chain.cardObj.cardType || '').toLowerCase().includes('weapon'));
  if (state.chain.cardObj && !returnedToHand && !isWeaponAttack && !state.chain.arcane && !state.chain.isInstantInterrupt) {
    if (!state.ai.graveyard) state.ai.graveyard = [];
    state.ai.graveyard.push(state.chain.cardObj);
  }

  // Handle Iyslander Instant Interrupt on Player's Turn
  if (state.chain.isInstantInterrupt) {
    const interruptContext = state.chain.interruptContext;
    checkVictoryCondition();
    if (state.gameOver) {
      state.chain.active = false;
      state.chain.isInstantInterrupt = false;
      state.player.pendingAttack = null;
      renderAll();
      return;
    }

    // Follow up with Waning Moon (3 Arcane!) if she played a non-attack action and can afford it
    if (canIyslanderCastWaningMoon(state, true)) {
      executeIyslanderWaningMoonInstant(state, interruptContext);
      renderAll();
      return;
    }

    state.chain.active = false;
    state.chain.isInstantInterrupt = false;
    state.chain.interruptContext = null;

    if (interruptContext === 'attack' && state.player.pendingAttack) {
      const pending = state.player.pendingAttack;
      state.player.pendingAttack = null;
      finishDeclarePlayerAttack(state, pending);
    } else if (interruptContext === 'endTurn') {
      finishEndPlayerTurn(state);
    }
    renderAll();
    return;
  }

  if (state.chain.goAgain) {
    state.ai.ap += 1;
    addLog(state, `${state.chain.cardName} had Go Again → AI gains +1 AP.`, 'ai');
  } else if (state.chain.goAgainOnHit && netDamage > 0) {
    state.ai.ap += 1;
    addLog(state, `${state.chain.cardName} hit and gained Go Again → AI gains +1 AP.`, 'ai');
  }

  if (state.chain.highOctaneBonusAP) {
    state.ai.ap += 1;
    addLog(state, `⚡ High Octane triggers on Boost → AI gains +1 bonus AP!`, 'ai');
  }

  state.chain.active = false;
  checkVictoryCondition();

  if (!state.gameOver) {
    executeNextAIStep(state);
  }
  renderAll();
}

export function finishAITurn(st) {
  st.chain.active = false;
  st.chain.linkNumber = 0;

  const summary = [];
  if (st.ai.turnHitTriggers && st.ai.turnHitTriggers.length > 0) {
    summary.push(...st.ai.turnHitTriggers);
    st.ai.turnHitTriggers = [];
  }

  // Beginning of AI End Phase: Return Intimidated cards, then resolve Disease Tokens (Bloodrot Pox -> Inertia -> Frailty)
  if (st.ai.intimidated && st.ai.intimidated.length > 0) {
    const ic = st.ai.intimidated.length;
    returnIntimidatedCards(st);
    summary.push(`😱 ${ic} Intimidated card${ic === 1 ? '' : 's'} returned to ${st.ai.name}'s hand.`);
  }
  if (!st.ai.tokens) st.ai.tokens = { bloodrot: 0, frailty: 0, inertia: 0 };

  // 1. Bloodrot Pox: Destroy, then deal 2 damage unless AI pays 3 resources
  const bloodrotCount = st.ai.tokens.bloodrot || 0;
  if (bloodrotCount > 0) {
    st.ai.tokens.bloodrot = 0;
    for (let i = 0; i < bloodrotCount; i++) {
      const availPitch = st.ai.floatingPitch + st.ai.hand.reduce((sum, c) => sum + c.pitch, 0);
      const hasInertia = (st.ai.tokens.inertia || 0) > 0;
      const hasEasyBlue = st.ai.hand.some((c) => c.pitch >= 3);
      const shouldPay = availPitch >= 3 && (st.ai.floatingPitch >= 3 || hasInertia || st.ai.life <= 8 || hasEasyBlue);

      if (shouldPay) {
        const pitchedNames = [];
        while (st.ai.floatingPitch < 3 && st.ai.hand.length > 0) {
          st.ai.hand.sort((a, b) => b.pitch - a.pitch);
          const toPitch = st.ai.hand.shift();
          st.ai.floatingPitch += toPitch.pitch;
          st.ai.pitchZone.push(toPitch);
          pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
          st.ai.revealedCards.push({
            card: toPitch,
            role: `BLOODROT (+${toPitch.pitch})`,
            badgeColor: 'bg-rose-500 text-white',
          });
        }
        st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - 3);
        const msg = `🩸 Bloodrot Pox destroyed — ${st.ai.name} paid 3 resources to prevent 2 damage.`;
        summary.push(msg);
        addLog(
          st,
          `🩸 Bloodrot Pox destroyed — ${st.ai.name} pays 3 resources${pitchedNames.length ? ` (pitched ${pitchedNames.join(', ')})` : ''} to prevent 2 damage.`,
          'ai',
          DISEASE_TOKENS.bloodrot,
        );
      } else {
        st.ai.life = Math.max(0, st.ai.life - 2);
        summary.push(`🩸 Bloodrot Pox dealt 2 damage to ${st.ai.name} (${st.ai.life} HP left).`);
        addLog(
          st,
          `🩸 Bloodrot Pox triggers! Destroyed — ${st.ai.name} cannot/does not pay 3 and takes 2 damage (${st.ai.life} HP left)!`,
          'player',
          DISEASE_TOKENS.bloodrot,
        );
        checkVictoryCondition();
        if (st.gameOver) return;
      }
    }
  }

  // 2. Inertia: Destroy, then put all cards from hand and arsenal on bottom of deck
  const inertiaCount = st.ai.tokens.inertia || 0;
  if (inertiaCount > 0) {
    st.ai.tokens.inertia = 0;
    const handCount = st.ai.hand.length;
    const hadArsenal = !!st.ai.arsenal;
    while (st.ai.hand.length > 0) {
      st.ai.deck.unshift(st.ai.hand.pop());
    }
    if (st.ai.arsenal) {
      st.ai.deck.unshift(st.ai.arsenal);
      st.ai.arsenal = null;
      clearAIArsenalModifiers(st);
    }
    st.ai.topDeckKnown = null;
    const movedParts = [];
    if (handCount > 0) movedParts.push(`${handCount} hand card${handCount > 1 ? 's' : ''}`);
    if (hadArsenal) movedParts.push('Arsenal card');
    const inertiaMsg = `🌀 Inertia triggered — ${
      movedParts.length > 0
        ? `${st.ai.name} put ${movedParts.join(' & ')} on the bottom of their deck.`
        : `${st.ai.name} had no cards in hand or Arsenal.`
    }`;
    summary.push(inertiaMsg);
    addLog(
      st,
      `🌀 Inertia triggers! Destroyed — ${
        movedParts.length > 0
          ? `${st.ai.name} puts ${movedParts.join(' & ')} on the bottom of their deck.`
          : `${st.ai.name} had no cards in hand or Arsenal.`
      }`,
      'player',
      DISEASE_TOKENS.inertia,
    );
  }

  // 3. Frailty: Destroy at beginning of end phase
  const frailtyCount = st.ai.tokens.frailty || 0;
  if (frailtyCount > 0) {
    st.ai.tokens.frailty = 0;
    summary.push(`🦴 ${frailtyCount > 1 ? `${frailtyCount}× ` : ''}Frailty destroyed.`);
    addLog(
      st,
      `🦴 ${frailtyCount > 1 ? `${frailtyCount}× ` : ''}Frailty destroyed at end of ${st.ai.name}'s turn.`,
      'system',
      DISEASE_TOKENS.frailty,
    );
  }

  // Until-end-of-turn Arsenal buffs (Azalea Dominate, Bull's Eye Bracers +1 Power) expire at end of turn;
  // note that a face-up card left in Arsenal remains face-up per FaB rules!
  st.ai.arsenalBonusPower = 0;
  st.ai.arsenalBonusSources = [];
  st.ai.arsenalDominate = false;
  st.ai.arsenalLoadedFaceUpThisTurn = false;
  st.ai.heroAbilityUsedThisTurn = false;
  st.ai.crosswrapUsedThisTurn = false;

  // Arsenal step (skipped automatically if Inertia emptied AI's hand)
  if (!st.ai.arsenal && st.ai.hand.length > 0) {
    if (st.ai.archetypeId === 'wizard') {
      // Iyslander prioritizes stashing her best Blue Ice card (lowest cost first for effortless Instant disruption!),
      // then any Blue spell, else her lowest-cost card so it's easily cleared next turn.
      let bestIdx = 0;
      let bestScore = -Infinity;
      st.ai.hand.forEach((c, idx) => {
        const isBlue = isIyslanderArsenalInstant(c);
        const isIce = isIceCard(c);
        const score = (isBlue && isIce ? 100 : isBlue ? 50 : 0) - (c.cost || 0) * 5 + (c.createsFrostbiteOnPlay ? 4 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      });
      st.ai.arsenal = st.ai.hand.splice(bestIdx, 1)[0];
    } else if (st.ai.archetypeId === 'ranger') {
      // Azalea prioritizes stashing her highest-impact Arrow (or non-Blue action) face-down into Arsenal!
      let bestIdx = 0;
      let bestScore = -Infinity;
      st.ai.hand.forEach((c, idx) => {
        const arrowBonus = isArrowCard(c) ? 50 : 0;
        const score = arrowBonus + (c.attack || 0) * 4 + (c.onHit ? 6 : 0) - (c.pitch === 3 ? 15 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      });
      st.ai.arsenal = st.ai.hand.splice(bestIdx, 1)[0];
    } else {
      st.ai.arsenal = st.ai.hand.pop();
    }
    clearAIArsenalModifiers(st);
    summary.push(`📥 ${st.ai.name} placed a card face-down into Arsenal.`);
    addLog(st, `${st.ai.name} places a card face-down into Arsenal.`, 'ai');
  }

  drawAICards(st, st.ai.intellect);
  st.ai.floatingPitch = 0;
  st.ai.ap = 1;
  st.ai.playedNonAttackThisTurn = false;
  st.ai.mordredTideBonus = 0;
  st.ai.highOctaneActive = false;
  st.ai.nextAttackBuff = null;
  st.ai.nextWeaponBuff = null;
  st.ai.pendingChainAttack = null;
  st.ai.discardedSixThisTurn = false;

  if ((st.player.intimidatedThisTurn || 0) > 0) {
    const retCount = st.player.intimidatedThisTurn;
    st.player.intimidatedThisTurn = 0;
    summary.push(`😱 Return your ${retCount} Intimidated card${retCount > 1 ? 's' : ''} back to your hand!`);
    addLog(
      st,
      `😱 End of ${st.ai.name}'s Turn: Return your ${retCount} Intimidated card${retCount > 1 ? 's' : ''} back to your hand!`,
      'player',
    );
  }

  if (st.isTurnZero) {
    summary.push(`🃏 End of Turn 0: ${st.ai.name} drew to Intellect (${st.ai.hand.length}) — remember to draw your hand back up to your Hero's Intellect!`);
    addLog(st, `End of Turn 0: Both players draw up to Intellect (${st.ai.name} to ${st.ai.intellect})!`, 'system');
    st.isTurnZero = false;
  } else {
    summary.push(`🃏 ${st.ai.name} drew back up to ${st.ai.hand.length} cards and passed the turn.`);
    addLog(st, `${st.ai.name} draws back up to ${st.ai.hand.length} cards and passes turn.`, 'ai');
  }

  st.awaitingPlayerTurnStart = true;
  st.aiTurnSummary = summary;
}

export function beginPlayerTurn() {
  if (!state || !state.awaitingPlayerTurnStart || state.gameOver) return;
  saveUndoSnapshot();

  state.awaitingPlayerTurnStart = false;
  state.aiTurnSummary = [];
  state.activeTurn = 'player';
  state.turnNumber += 1;
  state.player.ap = 1;
  state.player.pitch = 0;
  state.player.pendingAttack = null;
  state.ai.floatingPitch = 0;
  state.ai.weaponUsedThisTurn = false;
  state.ai.playedNonAttackThisTurn = false;
  state.ai.castInstantThisTurn = false;
  state.ai.revealedCards = [];

  addLog(state, `--- Turn ${state.turnNumber}: Your Turn ---`, 'player');
  if ((state.player.frostbites || 0) > 0) {
    const fb = state.player.frostbites;
    addLog(
      state,
      `❄️ FROSTBITE ACTIVE (×${fb}): Your next card or activated ability costs +${fb} resource!`,
      'ai',
      FROSTBITE_TOKEN,
    );
  }
  renderAll();
}
