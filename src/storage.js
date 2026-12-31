import ARCHETYPES from './data/heroes.json';
import { PLAYER_HEROES } from './data/playerHeroes.js';
import { cloneState, historyStack, setupConfig, state } from './state.js';

export const AUTOSAVE_STORAGE_KEY = 'pitch_and_parry_autosave_v1';
export const MANUAL_SAVES_STORAGE_KEY = 'pitch_and_parry_saves_v1';
export const SAVE_SCHEMA_VERSION = 1;

const MAX_MANUAL_SAVES = 25;
const AUTOSAVE_HISTORY_LIMIT = 5;
const MANUAL_SAVE_HISTORY_LIMIT = 3;

let autosaveSuspended = false;

export function withAutosaveSuspended(fn) {
  const prev = autosaveSuspended;
  autosaveSuspended = true;
  try {
    return fn();
  } finally {
    autosaveSuspended = prev;
  }
}

export function getSavePhaseLabel(st) {
  if (!st) return 'Unknown';
  if (st.gameOver) {
    return st.winner === 'player' ? 'Victory' : 'Defeat';
  }
  if (st.pendingInstantArcane) {
    return 'Instant Arcane on Stack';
  }
  if (st.awaitingPlayerTurnStart) {
    return 'Ready for Your Turn';
  }
  if (st.awaitingAITurnStart) {
    return 'Your End Phase';
  }
  if (st.chain?.active && st.chain?.isInstantInterrupt) {
    return 'AI Instant Response';
  }
  if (st.activeTurn === 'player') {
    return st.chain?.active ? `Your Turn (Link #${st.chain.linkNumber || 1})` : 'Your Turn';
  }
  if (st.chain?.active) {
    return st.chain.aiAttackPhase === 'reaction' ? 'AI Turn (Reaction Step)' : 'AI Turn (Defend Step)';
  }
  return 'AI Turn';
}

export function buildSaveSummary(st) {
  return {
    format: st.format === 'cc' ? 'cc' : 'sage',
    turnNumber: Number.isFinite(st.turnNumber) ? st.turnNumber : 1,
    isTurnZero: !!st.isTurnZero,
    activeTurn: st.activeTurn === 'ai' ? 'ai' : 'player',
    phaseLabel: getSavePhaseLabel(st),
    playerHeroId: st.player?.heroId || null,
    playerName: st.player?.name || 'Your Hero',
    playerLife: Number.isFinite(st.player?.life) ? st.player.life : 20,
    playerMaxLife: Number.isFinite(st.player?.maxLife) ? st.player.maxLife : (st.player?.life ?? 20),
    aiArchetypeId: st.ai?.archetypeId || 'ninja',
    aiName: st.ai?.name || 'Opponent',
    aiLife: Number.isFinite(st.ai?.life) ? st.ai.life : 20,
    aiMaxLife: Number.isFinite(st.ai?.maxLife) ? st.ai.maxLife : (st.ai?.life ?? 20),
    aiHandCount: Array.isArray(st.ai?.hand) ? st.ai.hand.length : 0,
    aiDeckCount: Array.isArray(st.ai?.deck) ? st.ai.deck.length : 0,
    gameOver: !!st.gameOver,
    winner: st.winner || null,
  };
}

export function buildDefaultSaveLabel(st = state) {
  if (!st) return 'Saved Match';
  const turnText = st.isTurnZero ? 'Turn 0' : `Turn ${st.turnNumber || 1}`;
  const pName = (st.player?.name || 'Hero').replace(/\s*\(Young\)\s*/i, '').trim();
  const aiName = (st.ai?.name || 'AI').replace(/\s*\(Young\)\s*/i, '').trim();
  return `${pName} vs ${aiName} — ${turnText}`;
}

