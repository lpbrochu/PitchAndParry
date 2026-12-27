import './style.css';
import { getPlayerHero } from './data/playerHeroes.js';
import { filters, getHeroLife, setupConfig } from './state.js';
import {
  closeCardInspectModal,
  inspectHeroCard,
  inspectSetupHeroCard,
  openCardInspectByKey,
  setupDialogBackdropDismiss,
} from './cards.js';
import {
  closeGameOverModal,
  renderPlayerHeroPicker,
  renderSetupArchetypes,
  toggleRulesModal,
  updateHeaderFormatBadge,
} from './render.js';
import {
  adjustAIAttackPower,
  adjustAIEmbodimentOfLightning,
  adjustAILightningFlow,
  adjustAISilver,
  adjustAIToken,
  adjustAttackPower,
  adjustAttackPiercing,
  adjustCustomAllyStat,
  adjustInstantArcanePower,
  adjustLife,
  adjustPendingInstantArcane,
  adjustPlayerAllyStat,
  adjustPlayerAtkReact,
  adjustPlayerBlockInput,
  adjustPlayerDefReact,
  adjustPlayerStat,
  attackWithPlayerAlly,
  beginAITurn,
  beginPlayerTurn,
  castPlayerInstantArcane,
  closePeekDeckModal,
  closePlayerCombatChain,
  confirmNewMatch,
  declarePlayerAttack,
  destroyAIArsenal,
  revealAndBanishAIArsenal,
  endPlayerTurn,
  forceAIBanishFromHand,
  forceAIDiscardFromHand,
  forceAIHandToArsenal,
  intimidateAI,
  openPeekAIDeck,
  proceedToAIReactionStep,
  rematch,
  removePlayerAlly,
  resetAIAttackPowerAdj,
  resetPlayerAtkReact,
  resetPlayerDefReact,
  resolveAIAttackAgainstPlayer,
  resolvePeekAIDeck,
  resolvePendingContract,
  resolvePendingInstantArcane,
  resolvePlayerAttackChainLink,
  resolvePlayerBloodrot,
  resolvePlayerFrailties,
  resolvePlayerFrostbites,
  resolvePlayerInertias,
  setAttackPower,
  setAttackPiercing,
  setCustomAllyField,
  setInMatchAIArcaneBarrier,
  setInstantArcanePower,
  setPlayerBlockInput,
  startMatch,
  summonCustomAlly,
  summonPresetAlly,
  toggleAllySummonPanel,
  toggleAttackKeyword,
  toggleAttackOnHitToken,
  toggleChainGoAgain,
  toggleChainOnHitToken,
  toggleCustomAllyFlag,
  toggleHeroMarked,
  toggleInstantArcaneOnHit,
  togglePlayerAllyFlag,
  togglePlayerArsenal,
  togglePlayerBlockedWithAttackAction,
  togglePlayerBlockedWithEquipment,
  triggerIyslanderInstantCheck,
  triggerPlayerRunechant,
  undoAction,
} from './engine.js';
import {
  clearAutosaveFromModal,
  closeSaveLoadModal,
  deleteSlotFromModal,
  discardAutosaveFromBanner,
  exportAutosaveFromModal,
  exportCurrentMatchClick,
  exportSlotFromModal,
  handleSaveNewSlotSubmit,
  loadAutosaveFromModal,
  loadManualSlotById,
  onSaveSlotNameInput,
  openSaveLoadModal,
  overwriteSlotFromModal,
  resumeAutosavedMatch,
  setupSaveLoadModalBindings,
  triggerImportSaveFile,
} from './saveModal.js';

function onHeroSearchInput(val) {
  filters.heroQuery = (val || '').trim().toLowerCase();
  renderSetupArchetypes();
}

function selectHeroClassFilter(cls) {
  filters.heroClass = cls;
  renderSetupArchetypes();
}

