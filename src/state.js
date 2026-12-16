export const setupConfig = {
  playerHeroId: 'warrior',
  playerName: 'Dorinthea (Young)',
  format: 'sage',
  startingLife: 20,
  archetypeId: 'ninja',
  firstPlayer: 'player',
  aiArcaneBarrier: 0,
};

export const filters = {
  heroClass: 'All',
  heroQuery: '',
};

export let state = null;
export let historyStack = [];
export let inspectedCardsCache = {};

export function setState(newState) {
  state = newState;
}

export function clearHistory() {
  historyStack = [];
}

export function setHistory(newHistory) {
  historyStack = Array.isArray(newHistory) ? cloneState(newHistory) : [];
}

export function clearInspectCache() {
  inspectedCardsCache = {};
}

export function cloneState(obj) {
  if (typeof structuredClone === 'function') {
    return structuredClone(obj);
  }
  return JSON.parse(JSON.stringify(obj));
}

export function pushHistory() {
  if (!state) return;
  historyStack.push(cloneState(state));
  if (historyStack.length > 30) historyStack.shift();
}

export function popHistory() {
  if (historyStack.length === 0) return false;
  state = historyStack.pop();
  return true;
}

export function registerInspectableCard(cardObj, badgeText = '', badgeColor = '') {
  const key = 'insp_' + Math.random().toString(36).slice(2, 10);
  inspectedCardsCache[key] = { card: cardObj, badgeText, badgeColor };
  return key;
}

export function getHeroLife(arch, format = 'sage') {
  const isSage = format === 'sage';
  if (!arch) return isSage ? 20 : 40;
  return isSage ? (arch.youngLife ?? 20) : (arch.adultLife ?? 40);
}

export function getHeroIntellect(arch, format = 'sage') {
  const isSage = format === 'sage';
  if (!arch) return 4;
  if (isSage && arch.youngIntellect != null) return arch.youngIntellect;
  if (!isSage && arch.adultIntellect != null) return arch.adultIntellect;
  return arch.intellect ?? 4;
}

export function addLog(st, message, type = 'system', cardObj = null) {
  st.logs.unshift({
    id: Date.now() + Math.random(),
    turn: st.turnNumber,
    message,
    type,
    cardObj: cardObj ? cloneState(cardObj) : null,
  });
  if (st.logs.length > 80) st.logs.pop();
}
