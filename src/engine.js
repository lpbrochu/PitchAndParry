import ARCHETYPES from './data/heroes.json';
import { getPlayerHero } from './data/playerHeroes.js';
import { ALLY_PRESETS_BY_ID } from './data/allies.js';
import { DISEASE_TOKENS, DISEASE_TOKEN_ORDER, EMBODIMENT_OF_EARTH_TOKEN, EMBODIMENT_OF_LIGHTNING_TOKEN, FROSTBITE_TOKEN, LIGHTNING_FLOW_TOKEN, MARKED_TOKEN, RUNECHANT_TOKEN, SILVER_TOKEN, SOUL_SHACKLE_TOKEN, SPECTRAL_SHIELD_TOKEN } from './data/tokens.js';
import { closeCardInspectModal, renderFabCard } from './cards.js';
import {
  addLog,
  clearHistory,
  cloneState,
  getHeroIntellect,
  getHeroLife,
  popHistory,
  pushHistory,
  setHistory,
  setState,
  setupConfig,
  state,
} from './state.js';
import {
  persistAutosave,
  validateAndNormalizeSavePayload,
} from './storage.js';
import {
  closeGameOverModal,
  renderAll,
  renderChainArea,
  renderSetupSavedGamesBanner,
  showGameOverModal,
  syncSetupControlsUI,
  updateHeaderFormatBadge,
  updateHeaderSaveButton,
  updateUndoButton,
} from './render.js';

function saveUndoSnapshot() {
  pushHistory();
  updateUndoButton();
}

export function undoAction() {
  if (!popHistory()) return;
  closeGameOverModal();
  updateUndoButton();
  renderAll();
}

const SAGE_LEGAL_RARITIES = new Set(['C', 'R', 'B', 'T']);

const NULLRUNE_BY_SLOT = {
  Head: {
    slot: 'Head',
    name: 'Nullrune Hood',
    block: 0,
    maxBlock: 0,
    type: 'Arcane',
    arcaneBarrier: 1,
    broken: false,
    rarity: 'C',
    art: 'armor_gear',
    img: 'https://legendstory-production-s3-public.s3.amazonaws.com/media/cards/large/1HP346.webp',
    text: 'Arcane Barrier 1 (If your hero would be dealt arcane damage, you may pay 1 resource instead. If you do, prevent 1 arcane damage that source would deal.)',
  },
  Chest: {
    slot: 'Chest',
    name: 'Nullrune Robe',
    block: 0,
    maxBlock: 0,
    type: 'Arcane',
    arcaneBarrier: 1,
    broken: false,
    rarity: 'C',
    art: 'armor_gear',
    img: 'https://legendstory-production-s3-public.s3.amazonaws.com/media/cards/large/1HP347.webp',
    text: 'Arcane Barrier 1 (If your hero would be dealt arcane damage, you may pay 1 resource instead. If you do, prevent 1 arcane damage that source would deal.)',
  },
  Arms: {
    slot: 'Arms',
    name: 'Nullrune Gloves',
    block: 0,
    maxBlock: 0,
    type: 'Arcane',
    arcaneBarrier: 1,
    broken: false,
    rarity: 'C',
    art: 'armor_gear',
    img: 'https://legendstory-production-s3-public.s3.amazonaws.com/media/cards/large/1HP348.webp',
    text: 'Arcane Barrier 1 (If your hero would be dealt arcane damage, you may pay 1 resource instead. If you do, prevent 1 arcane damage that source would deal.)',
  },
  Legs: {
    slot: 'Legs',
    name: 'Nullrune Boots',
    block: 0,
    maxBlock: 0,
    type: 'Arcane',
    arcaneBarrier: 1,
    broken: false,
    rarity: 'C',
    art: 'armor_gear',
    img: 'https://legendstory-production-s3-public.s3.amazonaws.com/media/cards/large/1HP349.webp',
    text: 'Arcane Barrier 1 (If your hero would be dealt arcane damage, you may pay 1 resource instead. If you do, prevent 1 arcane damage that source would deal.)',
  },
};

export function getEquipmentArcaneBarrier(eq) {
  if (!eq || eq.broken) return 0;
  if (typeof eq.arcaneBarrier === 'number') return eq.arcaneBarrier;
  const m = String(eq.text || '').match(/Arcane Barrier\s+(\d+)/i);
  return m ? parseInt(m[1], 10) : 0;
}

function applyArcaneBarrierSideboard(baseEquipment, targetAB) {
  const equip = cloneState(baseEquipment || []);
  const goal = Math.max(0, Math.min(4, parseInt(targetAB, 10) || 0));
  if (goal <= 0) return equip;

  let currentAB = equip.reduce((sum, eq) => sum + getEquipmentArcaneBarrier(eq), 0);
  if (currentAB >= goal) return equip;

  // Prefer replacing non-AB pieces with lowest physical block first (Head / Legs / Arms / Chest)
  const slotPriority = { Head: 0, Legs: 1, Arms: 2, Chest: 3, 'Off-Hand': 4 };
  const replaceableIndices = equip
    .map((eq, idx) => ({ eq, idx }))
    .filter(({ eq }) => getEquipmentArcaneBarrier(eq) === 0 && NULLRUNE_BY_SLOT[eq.slot])
    .sort((a, b) => {
      if ((a.eq.block || 0) !== (b.eq.block || 0)) return (a.eq.block || 0) - (b.eq.block || 0);
      return (slotPriority[a.eq.slot] ?? 9) - (slotPriority[b.eq.slot] ?? 9);
    });

  for (const { eq, idx } of replaceableIndices) {
    if (currentAB >= goal) break;
    equip[idx] = cloneState(NULLRUNE_BY_SLOT[eq.slot]);
    currentAB += 1;
  }

  // Fallback if a hero had an Off-Hand slot instead of one of the 4 standard slots
  if (currentAB < goal) {
    const usedSlots = new Set(equip.map((eq) => eq.slot));
    for (const slot of ['Head', 'Legs', 'Arms', 'Chest']) {
      if (currentAB >= goal) break;
      if (!usedSlots.has(slot)) {
        const offIdx = equip.findIndex((eq) => eq.slot === 'Off-Hand' && getEquipmentArcaneBarrier(eq) === 0);
        if (offIdx !== -1) {
          equip[offIdx] = cloneState(NULLRUNE_BY_SLOT[slot]);
          usedSlots.add(slot);
          currentAB += 1;
        }
      }
    }
  }

  return equip;
}

export function buildAIDeck(archetypeId, format) {
  const rawPool = ARCHETYPES[archetypeId].cardPool;
  const filteredPool = format === 'sage'
    ? rawPool.filter((c) => SAGE_LEGAL_RARITIES.has(c.rarity))
    : rawPool;
  const pool = filteredPool.length > 0 ? filteredPool : rawPool;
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
  const arch = ARCHETYPES[setupConfig.archetypeId];
  const isSage = setupConfig.format === 'sage';
  const playerArch = getPlayerHero(setupConfig.playerHeroId);
  setupConfig.playerName = playerArch
    ? (isSage ? playerArch.youngName : playerArch.adultName)
    : (setupConfig.playerName || 'Your Hero');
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
    pendingInstantArcane: null,
    pendingContract: null,
    gameOver: false,
    winner: null,
    player: {
      heroId: playerArch?.id || null,
      name: setupConfig.playerName,
      life: setupConfig.startingLife,
      maxLife: setupConfig.startingLife,
      ap: 1,
      pitch: 0,
      arsenal: false,
      intimidatedThisTurn: 0,
      frostbites: 0,
      bloodrots: 0,
      frailties: 0,
      inertias: 0,
      marked: false,
      pendingAttack: null,
      allies: [],
      allyPanelOpen: false,
      allyForm: {
        name: 'Custom Ally',
        power: 4,
        life: 3,
        goAgain: false,
        taunt: false,
      },
      instantArcaneForm: {
        power: 3,
        onHit: false,
      },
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
      arsenalHasAimCounter: false,
      arsenalBonusPower: 0,
      arsenalBonusSources: [],
      arsenalDominate: false,
      arsenalLoadedFaceUpThisTurn: false,
      tempIntellectBonus: 0,
      floatingPitch: 0,
      ap: 1,
      weaponUsedThisTurn: false,
      weaponSwingsThisTurn: 0,
      heroAbilityUsedThisTurn: false,
      crosswrapUsedThisTurn: false,
      topDeckKnown: null,
      castInstantThisTurn: false,
      equipment: applyArcaneBarrierSideboard(
        isSage && Array.isArray(arch.sageEquipment) ? arch.sageEquipment : arch.equipment,
        setupConfig.aiArcaneBarrier || 0,
      ),
      sideboardABLevel: setupConfig.aiArcaneBarrier || 0,
      revealedCards: [],
      tokens: {
        bloodrot: 0,
        frailty: 0,
        inertia: 0,
      },
      runechants: 0,
      embodimentOfEarth: 0,
      spectralShields: 0,
      spectralShieldCounters: 0,
      spectralShieldList: [],
      createdAuraThisTurn: false,
      playedNonAttackThisTurn: false,
      arcaneDealtThisTurn: 0,
      wildfireBonus: 0,
      goldCreatedThisTurn: false,
      khakkaraTigerBuff: 0,
      shukoCountThisTurn: 0,
      mordredTideBonus: 0,
      highOctaneActive: false,
      nextAttackBuff: null,
      nextWeaponBuff: null,
      pendingChainAttack: null,
      discardedSixThisTurn: false,
      turnHitTriggers: [],
      marked: false,
      silver: 0,
      hitWithDaggerThisChain: false,
      soul: [],
      chargedThisTurn: false,
      pendingSolflareResource: 0,
      embodimentOfLightning: 0,
      lightningFlow: 0,
      playedLightningThisTurn: false,
      boostsThisTurn: 0,
      draconicLinksThisTurn: 0,
      playedRedThisTurn: false,
      lastAttackName: '',
      hellHammerBanished: false,
      extraWeaponSwingsThisTurn: 0,
      soulShackles: 0,
      playedFromBanishedThisTurn: false,
      ampThisTurn: 0,
      lightningCardsPlayedThisTurn: 0,
      activeSigils: [],
      lastActionElement: '',
      nextActionGoAgain: false,
      playedInstantForNextAttack: false,
      singularityAscended: false,
      dawnbladeCounters: 0,
      dawnbladeHitsThisTurn: 0,
      hundredWindsThisChain: 0,
      banishedSixThisTurn: false,
      drewCardThisTurn: false,
      ashCount: 0,
      tekloCoreCounters: 0,
    },
    attackForm: {
      power: 4,
      arcane: false,
      goAgain: false,
      dominate: false,
      overpower: false,
      piercing: 0,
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
      piercing: 0,
      piercingBonus: 0,
      piercingTriggered: false,
      aiDefendedWithEquipment: false,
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
      playerBlockedWithAttackAction: false,
      playerBlockedWithEquipment: false,
      playerDefReactInput: 0,
      targetAllyId: null,
      targetAllyName: '',
      targetReason: '',
    },
    logs: [],
  };

  setState(initialState);
  drawAICards(state, state.ai.intellect);
  const formatLabel = isSage
    ? `Silver Age (${setupConfig.startingLife} HP vs ${aiStartingLife} HP)`
    : `Classic Constructed (${setupConfig.startingLife} HP vs ${aiStartingLife} HP)`;
  addLog(state, `${formatLabel} match started: ${state.player.name} vs ${state.ai.name}.`, 'system');
  if ((setupConfig.aiArcaneBarrier || 0) > 0) {
    const totalAB = state.ai.equipment.reduce((sum, eq) => sum + getEquipmentArcaneBarrier(eq), 0);
    const abNames = state.ai.equipment.filter((eq) => getEquipmentArcaneBarrier(eq) > 0).map((eq) => eq.name);
    addLog(
      state,
      `✨ Sideboard: ${state.ai.name} equips Arcane Barrier ${totalAB} (${abNames.join(', ')}).`,
      'system',
    );
  }

  if (state.ai.archetypeId === 'mechanologist') {
    state.ai.tekloCoreCounters = 2;
    addLog(
      state,
      `⚙️ ${state.ai.name} Hero Ability: Starts the match with Teklo Core in the arena (2 steam counters — grants +2 resources at the start of her action phase)!`,
      'ai',
    );
  }

  if (state.activeTurn === 'ai') {
    addLog(state, `${state.ai.name} won the opening roll and goes first (Turn 0)!`, 'ai');
    if (state.ai.archetypeId === 'mechanologist' && (state.ai.tekloCoreCounters || 0) > 0) {
      state.ai.tekloCoreCounters -= 1;
      state.ai.floatingPitch += 2;
      addLog(state, `⚙️ Teklo Core: Removes 1 steam counter → ${state.ai.name} gains +2 resources (${state.ai.tekloCoreCounters} left)!`, 'ai');
    }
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
  if (state && !state.gameOver) {
    persistAutosave();
  }
  closeGameOverModal();
  closePeekDeckModal();
  closeCardInspectModal();
  setState(null);
  clearHistory();
  updateUndoButton();
  document.getElementById('gameScreen').classList.add('hidden');
  document.getElementById('headerControls').classList.add('hidden');
  document.getElementById('setupScreen').classList.remove('hidden');
  renderSetupSavedGamesBanner();
  updateHeaderSaveButton();
}

export function restoreMatchFromSave(rawPayload) {
  const normalized = validateAndNormalizeSavePayload(rawPayload);
  const st = normalized.state;

  setupConfig.format = st.format;
  if (st.player.heroId && getPlayerHero(st.player.heroId)) {
    setupConfig.playerHeroId = st.player.heroId;
  }
  setupConfig.playerName = st.player.name;
  setupConfig.startingLife = st.player.maxLife || st.player.life || (st.format === 'sage' ? 20 : 40);
  setupConfig.archetypeId = st.ai.archetypeId;
  setupConfig.aiArcaneBarrier = Math.max(0, Math.min(4, parseInt(st.ai.sideboardABLevel ?? normalized.setupConfig?.aiArcaneBarrier ?? 0, 10) || 0));
  if (normalized.setupConfig?.firstPlayer === 'ai' || normalized.setupConfig?.firstPlayer === 'player') {
    setupConfig.firstPlayer = normalized.setupConfig.firstPlayer;
  }

  closeGameOverModal();
  closePeekDeckModal();
  closeCardInspectModal();

  setState(cloneState(st));
  setHistory(normalized.history || []);
  syncSetupControlsUI();
  updateUndoButton();

  document.getElementById('setupScreen').classList.add('hidden');
  document.getElementById('gameScreen').classList.remove('hidden');
  document.getElementById('headerControls').classList.remove('hidden');

  renderAll();
  return normalized;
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

export function setInMatchAIArcaneBarrier(targetAB) {
  if (!state || state.gameOver) return;
  const level = Math.max(0, Math.min(4, parseInt(targetAB, 10) || 0));
  const arch = ARCHETYPES[state.ai.archetypeId];
  if (!arch) return;
  saveUndoSnapshot();
  setupConfig.aiArcaneBarrier = level;
  const baseEquip = state.format === 'sage' && Array.isArray(arch.sageEquipment) ? arch.sageEquipment : arch.equipment;
  state.ai.equipment = applyArcaneBarrierSideboard(baseEquip, level);
  state.ai.sideboardABLevel = level;
  const totalAB = state.ai.equipment.reduce((sum, eq) => sum + getEquipmentArcaneBarrier(eq), 0);
  const abNames = state.ai.equipment.filter((eq) => getEquipmentArcaneBarrier(eq) > 0).map((eq) => eq.name);
  addLog(
    state,
    level > 0
      ? `✨ Sideboard updated: ${state.ai.name} now has Arcane Barrier ${totalAB} (${abNames.join(', ')}).`
      : `🛡️ Sideboard reset: ${state.ai.name} returns to standard equipment (AB ${totalAB}).`,
    'system',
  );
  renderAll();
}

export function toggleAllySummonPanel() {
  if (!state) return;
  state.player.allyPanelOpen = !state.player.allyPanelOpen;
  renderAll();
}

function createAllyInstance({ name, power, life, goAgain = false, taunt = false, icon = '🛡️', valueBonus = 1 }) {
  const cleanPower = Math.max(0, parseInt(power, 10) || 0);
  const cleanLife = Math.max(1, parseInt(life, 10) || 1);
  return {
    uid: `ally_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: (name || 'Ally').trim() || 'Ally',
    icon,
    power: cleanPower,
    life: cleanLife,
    maxLife: cleanLife,
    goAgain: !!goAgain,
    taunt: !!taunt,
    valueBonus: Number(valueBonus) || 0,
    attackedThisTurn: false,
  };
}

export function summonPresetAlly(presetId) {
  if (!state || state.gameOver) return;
  const preset = ALLY_PRESETS_BY_ID[presetId];
  if (!preset) return;
  saveUndoSnapshot();
  if (!state.player.allies) state.player.allies = [];
  const ally = createAllyInstance(preset);
  state.player.allies.push(ally);
  const tags = [
    `${ally.power}⚔️`,
    `${ally.life}❤️`,
    ally.goAgain ? 'Go Again' : null,
    ally.taunt ? 'Taunt' : null,
  ].filter(Boolean).join(' • ');
  addLog(state, `${ally.icon} You summoned ally ${ally.name} (${tags}) into your arena.`, 'player');
  renderAll();
}

export function setCustomAllyField(field, val) {
  if (!state?.player?.allyForm) return;
  if (field === 'name') {
    state.player.allyForm.name = String(val ?? '');
    persistAutosave();
    return;
  }
  if (field === 'power') {
    state.player.allyForm.power = Math.max(0, Math.min(30, parseInt(val, 10) || 0));
  } else if (field === 'life') {
    state.player.allyForm.life = Math.max(1, Math.min(30, parseInt(val, 10) || 1));
  }
  renderAll();
}

export function adjustCustomAllyStat(field, delta) {
  if (!state?.player?.allyForm) return;
  if (field === 'power') {
    state.player.allyForm.power = Math.max(0, Math.min(30, (state.player.allyForm.power || 0) + delta));
  } else if (field === 'life') {
    state.player.allyForm.life = Math.max(1, Math.min(30, (state.player.allyForm.life || 1) + delta));
  }
  renderAll();
}

export function toggleCustomAllyFlag(flag) {
  if (!state?.player?.allyForm) return;
  if (flag === 'goAgain' || flag === 'taunt') {
    state.player.allyForm[flag] = !state.player.allyForm[flag];
    renderAll();
  }
}

export function summonCustomAlly() {
  if (!state || state.gameOver) return;
  const form = state.player.allyForm || { name: 'Custom Ally', power: 4, life: 3, goAgain: false, taunt: false };
  saveUndoSnapshot();
  if (!state.player.allies) state.player.allies = [];
  const ally = createAllyInstance({
    name: form.name || 'Custom Ally',
    power: form.power,
    life: form.life,
    goAgain: form.goAgain,
    taunt: form.taunt,
    icon: '🛡️',
    valueBonus: 1,
  });
  state.player.allies.push(ally);
  const tags = [
    `${ally.power}⚔️`,
    `${ally.life}❤️`,
    ally.goAgain ? 'Go Again' : null,
    ally.taunt ? 'Taunt' : null,
  ].filter(Boolean).join(' • ');
  addLog(state, `🛡️ You summoned custom ally ${ally.name} (${tags}) into your arena.`, 'player');
  renderAll();
}

export function adjustPlayerAllyStat(allyUid, field, delta) {
  if (!state?.player?.allies) return;
  const idx = state.player.allies.findIndex((a) => a.uid === allyUid);
  if (idx === -1) return;
  saveUndoSnapshot();
  const ally = state.player.allies[idx];
  if (field === 'power') {
    ally.power = Math.max(0, ally.power + delta);
    addLog(state, `${ally.icon} ${ally.name} Power ${delta >= 0 ? '+' : ''}${delta} → ${ally.power}⚔️.`, 'player');
  } else if (field === 'life') {
    const wasFull = ally.life >= ally.maxLife;
    ally.life += delta;
    if (ally.life <= 0) {
      state.player.allies.splice(idx, 1);
      addLog(state, `💀 Your ally ${ally.name} was reduced to 0❤️ and destroyed.`, 'system');
      renderAll();
      return;
    }
    if (delta > 0 && (wasFull || ally.life > ally.maxLife)) {
      ally.maxLife = ally.life;
    }
    addLog(state, `${ally.icon} ${ally.name} Life ${delta >= 0 ? '+' : ''}${delta} → ${ally.life}/${ally.maxLife}❤️.`, 'player');
  }
  renderAll();
}

export function togglePlayerAllyFlag(allyUid, flag) {
  if (!state?.player?.allies) return;
  const ally = state.player.allies.find((a) => a.uid === allyUid);
  if (!ally || (flag !== 'goAgain' && flag !== 'taunt')) return;
  saveUndoSnapshot();
  ally[flag] = !ally[flag];
  const label = flag === 'taunt'
    ? (ally.taunt ? 'now has 🛡️ Taunt (AI must target it!)' : 'no longer has Taunt')
    : (ally.goAgain ? 'gained ⚡ Go Again' : 'lost Go Again');
  addLog(state, `${ally.icon} ${ally.name} ${label}.`, 'player');
  renderAll();
}

export function removePlayerAlly(allyUid) {
  if (!state?.player?.allies) return;
  const idx = state.player.allies.findIndex((a) => a.uid === allyUid);
  if (idx === -1) return;
  saveUndoSnapshot();
  const [removed] = state.player.allies.splice(idx, 1);
  addLog(state, `💀 Your ally ${removed.name} left the arena.`, 'player');
  renderAll();
}

function healPlayerAlliesEndPhase(st) {
  const allies = st.player.allies || [];
  if (allies.length === 0) return null;
  const healedNames = [];
  allies.forEach((ally) => {
    ally.attackedThisTurn = false;
    if (ally.life < ally.maxLife) {
      ally.life = ally.maxLife;
      healedNames.push(`${ally.name} (${ally.maxLife}❤️)`);
    }
  });
  if (healedNames.length > 0) {
    const msg = `💚 End Phase (CR 8.2.8b): Surviving allies healed to full Life — ${healedNames.join(', ')}.`;
    addLog(st, msg, 'system');
    return msg;
  }
  return null;
}

export function setAttackPower(val) {
  state.attackForm.power = Math.max(1, val);
  renderChainArea();
}

export function setInstantArcanePower(val) {
  if (!state?.player) return;
  if (!state.player.instantArcaneForm) state.player.instantArcaneForm = { power: 3, onHit: false };
  state.player.instantArcaneForm.power = Math.max(1, Math.min(30, parseInt(val, 10) || 1));
  renderChainArea();
}

export function adjustInstantArcanePower(delta) {
  if (!state?.player) return;
  if (!state.player.instantArcaneForm) state.player.instantArcaneForm = { power: 3, onHit: false };
  state.player.instantArcaneForm.power = Math.max(1, Math.min(30, (state.player.instantArcaneForm.power || 3) + delta));
  renderChainArea();
}

export function toggleInstantArcaneOnHit() {
  if (!state?.player) return;
  if (!state.player.instantArcaneForm) state.player.instantArcaneForm = { power: 3, onHit: false };
  state.player.instantArcaneForm.onHit = !state.player.instantArcaneForm.onHit;
  renderChainArea();
}

export function castPlayerInstantArcane(powerOverride = null) {
  if (!state || state.gameOver || state.pendingInstantArcane) return;
  const form = state.player.instantArcaneForm || { power: 3, onHit: false };
  const power = Math.max(1, parseInt(powerOverride ?? form.power, 10) || 1);
  const onHit = !!form.onHit;

  saveUndoSnapshot();

  // Casting an Instant spell triggers & destroys any active Frostbites on the player
  if ((state.player.frostbites || 0) > 0) {
    const fbCount = state.player.frostbites;
    state.player.frostbites = 0;
    addLog(
      state,
      `❄️ Frostbite ×${fbCount} triggered on your Instant Arcane spell (+${fbCount} extra resource cost) and destroyed.`,
      'player',
      FROSTBITE_TOKEN,
    );
  }

  const prevRevealedLen = (state.ai.revealedCards || []).length;
  const blockResult = computeAIBlocks(state, {
    power,
    arcane: true,
    goAgain: false,
    dominate: false,
    overpower: false,
    onHit,
  });
  const newRevealed = (state.ai.revealedCards || []).slice(prevRevealedLen);
  const pitchedCards = newRevealed.map((r) => r.card).filter(Boolean);

  state.pendingInstantArcane = {
    power,
    bonusPower: 0,
    onHit,
    prevented: blockResult.totalBlock,
    breakdown: blockResult.breakdown,
    pitchedCards,
    firstRevealedCard: blockResult.firstRevealedCard,
  };

  addLog(
    state,
    `✨ Stack: You cast ${power} Instant Arcane${onHit ? ' [Surge/On-Hit]' : ''}. ${state.ai.name} prevents ${blockResult.totalBlock} (${blockResult.breakdown.join(' • ')}).`,
    'player',
    blockResult.firstRevealedCard,
  );
  renderAll();
}

export function triggerPlayerRunechant() {
  if (!state || state.gameOver || state.pendingInstantArcane) return;
  saveUndoSnapshot();

  const blockResult = computeAIBlocks(state, {
    power: 1,
    arcane: true,
    goAgain: false,
    dominate: false,
    overpower: false,
    onHit: false,
  });

  const rawNetDamage = Math.max(0, 1 - blockResult.totalBlock);
  const wardResult = applyAISpectralShieldWard(state, rawNetDamage, 'Runechant');
  const netDamage = wardResult.remainingDamage;

  const nextCount = (state.player.lastRunechantFeedback?.count || 0) + 1;
  let feedbackMsg = '';
  let feedbackTone = 'hit';

  if (netDamage > 0) {
    state.ai.life = Math.max(0, state.ai.life - netDamage);
    feedbackMsg = `Dealt 1 Arcane damage to ${state.ai.name} (${state.ai.life} HP left)`;
    feedbackTone = 'hit';
    addLog(
      state,
      `✨ Your Runechant destroyed → deals 1 Arcane damage to ${state.ai.name} (${state.ai.life} HP left)!`,
      'player',
      RUNECHANT_TOKEN,
    );
  } else if (wardResult.prevented > 0) {
    const rem = state.ai.spectralShields || 0;
    feedbackMsg = `Popped 1 Spectral Shield via Ward (${rem} remaining — 0 dmg)`;
    feedbackTone = 'ward';
    addLog(
      state,
      `✨ Your Runechant destroyed (1 Arcane) → prevented by ${state.ai.name}'s Spectral Shield Ward (0 damage)!`,
      'player',
      RUNECHANT_TOKEN,
    );
  } else {
    const abText = (blockResult.breakdown || []).join(' • ');
    feedbackMsg = `Prevented by Arcane Barrier (0 dmg)`;
    feedbackTone = 'blocked';
    addLog(
      state,
      `✨ Your Runechant destroyed (1 Arcane) → prevented by ${state.ai.name} (${abText})!`,
      'player',
      blockResult.firstRevealedCard || RUNECHANT_TOKEN,
    );
  }

  state.player.lastRunechantFeedback = {
    count: nextCount,
    message: feedbackMsg,
    tone: feedbackTone,
    ts: Date.now(),
  };

  if (state.chain) {
    const breakdownParts = [];
    if (blockResult.totalBlock > 0) breakdownParts.push((blockResult.breakdown || []).join(' • '));
    if (wardResult.prevented > 0) breakdownParts.push(`Spectral Shield Ward prevented ${wardResult.prevented}`);
    if (breakdownParts.length === 0) breakdownParts.push('Unprevented');
    state.chain.lastInstantArcane = {
      power: 1,
      prevented: blockResult.totalBlock + wardResult.prevented,
      netDamage,
      breakdown: `Runechant: ${breakdownParts.join(' • ')}`,
      aiLifeAfter: state.ai.life,
    };
  }

  checkVictoryCondition();
  renderAll();
}

export function adjustPendingInstantArcane(delta) {
  if (!state?.pendingInstantArcane) return;
  const p = state.pendingInstantArcane;
  const nextTotal = Math.max(0, p.power + (p.bonusPower || 0) + delta);
  p.bonusPower = nextTotal - p.power;
  renderChainArea();
}

export function resolvePendingInstantArcane() {
  if (!state?.pendingInstantArcane || state.gameOver) return;
  saveUndoSnapshot();

  const p = state.pendingInstantArcane;
  const totalPower = Math.max(0, p.power + (p.bonusPower || 0));
  const rawNetDamage = Math.max(0, totalPower - p.prevented);
  const wardResult = applyAISpectralShieldWard(state, rawNetDamage, 'Instant Arcane');
  const netDamage = wardResult.remainingDamage;
  if (netDamage > 0) {
    state.ai.life = Math.max(0, state.ai.life - netDamage);
  }

  const breakdownText = (p.breakdown || []).join(' • ');
  const wardNote = wardResult.prevented > 0
    ? ` + Spectral Shield Ward prevented ${wardResult.prevented}`
    : '';
  const msg = netDamage > 0
    ? `⚡ Instant Arcane (${totalPower}✨) resolved: ${state.ai.name} prevented ${p.prevented}${wardNote} and took ${netDamage} Arcane damage (${state.ai.life} HP left)!`
    : `⚡ Instant Arcane (${totalPower}✨) resolved: ${state.ai.name} prevented all ${totalPower} Arcane damage${wardNote} (0 damage).`;

  if (state.chain) {
    state.chain.lastInstantArcane = {
      power: totalPower,
      prevented: p.prevented,
      netDamage,
      breakdown: breakdownText,
      aiLifeAfter: state.ai.life,
    };
  }

  state.pendingInstantArcane = null;
  addLog(state, msg, 'player', p.firstRevealedCard);
  checkVictoryCondition();
  renderAll();
}

export function adjustAttackPower(delta) {
  state.attackForm.power = Math.max(1, state.attackForm.power + delta);
  renderChainArea();
}

export function toggleAttackKeyword(key) {
  state.attackForm[key] = !state.attackForm[key];
  renderChainArea();
}

export function setAttackPiercing(val) {
  state.attackForm.piercing = Math.max(0, Math.min(9, parseInt(val, 10) || 0));
  renderChainArea();
}

