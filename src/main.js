import './style.css';
import { filters, setupConfig } from './state.js';
import {
  closeCardInspectModal,
  inspectHeroCard,
  inspectSetupHeroCard,
  openCardInspectByKey,
  setupDialogBackdropDismiss,
} from './cards.js';
import {
  closeGameOverModal,
  renderSetupArchetypes,
  toggleRulesModal,
  updateHeaderFormatBadge,
} from './render.js';
import {
  adjustAIAttackPower,
  adjustAIToken,
  adjustAttackPower,
  adjustLife,
  adjustPlayerAtkReact,
  adjustPlayerBlockInput,
  adjustPlayerDefReact,
  adjustPlayerStat,
  beginAITurn,
  beginPlayerTurn,
  closePeekDeckModal,
  closePlayerCombatChain,
  confirmNewMatch,
  declarePlayerAttack,
  endPlayerTurn,
  forceAIBanishFromHand,
  forceAIDiscardFromHand,
  forceAIHandToArsenal,
  intimidateAI,
  openPeekAIDeck,
  proceedToAIReactionStep,
  rematch,
  resetAIAttackPowerAdj,
  resetPlayerAtkReact,
  resetPlayerDefReact,
  resolveAIAttackAgainstPlayer,
  resolvePeekAIDeck,
  resolvePlayerAttackChainLink,
  resolvePlayerBloodrot,
  resolvePlayerFrailties,
  resolvePlayerFrostbites,
  resolvePlayerInertias,
  setAttackPower,
  setPlayerBlockInput,
  startMatch,
  toggleAttackKeyword,
  toggleAttackOnHitToken,
  toggleChainGoAgain,
  toggleChainOnHitToken,
  togglePlayerArsenal,
  triggerIyslanderInstantCheck,
  undoAction,
} from './engine.js';

function onHeroSearchInput(val) {
  filters.heroQuery = (val || '').trim().toLowerCase();
  renderSetupArchetypes();
}

function selectHeroClassFilter(cls) {
  filters.heroClass = cls;
  renderSetupArchetypes();
}

function selectArchetype(id) {
  setupConfig.archetypeId = id;
  renderSetupArchetypes();
}

function selectFormatPreset(format, life) {
  setupConfig.format = format;
  setupConfig.startingLife = life;
  document.getElementById('customLifeInput').value = life;

  document.getElementById('presetSage').className = `py-2 px-3 rounded-xl border text-xs font-bold transition flex flex-col items-center justify-center leading-tight ${
    format === 'sage' ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-obsidian border-slate-700 text-slate-300 hover:border-slate-500'
  }`;
  document.getElementById('presetCC').className = `py-2 px-3 rounded-xl border text-xs font-bold transition flex flex-col items-center justify-center leading-tight ${
    format === 'cc' ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-obsidian border-slate-700 text-slate-300 hover:border-slate-500'
  }`;

  const note = document.getElementById('formatDetailNote');
  if (note) {
    note.textContent = format === 'sage'
      ? 'Silver Age (SAGE): Young Hero • 20 HP • Common, Rare & Basic'
      : 'Classic Constructed (CC): Adult Hero • 40 HP • Full Tournament Pool';
  }
  updateHeaderFormatBadge();
  renderSetupArchetypes();
}

function onCustomLifeChange(val) {
  const parsed = Math.max(1, Math.min(99, parseInt(val, 10) || 20));
  setupConfig.format = parsed <= 25 ? 'sage' : 'cc';
  setupConfig.startingLife = parsed;
  document.getElementById('presetSage').className = 'py-2 px-3 rounded-xl border text-xs font-bold transition bg-obsidian border-slate-700 text-slate-300 flex flex-col items-center justify-center leading-tight';
  document.getElementById('presetCC').className = 'py-2 px-3 rounded-xl border text-xs font-bold transition bg-obsidian border-slate-700 text-slate-300 flex flex-col items-center justify-center leading-tight';
  updateHeaderFormatBadge();
  renderSetupArchetypes();
}

function setFirstPlayer(who) {
  setupConfig.firstPlayer = who;
  document.getElementById('firstPlayerBtn').className = `px-4 py-2 rounded-lg text-xs font-bold border transition ${
    who === 'player' ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-slateforge border-slate-700 text-slate-300'
  }`;
  document.getElementById('firstAiBtn').className = `px-4 py-2 rounded-lg text-xs font-bold border transition ${
    who === 'ai' ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-slateforge border-slate-700 text-slate-300'
  }`;
}

function flipCoinFirst() {
  setFirstPlayer(Math.random() < 0.5 ? 'player' : 'ai');
}

// Expose UI handlers for HTML event bindings
Object.assign(window, {
  onHeroSearchInput,
  selectHeroClassFilter,
  selectArchetype,
  selectFormatPreset,
  onCustomLifeChange,
  setFirstPlayer,
  flipCoinFirst,
  startMatch,
  confirmNewMatch,
  rematch,
  undoAction,
  adjustLife,
  adjustPlayerStat,
  togglePlayerArsenal,
  setAttackPower,
  adjustAttackPower,
  toggleAttackKeyword,
  toggleAttackOnHitToken,
  adjustAIToken,
  forceAIHandToArsenal,
  forceAIBanishFromHand,
  forceAIDiscardFromHand,
  intimidateAI,
  openPeekAIDeck,
  resolvePeekAIDeck,
  closePeekDeckModal,
  declarePlayerAttack,
  adjustPlayerAtkReact,
  resetPlayerAtkReact,
  toggleChainGoAgain,
  toggleChainOnHitToken,
  resolvePlayerAttackChainLink,
  closePlayerCombatChain,
  beginPlayerTurn,
  beginAITurn,
  endPlayerTurn,
  setPlayerBlockInput,
  adjustPlayerBlockInput,
  proceedToAIReactionStep,
  adjustPlayerDefReact,
  resetPlayerDefReact,
  adjustAIAttackPower,
  resetAIAttackPowerAdj,
  resolveAIAttackAgainstPlayer,
  resolvePlayerBloodrot,
  resolvePlayerFrailties,
  resolvePlayerFrostbites,
  resolvePlayerInertias,
  triggerIyslanderInstantCheck,
  openCardInspectByKey,
  inspectHeroCard,
  inspectSetupHeroCard,
  closeCardInspectModal,
  closeGameOverModal,
  toggleRulesModal,
});

setupDialogBackdropDismiss();

const peekDlg = document.getElementById('peekDeckModal');
if (peekDlg) {
  peekDlg.addEventListener('click', (e) => {
    const inner = peekDlg.querySelector('.fab-dialog-inner');
    if (!inner || !inner.contains(e.target)) {
      closePeekDeckModal();
    }
  });
}

renderSetupArchetypes();
