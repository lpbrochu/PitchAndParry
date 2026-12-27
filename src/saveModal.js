import { getPlayerHero } from './data/playerHeroes.js';
import { ART_LIBRARY } from './data/fallbackArt.js';
import { escapeAttr } from './cards.js';
import { restoreMatchFromSave } from './engine.js';
import { renderSetupSavedGamesBanner, updateHeaderSaveButton } from './render.js';
import { state } from './state.js';
import {
  buildDefaultSaveLabel,
  clearAutosave,
  deleteManualSlot,
  exportCurrentMatchAsJsonFile,
  exportPayloadAsJsonFile,
  formatSavedTimestamp,
  getManualSlotById,
  getSavePhaseLabel,
  listManualSaves,
  overwriteManualSlot,
  parseImportedSaveJson,
  readAutosave,
  saveToNewSlot,
} from './storage.js';

let pendingConfirmAction = null; // { type: 'delete' | 'overwrite' | 'clear-autosave', slotId?: string }
let statusBannerState = null; // { kind: 'success' | 'error' | 'info', message: string }
let customDraftLabel = '';

function setModalStatus(kind, message) {
  statusBannerState = message ? { kind, message } : null;
  renderSaveLoadStatusBanner();
}

function renderSaveLoadStatusBanner() {
  const container = document.getElementById('saveLoadStatusRegion');
  if (!container) return;
  if (!statusBannerState) {
    container.replaceChildren();
    return;
  }

  const wrapper = document.createElement('div');
  const styleMap = {
    success: 'bg-emerald-950/75 border-emerald-500/50 text-emerald-200',
    error: 'bg-red-950/80 border-red-500/60 text-red-200',
    info: 'bg-sky-950/75 border-sky-500/50 text-sky-200',
  };
  const iconMap = {
    success: '✓',
    error: '⚠️',
    info: 'ℹ️',
  };
  const kind = statusBannerState.kind in styleMap ? statusBannerState.kind : 'info';
  wrapper.className = `px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${styleMap[kind]}`;

  const textSpan = document.createElement('span');
  textSpan.textContent = `${iconMap[kind]} ${statusBannerState.message}`;

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'text-[11px] opacity-75 hover:opacity-100 px-1.5 py-0.5 rounded cursor-pointer shrink-0';
  dismissBtn.setAttribute('aria-label', 'Dismiss message');
  dismissBtn.textContent = '✕';
  dismissBtn.addEventListener('click', () => setModalStatus(null, ''));

  wrapper.append(textSpan, dismissBtn);
  container.replaceChildren(wrapper);
}

function renderSlotHeroAvatar(archId, format) {
  const arch = getPlayerHero(archId);
  if (!arch) {
    return '<div class="w-9 h-11 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center text-xs shrink-0">⚔️</div>';
  }
  const imgUrl = format === 'sage' ? arch.youngImg : arch.adultImg;
  const displayName = format === 'sage' ? arch.youngName : arch.adultName;
  const artSvg = ART_LIBRARY[arch.heroArt] || ART_LIBRARY.ninja_hero;
  const mediaHtml = imgUrl
    ? `<img src="${escapeAttr(imgUrl)}" alt="${escapeAttr(displayName)}" width="450" height="628" loading="lazy" decoding="async"
        class="w-full h-full object-cover object-top"
        onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
      <div class="hidden w-full h-full">${artSvg}</div>`
    : `<div class="w-full h-full">${artSvg}</div>`;
  return `
    <div class="w-9 h-11 rounded-lg overflow-hidden border border-amber-500/50 bg-slate-950 shrink-0">
      ${mediaHtml}
    </div>
  `;
}