export function adjustAttackPiercing(delta) {
  state.attackForm.piercing = Math.max(0, Math.min(9, (state.attackForm.piercing || 0) + delta));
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

export function destroyAIArsenal() {
  if (!state || state.gameOver) return;
  if (!state.ai.arsenal) {
    addLog(state, `💥 ${state.ai.name}'s Arsenal is empty — nothing to destroy.`, 'system');
    renderAll();
    return;
  }

  saveUndoSnapshot();

  const destroyed = state.ai.arsenal;
  state.ai.arsenal = null;
  state.ai.arsenalFaceUp = false;
  state.ai.arsenalBonusPower = 0;
  state.ai.arsenalBonusSources = [];
  state.ai.arsenalDominate = false;
  state.ai.arsenalLoadedFaceUpThisTurn = false;

  if (!state.ai.graveyard) state.ai.graveyard = [];
  state.ai.graveyard.push(destroyed);
  state.ai.revealedCards.push({
    card: destroyed,
    role: 'DESTROYED (ARSENAL)',
    badgeColor: 'bg-rose-600 text-white',
  });
  addLog(
    state,
    `💥 ${state.ai.name}'s Arsenal (${destroyed.name}) is destroyed and sent to graveyard (${state.ai.graveyard.length} in GY).`,
    'player',
    destroyed,
  );
  renderAll();
}

function isAttackActionCard(card) {
  if (!card) return false;
  if (card.isNonAttackAction || card.isAttackReaction || card.isDefenseReaction || card.isBlockOnly || card.isInstantCard || card.arcane) {
    return false;
  }
  const ct = (card.cardType || '').toLowerCase();
  if (ct.includes('weapon') || ct.includes('dragon') || ct.includes('reaction') || ct.includes('instant') || ct.includes('block') || ct.includes('aura') || ct.includes('item')) {
    return false;
  }
  return ct.includes('attack') || ct.includes('arrow');
}

export function revealAndBanishAIArsenal() {
  if (!state || state.gameOver) return;
  if (!state.ai.arsenal) {
    addLog(state, `⚡ Smash Up: ${state.ai.name}'s Arsenal is empty — nothing to turn face-up or banish.`, 'system');
    renderAll();
    return;
  }

  saveUndoSnapshot();

  const card = state.ai.arsenal;
  const wasFaceUp = !!state.ai.arsenalFaceUp;
  state.ai.arsenalFaceUp = true;

  if (isAttackActionCard(card)) {
    state.ai.arsenal = null;
    state.ai.arsenalFaceUp = false;
    state.ai.arsenalBonusPower = 0;
    state.ai.arsenalBonusSources = [];
    state.ai.arsenalDominate = false;
    state.ai.arsenalLoadedFaceUpThisTurn = false;

    if (!state.ai.banished) state.ai.banished = [];
    state.ai.banished.push(card);
    state.ai.revealedCards.push({
      card,
      role: 'BANISHED (ARSENAL)',
      badgeColor: 'bg-orange-600 text-white',
    });
    addLog(
      state,
      `⚡ Smash Up: ${wasFaceUp ? `${card.name} was face-up` : `Turned ${card.name} face-up`} in ${state.ai.name}'s Arsenal — it is an Attack Action card, so it is banished (${state.ai.banished.length} banished)!`,
      'player',
      card,
    );
  } else {
    state.ai.revealedCards.push({
      card,
      role: 'ARSENAL (FACE-UP)',
      badgeColor: 'bg-amber-500 text-slate-950',
    });
    addLog(
      state,
      `👁️ Smash Up: ${wasFaceUp ? `${card.name} is already face-up` : `Turned ${card.name} face-up`} in ${state.ai.name}'s Arsenal — not an Attack Action card (${card.cardType || 'Non-Attack'}), so it stays face-up in Arsenal.`,
      'player',
      card,
    );
  }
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
  return card.pitch === 3 && (!!card.arcane || (!!card.isNonAttackAction && !card.isInstantCard));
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

function createPlayerFrailty(st, count, sourceLabel) {
  if (!count || count <= 0) return 0;
  st.player.frailties = (st.player.frailties || 0) + count;
  addLog(
    st,
    `🦴 CREATE ${count > 1 ? `${count} FRAILTY TOKENS` : 'A FRAILTY TOKEN'} under YOUR control (${sourceLabel})! Your Arsenal & Weapon attacks have -${st.player.frailties} Power until End of Turn.`,
    'ai',
    DISEASE_TOKENS.frailty,
  );
  return count;
}

export function resolvePlayerFrailties() {
  if (!state || !(state.player.frailties > 0)) return;
  saveUndoSnapshot();
  const count = state.player.frailties;
  state.player.frailties = 0;
  addLog(
    state,
    `🦴 Cleared ${count > 1 ? `${count} Frailty tokens` : 'Frailty token'} from your arena.`,
    'player',
    DISEASE_TOKENS.frailty,
  );
  renderAll();
}

function createPlayerInertia(st, count, sourceLabel) {
  if (!count || count <= 0) return 0;
  st.player.inertias = (st.player.inertias || 0) + count;
  addLog(
    st,
    `🌀 CREATE ${count > 1 ? `${count} INERTIA TOKENS` : 'AN INERTIA TOKEN'} under YOUR control (${sourceLabel})! At the beginning of your End Phase, destroy it and put all cards from your hand and Arsenal on the bottom of your deck.`,
    'ai',
    DISEASE_TOKENS.inertia,
  );
  return count;
}

function chooseAIDiseaseTokenForPlayer(st) {
  const p = st?.player || {};
  if ((p.life || 0) <= 6) return 'bloodrot';
  if (p.arsenal && (p.inertias || 0) === 0) return 'inertia';
  if ((p.bloodrots || 0) === 0) return 'bloodrot';
  if ((p.frailties || 0) === 0) return 'frailty';
  if ((p.inertias || 0) === 0) return 'inertia';
  return 'bloodrot';
}

export function resolvePlayerInertias() {
  if (!state || !(state.player.inertias > 0)) return;
  saveUndoSnapshot();
  const count = state.player.inertias;
  state.player.inertias = 0;
  state.player.arsenal = false;
  addLog(
    state,
    `🌀 Inertia resolved (${count}) — Put all cards from your physical hand and Arsenal on the bottom of your deck.`,
    'player',
    DISEASE_TOKENS.inertia,
  );
  renderAll();
}

function setHeroMarked(st, target, isMarked, sourceLabel = '') {
  const hero = target === 'ai' ? st?.ai : st?.player;
  if (!hero) return false;
  const next = !!isMarked;
  const prev = !!hero.marked;
  hero.marked = next;
  if (next && !prev) {
    const label = target === 'ai' ? st.ai.name : 'Your hero';
    addLog(
      st,
      `🎯 ${label} is now MARKED${sourceLabel ? ` (${sourceLabel})` : ''}! Remains marked until hit by an opponent source.`,
      target === 'ai' ? 'player' : 'ai',
      MARKED_TOKEN,
    );
  } else if (!next && prev) {
    const label = target === 'ai' ? st.ai.name : 'Your hero';
    addLog(
      st,
      `🎯 Marked cleared from ${label}${sourceLabel ? ` (${sourceLabel})` : ''}.`,
      target === 'ai' ? 'ai' : 'player',
      MARKED_TOKEN,
    );
  }
  return next;
}

export function toggleHeroMarked(target = 'player') {
  if (!state) return;
  const hero = target === 'ai' ? state.ai : state.player;
  if (!hero) return;
  saveUndoSnapshot();
  setHeroMarked(state, target, !hero.marked, 'manual toggle');
  renderAll();
}

export function adjustAISilver(delta) {
  if (!state || !delta) return;
  saveUndoSnapshot();
  const next = Math.max(0, (state.ai.silver || 0) + delta);
  if (next === (state.ai.silver || 0)) return;
  state.ai.silver = next;
  addLog(
    state,
    delta > 0
      ? `🪙 Added ${delta} Silver token to ${state.ai.name} (${state.ai.silver} total).`
      : `🪙 Removed ${Math.abs(delta)} Silver token from ${state.ai.name} (${state.ai.silver} remaining).`,
    'system',
    SILVER_TOKEN,
  );
  renderAll();
}

export function adjustAIEmbodimentOfLightning(delta) {
  if (!state || !delta) return;
  saveUndoSnapshot();
  const prev = state.ai.embodimentOfLightning || 0;
  const next = Math.max(0, prev + delta);
  if (next === prev) return;
  state.ai.embodimentOfLightning = next;
  addLog(
    state,
    delta > 0
      ? `⚡ Added ${delta} Embodiment of Lightning token to ${state.ai.name} (${next} active).`
      : `⚡ Removed ${Math.abs(delta)} Embodiment of Lightning token from ${state.ai.name} (${next} remaining).`,
    'system',
    EMBODIMENT_OF_LIGHTNING_TOKEN,
  );
  renderAll();
}

export function adjustAILightningFlow(delta) {
  if (!state || !delta) return;
  saveUndoSnapshot();
  const prev = state.ai.lightningFlow || 0;
  const next = Math.max(0, prev + delta);
  if (next === prev) return;
  state.ai.lightningFlow = next;
  addLog(
    state,
    delta > 0
      ? `⚡ Added ${delta} Lightning Flow token to ${state.ai.name} (${next} active).`
      : `⚡ Removed ${Math.abs(delta)} Lightning Flow token from ${state.ai.name} (${next} remaining).`,
    'system',
    LIGHTNING_FLOW_TOKEN,
  );
  renderAll();
}

export function resolvePendingContract(silverCount = 0) {
  if (!state?.pendingContract) return;
  saveUndoSnapshot();
  const pending = state.pendingContract;
  const maxSilver = Math.max(1, pending.maxSilver || 1);
  const count = Math.max(0, Math.min(maxSilver, Number(silverCount) || 0));

  if (count > 0) {
    state.ai.silver = (state.ai.silver || 0) + count;
    const msg = `🪙 Contract completed (${pending.cardName} — ${pending.propertyLabel})! ${state.ai.name} creates ${count} Silver token${count > 1 ? 's' : ''} (${state.ai.silver} total).`;
    addLog(state, msg, 'ai', SILVER_TOKEN);
    if (state.activeTurn === 'ai') {
      if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
      state.ai.turnHitTriggers.push(msg);
    }
  } else {
    const msg = `📜 Contract (${pending.cardName}): Banished card did not match "${pending.propertyLabel}" — 0 Silver created.`;
    addLog(state, msg, 'player', pending.cardObj || null);
  }

  state.pendingContract = null;
  if (!state.gameOver && state.activeTurn === 'ai') {
    executeNextAIStep(state);
  }
  renderAll();
}

function performVictorClash(st, sourceLabel) {
  if (!st.ai.deck || st.ai.deck.length === 0) return;
  const topCard = st.ai.deck[st.ai.deck.length - 1];
  const pwr = topCard.attack ?? 0;
  st.ai.revealedCards.push({
    card: topCard,
    role: `CLASH (${pwr}⚔️)`,
    badgeColor: 'bg-amber-400 text-slate-950',
  });
  if (pwr >= 6) {
    let drawNote = '';
    if (st.ai.archetypeId === 'victor' && !st.ai.goldCreatedThisTurn) {
      st.ai.goldCreatedThisTurn = true;
      drawAICards(st, st.ai.hand.length + 1);
      drawNote = ` → Victor's Gold trigger draws 1 card (${st.ai.hand.length} in hand)!`;
    }
    addLog(
      st,
      `👑 CLASH (${sourceLabel})! ${st.ai.name} reveals ${topCard.name} (${pwr}⚔️ Power) from top of deck — reveal top of YOUR physical deck to compare!${drawNote}`,
      'ai',
      topCard,
    );
  } else {
    addLog(
      st,
      `⚔️ CLASH (${sourceLabel})! ${st.ai.name} reveals ${topCard.name} (${pwr}⚔️ Power) from top of deck — reveal top of YOUR physical deck to see who wins!`,
      'ai',
      topCard,
    );
  }
}

function canKanoActivateInstantSpin(st, context = 'manual') {
  if (st.ai.archetypeId !== 'kano' || st.ai.castInstantThisTurn || st.ai.deck.length === 0) return false;
  const availPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);
  if (availPitch < 3) return false;
  if (context === 'manual') return true;
  if (st.player.life <= 5) return true;
  if (context === 'endTurn' && !st.isTurnZero && availPitch >= 4 && st.ai.hand.length >= 2) return true;
  return false;
}

function executeKanoInstantSpin(st, interruptContext) {
  st.ai.revealedCards = [];
  const pitchedNames = [];
  while (st.ai.floatingPitch < 3 && st.ai.hand.length > 0) {
    st.ai.hand.sort((a, b) => (b.pitch || 0) - (a.pitch || 0));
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
  st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - 3);
  st.ai.castInstantThisTurn = true;

  const topCard = st.ai.deck.pop();
  st.ai.topDeckKnown = null;
  const pitchNote = pitchedNames.length > 0 ? ` (pitched ${pitchedNames.join(', ')})` : '';
  const spellCost = getEffectiveCardCost(st, topCard);
  const availAfter = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);

  if (topCard.arcane && availAfter >= spellCost) {
    addLog(
      st,
      `🔥 Kano Hero Ability (3●)${pitchNote}: ${st.ai.name} banishes ${topCard.name} from top of deck and casts it at Instant speed!`,
      'ai',
      topCard,
    );
    executeIyslanderInstantSpellCard(st, topCard, interruptContext, 'KANO INSTANT', 0);
    return true;
  }

  if (topCard.isNonAttackAction && availAfter >= spellCost) {
    addLog(
      st,
      `🔥 Kano Hero Ability (3●)${pitchNote}: ${st.ai.name} banishes ${topCard.name} from top of deck and plays it at Instant speed!`,
      'ai',
      topCard,
    );
    const pitchedForSpell = [];
    while (st.ai.floatingPitch < spellCost && st.ai.hand.length > 0) {
      st.ai.hand.sort((a, b) => (b.pitch || 0) - (a.pitch || 0));
      const p = st.ai.hand.shift();
      st.ai.floatingPitch += p.pitch || 0;
      st.ai.pitchZone.push(p);
      if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
      st.ai.pitchedThisTurn.push(p);
      pitchedForSpell.push(`${p.name} (+${p.pitch})`);
      st.ai.revealedCards.push({ card: p, role: `PITCHED (+${p.pitch})`, badgeColor: 'bg-amber-500 text-slate-950' });
    }
    st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - spellCost);
    resolveNonAttackAction(st, topCard, false);
    return false;
  }

  if (!st.ai.banished) st.ai.banished = [];
  st.ai.banished.push(topCard);
  st.ai.revealedCards.push({
    card: topCard,
    role: 'BANISHED (KANO)',
    badgeColor: 'bg-orange-600 text-white',
  });
  addLog(
    st,
    `🔥 Kano Hero Ability (3●)${pitchNote}: ${st.ai.name} banishes ${topCard.name} from top of deck (cannot afford ${spellCost} cost right now).`,
    'ai',
    topCard,
  );
  return false;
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
  if ((st.ai.archetypeId !== 'wizard' && st.ai.archetypeId !== 'kano') || st.format === 'sage') return null;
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
  const isFrostHex = card.nonAttackEffect?.type === 'frostHexAura';
  if (!isFrostHex) {
    if (!st.ai.graveyard) st.ai.graveyard = [];
    st.ai.graveyard.push(card);
  }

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

  const isKano = st.ai.archetypeId === 'kano';
  const spellIcon = isKano ? '🔥' : '❄️';

  if (pitchedNames.length > 0) {
    addLog(st, `${spellIcon} ${st.ai.name} pitches ${pitchedNames.join(', ')} on YOUR turn.`, 'ai');
  }

  const isPureDisruption = !!card.isPureDisruptionSpell || isFrostHex;
  const oppBonus = card.opponentTurnBonus || 0;
  const wildfireBonus = st.ai.wildfireBonus || 0;
  const baseCardDmg = card.isBlazingAether
    ? (st.ai.arcaneDealtThisTurn || 0)
    : (card.attack || 0);
  const crucibleBonus = isPureDisruption ? 0 : tryActivateCrucibleBoost(st);
  const effectivePower = isPureDisruption ? 0 : (baseCardDmg + oppBonus + wildfireBonus + crucibleBonus);

  st.ai.revealedCards.push({
    card,
    role: fromLabel,
    badgeColor: isKano ? 'bg-orange-500 text-slate-950' : 'bg-cyan-500 text-slate-950',
  });

  if (isPureDisruption) {
    if (isFrostHex) {
      st.player.frostHexCount = (st.player.frostHexCount || 0) + 1;
      addLog(
        st,
        `${spellIcon} INSTANT ON YOUR TURN: ${st.ai.name} plays ${card.name} (${fromLabel}) into your arena — Affliction (${st.player.frostHexCount} active): At your end phase, each Frostbite you control deals 1 arcane damage to you!`,
        'ai',
        card,
      );
    } else {
      addLog(
        st,
        `${spellIcon} INSTANT ON YOUR TURN: ${st.ai.name} plays ${card.name} (${fromLabel}) as an Instant!`,
        'ai',
        card,
      );
    }
  } else {
    const bonusParts = [];
    if (oppBonus > 0) bonusParts.push(`+${oppBonus} opponent's turn bonus`);
    if (wildfireBonus > 0) bonusParts.push(`+${wildfireBonus} Aether Wildfire`);
    if (crucibleBonus > 0) bonusParts.push(`+${crucibleBonus} Crucible of Aetherweave`);
    addLog(
      st,
      `${spellIcon} INSTANT ON YOUR TURN: ${st.ai.name} plays ${card.name} (${fromLabel}) as an Instant for ${effectivePower} Arcane Damage${bonusParts.length ? ` (${bonusParts.join(', ')})` : ''}!`,
      'ai',
      card,
    );
  }

  let createdFrostbite = 0;
  const fbSources = [];
  // 1. Iyslander Hero Ability: Whenever you play an Ice card during an opponent's turn, create a Frostbite token under their control!
  if (st.ai.archetypeId === 'wizard' && isIceCard(card)) {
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
  if (state.ai.archetypeId !== 'wizard' && state.ai.archetypeId !== 'kano') return;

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
  if (!state.ai.castInstantThisTurn && canKanoActivateInstantSpin(state, 'manual')) {
    executeKanoInstantSpin(state, 'manual');
    renderAll();
    return;
  }
  if (!state.ai.castInstantThisTurn && canIyslanderCastWaningMoon(state, false)) {
    state.ai.revealedCards = [];
    executeIyslanderWaningMoonInstant(state, 'manual');
    renderAll();
    return;
  }

  const icon = state.ai.archetypeId === 'kano' ? '🔥' : '❄️';
  addLog(state, `${icon} ${state.ai.name} has no Instant response and passes priority.`, 'system');
  renderAll();
}

function finishDeclarePlayerAttack(st, atkPayload) {
  const { power, arcane, goAgain, dominate, overpower, piercing = 0, onHit, onHitTokens, allyUid, cardLabel } = atkPayload;
  if (allyUid && st.player.allies) {
    const attackingAlly = st.player.allies.find((a) => a.uid === allyUid);
    if (attackingAlly) {
      attackingAlly.attackedThisTurn = true;
    }
  }
  const activeTokenNames = DISEASE_TOKEN_ORDER
    .filter((k) => onHitTokens[k])
    .map((k) => DISEASE_TOKENS[k].name);
  const effectiveOnHit = onHit || activeTokenNames.length > 0;
  const nextLink = st.chain.linkNumber + 1;

  if (st.player.ap > 0) {
    st.player.ap -= 1;
  }

  st.ai.revealedCards = [];
  const effectivePiercing = arcane ? 0 : Math.max(0, piercing || 0);
  const blockResult = computeAIBlocks(st, { power, arcane, goAgain, dominate, overpower, piercing: effectivePiercing, onHit: effectiveOnHit });
  const piercingBonus = blockResult.piercingBonus || 0;
  const totalAttackPower = power + piercingBonus;

  st.chain = {
    active: true,
    linkNumber: nextLink,
    attacker: 'player',
    cardName: cardLabel || (arcane ? `Arcane Spell (${power})` : `Physical Attack (${power})`),
    cardObj: null,
    attackPower: totalAttackPower,
    frailtyPenalty: 0,
    fromArsenal: false,
    arcane,
    goAgain,
    goAgainOnHit: false,
    dominate,
    overpower,
    piercing: effectivePiercing,
    piercingBonus,
    piercingTriggered: piercingBonus > 0,
    aiDefendedWithEquipment: !!blockResult.defendedWithEquipment,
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
    playerBlockedWithAttackAction: false,
    playerBlockedWithEquipment: false,
    playerDefReactInput: 0,
    targetAllyId: null,
    targetAllyName: '',
    targetReason: '',
  };

  // Reset per-attack on-hit token toggles for the next chain link
  if (!allyUid) {
    st.attackForm.onHitTokens = { bloodrot: false, frailty: false, inertia: false };
    st.attackForm.piercing = 0;
  }

  const tags = [
    arcane ? 'Arcane' : null,
    goAgain ? 'Go Again' : null,
    dominate ? 'Dominate' : null,
    overpower ? 'Overpower' : null,
    effectivePiercing > 0 ? `Piercing ${effectivePiercing}` : null,
    effectiveOnHit ? (activeTokenNames.length > 0 ? `On-Hit: ${activeTokenNames.join(' + ')}` : 'On-Hit') : null,
  ].filter(Boolean).join(', ');

  const attackerMsg = allyUid && atkPayload.allyName
    ? `Your ally ${atkPayload.allyName} attacks for ${power}`
    : `You attack for ${power}`;
  const piercingMsg = piercingBonus > 0 ? ` 🗡️ Piercing ${effectivePiercing} triggered (+${piercingBonus} Power vs Equipment → ${totalAttackPower} total)!` : '';

  addLog(
    st,
    `Chain Link ${nextLink}: ${attackerMsg}${tags ? ` [${tags}]` : ''}. AI blocks for ${blockResult.totalBlock}.${piercingMsg}`,
    'player',
    blockResult.firstRevealedCard,
  );
}