export function createSavePayload({
  id = `save_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  label = '',
  st = state,
  cfg = setupConfig,
  history = historyStack,
  historyLimit = MANUAL_SAVE_HISTORY_LIMIT,
} = {}) {
  if (!st) {
    throw new Error('No active match in progress to save.');
  }
  const trimmedLabel = String(label || '').trim() || buildDefaultSaveLabel(st);
  const recentHistory = Array.isArray(history) && historyLimit > 0
    ? cloneState(history.slice(-historyLimit))
    : [];

  return {
    app: 'pitch-and-parry',
    version: SAVE_SCHEMA_VERSION,
    id,
    label: trimmedLabel,
    savedAt: new Date().toISOString(),
    summary: buildSaveSummary(st),
    setupConfig: cloneState(cfg),
    state: cloneState(st),
    history: recentHistory,
  };
}

function normalizeMatchState(rawState) {
  if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
    throw new Error('Save data is missing a valid match state object.');
  }
  if (!rawState.player || typeof rawState.player !== 'object') {
    throw new Error('Save data is missing player state.');
  }
  if (!rawState.ai || typeof rawState.ai !== 'object') {
    throw new Error('Save data is missing AI opponent state.');
  }

  const archId = rawState.ai.archetypeId;
  if (!archId || !Object.hasOwn(ARCHETYPES, archId)) {
    throw new Error(`Save file references an unknown AI challenger ("${archId || 'none'}").`);
  }
  if (!Number.isFinite(rawState.player.life) || !Number.isFinite(rawState.ai.life)) {
    throw new Error('Save data has invalid hero life totals.');
  }
  if (!Array.isArray(rawState.ai.deck) || !Array.isArray(rawState.ai.hand) || !Array.isArray(rawState.ai.equipment)) {
    throw new Error('Save data is missing AI deck, hand, or equipment zones.');
  }

  const st = cloneState(rawState);
  const arch = ARCHETYPES[archId];
  st.format = st.format === 'cc' ? 'cc' : 'sage';
  st.turnNumber = Number.isFinite(st.turnNumber) && st.turnNumber >= 1 ? Math.floor(st.turnNumber) : 1;
  st.isTurnZero = !!st.isTurnZero;
  st.activeTurn = st.activeTurn === 'ai' ? 'ai' : 'player';
  st.awaitingPlayerTurnStart = !!st.awaitingPlayerTurnStart;
  st.aiTurnSummary = Array.isArray(st.aiTurnSummary) ? st.aiTurnSummary : [];
  st.awaitingAITurnStart = !!st.awaitingAITurnStart;
  st.playerEndSummary = Array.isArray(st.playerEndSummary) ? st.playerEndSummary : [];
  st.pendingInstantArcane = st.pendingInstantArcane && typeof st.pendingInstantArcane === 'object'
    ? st.pendingInstantArcane
    : null;
  st.pendingContract = st.pendingContract && typeof st.pendingContract === 'object'
    ? st.pendingContract
    : null;
  st.gameOver = !!st.gameOver;
  st.winner = st.winner === 'player' || st.winner === 'ai' ? st.winner : null;

  // Player defaults
  st.player.heroId = st.player.heroId && Object.hasOwn(PLAYER_HEROES, st.player.heroId) ? st.player.heroId : null;
  st.player.name = String(st.player.name || 'Your Hero');
  st.player.maxLife = Number.isFinite(st.player.maxLife) ? st.player.maxLife : st.player.life;
  st.player.ap = Number.isFinite(st.player.ap) ? st.player.ap : 1;
  st.player.pitch = Number.isFinite(st.player.pitch) ? st.player.pitch : 0;
  st.player.arsenal = !!st.player.arsenal;
  st.player.intimidatedThisTurn = Number.isFinite(st.player.intimidatedThisTurn) ? st.player.intimidatedThisTurn : 0;
  st.player.frostbites = Number.isFinite(st.player.frostbites) ? st.player.frostbites : 0;
  st.player.frostHexCount = Number.isFinite(st.player.frostHexCount) ? Math.max(0, st.player.frostHexCount) : 0;
  st.player.bloodrots = Number.isFinite(st.player.bloodrots) ? st.player.bloodrots : 0;
  st.player.frailties = Number.isFinite(st.player.frailties) ? st.player.frailties : 0;
  st.player.inertias = Number.isFinite(st.player.inertias) ? st.player.inertias : 0;
  st.player.marked = !!st.player.marked;
  st.player.allies = Array.isArray(st.player.allies) ? st.player.allies : [];
  st.player.allyPanelOpen = !!st.player.allyPanelOpen;
  st.player.allyForm = {
    name: 'Custom Ally',
    power: 4,
    life: 3,
    goAgain: false,
    taunt: false,
    ...(st.player.allyForm && typeof st.player.allyForm === 'object' ? st.player.allyForm : {}),
  };
  st.player.instantArcaneForm = {
    power: 3,
    onHit: false,
    ...(st.player.instantArcaneForm && typeof st.player.instantArcaneForm === 'object' ? st.player.instantArcaneForm : {}),
  };

  // AI defaults
  st.ai.name = String(st.ai.name || (st.format === 'sage' ? arch.youngName : arch.adultName));
  st.ai.shortName = String(st.ai.shortName || arch.shortName);
  st.ai.heroArt = String(st.ai.heroArt || arch.heroArt);
  st.ai.subtitle = String(st.ai.subtitle || arch.subtitle);
  st.ai.maxLife = Number.isFinite(st.ai.maxLife) ? st.ai.maxLife : st.ai.life;
  st.ai.intellect = Number.isFinite(st.ai.intellect) ? st.ai.intellect : (arch.intellect ?? 4);
  st.ai.pitchZone = Array.isArray(st.ai.pitchZone) ? st.ai.pitchZone : [];
  st.ai.pitchedThisTurn = Array.isArray(st.ai.pitchedThisTurn) ? st.ai.pitchedThisTurn : [];
  st.ai.graveyard = Array.isArray(st.ai.graveyard) ? st.ai.graveyard : [];
  st.ai.banished = Array.isArray(st.ai.banished) ? st.ai.banished : [];
  st.ai.intimidated = Array.isArray(st.ai.intimidated) ? st.ai.intimidated : [];
  st.ai.arsenal = st.ai.arsenal && typeof st.ai.arsenal === 'object' ? st.ai.arsenal : null;
  st.ai.arsenalHasAimCounter = !!st.ai.arsenalHasAimCounter;
  st.ai.arsenalBonusSources = Array.isArray(st.ai.arsenalBonusSources) ? st.ai.arsenalBonusSources : [];
  st.ai.tempIntellectBonus = Number.isFinite(st.ai.tempIntellectBonus) ? Math.max(0, st.ai.tempIntellectBonus) : 0;
  st.ai.floatingPitch = Number.isFinite(st.ai.floatingPitch) ? st.ai.floatingPitch : 0;
  st.ai.ap = Number.isFinite(st.ai.ap) ? st.ai.ap : 1;
  st.ai.revealedCards = Array.isArray(st.ai.revealedCards) ? st.ai.revealedCards : [];
  st.ai.tokens = {
    bloodrot: 0,
    frailty: 0,
    inertia: 0,
    ...(st.ai.tokens && typeof st.ai.tokens === 'object' ? st.ai.tokens : {}),
  };
  st.ai.spectralShieldList = Array.isArray(st.ai.spectralShieldList) ? st.ai.spectralShieldList : [];
  st.ai.turnHitTriggers = Array.isArray(st.ai.turnHitTriggers) ? st.ai.turnHitTriggers : [];
  st.ai.marked = !!st.ai.marked;
  st.ai.silver = Number.isFinite(st.ai.silver) ? Math.max(0, st.ai.silver) : 0;
  st.ai.hitWithDaggerThisChain = !!st.ai.hitWithDaggerThisChain;
  st.ai.soul = Array.isArray(st.ai.soul) ? st.ai.soul : [];
  st.ai.chargedThisTurn = !!st.ai.chargedThisTurn;
  st.ai.pendingSolflareResource = Number.isFinite(st.ai.pendingSolflareResource) ? Math.max(0, st.ai.pendingSolflareResource) : 0;
  st.ai.embodimentOfLightning = Number.isFinite(st.ai.embodimentOfLightning) ? Math.max(0, st.ai.embodimentOfLightning) : 0;
  st.ai.lightningFlow = Number.isFinite(st.ai.lightningFlow) ? Math.max(0, st.ai.lightningFlow) : 0;
  st.ai.playedLightningThisTurn = !!st.ai.playedLightningThisTurn;

  // Refresh serialized AI card objects with the latest cardPool metadata from heroes.json
  const templateByName = new Map((arch.cardPool || []).map((c) => [c.name, c]));
  const refreshCard = (card) => {
    if (!card || typeof card !== 'object' || !card.name) return card;
    const tpl = templateByName.get(card.name);
    return tpl ? { ...card, ...tpl, uid: card.uid } : card;
  };
  st.ai.deck = st.ai.deck.map(refreshCard);
  st.ai.hand = st.ai.hand.map(refreshCard);
  st.ai.pitchZone = st.ai.pitchZone.map(refreshCard);
  st.ai.pitchedThisTurn = st.ai.pitchedThisTurn.map(refreshCard);
  st.ai.graveyard = st.ai.graveyard.map(refreshCard);
  st.ai.banished = st.ai.banished.map(refreshCard);
  st.ai.intimidated = st.ai.intimidated.map(refreshCard);
  if (st.ai.arsenal) st.ai.arsenal = refreshCard(st.ai.arsenal);
  if (st.ai.pendingChainAttack?.cardObj) {
    st.ai.pendingChainAttack.cardObj = refreshCard(st.ai.pendingChainAttack.cardObj);
  }
  st.ai.boostsThisTurn = Number.isFinite(st.ai.boostsThisTurn) ? Math.max(0, st.ai.boostsThisTurn) : 0;
  st.ai.draconicLinksThisTurn = Number.isFinite(st.ai.draconicLinksThisTurn) ? Math.max(0, st.ai.draconicLinksThisTurn) : 0;
  st.ai.playedRedThisTurn = !!st.ai.playedRedThisTurn;
  st.ai.lastAttackName = typeof st.ai.lastAttackName === 'string' ? st.ai.lastAttackName : '';
  st.ai.hellHammerBanished = !!st.ai.hellHammerBanished;
  st.ai.soulShackles = Number.isFinite(st.ai.soulShackles) ? Math.max(0, st.ai.soulShackles) : 0;
  st.ai.playedFromBanishedThisTurn = !!st.ai.playedFromBanishedThisTurn;
  st.ai.ampThisTurn = Number.isFinite(st.ai.ampThisTurn) ? Math.max(0, st.ai.ampThisTurn) : 0;
  st.ai.lightningCardsPlayedThisTurn = Number.isFinite(st.ai.lightningCardsPlayedThisTurn) ? Math.max(0, st.ai.lightningCardsPlayedThisTurn) : 0;
  st.ai.activeSigils = Array.isArray(st.ai.activeSigils) ? st.ai.activeSigils.map(refreshCard) : [];
  st.ai.lastActionElement = typeof st.ai.lastActionElement === 'string' ? st.ai.lastActionElement : '';
  st.ai.nextActionGoAgain = !!st.ai.nextActionGoAgain;
  st.ai.playedInstantForNextAttack = !!st.ai.playedInstantForNextAttack;
  st.ai.singularityAscended = !!st.ai.singularityAscended;
  st.ai.dawnbladeCounters = Number.isFinite(st.ai.dawnbladeCounters) ? Math.max(0, st.ai.dawnbladeCounters) : 0;
  st.ai.dawnbladeHitsThisTurn = Number.isFinite(st.ai.dawnbladeHitsThisTurn) ? Math.max(0, st.ai.dawnbladeHitsThisTurn) : 0;
  st.ai.hundredWindsThisChain = Number.isFinite(st.ai.hundredWindsThisChain) ? Math.max(0, st.ai.hundredWindsThisChain) : 0;
  st.ai.banishedSixThisTurn = !!st.ai.banishedSixThisTurn;
  st.ai.drewCardThisTurn = !!st.ai.drewCardThisTurn;
  st.ai.ashCount = Number.isFinite(st.ai.ashCount) ? Math.max(0, st.ai.ashCount) : 0;
  st.ai.tekloCoreCounters = Number.isFinite(st.ai.tekloCoreCounters) ? Math.max(0, st.ai.tekloCoreCounters) : 0;

  // Attack builder & Combat chain defaults
  st.attackForm = {
    power: 4,
    arcane: false,
    goAgain: false,
    dominate: false,
    overpower: false,
    onHit: false,
    ...(st.attackForm && typeof st.attackForm === 'object' ? st.attackForm : {}),
    onHitTokens: {
      bloodrot: false,
      frailty: false,
      inertia: false,
      ...(st.attackForm?.onHitTokens && typeof st.attackForm.onHitTokens === 'object' ? st.attackForm.onHitTokens : {}),
    },
  };

  st.chain = {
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
    aiBlockedTotal: 0,
    aiBlockBreakdown: [],
    awaitingPlayerConfirm: false,
    aiAttackPhase: 'defend',
    aiAtkReactCards: [],
    aiAtkReactBonus: 0,
    playerAtkReactBonus: 0,
    playerBlockInput: 0,
    playerDefReactInput: 0,
    targetAllyId: null,
    targetAllyName: '',
    targetReason: '',
    ...(st.chain && typeof st.chain === 'object' ? st.chain : {}),
    onHitTokens: {
      bloodrot: false,
      frailty: false,
      inertia: false,
      ...(st.chain?.onHitTokens && typeof st.chain.onHitTokens === 'object' ? st.chain.onHitTokens : {}),
    },
  };

  st.logs = Array.isArray(st.logs) ? st.logs : [];
  return st;
}

export function validateAndNormalizeSavePayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid save format: expected a JSON object.');
  }

  // Support either full save envelope ({ app, state, ... }) or a raw state dump
  const rawState = raw.state && typeof raw.state === 'object' ? raw.state : raw;
  const normalizedState = normalizeMatchState(rawState);

  const validHistory = Array.isArray(raw.history)
    ? raw.history
        .filter((snap) => snap && typeof snap === 'object' && snap.player && snap.ai)
        .slice(-10)
        .map((snap) => {
          try {
            return normalizeMatchState(snap);
          } catch {
            return null;
          }
        })
        .filter(Boolean)
    : [];

  const savedAt = typeof raw.savedAt === 'string' && !Number.isNaN(Date.parse(raw.savedAt))
    ? raw.savedAt
    : new Date().toISOString();

  const label = String(raw.label || '').trim() || buildDefaultSaveLabel(normalizedState);
  const id = String(raw.id || '').trim() || `save_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return {
    app: 'pitch-and-parry',
    version: SAVE_SCHEMA_VERSION,
    id,
    label,
    savedAt,
    summary: buildSaveSummary(normalizedState),
    setupConfig: raw.setupConfig && typeof raw.setupConfig === 'object' ? cloneState(raw.setupConfig) : null,
    state: normalizedState,
    history: validHistory,
  };
}

function safeSetStorageItem(key, payloadObj, stripHistoryFallback) {
  try {
    localStorage.setItem(key, JSON.stringify(payloadObj));
    return true;
  } catch (err) {
    // Fallback: strip undo history snapshots if localStorage quota is tight
    if (typeof stripHistoryFallback === 'function') {
      try {
        const compact = stripHistoryFallback();
        localStorage.setItem(key, JSON.stringify(compact));
        return true;
      } catch (retryErr) {
        throw new Error(`Browser storage is full (${retryErr.message}). Export a .JSON save or delete old slots.`, {
          cause: retryErr,
        });
      }
    }
    throw new Error(`Could not write to browser storage: ${err.message}`, { cause: err });
  }
}

export function readAutosave() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const normalized = validateAndNormalizeSavePayload(parsed);
    if (normalized.state.gameOver) return null;
    return normalized;
  } catch {
    return null;
  }
}