export function renderSaveLoadModal() {
  const body = document.getElementById('saveLoadModalBody');
  if (!body) return;

  const autosave = readAutosave();
  const manualSaves = listManualSaves();
  const hasActiveMatch = !!state;
  const defaultLabel = hasActiveMatch ? (customDraftLabel || buildDefaultSaveLabel(state)) : '';

  const activeMatchHtml = hasActiveMatch ? (() => {
    const turnText = state.isTurnZero ? 'Turn 0 (Opening)' : `Turn ${state.turnNumber}`;
    const formatBadge = state.format === 'cc' ? 'CC' : 'SAGE';
    const phaseLabel = getSavePhaseLabel(state);
    return `
      <section class="bg-obsidian/90 border border-amber-500/40 rounded-xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Current Match</span>
            <span class="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 font-mono text-[10px] font-bold text-amber-300">${formatBadge}</span>
            ${!state.gameOver ? `
              <span class="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                ⚡ Autosaving Active
              </span>
            ` : ''}
          </div>
          <span class="text-[11px] font-mono text-slate-300">${escapeAttr(turnText)} • ${escapeAttr(phaseLabel)}</span>
        </div>

        <div class="flex items-center gap-3">
          <div class="flex items-center -space-x-2 shrink-0">
            ${renderSlotHeroAvatar(state.player.heroId, state.format)}
            ${renderSlotHeroAvatar(state.ai.archetypeId, state.format)}
          </div>
          <div class="text-xs sm:text-sm font-semibold text-white min-w-0 truncate">
            ${escapeAttr(state.player.name)} <span class="font-mono text-emerald-400">(❤️ ${state.player.life})</span>
            <span class="text-slate-500 mx-1">vs.</span>
            ${escapeAttr(state.ai.name)} <span class="font-mono text-red-400">(❤️ ${state.ai.life})</span>
          </div>
        </div>

        <form onsubmit="handleSaveNewSlotSubmit(event)" class="flex flex-col sm:flex-row gap-2 pt-1">
          <label for="saveSlotNameInput" class="sr-only">Save Slot Name</label>
          <input id="saveSlotNameInput" type="text" maxlength="80"
            value="${escapeAttr(defaultLabel)}"
            oninput="onSaveSlotNameInput(this.value)"
            placeholder="Name this save (e.g., Before Big Combo Turn)..."
            class="flex-1 min-w-0 bg-slateforge border border-slate-700 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none transition" />
          <div class="flex items-center gap-2 shrink-0">
            <button type="submit"
              class="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-red-600 hover:from-amber-500 hover:to-red-500 text-white text-xs font-extrabold shadow transition cursor-pointer">
              💾 Save New Slot
            </button>
            <button type="button" onclick="exportCurrentMatchClick()"
              title="Download current match as a .json backup file"
              class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-200 text-xs font-bold transition cursor-pointer">
              ⬇️ Export .JSON
            </button>
          </div>
        </form>
      </section>
    `;
  })() : '';

  const autosaveHtml = autosave ? (() => {
    const s = autosave.summary;
    const turnText = s.isTurnZero ? 'Turn 0' : `Turn ${s.turnNumber}`;
    const formatBadge = s.format === 'cc' ? 'CC' : 'SAGE';
    const isConfirmingClear = pendingConfirmAction?.type === 'clear-autosave';
    return `
      <section class="space-y-2">
        <h2 class="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Automatic Session Save</h2>
        <div class="bg-emerald-950/25 border border-emerald-500/40 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="flex items-center -space-x-2 shrink-0">
              ${renderSlotHeroAvatar(s.playerHeroId, s.format)}
              ${renderSlotHeroAvatar(s.aiArchetypeId, s.format)}
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-extrabold">
                  ⚡ AUTOSAVE
                </span>
                <span class="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 font-mono text-[10px] font-bold text-amber-300">${formatBadge}</span>
                <span class="text-[11px] text-slate-400">${escapeAttr(formatSavedTimestamp(autosave.savedAt))}</span>
              </div>
              <div class="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
                ${escapeAttr(s.playerName)} <span class="font-mono text-emerald-400">(❤️ ${s.playerLife})</span>
                <span class="text-slate-500 font-normal mx-1">vs.</span>
                ${escapeAttr(s.aiName)} <span class="font-mono text-red-400">(❤️ ${s.aiLife})</span>
              </div>
              <div class="text-[11px] text-slate-300">
                ${turnText} • ${escapeAttr(s.phaseLabel)} • AI Hand: ${s.aiHandCount} • Deck: ${s.aiDeckCount}
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
            <button type="button" onclick="loadAutosaveFromModal()"
              class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow transition cursor-pointer">
              ▶️ Load
            </button>
            <button type="button" onclick="exportAutosaveFromModal()"
              title="Download autosave as .json"
              class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-200 text-xs font-bold transition cursor-pointer">
              ⬇️ .JSON
            </button>
            <button type="button" onclick="clearAutosaveFromModal()"
              class="px-2.5 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                isConfirmingClear
                  ? 'bg-red-600 hover:bg-red-500 border-red-400 text-white'
                  : 'bg-obsidian hover:bg-red-950/60 border-slate-700 text-slate-300 hover:text-red-200'
              }">
              ${isConfirmingClear ? 'Confirm Clear?' : '🗑️'}
            </button>
          </div>
        </div>
      </section>
    `;
  })() : '';

  const slotsListHtml = manualSaves.length === 0 ? `
    <div class="rounded-xl border border-dashed border-slate-700 bg-obsidian/55 py-7 px-4 text-center space-y-1">
      <p class="text-xs font-semibold text-slate-300">No browser save slots yet.</p>
      <p class="text-[11px] text-slate-400">
        ${hasActiveMatch
          ? 'Enter a name above and click Save New Slot to bookmark this match, or import a .json save below.'
          : 'Start a match to create save slots in your browser, or import an exported .json save file below.'}
      </p>
    </div>
  ` : `
    <div class="space-y-2">
      ${manualSaves.map((slot) => {
        const s = slot.summary;
        const turnText = s.isTurnZero ? 'Turn 0' : `Turn ${s.turnNumber}`;
        const formatBadge = s.format === 'cc' ? 'CC' : 'SAGE';
        const isConfirmingDelete = pendingConfirmAction?.type === 'delete' && pendingConfirmAction?.slotId === slot.id;
        const isConfirmingOverwrite = pendingConfirmAction?.type === 'overwrite' && pendingConfirmAction?.slotId === slot.id;
        return `
          <div class="bg-obsidian/85 border border-slate-800 hover:border-slate-700 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition">
            <div class="flex items-center gap-3 min-w-0">
              <div class="flex items-center -space-x-2 shrink-0">
                ${renderSlotHeroAvatar(s.playerHeroId, s.format)}
                ${renderSlotHeroAvatar(s.aiArchetypeId, s.format)}
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-display font-bold text-xs sm:text-sm text-amber-300 truncate max-w-[260px]">${escapeAttr(slot.label)}</span>
                  <span class="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 font-mono text-[10px] font-bold text-amber-300">${formatBadge}</span>
                </div>
                <div class="text-xs text-slate-200 truncate mt-0.5">
                  ${escapeAttr(s.playerName)} <span class="font-mono text-emerald-400">(❤️ ${s.playerLife})</span>
                  <span class="text-slate-500 mx-1">vs.</span>
                  ${escapeAttr(s.aiName)} <span class="font-mono text-red-400">(❤️ ${s.aiLife})</span>
                </div>
                <div class="text-[11px] text-slate-400">
                  ${turnText} • ${escapeAttr(s.phaseLabel)} • ${escapeAttr(formatSavedTimestamp(slot.savedAt))}
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 shrink-0">
              <button type="button" onclick="loadManualSlotById('${escapeAttr(slot.id)}')"
                class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/60 text-amber-200 text-xs font-extrabold transition cursor-pointer">
                ▶️ Load
              </button>
              ${hasActiveMatch ? `
                <button type="button" onclick="overwriteSlotFromModal('${escapeAttr(slot.id)}')"
                  title="Overwrite this slot with your current match"
                  class="px-2.5 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                    isConfirmingOverwrite
                      ? 'bg-amber-600 hover:bg-amber-500 border-amber-300 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  }">
                  ${isConfirmingOverwrite ? 'Confirm Overwrite?' : '🔄 Overwrite'}
                </button>
              ` : ''}
              <button type="button" onclick="exportSlotFromModal('${escapeAttr(slot.id)}')"
                title="Download this slot as a .json file"
                class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-200 text-xs font-bold transition cursor-pointer">
                ⬇️ .JSON
              </button>
              <button type="button" onclick="deleteSlotFromModal('${escapeAttr(slot.id)}')"
                title="Delete this browser save slot"
                class="px-2.5 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                  isConfirmingDelete
                    ? 'bg-red-600 hover:bg-red-500 border-red-400 text-white'
                    : 'bg-obsidian hover:bg-red-950/60 border-slate-700 text-slate-400 hover:text-red-200'
                }">
                ${isConfirmingDelete ? 'Confirm Delete?' : '🗑️'}
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  body.innerHTML = `
    ${activeMatchHtml}
    ${autosaveHtml}

    <section class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Browser Save Slots (${manualSaves.length})
        </h2>
        <span class="text-[11px] text-slate-500">Stored locally in this browser</span>
      </div>
      ${slotsListHtml}
    </section>

    <section id="saveDropZone"
      class="rounded-xl border border-dashed border-sky-500/40 bg-sky-950/15 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition">
      <div>
        <div class="text-xs font-bold text-sky-200">📂 Load from Backup File (.JSON)</div>
        <p class="text-[11px] text-slate-400">Import a previously exported Pitch &amp; Parry <code class="text-sky-300 font-mono">.json</code> file (or drag &amp; drop it onto this dialog).</p>
      </div>
      <button type="button" onclick="triggerImportSaveFile()"
        class="px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-extrabold shadow transition cursor-pointer shrink-0">
        📂 Import .JSON Save
      </button>
    </section>
  `;
}