function selectPlayerHero(heroId) {
  const arch = getPlayerHero(heroId);
  if (!arch) return;
  setupConfig.playerHeroId = arch.id;
  setupConfig.playerName = setupConfig.format === 'sage' ? arch.youngName : arch.adultName;
  const heroLife = getHeroLife(arch, setupConfig.format);
  setupConfig.startingLife = heroLife;
  const lifeInput = document.getElementById('customLifeInput');
  if (lifeInput) lifeInput.value = heroLife;
  updateHeaderFormatBadge();
  renderPlayerHeroPicker();
}

function selectArchetype(id) {
  setupConfig.archetypeId = id;
  renderSetupArchetypes();
}

function selectFormatPreset(format, life) {
  setupConfig.format = format;
  const playerArch = getPlayerHero(setupConfig.playerHeroId);
  const resolvedLife = playerArch ? getHeroLife(playerArch, format) : life;
  setupConfig.startingLife = resolvedLife;
  document.getElementById('customLifeInput').value = resolvedLife;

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

function setAIArcaneBarrierSideboard(level) {
  setupConfig.aiArcaneBarrier = Math.max(0, Math.min(4, parseInt(level, 10) || 0));
  [0, 2, 3, 4].forEach((val) => {
    const btn = document.getElementById(`abSideboard${val}`);
    if (!btn) return;
    const active = setupConfig.aiArcaneBarrier === val;
    btn.className = `px-3 py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
      active
        ? (val === 0 ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-purple-500/25 border-purple-400 text-purple-100')
        : 'bg-slateforge border-slate-700 text-slate-300 hover:border-purple-400'
    }`;
  });
}

// Expose UI handlers for HTML event bindings
Object.assign(window, {
  onHeroSearchInput,
  selectHeroClassFilter,
  selectPlayerHero,
  selectArchetype,
  selectFormatPreset,
  onCustomLifeChange,
  setFirstPlayer,
  flipCoinFirst,
  setAIArcaneBarrierSideboard,
  setInMatchAIArcaneBarrier,
  startMatch,
  confirmNewMatch,
  rematch,
  undoAction,
  adjustLife,
  adjustPlayerStat,
  togglePlayerArsenal,
  toggleAllySummonPanel,
  summonPresetAlly,
  setCustomAllyField,
  adjustCustomAllyStat,
  toggleCustomAllyFlag,
  summonCustomAlly,
  adjustPlayerAllyStat,
  togglePlayerAllyFlag,
  removePlayerAlly,
  attackWithPlayerAlly,
  setAttackPower,
  setAttackPiercing,
  setInstantArcanePower,
  adjustInstantArcanePower,
  toggleInstantArcaneOnHit,
  castPlayerInstantArcane,
  triggerPlayerRunechant,
  adjustPendingInstantArcane,
  resolvePendingInstantArcane,
  adjustAttackPower,
  adjustAttackPiercing,
  toggleAttackKeyword,
  toggleAttackOnHitToken,
  adjustAIToken,
  forceAIHandToArsenal,
  destroyAIArsenal,
  revealAndBanishAIArsenal,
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
  togglePlayerBlockedWithAttackAction,
  togglePlayerBlockedWithEquipment,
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
  adjustAIEmbodimentOfLightning,
  adjustAILightningFlow,
  adjustAISilver,
  resolvePendingContract,
  toggleHeroMarked,
  triggerIyslanderInstantCheck,
  openCardInspectByKey,
  inspectHeroCard,
  inspectSetupHeroCard,
  closeCardInspectModal,
  closeGameOverModal,
  toggleRulesModal,
  openSaveLoadModal,
  closeSaveLoadModal,
  onSaveSlotNameInput,
  handleSaveNewSlotSubmit,
  exportCurrentMatchClick,
  resumeAutosavedMatch,
  discardAutosaveFromBanner,
  loadAutosaveFromModal,
  exportAutosaveFromModal,
  clearAutosaveFromModal,
  loadManualSlotById,
  overwriteSlotFromModal,
  exportSlotFromModal,
  deleteSlotFromModal,
  triggerImportSaveFile,
});

setupDialogBackdropDismiss();
setupSaveLoadModalBindings();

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
