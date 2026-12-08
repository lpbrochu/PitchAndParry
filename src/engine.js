import ARCHETYPES from './data/heroes.json';
import { DISEASE_TOKENS, DISEASE_TOKEN_ORDER } from './data/tokens.js';
import { renderFabCard } from './cards.js';
import {
  addLog,
  clearHistory,
  cloneState,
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

export function drawAICards(st, targetHandSize = 4) {
  while (st.ai.hand.length < targetHandSize) {
    if (st.ai.deck.length === 0) {
      if (st.ai.pitchZone.length === 0) break;
      st.ai.deck = [...st.ai.pitchZone];
      st.ai.pitchZone = [];
      for (let i = st.ai.deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [st.ai.deck[i], st.ai.deck[j]] = [st.ai.deck[j], st.ai.deck[i]];
      }
      addLog(st, 'AI reshuffles pitched cards back into deck.', 'system');
    }
    st.ai.hand.push(st.ai.deck.pop());
  }
}

export function startMatch() {
  const nameVal = document.getElementById('playerHeroInput').value.trim();
  setupConfig.playerName = nameVal || 'Your Hero';
  const arch = ARCHETYPES[setupConfig.archetypeId];
  const isSage = setupConfig.format === 'sage';
  const aiHeroTitle = isSage ? arch.youngName : arch.adultName;

  clearHistory();
  updateUndoButton();
  updateHeaderFormatBadge();

  const initialState = {
    format: setupConfig.format,
    turnNumber: 1,
    isTurnZero: true,
    activeTurn: setupConfig.firstPlayer,
    gameOver: false,
    winner: null,
    player: {
      name: setupConfig.playerName,
      life: setupConfig.startingLife,
      maxLife: setupConfig.startingLife,
      ap: 1,
      pitch: 0,
      arsenal: false,
    },
    ai: {
      archetypeId: arch.id,
      name: aiHeroTitle,
      shortName: arch.shortName,
      heroArt: arch.heroArt,
      subtitle: arch.subtitle,
      life: setupConfig.startingLife,
      maxLife: setupConfig.startingLife,
      intellect: arch.intellect,
      deck: buildAIDeck(arch.id, setupConfig.format),
      hand: [],
      pitchZone: [],
      pitchedThisTurn: [],
      graveyard: [],
      banished: [],
      arsenal: null,
      floatingPitch: 0,
      ap: 1,
      weaponUsedThisTurn: false,
      equipment: cloneState(arch.equipment),
      revealedCards: [],
      tokens: {
        bloodrot: 0,
        frailty: 0,
        inertia: 0,
      },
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
    ? `Silver Age (${setupConfig.startingLife} HP)`
    : `Classic Constructed (${setupConfig.startingLife} HP)`;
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
    addLog(
      state,
      `👁️ Peeked at top of ${state.ai.name}'s deck (${moved.name}) and put it on the bottom.`,
      'player',
      moved,
    );
  } else if (mode === 'banish') {
    saveUndoSnapshot();
    const moved = state.ai.deck.pop();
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

export function declarePlayerAttack() {
  if (state.activeTurn !== 'player' || state.gameOver) return;
  saveUndoSnapshot();

  const { power, arcane, goAgain, dominate, overpower, onHit } = state.attackForm;
  const onHitTokens = {
    bloodrot: !!state.attackForm.onHitTokens?.bloodrot,
    frailty: !!state.attackForm.onHitTokens?.frailty,
    inertia: !!state.attackForm.onHitTokens?.inertia,
  };
  const activeTokenNames = DISEASE_TOKEN_ORDER
    .filter((k) => onHitTokens[k])
    .map((k) => DISEASE_TOKENS[k].name);
  const effectiveOnHit = onHit || activeTokenNames.length > 0;
  const nextLink = state.chain.linkNumber + 1;

  if (state.player.ap > 0) {
    state.player.ap -= 1;
  }

  state.ai.revealedCards = [];
  const blockResult = computeAIBlocks(state, { power, arcane, goAgain, dominate, overpower, onHit: effectiveOnHit });

  state.chain = {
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
  state.attackForm.onHitTokens = { bloodrot: false, frailty: false, inertia: false };

  const tags = [
    arcane ? 'Arcane' : null,
    goAgain ? 'Go Again' : null,
    dominate ? 'Dominate' : null,
    overpower ? 'Overpower' : null,
    effectiveOnHit ? (activeTokenNames.length > 0 ? `On-Hit: ${activeTokenNames.join(' + ')}` : 'On-Hit') : null,
  ].filter(Boolean).join(', ');

  addLog(
    state,
    `Chain Link ${nextLink}: You attack for ${power}${tags ? ` [${tags}]` : ''}. AI blocks for ${blockResult.totalBlock}.`,
    'player',
    blockResult.firstRevealedCard,
  );

  renderAll();
}

export function computeAIBlocks(st, attack) {
  const breakdown = [];
  let totalBlock = 0;
  let firstRevealedCard = null;

  if (attack.arcane) {
    const pitchCardIdx = st.ai.hand.findIndex((c) => c.pitch >= 2);
    if (pitchCardIdx !== -1 && (st.ai.life <= attack.power + 3 || attack.onHit)) {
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

  let maxHandCardsToBlock = (attack.dominate || attack.overpower) ? 1 : st.ai.hand.length;
  if (!isLethal && !isLowLife) {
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

  // 1. Equipment Blocks
  for (const eq of st.ai.equipment) {
    if (eq.broken || eq.block <= 0) continue;
    if (totalBlock >= attack.power) break;

    const needed = attack.power - totalBlock;
    const worthUsingArmor =
      isLethal ||
      isLowLife ||
      (attack.onHit && needed <= eq.block) ||
      (eq.type === 'Temper' && attack.power >= 5 && defStyle === 'control');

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

  // 2. Hand Card Blocks
  if (maxHandCardsToBlock > 0 && st.ai.hand.length > 0 && totalBlock < attack.power) {
    const sortedIndices = st.ai.hand
      .map((card, idx) => ({ card, idx }))
      .sort((a, b) => b.card.block - a.card.block);

    let cardsUsed = 0;
    const usedCardNames = [];
    for (const item of sortedIndices) {
      if (cardsUsed >= maxHandCardsToBlock) break;
      if (totalBlock >= attack.power) break;
      if (st.ai.hand.length - cardsUsed <= 1 && !isLethal && !attack.onHit) break;
      if (item.card.block <= 0) continue;

      totalBlock += item.card.block;
      breakdown.push(`${item.card.name} (${item.card.block} def)`);
      usedCardNames.push(item.card.name);
      cardsUsed++;

      st.ai.revealedCards.push({
        card: item.card,
        role: `BLOCK (${item.card.block} DEF)`,
        badgeColor: 'bg-sky-400 text-slate-950',
      });
      if (!firstRevealedCard) firstRevealedCard = item.card;
    }

    for (const uName of usedCardNames) {
      const removeIdx = st.ai.hand.findIndex((c) => c.name === uName);
      if (removeIdx !== -1) {
        st.ai.hand.splice(removeIdx, 1);
      }
    }
  }

  if (breakdown.length === 0) {
    breakdown.push('No blocks — AI takes the hit to preserve full hand!');
  }

  return { totalBlock, breakdown, firstRevealedCard };
}

export function adjustPlayerAtkReact(delta) {
  if (!state?.chain?.active || state.chain.attacker !== 'player') return;
  state.chain.playerAtkReactBonus = Math.max(0, (state.chain.playerAtkReactBonus || 0) + delta);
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

export function endPlayerTurn() {
  if (state.activeTurn !== 'player' || state.gameOver) return;
  saveUndoSnapshot();

  state.chain.active = false;
  state.chain.linkNumber = 0;

  if (state.isTurnZero) {
    drawAICards(state, state.ai.intellect);
    addLog(state, 'End of Turn 0: Both players draw back up to Intellect (4)!', 'system');
    state.isTurnZero = false;
  }

  state.player.ap = 1;
  state.player.pitch = 0;

  state.activeTurn = 'ai';
  state.turnNumber += 1;
  state.ai.ap = 1;
  state.ai.floatingPitch = 0;
  state.ai.pitchedThisTurn = [];
  state.ai.weaponUsedThisTurn = false;
  state.ai.revealedCards = [];

  addLog(state, `--- Turn ${state.turnNumber}: ${state.ai.name}'s Turn ---`, 'ai');
  initiateAITurnLogic(state);
  renderAll();
}

export function initiateAITurnLogic(st) {
  if (st.ai.hand.length === 0 && !st.ai.arsenal) {
    drawAICards(st, st.ai.intellect);
  }
  executeNextAIStep(st);
}

export function executeNextAIStep(st) {
  if (st.gameOver || st.activeTurn !== 'ai') return;

  if (st.ai.ap <= 0) {
    finishAITurn(st);
    return;
  }

  const candidates = [];
  st.ai.hand.forEach((card, idx) => {
    if (!card.isAttackReaction) {
      candidates.push({ source: 'hand', index: idx, card });
    }
  });
  if (st.ai.arsenal && !st.ai.arsenal.isAttackReaction) {
    candidates.push({ source: 'arsenal', index: -1, card: st.ai.arsenal });
  }

  candidates.sort((a, b) => {
    if (a.card.goAgain !== b.card.goAgain) return a.card.goAgain ? -1 : 1;
    return b.card.attack - a.card.attack;
  });

  let chosen = null;
  for (const cand of candidates) {
    const otherHandCards = st.ai.hand.filter((_, i) => !(cand.source === 'hand' && i === cand.index));
    const maxAvailablePitch = st.ai.floatingPitch + otherHandCards.reduce((sum, c) => sum + c.pitch, 0);
    if (maxAvailablePitch >= cand.card.cost) {
      chosen = cand;
      break;
    }
  }

  if (chosen) {
    if (chosen.source === 'hand') {
      st.ai.hand.splice(chosen.index, 1);
    } else {
      st.ai.arsenal = null;
    }

    const pitchedNames = [];
    while (st.ai.floatingPitch < chosen.card.cost && st.ai.hand.length > 0) {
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

    st.ai.floatingPitch -= chosen.card.cost;
    st.ai.ap -= 1;

    if (pitchedNames.length > 0) {
      addLog(st, `${st.ai.name} pitches ${pitchedNames.join(', ')}.`, 'ai');
    }

    const nextLink = st.chain.linkNumber + 1;
    const fromArsenal = chosen.source === 'arsenal';
    const frailtyCount = (!chosen.card.arcane && fromArsenal) ? (st.ai.tokens?.frailty || 0) : 0;
    const effectivePower = Math.max(0, chosen.card.attack - frailtyCount);
    const actualPenalty = chosen.card.attack - effectivePower;

    st.ai.revealedCards.push({
      card: chosen.card,
      role: fromArsenal ? `LINK #${nextLink} ARSENAL` : `LINK #${nextLink} ATTACK`,
      badgeColor: 'bg-red-500 text-white',
    });

    st.chain = {
      active: true,
      linkNumber: nextLink,
      attacker: 'ai',
      cardName: chosen.card.name,
      cardObj: chosen.card,
      attackPower: effectivePower,
      frailtyPenalty: actualPenalty,
      fromArsenal,
      arcane: !!chosen.card.arcane,
      goAgain: !!chosen.card.goAgain,
      goAgainOnHit: !!chosen.card.goAgainOnHit,
      dominate: !!chosen.card.dominate,
      overpower: !!chosen.card.overpower,
      onHit: !!chosen.card.onHit,
      onHitDesc: chosen.card.onHitDesc || chosen.card.text || '',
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
      `Chain Link ${nextLink}: ${st.ai.name} plays ${chosen.card.name}${fromArsenal ? ' from Arsenal' : ''} for ${effectivePower} ${chosen.card.arcane ? 'Arcane' : 'Attack'}${actualPenalty > 0 ? ` (-${actualPenalty} from Frailty)` : ''}!`,
      'ai',
      chosen.card,
    );
    return;
  }

  // Check Weapon Attack
  const arch = ARCHETYPES[st.ai.archetypeId];
  const weapon = arch.weapon;
  const totalPitchAvailable = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + c.pitch, 0);

  if (!st.ai.weaponUsedThisTurn && totalPitchAvailable >= weapon.cost) {
    const pitchedNames = [];
    while (st.ai.floatingPitch < weapon.cost && st.ai.hand.length > 0) {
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

    st.chain = {
      active: true,
      linkNumber: nextLink,
      attacker: 'ai',
      cardName: weapon.name,
      cardObj: weapon,
      attackPower: effectiveWeaponPower,
      frailtyPenalty: actualPenalty,
      fromArsenal: false,
      arcane: !!weapon.arcane,
      goAgain: !!weapon.goAgain,
      goAgainOnHit: false,
      dominate: false,
      overpower: false,
      onHit: !!weapon.onHit,
      onHitDesc: weapon.text,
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

function evaluateAIAttackReactions(st) {
  if (!st.chain.active || st.chain.attacker !== 'ai' || st.chain.arcane) return;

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
    addLog(st, `Reaction Step: ${st.ai.name} passes Attack Reaction.`, 'system');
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
    addLog(st, `Reaction Step: ${st.ai.name} passes Attack Reaction.`, 'system');
    return;
  }

  if (chosen.source === 'hand') {
    st.ai.hand.splice(chosen.index, 1);
  } else {
    st.ai.arsenal = null;
  }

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

  const totalDef = state.chain.playerBlockInput + state.chain.playerDefReactInput;
  const netDamage = Math.max(0, state.chain.attackPower - totalDef);

  if (netDamage > 0) {
    state.player.life = Math.max(0, state.player.life - netDamage);
    addLog(
      state,
      `You blocked ${totalDef} and took ${netDamage} damage (${state.player.life} HP left).${state.chain.onHit ? ` Trigger: ${state.chain.onHitDesc}` : ''}`,
      'ai',
    );
  } else {
    addLog(state, `You completely blocked ${state.chain.cardName} (${totalDef} def vs ${state.chain.attackPower} atk)!`, 'player');
  }

  if (state.chain.goAgain) {
    state.ai.ap += 1;
    addLog(state, `${state.chain.cardName} had Go Again → AI gains +1 AP.`, 'ai');
  } else if (state.chain.goAgainOnHit && netDamage > 0) {
    state.ai.ap += 1;
    addLog(state, `${state.chain.cardName} hit and gained Go Again → AI gains +1 AP.`, 'ai');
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

  // Beginning of AI End Phase: Resolve Disease Tokens (Bloodrot Pox -> Inertia -> Frailty)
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
        addLog(
          st,
          `🩸 Bloodrot Pox destroyed — ${st.ai.name} pays 3 resources${pitchedNames.length ? ` (pitched ${pitchedNames.join(', ')})` : ''} to prevent 2 damage.`,
          'ai',
          DISEASE_TOKENS.bloodrot,
        );
      } else {
        st.ai.life = Math.max(0, st.ai.life - 2);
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
    }
    const movedParts = [];
    if (handCount > 0) movedParts.push(`${handCount} hand card${handCount > 1 ? 's' : ''}`);
    if (hadArsenal) movedParts.push('Arsenal card');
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
    addLog(
      st,
      `🦴 ${frailtyCount > 1 ? `${frailtyCount}× ` : ''}Frailty destroyed at end of ${st.ai.name}'s turn.`,
      'system',
      DISEASE_TOKENS.frailty,
    );
  }

  // Arsenal step (skipped automatically if Inertia emptied AI's hand)
  if (!st.ai.arsenal && st.ai.hand.length > 0) {
    st.ai.arsenal = st.ai.hand.pop();
    addLog(st, `${st.ai.name} places a card face-down into Arsenal.`, 'ai');
  }

  drawAICards(st, st.ai.intellect);
  st.ai.floatingPitch = 0;
  st.ai.ap = 1;

  if (st.isTurnZero) {
    addLog(st, 'End of Turn 0: Both players draw up to 4 cards!', 'system');
    st.isTurnZero = false;
  } else {
    addLog(st, `${st.ai.name} draws back up to ${st.ai.hand.length} cards and passes turn.`, 'ai');
  }

  st.activeTurn = 'player';
  st.turnNumber += 1;
  st.player.ap = 1;
  st.player.pitch = 0;
  st.ai.revealedCards = [];

  addLog(st, `--- Turn ${st.turnNumber}: Your Turn ---`, 'player');
}