export function openSaveLoadModal(initialMessage = null) {
  const dlg = document.getElementById('saveLoadModal');
  if (!dlg) return;
  pendingConfirmAction = null;
  customDraftLabel = state ? buildDefaultSaveLabel(state) : '';
  statusBannerState = initialMessage;
  renderSaveLoadStatusBanner();
  renderSaveLoadModal();

  if (typeof dlg.showModal === 'function') {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
  }
}

export function closeSaveLoadModal() {
  const dlg = document.getElementById('saveLoadModal');
  if (!dlg) return;
  pendingConfirmAction = null;
  if (typeof dlg.close === 'function' && dlg.open) {
    dlg.close();
  } else {
    dlg.removeAttribute('open');
  }
}

export function onSaveSlotNameInput(val) {
  customDraftLabel = String(val ?? '');
}

export function handleSaveNewSlotSubmit(event) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  try {
    const input = document.getElementById('saveSlotNameInput');
    const label = input ? input.value : customDraftLabel;
    const saved = saveToNewSlot(label);
    pendingConfirmAction = null;
    customDraftLabel = buildDefaultSaveLabel(state);
    setModalStatus('success', `Saved "${saved.label}" to browser save slots.`);
    renderSaveLoadModal();
    renderSetupSavedGamesBanner();
    updateHeaderSaveButton();
  } catch (err) {
    setModalStatus('error', err.message || 'Could not save match.');
  }
}

