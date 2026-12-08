import ARCHETYPES from './data/heroes.json';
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
      arsenal: null,
      floatingPitch: 0,
      ap: 1,
      weaponUsedThisTurn: false,
      equipment: cloneState(arch.equipment),
      revealedCards: [],
    },
    attackForm: {
      power: 4,
      arcane: false,
      goAgain: false,
      dominate: false,
      overpower: false,
      onHit: false,
    },
    chain: {
      active: false,
      linkNumber: 0,
      attacker: null,
      cardName: '',
      cardObj: null,
      attackPower: 0,
      arcane: false,
      goAgain: false,
      goAgainOnHit: false,
      dominate: false,
      overpower: false,
      onHit: false,
      onHitDesc: '',
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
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

export function declarePlayerAttack() {
  if (state.activeTurn !== 'player' || state.gameOver) return;
  saveUndoSnapshot();

  const { power, arcane, goAgain, dominate, overpower, onHit } = state.attackForm;
  const nextLink = state.chain.linkNumber + 1;

  if (state.player.ap > 0) {
    state.player.ap -= 1;
  }

  state.ai.revealedCards = [];
  const blockResult = computeAIBlocks(state, { power, arcane, goAgain, dominate, overpower, onHit });

  state.chain = {
    active: true,
    linkNumber: nextLink,
    attacker: 'player',
    cardName: arcane ? `Arcane Spell (${power})` : `Physical Attack (${power})`,
    cardObj: null,
    attackPower: power,
    arcane,
    goAgain,
    goAgainOnHit: false,
    dominate,
    overpower,
    onHit,
    onHitDesc: onHit ? 'Dangerous On-Hit Trigger' : '',
    aiBlockedTotal: blockResult.totalBlock,
    aiBlockBreakdown: blockResult.breakdown,
    awaitingPlayerConfirm: true,
    playerBlockInput: 0,
    playerDefReactInput: 0,
  };

  const tags = [
    arcane ? 'Arcane' : null,
    goAgain ? 'Go Again' : null,
    dominate ? 'Dominate' : null,
    overpower ? 'Overpower' : null,
    onHit ? 'On-Hit' : null,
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

export function resolvePlayerAttackChainLink() {
  if (!state.chain.active || state.chain.attacker !== 'player') return;
  saveUndoSnapshot();

  const netDamage = Math.max(0, state.chain.attackPower - state.chain.aiBlockedTotal);
  if (netDamage > 0) {
    state.ai.life = Math.max(0, state.ai.life - netDamage);
    addLog(
      state,
      `Hit! ${state.ai.name} takes ${netDamage} damage (${state.ai.life} HP left).${state.chain.onHit ? ' Resolve your On-Hit effect!' : ''}`,
      'player',
    );
  } else {
    addLog(state, `${state.ai.name} fully blocked your attack (0 damage).`, 'system');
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
    candidates.push({ source: 'hand', index: idx, card });
  });
  if (st.ai.arsenal) {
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
    st.ai.revealedCards.push({
      card: chosen.card,
      role: `LINK #${nextLink} ATTACK`,
      badgeColor: 'bg-red-500 text-white',
    });

    st.chain = {
      active: true,
      linkNumber: nextLink,
      attacker: 'ai',
      cardName: chosen.card.name,
      cardObj: chosen.card,
      attackPower: chosen.card.attack,
      arcane: !!chosen.card.arcane,
      goAgain: !!chosen.card.goAgain,
      goAgainOnHit: !!chosen.card.goAgainOnHit,
      dominate: !!chosen.card.dominate,
      overpower: !!chosen.card.overpower,
      onHit: !!chosen.card.onHit,
      onHitDesc: chosen.card.onHitDesc || chosen.card.text || '',
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      playerBlockInput: 0,
      playerDefReactInput: 0,
    };

    addLog(
      st,
      `Chain Link ${nextLink}: ${st.ai.name} plays ${chosen.card.name} for ${chosen.card.attack} ${chosen.card.arcane ? 'Arcane' : 'Attack'}!`,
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
      attackPower: weapon.attack,
      arcane: !!weapon.arcane,
      goAgain: !!weapon.goAgain,
      goAgainOnHit: false,
      dominate: false,
      overpower: false,
      onHit: !!weapon.onHit,
      onHitDesc: weapon.text,
      aiBlockedTotal: 0,
      aiBlockBreakdown: [],
      awaitingPlayerConfirm: false,
      playerBlockInput: 0,
      playerDefReactInput: 0,
    };

    addLog(st, `Chain Link ${nextLink}: ${st.ai.name} attacks with ${weapon.name} for ${weapon.attack}!`, 'ai', weapon);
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

  addLog(st, `--- Turn ${st.turnNumber}: Your Turn ---`, 'player');
}