export function clearAutosave() {
  try {
    localStorage.removeItem(AUTOSAVE_STORAGE_KEY);
  } catch {
    // Ignore storage unavailability in restricted private contexts
  }
}

export function persistAutosave() {
  if (autosaveSuspended || !state) return false;
  if (state.gameOver) {
    clearAutosave();
    return false;
  }

  try {
    const payload = createSavePayload({
      id: 'autosave',
      label: `Autosave — ${buildDefaultSaveLabel(state)}`,
      st: state,
      cfg: setupConfig,
      history: historyStack,
      historyLimit: AUTOSAVE_HISTORY_LIMIT,
    });
    return safeSetStorageItem(AUTOSAVE_STORAGE_KEY, payload, () => ({
      ...payload,
      history: [],
    }));
  } catch {
    return false;
  }
}

export function listManualSaves() {
  try {
    const raw = localStorage.getItem(MANUAL_SAVES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = [];
    for (const item of parsed) {
      try {
        valid.push(validateAndNormalizeSavePayload(item));
      } catch {
        // Skip corrupted slot without breaking healthy slots
      }
    }
    return valid.toSorted((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  } catch {
    return [];
  }
}

function writeManualSavesList(saves) {
  const capped = saves
    .toSorted((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))
    .slice(0, MAX_MANUAL_SAVES);

  safeSetStorageItem(MANUAL_SAVES_STORAGE_KEY, capped, () =>
    capped.map((slot) => ({ ...slot, history: [] })),
  );
  return capped;
}

export function saveToNewSlot(customLabel = '') {
  if (!state) {
    throw new Error('Start or resume a match before saving to a slot.');
  }
  const existing = listManualSaves();
  const payload = createSavePayload({
    label: customLabel,
    st: state,
    cfg: setupConfig,
    history: historyStack,
    historyLimit: MANUAL_SAVE_HISTORY_LIMIT,
  });
  writeManualSavesList([payload, ...existing]);
  return payload;
}

export function overwriteManualSlot(slotId, customLabel = '') {
  if (!state) {
    throw new Error('Start or resume a match before overwriting a slot.');
  }
  const existing = listManualSaves();
  const idx = existing.findIndex((s) => s.id === slotId);
  const fallbackLabel = idx !== -1 ? existing[idx].label : '';
  const payload = createSavePayload({
    id: slotId,
    label: String(customLabel || '').trim() || fallbackLabel || buildDefaultSaveLabel(state),
    st: state,
    cfg: setupConfig,
    history: historyStack,
    historyLimit: MANUAL_SAVE_HISTORY_LIMIT,
  });
  const next = idx !== -1
    ? existing.with(idx, payload)
    : [payload, ...existing];
  writeManualSavesList(next);
  return payload;
}

export function deleteManualSlot(slotId) {
  const existing = listManualSaves();
  const next = existing.filter((s) => s.id !== slotId);
  writeManualSavesList(next);
  return next;
}

export function getManualSlotById(slotId) {
  return listManualSaves().find((s) => s.id === slotId) || null;
}

function slugifyFilePart(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'match';
}

export function exportPayloadAsJsonFile(payload) {
  const normalized = validateAndNormalizeSavePayload(payload);
  const dateStamp = normalized.savedAt.slice(0, 10);
  const slug = slugifyFilePart(normalized.label);
  const filename = `pitch-and-parry-${slug}-${dateStamp}.json`;

  const json = JSON.stringify(normalized, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function exportCurrentMatchAsJsonFile(customLabel = '') {
  if (!state) {
    throw new Error('No active match in progress to export.');
  }
  const payload = createSavePayload({
    label: customLabel,
    st: state,
    cfg: setupConfig,
    history: historyStack,
    historyLimit: AUTOSAVE_HISTORY_LIMIT,
  });
  return exportPayloadAsJsonFile(payload);
}

export function parseImportedSaveJson(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error('Could not parse JSON file. Please select a valid Pitch & Parry .json save file.', {
      cause: err,
    });
  }
  return validateAndNormalizeSavePayload(parsed);
}

const relativeTimeFormatter = typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function'
  ? new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  : null;

const dateTimeFormatter = typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
  ? new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  : null;

export function formatSavedTimestamp(isoString) {
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return 'Saved recently';
  const date = new Date(ts);
  const absText = dateTimeFormatter ? dateTimeFormatter.format(date) : date.toLocaleString();

  if (!relativeTimeFormatter) return absText;
  const diffSeconds = Math.round((ts - Date.now()) / 1000);
  const absSeconds = Math.abs(diffSeconds);

  if (absSeconds < 45) return `Just now (${absText})`;
  if (absSeconds < 3600) {
    return `${relativeTimeFormatter.format(Math.round(diffSeconds / 60), 'minute')} (${absText})`;
  }
  if (absSeconds < 86400) {
    return `${relativeTimeFormatter.format(Math.round(diffSeconds / 3600), 'hour')} (${absText})`;
  }
  if (absSeconds < 86400 * 7) {
    return `${relativeTimeFormatter.format(Math.round(diffSeconds / 86400), 'day')} (${absText})`;
  }
  return absText;
}