export function exportCurrentMatchClick() {
  try {
    const input = document.getElementById('saveSlotNameInput');
    const label = input ? input.value : customDraftLabel;
    const filename = exportCurrentMatchAsJsonFile(label);
    setModalStatus('success', `Downloaded save file "${filename}".`);
  } catch (err) {
    setModalStatus('error', err.message || 'Could not export match.');
  }
}

export function resumeAutosavedMatch() {
  const autosave = readAutosave();
  if (!autosave) {
    openSaveLoadModal({ kind: 'error', message: 'No autosaved match in progress was found.' });
    return;
  }
  try {
    closeSaveLoadModal();
    restoreMatchFromSave(autosave);
  } catch (err) {
    openSaveLoadModal({ kind: 'error', message: err.message || 'Failed to restore autosaved match.' });
  }
}

export function discardAutosaveFromBanner() {
  clearAutosave();
  renderSetupSavedGamesBanner();
  updateHeaderSaveButton();
}

export function loadAutosaveFromModal() {
  resumeAutosavedMatch();
}

export function exportAutosaveFromModal() {
  const autosave = readAutosave();
  if (!autosave) {
    setModalStatus('error', 'Autosave is no longer available.');
    renderSaveLoadModal();
    return;
  }
  try {
    const filename = exportPayloadAsJsonFile(autosave);
    setModalStatus('success', `Downloaded autosave file "${filename}".`);
  } catch (err) {
    setModalStatus('error', err.message || 'Could not export autosave.');
  }
}

export function clearAutosaveFromModal() {
  if (pendingConfirmAction?.type !== 'clear-autosave') {
    pendingConfirmAction = { type: 'clear-autosave' };
    renderSaveLoadModal();
    return;
  }
  pendingConfirmAction = null;
  clearAutosave();
  setModalStatus('info', 'Cleared automatic session save.');
  renderSaveLoadModal();
  renderSetupSavedGamesBanner();
  updateHeaderSaveButton();
}

export function loadManualSlotById(slotId) {
  const slot = getManualSlotById(slotId);
  if (!slot) {
    openSaveLoadModal({ kind: 'error', message: 'That save slot could not be found.' });
    return;
  }
  try {
    closeSaveLoadModal();
    restoreMatchFromSave(slot);
  } catch (err) {
    openSaveLoadModal({ kind: 'error', message: err.message || 'Failed to load save slot.' });
  }
}