export function attackWithPlayerAlly(allyUid) {
  if (!state || state.activeTurn !== 'player' || state.gameOver || state.chain.active) return;
  const ally = (state.player.allies || []).find((a) => a.uid === allyUid);
  if (!ally) return;

  saveUndoSnapshot();

  if ((state.player.frostbites || 0) > 0) {
    const fbCount = state.player.frostbites;
    state.player.frostbites = 0;
    addLog(
      state,
      `❄️ Frostbite ×${fbCount} triggered on ${ally.name}'s attack ability (+${fbCount} extra resource cost) and destroyed.`,
      'player',
      FROSTBITE_TOKEN,
    );
  }

  const atkPayload = {
    power: Math.max(0, ally.power),
    arcane: false,
    goAgain: !!ally.goAgain,
    dominate: false,
    overpower: false,
    onHit: false,
    onHitTokens: { bloodrot: false, frailty: false, inertia: false },
    allyUid: ally.uid,
    allyName: ally.name,
    cardLabel: `${ally.icon || '🛡️'} Ally: ${ally.name} (${ally.power})`,
  };

  if ((state.ai.archetypeId === 'wizard' || state.ai.archetypeId === 'kano') && !state.ai.castInstantThisTurn) {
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
    if (canKanoActivateInstantSpin(state, 'attack')) {
      state.player.pendingAttack = atkPayload;
      if (executeKanoInstantSpin(state, 'attack')) {
        renderAll();
        return;
      }
      state.player.pendingAttack = null;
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

export function declarePlayerAttack() {
  if (state.activeTurn !== 'player' || state.gameOver) return;
  saveUndoSnapshot();
  state.player.lastRunechantFeedback = null;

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

  const { power, arcane, goAgain, dominate, overpower, piercing = 0, onHit } = state.attackForm;
  const onHitTokens = {
    bloodrot: !!state.attackForm.onHitTokens?.bloodrot,
    frailty: !!state.attackForm.onHitTokens?.frailty,
    inertia: !!state.attackForm.onHitTokens?.inertia,
  };
  const atkPayload = { power, arcane, goAgain, dominate, overpower, piercing, onHit, onHitTokens };

  // Iyslander or Kano responds on the stack with an Instant if available!
  if ((state.ai.archetypeId === 'wizard' || state.ai.archetypeId === 'kano') && !state.ai.castInstantThisTurn) {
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
    if (canKanoActivateInstantSpin(state, 'attack')) {
      state.player.pendingAttack = atkPayload;
      if (executeKanoInstantSpin(state, 'attack')) {
        renderAll();
        return;
      }
      state.player.pendingAttack = null;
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
    const activeABGear = (st.ai.equipment || []).filter((eq) => getEquipmentArcaneBarrier(eq) > 0);
    const maxAB = activeABGear.reduce((sum, eq) => sum + getEquipmentArcaneBarrier(eq), 0);
    if (maxAB <= 0) {
      breakdown.push('Takes full Arcane damage (0 Arcane Barrier equipped — use ✨ AB Sideboard above!)');
      return { totalBlock, breakdown, firstRevealedCard, defendedWithEquipment: false, piercingBonus: 0 };
    }

    const availPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);
    const hasBlueInHand = st.ai.hand.some((c) => (c.pitch || 0) >= 3);
    const shouldPreventArcane =
      isTurnZero ||
      attack.power >= st.ai.life ||
      st.ai.life <= attack.power + 6 ||
      attack.onHit ||
      (attack.power >= 2 && (st.ai.floatingPitch > 0 || hasBlueInHand || (st.ai.hand.length >= 2 && attack.power >= 3)));

    if (shouldPreventArcane && availPitch > 0) {
      const wantPrevent = Math.min(attack.power, maxAB);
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
        const usedGear = [];
        let rem = prevented;
        for (const eq of activeABGear) {
          if (rem <= 0) break;
          usedGear.push(eq.name);
          rem -= getEquipmentArcaneBarrier(eq);
        }
        breakdown.push(
          `Arcane Barrier (${usedGear.join(' + ')}): Paid ${prevented}${pitchedNames.length ? ` via ${pitchedNames.join(', ')}` : ''} → Prevented ${prevented}`,
        );
        return { totalBlock, breakdown, firstRevealedCard, defendedWithEquipment: false, piercingBonus: 0 };
      }
    }

    breakdown.push(
      availPitch <= 0
        ? 'Takes full Arcane damage (no cards/pitch left for Arcane Barrier)'
        : `Takes full Arcane damage (holds hand instead of pitching for AB ${maxAB})`,
    );
    return { totalBlock, breakdown, firstRevealedCard, defendedWithEquipment: false, piercingBonus: 0 };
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

  const piercingVal = attack.arcane ? 0 : Math.max(0, attack.piercing || 0);
  let defendedWithEquipment = false;
  const getEffectivePower = () => attack.power + (defendedWithEquipment ? piercingVal : 0);
  const isEquipmentCard = (card) => !!(card && (card.isEvoCard || (card.cardType || '').toLowerCase().includes('equipment')));

  const runEquipmentBlocks = () => {
    const totalAvailArmorBlock = st.ai.equipment
      .filter((e) => !e.broken && e.block > 0)
      .reduce((s, e) => s + e.block, 0);

    for (const eq of st.ai.equipment) {
      if (eq.broken || eq.block <= 0) continue;
      const curPower = getEffectivePower();
      if (totalBlock >= curPower) break;

      const piercingPenalty = !defendedWithEquipment ? piercingVal : 0;
      const netGain = eq.block - piercingPenalty;
      if (piercingPenalty > 0 && netGain <= 0 && !(isLethal && totalAvailArmorBlock > piercingPenalty)) {
        // Blocking with this equipment would give the attack at least as much Piercing power as it blocks
        continue;
      }

      const needed = (curPower + piercingPenalty) - totalBlock;
      const worthUsingArmor =
        isLethal ||
        isLowLife ||
        (attack.onHit && needed <= eq.block) ||
        (!isTurnZero && eq.type === 'Temper' && curPower >= 5 && defStyle === 'control' && netGain > 0);

      if (worthUsingArmor) {
        const usedBlockVal = eq.block;
        totalBlock += usedBlockVal;
        defendedWithEquipment = true;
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
          if (eq.name === 'Carrion Husk' || eq.bloodDebt) {
            if (!st.ai.banished) st.ai.banished = [];
            st.ai.banished.push({ ...eqCardSnapshot, bloodDebt: true });
            addLog(
              st,
              `🩸 ${eq.name} is banished via Blade Break (Blood Debt active in Banished Zone)!`,
              'ai',
              eqCardSnapshot,
            );
          }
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
    if (maxHandCardsToBlock <= 0 || st.ai.hand.length === 0 || totalBlock >= getEffectivePower()) return;
    const isWizard = st.ai.archetypeId === 'wizard';
    let cardsUsed = 0;

    while (cardsUsed < maxHandCardsToBlock && st.ai.hand.length > 0 && totalBlock < getEffectivePower()) {
      // On Turn 1+, Iyslander (or non-On-Hit defenders) preserves 1 card in hand unless blocking lethal.
      // On Turn 0, hand refills to full Intellect at end of turn, so never hold back cards against unblocked damage!
      if (!isTurnZero && st.ai.hand.length <= 1 && !isLethal && (isWizard || !attack.onHit)) break;

      const needed = getEffectivePower() - totalBlock;
      let bestIdx = -1;
      let bestScore = -Infinity;

      const eoeActive = st.ai.embodimentOfEarth || 0;
      const canDecomposeBlockNow = (() => {
        const gy = st.ai.graveyard || [];
        const earthCount = gy.filter((g) => isEarthCard(g)).length;
        return earthCount >= 2 && gy.length >= 3;
      })();

      st.ai.hand.forEach((card, idx) => {
        const baseBlk = card.block || 0;
        if (baseBlk <= 0) return;

        const eoeBonus = (eoeActive > 0 && (card.isNonAttackAction || card.isBlockOnly)) ? eoeActive : 0;
        const decompBonus = (card.decomposeOnBlock && canDecomposeBlockNow) ? (card.decomposeBonusBlock || 2) : 0;
        const evoBlkBonus = card.blockBonusPerEvo ? getAIEvoCount(st) * card.blockBonusPerEvo : 0;
        const blk = baseBlk + eoeBonus + decompBonus + evoBlkBonus;
        const piercingPenalty = (!defendedWithEquipment && isEquipmentCard(card)) ? piercingVal : 0;
        const netBlk = blk - piercingPenalty;
        if (piercingPenalty > 0 && netBlk <= 0) return;

        let keepPenalty = 0;
        if (isWizard && isIyslanderArsenalInstant(card)) {
          keepPenalty = isIceCard(card) ? 8 : 4;
        } else if (isTurnZero) {
          // On Turn 0, prefer keeping Mythic/Specialization/Blue cards in hand when another card blocks just as well
          keepPenalty = (card.rarity === 'M' ? 3 : 0) + (card.pitch === 3 ? 2 : 0);
        }

        // If a single card cleanly covers the remaining damage, avoid over-blocking with a larger card if a smaller one suffices
        const exactFitScore = isTurnZero && netBlk >= needed ? (100 - (netBlk - needed) * 10) : (netBlk * 10);
        const blockCardBonus = card.isBlockOnly ? 6 : 0;
        const score = exactFitScore + blockCardBonus - keepPenalty;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      });

      if (bestIdx === -1) break;

      const [usedCard] = st.ai.hand.splice(bestIdx, 1);
      if (!st.ai.graveyard) st.ai.graveyard = [];

      let effectiveBlock = usedCard.block || 0;
      const blockNotes = [];
      if (usedCard.decomposeOnBlock && tryAIDecompose(st, usedCard.name)) {
        const dBonus = usedCard.decomposeBonusBlock || 2;
        effectiveBlock += dBonus;
        blockNotes.push(`+${dBonus} Decompose`);
      }
      if (eoeActive > 0 && (usedCard.isNonAttackAction || usedCard.isBlockOnly)) {
        effectiveBlock += eoeActive;
        blockNotes.push(`+${eoeActive} Embodiment of Earth`);
      }
      if (usedCard.blockBonusPerEvo) {
        const evoBlk = getAIEvoCount(st) * usedCard.blockBonusPerEvo;
        if (evoBlk > 0) {
          effectiveBlock += evoBlk;
          blockNotes.push(`+${evoBlk} Evo Upgrade`);
        }
      }

      st.ai.graveyard.push(usedCard);

      if (isEquipmentCard(usedCard)) {
        defendedWithEquipment = true;
      }

      totalBlock += effectiveBlock;
      const noteSuffix = blockNotes.length > 0 ? ` [${blockNotes.join(', ')}]` : '';
      breakdown.push(`${usedCard.name} (${effectiveBlock} def${noteSuffix})`);
      cardsUsed++;

      st.ai.revealedCards.push({
        card: usedCard,
        role: `BLOCK (${effectiveBlock} DEF)`,
        badgeColor: blockNotes.length > 0 ? 'bg-emerald-400 text-slate-950' : 'bg-sky-400 text-slate-950',
      });
      if (!firstRevealedCard) firstRevealedCard = usedCard;
      if (usedCard.clashOnBlock) {
        performVictorClash(st, usedCard.name);
      }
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

  // Oldhim Hero Ability: Once per Turn Defense Reaction — 3: Prevent +2 physical damage (and disrupt if Ice pitched)
  if (
    st.ai.archetypeId === 'oldhim' &&
    !st.ai.heroAbilityUsedThisTurn &&
    totalBlock < getEffectivePower() &&
    (isLethal || isLowLife || attack.onHit || (getEffectivePower() - totalBlock) >= 2)
  ) {
    const availDefPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);
    if (availDefPitch >= 3 && (isLethal || isLowLife || st.ai.hand.some((c) => (c.pitch || 0) >= 3))) {
      const pitchedNames = [];
      let pitchedIce = false;
      while (st.ai.floatingPitch < 3 && st.ai.hand.length > 0) {
        st.ai.hand.sort((a, b) => (b.pitch || 0) - (a.pitch || 0));
        const toPitch = st.ai.hand.shift();
        if (toPitch.element === 'ice') pitchedIce = true;
        st.ai.floatingPitch += toPitch.pitch || 0;
        st.ai.pitchZone.push(toPitch);
        pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
        st.ai.revealedCards.push({
          card: toPitch,
          role: `OLDHIM PITCH (+${toPitch.pitch})`,
          badgeColor: 'bg-cyan-400 text-slate-950',
        });
      }
      if (st.ai.floatingPitch >= 3) {
        st.ai.floatingPitch -= 3;
        st.ai.heroAbilityUsedThisTurn = true;
        totalBlock += 2;
        const iceNote = pitchedIce ? ' + Ice pitched (put 1 card from your hand on top of your deck!)' : '';
        breakdown.push(`Oldhim Hero Ability (2 prevented via ${pitchedNames.join(', ') || 'floating pitch'}${iceNote})`);
        addLog(
          st,
          `🛡️ ${st.ai.name} Hero Ability (Defense Reaction — 3): Prevents 2 damage${iceNote}!`,
          'ai',
        );
      }
    }
  }

  if (breakdown.length === 0) {
    breakdown.push('No blocks — AI takes the hit to preserve full hand!');
  }

  const piercingBonus = defendedWithEquipment ? piercingVal : 0;
  if (piercingBonus > 0) {
    breakdown.push(`🗡️ Piercing ${piercingVal} triggered (+${piercingBonus} Power vs Equipment)`);
  }

  return { totalBlock, breakdown, firstRevealedCard, defendedWithEquipment, piercingBonus };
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
  const rawNetDamage = Math.max(0, totalAtk - state.chain.aiBlockedTotal);
  const reactNote = reactBonus > 0 ? `Attack Reaction (+${reactBonus}) → ${totalAtk} Atk vs ${state.chain.aiBlockedTotal} Block. ` : '';
  const wardResult = applyAISpectralShieldWard(state, rawNetDamage, state.chain.cardName);
  const netDamage = wardResult.remainingDamage;

  if (netDamage > 0) {
    state.ai.life = Math.max(0, state.ai.life - netDamage);
    if (state.ai.marked) {
      setHeroMarked(state, 'ai', false, `hit by ${state.chain.cardName}`);
    }
    const wardTag = wardResult.prevented > 0 ? ` (Ward prevented ${wardResult.prevented})` : '';
    addLog(
      state,
      `${reactNote}Hit! ${state.ai.name} takes ${netDamage} damage${wardTag} (${state.ai.life} HP left).${state.chain.onHit ? ' Resolve your On-Hit effect!' : ''}`,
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
  } else if (rawNetDamage > 0 && wardResult.prevented > 0) {
    addLog(
      state,
      `${reactNote}🛡️ Spectral Shield Ward prevented all ${rawNetDamage} remaining damage (0 damage — attack did not hit!).`,
      'ai',
      SPECTRAL_SHIELD_TOKEN,
    );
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
  if ((st.player.inertias || 0) > 0) {
    const inCount = st.player.inertias;
    st.player.inertias = 0;
    st.player.arsenal = false;
    const inMsg = `🌀 End Phase: ${inCount > 1 ? `${inCount}× ` : ''}Inertia destroyed — put ALL cards from your physical hand and Arsenal on the bottom of your deck before drawing!`;
    summary.push(inMsg);
    addLog(st, inMsg, 'ai', DISEASE_TOKENS.inertia);
  }
  if ((st.player.frailties || 0) > 0) {
    const fr = st.player.frailties;
    st.player.frailties = 0;
    const frMsg = `🦴 End Phase: Destroyed ${fr} Frailty token${fr > 1 ? 's' : ''} under your control.`;
    summary.push(frMsg);
    addLog(st, frMsg, 'system', DISEASE_TOKENS.frailty);
  }
  if ((st.player.frostbites || 0) > 0) {
    const fb = st.player.frostbites;
    if ((st.player.frostHexCount || 0) > 0) {
      const fx = st.player.frostHexCount;
      const hexDmg = fb * fx;
      const hexMsg = `❄️ Frost Hex (${fx}×): ${fb} Frostbite token${fb === 1 ? '' : 's'} deal${fb === 1 ? 's' : ''} ${hexDmg} arcane damage at End Phase (prevent with Arcane Barrier if able)!`;
      summary.push(hexMsg);
      addLog(st, hexMsg, 'ai');
    }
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

  const healedMsg = healPlayerAlliesEndPhase(st);
  if (healedMsg) {
    summary.push(healedMsg);
  }

  if (st.isTurnZero) {
    drawAICards(st, st.ai.intellect + (st.ai.tempIntellectBonus || 0));
  st.ai.tempIntellectBonus = 0;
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
  st.player.lastRunechantFeedback = null;
  st.ai.floatingPitch = 0;
  st.ai.weaponUsedThisTurn = false;
  st.ai.weaponSwingsThisTurn = 0;
  st.ai.hitWithDaggerThisChain = false;
  st.ai.chargedThisTurn = false;
  st.ai.pendingSolflareResource = 0;
  st.ai.playedLightningThisTurn = false;
  st.ai.boostsThisTurn = 0;
  st.ai.draconicLinksThisTurn = 0;
  st.ai.playedRedThisTurn = false;
  st.ai.lastAttackName = '';
  st.ai.extraWeaponSwingsThisTurn = 0;
  st.ai.playedFromBanishedThisTurn = false;
  st.ai.ampThisTurn = 0;
  st.ai.lightningCardsPlayedThisTurn = 0;
  st.ai.lastActionElement = '';
  st.ai.nextActionGoAgain = false;
  st.ai.playedInstantForNextAttack = false;
  if ((st.ai.embodimentOfLightning || 0) > 0) {
    st.ai.embodimentOfLightning = 0;
  }
  st.ai.playedNonAttackThisTurn = false;
  st.ai.arcaneDealtThisTurn = 0;
  st.ai.wildfireBonus = 0;
  st.ai.castInstantThisTurn = false;
  st.awaitingAITurnStart = true;
  st.playerEndSummary = summary;

  addLog(st, `You end Turn ${st.turnNumber}. Draw your cards and click Start ${st.ai.name}'s Turn when ready.`, 'player');
}

export function endPlayerTurn() {
  if (state.activeTurn !== 'player' || state.awaitingAITurnStart || state.gameOver) return;
  saveUndoSnapshot();

  // If Iyslander or Kano has an Instant response before your turn ends, fire it!
  if ((state.ai.archetypeId === 'wizard' || state.ai.archetypeId === 'kano') && !state.ai.castInstantThisTurn) {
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
    if (canKanoActivateInstantSpin(state, 'endTurn')) {
      if (executeKanoInstantSpin(state, 'endTurn')) {
        renderAll();
        return;
      }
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
  state.ai.weaponSwingsThisTurn = 0;
  state.ai.heroAbilityUsedThisTurn = false;
  state.ai.crosswrapUsedThisTurn = false;
  state.ai.arsenalLoadedFaceUpThisTurn = false;
  state.ai.createdAuraThisTurn = false;
  if ((state.ai.embodimentOfEarth || 0) > 0) {
    const expired = state.ai.embodimentOfEarth;
    state.ai.embodimentOfEarth = 0;
    addLog(
      state,
      `🌿 Start of Action Phase: ${state.ai.name}'s ${expired} Embodiment of Earth token${expired === 1 ? '' : 's'} expire${expired === 1 ? 's' : ''}.`,
      'ai',
    );
  }
  if (Array.isArray(state.ai.spectralShieldList)) {
    state.ai.spectralShieldList.forEach((s) => { s.attackedThisTurn = false; });
  }
  state.ai.playedNonAttackThisTurn = false;
  state.ai.arcaneDealtThisTurn = 0;
  state.ai.wildfireBonus = 0;
  state.ai.goldCreatedThisTurn = false;
  state.ai.khakkaraTigerBuff = 0;
  state.ai.shukoCountThisTurn = 0;
  state.ai.castInstantThisTurn = false;
  state.ai.revealedCards = [];
  state.ai.turnHitTriggers = [];
  state.ai.playedFromBanishedThisTurn = false;
  state.ai.ampThisTurn = 0;
  state.ai.lightningCardsPlayedThisTurn = 0;
  state.ai.lastActionElement = '';
  state.ai.nextActionGoAgain = false;
  state.ai.playedInstantForNextAttack = false;
  if (Array.isArray(state.ai.activeSigils) && state.ai.activeSigils.length > 0) {
    const popped = state.ai.activeSigils.splice(0);
    if (!state.ai.graveyard) state.ai.graveyard = [];
    for (const sigilCard of popped) {
      state.ai.graveyard.push(sigilCard);
      const sigilType = sigilCard?.nonAttackEffect?.sigil;
      if (sigilType === 'lightning') {
        state.ai.embodimentOfLightning = (state.ai.embodimentOfLightning || 0) + 1;
        state.ai.revealedCards.push({
          card: EMBODIMENT_OF_LIGHTNING_TOKEN,
          role: 'TOKEN CREATED',
          badgeColor: 'bg-sky-400 text-slate-950',
        });
        addLog(
          state,
          `⚡ Start of Action Phase: ${sigilCard.name} destroyed → creates an Embodiment of Lightning token (${state.ai.embodimentOfLightning} active)!`,
          'ai',
          EMBODIMENT_OF_LIGHTNING_TOKEN,
        );
      } else if (sigilType === 'brilliance') {
        drawAICards(state, state.ai.hand.length + 1);
        addLog(
          state,
          `⚡ Start of Action Phase: ${sigilCard.name} destroyed → ${state.ai.name} draws 1 card!`,
          'ai',
          sigilCard,
        );
      }
    }
  }
  state.ai.dawnbladeHitsThisTurn = 0;
  state.ai.hundredWindsThisChain = 0;
  state.ai.banishedSixThisTurn = false;
  state.ai.drewCardThisTurn = false;

  if (state.ai.archetypeId === 'mechanologist' && (state.ai.tekloCoreCounters || 0) > 0) {
    state.ai.tekloCoreCounters -= 1;
    state.ai.floatingPitch += 2;
    addLog(
      state,
      `⚙️ Teklo Core: Removes 1 steam counter → ${state.ai.name} gains +2 resources (${state.ai.tekloCoreCounters} counter${state.ai.tekloCoreCounters === 1 ? '' : 's'} left${state.ai.tekloCoreCounters === 0 ? ' — Teklo Core destroyed' : ''})!`,
      'ai',
    );
  }

  if (state.ai.archetypeId === 'chane' && (state.ai.soulShackles || 0) > 0 && state.ai.deck.length > 0) {
    const banishCount = Math.min(state.ai.soulShackles, state.ai.deck.length);
    const banishedCards = [];
    if (!state.ai.banished) state.ai.banished = [];
    for (let i = 0; i < banishCount; i++) {
      const topCard = state.ai.deck.pop();
      if (topCard) {
        state.ai.banished.push(topCard);
        banishedCards.push(topCard);
      }
    }
    state.ai.topDeckKnown = null;
    const playableCount = banishedCards.filter((c) => c.playFromBanished).length;
    addLog(
      state,
      `⛓️ Start of Turn (${state.ai.soulShackles} Soul Shackle${state.ai.soulShackles === 1 ? '' : 's'}): ${state.ai.name} banishes ${banishedCards.map((c) => c.name).join(', ')}${playableCount > 0 ? ` (${playableCount} playable from Banished Zone!)` : ''}.`,
      'ai',
      SOUL_SHACKLE_TOKEN,
    );
  }

  if ((state.ai.silver || 0) >= 2 && Array.isArray(state.ai.equipment)) {
    for (const eq of state.ai.equipment) {
      if (eq.broken && eq.reequipSilverCost && (state.ai.silver || 0) >= eq.reequipSilverCost) {
        state.ai.silver -= eq.reequipSilverCost;
        eq.broken = false;
        eq.block = eq.maxBlock ?? 2;
        addLog(
          state,
          `🪙 Start of Turn: ${state.ai.name} destroys ${eq.reequipSilverCost} Silver to re-equip ${eq.name} from graveyard (${eq.block}🛡️, ${state.ai.silver} Silver left)!`,
          'ai',
          eq,
        );
      }
    }
  }

  addLog(state, `--- Turn ${state.turnNumber}: ${state.ai.name}'s Turn ---`, 'ai');
  initiateAITurnLogic(state);
  renderAll();
}

export function initiateAITurnLogic(st) {
  if (st.turnNumber === 1 && st.isTurnZero && st.ai.hand.length === 0 && !st.ai.arsenal) {
    drawAICards(st, st.ai.intellect + (st.ai.tempIntellectBonus || 0));
  st.ai.tempIntellectBonus = 0;
  }
  executeNextAIStep(st);
}

function getEffectiveCardCost(st, card) {
  const baseCost = card.cost || 0;
  if (card.comboFreeCost && card.comboFrom && (st.ai.lastAttackName || '').toLowerCase().includes(card.comboFrom.toLowerCase())) {
    return 0;
  }
  if (card.costReductionPerRunechant) {
    return Math.max(0, baseCost - (st.ai.runechants || 0));
  }
  if (card.terminatorTank && getAIEvoCount(st) >= 2) {
    return Math.max(0, baseCost - 3);
  }
  return baseCost;
}

function syncAISpectralShieldStats(st) {
  if (!Array.isArray(st.ai.spectralShieldList)) {
    const legacyCount = st.ai.spectralShields || 0;
    const legacyCounters = st.ai.spectralShieldCounters || 0;
    st.ai.spectralShieldList = Array.from({ length: legacyCount }, (_, i) => ({
      counters: i === 0 ? legacyCounters : 0,
    }));
  }
  st.ai.spectralShields = st.ai.spectralShieldList.length;
  st.ai.spectralShieldCounters = st.ai.spectralShieldList.reduce((sum, s) => sum + (s.counters || 0), 0);
}

function addCounterToAISpectralShield(st, count, reasonLabel) {
  syncAISpectralShieldStats(st);
  if (count <= 0 || st.ai.spectralShieldList.length === 0) return false;
  // Prefer adding +1 counter to an unbuffed shield first, or the strongest shield
  const target = st.ai.spectralShieldList.find((s) => (s.counters || 0) === 0) || st.ai.spectralShieldList[0];
  target.counters = (target.counters || 0) + count;
  syncAISpectralShieldStats(st);
  addLog(
    st,
    `✨ ${reasonLabel}: Puts +${count} Power counter on ${st.ai.name}'s Spectral Shield (${st.ai.spectralShieldCounters} total +1 counter${st.ai.spectralShieldCounters === 1 ? '' : 's'} across ${st.ai.spectralShields} shield${st.ai.spectralShields === 1 ? '' : 's'}).`,
    'ai',
    SPECTRAL_SHIELD_TOKEN,
  );
  return true;
}

function createAISpectralShields(st, baseCount, reasonLabel, counters = 0) {
  if (baseCount <= 0) return 0;
  syncAISpectralShieldStats(st);
  for (let i = 0; i < baseCount; i++) {
    st.ai.spectralShieldList.push({ counters: i === 0 ? counters : 0, attackedThisTurn: false });
  }
  syncAISpectralShieldStats(st);
  st.ai.createdAuraThisTurn = true;
  const counterNote = counters > 0 ? ` with +${counters} Power counter${counters === 1 ? '' : 's'}` : '';
  const totalCounterNote = st.ai.spectralShieldCounters > 0
    ? `, +${st.ai.spectralShieldCounters} total counter${st.ai.spectralShieldCounters === 1 ? '' : 's'}`
    : '';
  addLog(
    st,
    `🛡️ ${reasonLabel}: ${st.ai.name} creates ${baseCount} Spectral Shield token${baseCount === 1 ? '' : 's'}${counterNote} (${st.ai.spectralShields} active — Ward ${st.ai.spectralShields}${totalCounterNote}).`,
    'ai',
    SPECTRAL_SHIELD_TOKEN,
  );
  return baseCount;
}

function applyAISpectralShieldWard(st, incomingDamage, sourceLabel) {
  syncAISpectralShieldStats(st);
  const shields = st.ai.spectralShields || 0;
  if (incomingDamage <= 0 || shields <= 0) {
    return { prevented: 0, remainingDamage: incomingDamage, destroyed: 0 };
  }
  const destroyed = Math.min(incomingDamage, shields);
  // Enigma smartly destroys Spectral Shields with the fewest +1 counters first!
  st.ai.spectralShieldList.sort((a, b) => (a.counters || 0) - (b.counters || 0));
  st.ai.spectralShieldList.splice(0, destroyed);
  syncAISpectralShieldStats(st);
  addLog(
    st,
    `🛡️ Ward (${sourceLabel}): ${destroyed} Spectral Shield${destroyed === 1 ? '' : 's'} destroyed to prevent ${destroyed} damage (${st.ai.spectralShields} remaining).`,
    'ai',
    SPECTRAL_SHIELD_TOKEN,
  );
  return {
    prevented: destroyed,
    remainingDamage: incomingDamage - destroyed,
    destroyed,
  };
}

function tryActivateEnigmaHeroAbility(st, summary = null) {
  if (st.ai.archetypeId !== 'enigma' || st.ai.heroAbilityUsedThisTurn) return false;
  const reserveCount = st.ai.arsenal ? 0 : 1;
  const expendableCount = Math.max(0, st.ai.hand.length - reserveCount);
  if (st.ai.floatingPitch < 3 && expendableCount <= 0) return false;

  const sortedIndices = st.ai.hand
    .map((c, idx) => ({ c, idx }))
    .sort((a, b) => (b.c.pitch || 0) - (a.c.pitch || 0));
  const pitchableCards = sortedIndices.slice(0, expendableCount);
  const maxPitchAvail = st.ai.floatingPitch + pitchableCards.reduce((sum, item) => sum + (item.c.pitch || 0), 0);
  if (maxPitchAvail < 3) return false;

  const pitchedNames = [];
  let pitchedBlueOrChi = (st.ai.pitchedThisTurn || []).some((c) => (c.pitch || 0) >= 3);
  while (st.ai.floatingPitch < 3 && st.ai.hand.length > reserveCount) {
    let bestIdx = 0;
    let bestPitch = -Infinity;
    st.ai.hand.forEach((c, idx) => {
      if ((c.pitch || 0) > bestPitch) {
        bestPitch = c.pitch || 0;
        bestIdx = idx;
      }
    });
    const [toPitch] = st.ai.hand.splice(bestIdx, 1);
    if ((toPitch.pitch || 0) >= 3) pitchedBlueOrChi = true;
    st.ai.floatingPitch += toPitch.pitch || 0;
    st.ai.pitchZone.push(toPitch);
    if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
    st.ai.pitchedThisTurn.push(toPitch);
    pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
    st.ai.revealedCards.push({
      card: toPitch,
      role: `ENIGMA (+${toPitch.pitch})`,
      badgeColor: 'bg-cyan-500 text-slate-950',
    });
  }

  if (st.ai.floatingPitch < 3) return false;
  st.ai.floatingPitch -= 3;
  st.ai.heroAbilityUsedThisTurn = true;
  if (pitchedNames.length > 0) {
    addLog(st, `${st.ai.name} pitches ${pitchedNames.join(', ')} for Hero Ability (Instant — Pay 3).`, 'ai');
  }
  const grantCounter = pitchedBlueOrChi ? 1 : 0;
  const abilityLabel = grantCounter > 0
    ? `${st.ai.name} Hero Ability (Pay 3 — Mystic Chi)`
    : `${st.ai.name} Hero Ability (Pay 3)`;
  createAISpectralShields(st, 1, abilityLabel, grantCounter);
  if (summary) {
    summary.push(
      `🛡️ ${st.ai.name} activated Hero Ability (Pay 3) → Created 1 Spectral Shield${grantCounter > 0 ? ' with a +1 Power counter' : ''} (${st.ai.spectralShields} active — Ward ${st.ai.spectralShields}).`,
    );
  }
  // Uphold Tradition: Instant — 1, turn this face-up: Put a +1 Power counter on an aura you control with ward.
  const uphold = (st.ai.equipment || []).find((eq) => eq.name === 'Uphold Tradition' && !eq.broken && !eq.usedAbility);
  if (uphold && (st.ai.spectralShields || 0) > 0 && st.ai.floatingPitch >= 1) {
    st.ai.floatingPitch -= 1;
    uphold.usedAbility = true;
    addCounterToAISpectralShield(st, 1, 'Uphold Tradition');
    if (summary) {
      summary.push(`✨ Uphold Tradition turned face-up (1●) → Put a +1 Power counter on Spectral Shield!`);
    }
  }
  return true;
}

function isEarthCard(card) {
  return !!(card && (card.isEarth || (card.cardType || '').toLowerCase().includes('earth')));
}

function getAIEarthBanishedCount(st) {
  return (st.ai.banished || []).filter((c) => isEarthCard(c)).length;
}

function tryAIDecompose(st, reasonLabel) {
  const gy = st.ai.graveyard || [];
  const earthIndices = [];
  for (let i = 0; i < gy.length; i++) {
    if (isEarthCard(gy[i])) earthIndices.push(i);
  }
  if (earthIndices.length < 2 || gy.length < 3) return false;

  // Banish 2 Earth cards and 1 other action card from graveyard
  const toRemove = new Set([earthIndices[0], earthIndices[1]]);
  let thirdIdx = -1;
  for (let i = 0; i < gy.length; i++) {
    if (!toRemove.has(i) && !isEarthCard(gy[i])) {
      thirdIdx = i;
      break;
    }
  }
  if (thirdIdx === -1) {
    for (let i = 0; i < gy.length; i++) {
      if (!toRemove.has(i)) {
        thirdIdx = i;
        break;
      }
    }
  }
  if (thirdIdx === -1) return false;
  toRemove.add(thirdIdx);

  if (!st.ai.banished) st.ai.banished = [];
  const removedSorted = Array.from(toRemove).sort((a, b) => b - a);
  for (const idx of removedSorted) {
    const [banishedCard] = gy.splice(idx, 1);
    st.ai.banished.push(banishedCard);
  }

  const earthBanished = getAIEarthBanishedCount(st);
  const onlineNote = (st.ai.archetypeId === 'florian' && earthBanished >= 4)
    ? ' — Rotwood Harbinger ONLINE (+1 token/trigger)!'
    : '';
  addLog(
    st,
    `🌿 Decompose (${reasonLabel}): ${st.ai.name} banishes 2 Earth + 1 action card from graveyard (${earthBanished} Earth banished${onlineNote}).`,
    'ai',
  );
  return true;
}

function createAIEmbodimentOfEarth(st, baseCount, reasonLabel) {
  if (baseCount <= 0) return 0;
  const florianBonus = (st.ai.archetypeId === 'florian' && getAIEarthBanishedCount(st) >= 4) ? 1 : 0;
  const total = baseCount + florianBonus;
  st.ai.embodimentOfEarth = (st.ai.embodimentOfEarth || 0) + total;
  st.ai.createdAuraThisTurn = true;
  const bonusNote = florianBonus > 0 ? ' (+1 Rotwood Harbinger — 4+ Earth banished)' : '';
  addLog(
    st,
    `🌿 ${reasonLabel}: ${st.ai.name} creates ${total} Embodiment of Earth token${total === 1 ? '' : 's'}${bonusNote} (${st.ai.embodimentOfEarth} active).`,
    'ai',
    EMBODIMENT_OF_EARTH_TOKEN,
  );
  return total;
}

function createAIRunechants(st, baseCount, reasonLabel) {
  if (baseCount <= 0) return 0;
  const mordredBonus = st.ai.mordredTideBonus || 0;
  const florianBonus = (st.ai.archetypeId === 'florian' && getAIEarthBanishedCount(st) >= 4) ? 1 : 0;
  const total = baseCount + mordredBonus + florianBonus;
  st.ai.runechants = (st.ai.runechants || 0) + total;
  st.ai.createdAuraThisTurn = true;
  const bonusParts = [];
  if (mordredBonus > 0) bonusParts.push(`+${mordredBonus} Mordred Tide`);
  if (florianBonus > 0) bonusParts.push('+1 Rotwood Harbinger (4+ Earth banished)');
  const bonusNote = bonusParts.length > 0 ? ` (${bonusParts.join(', ')})` : '';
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
  if (card.nonAttackEffect?.type !== 'sigilAura') {
    st.ai.graveyard.push(card);
  }
  if (!card.isInstantCard) {
    st.ai.playedNonAttackThisTurn = true;
    st.ai.lastActionElement = card.element || '';
  } else {
    st.ai.playedInstantForNextAttack = true;
  }
  if (card.pitch === 1) {
    st.ai.playedRedThisTurn = true;
  }
  if (card.element === 'lightning') {
    st.ai.playedLightningThisTurn = true;
    st.ai.lightningCardsPlayedThisTurn = (st.ai.lightningCardsPlayedThisTurn || 0) + 1;
  }

  const eff = card.nonAttackEffect || {};
  const fromTag = fromArsenal ? ' from Arsenal' : '';

  if (eff.type === 'equipEvo') {
    const selfIdx = st.ai.graveyard.lastIndexOf(card);
    if (selfIdx !== -1) st.ai.graveyard.splice(selfIdx, 1);
    const slotIdx = (st.ai.equipment || []).findIndex((eq) => eq.slot === eff.slot);
    const prevEq = slotIdx !== -1 ? st.ai.equipment[slotIdx] : null;
    const upgradedEq = {
      slot: eff.slot,
      name: eff.name || card.name,
      block: eff.block ?? 2,
      maxBlock: eff.block ?? 2,
      type: eff.equipType || 'Temper',
      arcaneBarrier: eff.arcaneBarrier || 0,
      isEvo: true,
      isBase: false,
      broken: false,
      art: 'armor_gear',
      rarity: card.rarity || 'M',
      img: eff.img || card.img,
      text: eff.text || card.text,
    };
    if (slotIdx !== -1) {
      st.ai.equipment[slotIdx] = upgradedEq;
    } else {
      st.ai.equipment.push(upgradedEq);
    }
    const transformedFromDifferentEvo = !!(prevEq && prevEq.isEvo && prevEq.name !== upgradedEq.name);
    let bonusNote = '';
    if (transformedFromDifferentEvo && eff.evoTransformBonus === 'resources3') {
      st.ai.floatingPitch = (st.ai.floatingPitch || 0) + 3;
      bonusNote = ' → Transformed from Evo: +3 resources!';
    } else if (transformedFromDifferentEvo && eff.evoTransformBonus === 'ap1') {
      st.ai.ap += 1;
      bonusNote = ' → Transformed from Evo: +1 Action Point!';
    } else if (transformedFromDifferentEvo && eff.evoTransformBonus === 'intellect') {
      st.ai.tempIntellectBonus = (st.ai.tempIntellectBonus || 0) + 1;
      bonusNote = ' → Transformed from Evo: +1 Intellect until end of turn!';
    }
    const evoCount = getAIEvoCount(st);
    addLog(
      st,
      `🤖 ${st.ai.name} transforms ${prevEq ? prevEq.name : eff.slot} into ${upgradedEq.name} (${upgradedEq.block}🛡️, ${upgradedEq.type}) — ${evoCount}/4 Evos equipped!${bonusNote}`,
      'ai',
      card,
    );
  } else if (eff.type === 'fabricate') {
    const brokenSlot = (st.ai.equipment || []).find((eq) => eq.broken);
    const notes = [];
    if (brokenSlot) {
      brokenSlot.name = `Proto Base ${brokenSlot.slot}`;
      brokenSlot.block = 0;
      brokenSlot.maxBlock = 0;
      brokenSlot.type = 'Base';
      brokenSlot.isBase = true;
      brokenSlot.isEvo = false;
      brokenSlot.broken = false;
      notes.push(`equipped ${brokenSlot.name} from inventory`);
    }
    const evoInHandIdx = st.ai.hand.findIndex((c) => c.isEvoCard);
    if (evoInHandIdx !== -1 && (st.ai.deck?.length || 0) > 0) {
      const [banEvo] = st.ai.hand.splice(evoInHandIdx, 1);
      if (!st.ai.banished) st.ai.banished = [];
      st.ai.banished.push(banEvo);
      const drawn = st.ai.deck.pop();
      if (drawn) st.ai.hand.push(drawn);
      notes.push(`banished ${banEvo.name} to draw a card`);
    }
    addLog(
      st,
      `⚙️ ${st.ai.name} plays ${card.name} (Instant)${notes.length ? ` — ${notes.join(' & ')}` : ''}!`,
      'ai',
      card,
    );
  } else if (eff.type === 'singularity') {
    st.ai.singularityAscended = true;
    addLog(
      st,
      `⚡ SINGULARITY! ${st.ai.name} transforms Hero, Weapon & 4 Evos into Teklovossen, the Mechropotent (counts as 4 Evos equipped; Mechanologist attack actions gain Go again)!`,
      'ai',
      card,
    );
  } else if (eff.type === 'sigilAura') {
    if (!Array.isArray(st.ai.activeSigils)) st.ai.activeSigils = [];
    st.ai.activeSigils.push(card);
    st.ai.createdAuraThisTurn = true;
    const payoff = eff.sigil === 'lightning'
      ? 'creates an Embodiment of Lightning'
      : eff.sigil === 'brilliance'
        ? 'draws 1 card'
        : 'triggers its leave-arena effect';
    addLog(
      st,
      `⚡ ${st.ai.name} plays ${card.name}${fromTag} (Instant • Aura) — Enters arena (Volzar costs 0 while active! Destroys itself at start of next action phase and ${payoff}).`,
      'ai',
      card,
    );
  } else if (eff.type === 'instantUtility') {
    addLog(
      st,
      `⚡ ${st.ai.name} plays ${card.name}${fromTag} (Instant) — ${eff.note || card.text}`,
      'ai',
      card,
    );
  } else if (eff.type === 'amp') {
    const amount = eff.amount || 1;
    st.ai.ampThisTurn = (st.ai.ampThisTurn || 0) + amount;
    addLog(
      st,
      `⚡ ${st.ai.name} plays ${card.name}${fromTag} — Amp ${amount} (Next Arcane damage deals +${st.ai.ampThisTurn})!`,
      'ai',
      card,
    );
  } else if (eff.type === 'mordredTide') {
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
  } else if (eff.type === 'germinate') {
    const lifeGain = eff.lifeGain || 2;
    st.ai.life += lifeGain;
    addLog(
      st,
      `🌱 ${st.ai.name} plays ${card.name}${fromTag} (Florian Specialization) — Gains +${lifeGain} Life (now ${st.ai.life}❤️)!`,
      'ai',
      card,
    );
    createAIEmbodimentOfEarth(st, eff.embodiment || 1, card.name);
    if ((eff.runechants || 0) > 0) {
      createAIRunechants(st, eff.runechants, card.name);
    }
  } else if (eff.type === 'sowTomorrow') {
    // Remove Sow Tomorrow from graveyard (where resolveNonAttackAction just pushed it) and banish it!
    const selfIdx = st.ai.graveyard.lastIndexOf(card);
    if (selfIdx !== -1) st.ai.graveyard.splice(selfIdx, 1);
    if (!st.ai.banished) st.ai.banished = [];
    st.ai.banished.push(card);

    let recycledName = null;
    const gyEarthIdx = st.ai.graveyard.findIndex((c) => isEarthCard(c));
    if (gyEarthIdx !== -1) {
      const [recycled] = st.ai.graveyard.splice(gyEarthIdx, 1);
      st.ai.deck.unshift(recycled);
      recycledName = recycled.name;
    }
    if (fromArsenal) {
      drawAICards(st, st.ai.hand.length + 1);
    }
    const earthBanished = getAIEarthBanishedCount(st);
    addLog(
      st,
      `🌱 ${st.ai.name} plays ${card.name}${fromTag} — ${recycledName ? `Recycles ${recycledName} to bottom of deck & ` : ''}banishes itself (${earthBanished} Earth banished)${fromArsenal ? ' and draws 1 card from Arsenal!' : '.'}`,
      'ai',
      card,
    );
  } else if (eff.type === 'createSpectralShields') {
    addLog(
      st,
      `🛡️ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action).`,
      'ai',
      card,
    );
    createAISpectralShields(st, eff.count || 1, card.name, eff.counters || 0);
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
    if ((eff.runechants || 0) > 0) {
      createAIRunechants(st, eff.runechants, card.name);
    }
  } else if (eff.type === 'luminaAscension') {
    const prev = st.ai.nextWeaponBuff || {
      power: 0,
      goAgain: false,
      allWeaponsThisTurn: true,
      onHitGoAgain: false,
      onHitDraw: false,
      onHitDesc: '',
      sources: [],
    };
    prev.power += 1;
    prev.allWeaponsThisTurn = true;
    prev.sources.push(card.name);
    st.ai.nextWeaponBuff = prev;
    if (st.ai.chargedThisTurn) {
      st.ai.extraWeaponSwingsThisTurn = (st.ai.extraWeaponSwingsThisTurn || 0) + 1;
      st.ai.weaponUsedThisTurn = false;
    }
    addLog(
      st,
      `☀️ ${card.name}: Weapons gain +1 Power this turn${st.ai.chargedThisTurn ? ' & +1 extra weapon swing (Charged)!' : '.'} Go again.`,
      'ai',
      card,
    );
  } else if (eff.type === 'nextWeaponBuff') {
    const prev = st.ai.nextWeaponBuff || {
      power: 0,
      goAgain: false,
      allWeaponsThisTurn: false,
      onHitGoAgain: false,
      onHitDraw: false,
      onHitDesc: '',
      sources: [],
    };
    prev.power += eff.power || 0;
    if (eff.goAgain) prev.goAgain = true;
    if (eff.piercing) prev.piercing = (prev.piercing || 0) + eff.piercing;
    if (eff.allWeaponsThisTurn) prev.allWeaponsThisTurn = true;
    if (eff.onHitGoAgain) prev.onHitGoAgain = true;
    if (eff.onHitDraw) prev.onHitDraw = true;
    if (eff.onHitDesc) prev.onHitDesc = prev.onHitDesc ? `${prev.onHitDesc} | ${eff.onHitDesc}` : eff.onHitDesc;
    prev.sources.push(card.name);
    st.ai.nextWeaponBuff = prev;

    const parts = [];
    if (eff.power) parts.push(`+${eff.power} Power`);
    if (eff.goAgain) parts.push('Go Again');
    if (eff.piercing) parts.push(`Piercing ${eff.piercing}`);
    if (eff.allWeaponsThisTurn) parts.push('Both Sabers');
    if (eff.onHitDraw) parts.push('On-Hit: Draw 1');
    addLog(
      st,
      `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — ${eff.allWeaponsThisTurn ? 'Weapon attacks this turn gain' : 'Next weapon attack gains'} ${parts.join(', ') || 'a buff'}!`,
      'ai',
      card,
    );
  } else if (eff.type === 'nextAttackBuff') {
    const prev = st.ai.nextAttackBuff || {
      power: 0,
      goAgain: false,
      dominate: false,
      arrowOnly: false,
      onHit: false,
      bonusDamageOnHit: 0,
      createsBloodrotOnHit: false,
      createsFrailtyOnHit: false,
      createsInertiaOnHit: false,
      onHitDesc: '',
      sources: [],
    };
    prev.power += eff.power || 0;
    prev.bonusDamageOnHit = (prev.bonusDamageOnHit || 0) + (eff.bonusDamageOnHit || 0);
    if (eff.bonusDamageOnHit) {
      prev.bonusDamageSource = prev.bonusDamageSource ? `${prev.bonusDamageSource} + ${card.name}` : card.name;
    }
    if (eff.goAgain) prev.goAgain = true;
    if (eff.dominate) prev.dominate = true;
    if (eff.arrowOnly) prev.arrowOnly = true;
    if (typeof eff.maxCost === 'number') {
      prev.maxCost = typeof prev.maxCost === 'number' ? Math.min(prev.maxCost, eff.maxCost) : eff.maxCost;
    }
    if (eff.onHit) prev.onHit = true;
    if (eff.createsBloodrotOnHit) prev.createsBloodrotOnHit = true;
    if (eff.createsFrailtyOnHit) prev.createsFrailtyOnHit = true;
    if (eff.overpower) prev.overpower = true;
    if (eff.piercing) prev.piercing = (prev.piercing || 0) + eff.piercing;
    if ((eff.createsRunechants || 0) > 0) {
      createAIRunechants(st, eff.createsRunechants, card.name);
    }
    if ((eff.createsRunechantsOnHit || 0) > 0) {
      prev.createsRunechantsOnHit = (prev.createsRunechantsOnHit || 0) + eff.createsRunechantsOnHit;
    }
    if (eff.createsInertiaOnHit) prev.createsInertiaOnHit = true;
    if (eff.onHitDesc) prev.onHitDesc = prev.onHitDesc ? `${prev.onHitDesc} | ${eff.onHitDesc}` : eff.onHitDesc;
    prev.sources.push(card.name);
    st.ai.nextAttackBuff = prev;

    let optNote = '';
    if (eff.opt) {
      optNote = performAIOpt1(st, card.name);
    }

    const parts = [];
    if (eff.power) parts.push(`+${eff.power} Power`);
    if (eff.goAgain) parts.push('Go Again');
    if (eff.dominate) parts.push('Dominate');
    if (eff.onHitDesc) parts.push(eff.onHitDesc);
    const targetWord = eff.arrowOnly
      ? 'Next arrow attack'
      : typeof eff.maxCost === 'number'
        ? `Next attack (cost ≤ ${eff.maxCost})`
        : 'Next attack';
    addLog(
      st,
      `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — ${targetWord} gains ${parts.join(', ') || 'a buff'}${optNote}!`,
      'ai',
      card,
    );
  } else if (eff.type === 'castBones') {
    const sample = [...st.ai.deck].slice(-6);
    let sixHits = 0;
    sample.forEach((c) => {
      const kBonus = (!c.isNonAttackAction && !c.isAttackReaction) ? 1 : 0;
      if (((c.attack || 0) + kBonus) >= 6) sixHits += 1;
    });
    const mightBonus = sixHits;
    const grantsAgility = sixHits >= 6;
    if (mightBonus > 0) {
      const prev = st.ai.nextAttackBuff || {
        power: 0,
        goAgain: false,
        dominate: false,
        arrowOnly: false,
        onHit: false,
        bonusDamageOnHit: 0,
        createsBloodrotOnHit: false,
        createsFrailtyOnHit: false,
        createsInertiaOnHit: false,
        onHitDesc: '',
        sources: [],
      };
      prev.power += mightBonus;
      if (grantsAgility) prev.goAgain = true;
      prev.sources.push(card.name);
      st.ai.nextAttackBuff = prev;
    }
    addLog(
      st,
      `🦴 ${st.ai.name} plays ${card.name}${fromTag} — Reveals top ${sample.length} cards: ${sixHits} with 6+ Power${mightBonus > 0 ? ` → Creates ${mightBonus} Might (+${mightBonus} Power)` : ' → 0 Might'}${grantsAgility ? ' & Agility (Go Again)' : ''}!`,
      'ai',
      card,
    );
  } else if (eff.type === 'goldmaneEstate') {
    let drawNote = '';
    if (!st.ai.goldCreatedThisTurn) {
      st.ai.goldCreatedThisTurn = true;
      drawAICards(st, st.ai.hand.length + 1);
      drawNote = ` & Victor draws 1 card (${st.ai.hand.length} in hand)`;
    }
    const prev = st.ai.nextAttackBuff || {
      power: 0,
      goAgain: false,
      dominate: false,
      arrowOnly: false,
      onHit: false,
      bonusDamageOnHit: 0,
      createsBloodrotOnHit: false,
      createsFrailtyOnHit: false,
      createsInertiaOnHit: false,
      onHitDesc: '',
      sources: [],
    };
    prev.power += 1;
    prev.sources.push(card.name);
    st.ai.nextAttackBuff = prev;
    addLog(
      st,
      `👑 ${st.ai.name} plays ${card.name}${fromTag} — Creates Gold${drawNote} & Might (+1 Power to next attack)!`,
      'ai',
      card,
    );
  } else if (eff.type === 'highOctane') {
    st.ai.highOctaneActive = true;
    if ((st.ai.deck?.length || 0) > 0) {
      drawAICards(st, st.ai.hand.length + 1);
      st.ai.drewCardThisTurn = true;
    }
    addLog(
      st,
      `⚡ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — Draws 1 card & gains +1 AP whenever Boosting this turn!`,
      'ai',
      card,
    );
  } else if (eff.type === 'buffSpectralShield') {
    const added = addCounterToAISpectralShield(st, eff.counters || 1, card.name);
    if (!added) {
      addLog(
        st,
        `✨ ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — No Spectral Shield in play to receive a +${eff.counters || 1} counter.`,
        'ai',
        card,
      );
    }
  } else if (eff.type === 'frostHexAura') {
    const selfIdx = st.ai.graveyard.lastIndexOf(card);
    if (selfIdx !== -1) st.ai.graveyard.splice(selfIdx, 1);
    st.player.frostHexCount = (st.player.frostHexCount || 0) + 1;
    if (!st.ai.turnHitTriggers) st.ai.turnHitTriggers = [];
    st.ai.turnHitTriggers.push(`❄️ Affliction (${card.name}): At your end phase, each Frostbite you control deals 1 arcane damage to you.`);
    addLog(
      st,
      `❄️ ${st.ai.name} plays ${card.name}${fromTag} (Affliction Aura) into your arena (${st.player.frostHexCount} active) — At the beginning of your end phase, each Frostbite you control deals 1 arcane damage to you!`,
      'ai',
      card,
    );
  } else if (eff.type === 'nextArcaneAmp') {
    const amp = eff.amp || 1;
    st.ai.wildfireBonus = (st.ai.wildfireBonus || 0) + amp;
    const optNote = eff.opt ? performAIOpt(st, eff.opt, card.name) : '';
    addLog(
      st,
      `🔥 ${st.ai.name} plays ${card.name}${fromTag} (Non-Attack Action) — Next arcane spell deals +${amp} bonus arcane damage (+${st.ai.wildfireBonus} total this turn)${optNote}!`,
      'ai',
      card,
    );
  } else if (eff.type === 'rakeTheEmbers') {
    const usedAsh = Math.max(1, Math.min(3, st.ai.ashCount || 1));
    st.ai.ashCount = Math.max(0, (st.ai.ashCount || 0) - usedAsh);
    const prev = st.ai.nextAttackBuff || {
      power: 0,
      goAgain: false,
      dominate: false,
      arrowOnly: false,
      onHit: false,
      bonusDamageOnHit: 0,
      createsBloodrotOnHit: false,
      createsFrailtyOnHit: false,
      createsInertiaOnHit: false,
      onHitDesc: '',
      sources: [],
    };
    prev.power += usedAsh;
    prev.goAgain = true;
    prev.sources.push(`Aetherwings (×${usedAsh})`);
    st.ai.nextAttackBuff = prev;
    addLog(
      st,
      `🐉 ${st.ai.name} plays ${card.name}${fromTag} — Transforms ${usedAsh} Ash into ${usedAsh} Aetherwing Dragon${usedAsh === 1 ? '' : 's'} (+${usedAsh} Power & Go Again on next Dragon strike)!`,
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

  if (!fromArsenal && st.ai.archetypeId === 'riptide' && !st.ai.arsenal && st.ai.hand.length > 0) {
    performAIReload(st, `${st.ai.name} Hero Ability`);
  }

  if (card.goAgain && !card.isInstantCard) {
    st.ai.ap += 1;
    addLog(st, `${card.name} has Go Again → AI gains +1 AP.`, 'ai');
  }
}

function activateChainWithAllyCheck(st, attackChain) {
  st.chain = attackChain;
  if (st.chain.targetAllyId && !st.chain.arcane && !st.chain.isRunechantTrigger) {
    // Per FaB CR 8.2.8d, defending cards cannot be declared in the Defend Step when an ally is the attack target.
    st.chain.aiAttackPhase = 'reaction';
    evaluateAIAttackReactions(st);
  }
}

function getBestAffordableAllyReactBonus(st, baseAttackPower, isWeaponChain) {
  const cands = [];
  st.ai.hand.forEach((card, index) => {
    if (card.isAttackReaction) cands.push({ source: 'hand', index, card });
  });
  if (st.ai.arsenal && st.ai.arsenal.isAttackReaction) {
    cands.push({ source: 'arsenal', index: -1, card: st.ai.arsenal });
  }
  let bestBonus = 0;
  for (const cand of cands) {
    if (cand.card.requiresBasePowerMax != null && (isWeaponChain || baseAttackPower > cand.card.requiresBasePowerMax)) {
      continue;
    }
    const otherHand = st.ai.hand.filter((_, i) => !(cand.source === 'hand' && i === cand.index));
    const maxAvailPitch = st.ai.floatingPitch + otherHand.reduce((sum, c) => sum + (c.pitch || 0), 0);
    if (maxAvailPitch >= (cand.card.cost || 0)) {
      const bonus = cand.card.reactBonus ?? 3;
      if (bonus > bestBonus) bestBonus = bonus;
    }
  }
  return bestBonus;
}

function estimateAIFollowUpDamage(st, futureAP) {
  if (futureAP <= 0) return { totalFollowUp: 0, smallestAttack: 0 };

  const frailty = st.ai.tokens?.frailty || 0;
  const totalPitchPool = (st.ai.floatingPitch || 0) + st.ai.hand.reduce((sum, c) => sum + (c.pitch || 0), 0);
  const candidates = [];

  if (
    st.ai.arsenal &&
    !st.ai.arsenal.isNonAttackAction &&
    !st.ai.arsenal.isAttackReaction &&
    !st.ai.arsenal.isPureDisruptionSpell &&
    !st.ai.arsenal.arcane
  ) {
    const cost = getEffectiveCardCost(st, st.ai.arsenal);
    const pwr = Math.max(0, (st.ai.arsenal.attack || 0) + (st.ai.arsenalBonusPower || 0) - frailty);
    if (pwr > 0 && totalPitchPool >= cost) {
      candidates.push({ power: pwr, cost, pitchSelf: 0, goAgain: !!st.ai.arsenal.goAgain });
    }
  }

  st.ai.hand.forEach((c) => {
    if (c.isNonAttackAction || c.isAttackReaction || c.isPureDisruptionSpell || c.arcane) return;
    const cost = getEffectiveCardCost(st, c);
    const pitchSelf = c.pitch || 0;
    const pwr = c.attack || 0;
    if (pwr > 0 && totalPitchPool - pitchSelf >= cost) {
      candidates.push({ power: pwr, cost, pitchSelf, goAgain: !!c.goAgain });
    }
  });

  const arch = ARCHETYPES[st.ai.archetypeId];
  if (arch) {
    const weapon = getActiveWeapon(arch, st.format);
    const waningLocked = weapon.name === 'Waning Moon' && !st.ai.playedNonAttackThisTurn;
    const maxSwings = weapon.dualWield ? 2 : 1;
    const remSwings = st.ai.weaponUsedThisTurn ? 0 : Math.max(0, maxSwings - (st.ai.weaponSwingsThisTurn || 0));
    if (remSwings > 0 && !weapon.isArcaneBoost && !weapon.isBow && !weapon.arcane && !waningLocked) {
      const wPwr = Math.max(0, (weapon.attack || 0) - frailty);
      const wCost = weapon.cost || 0;
      if (wPwr > 0 && totalPitchPool >= wCost) {
        for (let s = 0; s < remSwings; s++) {
          candidates.push({ power: wPwr, cost: wCost, pitchSelf: 0, goAgain: !!weapon.goAgain });
        }
      }
    }
  }

  if (candidates.length === 0) {
    return { totalFollowUp: 0, smallestAttack: 0 };
  }

  const smallestAttack = candidates.reduce((min, c) => (c.power < min ? c.power : min), Infinity);

  // Greedily simulate remaining AP & pitch pool to compute achievable follow-up physical damage this turn
  const sorted = [...candidates].sort((a, b) => ((b.goAgain ? 50 : 0) + b.power) - ((a.goAgain ? 50 : 0) + a.power));
  let ap = futureAP;
  let remPitch = totalPitchPool;
  let totalFollowUp = 0;
  for (const cand of sorted) {
    if (ap <= 0) break;
    if (remPitch - cand.pitchSelf < cand.cost) continue;
    remPitch -= (cand.cost + cand.pitchSelf);
    totalFollowUp += cand.power;
    ap = ap - 1 + (cand.goAgain ? 1 : 0);
  }

  return {
    totalFollowUp,
    smallestAttack: Number.isFinite(smallestAttack) ? smallestAttack : 0,
  };
}

export function chooseAIAttackTarget(st, atkInfo) {
  const allies = st.player?.allies || [];
  if (allies.length === 0 || atkInfo.arcane || atkInfo.isPureDisruptionSpell) {
    return { targetAlly: null, reason: '' };
  }

  const {
    attackPower,
    baseAttackPower = attackPower,
    isWeapon = false,
    goAgain = false,
    goAgainOnHit = false,
    highOctaneBonusAP = false,
    dominate = false,
    hasHeroDisruptionOnHit = false,
  } = atkInfo;

  if (attackPower <= 0) {
    return { targetAlly: null, reason: '' };
  }

  // 1. Mandatory Target / Taunt (e.g., Chum, Friendly First Mate activated)
  const tauntAllies = allies.filter((a) => a.taunt && a.life > 0);
  if (tauntAllies.length > 0) {
    const sortedTaunt = [...tauntAllies].sort((a, b) => {
      const aKill = attackPower >= a.life ? 1 : 0;
      const bKill = attackPower >= b.life ? 1 : 0;
      if (aKill !== bKill) return bKill - aKill;
      return (b.power * 2 + (b.goAgain ? 3 : 0)) - (a.power * 2 + (a.goAgain ? 3 : 0));
    });
    return {
      targetAlly: sortedTaunt[0],
      reason: 'Forced Target (Taunt)',
    };
  }

  // 2. Immediate Hero Lethal Priority
  if (attackPower >= st.player.life && (dominate || st.player.life <= 4)) {
    return { targetAlly: null, reason: '' };
  }

  const futureAP = (st.ai.ap || 0) + ((goAgain || goAgainOnHit) ? 1 : 0) + (highOctaneBonusAP ? 1 : 0);
  const followUp = estimateAIFollowUpDamage(st, futureAP);
  const maxReactBonus = getBestAffordableAllyReactBonus(st, baseAttackPower, isWeapon);

  const arch = ARCHETYPES[st.ai.archetypeId];
  const style = (arch?.defenseStyle || '').toLowerCase();
  const styleBias = style.includes('aggro') ? -1.0 : (style.includes('control') || style.includes('defensive') ? 1.25 : 0.35);

  const totalAllyBoardPower = allies.reduce((s, a) => s + (a.power || 0), 0);
  const lowAILifeUrgency = st.ai.life <= Math.max(8, totalAllyBoardPower + 3) ? 2.5 : 0;
  const lowPlayerLifeFaceBias = st.player.life <= 8 ? -2.5 : 0;

  let bestAlly = null;
  let bestScore = -Infinity;
  let bestReason = '';

  for (const ally of allies) {
    if (ally.life <= 0) continue;

    const oneShot = attackPower >= ally.life;
    const reactOneShot = !oneShot && maxReactBonus > 0 && (attackPower + maxReactBonus) >= ally.life;
    const multiShotKillable = !oneShot && !reactOneShot && followUp.totalFollowUp > 0 && (attackPower + followUp.totalFollowUp) >= ally.life;

    // CR 8.2.8b: Surviving allies heal back to full life at End Phase! Never waste chip damage on an unkillable ally.
    if (!oneShot && !reactOneShot && !multiShotKillable) {
      continue;
    }

    const goAgainValue = ally.goAgain ? (1.6 + Math.min(2.0, (ally.power || 0) * 0.5)) : 0;
    const allyThreat = ((ally.power || 0) * 2.2) + goAgainValue + (ally.valueBonus || 0);
    const alreadyDamagedBonus = ally.life < ally.maxLife ? (ally.maxLife - ally.life) * 2.2 + 3.0 : 0;

    const effectivePowerUsed = reactOneShot ? (attackPower + maxReactBonus) : attackPower;
    const overkill = Math.max(0, effectivePowerUsed - ally.life);
    const overkillCost = overkill * 0.9;

    const smallerFollowUpCanCleanKill =
      oneShot &&
      overkill >= 3 &&
      followUp.smallestAttack > 0 &&
      followUp.smallestAttack >= ally.life &&
      followUp.smallestAttack < attackPower;
    const saveForSmallerPingPenalty = smallerFollowUpCanCleanKill ? 5.5 : 0;

    // Spending your ONLY attack of the turn (linkNumber === 0 && !hasActualFollowUp) on a tiny token leaves the player's
    // entire physical hand untouched; only do that for genuinely dangerous allies (Cromai, Sawbones, Suraya, etc.).
    const hasActualFollowUp = futureAP > 0 && followUp.totalFollowUp > 0;
    const noGoAgainCost = !hasActualFollowUp
      ? (st.chain.linkNumber === 0 ? 3.8 : 2.2)
      : 0;
    const heroOnHitCost = hasHeroDisruptionOnHit ? 3.4 : 0;
    const reactCardCost = reactOneShot ? 3.2 : 0;
    const multiShotRiskCost = multiShotKillable ? 1.8 : 0;

    const score =
      allyThreat +
      alreadyDamagedBonus +
      styleBias +
      lowAILifeUrgency +
      lowPlayerLifeFaceBias -
      overkillCost -
      saveForSmallerPingPenalty -
      noGoAgainCost -
      heroOnHitCost -
      reactCardCost -
      multiShotRiskCost;

    if (score > bestScore) {
      bestScore = score;
      bestAlly = ally;
      if (alreadyDamagedBonus > 0 && oneShot) {
        bestReason = 'Finishing Damaged Ally';
      } else if (oneShot) {
        bestReason = `Clearing ${ally.power}⚔️${ally.goAgain ? ' Go Again' : ''} Threat`;
      } else if (reactOneShot) {
        bestReason = 'Reaction Kill on High-Value Ally';
      } else {
        bestReason = 'Setting Up Multi-Attack Kill';
      }
    }
  }

  if (bestAlly && bestScore >= 0.8) {
    return { targetAlly: bestAlly, reason: bestReason };
  }
  return { targetAlly: null, reason: '' };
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

    const followUpTargetDesc = attackChain.targetAllyId
      ? `resolving the ${attackChain.attackPower}-power attack on your ally ${attackChain.targetAllyName}`
      : `blocking the ${attackChain.attackPower}-power physical attack`;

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
      piercing: 0,
      piercingBonus: 0,
      piercingTriggered: false,
      aiDefendedWithEquipment: false,
      onHit: false,
      onHitDesc: `Triggered by ${attackChain.cardName}! Resolve Arcane Barrier (targets your Hero) before ${followUpTargetDesc}.`,
      onHitTokens: { bloodrot: false, frailty: false, inertia: false },
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      aiAttackPhase: 'defend',
      aiAtkReactCards: [],
      aiAtkReactBonus: 0,
      playerAtkReactBonus: 0,
      playerBlockInput: 0,
      playerBlockedWithAttackAction: false,
      playerBlockedWithEquipment: false,
      playerDefReactInput: 0,
      targetAllyId: null,
      targetAllyName: '',
      targetReason: '',
    };
    addLog(
      st,
      `✨ ${triggerLabel} triggers for ${totalArcane} Arcane Damage to your Hero before ${attackChain.cardName}'s physical attack!`,
      'ai',
      rcCount > 0 ? RUNECHANT_TOKEN : attackChain.cardObj,
    );
  } else {
    activateChainWithAllyCheck(st, attackChain);
  }
}

function canAffordCard(st, cand, reservedUid = null) {
  const otherHandCards = st.ai.hand.filter(
    (c, i) => !(cand.source === 'hand' && i === cand.index) && (!reservedUid || c.uid !== reservedUid),
  );
  const effectiveCost = getEffectiveCardCost(st, cand.card);

  if (cand.card.discardRandom) {
    const canDrawFirst = !!(cand.card.drawBeforeDiscard && ((st.ai.deck?.length || 0) + (st.ai.pitchZone?.length || 0)) > 0);
    if (!canDrawFirst) {
      // Must leave at least 1 card in hand to fulfill the additional random discard cost
      if (otherHandCards.length === 0) return false;
      const sortedByPitchDesc = [...otherHandCards].sort((a, b) => b.pitch - a.pitch);
      const pitchableCards = sortedByPitchDesc.slice(0, -1);
      const maxPitchKeepingOne = st.ai.floatingPitch + pitchableCards.reduce((sum, c) => sum + c.pitch, 0);
      return maxPitchKeepingOne >= effectiveCost;
    }
  }

  const maxAvailablePitch = st.ai.floatingPitch + otherHandCards.reduce((sum, c) => sum + c.pitch, 0);
  if (maxAvailablePitch < effectiveCost) return false;

  // Don't spend resources on a paid pump Non-Attack Action (e.g. Tear Asunder, Spoils of War) unless a follow-up attack/weapon is still affordable!
  const effType = cand.card.nonAttackEffect?.type;
  if (cand.card.isNonAttackAction && effectiveCost > 0 && (effType === 'nextAttackBuff' || effType === 'nextWeaponBuff')) {
    const remPitch = maxAvailablePitch - effectiveCost;
    const arch = ARCHETYPES[st.ai.archetypeId];
    const weapon = arch ? getActiveWeapon(arch, st.format) : null;
    const canSwingWep =
      weapon &&
      !st.ai.weaponUsedThisTurn &&
      !weapon.isNonAttackWeapon &&
      !weapon.isBow &&
      !weapon.isArcaneBoost &&
      remPitch >= (weapon.cost || 0);
    const hasAffordableHandAtk = otherHandCards.some((oc, oIdx) => {
      if (oc.isNonAttackAction || oc.isAttackReaction || oc.isBlockOnly || oc.cantPlayFromHand) return false;
      const pitchExclThis = otherHandCards.reduce((s, x, xi) => (xi === oIdx ? s : s + (x.pitch || 0)), 0);
      return (st.ai.floatingPitch + pitchExclThis - effectiveCost) >= getEffectiveCardCost(st, oc);
    });
    const hasAffordableArsAtk =
      cand.source !== 'arsenal' &&
      st.ai.arsenal &&
      !st.ai.arsenal.isNonAttackAction &&
      !st.ai.arsenal.isAttackReaction &&
      !st.ai.arsenal.isBlockOnly &&
      remPitch >= getEffectiveCardCost(st, st.ai.arsenal);
    if (effType === 'nextWeaponBuff' && !canSwingWep) return false;
    if (effType === 'nextAttackBuff' && !hasAffordableHandAtk && !hasAffordableArsAtk && !canSwingWep) return false;
  }

  return true;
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
  st.ai.arsenalHasAimCounter = false;
  st.ai.arsenalHasAimCounter = false;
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

function performAIOpt(st, count, sourceLabel) {
  const n = Math.max(1, parseInt(count, 10) || 1);
  if (!st.ai.deck || st.ai.deck.length === 0) return '';
  if (n === 1) return performAIOpt1(st, sourceLabel);

  const actual = Math.min(n, st.ai.deck.length);
  const looked = [];
  for (let i = 0; i < actual; i++) {
    looked.push(st.ai.deck.pop());
  }
  const isWizard = st.ai.archetypeId === 'kano' || st.ai.archetypeId === 'wizard' || st.ai.archetypeId === 'oscilio' || st.ai.archetypeId === 'verdance';
  const keepList = [];
  const bottomList = [];
  for (const c of looked) {
    const wantTop = isWizard
      ? (!!c.arcane && !c.isBlazingAether)
      : (isArrowCard(c) || (c.pitch || 0) >= 3);
    if (wantTop) keepList.push(c);
    else bottomList.push(c);
  }
  // Put bottom cards on bottom of deck and best kept cards on top (highest attack/power closest to top)
  for (const c of bottomList) st.ai.deck.unshift(c);
  keepList.sort((a, b) => (a.attack || 0) - (b.attack || 0));
  for (const c of keepList) st.ai.deck.push(c);
  st.ai.topDeckKnown = keepList.length > 0 && isArrowCard(keepList[keepList.length - 1]) ? 'arrow' : null;
  return ` (${sourceLabel} Opt ${actual}: kept ${keepList.length} on top, put ${bottomList.length} on bottom)`;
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
  if (st.ai.archetypeId === 'ranger' && !st.ai.heroAbilityUsedThisTurn && st.ai.arsenal && st.ai.deck.length > 0) {
    return remPitch >= 1 || st.ai.deck.some((c) => isArrowCard(c) && (c.cost || 0) === 0);
  }
  if (!st.ai.arsenal) {
    const arrows = remHand.filter((c) => isArrowCard(c));
    if (arrows.length === 0) return false;
    return arrows.some((arr) => {
      const pitchExcl = st.ai.floatingPitch + remHand.filter((c) => c.uid !== arr.uid).reduce((s, c) => s + (c.pitch || 0), 0);
      const cost = arr.cost || 0;
      if (st.ai.archetypeId === 'riptide' && pitchExcl >= cost) return true;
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
  if ((st.ai.archetypeId !== 'ranger' && st.ai.archetypeId !== 'riptide' && st.ai.archetypeId !== 'lexi') || st.ai.ap <= 0) return false;

  // 0. Lexi Hero Ability: "Once per Turn Action — Turn a face-down Lightning or Ice card in your arsenal face-up:
  //    If it's a Lightning card, your next attack this turn gains go again. If it's an Ice card, create a Frostbite token under target hero's control. Go again."
  if (st.ai.archetypeId === 'lexi' && !st.ai.heroAbilityUsedThisTurn && st.ai.arsenal && !st.ai.arsenalFaceUp) {
    const arsCard = st.ai.arsenal;
    const isIce = arsCard.element === 'ice' || arsCard.fusion === 'ice';
    const isLightning = arsCard.element === 'lightning' || arsCard.fusion === 'lightning';
    if (isIce || isLightning) {
      st.ai.heroAbilityUsedThisTurn = true;
      st.ai.arsenalFaceUp = true;
      st.ai.revealedCards.push({
        card: arsCard,
        role: isIce ? 'LEXI (❄️ FROSTBITE)' : 'LEXI (⚡ GO AGAIN)',
        badgeColor: isIce ? 'bg-cyan-400 text-slate-950' : 'bg-yellow-400 text-slate-950',
      });
      if (isIce) {
        createPlayerFrostbite(st, 1, `${st.ai.name} Hero Ability`);
        addLog(
          st,
          `❄️ ${st.ai.name} Hero Ability: Flips ${arsCard.name} (Ice) face-up in Arsenal → creates a Frostbite token under YOUR control! Go again.`,
          'ai',
          arsCard,
        );
      } else {
        const prev = st.ai.nextAttackBuff || {
          power: 0, goAgain: false, dominate: false, arrowOnly: false, onHit: false,
          bonusDamageOnHit: 0, createsBloodrotOnHit: false, createsFrailtyOnHit: false, createsInertiaOnHit: false,
          onHitDesc: '', sources: [],
        };
        prev.goAgain = true;
        prev.sources.push('Lexi Hero Ability');
        st.ai.nextAttackBuff = prev;
        addLog(
          st,
          `⚡ ${st.ai.name} Hero Ability: Flips ${arsCard.name} (Lightning) face-up in Arsenal → next attack this turn gains Go Again! Go again.`,
          'ai',
          arsCard,
        );
      }
      return true;
    }
  }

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
  if (st.ai.archetypeId === 'ranger' && !st.ai.heroAbilityUsedThisTurn && st.ai.arsenal && st.ai.deck.length > 0 && !st.ai.arsenalLoadedFaceUpThisTurn) {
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

          if (weapon.aimCounterOnLoad) {
            st.ai.arsenalHasAimCounter = true;
            st.ai.arsenalBonusPower = 0;
            st.ai.arsenalBonusSources = [];
            st.ai.revealedCards.push({
              card: weapon,
              role: `${weapon.name.toUpperCase()} (🎯)`,
              badgeColor: 'bg-amber-500 text-slate-950',
            });
            st.ai.revealedCards.push({
              card: loadedArrow,
              role: 'ARSENAL (AIM 🎯)',
              badgeColor: 'bg-red-500 text-white',
            });
            addLog(
              st,
              `🏹 ${weapon.name}: ${st.ai.name} pays 1, loads ${loadedArrow.name} face-up into Arsenal with an Aim counter 🎯, and gains Go Again!`,
              'ai',
              loadedArrow,
            );
          } else if (weapon.name === 'Shiver') {
            const hasAnotherArrow = st.ai.hand.some((c) => isArrowCard(c));
            const boots = (st.ai.equipment || []).find((eq) => eq.name === "Bolt'n Boots" && !eq.broken);
            const choosePower = !!(boots && hasAnotherArrow && !st.ai.nextAttackBuff?.goAgain);
            if (choosePower) {
              st.ai.arsenalBonusPower = 1;
              st.ai.arsenalBonusSources = ['Shiver (+1⚔️)'];
            } else {
              st.ai.arsenalDominate = true;
            }
            st.ai.revealedCards.push({
              card: weapon,
              role: choosePower ? 'SHIVER (+1⚔️)' : 'SHIVER (DOMINATE)',
              badgeColor: 'bg-cyan-400 text-slate-950',
            });
            st.ai.revealedCards.push({
              card: loadedArrow,
              role: choosePower ? 'ARSENAL (+1⚔️ UP)' : 'ARSENAL (DOMINATE)',
              badgeColor: 'bg-red-500 text-white',
            });
            addLog(
              st,
              `🏹 Shiver: ${st.ai.name} pays 1, loads ${loadedArrow.name} face-up into Arsenal with ${choosePower ? '+1 Power' : 'DOMINATE'}, and gains Go Again!`,
              'ai',
              loadedArrow,
            );
          } else {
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
          }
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

function runZenPreAttackStep(st) {
  if (st.ai.archetypeId !== 'zen' || st.ai.heroAbilityUsedThisTurn || st.ai.ap <= 0) return false;
  const blueIdx = st.ai.hand.findIndex((c) => (c.pitch || 0) >= 3);
  if (blueIdx === -1) return false;

  const [blueCard] = st.ai.hand.splice(blueIdx, 1);
  const kasaya = (st.ai.equipment || []).find((eq) => eq.name.includes('Twelve Petal') && !eq.broken);
  const gainedRes = (blueCard.pitch || 3) + (kasaya ? 1 : 0);
  st.ai.floatingPitch += gainedRes;
  st.ai.pitchZone.push(blueCard);
  if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
  st.ai.pitchedThisTurn.push(blueCard);
  st.ai.heroAbilityUsedThisTurn = true;

  st.ai.revealedCards.push({
    card: blueCard,
    role: `CHI PITCH (+${gainedRes})`,
    badgeColor: 'bg-sky-400 text-slate-950',
  });

  const tigerTemplate = ARCHETYPES.zen.cardPool.find((c) => c.isCrouchingTiger) || {
    name: 'Crouching Tiger',
    cost: 0,
    attack: 0,
    block: 0,
    pitch: 0,
    goAgain: true,
    isCrouchingTiger: true,
    art: 'slash_red',
    rarity: 'T',
    cardType: 'Ninja Action • Attack',
    img: 'https://storage.googleapis.com/fabmaster/cardfaces/2024-MST/EN/MST188.png',
    text: 'Go again.',
  };
  st.ai.hand.push({
    uid: `tiger_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ...tigerTemplate,
  });

  addLog(
    st,
    `🐯 ${st.ai.name} Hero Ability: Transcends Chi via ${blueCard.name}${kasaya ? ' (+1 Twelve Petal Kāṣāya)' : ''} → creates a Crouching Tiger in hand & gains ${gainedRes} resources!`,
    'ai',
    tigerTemplate,
  );
  return true;
}

function runDashIOPreAttackStep(st) {
  if (st.ai.archetypeId !== 'dash_io' || st.ai.heroAbilityUsedThisTurn || st.ai.deck.length === 0) return false;
  const topCard = st.ai.deck[st.ai.deck.length - 1];
  if (!topCard.isCrankItem) return false;
  const extraInstantCost = 1 + (topCard.cost || 0);
  const availPitch = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);
  if (availPitch < extraInstantCost) return false;

  const pitchedNames = [];
  while (st.ai.floatingPitch < extraInstantCost && st.ai.hand.length > 0) {
    st.ai.hand.sort((a, b) => (b.pitch || 0) - (a.pitch || 0));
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
  st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - extraInstantCost);
  st.ai.heroAbilityUsedThisTurn = true;
  const itemCard = st.ai.deck.pop();
  st.ai.topDeckKnown = null;

  addLog(
    st,
    `⚙️ ${st.ai.name} Hero Ability: Plays ${itemCard.name} off the TOP of her deck as an Instant (paid ${extraInstantCost}${pitchedNames.length ? ` via ${pitchedNames.join(', ')}` : ''}) and Cranks it!`,
    'ai',
    itemCard,
  );
  // Instant item does NOT cost an Action Point, and Crank grants +1 AP via resolveNonAttackAction's goAgain!
  resolveNonAttackAction(st, itemCard, false);
  return true;
}

function getAIEvoCount(st) {
  if (st.ai?.singularityAscended) return 4;
  return (st.ai?.equipment || []).filter((eq) => eq.isEvo && !eq.broken).length;
}

function runTeklovossenPreAttackStep(st) {
  // Official Teklovossen Hero Ability:
  // "Once per Turn Instant — 3: You may play your next Evo this turn as though it were an instant. When you do, draw a card."
  if (st.ai.archetypeId !== 'teklovossen' || st.ai.heroAbilityUsedThisTurn || st.ai.singularityAscended || st.ai.ap <= 0) {
    return false;
  }
  const evoCandidates = st.ai.hand
    .map((card, idx) => ({ card, idx }))
    .filter(({ card }) => {
      if (!card.isEvoCard || !card.nonAttackEffect?.slot) return false;
      const cur = (st.ai.equipment || []).find((eq) => eq.slot === card.nonAttackEffect.slot);
      if (!cur || cur.broken || (!cur.isBase && !cur.isEvo)) return false;
      if (cur.isEvo && cur.name === card.nonAttackEffect.name) return false;
      return !cur.isEvo || (card.nonAttackEffect.block || 0) > (cur.maxBlock || 0);
    })
    .sort((a, b) => (a.card.cost || 0) - (b.card.cost || 0));

  if (evoCandidates.length === 0) return false;

  // Prefer playing an Evo via Hero Ability when we have another card/weapon to follow up with our kept AP
  for (const { card } of evoCandidates) {
    const totalCost = 3 + (card.cost || 0);
    const otherCards = st.ai.hand.filter((c) => c.uid !== card.uid);
    const maxPitch = st.ai.floatingPitch + otherCards.reduce((s, c) => s + (c.pitch || 0), 0);
    if (maxPitch < totalCost) continue;

    // Pitch highest-pitch cards (excluding the Evo itself) to pay 3 + evoCost
    const evoIdx = st.ai.hand.findIndex((c) => c.uid === card.uid);
    if (evoIdx === -1) continue;
    const [evoCard] = st.ai.hand.splice(evoIdx, 1);

    const pitchedNames = [];
    while (st.ai.floatingPitch < totalCost && st.ai.hand.length > 0) {
      let bestIdx = 0;
      let bestPitch = -Infinity;
      st.ai.hand.forEach((c, i) => {
        if ((c.pitch || 0) > bestPitch) {
          bestPitch = c.pitch || 0;
          bestIdx = i;
        }
      });
      const [pitched] = st.ai.hand.splice(bestIdx, 1);
      st.ai.floatingPitch += pitched.pitch || 0;
      st.ai.pitchZone.push(pitched);
      if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
      st.ai.pitchedThisTurn.push(pitched);
      pitchedNames.push(`${pitched.name} (+${pitched.pitch})`);
      st.ai.revealedCards.push({
        card: pitched,
        role: `PITCHED (+${pitched.pitch})`,
        badgeColor: 'bg-amber-500 text-slate-950',
      });
    }

    st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - totalCost);
    st.ai.heroAbilityUsedThisTurn = true;

    const drawn = (st.ai.deck?.length || 0) > 0 ? st.ai.deck.pop() : null;
    if (drawn) {
      st.ai.hand.push(drawn);
      st.ai.drewCardThisTurn = true;
    }

    st.ai.revealedCards.push({
      card: evoCard,
      role: 'INSTANT EVO',
      badgeColor: 'bg-sky-400 text-slate-950',
    });
    addLog(
      st,
      `🤖 ${st.ai.name} Hero Ability (Instant — 3${pitchedNames.length ? ` via ${pitchedNames.join(', ')}` : ''}): Plays ${evoCard.name} at Instant speed (keeps Action Point)${drawn ? ' and draws 1 card' : ''}!`,
      'ai',
      evoCard,
    );
    // Playing as an Instant does NOT consume an Action Point!
    resolveNonAttackAction(st, evoCard, false);
    return true;
  }

  return false;
}

function runChanePreAttackStep(st) {
  if (st.ai.archetypeId !== 'chane' || st.ai.heroAbilityUsedThisTurn || st.ai.ap <= 0) return false;
  // Guard against decking out too early
  if (st.ai.deck.length <= (st.ai.soulShackles || 0) + 4) return false;
  const hasNonGoAgainAttack =
    st.ai.hand.some((c) => !c.isNonAttackAction && !c.isAttackReaction && !c.goAgain) ||
    (st.ai.banished || []).some((c) => c.playFromBanished && !c.isNonAttackAction && !c.goAgain);
  if (!hasNonGoAgainAttack && (st.ai.soulShackles || 0) >= 2) return false;

  st.ai.heroAbilityUsedThisTurn = true;
  st.ai.soulShackles = (st.ai.soulShackles || 0) + 1;
  const prev = st.ai.nextAttackBuff || {
    power: 0, goAgain: false, dominate: false, overpower: false, arrowOnly: false,
    onHit: false, bonusDamageOnHit: 0, createsBloodrotOnHit: false, createsFrailtyOnHit: false,
    createsInertiaOnHit: false, onHitDesc: '', sources: [],
  };
  prev.goAgain = true;
  prev.sources.push('Chane Soul Shackle');
  st.ai.nextAttackBuff = prev;
  addLog(
    st,
    `⛓️ ${st.ai.name} Hero Ability: Creates a Soul Shackle (${st.ai.soulShackles} active) → next Runeblade/Shadow attack gains Go Again!`,
    'ai',
    SOUL_SHACKLE_TOKEN,
  );
  return true;
}

function runOscilioPreAttackStep(st) {
  if (st.ai.archetypeId !== 'oscilio' || st.ai.heroAbilityUsedThisTurn || st.ai.ap <= 0 || st.ai.deck.length === 0) return false;
  const instants = st.ai.hand.filter((c) => c.isInstantCard);
  const arcaneSpells = st.ai.hand.filter((c) => c.arcane && !c.isNonAttackAction);
  const utilityInstants = instants.filter((c) => c.nonAttackEffect?.type === 'instantUtility');
  // Always cycle a dead utility instant (Electromagnetic Somersault) when we have no arcane spell to amp with Volzar,
  // or cycle our lowest-value spare instant when holding 2+ instants and wanting more payoff fuel.
  const shouldCycle = (arcaneSpells.length === 0 && utilityInstants.length > 0) || instants.length >= 2;
  if (!shouldCycle) return false;

  const oscilioDiscardScore = (c) => {
    const t = c.nonAttackEffect?.type;
    if (t === 'instantUtility') return 0; // Electromagnetic Somersault
    if (t === 'nextAttackBuff') return (c.nonAttackEffect?.power || 0) >= 3 ? 4 : 1; // Keep Red (+3), cycle Blue (+1)
    if (t === 'amp') return 2; // High Voltage (Amp 1)
    if (t === 'sigilAura') return c.nonAttackEffect?.sigil === 'brilliance' ? 5 : 3; // Keep Sigil of Brilliance
    return 1;
  };
  const toDiscard = [...instants].sort((a, b) => oscilioDiscardScore(a) - oscilioDiscardScore(b))[0];
  const idx = st.ai.hand.indexOf(toDiscard);
  if (idx === -1) return false;
  st.ai.hand.splice(idx, 1);
  st.ai.graveyard.push(toDiscard);
  st.ai.heroAbilityUsedThisTurn = true;
  const drawn = st.ai.deck.pop();
  if (drawn) st.ai.hand.push(drawn);
  st.ai.revealedCards.push({
    card: toDiscard,
    role: 'OSCILIO DISCARD',
    badgeColor: 'bg-sky-400 text-slate-950',
  });
  addLog(
    st,
    `⚡ ${st.ai.name} Hero Ability: Discards ${toDiscard.name} (Instant) to draw a fresh card!`,
    'ai',
    toDiscard,
  );
  return true;
}

export function executeNextAIStep(st, depth = 0) {
  if (st.gameOver || st.activeTurn !== 'ai') return;

  if (st.ai.ap <= 0 || depth > 14) {
    finishAITurn(st);
    return;
  }

  const isBowArsenalRanger = st.ai.archetypeId === 'ranger' || st.ai.archetypeId === 'riptide' || st.ai.archetypeId === 'lexi';
  if (isBowArsenalRanger && runAzaleaPreAttackStep(st)) {
    executeNextAIStep(st, depth + 1);
    return;
  }
  if (st.ai.archetypeId === 'zen' && runZenPreAttackStep(st)) {
    executeNextAIStep(st, depth + 1);
    return;
  }
  if (st.ai.archetypeId === 'dash_io' && runDashIOPreAttackStep(st)) {
    executeNextAIStep(st, depth + 1);
    return;
  }
  if (st.ai.archetypeId === 'chane' && runChanePreAttackStep(st)) {
    executeNextAIStep(st, depth + 1);
    return;
  }
  if (st.ai.archetypeId === 'oscilio' && runOscilioPreAttackStep(st)) {
    executeNextAIStep(st, depth + 1);
    return;
  }
  if (st.ai.archetypeId === 'teklovossen' && runTeklovossenPreAttackStep(st)) {
    executeNextAIStep(st, depth + 1);
    return;
  }

  // Bravo Hero Ability: "Action — 2: Your next attack action card with cost 3 or greater gains Dominate. Go again."
  if (st.ai.archetypeId === 'guardian' && !st.ai.heroAbilityUsedThisTurn && !st.ai.nextAttackBuff?.dominate) {
    const heavyAtks = [
      ...st.ai.hand.filter((c) => !c.isNonAttackAction && !c.isAttackReaction && !c.dominate && (c.cost || 0) >= 3).map((c) => ({ src: 'hand', c })),
      ...(st.ai.arsenal && !st.ai.arsenal.isNonAttackAction && !st.ai.arsenal.isAttackReaction && !st.ai.arsenal.dominate && (st.ai.arsenal.cost || 0) >= 3
        ? [{ src: 'arsenal', c: st.ai.arsenal }]
        : []),
    ];
    let bravoTarget = null;
    for (const item of heavyAtks) {
      const otherHand = item.src === 'hand' ? st.ai.hand.filter((x) => x.uid !== item.c.uid) : st.ai.hand;
      const avail = st.ai.floatingPitch + otherHand.reduce((s, x) => s + (x.pitch || 0), 0);
      if (avail >= 2 + getEffectiveCardCost(st, item.c)) {
        if (!bravoTarget || (item.c.attack || 0) > (bravoTarget.c.attack || 0)) bravoTarget = item;
      }
    }
    if (bravoTarget) {
      while (st.ai.floatingPitch < 2 && st.ai.hand.length > 0) {
        const idx = st.ai.hand.reduce((best, c, i) => {
          if (bravoTarget.src === 'hand' && c.uid === bravoTarget.c.uid) return best;
          if (best === -1 || (c.pitch || 0) > (st.ai.hand[best].pitch || 0)) return i;
          return best;
        }, -1);
        if (idx === -1) break;
        const [toPitch] = st.ai.hand.splice(idx, 1);
        st.ai.floatingPitch += toPitch.pitch || 0;
        st.ai.pitchZone.push(toPitch);
        if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
        st.ai.pitchedThisTurn.push(toPitch);
        st.ai.revealedCards.push({ card: toPitch, role: `PITCHED (+${toPitch.pitch})`, badgeColor: 'bg-amber-500 text-slate-950' });
      }
      if (st.ai.floatingPitch >= 2) {
        st.ai.floatingPitch -= 2;
        st.ai.heroAbilityUsedThisTurn = true;
        const prev = st.ai.nextAttackBuff || {
          power: 0, goAgain: false, dominate: false, arrowOnly: false, onHit: false,
          bonusDamageOnHit: 0, createsBloodrotOnHit: false, createsFrailtyOnHit: false, createsInertiaOnHit: false,
          onHitDesc: '', sources: [],
        };
        prev.dominate = true;
        prev.sources.push('Bravo Showstopper');
        st.ai.nextAttackBuff = prev;
        addLog(st, `🔨 ${st.ai.name} Hero Ability: Pays 2 resources → next 3+ cost attack gains DOMINATE! Go again.`, 'ai');
      }
    }
  }

  // Fai Hero Ability: "Once per Turn Action — 3 (costs 1 less per Draconic chain link): Return a Phoenix Flame from graveyard to hand."
  if (st.ai.archetypeId === 'fai' && !st.ai.heroAbilityUsedThisTurn && Array.isArray(st.ai.graveyard)) {
    const pfIdx = st.ai.graveyard.findIndex((c) => c.name.includes('Phoenix Flame'));
    if (pfIdx !== -1) {
      const faiCost = Math.max(0, 3 - (st.ai.draconicLinksThisTurn || 0));
      const avail = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);
      if (faiCost <= 1 && avail >= faiCost) {
        while (st.ai.floatingPitch < faiCost && st.ai.hand.length > 0) {
          st.ai.hand.sort((a, b) => (b.pitch || 0) - (a.pitch || 0));
          const toPitch = st.ai.hand.shift();
          st.ai.floatingPitch += toPitch.pitch || 0;
          st.ai.pitchZone.push(toPitch);
          if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
          st.ai.pitchedThisTurn.push(toPitch);
          st.ai.revealedCards.push({ card: toPitch, role: `PITCHED (+${toPitch.pitch})`, badgeColor: 'bg-amber-500 text-slate-950' });
        }
        if (st.ai.floatingPitch >= faiCost) {
          st.ai.floatingPitch -= faiCost;
          st.ai.heroAbilityUsedThisTurn = true;
          const [pfCard] = st.ai.graveyard.splice(pfIdx, 1);
          st.ai.hand.push(pfCard);
          addLog(
            st,
            `🔥 ${st.ai.name} Hero Ability: Pays ${faiCost} (${st.ai.draconicLinksThisTurn || 0} Draconic links) → returns ${pfCard.name} from graveyard to hand!`,
            'ai',
            pfCard,
          );
        }
      }
    }
  }

  // Prism Hero Ability ("Instant — 2, banish a card from Soul: Create a Spectral Shield") & Luminaris, Celestial Fury (2: Herald gains Go Again)
  if (st.ai.archetypeId === 'prism') {
    const heralds = [
      ...st.ai.hand.filter((c) => c.name.includes('Herald')).map((c) => ({ src: 'hand', c })),
      ...(st.ai.arsenal && st.ai.arsenal.name.includes('Herald') ? [{ src: 'arsenal', c: st.ai.arsenal }] : []),
    ];
    if (!st.ai.weaponUsedThisTurn && heralds.length >= 2 && !st.ai.nextAttackBuff?.goAgain) {
      const firstH = heralds[0];
      const secondH = heralds[1];
      const otherHand = st.ai.hand.filter((x) => x.uid !== firstH.c.uid && x.uid !== secondH.c.uid);
      const avail = st.ai.floatingPitch + otherHand.reduce((s, x) => s + (x.pitch || 0), 0);
      if (avail >= 2 + (firstH.c.cost || 2) + (secondH.c.cost || 2)) {
        while (st.ai.floatingPitch < 2 && st.ai.hand.length > 0) {
          const idx = st.ai.hand.findIndex((x) => x.uid !== firstH.c.uid && x.uid !== secondH.c.uid);
          if (idx === -1) break;
          const [toPitch] = st.ai.hand.splice(idx, 1);
          st.ai.floatingPitch += toPitch.pitch || 0;
          st.ai.pitchZone.push(toPitch);
          if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
          st.ai.pitchedThisTurn.push(toPitch);
          st.ai.revealedCards.push({ card: toPitch, role: `PITCHED (+${toPitch.pitch})`, badgeColor: 'bg-amber-500 text-slate-950' });
        }
        if (st.ai.floatingPitch >= 2) {
          st.ai.floatingPitch -= 2;
          st.ai.weaponUsedThisTurn = true;
          const prev = st.ai.nextAttackBuff || {
            power: 0, goAgain: false, dominate: false, arrowOnly: false, onHit: false,
            bonusDamageOnHit: 0, createsBloodrotOnHit: false, createsFrailtyOnHit: false, createsInertiaOnHit: false,
            onHitDesc: '', sources: [],
          };
          prev.goAgain = true;
          prev.sources.push('Luminaris, Celestial Fury');
          st.ai.nextAttackBuff = prev;
          addLog(st, `✨ Luminaris, Celestial Fury: ${st.ai.name} pays 2 resources → next Herald attack gains Go Again!`, 'ai');
        }
      }
    }
    if (!st.ai.heroAbilityUsedThisTurn && (st.ai.soul?.length || 0) > 0 && st.ai.floatingPitch >= 2 && heralds.length === 0) {
      st.ai.floatingPitch -= 2;
      st.ai.heroAbilityUsedThisTurn = true;
      const soulCard = st.ai.soul.pop();
      if (!st.ai.banished) st.ai.banished = [];
      st.ai.banished.push(soulCard);
      createAISpectralShields(st, 1, `${st.ai.name} Hero Ability (Soul: ${soulCard.name})`);
    }
  }

  // Verdance Staff of Verdant Shoots ("Once per Turn Action — 3: Amp 1. Go again. When one or more Earth cards are pitched this way, create an Embodiment of Earth.")
  if (st.ai.archetypeId === 'verdance' && !st.ai.weaponUsedThisTurn) {
    const spells = [
      ...st.ai.hand.filter((c) => c.arcane).map((c) => ({ src: 'hand', c })),
      ...(st.ai.arsenal && st.ai.arsenal.arcane ? [{ src: 'arsenal', c: st.ai.arsenal }] : []),
    ];
    for (const sp of spells) {
      const otherHand = sp.src === 'hand' ? st.ai.hand.filter((x) => x.uid !== sp.c.uid) : st.ai.hand;
      const avail = st.ai.floatingPitch + otherHand.reduce((s, x) => s + (x.pitch || 0), 0);
      if (avail >= 3 + (sp.c.cost || 0)) {
        let pitchedEarthForStaff = false;
        while (st.ai.floatingPitch < 3 && st.ai.hand.length > 0) {
          const idx = st.ai.hand.reduce((best, c, i) => {
            if (sp.src === 'hand' && c.uid === sp.c.uid) return best;
            const cScore = (c.pitch || 0) * 10 + (isEarthCard(c) ? 5 : 0);
            const bestScore = best === -1 ? -Infinity : ((st.ai.hand[best].pitch || 0) * 10 + (isEarthCard(st.ai.hand[best]) ? 5 : 0));
            return cScore > bestScore ? i : best;
          }, -1);
          if (idx === -1) break;
          const [toPitch] = st.ai.hand.splice(idx, 1);
          if (isEarthCard(toPitch)) pitchedEarthForStaff = true;
          st.ai.floatingPitch += toPitch.pitch || 0;
          st.ai.pitchZone.push(toPitch);
          if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
          st.ai.pitchedThisTurn.push(toPitch);
          st.ai.revealedCards.push({ card: toPitch, role: `PITCHED (+${toPitch.pitch})`, badgeColor: 'bg-amber-500 text-slate-950' });
        }
        if (st.ai.floatingPitch >= 3) {
          st.ai.floatingPitch -= 3;
          st.ai.weaponUsedThisTurn = true;
          st.ai.ampThisTurn = (st.ai.ampThisTurn || 0) + 1;
          if (pitchedEarthForStaff) {
            createAIEmbodimentOfEarth(st, 1, 'Staff of Verdant Shoots (Earth pitched)');
          }
          if (!st.ai.heroAbilityUsedThisTurn) {
            st.ai.heroAbilityUsedThisTurn = true;
            st.ai.life = Math.min(st.ai.maxLife || 40, st.ai.life + 1);
            st.ai.ampThisTurn += 1;
            addLog(st, `🌹 ${st.ai.name} Hero Ability: Channels Earth flourishing (+1❤️ Life → ${st.ai.life}❤️ & +1 bonus Arcane ping)!`, 'ai');
          }
          addLog(st, `🌿 Staff of Verdant Shoots: Pays 3 resources → Amp 1 (+${st.ai.ampThisTurn} total Amp ready). Go again.`, 'ai');
        }
        break;
      }
    }
  }
  if (
    st.ai.archetypeId === 'aurora' &&
    st.ai.playedLightningThisTurn &&
    !st.ai.heroAbilityUsedThisTurn &&
    (st.ai.embodimentOfLightning || 0) === 0
  ) {
    const isLightningAtk = (c) => c && c.element === 'lightning' && !c.goAgain && !c.arcane && !c.isNonAttackAction;
    const followUpCandidates = [
      ...st.ai.hand.filter(isLightningAtk).map((c) => ({ source: 'hand', card: c })),
      ...(st.ai.arsenal && isLightningAtk(st.ai.arsenal) ? [{ source: 'arsenal', card: st.ai.arsenal }] : []),
    ];
    // Prefer a Quickstrike follow-up Lightning attack we can still afford AFTER pitching cards to pay 2 for Aurora's ability.
    const followUpScore = (c) =>
      (c.createsEmbodimentOfLightningOnHit ? 20 : 0) +
      (c.createsLightningFlowOnHit ? 14 : 0) +
      (c.quickstrikePowerBonus ? 8 : 0) +
      (c.quickstrikeArcane ? 6 : 0) +
      (c.goAgainIfArcaneDealt ? -10 : 0) +
      (c.attack || 0);
    let chosenPlan = null;
    for (const cand of followUpCandidates) {
      if (cand.card.goAgainIfArcaneDealt && followUpCandidates.some((o) => !o.card.goAgainIfArcaneDealt)) continue;
      const otherHand = cand.source === 'hand'
        ? st.ai.hand.filter((c) => c.uid !== cand.card.uid)
        : [...st.ai.hand];
      const needTotal = 2 + getEffectiveCardCost(st, cand.card);
      const availTotal = st.ai.floatingPitch + otherHand.reduce((sum, c) => sum + (c.pitch || 0), 0);
      if (availTotal < needTotal) continue;
      const toPitch = [];
      let simFloat = st.ai.floatingPitch;
      const sortedOther = [...otherHand].sort((a, b) => (b.pitch || 0) - (a.pitch || 0));
      for (const pc of sortedOther) {
        if (simFloat >= 2) break;
        toPitch.push(pc);
        simFloat += pc.pitch || 0;
      }
      if (simFloat >= 2) {
        if (!chosenPlan || followUpScore(cand.card) > followUpScore(chosenPlan.card)) {
          chosenPlan = { card: cand.card, toPitch };
        }
      }
    }
    // Or follow up with Star Fall (1 cost) if we have a Lightning attack to play first + weapon swing.
    if (!chosenPlan && !st.ai.weaponUsedThisTurn && followUpCandidates.length === 0) {
      // Only activate when there's actually a Lightning attack to grant Go Again to; otherwise skip.
    }
    if (chosenPlan) {
      const pitchUids = new Set(chosenPlan.toPitch.map((c) => c.uid));
      const kept = [];
      for (const c of st.ai.hand) {
        if (pitchUids.has(c.uid)) {
          st.ai.floatingPitch += c.pitch || 0;
          st.ai.pitchZone.push(c);
          if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
          st.ai.pitchedThisTurn.push(c);
          st.ai.revealedCards.push({
            card: c,
            role: `PITCHED (+${c.pitch || 0})`,
            badgeColor: 'bg-amber-500 text-slate-950',
          });
        } else {
          kept.push(c);
        }
      }
      st.ai.hand = kept;
      if (st.ai.floatingPitch >= 2) {
        st.ai.floatingPitch -= 2;
        st.ai.heroAbilityUsedThisTurn = true;
        st.ai.embodimentOfLightning = (st.ai.embodimentOfLightning || 0) + 1;
        st.ai.revealedCards.push({
          card: EMBODIMENT_OF_LIGHTNING_TOKEN,
          role: 'TOKEN CREATED',
          badgeColor: 'bg-sky-400 text-slate-950',
        });
        addLog(
          st,
          `⚡ Aurora Hero Ability: Pays 2 resources → creates an Embodiment of Lightning token!`,
          'ai',
          EMBODIMENT_OF_LIGHTNING_TOKEN,
        );
      }
    }
  }

  const isIyslander = st.ai.archetypeId === 'wizard';
  const reservedArsenalUid = isIyslander ? pickIyslanderReservedArsenalUid(st) : null;
  const hasNonBlueArsenalToClear = isIyslander && st.ai.arsenal && !isIyslanderArsenalInstant(st.ai.arsenal);

  const canPlayEvoCardNow = (card) => {
    if (!card.isEvoCard) return true;
    if (st.ai.singularityAscended) return false;
    const slot = card.nonAttackEffect?.slot;
    const cur = (st.ai.equipment || []).find((eq) => eq.slot === slot);
    if (!cur || cur.broken || (!cur.isBase && !cur.isEvo)) return false;
    if (cur.isEvo && cur.name === card.nonAttackEffect?.name) return false;
    return true;
  };
  const candidates = [];
  st.ai.hand.forEach((card, idx) => {
    if (isBowArsenalRanger && isArrowCard(card)) return;
    if (card.isBlazingAether && (st.ai.arcaneDealtThisTurn || 0) <= 0) return;
    if (card.requiresBoostsMin && (st.ai.boostsThisTurn || 0) < card.requiresBoostsMin) return;
    if (card.requiresEvosMin && getAIEvoCount(st) < card.requiresEvosMin) return;
    if (card.nonAttackEffect?.type === 'singularity' && st.ai.singularityAscended) return;
    if (!canPlayEvoCardNow(card)) return;
    if (!card.isAttackReaction && !card.isBlockOnly && !card.cantPlayFromHand && (!reservedArsenalUid || card.uid !== reservedArsenalUid)) {
      candidates.push({ source: 'hand', index: idx, card });
    }
  });
  if (st.ai.arsenal && !st.ai.arsenal.isAttackReaction && !st.ai.arsenal.isBlockOnly) {
    if (st.ai.arsenal.isBlazingAether && (st.ai.arcaneDealtThisTurn || 0) <= 0) {
      // Never waste Blazing Aether for 0 Arcane damage
    } else if (st.ai.arsenal.requiresBoostsMin && (st.ai.boostsThisTurn || 0) < st.ai.arsenal.requiresBoostsMin) {
      // Cannot play Maximum Velocity without 3+ boosts this turn
    } else if (st.ai.arsenal.requiresEvosMin && getAIEvoCount(st) < st.ai.arsenal.requiresEvosMin) {
      // Cannot play Singularity without 4 Evos equipped
    } else if (st.ai.arsenal.nonAttackEffect?.type === 'singularity' && st.ai.singularityAscended) {
      // Already transformed into Mechropotent
    } else if (!canPlayEvoCardNow(st.ai.arsenal)) {
      // Evo has no valid Base/Evo target in that slot
    } else if (!(isIyslander && isIyslanderArsenalInstant(st.ai.arsenal))) {
      candidates.push({ source: 'arsenal', index: -1, card: st.ai.arsenal });
    }
  }
  if (st.ai.archetypeId === 'chane' && Array.isArray(st.ai.banished)) {
    st.ai.banished.forEach((card, idx) => {
      if (card && card.playFromBanished && !card.isAttackReaction && !card.isBlockOnly) {
        if (card.requiresNonAttackForBanished && !st.ai.playedNonAttackThisTurn) return;
        candidates.push({ source: 'banished', index: idx, card });
      }
    });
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

    if (st.ai.archetypeId === 'teklovossen') {
      // Prioritize Singularity when 4 Evos are ready, and prioritize equipping Evos into un-upgraded Base slots
      // BEFORE the generic non-Go-Again penalty sorts them to the bottom!
      const aSing = a.card.nonAttackEffect?.type === 'singularity' ? 1 : 0;
      const bSing = b.card.nonAttackEffect?.type === 'singularity' ? 1 : 0;
      if (aSing !== bSing) return bSing - aSing;

      const evoUpgradeScore = (c) => {
        if (!c.isEvoCard || !c.nonAttackEffect?.slot) return 0;
        const cur = (st.ai.equipment || []).find((eq) => eq.slot === c.nonAttackEffect.slot);
        if (!cur || cur.broken) return 0;
        if (!cur.isEvo) return 2; // Upgrading a 0-def Proto Base into an Evo is top priority
        if ((c.nonAttackEffect.block || 0) > (cur.maxBlock || 0)) return 1; // Upgrading into Steel Soul
        return 0;
      };
      const aEvo = evoUpgradeScore(a.card);
      const bEvo = evoUpgradeScore(b.card);
      if (aEvo !== bEvo) return bEvo - aEvo;
    }

    const isOscilio = st.ai.archetypeId === 'oscilio';
    const oscilioHasArcane = isOscilio && candidates.some((x) => x.card.arcane && !x.card.isNonAttackAction);

    const isInstantSetup = (c) => {
      if (!c.isInstantCard) return 0;
      const t = c.nonAttackEffect?.type;
      if (t === 'sigilAura') return 3; // Enter arena first so Volzar costs 0!
      if (t === 'amp' || t === 'nextAttackBuff') return 2;
      if (t === 'instantUtility' && oscilioHasArcane && !st.ai.weaponUsedThisTurn) return 1; // Free Volzar +1 charge!
      return 0;
    };
    const isSafeOscilioInstant = (cand) => {
      if (!isOscilio || !cand.card.isInstantCard) return true;
      const maxArcaneCost = Math.max(0, ...candidates.filter((x) => x.card.arcane && !x.card.isNonAttackAction).map((x) => x.card.cost || 0));
      if (maxArcaneCost <= 0) return true;
      const remainingPitch = (st.ai.floatingPitch || 0) + st.ai.hand.reduce((s, c) => s + (cand.source === 'hand' && c.uid === cand.card.uid ? 0 : (c.pitch || 0)), 0);
      return remainingPitch >= maxArcaneCost;
    };
    const aInstantSetup = isSafeOscilioInstant(a) ? isInstantSetup(a.card) : 0;
    const bInstantSetup = isSafeOscilioInstant(b) ? isInstantSetup(b.card) : 0;
    if (aInstantSetup !== bInstantSetup) return bInstantSetup - aInstantSetup;

    const aNonAtkGA = a.card.isNonAttackAction && a.card.goAgain ? 1 : 0;
    const bNonAtkGA = b.card.isNonAttackAction && b.card.goAgain ? 1 : 0;
    if (aNonAtkGA !== bNonAtkGA) return bNonAtkGA - aNonAtkGA;

    const aNonAtkNoGA = a.card.isNonAttackAction && !a.card.goAgain && !a.card.isInstantCard ? 1 : 0;
    const bNonAtkNoGA = b.card.isNonAttackAction && !b.card.goAgain && !b.card.isInstantCard ? 1 : 0;
    if (aNonAtkNoGA !== bNonAtkNoGA) return aNonAtkNoGA - bNonAtkNoGA;

    if (st.ai.archetypeId === 'chane') {
      // Prioritize clearing Blood Debt cards from Banished Zone before hand cards!
      const aBan = a.source === 'banished' ? 1 : 0;
      const bBan = b.source === 'banished' ? 1 : 0;
      if (aBan !== bBan) return bBan - aBan;
    }

    if (st.ai.archetypeId === 'boltyn' && !st.ai.chargedThisTurn) {
      const aChargeGA = a.card.canCharge && a.card.goAgainIfCharged ? 2 : (a.card.canCharge ? 1 : 0);
      const bChargeGA = b.card.canCharge && b.card.goAgainIfCharged ? 2 : (b.card.canCharge ? 1 : 0);
      if (aChargeGA !== bChargeGA) return bChargeGA - aChargeGA;
    }

    if (st.ai.archetypeId === 'aurora') {
      // With an active Embodiment of Lightning, spend it on a Quickstrike payoff card (don't waste it on Path of Same Ends or vanilla 4-atk).
      if ((st.ai.embodimentOfLightning || 0) > 0) {
        const qsScore = (c) =>
          (c.createsEmbodimentOfLightningOnHit ? 20 : 0) +
          (c.createsLightningFlowOnHit ? 14 : 0) +
          (c.quickstrikePowerBonus ? 8 : 0) +
          (c.quickstrikeArcane ? 6 : 0) +
          (c.goAgainIfArcaneDealt ? -10 : 0);
        const aQS = qsScore(a.card);
        const bQS = qsScore(b.card);
        if (aQS !== bQS) return bQS - aQS;
      } else {
        // Without Embodiment of Lightning, lead with conditional Go Again starters (Path of Same Ends) to turn on Star Fall & Aurora's hero ability!
        const aStarter = a.card.goAgainIfArcaneDealt ? 2 : (a.card.element === 'lightning' && a.card.goAgain ? 1 : 0);
        const bStarter = b.card.goAgainIfArcaneDealt ? 2 : (b.card.element === 'lightning' && b.card.goAgain ? 1 : 0);
        if (aStarter !== bStarter) return bStarter - aStarter;
      }
    }

    const hasCondGA = (c) => !!(
      c.goAgain ||
      c.goAgainOnSixDiscard ||
      c.goAgainIfArcaneDealt ||
      (c.goAgainIfCharged && st.ai.chargedThisTurn) ||
      (c.goAgainIfInstantPlayed && st.ai.playedInstantForNextAttack) ||
      (c.goAgainIfLastActionLightning && st.ai.lastActionElement === 'lightning') ||
      (c.element === 'lightning' && !c.arcane && !c.isNonAttackAction && (st.ai.embodimentOfLightning || 0) > 0) ||
      (!c.isInstantCard && st.ai.nextActionGoAgain)
    );
    const aHasGA = hasCondGA(a.card);
    const bHasGA = hasCondGA(b.card);
    if (aHasGA !== bHasGA) return aHasGA ? -1 : 1;

    if (st.ai.archetypeId === 'oscilio') {
      // If Amp or Lightning chain is ready and no Go-Again opener remains, prefer firing the Arcane payoff
      // (unless a cost <= 1 physical attack is strongly buffed by Electrostatic Discharge).
      const hasAmpOrVolzar = (st.ai.ampThisTurn || 0) > 0 || ((st.ai.lightningCardsPlayedThisTurn || 0) > 0 && !st.ai.weaponUsedThisTurn);
      const aBuff = st.ai.nextAttackBuff && !a.card.arcane && (typeof st.ai.nextAttackBuff.maxCost !== 'number' || (a.card.cost || 0) <= st.ai.nextAttackBuff.maxCost) ? (st.ai.nextAttackBuff.power || 0) : 0;
      const bBuff = st.ai.nextAttackBuff && !b.card.arcane && (typeof st.ai.nextAttackBuff.maxCost !== 'number' || (b.card.cost || 0) <= st.ai.nextAttackBuff.maxCost) ? (st.ai.nextAttackBuff.power || 0) : 0;
      const aEff = (a.card.attack || 0) + aBuff + (a.card.arcane && hasAmpOrVolzar ? (st.ai.ampThisTurn || 0) + (st.ai.weaponUsedThisTurn ? 0 : (st.ai.lightningCardsPlayedThisTurn || 0)) : 0);
      const bEff = (b.card.attack || 0) + bBuff + (b.card.arcane && hasAmpOrVolzar ? (st.ai.ampThisTurn || 0) + (st.ai.weaponUsedThisTurn ? 0 : (st.ai.lightningCardsPlayedThisTurn || 0)) : 0);
      if (aEff !== bEff) return bEff - aEff;
    }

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

  // For Enigma (Cosmo): prioritize chaining her Go Again Spectral Shields (+1 counters) before playing a non-Go-Again closer!
  const archPre = ARCHETYPES[st.ai.archetypeId];
  const weaponPre = getActiveWeapon(archPre, st.format);
  const isCosmoPre = weaponPre && (weaponPre.isCosmoScroll || weaponPre.name === 'Cosmo, Scroll of Ancestral Tapestry');
  if (isCosmoPre && chosen && !chosen.card.goAgain && !chosen.card.isNonAttackAction) {
    syncAISpectralShieldStats(st);
    const readyGoAgainShields = (st.ai.spectralShieldList || []).filter(
      (s) => !s.attackedThisTurn && (s.counters || 0) >= 1,
    );
    if (readyGoAgainShields.length > 0) {
      const shieldCost = weaponPre.cost || 1;
      const cardCost = getEffectiveCardCost(st, chosen.card);
      const otherHandPitch = st.ai.hand.reduce(
        (sum, c, idx) => sum + (chosen.source === 'hand' && idx === chosen.index ? 0 : (c.pitch || 0)),
        0,
      );
      const pitchWithoutChosen = st.ai.floatingPitch + otherHandPitch;
      const canStillAffordCard = pitchWithoutChosen >= cardCost + shieldCost;
      const canChainShieldsAndArsenal =
        !st.ai.arsenal &&
        ((readyGoAgainShields.length >= 2 && pitchWithoutChosen >= shieldCost * 2) ||
          ((st.ai.weaponSwingsThisTurn || 0) >= 1 && st.ai.floatingPitch >= shieldCost));
      if (canStillAffordCard || canChainShieldsAndArsenal) {
        chosen = null; // Defer non-Go-Again closer so Enigma swings her Go Again Spectral Shield(s) first!
      }
    }
  }

  if (chosen) {
    const effectiveCost = getEffectiveCardCost(st, chosen.card);
    const arsenalBonusPower = chosen.source === 'arsenal' ? (st.ai.arsenalBonusPower || 0) : 0;
    const arsenalBonusSources = chosen.source === 'arsenal' ? [...(st.ai.arsenalBonusSources || [])] : [];
    const arsenalDominate = chosen.source === 'arsenal' ? !!st.ai.arsenalDominate : false;
    const arsenalHasAimCounter = chosen.source === 'arsenal' ? !!st.ai.arsenalHasAimCounter : false;
    const fromBanished = chosen.source === 'banished';
    if (chosen.source === 'hand') {
      st.ai.hand.splice(chosen.index, 1);
    } else if (chosen.source === 'banished') {
      st.ai.banished.splice(chosen.index, 1);
      st.ai.playedFromBanishedThisTurn = true;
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
      if (st.ai.archetypeId === 'dromai' && toPitch.pitch === 1) {
        st.ai.ashCount = (st.ai.ashCount || 0) + 1;
        addLog(st, `🐉 ${st.ai.name} Hero Ability: Pitching Red (${toPitch.name}) creates 1 Ash (${st.ai.ashCount} Ash)!`, 'ai');
      }

      st.ai.revealedCards.push({
        card: toPitch,
        role: `PITCHED (+${toPitch.pitch})`,
        badgeColor: 'bg-amber-500 text-slate-950',
      });
    }

    st.ai.floatingPitch = Math.max(0, st.ai.floatingPitch - effectiveCost);
    if (!chosen.card.isInstantCard) {
      st.ai.ap -= 1;
    }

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
    if ((chosen.card.createsRunechantsOnPlay || 0) > 0) {
      createAIRunechants(st, chosen.card.createsRunechantsOnPlay, chosen.card.name);
    }
    if ((chosen.card.createsSpectralShieldsOnPlay || 0) > 0) {
      createAISpectralShields(
        st,
        chosen.card.createsSpectralShieldsOnPlay,
        chosen.card.name,
        chosen.card.spectralShieldCountersOnPlay || 0,
      );
    }

    // Florian Decompose mechanic: banish 2 Earth + 1 action card from graveyard for payoff!
    let decomposePowerBonus = 0;
    const extraPowerSources = [];
    if (chosen.card.decompose && tryAIDecompose(st, chosen.card.name)) {
      if ((chosen.card.decomposeBonusPower || 0) > 0) {
        decomposePowerBonus = chosen.card.decomposeBonusPower;
        extraPowerSources.push('Decompose');
      }
      if ((chosen.card.decomposeLifeGain || 0) > 0) {
        st.ai.life += chosen.card.decomposeLifeGain;
        addLog(
          st,
          `💚 Decompose (${chosen.card.name}): ${st.ai.name} gains +${chosen.card.decomposeLifeGain} Life (now ${st.ai.life}❤️)!`,
          'ai',
          chosen.card,
        );
      }
      if ((chosen.card.decomposeCreatesEmbodiment || 0) > 0) {
        createAIEmbodimentOfEarth(st, chosen.card.decomposeCreatesEmbodiment, chosen.card.name);
      }
      if (chosen.card.decomposeDisruptHand) {
        if (st.ai.hand.length > 0) {
          const bottomed = st.ai.hand.pop();
          st.ai.deck.unshift(bottomed);
        }
        addLog(
          st,
          `🌿 Decompose (${chosen.card.name}): Both heroes put a card from hand on the bottom of their deck!`,
          'ai',
          chosen.card,
        );
      }
      if (chosen.card.decomposeDisruptArsenal && st.player.arsenal) {
        st.player.arsenal = false;
        addLog(
          st,
          `🌿 Decompose (${chosen.card.name}): Your Arsenal card is put on the bottom of your deck!`,
          'ai',
          chosen.card,
        );
      }
    }

    if (chosen.card.clashOnPlay) {
      performVictorClash(st, chosen.card.name);
    }

    // Brute random discard & Rhinar Intimidate / Kayo Might triggers
    let intimidateTriggers = chosen.card.intimidateOnPlay || 0;
    let gainedGoAgainFromDiscard = false;
    let gainedDominateFromSixDiscard = false;
    let discardSelfPowerBonus = 0;
    const intimidateSources = [];
    if (chosen.card.intimidateOnPlay) {
      intimidateSources.push(chosen.card.name);
    }

    if (chosen.card.drawBeforeDiscard) {
      drawAICards(st, st.ai.hand.length + 1);
      st.ai.drewCardThisTurn = true;
      addLog(st, `🃏 ${chosen.card.name}: ${st.ai.name} draws 1 card before random discard (${st.ai.hand.length} in hand).`, 'ai', chosen.card);
    }

    if (chosen.card.discardRandom && st.ai.hand.length > 0) {
      const randIdx = Math.floor(Math.random() * st.ai.hand.length);
      const [discarded] = st.ai.hand.splice(randIdx, 1);
      if (!st.ai.graveyard) st.ai.graveyard = [];
      st.ai.graveyard.push(discarded);
      const kayoHandBonus = (st.ai.archetypeId === 'kayo' && !discarded.isNonAttackAction && !discarded.isAttackReaction) ? 1 : 0;
      const effectiveDiscardedPower = (discarded.attack || 0) + kayoHandBonus;
      const isSixPlus = effectiveDiscardedPower >= 6;
      st.ai.revealedCards.push({
        card: discarded,
        role: isSixPlus ? `DISCARDED (${effectiveDiscardedPower}⚔️)` : 'DISCARDED',
        badgeColor: isSixPlus ? 'bg-red-600 text-white' : 'bg-slate-600 text-white',
      });
      addLog(
        st,
        `🎲 ${st.ai.name} randomly discards ${discarded.name} (${effectiveDiscardedPower} Power${kayoHandBonus ? ' w/ Kayo +1' : ''})${isSixPlus ? ' — 6+ Power!' : ''}.`,
        'ai',
        discarded,
      );

      if (isSixPlus) {
        st.ai.discardedSixThisTurn = true;
        if (chosen.card.dominateOnSixDiscard) {
          gainedDominateFromSixDiscard = true;
          addLog(st, `💥 ${chosen.card.name}: Discarded 6+ Power → gains Dominate!`, 'ai', chosen.card);
        }
        if (st.ai.archetypeId === 'brute') {
          intimidateTriggers += 1;
          intimidateSources.push(`${st.ai.name} Hero Ability (6+ discard)`);
        }
        if (st.ai.archetypeId === 'kayo' && !st.ai.heroAbilityUsedThisTurn) {
          st.ai.heroAbilityUsedThisTurn = true;
          const prevBuff = st.ai.nextAttackBuff || {
            power: 0,
            goAgain: false,
            dominate: false,
            arrowOnly: false,
            onHit: false,
            bonusDamageOnHit: 0,
            createsBloodrotOnHit: false,
            createsFrailtyOnHit: false,
            createsInertiaOnHit: false,
            onHitDesc: '',
            sources: [],
          };
          prevBuff.power += 1;
          prevBuff.sources.push('Kayo Might');
          st.ai.nextAttackBuff = prevBuff;
          addLog(st, `💪 ${st.ai.name} Hero Ability: First 6+ Power discarded this turn → creates a Might token (+1 Power)!`, 'ai');
        }
        if (chosen.card.powerBonusOnSixDiscard) {
          discardSelfPowerBonus += chosen.card.powerBonusOnSixDiscard;
          extraPowerSources.push(`${chosen.card.name} 6+ discard`);
          addLog(st, `🔥 ${chosen.card.name}: Discarded 6+ Power → gets +${chosen.card.powerBonusOnSixDiscard} Power!`, 'ai');
        }
        if (chosen.card.goAgainOnSixDiscard) {
          gainedGoAgainFromDiscard = true;
          addLog(st, `⚡ ${chosen.card.name}: Discarded 6+ Power → gains Go Again!`, 'ai');
        }
        if (chosen.card.drawOnSixDiscard) {
          drawAICards(st, st.ai.hand.length + 1);
          addLog(st, `${chosen.card.name}: Discarded 6+ Power → ${st.ai.name} draws 1 card!`, 'ai');
        }
        if (chosen.card.banishGYOnSixDiscard && (st.ai.graveyard || []).length > 0) {
          const gySixIdx = st.ai.graveyard.findIndex((c) => (c.attack || 0) >= 6);
          const pickIdx = gySixIdx !== -1 ? gySixIdx : 0;
          const [banishedCard] = st.ai.graveyard.splice(pickIdx, 1);
          if (!st.ai.banished) st.ai.banished = [];
          st.ai.banished.push(banishedCard);
          if ((banishedCard.attack || 0) >= 6) st.ai.banishedSixThisTurn = true;
          addLog(
            st,
            `💀 ${chosen.card.name}: Discarded 6+ Power → banishes ${banishedCard.name} from graveyard${(banishedCard.attack || 0) >= 6 ? ' (6+ Power — Blood Debt silenced!)' : ''}!`,
            'ai',
            banishedCard,
          );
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

    let chargePowerBonus = 0;
    if (chosen.card.canCharge && st.ai.hand.length > 0) {
      let bestChargeIdx = -1;
      let bestChargeScore = -Infinity;
      st.ai.hand.forEach((c, idx) => {
        const isYellow = c.pitch === 2;
        const score =
          (c.solflareGainResourceOnHit ? 50 : 0) +
          (isYellow && chosen.card.bonusPowerIfYellowCharged ? 35 : 0) +
          (isYellow ? 12 : 0) -
          (c.goAgainIfCharged ? 15 : 0) -
          (c.attack || 0);
        if (score > bestChargeScore) {
          bestChargeScore = score;
          bestChargeIdx = idx;
        }
      });
      if (bestChargeIdx !== -1) {
        const [chargedCard] = st.ai.hand.splice(bestChargeIdx, 1);
        if (!st.ai.soul) st.ai.soul = [];
        st.ai.soul.push(chargedCard);
        st.ai.chargedThisTurn = true;
        st.ai.revealedCards.push({
          card: chargedCard,
          role: 'CHARGED TO SOUL',
          badgeColor: 'bg-amber-400 text-slate-950',
        });
        addLog(
          st,
          `☀️ Charge (${chosen.card.name}): ${st.ai.name} puts ${chargedCard.name} into Soul (${st.ai.soul.length} in Soul)!`,
          'ai',
          chargedCard,
        );
        if (chosen.card.bonusPowerIfYellowCharged && chargedCard.pitch === 2) {
          chargePowerBonus += chosen.card.bonusPowerIfYellowCharged;
          extraPowerSources.push('Yellow Charged');
          addLog(
            st,
            `☀️ ${chosen.card.name}: Yellow card charged → +${chosen.card.bonusPowerIfYellowCharged} Power!`,
            'ai',
            chosen.card,
          );
        }
        if (chargedCard.solflareGainResourceOnHit) {
          st.ai.pendingSolflareResource = (st.ai.pendingSolflareResource || 0) + 1;
          addLog(
            st,
            `☀️ Solflare (${chargedCard.name}): Next time ${st.ai.name} hits this turn, gains +1 resource!`,
            'ai',
            chargedCard,
          );
        }
      }
    }

    const nextLink = st.chain.linkNumber + 1;
    const fromArsenal = chosen.source === 'arsenal';
    const rawBuff = !chosen.card.arcane ? st.ai.nextAttackBuff : null;
    const matchesMaxCost = rawBuff && (typeof rawBuff.maxCost !== 'number' || (chosen.card.cost || 0) <= rawBuff.maxCost);
    const attackBuff = matchesMaxCost && (!rawBuff.arrowOnly || isArrowCard(chosen.card)) && (!rawBuff.blueOnly || chosen.card.pitch === 3) ? rawBuff : null;
    if (attackBuff) {
      st.ai.nextAttackBuff = null;
    }

    const rawCardAttack = chosen.card.isBlazingAether
      ? (st.ai.arcaneDealtThisTurn || 0)
      : (chosen.card.attack || 0);
    let zenGearBonus = 0;
    if (st.ai.archetypeId === 'zen' && !chosen.card.arcane) {
      if (chosen.card.isCrouchingTiger && (st.ai.khakkaraTigerBuff || 0) > 0) {
        zenGearBonus += st.ai.khakkaraTigerBuff;
        extraPowerSources.push('Tiger Taming Khakkara');
        st.ai.khakkaraTigerBuff = 0;
      }
      const shuko = (st.ai.equipment || []).find((eq) => eq.name === 'Tiger Stripe Shuko' && !eq.broken);
      if (shuko && rawCardAttack <= 2) {
        st.ai.shukoCountThisTurn = (st.ai.shukoCountThisTurn || 0) + 1;
        if (st.ai.shukoCountThisTurn === 2) {
          zenGearBonus += 1;
          extraPowerSources.push('Tiger Stripe Shuko');
        }
      }
    }

    // Combo, Rupture, Draconic, Earth Banish threshold, Boost & Dread Screamer conditional bonuses
    const comboActive = !!(chosen.card.comboFrom && (st.ai.lastAttackName || '').toLowerCase().includes(chosen.card.comboFrom.toLowerCase()));
    const comboPowerBonus = comboActive && chosen.card.comboPowerBonus ? chosen.card.comboPowerBonus : 0;
    const comboGoAgain = !!(comboActive && chosen.card.comboGoAgain);
    const comboDrawOnHit = !!(comboActive && chosen.card.comboDrawOnHit);
    if (comboActive) {
      extraPowerSources.push(`Combo (${chosen.card.comboFrom})`);
      addLog(st, `🥋 Combo active (${chosen.card.name} after ${st.ai.lastAttackName})!`, 'ai', chosen.card);
    }

    const ruptureBonus = (chosen.card.rupturePowerBonus && nextLink >= 4) ? chosen.card.rupturePowerBonus : 0;
    if (ruptureBonus > 0) {
      extraPowerSources.push('Rupture (Link 4+)');
      addLog(st, `🔥 Rupture (${chosen.card.name} on Link #${nextLink}): +${ruptureBonus} Power!`, 'ai', chosen.card);
    }

    const draconicLinksBefore = st.ai.draconicLinksThisTurn || 0;
    const draconicBonus = (chosen.card.bonusPowerIfDraconicLinksMin && draconicLinksBefore >= chosen.card.bonusPowerIfDraconicLinksMin)
      ? (chosen.card.draconicPowerBonus || 1)
      : 0;

    let earthBanishBonus = 0;
    if (chosen.card.earthBanishThresholdBonus) {
      const banishedEarthCount = (st.ai.banished || []).filter((c) => (c.cardType || '').toLowerCase().includes('earth') || c.isEarth).length;
      if (banishedEarthCount >= 4) {
        earthBanishBonus = chosen.card.earthBanishThresholdBonus;
        extraPowerSources.push('4+ Earth Banished');
      }
    }

    let gainedGoAgainFromBoost = false;
    if (chosen.card.hasBoost && st.ai.deck.length > 0) {
      const boostedCard = st.ai.deck.pop();
      if (!st.ai.banished) st.ai.banished = [];
      st.ai.banished.push(boostedCard);
      st.ai.boostsThisTurn = (st.ai.boostsThisTurn || 0) + 1;
      const isMech = (boostedCard.cardType || '').toLowerCase().includes('mechanologist');
      if (isMech) {
        gainedGoAgainFromBoost = true;
        addLog(st, `⚙️ Boost (${chosen.card.name}): Banishes ${boostedCard.name} (Mechanologist) → gains Go Again! (${st.ai.boostsThisTurn} boost${st.ai.boostsThisTurn === 1 ? '' : 's'} this turn)`, 'ai', boostedCard);
      } else {
        addLog(st, `⚙️ Boost (${chosen.card.name}): Banishes ${boostedCard.name} (non-Mechanologist) → no Go Again (${st.ai.boostsThisTurn} boost${st.ai.boostsThisTurn === 1 ? '' : 's'} this turn).`, 'system', boostedCard);
      }
    }

    let gainedGoAgainFromSixBanish = false;
    let gyBanishPowerBonus = 0;
    if ((chosen.card.goAgainIfSixBanishedFromGY || chosen.card.banishThreeFromGY) && (st.ai.graveyard || []).length >= 3) {
      const gy = st.ai.graveyard;
      const banishedNames = [];
      let banishedSix = false;
      for (let i = 0; i < 3 && gy.length > 0; i++) {
        const randIdx = Math.floor(Math.random() * gy.length);
        const [c] = gy.splice(randIdx, 1);
        if (!st.ai.banished) st.ai.banished = [];
        st.ai.banished.push(c);
        if ((c.attack || 0) >= 6) {
          banishedSix = true;
          st.ai.banishedSixThisTurn = true;
        }
        banishedNames.push(c.name);
      }
      if (banishedSix) {
        if (chosen.card.goAgainIfSixBanishedFromGY) {
          gainedGoAgainFromSixBanish = true;
        }
        if (chosen.card.powerBonusIfSixBanishedFromGY) {
          gyBanishPowerBonus = chosen.card.powerBonusIfSixBanishedFromGY;
          extraPowerSources.push('6+ Banished from GY');
        }
      }
      const payoffMsg = gainedGoAgainFromSixBanish
        ? ' (6+ Power!) → gains Go Again!'
        : gyBanishPowerBonus > 0
          ? ` (6+ Power!) → +${gyBanishPowerBonus} Power!`
          : banishedSix
            ? ' (6+ Power banished — Blood Debt silenced!)'
            : '.';
      addLog(
        st,
        `💀 ${chosen.card.name}: Banishes ${banishedNames.join(', ')} from graveyard${payoffMsg}`,
        'ai',
        chosen.card,
      );
    }

    const baseCardAttack = rawCardAttack;
    const crucibleBonus = chosen.card.arcane ? tryActivateCrucibleBoost(st) : 0;
    const wildfireBonus = chosen.card.arcane ? (st.ai.wildfireBonus || 0) : 0;

    // Oscilio Volzar, the Lightning Rod: activate for 1 resource (0 if controlling a Sigil aura) right before an arcane spell when Lightning cards were played!
    const activeOscilioWep = getActiveWeapon(ARCHETYPES[st.ai.archetypeId], st.format);
    if (
      (st.ai.archetypeId === 'oscilio' || activeOscilioWep?.isVolzarRod) &&
      chosen.card.arcane &&
      !st.ai.weaponUsedThisTurn &&
      (st.ai.lightningCardsPlayedThisTurn || 0) > 0
    ) {
      const hasSigil = Array.isArray(st.ai.activeSigils) && st.ai.activeSigils.length > 0;
      const volzarCost = hasSigil ? 0 : 1;
      const availForVolzar = st.ai.floatingPitch + st.ai.hand.reduce((s, c) => s + (c.pitch || 0), 0);
      if (availForVolzar >= volzarCost) {
        while (st.ai.floatingPitch < volzarCost && st.ai.hand.length > 0) {
          st.ai.hand.sort((a, b) => (b.pitch || 0) - (a.pitch || 0));
          const toPitch = st.ai.hand.shift();
          st.ai.floatingPitch += toPitch.pitch || 0;
          st.ai.pitchZone.push(toPitch);
          if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
          st.ai.pitchedThisTurn.push(toPitch);
          st.ai.revealedCards.push({
            card: toPitch,
            role: `PITCHED (+${toPitch.pitch || 0})`,
            badgeColor: 'bg-amber-500 text-slate-950',
          });
        }
        if (st.ai.floatingPitch >= volzarCost) {
          st.ai.floatingPitch -= volzarCost;
          st.ai.weaponUsedThisTurn = true;
          const volzarBonus = st.ai.lightningCardsPlayedThisTurn || 0;
          st.ai.ampThisTurn = (st.ai.ampThisTurn || 0) + volzarBonus;
          addLog(
            st,
            `⚡ Volzar, the Lightning Rod activated (${volzarCost} resource${hasSigil ? ' — Sigil discount!' : ''}) → Amp ${volzarBonus} (${volzarBonus} Lightning card${volzarBonus === 1 ? '' : 's'} played this turn)!`,
            'ai',
            getActiveWeapon(ARCHETYPES[st.ai.archetypeId], st.format),
          );
        }
      }
    }

    let ampBonus = 0;
    if (chosen.card.arcane && (st.ai.ampThisTurn || 0) > 0) {
      ampBonus = st.ai.ampThisTurn;
      st.ai.ampThisTurn = 0;
      extraPowerSources.push(`Amp +${ampBonus}`);
    }
    let evoCardBonus = 0;
    let terminatorOverpower = false;
    let terminatorOnHitDiscard = false;
    if (chosen.card.bonusPowerPerEvo) {
      evoCardBonus = getAIEvoCount(st) * chosen.card.bonusPowerPerEvo;
      if (evoCardBonus > 0) extraPowerSources.push(`${getAIEvoCount(st)} Evos`);
    }
    if (chosen.card.terminatorTank) {
      const evos = getAIEvoCount(st);
      if (evos >= 1) terminatorOnHitDiscard = true;
      if (evos >= 3) terminatorOverpower = true;
      if (evos >= 4) {
        evoCardBonus += 3;
        extraPowerSources.push('4+ Evos (+3)');
      }
    }
    let chaneConditionalBonus = 0;
    if (chosen.card.bonusPowerIfNonAttackPlayed && st.ai.playedNonAttackThisTurn) {
      chaneConditionalBonus += chosen.card.bonusPowerIfNonAttackPlayed;
      extraPowerSources.push('Non-Attack played');
    }
    if (chosen.card.bonusPowerIfPlayedFromBanished && fromBanished) {
      chaneConditionalBonus += chosen.card.bonusPowerIfPlayedFromBanished;
      extraPowerSources.push('Played from Banished');
    }

    let hundredWindsBonus = 0;
    if (chosen.card.hundredWindsBonus) {
      hundredWindsBonus = st.ai.hundredWindsThisChain || 0;
      if (hundredWindsBonus > 0) extraPowerSources.push(`Hundred Winds (×${hundredWindsBonus})`);
      st.ai.hundredWindsThisChain = (st.ai.hundredWindsThisChain || 0) + 1;
    }
    let goldenSonPower = 0;
    let goldenSonOverpower = false;
    if (chosen.card.goldenSonBonus && st.ai.goldCreatedThisTurn) {
      goldenSonPower = 3;
      goldenSonOverpower = true;
      extraPowerSources.push('Destroyed Gold (+3 & Overpower)');
      addLog(st, `👑 ${chosen.card.name}: ${st.ai.name} destroys a Gold token → +3 Power and OVERPOWER!`, 'ai', chosen.card);
    }
    const hadAimCounter = fromArsenal && (arsenalHasAimCounter || arsenalBonusSources.some((s) => s.includes('Aim')));
    let murkyAimBonus = 0;
    let murkyAimDominate = false;
    if (chosen.card.aimBonusPowerAndDominate && hadAimCounter) {
      murkyAimBonus = 1;
      murkyAimDominate = true;
      extraPowerSources.push('Aim Counter (+1 & Dominate)');
    } else if ((chosen.card.aimBonusPower || 0) > 0 && hadAimCounter) {
      murkyAimBonus = chosen.card.aimBonusPower;
      extraPowerSources.push(`Aim Counter (+${chosen.card.aimBonusPower})`);
    }
    let sixBanishSelfBonus = 0;
    if ((chosen.card.bonusPowerIfSixBanishedThisTurn || 0) > 0 && st.ai.banishedSixThisTurn) {
      sixBanishSelfBonus = chosen.card.bonusPowerIfSixBanishedThisTurn;
      extraPowerSources.push('6+ Banished This Turn');
    }

    const totalExtraCardBonuses = decomposePowerBonus + discardSelfPowerBonus + zenGearBonus + wildfireBonus + ampBonus + evoCardBonus + chaneConditionalBonus + chargePowerBonus + comboPowerBonus + ruptureBonus + draconicBonus + earthBanishBonus + gyBanishPowerBonus + hundredWindsBonus + goldenSonPower + murkyAimBonus + sixBanishSelfBonus;
    const baseAttack = baseCardAttack + arsenalBonusPower + (attackBuff?.power || 0) + totalExtraCardBonuses + crucibleBonus;
    const frailtyCount = (!chosen.card.arcane && fromArsenal) ? (st.ai.tokens?.frailty || 0) : 0;
    const effectivePower = Math.max(0, baseAttack - frailtyCount);
    const actualPenalty = baseAttack - effectivePower;

    st.ai.revealedCards.push({
      card: chosen.card,
      role: fromBanished ? `LINK #${nextLink} BANISHED` : fromArsenal ? `LINK #${nextLink} ARSENAL` : `LINK #${nextLink} ATTACK`,
      badgeColor: fromBanished ? 'bg-purple-500 text-white' : 'bg-red-500 text-white',
    });

    if (chosen.card.element === 'lightning') {
      st.ai.playedLightningThisTurn = true;
      st.ai.lightningCardsPlayedThisTurn = (st.ai.lightningCardsPlayedThisTurn || 0) + 1;
    }

    const gainedGoAgainFromMarked = !!(chosen.card.goAgainIfMarked && st.player.marked);
    const gainedGoAgainFromDaggerHit = !!(chosen.card.goAgainIfHitWithDagger && st.ai.hitWithDaggerThisChain);
    const gainedGoAgainFromCharged = !!(chosen.card.goAgainIfCharged && st.ai.chargedThisTurn);
    const gainedGoAgainFromPlayedRed = !!(chosen.card.goAgainIfPlayedRedThisTurn && st.ai.playedRedThisTurn);
    const gainedGoAgainFromDraconic = !!(chosen.card.goAgainIfDraconicLinksMin && draconicLinksBefore >= chosen.card.goAgainIfDraconicLinksMin);
    const gainedGoAgainFromHighPowerPitch = !!(chosen.card.goAgainIfHighPowerPitched && (st.ai.pitchedThisTurn || []).some((c) => (c.attack || 0) > (chosen.card.attack || 0)));
    const gainedGoAgainFromLightningPitch = !!(chosen.card.goAgainIfLightningPitched && (st.ai.pitchedThisTurn || []).some((c) => c.element === 'lightning'));
    const gainedGoAgainFromInstant = !!(chosen.card.goAgainIfInstantPlayed && st.ai.playedInstantForNextAttack);
    const gainedGoAgainFromCurrentFunnel = !!(chosen.card.goAgainIfLastActionLightning && st.ai.lastActionElement === 'lightning');
    const gainedGoAgainFromNextActionBuff = !!st.ai.nextActionGoAgain;
    if (st.ai.nextActionGoAgain) st.ai.nextActionGoAgain = false;
    if (gainedGoAgainFromCurrentFunnel) {
      st.ai.nextActionGoAgain = true;
      addLog(st, `⚡ Current Funnel: Previous action was Lightning → this and the next action card gain Go Again!`, 'ai', chosen.card);
    }
    if (gainedGoAgainFromInstant) {
      addLog(st, `⚡ ${chosen.card.name}: Instant played → gains Go Again!`, 'ai', chosen.card);
    }
    if (!chosen.card.isInstantCard) {
      st.ai.playedInstantForNextAttack = false;
      st.ai.lastActionElement = chosen.card.element || '';
    }
    let gainedGoAgainFromEmbodiment = false;
    if (
      chosen.card.element === 'lightning' &&
      !chosen.card.arcane &&
      !chosen.card.isNonAttackAction &&
      (st.ai.embodimentOfLightning || 0) > 0
    ) {
      st.ai.embodimentOfLightning -= 1;
      gainedGoAgainFromEmbodiment = true;
      addLog(
        st,
        `⚡ Embodiment of Lightning destroyed → ${chosen.card.name} gains Go Again!`,
        'ai',
        EMBODIMENT_OF_LIGHTNING_TOKEN,
      );
    }
    const gainedGoAgainFromMechropotent = !!(st.ai.singularityAscended && !chosen.card.isNonAttackAction && !chosen.card.arcane);
    const effectiveGoAgain = !!chosen.card.goAgain || gainedGoAgainFromMechropotent || (wasFused && !!chosen.card.fusedGoAgain) || gainedGoAgainFromMarked || gainedGoAgainFromDaggerHit || gainedGoAgainFromCharged || gainedGoAgainFromEmbodiment || gainedGoAgainFromDiscard || gainedGoAgainFromBoost || gainedGoAgainFromSixBanish || gainedGoAgainFromPlayedRed || gainedGoAgainFromDraconic || gainedGoAgainFromHighPowerPitch || gainedGoAgainFromLightningPitch || gainedGoAgainFromInstant || gainedGoAgainFromCurrentFunnel || gainedGoAgainFromNextActionBuff || comboGoAgain || !!attackBuff?.goAgain;
    if (chosen.card.pitch === 1) st.ai.playedRedThisTurn = true;
    if ((chosen.card.cardType || '').toLowerCase().includes('draconic')) {
      st.ai.draconicLinksThisTurn = (st.ai.draconicLinksThisTurn || 0) + 1;
    }
    if (!chosen.card.arcane && !chosen.card.isNonAttackAction) {
      st.ai.lastAttackName = chosen.card.name;
    }
    let quickstrikeBonus = 0;
    if (effectiveGoAgain && chosen.card.quickstrikePowerBonus) {
      quickstrikeBonus = chosen.card.quickstrikePowerBonus;
      extraPowerSources.push('Quickstrike');
      addLog(
        st,
        `⚡ Quickstrike (${chosen.card.name}): Has Go Again → +${quickstrikeBonus} Power!`,
        'ai',
        chosen.card,
      );
    }
    const quickstrikeArcane = effectiveGoAgain && chosen.card.quickstrikeArcane ? chosen.card.quickstrikeArcane : 0;
    if (quickstrikeArcane > 0) {
      addLog(
        st,
        `⚡ Quickstrike (${chosen.card.name}): Has Go Again → deals ${quickstrikeArcane} Arcane damage on attack!`,
        'ai',
        chosen.card,
      );
    }
    if (gainedGoAgainFromMarked) {
      addLog(st, `🎯 ${chosen.card.name} attacks a marked hero → gains Go Again!`, 'ai', MARKED_TOKEN);
    }
    if (gainedGoAgainFromDaggerHit) {
      addLog(st, `🗡️ ${chosen.card.name} gains Go Again (hit with a dagger this combat chain)!`, 'ai', chosen.card);
    }
    if (gainedGoAgainFromCharged) {
      addLog(st, `☀️ ${chosen.card.name} gains Go Again (charged this turn)!`, 'ai', chosen.card);
    }
    const boltDrawOnHit = !!(chosen.card.drawOnHitIfCharged && st.ai.chargedThisTurn) || comboDrawOnHit || !!chosen.card.onHitDraw;
    const effectiveDominate = !!chosen.card.dominate || gainedDominateFromSixDiscard || arsenalDominate || murkyAimDominate || !!attackBuff?.dominate;
    const effectiveOnHit = !!chosen.card.onHit || terminatorOnHitDiscard || boltDrawOnHit || (wasFused && !!chosen.card.fusedOnHit) || !!attackBuff?.onHit;
    let effectiveOnHitDesc = fusionEl
      ? (wasFused ? (chosen.card.fusedOnHitDesc || '') : '')
      : (chosen.card.onHitDesc || '');
    if (terminatorOnHitDiscard) {
      const ttNote = 'Hit (1+ Evos): Discard a card from your hand!';
      effectiveOnHitDesc = effectiveOnHitDesc ? `${effectiveOnHitDesc} | ${ttNote}` : ttNote;
    }
    if (boltDrawOnHit && !chosen.card.onHitDraw) {
      const boltNote = 'Hit (Charged): Draw a card!';
      effectiveOnHitDesc = effectiveOnHitDesc ? `${effectiveOnHitDesc} | ${boltNote}` : boltNote;
    }
    if (attackBuff?.onHitDesc) {
      effectiveOnHitDesc = effectiveOnHitDesc ? `${effectiveOnHitDesc} | ${attackBuff.onHitDesc}` : attackBuff.onHitDesc;
    }

    if (st.ai.archetypeId === 'nuu' && chosen.card.isStealth) {
      const nuuAbilityNote = 'Nuu Hero Ability: When this chain link resolves, banish all action cards defending this!';
      effectiveOnHitDesc = effectiveOnHitDesc ? `${effectiveOnHitDesc} | ${nuuAbilityNote}` : nuuAbilityNote;
    }
    if (st.ai.archetypeId === 'arakni' && chosen.card.contract && !st.ai.heroAbilityUsedThisTurn) {
      st.ai.heroAbilityUsedThisTurn = true;
      const arakniNote = "Huntsman's Tracking: Look at the top card of your deck — Arakni leaves Contract targets on top (or bottoms key blocks)!";
      effectiveOnHitDesc = effectiveOnHitDesc ? `${effectiveOnHitDesc} | ${arakniNote}` : arakniNote;
      addLog(
        st,
        `🕷️ ${st.ai.name} Hero Ability (Huntsman's Tracking): Inspects top card of your deck on ${chosen.card.name} — put it on the bottom if it's a key defense, or leave it on top for Contract!`,
        'ai',
        chosen.card,
      );
    }

    const highOctaneBonusAP = !!(st.ai.highOctaneActive && chosen.card.hasBoost && !chosen.card.arcane);
    if ((isIyslander || st.ai.archetypeId === 'kano') && chosen.card.arcane) {
      st.ai.playedNonAttackThisTurn = true;
    }

    const attackChain = {
      active: true,
      linkNumber: nextLink,
      attacker: 'ai',
      cardName: chosen.card.name,
      cardObj: chosen.card,
      baseAttackPower: baseCardAttack,
      attackPower: effectivePower + quickstrikeBonus,
      frailtyPenalty: actualPenalty,
      fromArsenal,
      arcane: !!chosen.card.arcane,
      goAgain: effectiveGoAgain,
      goAgainFromEffect: effectiveGoAgain,
      goAgainIfArcaneDealt: !!chosen.card.goAgainIfArcaneDealt,
      firstDamageTriggered: false,
      goAgainOnHit: !!chosen.card.goAgainOnHit,
      onHitDraw: boltDrawOnHit,
      reloadOnHit: false,
      highOctaneBonusAP,
      intimidatedPlayer: intimidateTriggers,
      intimidateSources,
      dominate: effectiveDominate,
      overpower: !!chosen.card.overpower || terminatorOverpower || goldenSonOverpower || !!attackBuff?.overpower,
      piercing: (chosen.card.piercing || 0) + (attackBuff?.piercing || 0),
      piercingTriggered: false,
      fusionElement: fusionEl,
      wasFused,
      wasCombo: comboActive,
      baseOnHit: effectiveOnHit,
      baseOnHitDesc: effectiveOnHitDesc,
      onHit: effectiveOnHit,
      onHitDesc: effectiveOnHitDesc,
      bonusDamageOnHit: (attackBuff?.bonusDamageOnHit || 0) + (wasFused ? (chosen.card.fusedBonusDamageOnHit || 0) : 0),
      bonusDamageSource: attackBuff?.bonusDamageSource || (wasFused && chosen.card.fusedBonusDamageOnHit ? chosen.card.name : ''),
      createsRunechantsOnHit: attackBuff?.createsRunechantsOnHit || 0,
      createsFrostbiteOnHit: !!chosen.card.createsFrostbiteOnHit || (wasFused && !!chosen.card.fusedCreatesFrostbite),
      createsBloodrotOnHit: !!chosen.card.createsBloodrotOnHit || !!attackBuff?.createsBloodrotOnHit,
      createsFrailtyOnHit: !!chosen.card.createsFrailtyOnHit || !!attackBuff?.createsFrailtyOnHit,
      createsInertiaOnHit: !!chosen.card.createsInertiaOnHit || !!attackBuff?.createsInertiaOnHit,
      createsDiseaseChoiceOnHit: !!chosen.card.createsDiseaseChoiceOnHit,
      marksOnHit: !!chosen.card.marksOnHit || !!attackBuff?.marksOnHit,
      onHitTokens: { bloodrot: false, frailty: false, inertia: false },
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      aiAttackPhase: 'defend',
      aiAtkReactCards: [],
      aiAtkReactBonus: 0,
      playerAtkReactBonus: 0,
      playerBlockInput: 0,
      playerBlockedWithAttackAction: false,
      playerBlockedWithEquipment: false,
      playerDefReactInput: 0,
      targetAllyId: null,
      targetAllyName: '',
      targetReason: '',
    };

    syncBoltnShotChainState(attackChain);

    const cardHasHeroDisruptionOnHit = !!(
      attackChain.createsFrostbiteOnHit ||
      attackChain.createsBloodrotOnHit ||
      attackChain.createsFrailtyOnHit ||
      attackChain.createsInertiaOnHit ||
      attackChain.createsDiseaseChoiceOnHit ||
      attackChain.bonusDamageOnHit > 0 ||
      chosen.card.clashOnHit ||
      (attackChain.onHit && !chosen.card.returnsToHandOnHit && !attackChain.reloadOnHit)
    );
    const cardTargetChoice = chooseAIAttackTarget(st, {
      attackPower: attackChain.attackPower,
      baseAttackPower: baseCardAttack,
      isWeapon: false,
      arcane: attackChain.arcane,
      goAgain: attackChain.goAgain,
      goAgainOnHit: attackChain.goAgainOnHit,
      highOctaneBonusAP: attackChain.highOctaneBonusAP,
      dominate: attackChain.dominate,
      hasHeroDisruptionOnHit: cardHasHeroDisruptionOnHit,
    });
    if (cardTargetChoice.targetAlly) {
      attackChain.targetAllyId = cardTargetChoice.targetAlly.uid;
      attackChain.targetAllyName = cardTargetChoice.targetAlly.name;
      attackChain.targetReason = cardTargetChoice.reason;
    }

    const powerSources = [...arsenalBonusSources, ...(attackBuff?.sources || []), ...extraPowerSources];
    const totalPowerBuff = arsenalBonusPower + (attackBuff?.power || 0) + totalExtraCardBonuses;
    const buffTag = powerSources.length > 0 ? ` (+${totalPowerBuff} from ${powerSources.join(', ')})` : '';
    const domTag = arsenalDominate ? ' [Dominate — Azalea]' : '';
    const boltnTag = chosen.card.isBoltnShot
      ? (attackChain.attackPower > baseCardAttack
          ? ` [${attackChain.attackPower} > ${baseCardAttack} Base → Go Again & Hit: Reload!]`
          : ` [${attackChain.attackPower} ≤ ${baseCardAttack} Base → No Go Again]`)
      : '';
    const fusionLogTag = fusionEl ? (wasFused ? ' [Fused]' : ' (Unfused)') : '';
    const allyTargetLogTag = cardTargetChoice.targetAlly
      ? ` → 🎯 TARGETS YOUR ALLY ${cardTargetChoice.targetAlly.name} (${cardTargetChoice.targetAlly.life}/${cardTargetChoice.targetAlly.maxLife}❤️ — ${cardTargetChoice.reason})`
      : '';
    addLog(
      st,
      `Chain Link ${nextLink}: ${st.ai.name} plays ${chosen.card.name}${fromBanished ? ' from Banished Zone' : fromArsenal ? ' from Arsenal' : ''} for ${attackChain.attackPower} ${chosen.card.arcane ? 'Arcane' : 'Attack'}${buffTag}${domTag}${boltnTag}${fusionLogTag}${actualPenalty > 0 ? ` (-${actualPenalty} from Frailty)` : ''}${allyTargetLogTag}!`,
      'ai',
      chosen.card,
    );

    const totalBonusArcane = (chosen.card.bonusArcaneOnPlay || 0) + quickstrikeArcane;
    triggerRunechantsOrActivateChain(st, attackChain, totalBonusArcane);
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
  const tekloLevelerLocked = !!(weapon.requiresEvosMin && getAIEvoCount(st) < weapon.requiresEvosMin);
  const isCosmoScroll = !!weapon.isCosmoScroll || weapon.name === 'Cosmo, Scroll of Ancestral Tapestry';
  let cosmoShield = null;
  if (isCosmoScroll) {
    syncAISpectralShieldStats(st);
    const readyShields = (st.ai.spectralShieldList || [])
      .filter((s) => !s.attackedThisTurn)
      .sort((a, b) => (b.counters || 0) - (a.counters || 0));
    cosmoShield = readyShields[0] || null;
  }
  const maxWeaponSwings = (weapon.dualWield ? 2 : 1) + (st.ai.extraWeaponSwingsThisTurn || 0);
  const canSwingWeapon = isCosmoScroll
    ? !!cosmoShield
    : (!st.ai.weaponUsedThisTurn && (st.ai.weaponSwingsThisTurn || 0) < maxWeaponSwings);

  const raydnChargeBonus = weapon.powerIfCharged && st.ai.chargedThisTurn ? weapon.powerIfCharged : 0;
  const starFallLightningBonus = weapon.bonusPowerIfLightningPlayed && st.ai.playedLightningThisTurn ? weapon.bonusPowerIfLightningPlayed : 0;
  const starFallLightningGA = !!(weapon.goAgainIfLightningPlayed && st.ai.playedLightningThisTurn);
  const nebulaNonAtkBonus = weapon.bonusPowerIfNonAttackPlayed && st.ai.playedNonAttackThisTurn ? weapon.bonusPowerIfNonAttackPlayed : 0;
  const kodachiZeroPitchGA = !!(weapon.goAgainIfZeroCostPitched && (st.ai.pitchedThisTurn || []).some((c) => (c.cost || 0) === 0));
  const emberbladeDraconicGA = !!(weapon.goAgainIfDraconicLinksMin && (st.ai.draconicLinksThisTurn || 0) >= weapon.goAgainIfDraconicLinksMin);
  const weaponBanished = !!(weapon.banishAfterAttack && st.ai.hellHammerBanished);
  const weaponHasPositivePower = isCosmoScroll
    ? ((1 + (cosmoShield?.counters || 0) - (st.ai.tokens?.frailty || 0)) > 0)
    : (((weapon.attack || 0) + (weapon.name === 'Dawnblade' ? (st.ai.dawnbladeCounters || 0) : 0) + raydnChargeBonus + starFallLightningBonus + nebulaNonAtkBonus + (weapon.bonusPowerIfPlayedFromBanished && st.ai.playedFromBanishedThisTurn ? weapon.bonusPowerIfPlayedFromBanished : 0) + (st.ai.nextWeaponBuff?.power || 0) - (!weapon.arcane ? (st.ai.tokens?.frailty || 0) : 0)) > 0);
  const effectiveWeaponCost = (st.ai.archetypeId === 'kassai' && st.ai.drewCardThisTurn)
    ? Math.max(0, (weapon.cost || 0) - 1)
    : (weapon.costReductionAtTwoEvos && getAIEvoCount(st) >= 2)
      ? Math.max(0, (weapon.cost || 0) - weapon.costReductionAtTwoEvos)
      : (weapon.cost || 0);

  if (canSwingWeapon && !weapon.isNonAttackWeapon && !weaponBanished && weaponHasPositivePower && !weapon.isArcaneBoost && !weapon.isBow && !waningMoonLocked && !tekloLevelerLocked && totalPitchAvailable >= effectiveWeaponCost) {
    const pitchedNames = [];
    while (st.ai.floatingPitch < effectiveWeaponCost && st.ai.hand.length > 0) {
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
      if (st.ai.archetypeId === 'dromai' && toPitch.pitch === 1) {
        st.ai.ashCount = (st.ai.ashCount || 0) + 1;
        addLog(st, `🐉 ${st.ai.name} Hero Ability: Pitching Red (${toPitch.name}) creates 1 Ash (${st.ai.ashCount} Ash)!`, 'ai');
      }

      st.ai.revealedCards.push({
        card: toPitch,
        role: `PITCHED (+${toPitch.pitch})`,
        badgeColor: 'bg-amber-500 text-slate-950',
      });
    }

    st.ai.floatingPitch -= effectiveWeaponCost;
    if (st.ai.archetypeId === 'kassai' && st.ai.drewCardThisTurn && effectiveWeaponCost < (weapon.cost || 0)) {
      addLog(st, `⚔️ ${st.ai.name} Hero Ability: Drew a card this turn → ${weapon.name} costs 0!`, 'ai');
    }
    st.ai.ap -= 1;
    st.ai.weaponSwingsThisTurn = (st.ai.weaponSwingsThisTurn || 0) + 1;
    if (isCosmoScroll && cosmoShield) {
      cosmoShield.attackedThisTurn = true;
    } else if (st.ai.weaponSwingsThisTurn >= maxWeaponSwings) {
      st.ai.weaponUsedThisTurn = true;
    }

    if (pitchedNames.length > 0) {
      addLog(st, `${st.ai.name} pitches ${pitchedNames.join(', ')} for ${isCosmoScroll ? 'Spectral Shield attack (Cosmo)' : 'weapon'}.`, 'ai');
    }

    const nextLink = st.chain.linkNumber + 1;
    let weaponBonus = 0;
    let weaponBonusNote = '';
    let extraWeaponGoAgain = false;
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
    } else if (weapon.bonusRule === 'auraCreatedThisTurn') {
      if (st.ai.createdAuraThisTurn) {
        weaponBonus = 2;
        weaponBonusNote = ' (+2 from aura created this turn)';
      }
    } else if (weapon.name === 'Romping Club' && st.ai.discardedSixThisTurn) {
      weaponBonus = 1;
      weaponBonusNote = ' (+1 from 6+ power discarded)';
    } else if (weapon.name === 'Mandible Claw' && st.ai.discardedSixThisTurn) {
      extraWeaponGoAgain = true;
      weaponBonusNote = ' (⚡ Go Again — 6+ discarded)';
    } else if (weapon.name === 'Tiger Taming Khakkara') {
      st.ai.khakkaraTigerBuff = (st.ai.khakkaraTigerBuff || 0) + 1;
    } else if (weapon.name === 'Dawnblade' && (st.ai.dawnbladeCounters || 0) > 0) {
      weaponBonus += st.ai.dawnbladeCounters;
      weaponBonusNote = ` (+${st.ai.dawnbladeCounters} Dawnblade counter${st.ai.dawnbladeCounters === 1 ? '' : 's'})`;
    } else if (isCosmoScroll && cosmoShield) {
      const shieldCounters = cosmoShield.counters || 0;
      if (shieldCounters > 0) {
        weaponBonus += shieldCounters;
        extraWeaponGoAgain = true;
        weaponBonusNote = ` (Ward 1 + ${shieldCounters} counter${shieldCounters === 1 ? '' : 's'} — ⚡ Go Again)`;
      } else {
        weaponBonusNote = ` (Ward 1)`;
      }
    }

    const weaponBuff = st.ai.nextWeaponBuff;
    if (weaponBuff) {
      if (!weaponBuff.allWeaponsThisTurn || st.ai.weaponSwingsThisTurn >= maxWeaponSwings) {
        st.ai.nextWeaponBuff = null;
      }
      if (weaponBuff.power) {
        weaponBonus += weaponBuff.power;
        weaponBonusNote += ` (+${weaponBuff.power} from ${weaponBuff.sources.join(', ')})`;
      }
    }

    if (raydnChargeBonus > 0) {
      weaponBonus += raydnChargeBonus;
      weaponBonusNote += ` (+${raydnChargeBonus} from Charge)`;
    }
    if (starFallLightningBonus > 0) {
      weaponBonus += starFallLightningBonus;
      weaponBonusNote += ` (+${starFallLightningBonus} Lightning)`;
    }
    if (starFallLightningGA) {
      extraWeaponGoAgain = true;
    }
    if (nebulaNonAtkBonus > 0) {
      weaponBonus += nebulaNonAtkBonus;
      weaponBonusNote += ` (+${nebulaNonAtkBonus} Non-Attack played)`;
    }
    if (kodachiZeroPitchGA) {
      extraWeaponGoAgain = true;
      weaponBonusNote += ' (⚡ Go Again — 0-cost pitched)';
    }
    if (emberbladeDraconicGA) {
      extraWeaponGoAgain = true;
      weaponBonusNote += ' (⚡ Go Again — 2+ Draconic links)';
    }
    if (weapon.requiresEvosMin || weapon.bonusPowerAtFourEvos || weapon.goAgainAtThreeEvos) {
      const evoCount = getAIEvoCount(st);
      if (weapon.bonusPowerAtFourEvos && evoCount >= 4) {
        weaponBonus += weapon.bonusPowerAtFourEvos;
        weaponBonusNote += ` (+${weapon.bonusPowerAtFourEvos} from 4 Evos)`;
      }
      if (weapon.goAgainAtThreeEvos && evoCount >= 3) {
        extraWeaponGoAgain = true;
        weaponBonusNote += ` (⚡ Go Again — ${evoCount} Evos!)`;
      }
    }
    const galaxxiBonusPower =
      weapon.bonusPowerIfPlayedFromBanished && st.ai.playedFromBanishedThisTurn
        ? weapon.bonusPowerIfPlayedFromBanished
        : 0;
    if (galaxxiBonusPower > 0) {
      weaponBonus += galaxxiBonusPower;
      weaponBonusNote += ` (+${galaxxiBonusPower} Power — played from Banished!)`;
    }
    const galaxxiBonusArcane = 0;
    const weaponArcaneOnHit =
      (weapon.arcaneOnHit || 0) > 0 && st.ai.playedFromBanishedThisTurn
        ? weapon.arcaneOnHit
        : 0;
    if (weapon.banishAfterAttack) {
      st.ai.hellHammerBanished = true;
      if (weapon.bloodDebt) {
        if (!st.ai.banished) st.ai.banished = [];
        st.ai.banished.push({ ...weapon, uid: `banished_${weapon.name.toLowerCase().replace(/\s+/g, '_')}` });
        addLog(st, `🩸 ${weapon.name} is banished after attacking (Blood Debt active in Banished Zone)!`, 'ai', weapon);
      }
    }

    const baseWeaponAttack = isCosmoScroll ? 1 : weapon.attack;
    const basePlusBonus = baseWeaponAttack + weaponBonus;
    const frailtyCount = !weapon.arcane ? (st.ai.tokens?.frailty || 0) : 0;
    const effectiveWeaponPower = Math.max(0, basePlusBonus - frailtyCount);
    const actualPenalty = basePlusBonus - effectiveWeaponPower;

    const saberTag = weapon.dualWield ? ` #${st.ai.weaponSwingsThisTurn}` : '';
    const displayWeaponObj = isCosmoScroll
      ? {
          ...SPECTRAL_SHIELD_TOKEN,
          cost: weapon.cost,
          attack: basePlusBonus,
          cardType: 'Illusionist Token • Aura Weapon (Cosmo)',
          text: `${SPECTRAL_SHIELD_TOKEN.text} Attacking via Cosmo, Scroll of Ancestral Tapestry (Base Power = Ward 1${cosmoShield?.counters ? `, +${cosmoShield.counters} counter${cosmoShield.counters === 1 ? '' : 's'}, Go Again` : ''}).`,
        }
      : weapon;
    const displayWeaponName = isCosmoScroll
      ? `Spectral Shield (Cosmo)`
      : `${weapon.name}${saberTag}`;

    st.ai.revealedCards.push({
      card: displayWeaponObj,
      role: isCosmoScroll ? `LINK #${nextLink} AURA ATK` : `LINK #${nextLink} WEAPON${saberTag}`,
      badgeColor: isCosmoScroll ? 'bg-cyan-500 text-slate-950' : 'bg-orange-500 text-white',
    });

    const weaponOnHitDesc = weaponBuff?.onHitDesc
      ? (displayWeaponObj.text ? `${displayWeaponObj.text} | ${weaponBuff.onHitDesc}` : weaponBuff.onHitDesc)
      : displayWeaponObj.text;

    const weaponChain = {
      active: true,
      linkNumber: nextLink,
      attacker: 'ai',
      cardName: displayWeaponName,
      cardObj: displayWeaponObj,
      baseAttackPower: baseWeaponAttack,
      attackPower: effectiveWeaponPower,
      frailtyPenalty: actualPenalty,
      fromArsenal: false,
      arcane: !!weapon.arcane,
      goAgain: !!weapon.goAgain || !!weaponBuff?.goAgain || extraWeaponGoAgain,
      goAgainOnHit: !!weaponBuff?.onHitGoAgain,
      onHitDraw: !!weaponBuff?.onHitDraw,
      dominate: false,
      overpower: false,
      piercing: (weapon.piercing || 0) + (weaponBuff?.piercing || 0),
      piercingTriggered: false,
      arcaneOnHit: weaponArcaneOnHit,
      onHit: !!weapon.onHit || weaponArcaneOnHit > 0 || !!weaponBuff?.onHitGoAgain || !!weaponBuff?.onHitDraw,
      onHitDesc: weaponArcaneOnHit > 0
        ? `Hit: Deal ${weaponArcaneOnHit} Arcane damage!${weaponOnHitDesc ? ` | ${weaponOnHitDesc}` : ''}`
        : weaponOnHitDesc,
      onHitTokens: { bloodrot: false, frailty: false, inertia: false },
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      aiAttackPhase: 'defend',
      aiAtkReactCards: [],
      aiAtkReactBonus: 0,
      playerAtkReactBonus: 0,
      playerBlockInput: 0,
      playerBlockedWithAttackAction: false,
      playerBlockedWithEquipment: false,
      playerDefReactInput: 0,
      targetAllyId: null,
      targetAllyName: '',
      targetReason: '',
    };

    const weaponHasSelfOnlyOnHit =
      weapon.name === 'Nebula Blade' ||
      weapon.name === 'Beckoning Mistblade' ||
      weaponChain.onHitDraw;
    const weaponTargetChoice = chooseAIAttackTarget(st, {
      attackPower: weaponChain.attackPower,
      baseAttackPower: weapon.attack || 0,
      isWeapon: true,
      arcane: weaponChain.arcane,
      goAgain: weaponChain.goAgain,
      goAgainOnHit: weaponChain.goAgainOnHit,
      highOctaneBonusAP: false,
      dominate: false,
      hasHeroDisruptionOnHit: !!(weapon.onHit && !weaponHasSelfOnlyOnHit),
    });
    if (weaponTargetChoice.targetAlly) {
      weaponChain.targetAllyId = weaponTargetChoice.targetAlly.uid;
      weaponChain.targetAllyName = weaponTargetChoice.targetAlly.name;
      weaponChain.targetReason = weaponTargetChoice.reason;
    }

    const weaponAllyLogTag = weaponTargetChoice.targetAlly
      ? ` → 🎯 TARGETS YOUR ALLY ${weaponTargetChoice.targetAlly.name} (${weaponTargetChoice.targetAlly.life}/${weaponTargetChoice.targetAlly.maxLife}❤️ — ${weaponTargetChoice.reason})`
      : '';

    addLog(
      st,
      `Chain Link ${nextLink}: ${st.ai.name} attacks with ${displayWeaponName} for ${effectiveWeaponPower}${weaponBonusNote}${actualPenalty > 0 ? ` (-${actualPenalty} from Frailty)` : ''}${weaponAllyLogTag}!`,
      'ai',
      displayWeaponObj,
    );

    triggerRunechantsOrActivateChain(st, weaponChain, galaxxiBonusArcane);
    return;
  }

  finishAITurn(st);
}

export function setPlayerBlockInput(val) {
  state.chain.playerBlockInput = Math.max(0, val);
  if (state.chain.playerBlockInput === 0) {
    state.chain.playerBlockedWithAttackAction = false;
    state.chain.playerBlockedWithEquipment = false;
  }
  renderChainArea();
}

export function adjustPlayerBlockInput(delta) {
  state.chain.playerBlockInput = Math.max(0, state.chain.playerBlockInput + delta);
  if (state.chain.playerBlockInput === 0) {
    state.chain.playerBlockedWithAttackAction = false;
    state.chain.playerBlockedWithEquipment = false;
  }
  renderChainArea();
}

export function togglePlayerBlockedWithAttackAction() {
  if (!state?.chain?.active || state.chain.attacker !== 'ai' || state.chain.arcane) return;
  if ((state.chain.playerBlockInput || 0) <= 0) return;
  state.chain.playerBlockedWithAttackAction = !state.chain.playerBlockedWithAttackAction;
  renderChainArea();
}

export function togglePlayerBlockedWithEquipment() {
  if (!state?.chain?.active || state.chain.attacker !== 'ai' || state.chain.arcane) return;
  if ((state.chain.playerBlockInput || 0) <= 0) return;
  state.chain.playerBlockedWithEquipment = !state.chain.playerBlockedWithEquipment;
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

  // Cintari Saber: Gets +1 Power while defended by an attack action card!
  if (
    st.chain.cardObj?.name === 'Cintari Saber' &&
    !st.chain.targetAllyId &&
    (st.chain.playerBlockInput || 0) > 0 &&
    st.chain.playerBlockedWithAttackAction
  ) {
    st.chain.attackPower += 1;
    addLog(st, `⚔️ Cintari Saber: Defended by an Attack Action card → gets +1 Power (${st.chain.attackPower} total)!`, 'ai');
  }

  // Uzuri Hero Ability: Attack Reaction — Swap active Stealth attack with a cost ≤ 2 attack action from hand (e.g. Death Touch)!
  let usedUzuriSwap = false;
  if (
    st.ai.archetypeId === 'uzuri' &&
    !st.ai.heroAbilityUsedThisTurn &&
    st.chain.cardObj?.isStealth &&
    !st.chain.goAgain
  ) {
    const swapIdx = st.ai.hand.reduce((best, c, i) => {
      if (c.isNonAttackAction || c.isAttackReaction || c.isBlockOnly || (c.cost || 0) > 2) return best;
      const gain = (c.attack || 0) - (st.chain.attackPower || 0) + (c.cantPlayFromHand ? 3 : 0) + (c.contract ? 2 : 0);
      if (gain <= 0) return best;
      if (best === -1) return i;
      const bestC = st.ai.hand[best];
      const bestScore = (bestC.attack || 0) + (bestC.cantPlayFromHand ? 3 : 0) + (bestC.contract ? 2 : 0);
      const curScore = (c.attack || 0) + (c.cantPlayFromHand ? 3 : 0) + (c.contract ? 2 : 0);
      return curScore > bestScore ? i : best;
    }, -1);
    if (swapIdx !== -1) {
      const [swapIn] = st.ai.hand.splice(swapIdx, 1);
      const oldStealth = st.chain.cardObj;
      st.ai.deck.unshift(oldStealth);
      st.ai.heroAbilityUsedThisTurn = true;
      usedUzuriSwap = true;
      const existingBuff = Math.max(0, (st.chain.attackPower || 0) - (st.chain.baseAttackPower || 0));
      st.chain.cardName = swapIn.name;
      st.chain.cardObj = swapIn;
      st.chain.baseAttackPower = swapIn.attack || 0;
      st.chain.attackPower = (swapIn.attack || 0) + existingBuff;
      st.chain.onHit = !!swapIn.onHit;
      st.chain.onHitDesc = swapIn.onHitDesc || '';
      st.chain.goAgainOnHit = !!swapIn.goAgainOnHit;
      st.chain.onHitDraw = !!swapIn.onHitDraw;
      st.chain.dominate = !!swapIn.dominate;
      st.chain.overpower = !!swapIn.overpower;
      st.chain.piercing = swapIn.piercing || 0;
      st.chain.marksOnHit = !!swapIn.marksOnHit;
      st.chain.createsBloodrotOnHit = !!swapIn.createsBloodrotOnHit;
      st.chain.createsFrailtyOnHit = !!swapIn.createsFrailtyOnHit;
      st.chain.createsInertiaOnHit = !!swapIn.createsInertiaOnHit;
      st.chain.createsDiseaseChoiceOnHit = !!swapIn.createsDiseaseChoiceOnHit;
      st.ai.revealedCards.push({
        card: swapIn,
        role: 'UZURI SWAP (🗡️)',
        badgeColor: 'bg-purple-500 text-white',
      });
      addLog(
        st,
        `🗡️ ${st.ai.name} Hero Ability (Switchblade): Puts ${oldStealth.name} on bottom of deck and swaps in ${swapIn.name} (${st.chain.attackPower}⚔️)!`,
        'ai',
        swapIn,
      );
    }
  }

  // Piercing N (CR 8.3.20): If defended by an equipment card, this attack gets +N Power!
  if (
    (st.chain.piercing || 0) > 0 &&
    !st.chain.arcane &&
    !st.chain.targetAllyId &&
    (st.chain.playerBlockInput || 0) > 0 &&
    st.chain.playerBlockedWithEquipment &&
    !st.chain.piercingTriggered
  ) {
    st.chain.attackPower += st.chain.piercing;
    st.chain.piercingTriggered = true;
    addLog(
      st,
      `🗡️ Piercing ${st.chain.piercing}: Defended by Equipment → ${st.chain.cardName} gets +${st.chain.piercing} Power (${st.chain.attackPower} total)!`,
      'ai',
    );
  }

  // Ser Boltyn Hero Static Ability: If you've charged this turn, attacks get +1 Power while defended by an attack action card!
  if (
    st.ai.archetypeId === 'boltyn' &&
    st.ai.chargedThisTurn &&
    !st.chain.arcane &&
    !st.chain.targetAllyId &&
    (st.chain.playerBlockInput || 0) > 0 &&
    st.chain.playerBlockedWithAttackAction
  ) {
    st.chain.attackPower += 1;
    addLog(
      st,
      `☀️ Ser Boltyn Hero Ability: Charged this turn & defended by an Attack Action card → ${st.chain.cardName} gets +1 Power (${st.chain.attackPower} total)!`,
      'ai',
    );
  }

  // Ser Boltyn Hero Ability: Attack Reaction — Banish a card from Soul: Target attack with power > base gets Go Again!
  let usedBoltynSoulGA = false;
  const tryBoltynSoulGoAgain = () => {
    if (
      st.ai.archetypeId === 'boltyn' &&
      !st.chain.goAgain &&
      !st.chain.arcane &&
      (st.ai.soul?.length || 0) > 0 &&
      st.chain.attackPower > (st.chain.baseAttackPower ?? (st.chain.cardObj?.attack ?? 0))
    ) {
      const hasFollowUp =
        st.ai.hand.length > 0 ||
        !!st.ai.arsenal ||
        (!st.ai.weaponUsedThisTurn && st.ai.chargedThisTurn);
      if (hasFollowUp) {
        const banishedFromSoul = st.ai.soul.pop();
        if (!st.ai.banished) st.ai.banished = [];
        st.ai.banished.push(banishedFromSoul);
        st.chain.goAgain = true;
        usedBoltynSoulGA = true;
        addLog(
          st,
          `☀️ Reaction Step (Ser Boltyn): Banishes ${banishedFromSoul.name} from Soul → ${st.chain.cardName} (${st.chain.attackPower} > ${st.chain.baseAttackPower ?? 0} base) gains Go Again! (${st.ai.soul.length} left in Soul)`,
          'ai',
          banishedFromSoul,
        );
        return true;
      }
    }
    return false;
  };
  tryBoltynSoulGoAgain();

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
    if (!usedBoltnBoots && !usedBoltynSoulGA && !usedUzuriSwap) {
      addLog(st, `Reaction Step: ${st.ai.name} passes Attack Reaction.`, 'system');
    }
    return;
  }

  // Prefer highest reactBonus first
  reactCandidates.sort((a, b) => (b.card.reactBonus ?? 3) - (a.card.reactBonus ?? 3));

  let chosen = null;
  const baseAttackPower = st.chain.baseAttackPower ?? (st.chain.cardObj?.attack ?? 0);
  const isWeaponChain = !!(st.chain.cardObj && (st.chain.cardObj.cardType || '').toLowerCase().includes('weapon'));
  const targetAlly = st.chain.targetAllyId
    ? (st.player.allies || []).find((a) => a.uid === st.chain.targetAllyId)
    : null;

  for (const cand of reactCandidates) {
    if (cand.card.requiresBasePowerMax != null && (isWeaponChain || baseAttackPower > cand.card.requiresBasePowerMax)) {
      continue;
    }
    const targetCost = st.chain.cardObj?.cost ?? 0;
    if (cand.card.requiresTargetCostMax != null && !isWeaponChain && targetCost > cand.card.requiresTargetCostMax) {
      continue;
    }
    if (cand.card.requiresTargetCostMin != null) {
      const ct = (st.chain.cardObj?.cardType || '').toLowerCase();
      const isClubOrHammer = ct.includes('club') || ct.includes('hammer');
      if (!isClubOrHammer && (isWeaponChain || targetCost < cand.card.requiresTargetCostMin)) {
        continue;
      }
    }
    if (cand.card.requiresReprise && (st.chain.playerBlockInput || 0) <= 0) {
      continue;
    }
    const otherHandCards = st.ai.hand.filter((_, i) => !(cand.source === 'hand' && i === cand.index));
    const maxAvailPitch = st.ai.floatingPitch + otherHandCards.reduce((sum, c) => sum + c.pitch, 0);
    const bonus = cand.card.reactBonus ?? 3;

    if (st.chain.targetAllyId) {
      // When targeting an ally, only spend an Attack Reaction if it turns a non-lethal hit into a clean kill!
      const securesAllyKill =
        !!targetAlly &&
        st.chain.attackPower < targetAlly.life &&
        (st.chain.attackPower + bonus) >= targetAlly.life;
      if (maxAvailPitch >= cand.card.cost && securesAllyKill) {
        chosen = cand;
        break;
      }
      continue;
    }

    const wouldDealDamage = (st.chain.attackPower + bonus) > st.chain.playerBlockInput;
    const usefulGoAgainReact =
      !!cand.card.grantsGoAgain &&
      !st.chain.goAgain &&
      (isWeaponChain || otherHandCards.length > 0 || !!st.ai.arsenal);
    if (maxAvailPitch >= cand.card.cost && (wouldDealDamage || usefulGoAgainReact)) {
      chosen = cand;
      break;
    }
  }

  if (!chosen) {
    if (!usedBoltnBoots && !usedBoltynSoulGA && !usedUzuriSwap) {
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
    if (!st.ai.pitchedThisTurn) st.ai.pitchedThisTurn = [];
    st.ai.pitchedThisTurn.push(toPitch);
    pitchedNames.push(`${toPitch.name} (+${toPitch.pitch})`);
    if (st.ai.archetypeId === 'dromai' && toPitch.pitch === 1) {
      st.ai.ashCount = (st.ai.ashCount || 0) + 1;
      addLog(st, `🐉 ${st.ai.name} Hero Ability: Pitching Red (${toPitch.name}) creates 1 Ash (${st.ai.ashCount} Ash)!`, 'ai');
    }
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

  const bonus = chosen.card.reactBonus ?? 3;
  st.chain.attackPower += bonus;
  st.chain.aiAtkReactBonus = (st.chain.aiAtkReactBonus || 0) + bonus;
  if (!st.chain.aiAtkReactCards) st.chain.aiAtkReactCards = [];
  st.chain.aiAtkReactCards.push(chosen.card);
  syncBoltnShotChainState(st.chain);

  if (chosen.card.dominate) st.chain.dominate = true;
  if (chosen.card.grantsGoAgain) st.chain.goAgain = true;
  if (chosen.card.grantsGoAgainOnHit && !isWeaponChain) st.chain.goAgainOnHit = true;
  if (chosen.card.nextWeaponPowerBonus) {
    const prevWep = st.ai.nextWeaponBuff || { power: 0, goAgain: false, allWeaponsThisTurn: false, onHitGoAgain: false, onHitDraw: false, onHitDesc: '', sources: [] };
    prevWep.power += chosen.card.nextWeaponPowerBonus;
    prevWep.sources.push(chosen.card.name);
    st.ai.nextWeaponBuff = prevWep;
  }
  if (chosen.card.repriseDraw && (st.chain.playerBlockInput || 0) > 0) {
    drawAICards(st, st.ai.hand.length + 1);
    st.ai.drewCardThisTurn = true;
    if (chosen.card.repriseBottomAfterDraw && st.ai.hand.length > 0) {
      const bottomed = st.ai.hand.pop();
      st.ai.deck.unshift(bottomed);
      addLog(st, `🃏 Reprise (${chosen.card.name}): ${st.ai.name} draws 1 card and puts a card on bottom of deck!`, 'ai', chosen.card);
    } else {
      addLog(st, `🃏 Reprise (${chosen.card.name}): ${st.ai.name} draws 1 card!`, 'ai', chosen.card);
    }
  }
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

  // If the Attack Reaction pumped Boltyn's attack above base Power, allow Soul banish for Go Again now!
  tryBoltynSoulGoAgain();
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
      const pending = state.ai.pendingChainAttack;
      if (netDamage > 0) {
        if (pending.goAgainIfArcaneDealt) {
          pending.goAgain = true;
          pending.goAgainFromEffect = true;
          addLog(state, `⚡ ${pending.cardName}: Arcane damage dealt → gains Go Again!`, 'ai', pending.cardObj);
        }
        if (pending.cardObj?.createsEmbodimentOfLightningOnHit && !pending.firstDamageTriggered) {
          pending.firstDamageTriggered = true;
          state.ai.embodimentOfLightning = (state.ai.embodimentOfLightning || 0) + 1;
          state.ai.revealedCards.push({
            card: EMBODIMENT_OF_LIGHTNING_TOKEN,
            role: 'TOKEN CREATED',
            badgeColor: 'bg-sky-400 text-slate-950',
          });
          addLog(
            state,
            `⚡ ${pending.cardName} dealt damage → ${state.ai.name} creates an Embodiment of Lightning token (${state.ai.embodimentOfLightning} active)!`,
            'ai',
            EMBODIMENT_OF_LIGHTNING_TOKEN,
          );
        }
        if (pending.cardObj?.createsLightningFlowOnHit && !pending.firstDamageTriggered) {
          pending.firstDamageTriggered = true;
          state.ai.lightningFlow = (state.ai.lightningFlow || 0) + 1;
          state.ai.revealedCards.push({
            card: LIGHTNING_FLOW_TOKEN,
            role: 'TOKEN CREATED',
            badgeColor: 'bg-cyan-400 text-slate-950',
          });
          addLog(
            state,
            `⚡ ${pending.cardName} dealt damage → ${state.ai.name} creates a Lightning Flow token (${state.ai.lightningFlow} active)!`,
            'ai',
            LIGHTNING_FLOW_TOKEN,
          );
        }
      }
      state.ai.pendingChainAttack = null;
      activateChainWithAllyCheck(state, pending);
      renderAll();
      return;
    }

    state.chain.active = false;
    executeNextAIStep(state);
    renderAll();
    return;
  }

  let returnedToHand = false;

  // ALLY-TARGETED ATTACK RESOLUTION (CR 8.2.8)
  if (state.chain.targetAllyId) {
    const prevented = state.chain.playerBlockInput;
    const allyDamage = Math.max(0, state.chain.attackPower - prevented);
    const allyIdx = (state.player.allies || []).findIndex((a) => a.uid === state.chain.targetAllyId);
    const targetAlly = allyIdx !== -1 ? state.player.allies[allyIdx] : null;

    if (!targetAlly) {
      addLog(
        state,
        `🎯 Target ally ${state.chain.targetAllyName || 'Ally'} is no longer in the arena — ${state.chain.cardName} resolves without damaging your Hero.`,
        'system',
      );
    } else if (allyDamage > 0) {
      targetAlly.life = Math.max(0, targetAlly.life - allyDamage);
      const prevNote = prevented > 0 ? ` (${prevented} prevented)` : '';
      if (targetAlly.life <= 0) {
        state.player.allies.splice(allyIdx, 1);
        addLog(
          state,
          `💥 ${state.chain.cardName} deals ${allyDamage} damage${prevNote} to your ally ${targetAlly.name} — ${targetAlly.name} is DESTROYED!`,
          'ai',
        );
      } else {
        addLog(
          state,
          `🎯 ${state.chain.cardName} deals ${allyDamage} damage${prevNote} to your ally ${targetAlly.name} (${targetAlly.life}/${targetAlly.maxLife}❤️ remaining — heals at End Phase if it survives).`,
          'ai',
        );
      }

      // Generic "When this hits" attacker rewards still trigger on hitting an ally; Hero-only afflictions do NOT!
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
        state.ai.drewCardThisTurn = true;
        addLog(state, `🃏 ${state.chain.cardName} hit → ${state.ai.name} draws 1 card!`, 'ai');
      }
      if ((state.chain.createsRunechantsOnHit || 0) > 0) {
        createAIRunechants(state, state.chain.createsRunechantsOnHit, `${state.chain.cardName} On-Hit`);
      }
      if ((state.ai.archetypeId === 'runeblade' || state.ai.archetypeId === 'florian') && state.chain.cardName === 'Nebula Blade') {
        createAIRunechants(state, 1, 'Nebula Blade On-Hit');
      }
      if (state.ai.archetypeId === 'nuu' && state.chain.cardName === 'Beckoning Mistblade') {
        const prevBuff = state.ai.nextAttackBuff || {
          power: 0,
          goAgain: false,
          dominate: false,
          arrowOnly: false,
          onHit: false,
          bonusDamageOnHit: 0,
          createsBloodrotOnHit: false,
          createsFrailtyOnHit: false,
          createsInertiaOnHit: false,
          onHitDesc: '',
          sources: [],
        };
        prevBuff.power += 1;
        prevBuff.goAgain = true;
        prevBuff.blueOnly = true;
        prevBuff.sources.push('Beckoning Mistblade');
        state.ai.nextAttackBuff = prevBuff;
        addLog(state, `🗡️ Beckoning Mistblade hit → ${state.ai.name}'s next blue/Stealth attack gets +1 Power and Go Again!`, 'ai');
      }
    } else {
      addLog(
        state,
        `🛡️ You prevented all ${state.chain.attackPower} damage from ${state.chain.cardName} to your ally ${targetAlly.name}!`,
        'player',
      );
    }

    const isWeaponAtk = !!(state.chain.cardObj && (state.chain.cardObj.cardType || '').toLowerCase().includes('weapon'));
    if (state.chain.cardObj && !returnedToHand && !isWeaponAtk && !state.chain.arcane && !state.chain.isInstantInterrupt) {
      if (!state.ai.graveyard) state.ai.graveyard = [];
      state.ai.graveyard.push(state.chain.cardObj);
    }

    if (state.chain.goAgain) {
      state.ai.ap += 1;
      addLog(state, `${state.chain.cardName} had Go Again → AI gains +1 AP.`, 'ai');
    } else if (state.chain.goAgainOnHit && allyDamage > 0 && targetAlly) {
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
    return;
  }

  if (netDamage > 0) {
    state.player.life = Math.max(0, state.player.life - netDamage);
    if ((state.chain.cardObj?.cardType || '').toLowerCase().includes('dagger')) {
      state.ai.hitWithDaggerThisChain = true;
    }
    const wasPlayerMarked = !!state.player.marked;
    if (wasPlayerMarked) {
      if (state.chain.marksOnHit) {
        addLog(state, `🎯 Hit clears Marked, then ${state.chain.cardName} re-marks your hero (you remain Marked)!`, 'ai', MARKED_TOKEN);
      } else {
        setHeroMarked(state, 'player', false, `hit by ${state.chain.cardName}`);
      }
    } else if (state.chain.marksOnHit) {
      setHeroMarked(state, 'player', true, `${state.chain.cardName} On-Hit`);
      if (state.activeTurn === 'ai') {
        if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
        state.ai.turnHitTriggers.push(
          `🎯 MARKED (${state.chain.cardName} Hit): Your hero is now Marked until hit by an opponent source!`,
        );
      }
    }
    if (state.chain.arcane) {
      state.ai.arcaneDealtThisTurn = (state.ai.arcaneDealtThisTurn || 0) + netDamage;
      if (state.chain.cardObj?.isAetherWildfire) {
        state.ai.wildfireBonus = (state.ai.wildfireBonus || 0) + netDamage;
        addLog(
          state,
          `🔥 Aether Wildfire charges the aether: subsequent arcane spells this turn deal +${state.ai.wildfireBonus} bonus Arcane damage!`,
          'ai',
        );
      }
      if (state.chain.cardObj?.aetherFlareAmp) {
        state.ai.ampThisTurn = (state.ai.ampThisTurn || 0) + netDamage;
        addLog(
          state,
          `🔥 ${state.chain.cardName} dealt ${netDamage} Arcane damage → next Arcane spell this turn deals +${netDamage} bonus Arcane damage (+${state.ai.ampThisTurn} Amp)!`,
          'ai',
          state.chain.cardObj,
        );
      }
    }
    addLog(
      state,
      `You ${state.chain.arcane ? 'prevented' : 'blocked'} ${totalDef} and took ${netDamage} ${state.chain.arcane ? 'Arcane ' : ''}damage (${state.player.life} HP left).${state.chain.onHit ? ` Trigger: ${state.chain.onHitDesc}` : ''}`,
      'ai',
    );
    if ((state.chain.bonusDamageOnHit || 0) > 0) {
      const boomDmg = state.chain.bonusDamageOnHit;
      const dmgSource = state.chain.bonusDamageSource || state.chain.cardName;
      state.player.life = Math.max(0, state.player.life - boomDmg);
      addLog(
        state,
        `💥 ${dmgSource} deals ${boomDmg} extra damage on hit (${state.player.life} HP left)!`,
        'ai',
      );
    }
    if ((state.chain.createsRunechantsOnHit || 0) > 0) {
      createAIRunechants(state, state.chain.createsRunechantsOnHit, `${state.chain.cardName} On-Hit`);
    }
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
    if (state.chain.createsFrailtyOnHit) {
      createPlayerFrailty(state, 1, `${state.chain.cardName} On-Hit`);
      if (state.activeTurn === 'ai') {
        if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
        state.ai.turnHitTriggers.push(
          `🦴 FRAILTY CREATED (${state.chain.cardName} Hit): Create a Frailty token under YOUR control (-1 Power on Arsenal & Weapon attacks)!`,
        );
      }
    }
    if (state.chain.createsInertiaOnHit) {
      createPlayerInertia(state, 1, `${state.chain.cardName} On-Hit`);
      if (state.activeTurn === 'ai') {
        if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
        state.ai.turnHitTriggers.push(
          `🌀 INERTIA CREATED (${state.chain.cardName} Hit): Create an Inertia token under YOUR control (End Phase: put all cards from hand & Arsenal on bottom of deck)!`,
        );
      }
    }
    if (state.chain.createsDiseaseChoiceOnHit) {
      const chosenKey = chooseAIDiseaseTokenForPlayer(state);
      if (chosenKey === 'bloodrot') {
        createPlayerBloodrot(state, 1, `${state.chain.cardName} On-Hit`);
        if (state.activeTurn === 'ai') {
          if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
          state.ai.turnHitTriggers.push(
            `🩸 BLOODROT POX CHOSEN (${state.chain.cardName} Hit): Create a Bloodrot Pox token under YOUR control (End Phase: pay 3 resources or take 2 damage)!`,
          );
        }
      } else if (chosenKey === 'frailty') {
        createPlayerFrailty(state, 1, `${state.chain.cardName} On-Hit`);
        if (state.activeTurn === 'ai') {
          if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
          state.ai.turnHitTriggers.push(
            `🦴 FRAILTY CHOSEN (${state.chain.cardName} Hit): Create a Frailty token under YOUR control (-1 Power on Arsenal & Weapon attacks)!`,
          );
        }
      } else {
        createPlayerInertia(state, 1, `${state.chain.cardName} On-Hit`);
        if (state.activeTurn === 'ai') {
          if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
          state.ai.turnHitTriggers.push(
            `🌀 INERTIA CHOSEN (${state.chain.cardName} Hit): Create an Inertia token under YOUR control (End Phase: put all cards from hand & Arsenal on bottom of deck)!`,
          );
        }
      }
    }
    if (state.chain.cardObj?.clashOnHit) {
      performVictorClash(state, `${state.chain.cardName} Hit`);
    }
    const isHitWeaponCheck = !!(state.chain.cardObj && (state.chain.cardObj.cardType || '').toLowerCase().includes('weapon'));
    if (state.chain.onHit && !state.chain.createsFrostbiteOnHit && !state.chain.cardObj?.contract) {
      if (!state.ai.turnHitTriggers) state.ai.turnHitTriggers = [];
      const hadPummel = !isHitWeaponCheck && (state.chain.aiAtkReactCards || []).some((c) => c.name.toLowerCase().includes('pummel'));
      const isCrushEffect = /^crush\b/i.test(state.chain.onHitDesc || '');
      const crushMet = !isCrushEffect || netDamage >= 4;
      const createdDiseaseOnHit = !!(state.chain.createsBloodrotOnHit || state.chain.createsFrailtyOnHit || state.chain.createsInertiaOnHit || state.chain.createsDiseaseChoiceOnHit);
      if (hadPummel) {
        const pummelMsg = '🪦 Pummel Hit! Discard 1 card from YOUR hand!';
        state.ai.turnHitTriggers.push(pummelMsg);
        addLog(state, pummelMsg, 'ai');
      } else if (!createdDiseaseOnHit && state.chain.onHitDesc && crushMet) {
        if (state.activeTurn === 'ai') {
          state.ai.turnHitTriggers.push(`⚠️ On-Hit (${state.chain.cardName}): ${state.chain.onHitDesc}`);
        } else {
          addLog(state, `⚠️ On-Hit (${state.chain.cardName}): ${state.chain.onHitDesc}`, 'ai');
        }
      } else if (createdDiseaseOnHit && !state.chain.cardObj?.createsBloodrotOnHit && !state.chain.cardObj?.createsFrailtyOnHit && !state.chain.cardObj?.createsInertiaOnHit && !state.chain.cardObj?.createsDiseaseChoiceOnHit && state.chain.cardObj?.onHitDesc) {
        // e.g. Lace buff on an arrow with its own separate On-Hit: record the arrow's own On-Hit too!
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
      state.ai.drewCardThisTurn = true;
      addLog(state, `🃏 ${state.chain.cardName} hit → ${state.ai.name} draws 1 card!`, 'ai');
    }
    // Katsu Hero Ability: First time an attack action card hits each turn, discard a 0-cost card to tutor a Combo card!
    const isHitWeapon = !!(state.chain.cardObj && (state.chain.cardObj.cardType || '').toLowerCase().includes('weapon'));
    if (state.ai.archetypeId === 'ninja' && !isHitWeapon && !state.chain.arcane && !state.ai.heroAbilityUsedThisTurn) {
      const zeroIdx = state.ai.hand.findIndex((c) => (c.cost || 0) === 0 && !c.comboFrom);
      const comboDeckIdx = state.ai.deck.findIndex((c) => c.comboFrom && (state.chain.cardName || '').toLowerCase().includes(c.comboFrom.toLowerCase()));
      const fallbackComboIdx = comboDeckIdx !== -1 ? comboDeckIdx : state.ai.deck.findIndex((c) => !!c.comboFrom);
      if (zeroIdx !== -1 && fallbackComboIdx !== -1) {
        state.ai.heroAbilityUsedThisTurn = true;
        const [discardedZero] = state.ai.hand.splice(zeroIdx, 1);
        if (!state.ai.graveyard) state.ai.graveyard = [];
        state.ai.graveyard.push(discardedZero);
        const [tutoredCombo] = state.ai.deck.splice(fallbackComboIdx, 1);
        state.ai.hand.push(tutoredCombo);
        addLog(
          state,
          `🥷 ${state.ai.name} Hero Ability: Discards 0-cost ${discardedZero.name} on hit → tutors ${tutoredCombo.name} ready to play this turn!`,
          'ai',
          tutoredCombo,
        );
      }
    }
    // Dorinthea Hero Ability ("attack an additional time with weapon") & Dawnblade (+1 counter on 2nd hit!)
    if (state.ai.archetypeId === 'warrior' && isHitWeapon) {
      state.ai.dawnbladeHitsThisTurn = (state.ai.dawnbladeHitsThisTurn || 0) + 1;
      if (!state.ai.heroAbilityUsedThisTurn) {
        state.ai.heroAbilityUsedThisTurn = true;
        state.ai.extraWeaponSwingsThisTurn = (state.ai.extraWeaponSwingsThisTurn || 0) + 1;
        state.ai.weaponUsedThisTurn = false;
        addLog(state, `⚔️ ${state.ai.name} Hero Ability: ${state.chain.cardName} hit → may attack an additional time with ${state.chain.cardName} this turn!`, 'ai');
      }
      if (state.chain.cardName.includes('Dawnblade') && state.ai.dawnbladeHitsThisTurn === 2) {
        state.ai.dawnbladeCounters = (state.ai.dawnbladeCounters || 0) + 1;
        addLog(state, `⚔️ Dawnblade hit for the 2nd time this turn → gains a +1 Power counter (+${state.ai.dawnbladeCounters} total)!`, 'ai');
      }
    }
    // Prism Heralds: Go into Prism's Soul when they hit!
    if (state.ai.archetypeId === 'prism' && state.chain.cardObj && (state.chain.cardName || '').includes('Herald')) {
      if (!state.ai.soul) state.ai.soul = [];
      state.ai.soul.push(state.chain.cardObj);
      returnedToHand = true;
      addLog(state, `✨ ${state.chain.cardName} hit → enters ${state.ai.name}'s Soul (${state.ai.soul.length} in Soul)!`, 'ai', state.chain.cardObj);
    }
    // Dash Combustible Courier: On hit, next attack gets +3 Power!
    if (state.chain.cardObj?.combustibleCourierBuff) {
      const buffAmt = state.chain.cardObj.combustibleCourierBuff;
      const prev = state.ai.nextAttackBuff || {
        power: 0, goAgain: false, dominate: false, arrowOnly: false, onHit: false,
        bonusDamageOnHit: 0, createsBloodrotOnHit: false, createsFrailtyOnHit: false, createsInertiaOnHit: false,
        onHitDesc: '', sources: [],
      };
      prev.power += buffAmt;
      prev.sources.push(state.chain.cardName);
      state.ai.nextAttackBuff = prev;
      addLog(state, `⚙️ ${state.chain.cardName} hit → ${state.ai.name}'s next attack this turn gets +${buffAmt} Power!`, 'ai');
    }
    // Zen Tiger Swipe: Combo hit spawns a Crouching Tiger in hand!
    if (state.chain.cardObj?.spawnsTigerOnComboHit && state.chain.wasCombo) {
      const tigerTpl = {
        name: 'Crouching Tiger', cost: 0, attack: 0, block: 0, pitch: 0, goAgain: true, isCrouchingTiger: true,
        art: 'slash_red', rarity: 'T', cardType: 'Ninja Action • Attack',
        img: 'https://storage.googleapis.com/fabmaster/cardfaces/2024-MST/EN/MST188.png', text: 'Go again.',
      };
      state.ai.hand.push({ uid: `tiger_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ...tigerTpl });
      addLog(state, `🐯 ${state.chain.cardName} Combo Hit → creates a Crouching Tiger in ${state.ai.name}'s hand!`, 'ai', tigerTpl);
    }
    if ((state.ai.pendingSolflareResource || 0) > 0) {
      const gain = state.ai.pendingSolflareResource;
      state.ai.pendingSolflareResource = 0;
      state.ai.floatingPitch = (state.ai.floatingPitch || 0) + gain;
      addLog(
        state,
        `☀️ Solflare (Banneret of Vigor) hit → ${state.ai.name} gains +${gain} resource (${state.ai.floatingPitch} floating)!`,
        'ai',
      );
    }
    if ((state.chain.cardObj?.createsSpectralShieldsOnHit || 0) > 0) {
      createAISpectralShields(state, state.chain.cardObj.createsSpectralShieldsOnHit, `${state.chain.cardName} On-Hit`);
    }
    if ((state.chain.cardObj?.createsEmbodimentOnHit || 0) > 0) {
      createAIEmbodimentOfEarth(state, state.chain.cardObj.createsEmbodimentOnHit, `${state.chain.cardName} On-Hit`);
    }
    if (state.chain.cardObj?.createsEmbodimentOfLightningOnHit && !state.chain.firstDamageTriggered) {
      state.chain.firstDamageTriggered = true;
      state.ai.embodimentOfLightning = (state.ai.embodimentOfLightning || 0) + 1;
      state.ai.revealedCards.push({
        card: EMBODIMENT_OF_LIGHTNING_TOKEN,
        role: 'TOKEN CREATED',
        badgeColor: 'bg-sky-400 text-slate-950',
      });
      addLog(
        state,
        `⚡ ${state.chain.cardName} hit → ${state.ai.name} creates an Embodiment of Lightning token (${state.ai.embodimentOfLightning} active)!`,
        'ai',
        EMBODIMENT_OF_LIGHTNING_TOKEN,
      );
    }
    if (state.chain.cardObj?.createsLightningFlowOnHit && !state.chain.firstDamageTriggered) {
      state.chain.firstDamageTriggered = true;
      state.ai.lightningFlow = (state.ai.lightningFlow || 0) + 1;
      state.ai.revealedCards.push({
        card: LIGHTNING_FLOW_TOKEN,
        role: 'TOKEN CREATED',
        badgeColor: 'bg-cyan-400 text-slate-950',
      });
      addLog(
        state,
        `⚡ ${state.chain.cardName} hit → ${state.ai.name} creates a Lightning Flow token (${state.ai.lightningFlow} active)!`,
        'ai',
        LIGHTNING_FLOW_TOKEN,
      );
    }
    if (state.ai.archetypeId === 'runeblade' || state.ai.archetypeId === 'florian') {
      if (state.chain.cardName === 'Nebula Blade') {
        createAIRunechants(state, 1, 'Nebula Blade On-Hit');
      } else if (state.chain.cardName === 'Runic Reclamation (Red)') {
        createAIRunechants(state, 1, 'Runic Reclamation On-Hit');
      }
    }
    if (state.chain.arcane && state.chain.cardObj?.surgeEffect && netDamage > Math.max(0, state.chain.baseAttackPower || 0)) {
      const surge = state.chain.cardObj.surgeEffect;
      if (surge === 'draw') {
        drawAICards(state, state.ai.hand.length + 1);
        addLog(state, `⚡ Surge (${state.chain.cardName}): Dealt ${netDamage} (> ${state.chain.baseAttackPower}) Arcane damage → ${state.ai.name} draws 1 card!`, 'ai', state.chain.cardObj);
      } else if (surge === 'gainAP') {
        state.ai.ap += 1;
        addLog(state, `⚡ Surge (${state.chain.cardName}): Dealt ${netDamage} (> ${state.chain.baseAttackPower}) Arcane damage → ${state.ai.name} gains +1 AP!`, 'ai', state.chain.cardObj);
      } else if (surge === 'gainResources2') {
        state.ai.floatingPitch = (state.ai.floatingPitch || 0) + 2;
        addLog(state, `⚡ Surge (${state.chain.cardName}): Dealt ${netDamage} (> ${state.chain.baseAttackPower}) Arcane damage → ${state.ai.name} gains +2 resources!`, 'ai', state.chain.cardObj);
      } else if (surge === 'destroyAura') {
        addLog(state, `⚡ Surge (${state.chain.cardName}): Dealt ${netDamage} (> ${state.chain.baseAttackPower}) Arcane damage → Destroy an aura permanent you control!`, 'ai', state.chain.cardObj);
      } else if (surge === 'returnSigil') {
        const gy = state.ai.graveyard || [];
        const sigilIdx = gy.findIndex((c) => (c?.name || '').toLowerCase().includes('sigil'));
        if (sigilIdx !== -1) {
          const [sigil] = gy.splice(sigilIdx, 1);
          state.ai.hand.push(sigil);
          addLog(state, `⚡ Surge (${state.chain.cardName}): Dealt ${netDamage} (> ${state.chain.baseAttackPower}) Arcane damage → returns ${sigil.name} from graveyard to hand!`, 'ai', sigil);
        } else {
          addLog(state, `⚡ Surge (${state.chain.cardName}): Dealt ${netDamage} (> ${state.chain.baseAttackPower}) Arcane damage (no Sigil aura in graveyard to return).`, 'ai', state.chain.cardObj);
        }
      } else if (surge === 'bonusArcane1' || surge === 'bonusArcane2') {
        const extraDmg = surge === 'bonusArcane2' ? 2 : 1;
        state.player.life = Math.max(0, state.player.life - extraDmg);
        state.ai.arcaneDealtThisTurn = (state.ai.arcaneDealtThisTurn || 0) + extraDmg;
        addLog(state, `⚡ Surge (${state.chain.cardName}): Deals +${extraDmg} bonus Surge Arcane damage! (Your Life: ${state.player.life})`, 'ai', state.chain.cardObj);
      }
    }
    if (state.ai.archetypeId === 'nuu' && state.chain.cardName === 'Beckoning Mistblade') {
      const prevBuff = state.ai.nextAttackBuff || {
        power: 0,
        goAgain: false,
        dominate: false,
        arrowOnly: false,
        onHit: false,
        bonusDamageOnHit: 0,
        createsBloodrotOnHit: false,
        createsFrailtyOnHit: false,
        createsInertiaOnHit: false,
        onHitDesc: '',
        sources: [],
      };
      prevBuff.power += 1;
      prevBuff.goAgain = true;
      prevBuff.blueOnly = true;
      prevBuff.sources.push('Beckoning Mistblade');
      state.ai.nextAttackBuff = prevBuff;
      addLog(state, `🗡️ Beckoning Mistblade hit → ${state.ai.name}'s next blue attack gets +1 Power and Go Again!`, 'ai');
    }
  } else if (!state.chain.isPureDisruptionSpell) {
    addLog(state, `You completely ${state.chain.arcane ? 'prevented' : 'blocked'} ${state.chain.cardName} (${totalDef} def vs ${state.chain.attackPower} ${state.chain.arcane ? 'arcane' : 'atk'})!`, 'player');
  }

  const isWeaponAttack = !!(state.chain.cardObj && (state.chain.cardObj.cardType || '').toLowerCase().includes('weapon'));
  if (state.chain.cardObj && !returnedToHand && !isWeaponAttack && !state.chain.isRunechantTrigger && !state.chain.isInstantInterrupt) {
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
    const reactGrant = (state.chain.aiAtkReactCards || []).find((c) => c.grantsGoAgainOnHit);
    const sourceTag = reactGrant ? ` (${reactGrant.name})` : '';
    addLog(state, `${state.chain.cardName} hit and gained Go Again${sourceTag} → AI gains +1 AP.`, 'ai');
  } else if (isWeaponAttack && netDamage > 0 && !state.gameOver) {
    const bolters = (state.ai.equipment || []).find((eq) => eq.name === 'Refraction Bolters' && !eq.broken);
    const hasFollowUp = state.ai.hand.length > 0 || !!state.ai.arsenal || ((state.ai.weaponSwingsThisTurn || 0) < (1 + (state.ai.extraWeaponSwingsThisTurn || 0)));
    if (bolters && hasFollowUp) {
      bolters.broken = true;
      bolters.block = 0;
      state.ai.ap += 1;
      addLog(
        state,
        `⚡ Refraction Bolters destroyed on ${state.chain.cardName} hit → weapon gains Go Again (+1 AP)!`,
        'ai',
        bolters,
      );
    }
  }

  if (state.chain.highOctaneBonusAP) {
    state.ai.ap += 1;
    addLog(state, `⚡ High Octane triggers on Boost → AI gains +1 bonus AP!`, 'ai');
  }

  const hitContract = netDamage > 0 ? (state.chain.cardObj?.contract || null) : null;
  const hitContractCardName = state.chain.cardName;
  const hitContractCardObj = hitContract && state.chain.cardObj ? cloneState(state.chain.cardObj) : null;
  const hitArcaneTrigger = netDamage > 0 ? (state.chain.arcaneOnHit || 0) : 0;
  const hitArcaneSourceName = state.chain.cardName;
  const hitArcaneSourceObj = hitArcaneTrigger > 0 && state.chain.cardObj ? cloneState(state.chain.cardObj) : null;
  const hitLinkNumber = state.chain.linkNumber;

  state.chain.active = false;
  checkVictoryCondition();

  if (!state.gameOver && hitArcaneTrigger > 0) {
    state.chain = {
      active: true,
      linkNumber: hitLinkNumber,
      attacker: 'ai',
      cardName: `${hitArcaneSourceName} (On-Hit Arcane)`,
      cardObj: hitArcaneSourceObj,
      attackPower: hitArcaneTrigger,
      frailtyPenalty: 0,
      fromArsenal: false,
      arcane: true,
      isRunechantTrigger: true,
      goAgain: false,
      goAgainOnHit: false,
      dominate: false,
      overpower: false,
      piercing: 0,
      piercingBonus: 0,
      piercingTriggered: false,
      aiDefendedWithEquipment: false,
      onHit: false,
      onHitDesc: `On-Hit trigger from ${hitArcaneSourceName}: Resolve Arcane Barrier against ${hitArcaneTrigger} Arcane damage.`,
      onHitTokens: { bloodrot: false, frailty: false, inertia: false },
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      aiAttackPhase: 'defend',
      aiAtkReactCards: [],
      aiAtkReactBonus: 0,
      playerAtkReactBonus: 0,
      playerBlockInput: 0,
      playerBlockedWithAttackAction: false,
      playerBlockedWithEquipment: false,
      playerDefReactInput: 0,
      targetAllyId: null,
      targetAllyName: '',
      targetReason: '',
    };
    addLog(
      state,
      `✨ ${hitArcaneSourceName} On-Hit triggers for ${hitArcaneTrigger} Arcane damage!`,
      'ai',
      hitArcaneSourceObj,
    );
    renderAll();
    return;
  }

  if (!state.gameOver && hitContract) {
    state.pendingContract = {
      cardName: hitContractCardName,
      cardObj: hitContractCardObj,
      propertyLabel: hitContract.propertyLabel || 'matching card',
      banishInstruction: hitContract.banishInstruction || 'Banish the top card of your deck.',
      question: hitContract.question || 'Did the banished card match the Contract condition?',
      maxSilver: hitContract.maxSilver || 1,
    };
    addLog(
      state,
      `📜 Contract triggered (${hitContractCardName}): ${hitContract.banishInstruction} Answer whether it matched "${hitContract.propertyLabel}" to resolve Silver.`,
      'ai',
      hitContractCardObj,
    );
    renderAll();
    return;
  }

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

  // Beginning of AI End Phase: Enigma Hero Ability (Instant — Pay 3), return Intimidated cards, then resolve Disease Tokens
  tryActivateEnigmaHeroAbility(st, summary);

  if (st.ai.intimidated && st.ai.intimidated.length > 0) {
    const ic = st.ai.intimidated.length;
    returnIntimidatedCards(st);
    summary.push(`😱 ${ic} Intimidated card${ic === 1 ? '' : 's'} returned to ${st.ai.name}'s hand.`);
  }

  const healedMsg = healPlayerAlliesEndPhase(st);
  if (healedMsg) {
    summary.push(healedMsg);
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
        const wardRes = applyAISpectralShieldWard(st, 2, 'Bloodrot Pox');
        if (wardRes.remainingDamage > 0) {
          st.ai.life = Math.max(0, st.ai.life - wardRes.remainingDamage);
          const wardTag = wardRes.prevented > 0 ? ` (Ward prevented ${wardRes.prevented})` : '';
          summary.push(`🩸 Bloodrot Pox dealt ${wardRes.remainingDamage} damage${wardTag} to ${st.ai.name} (${st.ai.life} HP left).`);
          addLog(
            st,
            `🩸 Bloodrot Pox triggers! Destroyed — ${st.ai.name} takes ${wardRes.remainingDamage} damage${wardTag} (${st.ai.life} HP left)!`,
            'player',
            DISEASE_TOKENS.bloodrot,
          );
          checkVictoryCondition();
          if (st.gameOver) return;
        } else {
          summary.push(`🛡️ Bloodrot Pox destroyed — Spectral Shield Ward prevented all 2 damage!`);
        }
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
  st.ai.arsenalHasAimCounter = false;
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
    } else if (st.ai.archetypeId === 'ranger' || st.ai.archetypeId === 'riptide' || st.ai.archetypeId === 'lexi') {
      // Azalea / Riptide prioritizes stashing their highest-impact Arrow (or non-Blue action) face-down into Arsenal!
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
      const arsenalOnlyIdx = st.ai.hand.findIndex((c) => c.cantPlayFromHand);
      if (arsenalOnlyIdx !== -1) {
        st.ai.arsenal = st.ai.hand.splice(arsenalOnlyIdx, 1)[0];
      } else {
        st.ai.arsenal = st.ai.hand.pop();
      }
    }
    clearAIArsenalModifiers(st);
    summary.push(`📥 ${st.ai.name} placed a card face-down into Arsenal.`);
    addLog(st, `${st.ai.name} places a card face-down into Arsenal.`, 'ai');
  }

  drawAICards(st, st.ai.intellect + (st.ai.tempIntellectBonus || 0));
  st.ai.tempIntellectBonus = 0;
  st.ai.floatingPitch = 0;
  st.ai.ap = 1;
  st.ai.weaponSwingsThisTurn = 0;
  st.ai.hitWithDaggerThisChain = false;
  st.ai.chargedThisTurn = false;
  st.ai.pendingSolflareResource = 0;
  st.ai.playedLightningThisTurn = false;
  st.ai.boostsThisTurn = 0;
  st.ai.draconicLinksThisTurn = 0;
  st.ai.playedRedThisTurn = false;
  st.ai.lastAttackName = '';
  st.ai.extraWeaponSwingsThisTurn = 0;
  st.ai.playedFromBanishedThisTurn = false;
  st.ai.ampThisTurn = 0;
  st.ai.lightningCardsPlayedThisTurn = 0;
  st.ai.lastActionElement = '';
  st.ai.nextActionGoAgain = false;
  st.ai.playedInstantForNextAttack = false;

  if (st.ai.archetypeId === 'warrior') {
    if (!st.ai.dawnbladeHitsThisTurn && (st.ai.dawnbladeCounters || 0) > 0) {
      addLog(st, `⚔️ End Phase: Dawnblade did not hit this turn — removes ${st.ai.dawnbladeCounters} +1 Power counter${st.ai.dawnbladeCounters === 1 ? '' : 's'}.`, 'system');
      st.ai.dawnbladeCounters = 0;
    }
    st.ai.dawnbladeHitsThisTurn = 0;
  }
  st.ai.hundredWindsThisChain = 0;
  st.ai.drewCardThisTurn = false;

  if ((st.ai.archetypeId === 'chane' || st.ai.archetypeId === 'levia') && Array.isArray(st.ai.banished) && !st.gameOver) {
    const bloodDebtCount = st.ai.banished.filter((c) => c && c.bloodDebt).length;
    if (bloodDebtCount > 0) {
      if (st.ai.archetypeId === 'levia' && st.ai.banishedSixThisTurn) {
        summary.push(`🩸 Levia Hero Ability: 6+ Power card banished this turn — Blood Debt (${bloodDebtCount}) is silenced!`);
        addLog(st, `🩸 ${st.ai.name} Hero Ability: 6+ Power card banished this turn — ${bloodDebtCount} Blood Debt silenced!`, 'ai');
      } else {
        st.ai.life = Math.max(0, st.ai.life - bloodDebtCount);
        summary.push(`🩸 Blood Debt: ${st.ai.name} loses ${bloodDebtCount} life (${bloodDebtCount} Blood Debt card${bloodDebtCount === 1 ? '' : 's'} in Banished Zone).`);
        addLog(
          st,
          `🩸 End Phase (Blood Debt): ${st.ai.name} loses ${bloodDebtCount} life from ${bloodDebtCount} Blood Debt card${bloodDebtCount === 1 ? '' : 's'} remaining in Banished Zone (${st.ai.life}❤️)!`,
          'player',
          SOUL_SHACKLE_TOKEN,
        );
        checkVictoryCondition();
      }
    }
  }
  st.ai.banishedSixThisTurn = false;
  if ((st.ai.embodimentOfLightning || 0) > 0) {
    st.ai.embodimentOfLightning = 0;
  }
  st.ai.createdAuraThisTurn = false;
  if (Array.isArray(st.ai.spectralShieldList)) {
    st.ai.spectralShieldList.forEach((s) => { s.attackedThisTurn = false; });
  }
  st.ai.playedNonAttackThisTurn = false;
  st.ai.arcaneDealtThisTurn = 0;
  st.ai.wildfireBonus = 0;
  st.ai.goldCreatedThisTurn = false;
  st.ai.khakkaraTigerBuff = 0;
  st.ai.shukoCountThisTurn = 0;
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

  const healedAlliesMsg = healPlayerAlliesEndPhase(st);
  if (healedAlliesMsg) {
    summary.push(healedAlliesMsg);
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
  if (state.player.allies) {
    state.player.allies.forEach((ally) => {
      ally.attackedThisTurn = false;
    });
  }
  state.ai.floatingPitch = 0;
  state.ai.weaponUsedThisTurn = false;
  state.ai.weaponSwingsThisTurn = 0;
  state.ai.playedNonAttackThisTurn = false;
  state.ai.arcaneDealtThisTurn = 0;
  state.ai.wildfireBonus = 0;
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