export function overwriteSlotFromModal(slotId) {
  if (pendingConfirmAction?.type !== 'overwrite' || pendingConfirmAction?.slotId !== slotId) {
    pendingConfirmAction = { type: 'overwrite', slotId };
    renderSaveLoadModal();
    return;
  }
  try {
    const input = document.getElementById('saveSlotNameInput');
    const typedLabel = input ? input.value.trim() : '';
    const existing = getManualSlotById(slotId);
    const defaultAutoLabel = state ? buildDefaultSaveLabel(state) : '';
    // Keep the slot's custom name unless the user typed a custom non-default name in the input box
    const chosenLabel = typedLabel && typedLabel !== defaultAutoLabel
      ? typedLabel
      : (existing?.label || typedLabel);
    const updated = overwriteManualSlot(slotId, chosenLabel);
    pendingConfirmAction = null;
    setModalStatus('success', `Updated save slot "${updated.label}".`);
    renderSaveLoadModal();
    renderSetupSavedGamesBanner();
    updateHeaderSaveButton();
  } catch (err) {
    pendingConfirmAction = null;
    setModalStatus('error', err.message || 'Could not overwrite save slot.');
  }
}

export function exportSlotFromModal(slotId) {
  const slot = getManualSlotById(slotId);
  if (!slot) {
    setModalStatus('error', 'Save slot not found.');
    renderSaveLoadModal();
    return;
  }
  try {
    const filename = exportPayloadAsJsonFile(slot);
    setModalStatus('success', `Downloaded "${filename}".`);
  } catch (err) {
    setModalStatus('error', err.message || 'Could not export save slot.');
  }
}

export function deleteSlotFromModal(slotId) {
  if (pendingConfirmAction?.type !== 'delete' || pendingConfirmAction?.slotId !== slotId) {
    pendingConfirmAction = { type: 'delete', slotId };
    renderSaveLoadModal();
    return;
  }
  const existing = getManualSlotById(slotId);
  pendingConfirmAction = null;
  deleteManualSlot(slotId);
  setModalStatus('info', `Deleted save slot "${existing?.label || 'Saved Match'}".`);
  renderSaveLoadModal();
  renderSetupSavedGamesBanner();
  updateHeaderSaveButton();
}

export function triggerImportSaveFile() {
  const fileInput = document.getElementById('importSaveFileInput');
  if (!fileInput) return;
  fileInput.value = '';
  fileInput.click();
}

async function importSaveFileObject(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const payload = parseImportedSaveJson(text);
    closeSaveLoadModal();
    restoreMatchFromSave(payload);
  } catch (err) {
    const dlg = document.getElementById('saveLoadModal');
    if (dlg && dlg.open) {
      setModalStatus('error', err.message || 'Failed to import save file.');
    } else {
      openSaveLoadModal({ kind: 'error', message: err.message || 'Failed to import save file.' });
    }
  }
}

export function setupSaveLoadModalBindings() {
  const dlg = document.getElementById('saveLoadModal');
  const fileInput = document.getElementById('importSaveFileInput');

  if (fileInput) {
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) {
        importSaveFileObject(file);
      }
    });
  }

  if (!dlg) return;

  dlg.addEventListener('close', () => {
    dlg.returnValue = '';
    pendingConfirmAction = null;
  });

  // Fallback for browsers without native <dialog closedby="any"> support (e.g. Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutsideInner = (event) => {
      const inner = dlg.querySelector('.fab-dialog-inner');
      if (!inner) return event.target === dlg;
      const rect = inner.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    dlg.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutsideInner(e);
    });
    dlg.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutsideInner(e)) {
        dlg.close();
      }
      pressedOutside = false;
    });
  }

  // Drag-and-drop JSON save file support directly on the Save/Load dialog
  dlg.addEventListener('dragover', (e) => {
    e.preventDefault();
    const dropZone = document.getElementById('saveDropZone');
    if (dropZone) {
      dropZone.classList.add('border-amber-400', 'bg-amber-500/15');
    }
  });

  dlg.addEventListener('dragleave', (e) => {
    if (!dlg.contains(e.relatedTarget)) {
      const dropZone = document.getElementById('saveDropZone');
      if (dropZone) {
        dropZone.classList.remove('border-amber-400', 'bg-amber-500/15');
      }
    }
  });

  dlg.addEventListener('drop', (e) => {
    e.preventDefault();
    const dropZone = document.getElementById('saveDropZone');
    if (dropZone) {
      dropZone.classList.remove('border-amber-400', 'bg-amber-500/15');
    }
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      importSaveFileObject(file);
    }
  });
}
