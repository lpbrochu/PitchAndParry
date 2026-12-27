import ARCHETYPES from './data/heroes.json';
import { PLAYER_HEROES, getPlayerHero } from './data/playerHeroes.js';
import { ALLY_PRESET_GROUPS } from './data/allies.js';
import { ART_LIBRARY } from './data/fallbackArt.js';
import { DISEASE_TOKENS, DISEASE_TOKEN_ORDER, EMBODIMENT_OF_EARTH_TOKEN, EMBODIMENT_OF_LIGHTNING_TOKEN, FROSTBITE_TOKEN, LIGHTNING_FLOW_TOKEN, MARKED_TOKEN, RUNECHANT_TOKEN, SILVER_TOKEN, SOUL_SHACKLE_TOKEN, SPECTRAL_SHIELD_TOKEN } from './data/tokens.js';
import { escapeAttr, renderFabCard, renderHeroCard } from './cards.js';
import {
  clearInspectCache,
  filters,
  getHeroIntellect,
  getHeroLife,
  historyStack,
  registerInspectableCard,
  setupConfig,
  state,
} from './state.js';
import {
  formatSavedTimestamp,
  listManualSaves,
  persistAutosave,
  readAutosave,
} from './storage.js';

export function updateUndoButton() {
  const btn = document.getElementById('undoBtn');
  if (btn) btn.disabled = historyStack.length === 0;
}

export function updateHeaderFormatBadge() {
  const badge = document.getElementById('headerFormatBadge');
  if (!badge) return;
  badge.textContent = setupConfig.format === 'sage'
    ? `SILVER AGE • ${setupConfig.startingLife} HP`
    : `CLASSIC CONSTRUCTED • ${setupConfig.startingLife} HP`;
}

export function syncSetupControlsUI() {
  const lifeInput = document.getElementById('customLifeInput');
  if (lifeInput) lifeInput.value = setupConfig.startingLife;

  const arch = getPlayerHero(setupConfig.playerHeroId);
  const defaultSageLife = arch ? getHeroLife(arch, 'sage') : 20;
  const defaultCCLife = arch ? getHeroLife(arch, 'cc') : 40;
  const isStandardSage = setupConfig.format === 'sage' && setupConfig.startingLife === defaultSageLife;
  const isStandardCC = setupConfig.format === 'cc' && setupConfig.startingLife === defaultCCLife;

  const presetSage = document.getElementById('presetSage');
  if (presetSage) {
    presetSage.className = `py-2 px-3 rounded-xl border text-xs font-bold transition flex flex-col items-center justify-center leading-tight ${
      isStandardSage ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-obsidian border-slate-700 text-slate-300 hover:border-slate-500'
    }`;
  }
  const presetCC = document.getElementById('presetCC');
  if (presetCC) {
    presetCC.className = `py-2 px-3 rounded-xl border text-xs font-bold transition flex flex-col items-center justify-center leading-tight ${
      isStandardCC ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-obsidian border-slate-700 text-slate-300 hover:border-slate-500'
    }`;
  }

  const note = document.getElementById('formatDetailNote');
  if (note) {
    note.textContent = setupConfig.format === 'sage'
      ? 'Silver Age (SAGE): Young Hero • 20 HP • Common, Rare & Basic'
      : 'Classic Constructed (CC): Adult Hero • 40 HP • Full Tournament Pool';
  }

  const firstPlayerBtn = document.getElementById('firstPlayerBtn');
  if (firstPlayerBtn) {
    firstPlayerBtn.className = `px-4 py-2 rounded-lg text-xs font-bold border transition ${
      setupConfig.firstPlayer === 'player' ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-slateforge border-slate-700 text-slate-300'
    }`;
  }
  const firstAiBtn = document.getElementById('firstAiBtn');
  if (firstAiBtn) {
    firstAiBtn.className = `px-4 py-2 rounded-lg text-xs font-bold border transition ${
      setupConfig.firstPlayer === 'ai' ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-slateforge border-slate-700 text-slate-300 hover:border-slate-500'
    }`;
  }

  [0, 2, 3, 4].forEach((val) => {
    const btn = document.getElementById(`abSideboard${val}`);
    if (!btn) return;
    const active = (setupConfig.aiArcaneBarrier || 0) === val;
    btn.className = `px-3 py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
      active
        ? (val === 0 ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-purple-500/25 border-purple-400 text-purple-100')
        : 'bg-slateforge border-slate-700 text-slate-300 hover:border-purple-400'
    }`;
  });

  updateHeaderFormatBadge();
  renderSetupArchetypes();
}

export function updateHeaderSaveButton() {
  const btn = document.getElementById('headerSaveLoadBtn');
  const labelEl = document.getElementById('headerSaveLoadLabel');
  const countEl = document.getElementById('headerSaveLoadCount');
  if (!btn || !labelEl || !countEl) return;

  const manualCount = listManualSaves().length;
  const hasAutosave = !!readAutosave();

  if (state) {
    labelEl.textContent = 'Save / Load';
    btn.title = state.gameOver
      ? 'Save final match snapshot or load another saved match'
      : 'Match autosaved automatically • Click to manage save slots or export .JSON';
    if (manualCount > 0) {
      countEl.textContent = String(manualCount);
      countEl.classList.remove('hidden');
    } else {
      countEl.classList.add('hidden');
    }
  } else {
    const totalAvailable = manualCount + (hasAutosave ? 1 : 0);
    labelEl.textContent = totalAvailable > 0 ? 'Saved Games' : 'Load Save';
    btn.title = 'Resume a saved match or import a .JSON save file';
    if (totalAvailable > 0) {
      countEl.textContent = String(totalAvailable);
      countEl.classList.remove('hidden');
    } else {
      countEl.classList.add('hidden');
    }
  }
}

function renderMiniHeroAvatar(archId, format) {
  const arch = getPlayerHero(archId);
  if (!arch) {
    return '<div class="w-9 h-11 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center text-sm shrink-0">⚔️</div>';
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

export function renderSetupSavedGamesBanner() {
  const slot = document.getElementById('setupSavedMatchBanner');
  if (!slot) return;

  const autosave = readAutosave();
  const manualSaves = listManualSaves();

  if (autosave) {
    const s = autosave.summary;
    const turnLabel = s.isTurnZero ? 'Turn 0 (Opening)' : `Turn ${s.turnNumber}`;
    const formatBadge = s.format === 'cc' ? 'CC' : 'SAGE';
    slot.innerHTML = `
      <div class="bg-gradient-to-r from-emerald-950/60 via-obsidian to-amber-950/40 border border-emerald-500/45 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5 shadow-lg">
        <div class="flex items-center gap-3 min-w-0">
          <div class="flex items-center -space-x-2 shrink-0">
            ${renderMiniHeroAvatar(s.playerHeroId, s.format)}
            ${renderMiniHeroAvatar(s.aiArchetypeId, s.format)}
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider">
                ⚡ Match in Progress (Autosaved)
              </span>
              <span class="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 font-mono text-[10px] font-bold text-amber-300">${formatBadge}</span>
              <span class="text-[11px] text-slate-400">${escapeAttr(formatSavedTimestamp(autosave.savedAt))}</span>
            </div>
            <div class="text-sm sm:text-base font-display font-bold text-white mt-1 truncate">
              ${escapeAttr(s.playerName)} <span class="font-mono text-xs text-emerald-400">(❤️ ${s.playerLife})</span>
              <span class="text-slate-500 font-sans text-xs mx-1">vs.</span>
              ${escapeAttr(s.aiName)} <span class="font-mono text-xs text-red-400">(❤️ ${s.aiLife})</span>
            </div>
            <div class="text-[11px] text-slate-300 mt-0.5">
              <strong>${turnLabel}</strong> • ${escapeAttr(s.phaseLabel)} • AI Hand: ${s.aiHandCount} • AI Deck: ${s.aiDeckCount}
            </div>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onclick="resumeAutosavedMatch()"
            class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold tracking-wide shadow-md transition cursor-pointer">
            ▶️ Resume Match
          </button>
          <button type="button" onclick="openSaveLoadModal()"
            class="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-bold transition cursor-pointer">
            📂 Saved Games${manualSaves.length > 0 ? ` (${manualSaves.length})` : ''}
          </button>
          <button type="button" onclick="discardAutosaveFromBanner()"
            title="Discard autosaved match"
            class="px-2.5 py-2.5 rounded-xl bg-obsidian hover:bg-red-950/60 border border-slate-700 hover:border-red-500/50 text-slate-400 hover:text-red-200 text-xs font-bold transition cursor-pointer">
            ✕ Discard
          </button>
        </div>
      </div>
    `;
    return;
  }

  if (manualSaves.length > 0) {
    const latest = manualSaves[0];
    const s = latest.summary;
    slot.innerHTML = `
      <div class="bg-obsidian/85 border border-amber-500/35 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="flex items-center -space-x-2 shrink-0">
            ${renderMiniHeroAvatar(s.playerHeroId, s.format)}
            ${renderMiniHeroAvatar(s.aiArchetypeId, s.format)}
          </div>
          <div class="min-w-0">
            <div class="text-xs font-bold text-amber-300 flex flex-wrap items-center gap-1.5">
              <span>💾 ${manualSaves.length} Saved Match${manualSaves.length === 1 ? '' : 'es'} Available</span>
              <span class="text-[11px] font-normal text-slate-400">• Latest: ${escapeAttr(formatSavedTimestamp(latest.savedAt))}</span>
            </div>
            <div class="text-xs sm:text-sm font-semibold text-white truncate mt-0.5">
              ${escapeAttr(latest.label)} <span class="text-slate-400 font-normal">(${escapeAttr(s.phaseLabel)} • ❤️ ${s.playerLife} vs ❤️ ${s.aiLife})</span>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button type="button" onclick="loadManualSlotById('${escapeAttr(latest.id)}')"
            class="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/60 text-amber-200 text-xs font-extrabold transition cursor-pointer">
            ▶️ Load Latest
          </button>
          <button type="button" onclick="openSaveLoadModal()"
            class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer">
            📂 All Saves &amp; Import
          </button>
        </div>
      </div>
    `;
    return;
  }

  slot.innerHTML = `
    <div class="bg-obsidian/65 border border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs text-slate-400">
        💾 Matches in progress autosave automatically. Have a exported <code class="text-amber-300 font-mono">.json</code> save file?
      </span>
      <button type="button" onclick="openSaveLoadModal()"
        class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-bold transition cursor-pointer">
        📂 Import / Load Save
      </button>
    </div>
  `;
}

export function renderHeroClassFilters() {
  const container = document.getElementById('heroClassFilters');
  if (!container) return;
  const classes = ['All', ...new Set(Object.values(ARCHETYPES).map((a) => a.classGroup || a.classLabel))];
  container.innerHTML = classes.map((cls) => {
    const active = filters.heroClass === cls;
    return `
      <button type="button" onclick="selectHeroClassFilter('${cls}')"
        class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border whitespace-nowrap transition cursor-pointer ${
          active
            ? 'bg-amber-500/20 border-amber-500 text-amber-300'
            : 'bg-obsidian border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
        }">${cls}</button>
    `;
  }).join('');
}

export function renderPlayerHeroPicker() {
  const select = document.getElementById('playerHeroSelect');
  const thumb = document.getElementById('playerHeroThumb');
  if (!select) return;

  const isSage = setupConfig.format === 'sage';
  const allHeroes = Object.values(PLAYER_HEROES);
  if (!getPlayerHero(setupConfig.playerHeroId) && allHeroes.length > 0) {
    setupConfig.playerHeroId = allHeroes[0].id;
  }

  const byClass = new Map();
  for (const arch of allHeroes) {
    const grp = arch.classGroup || arch.classLabel || 'Other';
    if (!byClass.has(grp)) byClass.set(grp, []);
    byClass.get(grp).push(arch);
  }

  const sortedGroups = [...byClass.keys()].sort((a, b) => a.localeCompare(b));
  select.innerHTML = sortedGroups.map((grp) => {
    const heroesInGroup = byClass.get(grp).sort((a, b) => {
      const aName = isSage ? a.youngName : a.adultName;
      const bName = isSage ? b.youngName : b.adultName;
      return aName.localeCompare(bName);
    });
    const options = heroesInGroup.map((arch) => {
      const name = isSage ? arch.youngName : arch.adultName;
      const hp = getHeroLife(arch, setupConfig.format);
      const selectedAttr = arch.id === setupConfig.playerHeroId ? ' selected' : '';
      return `<option value="${escapeAttr(arch.id)}"${selectedAttr}>${name} (${hp} HP)</option>`;
    }).join('');
    return `<optgroup label="${escapeAttr(grp)}">${options}</optgroup>`;
  }).join('');

  const selectedArch = getPlayerHero(setupConfig.playerHeroId);
  if (selectedArch) {
    setupConfig.playerName = isSage ? selectedArch.youngName : selectedArch.adultName;
  }

  if (thumb && selectedArch) {
    const displayName = isSage ? selectedArch.youngName : selectedArch.adultName;
    const imgUrl = isSage ? selectedArch.youngImg : selectedArch.adultImg;
    const artSvg = ART_LIBRARY[selectedArch.heroArt] || ART_LIBRARY.ninja_hero;
    const mediaHtml = imgUrl
      ? `<img src="${escapeAttr(imgUrl)}" alt="${escapeAttr(displayName)}" width="450" height="628"
          class="w-full h-full object-cover object-top"
          onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
        <div class="hidden w-full h-full">${artSvg}</div>`
      : `<div class="w-full h-full">${artSvg}</div>`;
    thumb.innerHTML = `
      <button type="button" onclick="inspectSetupHeroCard('${escapeAttr(selectedArch.id)}')"
        title="Click to zoom ${escapeAttr(displayName)}"
        class="group w-10 h-11 rounded-lg overflow-hidden border border-emerald-500/60 hover:border-amber-400 relative bg-slate-950 cursor-zoom-in transition block">
        ${mediaHtml}
        <span class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-xs" aria-hidden="true">🔍</span>
      </button>
    `;
  }
}

export function renderSetupArchetypes() {
  const grid = document.getElementById('archetypeGrid');
  const isSage = setupConfig.format === 'sage';
  renderPlayerHeroPicker();
  renderHeroClassFilters();

  const allHeroes = Object.values(ARCHETYPES);
  const filtered = allHeroes.filter((arch) => {
    if (filters.heroClass !== 'All' && (arch.classGroup || arch.classLabel) !== filters.heroClass) return false;
    if (filters.heroQuery) {
      const wepName = (isSage && arch.sageWeapon) ? arch.sageWeapon.name : arch.weapon.name;
      const hay = `${arch.youngName} ${arch.adultName} ${arch.classLabel} ${arch.shortName} ${arch.subtitle} ${wepName}`.toLowerCase();
      if (!hay.includes(filters.heroQuery)) return false;
    }
    return true;
  });

  const countEl = document.getElementById('heroCountLabel');
  if (countEl) {
    countEl.textContent = filtered.length === allHeroes.length
      ? `${allHeroes.length}`
      : `${filtered.length} of ${allHeroes.length}`;
  }

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full py-8 text-center text-xs text-slate-400 bg-obsidian/60 rounded-xl border border-dashed border-slate-800">
        No heroes match "<strong>${escapeAttr(filters.heroQuery)}</strong>". Try clearing your search or selecting <strong>All</strong>.
      </div>
    `;
  } else {
    grid.innerHTML = filtered.map((arch, idx) => {
      const selected = setupConfig.archetypeId === arch.id;
      const displayName = isSage ? arch.youngName : arch.adultName;
      const imgUrl = isSage ? arch.youngImg : arch.adultImg;
      const artSvg = ART_LIBRARY[arch.heroArt] || ART_LIBRARY.ninja_hero;
      const hpVal = getHeroLife(arch, setupConfig.format);
      const intVal = getHeroIntellect(arch, setupConfig.format);

      return `
        <div onclick="selectArchetype('${arch.id}')" role="button" tabindex="0"
          onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();selectArchetype('${arch.id}');}"
          class="text-left p-2.5 rounded-xl border transition flex items-center gap-3 cursor-pointer ${
            selected
              ? 'bg-red-950/45 border-amber-500 shadow-lg shadow-amber-950/30'
              : 'bg-obsidian/85 border-slate-800 hover:border-slate-600'
          }">
          <button type="button" onclick="event.stopPropagation(); selectArchetype('${arch.id}'); inspectSetupHeroCard('${arch.id}');"
            title="Click to zoom ${escapeAttr(displayName)}"
            class="group w-14 h-[78px] rounded-lg overflow-hidden border border-amber-500/50 hover:border-amber-400 shrink-0 relative bg-slate-950 cursor-zoom-in transition">
            <img src="${escapeAttr(imgUrl)}" alt="${escapeAttr(displayName)}" width="450" height="628" loading="lazy" decoding="async"
              class="w-full h-full object-cover object-top"
              onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
            <div class="hidden w-full h-full">${artSvg}</div>
            <span class="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/80 text-[9px] font-mono font-bold text-amber-300">#${idx + 1}</span>
            <span class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-sm" aria-hidden="true">🔍</span>
          </button>
          <div class="flex-1 min-w-0">
            <div class="flex items-center justify-between gap-1.5">
              <span class="font-display font-bold text-sm text-white truncate">${displayName}</span>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700 shrink-0">${arch.shortName}</span>
            </div>
            <div class="text-[10px] text-amber-400/90 font-semibold mt-0.5 truncate">
              ${arch.classLabel} • ❤️ ${hpVal} • 🧠 ${intVal} • ${(isSage && arch.sageWeapon) ? arch.sageWeapon.name : arch.weapon.name}
            </div>
            <p class="text-[11px] text-slate-400 mt-0.5 line-clamp-2 leading-snug">${arch.subtitle}</p>
          </div>
        </div>
      `;
    }).join('');
  }

  const previewSlot = document.getElementById('setupHeroPreviewSlot');
  if (previewSlot) {
    previewSlot.innerHTML = renderHeroCard(ARCHETYPES[setupConfig.archetypeId], setupConfig.format, 'compact');
  }
  renderSetupSavedGamesBanner();
  updateHeaderSaveButton();
}

export function showGameOverModal(playerWon) {
  document.getElementById('gameOverIcon').textContent = playerWon ? '🏆' : '⚔️';
  document.getElementById('gameOverTitle').textContent = playerWon ? 'VICTORY IN THE ARENA!' : 'DEFEAT IN THE ARENA';
  document.getElementById('gameOverSubtitle').textContent = playerWon
    ? `You defeated ${state.ai.name} with ${state.player.life} HP remaining.`
    : `${state.ai.name} outlasted your defenses with ${state.ai.life} HP left.`;
  document.getElementById('gameOverModal').classList.remove('hidden');
}

export function closeGameOverModal() {
  document.getElementById('gameOverModal').classList.add('hidden');
}

export function toggleRulesModal(show) {
  const modal = document.getElementById('rulesModal');
  if (show) modal.classList.remove('hidden');
  else modal.classList.add('hidden');
}

export function renderAIDiseaseTokens() {
  const bar = document.getElementById('aiDiseaseTokensBar');
  if (!bar) return;

  const tokens = state.ai.tokens || { bloodrot: 0, frailty: 0, inertia: 0 };
  const activeKeys = DISEASE_TOKEN_ORDER.filter((k) => (tokens[k] || 0) > 0);
  const runechants = state.ai.runechants || 0;
  const embodimentOfEarth = state.ai.embodimentOfEarth || 0;
  const earthBanishedCount = (state.ai.banished || []).filter(
    (c) => c?.isEarth || (c?.cardType || '').toLowerCase().includes('earth'),
  ).length;
  const spectralShields = state.ai.spectralShields || 0;
  const spectralShieldCounters = state.ai.spectralShieldCounters || 0;
  const mordredBonus = state.ai.mordredTideBonus || 0;
  const nextAtkBuff = state.ai.nextAttackBuff;
  const nextWepBuff = state.ai.nextWeaponBuff;
  const highOctane = !!state.ai.highOctaneActive;
  const intimidatedCount = state.ai.intimidated?.length || 0;

  const extraBadges = [];
  if (intimidatedCount > 0) {
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-red-950/70 border-red-500/60 text-red-200 text-xs font-bold">
        <span>😱 Intimidated</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-amber-300">×${intimidatedCount} face-down</span>
        <span class="text-[10px] opacity-80">(returns end of turn)</span>
      </div>
    `);
  }
  if (spectralShields > 0) {
    const shieldList = Array.isArray(state.ai.spectralShieldList) && state.ai.spectralShieldList.length === spectralShields
      ? state.ai.spectralShieldList
      : Array.from({ length: spectralShields }, (_, i) => ({ counters: i === 0 ? spectralShieldCounters : 0 }));
    const buffedShields = shieldList.filter((s) => (s.counters || 0) > 0);
    const counterSummary = buffedShields.length > 0
      ? buffedShields.map((s) => `+${s.counters}`).join(', ')
      : '';
    const ssKey = registerInspectableCard(
      SPECTRAL_SHIELD_TOKEN,
      `WARD ×${spectralShields}${spectralShieldCounters > 0 ? ` • +${spectralShieldCounters} COUNTER${spectralShieldCounters === 1 ? '' : 'S'}` : ''}`,
      'bg-cyan-500 text-slate-950',
    );
    extraBadges.push(`
      <div class="flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border bg-cyan-950/70 border-cyan-400/60 text-cyan-200">
        <button type="button" onclick="openCardInspectByKey('${ssKey}')" title="Click to zoom Spectral Shield"
          class="flex items-center gap-2 text-left cursor-zoom-in group">
          <img src="${escapeAttr(SPECTRAL_SHIELD_TOKEN.img)}" alt="Spectral Shield" width="450" height="628" loading="lazy" decoding="async"
            class="w-7 h-10 rounded object-cover border border-white/25 shrink-0 group-hover:scale-105 transition"
            onerror="this.style.display='none';" />
          <div>
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs font-bold text-white">🛡️ Spectral Shield</span>
              <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-cyan-300">×${spectralShields}</span>
              ${buffedShields.length > 0 ? `
                <span class="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 font-mono text-[10px] font-extrabold text-amber-200">
                  +${spectralShieldCounters}⚔️ (${counterSummary})
                </span>
              ` : ''}
            </div>
            <div class="text-[10px] opacity-85 leading-tight">
              Ward ${spectralShields} total${buffedShields.length > 0 ? ` • ${buffedShields.length} shield${buffedShields.length === 1 ? '' : 's'} with +1 counters` : ' (destroys to prevent dmg)'}
            </div>
          </div>
        </button>
      </div>
    `);
  }
  if (embodimentOfEarth > 0) {
    const eoeKey = registerInspectableCard(EMBODIMENT_OF_EARTH_TOKEN, `ACTIVE ×${embodimentOfEarth}`, 'bg-emerald-500 text-slate-950');
    extraBadges.push(`
      <div class="flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border bg-emerald-950/70 border-emerald-500/60 text-emerald-200">
        <button type="button" onclick="openCardInspectByKey('${eoeKey}')" title="Click to zoom Embodiment of Earth"
          class="flex items-center gap-2 text-left cursor-zoom-in group">
          <img src="${escapeAttr(EMBODIMENT_OF_EARTH_TOKEN.img)}" alt="Embodiment of Earth" width="450" height="628" loading="lazy" decoding="async"
            class="w-7 h-10 rounded object-cover border border-white/25 shrink-0 group-hover:scale-105 transition"
            onerror="this.style.display='none';" />
          <div>
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-bold text-white">🌿 Embodiment of Earth</span>
              <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-emerald-300">×${embodimentOfEarth}</span>
            </div>
            <div class="text-[10px] opacity-85 leading-tight">+${embodimentOfEarth}🛡️ on non-attack & Earth blocks</div>
          </div>
        </button>
      </div>
    `);
  }
  if (state.ai.archetypeId === 'florian' && earthBanishedCount > 0) {
    const online = earthBanishedCount >= 4;
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${online ? 'bg-emerald-950/80 border-emerald-400/70 text-emerald-200' : 'bg-slate-900/80 border-emerald-700/50 text-emerald-300/90'} text-xs font-bold">
        <span>🌱 Earth Banished</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] ${online ? 'text-emerald-300' : 'text-slate-300'}">${earthBanishedCount}/4${online ? ' ✓' : ''}</span>
        <span class="text-[10px] opacity-80">${online ? '(+1 token per trigger!)' : '(Decompose to unlock +1)'}</span>
      </div>
    `);
  }
  if (runechants > 0) {
    const rcKey = registerInspectableCard(RUNECHANT_TOKEN, `ACTIVE ×${runechants}`, 'bg-purple-500 text-white');
    extraBadges.push(`
      <div class="flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border bg-purple-950/70 border-purple-500/60 text-purple-200">
        <button type="button" onclick="openCardInspectByKey('${rcKey}')" title="Click to zoom Runechant"
          class="flex items-center gap-2 text-left cursor-zoom-in group">
          <img src="${escapeAttr(RUNECHANT_TOKEN.img)}" alt="Runechant" width="450" height="628" loading="lazy" decoding="async"
            class="w-7 h-10 rounded object-cover border border-white/25 shrink-0 group-hover:scale-105 transition"
            onerror="this.style.display='none';" />
          <div>
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-bold text-white">✨ Runechant</span>
              <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-purple-300">×${runechants}</span>
            </div>
            <div class="text-[10px] opacity-85 leading-tight">${runechants} Arcane on next attack</div>
          </div>
        </button>
      </div>
    `);
  }
  if (mordredBonus > 0) {
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-violet-950/70 border-violet-500/60 text-violet-200 text-xs font-bold">
        <span>🌊 Mordred Tide</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-amber-300">+${mordredBonus} Runechant/trigger</span>
      </div>
    `);
  }
  const soulShackles = state.ai.soulShackles || 0;
  if (soulShackles > 0) {
    const ssKey = registerInspectableCard(SOUL_SHACKLE_TOKEN, `ACTIVE ×${soulShackles}`, 'bg-fuchsia-600 text-white');
    const bloodDebtCount = (state.ai.banished || []).filter((c) => c && c.bloodDebt).length;
    extraBadges.push(`
      <div class="flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border bg-fuchsia-950/70 border-fuchsia-500/60 text-fuchsia-200">
        <button type="button" onclick="openCardInspectByKey('${ssKey}')" title="Click to zoom Soul Shackle"
          class="flex items-center gap-2 text-left cursor-zoom-in group">
          <img src="${escapeAttr(SOUL_SHACKLE_TOKEN.img)}" alt="Soul Shackle" width="450" height="628" loading="lazy" decoding="async"
            class="w-7 h-10 rounded object-cover border border-white/25 shrink-0 group-hover:scale-105 transition"
            onerror="this.style.display='none';" />
          <div>
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-bold text-white">⛓️ Soul Shackle</span>
              <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-fuchsia-300">×${soulShackles}</span>
            </div>
            <div class="text-[10px] opacity-85 leading-tight">Banishes ${soulShackles}/turn${bloodDebtCount > 0 ? ` • 🩸 ${bloodDebtCount} Blood Debt` : ''}</div>
          </div>
        </button>
      </div>
    `);
  }
  if (state.ai.archetypeId === 'teklovossen') {
    const ascended = !!state.ai.singularityAscended;
    const evoCount = ascended ? 4 : (state.ai.equipment || []).filter((eq) => eq.isEvo && !eq.broken).length;
    const levelerDesc = evoCount === 0
      ? 'Leveler locked'
      : `Leveler ${evoCount >= 4 ? 3 : 2}⚔️ · ${evoCount >= 2 ? 1 : 3}r${evoCount >= 3 ? ' + GA' : ''}`;
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${ascended ? 'bg-sky-950/85 border-sky-400/80 text-sky-100' : 'bg-slate-900/80 border-sky-600/60 text-sky-200'} text-xs font-bold">
        <span>🤖 ${ascended ? 'Mechropotent' : 'Evos Equipped'}</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-sky-300">${evoCount}/4</span>
        <span class="text-[10px] opacity-80">(${levelerDesc})</span>
      </div>
    `);
  }
  const ampThisTurn = state.ai.ampThisTurn || 0;
  if (ampThisTurn > 0) {
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-yellow-950/75 border-yellow-400/70 text-yellow-100 text-xs font-bold">
        <span>⚡ Amp</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-yellow-300">+${ampThisTurn} Arcane</span>
      </div>
    `);
  }
  const activeSigils = Array.isArray(state.ai.activeSigils) ? state.ai.activeSigils : [];
  if (activeSigils.length > 0) {
    const names = activeSigils.map((c) => c.name.replace(/\s*\([^)]*\)\s*$/, '')).join(', ');
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-indigo-950/75 border-indigo-400/70 text-indigo-100 text-xs font-bold">
        <span>✨ Sigil Aura</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-indigo-300">${names} (Volzar 0 cost)</span>
      </div>
    `);
  }
  const lightningCount = state.ai.lightningCardsPlayedThisTurn || 0;
  if (state.ai.archetypeId === 'oscilio' && lightningCount > 0) {
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-cyan-950/75 border-cyan-400/70 text-cyan-100 text-xs font-bold">
        <span>⚡ Lightning Chain</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-cyan-300">×${lightningCount} (Volzar +${lightningCount}${activeSigils.length > 0 ? ', 0 cost' : ''})</span>
      </div>
    `);
  }
  if (nextWepBuff) {
    const parts = [];
    if (nextWepBuff.power) parts.push(`+${nextWepBuff.power}⚔️`);
    if (nextWepBuff.goAgain) parts.push('Go Again');
    if (nextWepBuff.allWeaponsThisTurn) parts.push('Both Sabers');
    if (nextWepBuff.onHitDraw) parts.push('Hit: Draw & GA');
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-amber-950/70 border-amber-500/60 text-amber-200 text-xs font-bold">
        <span>🗡️ ${nextWepBuff.allWeaponsThisTurn ? 'Sabers Buff' : 'Next Weapon'}</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-amber-300">${parts.join(' • ')}</span>
      </div>
    `);
  }
  if (nextAtkBuff) {
    const parts = [];
    if (nextAtkBuff.power) parts.push(`+${nextAtkBuff.power}⚔️`);
    if (nextAtkBuff.goAgain) parts.push('Go Again');
    if (nextAtkBuff.dominate) parts.push('Dominate');
    if (nextAtkBuff.bonusDamageOnHit) parts.push(`Hit: +${nextAtkBuff.bonusDamageOnHit}💥`);
    if (nextAtkBuff.createsBloodrotOnHit) parts.push('Hit: Bloodrot');
    if (nextAtkBuff.createsFrailtyOnHit) parts.push('Hit: Frailty');
    if (nextAtkBuff.createsInertiaOnHit) parts.push('Hit: Inertia');
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-amber-950/70 border-amber-500/60 text-amber-200 text-xs font-bold">
        <span>${nextAtkBuff.arrowOnly ? '🏹 Next Arrow' : typeof nextAtkBuff.maxCost === 'number' ? `⚔️ Next Attack (Cost ≤ ${nextAtkBuff.maxCost})` : '⚔️ Next Attack'}</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-amber-300">${parts.join(' • ')}</span>
      </div>
    `);
  }
  if (highOctane) {
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-cyan-950/70 border-cyan-500/60 text-cyan-200 text-xs font-bold">
        <span>⚡ High Octane</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] text-cyan-300">+1 AP on Boost</span>
      </div>
    `);
  }

  const aiMarkedBtn = document.getElementById('aiMarkedToggleBtn');
  if (aiMarkedBtn) {
    aiMarkedBtn.textContent = state.ai.marked ? '🎯 Marked' : '🎯 Mark';
    aiMarkedBtn.className = state.ai.marked
      ? 'px-2 py-1 rounded-lg bg-red-600/30 border border-red-400 text-[10px] font-extrabold text-red-100 transition cursor-pointer'
      : 'px-2 py-1 rounded-lg bg-obsidian border border-slate-700 hover:border-red-500/70 text-[10px] font-bold text-red-300 transition cursor-pointer';
  }
  if (state.ai.marked) {
    const mkKey = registerInspectableCard(MARKED_TOKEN, 'MARKED', 'bg-red-500 text-white');
    extraBadges.push(`
      <div class="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${MARKED_TOKEN.badgeClass}">
        <button type="button" onclick="openCardInspectByKey('${mkKey}')" title="Click to inspect Marked"
          class="flex items-center gap-1.5 text-left cursor-zoom-in">
          <span class="text-sm leading-none">${MARKED_TOKEN.icon}</span>
          <div>
            <div class="text-xs font-extrabold text-white leading-tight">Marked</div>
            <div class="text-[10px] text-red-200/90 leading-tight">Clears when hit</div>
          </div>
        </button>
        <button type="button" onclick="toggleHeroMarked('ai')" title="Clear Marked from opponent"
          class="ml-1 px-2 py-1 rounded-lg bg-black/40 hover:bg-black/70 text-[10px] font-bold text-red-100 cursor-pointer">
          Clear
        </button>
      </div>
    `);
  }
  const eolCount = state.ai.embodimentOfLightning || 0;
  if (eolCount > 0) {
    const eolKey = registerInspectableCard(EMBODIMENT_OF_LIGHTNING_TOKEN, `ACTIVE ×${eolCount}`, 'bg-sky-400 text-slate-950');
    extraBadges.push(`
      <div class="flex items-center gap-2 p-1.5 pr-2 rounded-xl border bg-sky-950/75 border-sky-400/60 text-sky-100">
        <button type="button" onclick="openCardInspectByKey('${eolKey}')" title="Click to inspect Embodiment of Lightning"
          class="flex items-center gap-2 text-left cursor-zoom-in group">
          <img src="${escapeAttr(EMBODIMENT_OF_LIGHTNING_TOKEN.img)}" alt="Embodiment of Lightning" width="450" height="628" loading="lazy" decoding="async"
            class="w-7 h-10 rounded object-cover border border-sky-300/60 shrink-0 group-hover:scale-105 transition"
            onerror="this.style.display='none';" />
          <div>
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-bold text-white">⚡ Embodiment of Lightning</span>
              <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${eolCount}</span>
            </div>
            <div class="text-[10px] opacity-85 leading-tight">${EMBODIMENT_OF_LIGHTNING_TOKEN.shortEffect}</div>
          </div>
        </button>
        <div class="flex flex-col gap-0.5 ml-1">
          <button type="button" onclick="adjustAIEmbodimentOfLightning(1)" title="Add Embodiment of Lightning"
            class="w-5 h-5 rounded bg-black/40 hover:bg-black/70 text-[10px] font-bold text-white flex items-center justify-center cursor-pointer">+</button>
          <button type="button" onclick="adjustAIEmbodimentOfLightning(-1)" title="Remove Embodiment of Lightning"
            class="w-5 h-5 rounded bg-black/40 hover:bg-black/70 text-[10px] font-bold text-slate-300 flex items-center justify-center cursor-pointer">-</button>
        </div>
      </div>
    `);
  }
  const lfCount = state.ai.lightningFlow || 0;
  if (lfCount > 0) {
    const lfKey = registerInspectableCard(LIGHTNING_FLOW_TOKEN, `ACTIVE ×${lfCount}`, 'bg-cyan-400 text-slate-950');
    extraBadges.push(`
      <div class="flex items-center gap-2 p-1.5 pr-2 rounded-xl border bg-cyan-950/75 border-cyan-400/60 text-cyan-100">
        <button type="button" onclick="openCardInspectByKey('${lfKey}')" title="Click to inspect Lightning Flow"
          class="flex items-center gap-2 text-left cursor-zoom-in group">
          <div>
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-bold text-white">⚡ Lightning Flow</span>
              <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${lfCount}</span>
            </div>
            <div class="text-[10px] opacity-85 leading-tight">${LIGHTNING_FLOW_TOKEN.shortEffect}</div>
          </div>
        </button>
        <div class="flex flex-col gap-0.5 ml-1">
          <button type="button" onclick="adjustAILightningFlow(1)" title="Add Lightning Flow"
            class="w-5 h-5 rounded bg-black/40 hover:bg-black/70 text-[10px] font-bold text-white flex items-center justify-center cursor-pointer">+</button>
          <button type="button" onclick="adjustAILightningFlow(-1)" title="Remove Lightning Flow"
            class="w-5 h-5 rounded bg-black/40 hover:bg-black/70 text-[10px] font-bold text-slate-300 flex items-center justify-center cursor-pointer">-</button>
        </div>
      </div>
    `);
  }
  const soulCount = Array.isArray(state.ai.soul) ? state.ai.soul.length : 0;
  if (soulCount > 0 || state.ai.chargedThisTurn) {
    extraBadges.push(`
      <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-amber-950/70 border-amber-400/60 text-amber-100 text-xs font-bold">
        <span>☀️ Soul</span>
        <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${soulCount}</span>
        ${state.ai.chargedThisTurn ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-[10px] font-extrabold text-amber-200">Charged</span>' : ''}
      </div>
    `);
  }
  if (state.ai.silver > 0) {
    const slKey = registerInspectableCard(SILVER_TOKEN, `ACTIVE ×${state.ai.silver}`, 'bg-slate-200 text-slate-950');
    extraBadges.push(`
      <div class="flex items-center gap-2 p-1.5 pr-2 rounded-xl border bg-slate-800/80 border-slate-400/50 text-slate-100">
        <button type="button" onclick="openCardInspectByKey('${slKey}')" title="Click to zoom Silver"
          class="flex items-center gap-2 text-left cursor-zoom-in group">
          <img src="${escapeAttr(SILVER_TOKEN.img)}" alt="Silver" width="450" height="628" loading="lazy" decoding="async"
            class="w-7 h-10 rounded object-cover border border-white/25 shrink-0 group-hover:scale-105 transition"
            onerror="this.style.display='none';" />
          <div>
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-bold text-white">🪙 Silver</span>
              <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${state.ai.silver}</span>
            </div>
            <div class="text-[10px] opacity-85 leading-tight">${SILVER_TOKEN.shortEffect}</div>
          </div>
        </button>
        <div class="flex flex-col gap-0.5 ml-1">
          <button type="button" onclick="adjustAISilver(1)" title="Add Silver"
            class="w-5 h-5 rounded bg-black/40 hover:bg-black/70 text-[10px] font-bold text-white flex items-center justify-center cursor-pointer">+</button>
          <button type="button" onclick="adjustAISilver(-1)" title="Remove Silver"
            class="w-5 h-5 rounded bg-black/40 hover:bg-black/70 text-[10px] font-bold text-slate-300 flex items-center justify-center cursor-pointer">-</button>
        </div>
      </div>
    `);
  }
  if (activeKeys.length === 0 && extraBadges.length === 0) {
    bar.innerHTML = '<span class="text-xs text-slate-500 italic">No active disease tokens on opponent.</span>';
    return;
  }

  const diseaseHtml = activeKeys.map((k) => {
    const tok = DISEASE_TOKENS[k];
    const count = tokens[k];
    const key = registerInspectableCard(tok, `ACTIVE ×${count}`, 'bg-rose-500 text-white');
    return `
      <div class="flex items-center gap-2 p-1.5 pr-2 rounded-xl border ${tok.badgeClass}">
        <button type="button" onclick="openCardInspectByKey('${key}')" title="Click to zoom ${escapeAttr(tok.name)}"
          class="flex items-center gap-2 text-left cursor-zoom-in group">
          <img src="${escapeAttr(tok.img)}" alt="${escapeAttr(tok.name)}" width="450" height="628" loading="lazy" decoding="async"
            class="w-7 h-10 rounded object-cover border border-white/25 shrink-0 group-hover:scale-105 transition"
            onerror="this.style.display='none';" />
          <div>
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-bold text-white">${tok.icon} ${tok.name}</span>
              <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${count}</span>
            </div>
            <div class="text-[10px] opacity-85 leading-tight">${tok.shortEffect}</div>
          </div>
        </button>
        <div class="flex flex-col gap-0.5 ml-1">
          <button type="button" onclick="adjustAIToken('${k}', 1)" title="Add ${escapeAttr(tok.name)}"
            class="w-5 h-5 rounded bg-black/40 hover:bg-black/70 text-[10px] font-bold text-white flex items-center justify-center cursor-pointer">+</button>
          <button type="button" onclick="adjustAIToken('${k}', -1)" title="Remove ${escapeAttr(tok.name)}"
            class="w-5 h-5 rounded bg-black/40 hover:bg-black/70 text-[10px] font-bold text-slate-300 flex items-center justify-center cursor-pointer">-</button>
        </div>
      </div>
    `;
  }).join('');

  bar.innerHTML = diseaseHtml + extraBadges.join('');
}

export function renderAIRevealedCardStage() {
  const stage = document.getElementById('aiCardStage');
  const caption = document.getElementById('aiStageCaption');
  if (!stage) return;

  const cards = state.ai.revealedCards || [];
  if (cards.length === 0) {
    caption.textContent = 'No cards revealed yet this exchange';
    stage.innerHTML = `
      <div class="w-full rounded-xl border border-dashed border-slate-800 bg-obsidian/45 flex items-center justify-center py-7 px-4 text-center">
        <p class="text-xs text-slate-400">When <strong class="text-amber-300">${state.ai.name}</strong> pitches, attacks, or defends with cards, their official Flesh &amp; Blood card faces appear here.</p>
      </div>
    `;
    return;
  }

  caption.textContent = `${cards.length} card${cards.length > 1 ? 's' : ''} on table`;
  stage.innerHTML = cards.map((item) => {
    const key = registerInspectableCard(item.card, item.role, item.badgeColor);
    return renderFabCard(item.card, 'compact', {
      badgeText: item.role,
      badgeColor: item.badgeColor,
      onClickAttr: `onclick="openCardInspectByKey('${key}')"`,
    });
  }).join('');
}

function renderInstantArcanePanel() {
  if (!state || state.gameOver) return '';
  const form = state.player?.instantArcaneForm || { power: 3, onHit: false };
  const getEqAB = (eq) => {
    if (!eq || eq.broken) return 0;
    if (typeof eq.arcaneBarrier === 'number') return eq.arcaneBarrier;
    const m = String(eq.text || '').match(/Arcane Barrier\s+(\d+)/i);
    return m ? parseInt(m[1], 10) : 0;
  };
  const aiAB = (state.ai.equipment || []).reduce((sum, eq) => sum + getEqAB(eq), 0);
  const last = state.chain?.lastInstantArcane;

  return `
    <div class="bg-purple-950/30 border border-purple-500/45 rounded-xl p-3 space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-[11px] font-extrabold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
          <span>✨</span> Cast Instant-Speed Arcane (Mid-Combat)
        </span>
        <span class="text-[10px] font-mono text-purple-200/85">
          AI AB: <strong>${aiAB}</strong> • Hand: <strong>${state.ai.hand.length}</strong> • Pitch: <strong>${state.ai.floatingPitch}</strong>
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        ${[1, 2, 3, 4, 5, 6].map((p) => `
          <button type="button" onclick="setInstantArcanePower(${p})"
            class="px-2.5 py-1 rounded-lg font-mono text-xs font-bold border transition cursor-pointer ${
              form.power === p
                ? 'bg-purple-500/30 border-purple-400 text-purple-100'
                : 'bg-obsidian border-slate-700 text-slate-300 hover:border-purple-400/60'
            }">${p}</button>
        `).join('')}
        <button type="button" onclick="adjustInstantArcanePower(-1)" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 cursor-pointer">-1</button>
        <button type="button" onclick="adjustInstantArcanePower(1)" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer">+1</button>
        <button type="button" onclick="toggleInstantArcaneOnHit()"
          title="Mark if spell has Surge or On-Hit effect (increases AI Arcane Barrier priority)"
          class="px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
            form.onHit
              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
              : 'bg-obsidian border-slate-700 text-slate-400 hover:text-slate-200'
          }">🎯 Surge / On-Hit</button>
        <button type="button" onclick="triggerPlayerRunechant()"
          title="Destroy 1 of your Runechants to deal 1 Arcane damage (triggers AI Arcane Barrier & Spectral Shield Ward)"
          class="ml-auto px-2.5 py-1.5 rounded-lg bg-purple-950/80 hover:bg-purple-900/80 border border-purple-500/60 text-purple-200 text-xs font-bold transition cursor-pointer">
          ✨ Runechant (1)
        </button>
        <button type="button" onclick="castPlayerInstantArcane()"
          class="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-purple-600 to-fuchsia-600 hover:from-purple-500 hover:to-fuchsia-500 text-white text-xs font-extrabold shadow transition cursor-pointer">
          ⚡ Cast ${form.power} Arcane
        </button>
      </div>

      ${last ? `
        <div class="runechant-feedback text-[11px] px-2.5 py-1.5 rounded-lg bg-obsidian/85 border border-purple-500/35 text-purple-100 leading-snug">
          <strong class="text-purple-300">Last Instant (${last.power}✨):</strong> ${last.breakdown} →
          <strong class="${last.netDamage > 0 ? 'text-amber-300' : 'text-emerald-300'}">${last.netDamage > 0 ? `${last.netDamage} Arcane damage (${last.aiLifeAfter} HP left)` : '0 damage'}</strong>
        </div>
      ` : ''}
    </div>
  `;
}

export function renderChainArea() {
  if (!state) return;
  persistAutosave();
  updateHeaderSaveButton();

  const box = document.getElementById('combatChainBox');
  const linkBadge = document.getElementById('chainLinkBadge');
  const content = document.getElementById('chainContent');

  if (state.gameOver) {
    box.classList.remove('chain-active', 'border-amber-500/50');
    linkBadge.textContent = state.winner === 'player' ? '(Victory)' : '(Defeat)';
    const playerWon = state.winner === 'player';
    content.innerHTML = `
      <div class="bg-obsidian/85 border ${playerWon ? 'border-amber-500/50' : 'border-red-500/40'} rounded-xl p-5 text-center space-y-3">
        <div class="text-4xl">${playerWon ? '🏆' : '⚔️'}</div>
        <h4 class="font-display text-xl font-extrabold ${playerWon ? 'text-amber-400' : 'text-red-300'}">
          ${playerWon ? 'VICTORY IN THE ARENA!' : 'DEFEAT IN THE ARENA'}
        </h4>
        <p class="text-xs sm:text-sm text-slate-300">
          ${playerWon
            ? `You defeated ${escapeAttr(state.ai.name)} with ${state.player.life} HP remaining.`
            : `${escapeAttr(state.ai.name)} outlasted your defenses with ${state.ai.life} HP left.`}
        </p>
        <div class="pt-1 flex flex-wrap justify-center gap-2.5">
          <button type="button" onclick="rematch()"
            class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 font-bold text-xs sm:text-sm text-white shadow-lg cursor-pointer">
            🔄 Rematch Same Hero
          </button>
          <button type="button" onclick="confirmNewMatch()"
            class="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-bold text-xs sm:text-sm text-slate-200 border border-slate-700 cursor-pointer">
            🏛️ Change Hero
          </button>
        </div>
      </div>
    `;
    return;
  }

  if (state.chain.active || state.pendingInstantArcane || state.pendingContract) {
    box.classList.add('chain-active', 'border-amber-500/50');
    linkBadge.textContent = state.pendingInstantArcane
      ? '(Instant on Stack)'
      : state.pendingContract
        ? '(Contract Check)'
        : `(Link #${state.chain.linkNumber})`;
  } else {
    box.classList.remove('chain-active', 'border-amber-500/50');
    linkBadge.textContent = state.chain.linkNumber > 0 ? `(${state.chain.linkNumber} Links Open)` : '(Ready)';
  }

  // CASE 0: PLAYER INSTANT-SPEED ARCANE SPELL ON THE STACK (MID-COMBAT RESOLUTION)
  if (state.pendingInstantArcane) {
    const p = state.pendingInstantArcane;
    const totalPower = Math.max(0, p.power + (p.bonusPower || 0));
    const rawNetDmg = Math.max(0, totalPower - p.prevented);
    const wardPrevent = Math.min(rawNetDmg, state.ai.spectralShields || 0);
    const netDmg = Math.max(0, rawNetDmg - wardPrevent);
    const pitchedCards = p.pitchedCards || [];
    const contextLabel = state.chain.active
      ? (state.chain.attacker === 'player'
          ? `Your Attack (${state.chain.cardName}) Paused on Chain`
          : `${state.ai.name}'s Attack (${state.chain.cardName}) Paused on Chain`)
      : `${state.ai.name}'s End Phase Paused`;

    content.innerHTML = `
      <div class="bg-purple-950/35 border-2 border-purple-500/70 rounded-xl p-4 space-y-4 shadow-lg shadow-purple-950/40">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-2 py-0.5 rounded-full bg-purple-500/30 border border-purple-400/60 text-[10px] font-extrabold uppercase tracking-wider text-purple-100">
                ⚡ Stack Priority — Instant Arcane
              </span>
              <span class="text-[11px] font-semibold text-slate-300">⏸️ ${contextLabel}</span>
            </div>
            <h4 class="font-display text-xl sm:text-2xl font-bold text-white mt-1">
              Instant Arcane Spell (${totalPower}✨)${p.bonusPower ? ` <span class="text-amber-300 font-mono text-base">(${p.bonusPower > 0 ? `+${p.bonusPower}` : p.bonusPower} Amp)</span>` : ''}
            </h4>
          </div>

          <div class="flex items-center gap-2 bg-obsidian p-2.5 rounded-xl border border-purple-500/40">
            <div class="text-center px-2">
              <div class="text-[10px] text-slate-400 uppercase font-bold">Arcane</div>
              <div class="font-mono text-2xl font-extrabold text-purple-300">${totalPower}</div>
            </div>
            <div class="text-slate-600 font-bold">-</div>
            <div class="text-center px-2">
              <div class="text-[10px] text-slate-400 uppercase font-bold">AI AB</div>
              <div class="font-mono text-2xl font-extrabold text-sky-400">${p.prevented}</div>
            </div>
            ${wardPrevent > 0 ? `
              <div class="text-slate-600 font-bold">-</div>
              <div class="text-center px-2">
                <div class="text-[10px] text-cyan-300 uppercase font-bold">Ward</div>
                <div class="font-mono text-2xl font-extrabold text-cyan-300">${wardPrevent}</div>
              </div>
            ` : ''}
            <div class="text-slate-600 font-bold">=</div>
            <div class="text-center px-2">
              <div class="text-[10px] text-slate-400 uppercase font-bold">Net Dmg</div>
              <div class="font-mono text-2xl font-extrabold ${netDmg > 0 ? 'text-amber-400' : 'text-emerald-400'}">${netDmg}</div>
            </div>
          </div>
        </div>

        <!-- Clear Opponent Arcane Barrier Response Box -->
        <div class="bg-obsidian/90 border border-purple-500/40 rounded-xl p-3.5 space-y-2.5">
          <div class="text-xs font-extrabold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
            <span>🛡️</span> ${state.ai.name}'s Arcane Barrier Response
          </div>
          <div class="space-y-1">
            ${(p.breakdown || []).map((line) => `
              <div class="text-xs sm:text-sm text-sky-200 font-medium flex items-start gap-2">
                <span class="shrink-0">${p.prevented > 0 ? '✨' : '💥'}</span>
                <span>${line}</span>
              </div>
            `).join('')}
          </div>

          ${pitchedCards.length > 0 ? `
            <div class="pt-2 border-t border-slate-800/80">
              <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                Cards Pitched by ${state.ai.name} for Arcane Barrier (Click to Zoom):
              </div>
              <div class="flex flex-wrap gap-2">
                ${pitchedCards.map((pc) => {
                  const pKey = registerInspectableCard(pc, `AB PITCH (+${pc.pitch || 0})`, 'bg-amber-500 text-slate-950');
                  return `
                    <button type="button" onclick="openCardInspectByKey('${pKey}')"
                      class="flex items-center gap-2 p-1.5 pr-2.5 rounded-lg bg-amber-950/40 border border-amber-500/50 hover:border-amber-400 text-left cursor-zoom-in transition">
                      ${pc.img ? `<img src="${escapeAttr(pc.img)}" alt="${escapeAttr(pc.name)}" width="450" height="628" class="w-8 h-11 rounded object-cover shrink-0" onerror="this.style.display='none';" />` : ''}
                      <div>
                        <div class="text-xs font-bold text-amber-200">${pc.name}</div>
                        <div class="text-[10px] text-amber-300/90">Pitched for +${pc.pitch || 0} resource</div>
                      </div>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-300">
            <span>
              ${state.ai.name} now has <strong class="text-white">${state.ai.hand.length}</strong> card${state.ai.hand.length === 1 ? '' : 's'} in hand &amp; <strong class="text-amber-300">${state.ai.floatingPitch}</strong> floating pitch.
            </span>
            <div class="flex items-center gap-1.5">
              <span class="text-[10px] uppercase font-bold text-purple-300">Amp / Adjust:</span>
              <button type="button" onclick="adjustPendingInstantArcane(-1)" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold text-slate-200 cursor-pointer">-1</button>
              <button type="button" onclick="adjustPendingInstantArcane(1)" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold text-purple-200 cursor-pointer">+1</button>
              <button type="button" onclick="adjustPendingInstantArcane(2)" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold text-purple-200 cursor-pointer">+2</button>
            </div>
          </div>
        </div>

        <button type="button" onclick="resolvePendingInstantArcane()"
          class="w-full py-3.5 rounded-xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-amber-600 hover:from-purple-500 hover:via-fuchsia-500 hover:to-amber-500 text-white font-extrabold text-sm tracking-wide shadow-lg transition cursor-pointer">
          ⚡ RESOLVE ARCANE (${netDmg > 0 ? `Deal ${netDmg} Damage to ${state.ai.name} → ${Math.max(0, state.ai.life - netDmg)} HP` : '0 Damage — Fully Prevented'}) &amp; RETURN TO COMBAT
        </button>
      </div>
    `;
    return;
  }

  // CASE 0B: AI ASSASSIN CONTRACT RESOLUTION (CHECK BANISHED CARD PROPERTY FOR SILVER)
  if (state.pendingContract) {
    const c = state.pendingContract;
    const maxSilver = Math.max(1, c.maxSilver || 1);
    const cardKey = c.cardObj ? registerInspectableCard(c.cardObj, 'CONTRACT', 'bg-amber-500 text-slate-950') : null;
    const silverKey = registerInspectableCard(SILVER_TOKEN, 'CONTRACT REWARD', 'bg-slate-200 text-slate-950');

    const buttonsHtml = maxSilver === 1
      ? `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button type="button" onclick="resolvePendingContract(0)"
            class="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold text-sm transition cursor-pointer">
            No — Did Not Match (0 Silver)
          </button>
          <button type="button" onclick="resolvePendingContract(1)"
            class="py-3 px-4 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-500 hover:from-amber-500 hover:to-yellow-400 text-slate-950 font-extrabold text-sm shadow-lg transition cursor-pointer">
            🪙 Yes — Create 1 Silver Token
          </button>
        </div>
      `
      : `
        <div class="grid grid-cols-3 gap-2.5">
          ${Array.from({ length: maxSilver + 1 }, (_, n) => {
            if (n === 0) {
              return `
                <button type="button" onclick="resolvePendingContract(0)"
                  class="py-3 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold text-sm transition cursor-pointer">
                  0 Matches (0 Silver)
                </button>
              `;
            }
            return `
              <button type="button" onclick="resolvePendingContract(${n})"
                class="py-3 px-3 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-500 hover:from-amber-500 hover:to-yellow-400 text-slate-950 font-extrabold text-sm shadow-lg transition cursor-pointer">
                🪙 ${n} Match${n > 1 ? 'es' : ''} (+${n} Silver)
              </button>
            `;
          }).join('')}
        </div>
      `;

    content.innerHTML = `
      <div class="bg-amber-950/30 border-2 border-amber-500/70 rounded-xl p-4 space-y-4 shadow-lg shadow-amber-950/30">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex items-start gap-3">
            ${c.cardObj?.img ? `
              <button type="button" onclick="openCardInspectByKey('${cardKey}')" title="Click to inspect ${escapeAttr(c.cardName)}"
                class="shrink-0 cursor-zoom-in group">
                <img src="${escapeAttr(c.cardObj.img)}" alt="${escapeAttr(c.cardName)}" width="450" height="628"
                  class="w-14 h-20 rounded-lg object-cover border border-amber-400/60 group-hover:scale-105 transition"
                  onerror="this.style.display='none';" />
              </button>
            ` : ''}
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/60 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                  📜 Assassin Contract Triggered
                </span>
                <span class="text-[11px] font-semibold text-slate-300">${state.ai.name}</span>
              </div>
              <h4 class="font-display text-xl font-bold text-white mt-1">${c.cardName}</h4>
              <p class="text-xs text-amber-200/95 mt-1 font-semibold">
                1. ${c.banishInstruction}
              </p>
            </div>
          </div>

          <button type="button" onclick="openCardInspectByKey('${silverKey}')" title="Click to inspect Silver token"
            class="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-obsidian/90 border border-slate-700 hover:border-amber-400/60 transition cursor-zoom-in">
            <img src="${escapeAttr(SILVER_TOKEN.img)}" alt="Silver" width="450" height="628"
              class="w-7 h-10 rounded object-cover border border-white/20 shrink-0"
              onerror="this.style.display='none';" />
            <div class="text-left">
              <div class="text-[10px] uppercase font-bold text-slate-400">AI Silver</div>
              <div class="font-mono text-base font-extrabold text-amber-300">🪙 ${state.ai.silver || 0}</div>
            </div>
          </button>
        </div>

        <div class="bg-obsidian/80 border border-amber-500/35 rounded-xl p-3.5 space-y-3">
          <div class="text-sm font-bold text-white">
            2. ${c.question}
          </div>
          <div class="text-[11px] text-slate-400">
            Contract condition: <span class="text-amber-300 font-semibold">${c.propertyLabel}</span> — creates 1 Silver token per matching card banished.
          </div>
          ${buttonsHtml}
        </div>
      </div>
    `;
    return;
  }

  // CASE 1: AI IS ATTACKING PLAYER (STEP 1: DEFEND -> STEP 2: REACTIONS) OR CASTING AN INSTANT ON PLAYER'S TURN
  if (state.chain.active && state.chain.attacker === 'ai') {
    const isInstant = !!state.chain.isInstantInterrupt;
    const isTargetingAlly = !!state.chain.targetAllyId && !state.chain.isRunechantTrigger;
    const targetedAlly = isTargetingAlly
      ? (state.player.allies || []).find((a) => a.uid === state.chain.targetAllyId)
      : null;
    const targetAllyDisplayName = targetedAlly?.name || state.chain.targetAllyName || 'Your Ally';
    const isReactionStep = !state.chain.arcane && state.chain.aiAttackPhase === 'reaction';
    const totalDef = isTargetingAlly
      ? state.chain.playerBlockInput
      : (state.chain.playerBlockInput + state.chain.playerDefReactInput);
    const incomingDmg = Math.max(0, state.chain.attackPower - totalDef);
    const allyWillDie = !!targetedAlly && incomingDmg >= targetedAlly.life;
    const atkCardKey = state.chain.cardObj
      ? registerInspectableCard(
          state.chain.cardObj,
          isInstant ? 'INSTANT' : `LINK #${state.chain.linkNumber}`,
          isInstant ? 'bg-cyan-500 text-slate-950' : 'bg-red-500 text-white',
        )
      : '';
    const fbTokenKey = (state.chain.createdFrostbite > 0 || state.chain.createsFrostbiteOnHit)
      ? registerInspectableCard(FROSTBITE_TOKEN, 'CREATE TOKEN', 'bg-cyan-400 text-slate-950')
      : '';
    const aiReacts = state.chain.aiAtkReactCards || [];
    const aiReactBonus = state.chain.aiAtkReactBonus || 0;

    content.innerHTML = `
      <div class="${isInstant ? 'bg-cyan-950/35 border-2 border-cyan-500/60' : isTargetingAlly ? 'bg-amber-950/30 border-2 border-amber-500/60' : 'bg-red-950/30 border border-red-700/50'} rounded-xl p-4 space-y-4">
        ${isTargetingAlly ? `
          <div class="p-3 rounded-xl bg-amber-950/70 border border-amber-400/60 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span class="text-xl leading-none">🎯</span>
              <div>
                <div class="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                  AI Targeting Your Ally${state.chain.targetReason ? ` • ${state.chain.targetReason}` : ''}
                </div>
                <div class="text-sm font-display font-bold text-white flex flex-wrap items-center gap-2 mt-0.5">
                  <span>${targetedAlly?.icon || '🛡️'} ${targetAllyDisplayName}</span>
                  ${targetedAlly ? `
                    <span class="px-2 py-0.5 rounded bg-obsidian border border-slate-700 font-mono text-xs text-rose-300">⚔️ ${targetedAlly.power}</span>
                    <span class="px-2 py-0.5 rounded bg-obsidian border border-slate-700 font-mono text-xs text-emerald-300">❤️ ${targetedAlly.life}/${targetedAlly.maxLife}</span>
                  ` : ''}
                </div>
              </div>
            </div>
            ${targetedAlly ? `
              <span class="px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                allyWillDie
                  ? 'bg-red-500/25 border-red-400 text-red-200'
                  : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
              }">
                ${allyWillDie ? '💥 LETHAL ON ALLY' : `💚 SURVIVES (${targetedAlly.life - incomingDmg}/${targetedAlly.maxLife}❤️)`}
              </span>
            ` : ''}
          </div>
        ` : (!state.chain.arcane ? `
          <div class="flex items-center gap-2 text-[11px] font-bold">
            <span class="px-2.5 py-1 rounded-full border ${
              !isReactionStep
                ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                : 'bg-obsidian/70 border-slate-700 text-slate-400'
            }">1. Defend Step${isReactionStep ? ` (${state.chain.playerBlockInput} Locked)` : ''}</span>
            <span class="text-slate-600">→</span>
            <span class="px-2.5 py-1 rounded-full border ${
              isReactionStep
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-obsidian/70 border-slate-800 text-slate-500'
            }">2. Reaction Step</span>
            <span class="text-slate-600">→</span>
            <span class="px-2.5 py-1 rounded-full border bg-obsidian/70 border-slate-800 text-slate-500">3. Damage</span>
          </div>
        ` : '')}

        <div class="flex flex-col sm:flex-row items-start justify-between gap-3">
          <div class="flex items-start gap-3">
            ${state.chain.cardObj ? `
              <div class="shrink-0">
                ${renderFabCard(state.chain.cardObj, 'compact', {
                  badgeText: isInstant ? 'INSTANT' : `LINK #${state.chain.linkNumber}`,
                  badgeColor: isInstant ? 'bg-cyan-500 text-slate-950' : 'bg-red-500 text-white',
                  onClickAttr: `onclick="openCardInspectByKey('${atkCardKey}')"`,
                })}
              </div>
            ` : ''}
            <div>
              <div class="text-xs font-bold uppercase tracking-wider ${isInstant ? (state.ai.archetypeId === 'kano' ? 'text-orange-300' : 'text-cyan-300') : isTargetingAlly ? 'text-amber-300' : 'text-red-400'}">
                ${isInstant ? `${state.ai.archetypeId === 'kano' ? '🔥' : '❄️'} Instant Spell on YOUR Turn — ${state.ai.name} Responds!` : isTargetingAlly ? `Attack on ${targetAllyDisplayName}` : 'Incoming AI Attack'}
              </div>
              <h4 class="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
                ${state.chain.cardName}${aiReactBonus > 0 ? ` <span class="text-amber-400 font-mono text-base">(+${aiReactBonus} React)</span>` : ''}
              </h4>
              <div class="flex flex-wrap gap-1.5 mt-1.5">
                ${isInstant ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-cyan-500/25 text-cyan-200 border border-cyan-400/50">⚡ Instant Speed</span>` : ''}
                <span class="px-2 py-0.5 rounded text-[11px] font-bold ${state.chain.isPureDisruptionSpell ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50' : state.chain.arcane ? 'bg-purple-500/25 text-purple-300 border border-purple-500/40' : 'bg-red-500/25 text-red-300 border border-red-500/40'}">
                  ${state.chain.isPureDisruptionSpell ? '❄️ Ice Disruption' : state.chain.arcane ? '✨ Arcane Damage' : '⚔️ Physical Attack'}
                </span>
                ${isTargetingAlly ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50">🚫 CR 8.2.8d: No Card Blocks</span>` : ''}
                ${state.chain.goAgain ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">⚡ Go Again</span>` : ''}
                ${state.chain.dominate && !isTargetingAlly ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">👑 Dominate (Max 1 hand card)</span>` : ''}
                ${state.chain.overpower && !isTargetingAlly ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-orange-500/20 text-orange-300 border border-orange-500/40">💥 Overpower (Max 1 action card)</span>` : ''}
                ${(state.chain.piercing || 0) > 0 && !isTargetingAlly ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold ${state.chain.piercingTriggered ? 'bg-rose-500/25 text-rose-200 border border-rose-400/60' : 'bg-rose-950/60 text-rose-300 border border-rose-500/40'}">🗡️ Piercing ${state.chain.piercing}${state.chain.piercingTriggered ? ` (+${state.chain.piercing} Active!)` : ' (+' + state.chain.piercing + ' vs Equipment)'}</span>` : ''}
                ${state.chain.frailtyPenalty > 0 ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-950/70 text-amber-300 border border-amber-500/50">🦴 -${state.chain.frailtyPenalty} Frailty</span>` : ''}
                ${state.chain.intimidatedPlayer > 0 ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-600/30 text-rose-200 border border-rose-500/60">😱 Intimidate ×${state.chain.intimidatedPlayer}</span>` : ''}
                ${state.chain.fusionElement ? (
                  state.chain.wasFused
                    ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/50">${state.chain.fusionElement === 'ice' ? '❄️' : '⚡'} Fused (${state.chain.fusionElement})</span>`
                    : `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-800/80 text-slate-400 border border-slate-700">Unfused (No Bonus)</span>`
                ) : ''}
              </div>
              ${state.chain.onHitDesc && !isTargetingAlly ? `<p class="text-xs text-amber-300 mt-2 font-medium">⚠️ ${state.chain.onHitDesc}</p>` : ''}
            </div>
          </div>

          ${!state.chain.isPureDisruptionSpell ? `
            <div class="flex items-center gap-2 bg-obsidian p-2.5 rounded-xl border border-slate-800 self-stretch sm:self-start justify-center">
              <div class="text-center px-2">
                <div class="text-[10px] text-slate-400 uppercase font-bold">${state.chain.arcane ? 'Arcane' : 'Attack'}</div>
                <div class="font-mono text-2xl font-extrabold ${state.chain.arcane ? 'text-purple-400' : 'text-red-400'}">${state.chain.attackPower}</div>
              </div>
              <div class="text-slate-600 font-bold">-</div>
              <div class="text-center px-2">
                <div class="text-[10px] text-slate-400 uppercase font-bold">${state.chain.arcane || isTargetingAlly ? 'Prevented' : 'Your Block'}</div>
                <div class="font-mono text-2xl font-extrabold text-sky-400">${totalDef}</div>
              </div>
              <div class="text-slate-600 font-bold">=</div>
              <div class="text-center px-2">
                <div class="text-[10px] text-slate-400 uppercase font-bold">${isTargetingAlly ? 'Ally Dmg' : 'Damage'}</div>
                <div class="font-mono text-2xl font-extrabold ${incomingDmg > 0 ? 'text-amber-400' : 'text-emerald-400'}">${incomingDmg}</div>
              </div>
            </div>
          ` : ''}
        </div>

        ${state.chain.createdFrostbite > 0 ? `
          <div class="p-3.5 rounded-xl bg-cyan-950/85 border-2 border-cyan-400 text-cyan-50 flex items-center gap-3 shadow-lg shadow-cyan-950/50">
            <button type="button" onclick="openCardInspectByKey('${fbTokenKey}')" title="Click to inspect Frostbite token"
              class="shrink-0 cursor-zoom-in group">
              <img src="${escapeAttr(FROSTBITE_TOKEN.img)}" alt="Frostbite Token" width="450" height="628"
                class="w-11 h-16 rounded-md object-cover border border-cyan-300/70 group-hover:scale-105 transition"
                onerror="this.style.display='none';" />
            </button>
            <div class="text-xs leading-relaxed">
              <div class="font-extrabold uppercase tracking-wider text-cyan-300 text-sm">
                ❄️ CREATE ${state.chain.createdFrostbite > 1 ? `${state.chain.createdFrostbite} FROSTBITE TOKENS` : 'A FROSTBITE TOKEN'} UNDER YOUR CONTROL!
              </div>
              <div class="mt-0.5 text-cyan-100">
                <strong>${state.chain.frostbiteSource || `${state.ai.name}'s Hero Ability`} triggered</strong> (${state.chain.cardName} played on your turn).
                Place <strong class="text-amber-300">${state.chain.createdFrostbite} Frostbite token${state.chain.createdFrostbite > 1 ? 's' : ''}</strong> in your arena — your next card or activated ability costs <strong class="text-amber-300">+${state.player.frostbites || state.chain.createdFrostbite} extra resource</strong>, then destroy all Frostbites!
              </div>
            </div>
          </div>
        ` : ''}

        ${state.chain.createsFrostbiteOnHit && incomingDmg > 0 && !isTargetingAlly ? `
          <div class="p-3 rounded-xl bg-cyan-950/75 border-2 border-cyan-500/70 text-cyan-100 flex items-start gap-2.5 shadow-lg">
            <span class="text-xl leading-none shrink-0">❄️</span>
            <div class="text-xs leading-relaxed">
              <div class="font-extrabold uppercase tracking-wider text-cyan-300">
                On-Hit Frostbite Warning!
              </div>
              <div>
                This ${state.chain.arcane ? 'spell' : 'attack'} currently deals <strong class="text-amber-300">${incomingDmg} damage</strong>. If it deals damage, you must <strong class="text-amber-300">create a Frostbite token under YOUR control</strong> (+1 cost to your next card or activated ability)!
              </div>
            </div>
          </div>
        ` : ''}

        ${state.chain.intimidatedPlayer > 0 ? `
          <div class="p-3 rounded-xl bg-rose-950/80 border-2 border-rose-500/70 text-rose-100 flex items-start gap-2.5 shadow-lg">
            <span class="text-xl leading-none shrink-0">😱</span>
            <div class="text-xs leading-relaxed">
              <div class="font-extrabold uppercase tracking-wider text-rose-300">
                Intimidate ×${state.chain.intimidatedPlayer} Triggered${state.chain.intimidateSources?.length ? ` (${state.chain.intimidateSources.join(' + ')})` : ''}!
              </div>
              <div>
                Banish <strong class="text-amber-300">${state.chain.intimidatedPlayer} random card${state.chain.intimidatedPlayer > 1 ? 's' : ''}</strong> from <strong>YOUR hand</strong> face-down <strong>before declaring blocks</strong>.
                ${state.player.intimidatedThisTurn > state.chain.intimidatedPlayer ? `<span class="text-rose-200 font-semibold">(${state.player.intimidatedThisTurn} total of your cards intimidated this turn — return them at end of ${state.ai.name}'s turn.)</span>` : `<span class="text-rose-200/90">Return ${state.chain.intimidatedPlayer > 1 ? 'them' : 'it'} to your hand at end of ${state.ai.name}'s turn.</span>`}
              </div>
            </div>
          </div>
        ` : (state.player.intimidatedThisTurn > 0 ? `
          <div class="px-3 py-2 rounded-xl bg-rose-950/45 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <span>😱</span>
            <span>Reminder: <strong class="text-amber-300">${state.player.intimidatedThisTurn}</strong> of your hand card${state.player.intimidatedThisTurn > 1 ? 's are' : ' is'} currently banished face-down (Intimidated) until end of ${state.ai.name}'s turn.</span>
          </div>
        ` : '')}

        ${state.chain.isPureDisruptionSpell ? `
          <button type="button" onclick="resolveAIAttackAgainstPlayer()" class="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-600 to-sky-600 hover:from-cyan-500 hover:to-sky-500 text-slate-950 font-extrabold text-sm tracking-wide shadow-lg transition cursor-pointer">
            ❄️ CONFIRM FROSTBITE &amp; CONTINUE
          </button>
        ` : isTargetingAlly ? `
          <!-- ALLY TARGET COMBAT PANEL (CR 8.2.8d: NO HAND/EQUIPMENT BLOCKS OR DEFENSE REACTIONS) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-amber-800/40">
            <div class="bg-obsidian/90 p-3 rounded-xl border ${aiReacts.length > 0 ? 'border-amber-500/60' : 'border-slate-800'} space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold uppercase tracking-wider ${aiReacts.length > 0 ? 'text-amber-300' : 'text-slate-400'}">
                  ⚡ Opponent Attack Reaction
                </span>
                ${aiReactBonus > 0 ? `<span class="font-mono text-xs font-extrabold text-amber-400">+${aiReactBonus} Atk</span>` : ''}
              </div>
              ${aiReacts.length > 0 ? `
                <div class="flex flex-wrap gap-2">
                  ${aiReacts.map((rc) => {
                    const isPureGoAgain = !!rc.grantsGoAgain && !rc.reactBonus;
                    const reactBadge = isPureGoAgain ? 'ATK REACT (⚡ GA)' : `ATK REACT (+${rc.reactBonus || 3})`;
                    const reactSubtitle = isPureGoAgain
                      ? 'Grants Go Again • Click to zoom'
                      : `+${rc.reactBonus || 3} Power • Click to zoom`;
                    const rKey = registerInspectableCard(rc, reactBadge, 'bg-amber-500 text-slate-950');
                    return `
                      <button type="button" onclick="openCardInspectByKey('${rKey}')"
                        class="flex items-center gap-2 p-1.5 pr-2.5 rounded-lg bg-amber-950/40 border border-amber-500/50 hover:border-amber-400 text-left cursor-zoom-in transition">
                        ${rc.img ? `<img src="${escapeAttr(rc.img)}" alt="${escapeAttr(rc.name)}" width="450" height="628" class="w-8 h-11 rounded object-cover shrink-0" onerror="this.style.display='none';" />` : ''}
                        <div>
                          <div class="text-xs font-bold text-amber-200">${rc.name}</div>
                          <div class="text-[10px] text-amber-300/90">${reactSubtitle}</div>
                        </div>
                      </button>
                    `;
                  }).join('')}
                </div>
              ` : `
                <p class="text-xs text-slate-400 italic">${state.ai.name} passed Attack Reaction.</p>
              `}
              <p class="text-[11px] text-amber-200/85 leading-snug pt-1 border-t border-slate-800/80">
                <strong>CR 8.2.8d:</strong> You cannot declare defending cards from hand/equipment or play Defense Reactions for an Ally. Hero-only On-Hits do not trigger on your Hero.
              </p>
            </div>

            <div class="bg-obsidian/90 p-3 rounded-xl border border-sky-500/35 flex flex-col justify-between space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold uppercase tracking-wider text-sky-300">🛡️ Damage Prevention (Ward / Quell / Sawbones)</span>
                <span class="font-mono text-sm font-extrabold text-sky-400">${state.chain.playerBlockInput} Prev</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                ${[0, 1, 2, 3, 4].map((val) => `
                  <button type="button" onclick="setPlayerBlockInput(${val})" class="px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold border transition cursor-pointer ${
                    state.chain.playerBlockInput === val
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-slateforge border-slate-700 text-slate-300 hover:border-slate-500'
                  }">${val}</button>
                `).join('')}
                <button type="button" onclick="adjustPlayerBlockInput(-1)" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer">-1</button>
                <button type="button" onclick="adjustPlayerBlockInput(1)" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white cursor-pointer">+1</button>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <div class="flex items-center gap-1.5">
                  <span class="text-[10px] font-bold uppercase tracking-wider text-rose-300">⚔️ Instant Atk Mod:</span>
                  <button type="button" onclick="adjustAIAttackPower(-1)" class="px-2 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-xs font-mono font-bold text-rose-200 cursor-pointer">-1 Atk</button>
                  <button type="button" onclick="adjustAIAttackPower(1)" class="px-2 py-1 rounded-lg bg-slateforge hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-slate-300 cursor-pointer">+1</button>
                </div>
                ${(state.chain.playerAttackAdj || 0) !== 0 ? `
                  <div class="flex items-center gap-1.5">
                    <span class="font-mono text-xs font-extrabold ${state.chain.playerAttackAdj < 0 ? 'text-rose-300' : 'text-amber-300'}">${state.chain.playerAttackAdj > 0 ? `+${state.chain.playerAttackAdj}` : state.chain.playerAttackAdj} Atk</span>
                    <button type="button" onclick="resetAIAttackPowerAdj()" class="text-[10px] text-slate-400 hover:text-white underline cursor-pointer">Reset</button>
                  </div>
                ` : ''}
              </div>
            </div>
          </div>

          <button type="button" onclick="resolveAIAttackAgainstPlayer()" class="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-600 to-red-600 hover:from-amber-500 hover:to-red-500 text-white font-bold text-sm tracking-wide shadow-lg transition cursor-pointer">
            RESOLVE ATTACK ON ${targetAllyDisplayName.toUpperCase()} (${
              !targetedAlly
                ? 'Target Gone'
                : allyWillDie
                  ? `Deal ${incomingDmg} → Destroyed`
                  : incomingDmg > 0
                    ? `Deal ${incomingDmg} → ${targetedAlly.life - incomingDmg}/${targetedAlly.maxLife}❤️ Left`
                    : '0 Damage Prevented'
            })
          </button>
        ` : !isReactionStep ? `
          <!-- STEP 1: DEFEND STEP (HAND / ARMOR BLOCK OR ARCANE BARRIER) -->
          <div class="bg-obsidian/90 p-3.5 rounded-xl border border-sky-500/35 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-sky-300">
                🛡️ ${state.chain.arcane ? 'Arcane Barrier Prevented' : 'Step 1: Declare Hand / Equipment Block'}
              </span>
              <span class="font-mono text-sm font-extrabold text-sky-400">${state.chain.playerBlockInput} Def</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${[0, 2, 3, 4, 6, 7].map((val) => `
                <button type="button" onclick="setPlayerBlockInput(${val})" class="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition cursor-pointer ${
                  state.chain.playerBlockInput === val
                    ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                    : 'bg-slateforge border-slate-700 text-slate-300 hover:border-slate-500'
                }">${val}</button>
              `).join('')}
              <button type="button" onclick="adjustPlayerBlockInput(-1)" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer">-1</button>
              <button type="button" onclick="adjustPlayerBlockInput(1)" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white cursor-pointer">+1</button>
            </div>
            ${!state.chain.arcane && state.chain.playerBlockInput > 0 ? `
              <div class="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
                <button type="button" onclick="togglePlayerBlockedWithAttackAction()"
                  class="px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                    state.chain.playerBlockedWithAttackAction
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-slateforge border-slate-700 text-slate-300 hover:border-amber-400/70'
                  }">
                  <span>${state.chain.playerBlockedWithAttackAction ? '☑️' : '☐'}</span>
                  <span>Defended with an Attack Action card</span>
                </button>
                ${(state.chain.piercing || 0) > 0 ? `
                  <button type="button" onclick="togglePlayerBlockedWithEquipment()"
                    class="px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                      state.chain.playerBlockedWithEquipment
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                        : 'bg-slateforge border-slate-700 text-slate-300 hover:border-rose-400/70'
                    }">
                    <span>${state.chain.playerBlockedWithEquipment ? '☑️' : '☐'}</span>
                    <span>Defended with Equipment (+${state.chain.piercing} Piercing)</span>
                  </button>
                ` : ''}
                ${state.ai.archetypeId === 'boltyn' && state.ai.chargedThisTurn ? `
                  <span class="text-[11px] font-semibold text-amber-300">
                    ☀️ Charged: ${state.chain.playerBlockedWithAttackAction ? '+1 Power will trigger!' : 'No +1 Power unless checked'}
                  </span>
                ` : ''}
              </div>
            ` : ''}
          </div>

          ${state.chain.arcane ? `
            <button type="button" onclick="resolveAIAttackAgainstPlayer()" class="w-full py-3.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold text-sm tracking-wide shadow-lg transition cursor-pointer">
              CONFIRM ARCANE BARRIER &amp; RESOLVE (${incomingDmg > 0 ? `Take ${incomingDmg} Damage` : 'No Damage'})
            </button>
          ` : `
            <button type="button" onclick="proceedToAIReactionStep()" class="w-full py-3.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold text-sm tracking-wide shadow-lg transition cursor-pointer">
              LOCK IN BLOCKS (${state.chain.playerBlockInput} DEF) → MOVE TO REACTION STEP
            </button>
          `}
        ` : `
          <!-- STEP 2: REACTION STEP (AI ATTACK REACTION -> PLAYER DEFENSE REACTION) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-red-900/40">
            <!-- AI Attack Reaction Result -->
            <div class="bg-obsidian/90 p-3 rounded-xl border ${aiReacts.length > 0 ? 'border-amber-500/60' : 'border-slate-800'} space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold uppercase tracking-wider ${aiReacts.length > 0 ? 'text-amber-300' : 'text-slate-400'}">
                  ⚡ Opponent Attack Reaction
                </span>
                ${aiReactBonus > 0 ? `<span class="font-mono text-xs font-extrabold text-amber-400">+${aiReactBonus} Atk</span>` : ''}
              </div>
              ${aiReacts.length > 0 ? `
                <div class="flex flex-wrap gap-2">
                  ${aiReacts.map((rc) => {
                    const isPureGoAgain = !!rc.grantsGoAgain && !rc.reactBonus;
                    const reactBadge = isPureGoAgain ? 'ATK REACT (⚡ GA)' : `ATK REACT (+${rc.reactBonus || 3})`;
                    const reactSubtitle = isPureGoAgain
                      ? 'Grants Go Again • Click to zoom'
                      : `+${rc.reactBonus || 3} Power • Click to zoom`;
                    const rKey = registerInspectableCard(rc, reactBadge, 'bg-amber-500 text-slate-950');
                    return `
                      <button type="button" onclick="openCardInspectByKey('${rKey}')"
                        class="flex items-center gap-2 p-1.5 pr-2.5 rounded-lg bg-amber-950/40 border border-amber-500/50 hover:border-amber-400 text-left cursor-zoom-in transition">
                        ${rc.img ? `<img src="${escapeAttr(rc.img)}" alt="${escapeAttr(rc.name)}" width="450" height="628" class="w-8 h-11 rounded object-cover shrink-0" onerror="this.style.display='none';" />` : ''}
                        <div>
                          <div class="text-xs font-bold text-amber-200">${rc.name}</div>
                          <div class="text-[10px] text-amber-300/90">${reactSubtitle}</div>
                        </div>
                      </button>
                    `;
                  }).join('')}
                </div>
              ` : `
                <p class="text-xs text-slate-400 italic">${state.ai.name} passed Attack Reaction.</p>
              `}
            </div>

            <!-- Player Defense Reaction Window -->
            <div class="bg-obsidian/90 p-3 rounded-xl border border-amber-500/35 flex flex-col justify-between space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold uppercase tracking-wider text-amber-300">🛡️ Your Defense Reaction</span>
                <div class="flex items-center gap-2">
                  <span class="font-mono text-sm font-extrabold text-amber-400">+${state.chain.playerDefReactInput}</span>
                  ${state.chain.playerDefReactInput > 0 ? `<button type="button" onclick="resetPlayerDefReact()" class="text-[10px] text-slate-400 hover:text-white underline cursor-pointer">Reset</button>` : ''}
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" onclick="adjustPlayerDefReact(-1)" class="px-2.5 py-1.5 rounded-lg bg-slateforge hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer">-1</button>
                <button type="button" onclick="adjustPlayerDefReact(1)" class="px-2.5 py-1.5 rounded-lg bg-slateforge hover:bg-slate-800 border border-slate-700 text-xs font-bold text-amber-300 cursor-pointer">+1</button>
                <button type="button" onclick="adjustPlayerDefReact(3)" class="flex-1 py-1.5 px-2 rounded-lg bg-slateforge hover:bg-slate-800 border border-amber-500/40 text-xs font-bold text-amber-300 cursor-pointer">+3 (Sink / Fate)</button>
                <button type="button" onclick="adjustPlayerDefReact(4)" class="px-3 py-1.5 rounded-lg bg-slateforge hover:bg-slate-800 border border-amber-500/40 text-xs font-bold text-amber-300 cursor-pointer">+4</button>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <div class="flex items-center gap-1.5">
                  <span class="text-[10px] font-bold uppercase tracking-wider text-rose-300">⚔️ Attack Power:</span>
                  <button type="button" onclick="adjustAIAttackPower(-1)" class="px-2 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-xs font-mono font-bold text-rose-200 cursor-pointer">-1 Atk</button>
                  <button type="button" onclick="adjustAIAttackPower(1)" class="px-2 py-1 rounded-lg bg-slateforge hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-slate-300 cursor-pointer">+1</button>
                </div>
                ${(state.chain.playerAttackAdj || 0) !== 0 ? `
                  <div class="flex items-center gap-1.5">
                    <span class="font-mono text-xs font-extrabold ${state.chain.playerAttackAdj < 0 ? 'text-rose-300' : 'text-amber-300'}">${state.chain.playerAttackAdj > 0 ? `+${state.chain.playerAttackAdj}` : state.chain.playerAttackAdj} Atk</span>
                    <button type="button" onclick="resetAIAttackPowerAdj()" class="text-[10px] text-slate-400 hover:text-white underline cursor-pointer">Reset</button>
                  </div>
                ` : ''}
              </div>
              <div class="text-[10px] text-slate-400">
                Locked Block: <strong class="text-sky-300">${state.chain.playerBlockInput}</strong> + Defense Reaction: <strong class="text-amber-300">${state.chain.playerDefReactInput}</strong> = <strong class="text-white">${totalDef} Total Def</strong>
              </div>
            </div>
          </div>

          ${state.chain.onHit && incomingDmg > 0 ? (() => {
            const hadPummel = aiReacts.some((rc) => rc.name.toLowerCase().includes('pummel'));
            return `
              <div class="p-3 rounded-xl bg-rose-950/80 border-2 border-rose-500/70 text-rose-100 flex items-start gap-2.5 shadow-lg">
                <span class="text-xl leading-none shrink-0">${hadPummel ? '🪦' : '⚠️'}</span>
                <div class="text-xs leading-relaxed">
                  <div class="font-extrabold uppercase tracking-wider text-rose-300">
                    ${hadPummel ? 'Pummel On-Hit — Discard a Card!' : 'On-Hit Trigger Active'}
                  </div>
                  <div>
                    ${hadPummel
                      ? 'This attack currently deals damage! If you do not block it completely, you must <strong class="text-amber-300">discard 1 card from your hand</strong>.'
                      : state.chain.onHitDesc}
                  </div>
                </div>
              </div>
            `;
          })() : ''}

          <button type="button" onclick="resolveAIAttackAgainstPlayer()" class="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-600 to-red-600 hover:from-amber-500 hover:to-red-500 text-white font-bold text-sm tracking-wide shadow-lg transition cursor-pointer">
            RESOLVE DAMAGE (${incomingDmg > 0 ? `Take ${incomingDmg} Damage` : 'Blocked — No Damage'})
          </button>
        `}

        ${!state.chain.isPureDisruptionSpell ? renderInstantArcanePanel() : ''}
      </div>
    `;
    return;
  }

  // CASE 2: PLAYER ATTACKED AI (ATTACK REACTION STEP -> RESOLVE)
  if (state.chain.active && state.chain.attacker === 'player') {
    const reactBonus = state.chain.playerAtkReactBonus || 0;
    const totalAtk = state.chain.attackPower + reactBonus;
    const rawNetDmg = Math.max(0, totalAtk - state.chain.aiBlockedTotal);
    const wardPrevent = Math.min(rawNetDmg, state.ai.spectralShields || 0);
    const netDmg = Math.max(0, rawNetDmg - wardPrevent);
    const aiDidBlock = state.chain.aiBlockedTotal > 0;

    content.innerHTML = `
      <div class="bg-emerald-950/25 border border-emerald-700/50 rounded-xl p-4 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-bold uppercase tracking-wider text-emerald-400">Reaction Step — Your Attack on the Chain</span>
              ${aiDidBlock ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[10px] font-bold text-amber-300">Reprise Active</span>' : ''}
              ${(state.chain.piercing || 0) > 0 ? `
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                  state.chain.piercingTriggered
                    ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                    : 'bg-slate-800/80 border-slate-700 text-slate-400'
                }">🗡️ Piercing ${state.chain.piercing}${state.chain.piercingTriggered ? ` (+${state.chain.piercingBonus} vs Equipment!)` : ' (No Equipment Blocked)'}</span>
              ` : ''}
            </div>
            <h4 class="font-display text-xl font-bold text-white mt-0.5">
              ${state.chain.cardName}${reactBonus !== 0 ? ` <span class="text-amber-400 font-mono text-base">(${reactBonus > 0 ? `+${reactBonus}` : reactBonus} React)</span>` : ''}
            </h4>
            <div class="mt-2 space-y-1">
              <div class="text-xs font-semibold text-slate-300">AI Defense Response (Revealed on Table Above):</div>
              ${state.chain.aiBlockBreakdown.map((item) => `
                <div class="text-xs text-sky-300 flex items-center gap-1.5">
                  <span>🛡️</span> <span>${item}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="flex items-center gap-2 bg-obsidian p-2.5 rounded-xl border border-slate-800">
            <div class="text-center px-2">
              <div class="text-[10px] text-slate-400 uppercase font-bold">Your Atk</div>
              <div class="font-mono text-2xl font-extrabold text-emerald-400">${totalAtk}</div>
            </div>
            <div class="text-slate-600 font-bold">-</div>
            <div class="text-center px-2">
              <div class="text-[10px] text-slate-400 uppercase font-bold">AI Block</div>
              <div class="font-mono text-2xl font-extrabold text-sky-400">${state.chain.aiBlockedTotal}</div>
            </div>
            ${wardPrevent > 0 ? `
              <div class="text-slate-600 font-bold">-</div>
              <div class="text-center px-2">
                <div class="text-[10px] text-cyan-300 uppercase font-bold">Ward</div>
                <div class="font-mono text-2xl font-extrabold text-cyan-300">${wardPrevent}</div>
              </div>
            ` : ''}
            <div class="text-slate-600 font-bold">=</div>
            <div class="text-center px-2">
              <div class="text-[10px] text-slate-400 uppercase font-bold">Net Hit</div>
              <div class="font-mono text-2xl font-extrabold ${netDmg > 0 ? 'text-red-400' : 'text-slate-400'}">${netDmg}</div>
            </div>
          </div>
        </div>

        <!-- Attack Reaction Phase Controls -->
        <div class="bg-obsidian/90 border border-amber-500/35 rounded-xl p-3 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-bold uppercase tracking-wider text-amber-300">⚡ Attack Reaction Step (Add Power / Effects)</span>
            <div class="flex items-center gap-2">
              <button type="button" onclick="openPeekAIDeck()"
                class="px-2 py-1 rounded-lg bg-sky-950/60 border border-sky-500/50 hover:border-sky-400 text-[10px] font-bold text-sky-200 transition cursor-pointer">
                👁️ Peek Top of Deck
              </button>
              <span class="font-mono text-xs font-extrabold text-amber-400">${reactBonus >= 0 ? `+${reactBonus}` : reactBonus} Power</span>
              ${reactBonus !== 0 ? `<button type="button" onclick="resetPlayerAtkReact()" class="text-[10px] text-slate-400 hover:text-white underline cursor-pointer">Reset</button>` : ''}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" onclick="adjustPlayerAtkReact(-1)" class="px-2.5 py-1.5 rounded-lg bg-slateforge hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-slate-300 cursor-pointer">-1</button>
            <button type="button" onclick="adjustPlayerAtkReact(1)" class="px-2.5 py-1.5 rounded-lg bg-slateforge hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-amber-300 cursor-pointer">+1</button>
            <button type="button" onclick="adjustPlayerAtkReact(2)" class="px-2.5 py-1.5 rounded-lg bg-slateforge hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-amber-300 cursor-pointer">+2</button>
            <button type="button" onclick="adjustPlayerAtkReact(3)" class="px-2.5 py-1.5 rounded-lg bg-slateforge hover:bg-slate-800 border border-amber-500/40 text-xs font-mono font-bold text-amber-300 cursor-pointer">+3 (Razor / Out for Blood)</button>
            <button type="button" onclick="adjustPlayerAtkReact(4)" class="px-2.5 py-1.5 rounded-lg bg-slateforge hover:bg-slate-800 border border-amber-500/40 text-xs font-mono font-bold text-amber-300 cursor-pointer">+4 (Pummel)</button>
          </div>

          <div class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">Reaction Grants:</span>
            <button type="button" onclick="toggleChainGoAgain()"
              class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                state.chain.goAgain
                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                  : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
              }">⚡ Go Again</button>
            ${DISEASE_TOKEN_ORDER.map((k) => {
              const tok = DISEASE_TOKENS[k];
              const active = !!state.chain.onHitTokens?.[k];
              return `
                <button type="button" onclick="toggleChainOnHitToken('${k}')"
                  class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 cursor-pointer ${
                    active ? tok.badgeClass : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
                  }">
                  <span>${tok.icon}</span>
                  <span>+${tok.name}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        ${renderInstantArcanePanel()}

        <button type="button" onclick="resolvePlayerAttackChainLink()" class="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm tracking-wide shadow-lg transition cursor-pointer">
          RESOLVE CHAIN LINK (${
            netDmg > 0
              ? `${wardPrevent > 0 ? `Ward prevents ${wardPrevent} → ` : ''}Deal ${netDmg} Damage to AI`
              : wardPrevent > 0
                ? `Ward prevents all ${wardPrevent} — 0 Damage (No Hit)`
                : 'Blocked — 0 Damage'
          })
        </button>
      </div>
    `;
    return;
  }

  // CASE 2.5: AI FINISHED TURN — AWAITING PLAYER TO START THEIR TURN
  if (state.awaitingPlayerTurnStart) {
    if (linkBadge) {
      linkBadge.textContent = 'AI END PHASE';
      linkBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40';
    }
    const items = state.aiTurnSummary || [];
    content.innerHTML = `
      <div class="bg-amber-950/25 border-2 border-amber-500/50 rounded-xl p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="text-xs font-bold uppercase tracking-wider text-amber-400">🏁 Opponent Turn Complete</div>
            <h4 class="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
              ${state.ai.name} Finished Their Turn
            </h4>
          </div>
          <span class="px-3 py-1 rounded-full text-xs font-mono font-bold bg-slate-900 border border-amber-500/40 text-amber-300">
            End of Turn ${state.turnNumber}
          </span>
        </div>

        ${items.length > 0 ? `
          <div class="bg-obsidian/85 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">End Phase Summary</div>
            <ul class="space-y-1.5">
              ${items.map((line) => `
                <li class="text-xs leading-relaxed ${line.includes('FROSTBITE') ? 'text-cyan-300 font-bold' : line.includes('BLOODROT') || line.includes('Pummel') || line.includes('Discard') || line.includes('On-Hit') ? 'text-rose-300 font-bold' : line.includes('Intimidated') || line.includes('Turn 0') ? 'text-amber-300 font-bold' : 'text-slate-200'}">
                  ${line}
                </li>
              `).join('')}
            </ul>
          </div>
        ` : ''}

        ${renderInstantArcanePanel()}

        <button type="button" onclick="beginPlayerTurn()"
          class="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm tracking-wide shadow-lg transition cursor-pointer">
          ▶️ START MY TURN (Turn ${state.turnNumber + 1})
        </button>
      </div>
    `;
    return;
  }

  // CASE 2.6: PLAYER FINISHED TURN — DRAW UP & PREPARE BEFORE AI TURN STARTS
  if (state.awaitingAITurnStart) {
    if (linkBadge) {
      linkBadge.textContent = 'YOUR END PHASE';
      linkBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40';
    }
    const items = state.playerEndSummary || [];
    content.innerHTML = `
      <div class="bg-sky-950/25 border-2 border-sky-500/50 rounded-xl p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="text-xs font-bold uppercase tracking-wider text-sky-400">🏁 Your Turn Complete</div>
            <h4 class="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
              Draw Your Cards &amp; Prepare for ${state.ai.name}
            </h4>
          </div>
          <span class="px-3 py-1 rounded-full text-xs font-mono font-bold bg-slate-900 border border-sky-500/40 text-sky-300">
            End of Turn ${state.turnNumber}
          </span>
        </div>

        ${items.length > 0 ? `
          <div class="bg-obsidian/85 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">End Phase Checklist</div>
            <ul class="space-y-1.5">
              ${items.map((line) => `
                <li class="text-xs leading-relaxed ${line.includes('Bloodrot') ? 'text-rose-300 font-bold' : line.includes('Turn 0') || line.includes('Intimidated') ? 'text-amber-300 font-bold' : 'text-slate-200'}">
                  ${line}
                </li>
              `).join('')}
            </ul>
          </div>
        ` : ''}

        <button type="button" onclick="beginAITurn()"
          class="w-full py-3.5 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-bold text-sm tracking-wide shadow-lg transition cursor-pointer">
          ▶️ START ${state.ai.name.toUpperCase()}'S TURN (Turn ${state.turnNumber + 1})
        </button>
      </div>
    `;
    return;
  }

  // CASE 3: PLAYER TURN — ATTACK BUILDER & TURN CONTROLS
  const af = state.attackForm;
  const playerFrostbites = state.player.frostbites || 0;
  const playerFbKey = playerFrostbites > 0
    ? registerInspectableCard(FROSTBITE_TOKEN, `ACTIVE ×${playerFrostbites}`, 'bg-cyan-400 text-slate-950')
    : '';
  const showIyslanderInstantBtn =
    (state.ai.archetypeId === 'wizard' || state.ai.archetypeId === 'kano') && !state.ai.castInstantThisTurn;
  const instantBtnIcon = state.ai.archetypeId === 'kano' ? '🔥' : '❄️';
  const instantBtnTheme = state.ai.archetypeId === 'kano'
    ? 'bg-orange-950/80 hover:bg-orange-900/80 text-orange-200 border-orange-500/60'
    : 'bg-cyan-950/80 hover:bg-cyan-900/80 text-cyan-200 border-cyan-500/60';

  content.innerHTML = `
    <div class="space-y-4">
      ${playerFrostbites > 0 ? `
        <div class="p-3.5 rounded-xl bg-cyan-950/80 border-2 border-cyan-400 text-cyan-50 flex flex-wrap items-center justify-between gap-3 shadow-lg shadow-cyan-950/50">
          <div class="flex items-center gap-3 min-w-0">
            <button type="button" onclick="openCardInspectByKey('${playerFbKey}')" title="Click to inspect Frostbite token"
              class="shrink-0 cursor-zoom-in group">
              <img src="${escapeAttr(FROSTBITE_TOKEN.img)}" alt="Frostbite Token" width="450" height="628"
                class="w-10 h-14 rounded-md object-cover border border-cyan-300/70 group-hover:scale-105 transition"
                onerror="this.style.display='none';" />
            </button>
            <div class="text-xs leading-relaxed">
              <div class="font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <span>❄️ Active Frostbite Token${playerFrostbites > 1 ? 's' : ''}</span>
                <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[11px] text-amber-300">×${playerFrostbites}</span>
              </div>
              <div class="text-cyan-100 mt-0.5">
                Your next card or activated ability costs <strong class="text-amber-300">+${playerFrostbites} extra resource</strong>, then destroy ${playerFrostbites > 1 ? 'all Frostbites' : 'Frostbite'}.
              </div>
            </div>
          </div>
          <button type="button" onclick="resolvePlayerFrostbites()"
            class="px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-extrabold text-xs shadow transition cursor-pointer shrink-0">
            ❄️ Paid +${playerFrostbites} &amp; Destroy
          </button>
        </div>
      ` : ''}

      <div class="bg-obsidian/80 border border-slate-800 rounded-xl p-3.5 space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Declare Physical Card Attack</span>
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="adjustAttackPower(-1)" class="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold text-white">-</button>
            <span class="font-mono text-xl font-extrabold text-amber-400 px-2">${af.power}</span>
            <button type="button" onclick="adjustAttackPower(1)" class="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold text-white">+</button>
          </div>
        </div>

        <div class="grid grid-cols-5 sm:grid-cols-9 gap-1.5">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 10].map((p) => `
            <button type="button" onclick="setAttackPower(${p})" class="py-2 rounded-lg font-mono text-xs font-bold border transition ${
              af.power === p
                ? 'bg-amber-500/25 border-amber-500 text-amber-300'
                : 'bg-slateforge border-slate-800 text-slate-300 hover:border-slate-600'
            }">${p}</button>
          `).join('')}
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
          <button type="button" onclick="toggleAttackKeyword('goAgain')" class="py-2 px-2 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1 ${
            af.goAgain ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300' : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
          }"><span>⚡</span> Go Again</button>
          <button type="button" onclick="toggleAttackKeyword('onHit')" class="py-2 px-2 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1 ${
            af.onHit ? 'bg-red-500/20 border-red-500 text-red-300' : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
          }"><span>🎯</span> On-Hit</button>
          <button type="button" onclick="toggleAttackKeyword('dominate')" class="py-2 px-2 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1 ${
            af.dominate ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
          }"><span>👑</span> Dominate</button>
          <button type="button" onclick="toggleAttackKeyword('overpower')" class="py-2 px-2 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1 ${
            af.overpower ? 'bg-orange-500/20 border-orange-500 text-orange-300' : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
          }"><span>💥</span> Overpower</button>
          <button type="button" onclick="toggleAttackKeyword('arcane')" class="py-2 px-2 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1 col-span-2 sm:col-span-1 ${
            af.arcane ? 'bg-purple-500/20 border-purple-500 text-purple-300' : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
          }"><span>✨</span> Arcane</button>
        </div>

        <div class="pt-1 border-t border-slate-800/80 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">🗡️ Piercing (vs Equipment):</span>
            <div class="flex items-center gap-1.5">
              ${[0, 1, 2, 3].map((n) => `
                <button type="button" onclick="setAttackPiercing(${n})"
                  class="px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border transition cursor-pointer ${
                    (af.piercing || 0) === n
                      ? (n > 0 ? 'bg-rose-500/25 border-rose-400 text-rose-200' : 'bg-slate-800 border-slate-600 text-slate-200')
                      : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
                  }">${n === 0 ? 'Off' : `Piercing ${n}`}</button>
              `).join('')}
              <button type="button" onclick="adjustAttackPiercing(1)"
                class="px-2 py-1 rounded-lg font-mono text-[11px] font-bold bg-slateforge border border-slate-800 text-slate-300 hover:border-rose-400 hover:text-rose-200 cursor-pointer"
                title="Increase Piercing value">+1</button>
              ${(af.piercing || 0) > 3 ? `<span class="px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400 text-rose-200 font-mono text-[11px] font-bold">Piercing ${af.piercing}</span>` : ''}
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">On-Hit Create Disease Token:</span>
            <div class="flex flex-wrap gap-1.5">
              ${DISEASE_TOKEN_ORDER.map((k) => {
                const tok = DISEASE_TOKENS[k];
                const active = !!af.onHitTokens?.[k];
                return `
                  <button type="button" onclick="toggleAttackOnHitToken('${k}')"
                    class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 cursor-pointer ${
                      active
                        ? tok.badgeClass
                        : 'bg-slateforge border-slate-800 text-slate-400 hover:text-slate-200'
                    }">
                    <span>${tok.icon}</span>
                    <span>${tok.name}</span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        </div>

        <button type="button" onclick="declarePlayerAttack()" class="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-display font-bold text-sm tracking-wider shadow-lg transition cursor-pointer">
          ⚔️ DECLARE ${af.power} ${af.arcane ? 'ARCANE' : 'ATTACK'}${playerFrostbites > 0 ? ` (+${playerFrostbites} ❄️ Frostbite Tax)` : ''}
        </button>
      </div>

      ${(() => {
        const fb = state.player?.lastRunechantFeedback;
        if (!fb) return '';
        const toneClasses = fb.tone === 'ward'
          ? 'bg-cyan-950/60 border-cyan-500/50 text-cyan-100'
          : fb.tone === 'blocked'
            ? 'bg-sky-950/60 border-sky-500/50 text-sky-100'
            : 'bg-purple-950/60 border-purple-500/50 text-purple-100';
        const icon = fb.tone === 'ward' ? '🛡️' : '✨';
        return `
          <div class="runechant-feedback px-3 py-2 rounded-xl border ${toneClasses} text-xs flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span>${icon}</span>
              <span><strong class="font-mono text-amber-300">Runechant #${fb.count}:</strong> ${fb.message}</span>
            </div>
          </div>
        `;
      })()}

      <div class="flex flex-wrap gap-2">
        <button type="button" onclick="triggerPlayerRunechant()"
          title="Destroy 1 of your Runechants to deal 1 Arcane damage to AI (triggers AI Arcane Barrier & Spectral Shield Ward)"
          class="py-2.5 px-3 rounded-xl bg-purple-950/70 hover:bg-purple-900/70 text-xs font-bold text-purple-200 border border-purple-500/50 transition cursor-pointer">
          ✨ Runechant (1✨)
        </button>
        ${showIyslanderInstantBtn ? `
          <button type="button" onclick="triggerIyslanderInstantCheck()"
            title="Click after playing a physical Non-Attack Action or activating an ability to check if ${escapeAttr(state.ai.name.split(',')[0])} responds at Instant speed"
            class="flex-1 py-2.5 px-3 rounded-xl ${instantBtnTheme} text-xs font-bold border transition cursor-pointer">
            ${instantBtnIcon} Played Non-Attack / Check ${state.ai.name.split(',')[0]} Instant
          </button>
        ` : ''}
        ${state.chain.linkNumber > 0 ? `
          <button type="button" onclick="closePlayerCombatChain()" class="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 transition cursor-pointer">
            Close Combat Chain
          </button>
        ` : ''}
        <button type="button" onclick="endPlayerTurn()" class="flex-1 py-2.5 px-4 rounded-xl bg-indigo-950/80 hover:bg-indigo-900/80 text-xs font-bold text-indigo-200 border border-indigo-700/60 transition cursor-pointer">
          End Your Turn (Arsenal &amp; Draw Up) →
        </button>
      </div>
    </div>
  `;
}

export function renderPlayerAlliesSection() {
  const container = document.getElementById('playerAlliesSection');
  if (!container || !state) return;

  const allies = state.player.allies || [];
  const panelOpen = !!state.player.allyPanelOpen;
  const form = state.player.allyForm || { name: 'Custom Ally', power: 4, life: 3, goAgain: false, taunt: false };
  const canAllyAttack =
    state.activeTurn === 'player' &&
    !state.chain.active &&
    !state.awaitingPlayerTurnStart &&
    !state.awaitingAITurnStart &&
    !state.gameOver;
  const totalBoardPower = allies.reduce((sum, a) => sum + (a.power || 0), 0);

  container.innerHTML = `
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="text-xs font-bold uppercase tracking-wider text-emerald-300">🛡️ Your Arena Allies</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
            allies.length > 0
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
              : 'bg-slate-800 text-slate-400 border border-slate-700'
          }">${allies.length} active${allies.length > 0 ? ` • ${totalBoardPower}⚔️` : ''}</span>
        </div>
        <button type="button" onclick="toggleAllySummonPanel()"
          class="px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
            panelOpen
              ? 'bg-amber-500/20 border-amber-500 text-amber-200'
              : 'bg-emerald-950/70 hover:bg-emerald-900/70 border-emerald-500/50 text-emerald-200'
          }">
          ${panelOpen ? '✕ Close Summon Drawer' : '+ Summon Ally'}
        </button>
      </div>

      ${panelOpen ? `
        <div class="bg-obsidian/90 border border-emerald-500/35 rounded-xl p-3 space-y-3">
          <div class="text-[11px] text-slate-300 leading-snug">
            Tap a preset ally to summon onto your board, or create a custom ally below. <span class="text-slate-400">(CR 8.2.8: surviving allies heal to full Life each End Phase; AI decides whether to clear them or push face!)</span>
          </div>

          <div class="space-y-2">
            ${ALLY_PRESET_GROUPS.map((grp) => `
              <div>
                <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">${grp.icon} ${grp.group}</div>
                <div class="flex flex-wrap gap-1.5">
                  ${grp.presets.map((p) => `
                    <button type="button" onclick="summonPresetAlly('${p.id}')"
                      title="Summon ${escapeAttr(p.name)} (${p.power} Power, ${p.life} Life${p.goAgain ? ', Go Again' : ''})"
                      class="px-2.5 py-1 rounded-lg bg-slateforge hover:bg-slate-800 border border-slate-700 hover:border-emerald-400/60 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 transition cursor-pointer">
                      <span>${p.name.split(',')[0]}</span>
                      <span class="font-mono text-[10px] text-rose-300">${p.power}⚔️</span>
                      <span class="font-mono text-[10px] text-emerald-300">${p.life}❤️</span>
                      ${p.goAgain ? '<span class="text-[10px] text-amber-300" title="Go Again">⚡</span>' : ''}
                    </button>
                  `).join('')}
                </div>
              </div>
            `).join('')}
          </div>

          <div class="pt-2.5 border-t border-slate-800 space-y-2">
            <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300">✨ Custom Ally Builder</div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="text" value="${escapeAttr(form.name)}" oninput="setCustomAllyField('name', this.value)"
                placeholder="Ally Name"
                class="flex-1 min-w-[130px] px-2.5 py-1.5 rounded-lg bg-slateforge border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500" />

              <div class="flex items-center gap-1 bg-slateforge px-2 py-1 rounded-lg border border-slate-700">
                <span class="text-[10px] text-rose-300 font-bold">⚔️</span>
                <button type="button" onclick="adjustCustomAllyStat('power', -1)" class="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer">-</button>
                <span class="font-mono text-xs font-extrabold text-rose-300 px-1">${form.power}</span>
                <button type="button" onclick="adjustCustomAllyStat('power', 1)" class="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer">+</button>
              </div>

              <div class="flex items-center gap-1 bg-slateforge px-2 py-1 rounded-lg border border-slate-700">
                <span class="text-[10px] text-emerald-300 font-bold">❤️</span>
                <button type="button" onclick="adjustCustomAllyStat('life', -1)" class="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer">-</button>
                <span class="font-mono text-xs font-extrabold text-emerald-300 px-1">${form.life}</span>
                <button type="button" onclick="adjustCustomAllyStat('life', 1)" class="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer">+</button>
              </div>

              <button type="button" onclick="toggleCustomAllyFlag('goAgain')"
                class="px-2 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  form.goAgain
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                    : 'bg-slateforge border-slate-700 text-slate-400 hover:text-slate-200'
                }">⚡ GA</button>

              <button type="button" onclick="toggleCustomAllyFlag('taunt')"
                title="Must-Target / Taunt (e.g. Chum, Friendly First Mate)"
                class="px-2 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  form.taunt
                    ? 'bg-amber-500/25 border-amber-500 text-amber-200'
                    : 'bg-slateforge border-slate-700 text-slate-400 hover:text-slate-200'
                }">🛡️ Taunt</button>

              <button type="button" onclick="summonCustomAlly()"
                class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow transition cursor-pointer">
                + Summon
              </button>
            </div>
          </div>
        </div>
      ` : ''}

      ${allies.length > 0 ? `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${allies.map((ally) => {
            const isDamaged = ally.life < ally.maxLife;
            const isCurrentTarget = state.chain.active && state.chain.attacker === 'ai' && state.chain.targetAllyId === ally.uid;
            return `
              <div class="p-2.5 rounded-xl border transition space-y-2 ${
                isCurrentTarget
                  ? 'bg-amber-950/50 border-amber-400 shadow-lg shadow-amber-950/40'
                  : ally.taunt
                    ? 'bg-obsidian/95 border-amber-500/50'
                    : 'bg-obsidian/85 border-slate-800'
              }">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="text-sm leading-none">${ally.icon || '🛡️'}</span>
                      <span class="text-xs font-bold text-white truncate" title="${escapeAttr(ally.name)}">${ally.name}</span>
                      ${isCurrentTarget ? '<span class="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-extrabold uppercase">🎯 Targeted</span>' : ''}
                    </div>
                  </div>
                  <button type="button" onclick="removePlayerAlly('${ally.uid}')" title="Destroy / Remove Ally"
                    class="text-slate-500 hover:text-rose-400 text-xs font-bold px-1 leading-none cursor-pointer">✕</button>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-1.5">
                  <div class="flex items-center gap-1.5">
                    <div class="flex items-center gap-1 bg-slateforge px-1.5 py-0.5 rounded-lg border border-slate-800">
                      <button type="button" onclick="adjustPlayerAllyStat('${ally.uid}', 'power', -1)" class="w-4 h-4 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer">-</button>
                      <span class="font-mono text-xs font-extrabold text-rose-300 px-0.5">⚔️${ally.power}</span>
                      <button type="button" onclick="adjustPlayerAllyStat('${ally.uid}', 'power', 1)" class="w-4 h-4 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer">+</button>
                    </div>

                    <div class="flex items-center gap-1 bg-slateforge px-1.5 py-0.5 rounded-lg border ${isDamaged ? 'border-amber-500/50' : 'border-slate-800'}">
                      <button type="button" onclick="adjustPlayerAllyStat('${ally.uid}', 'life', -1)" class="w-4 h-4 rounded bg-slate-800 hover:bg-red-900/70 text-[10px] font-bold text-slate-300 cursor-pointer">-</button>
                      <span class="font-mono text-xs font-extrabold ${isDamaged ? 'text-amber-300' : 'text-emerald-300'} px-0.5">❤️${ally.life}/${ally.maxLife}</span>
                      <button type="button" onclick="adjustPlayerAllyStat('${ally.uid}', 'life', 1)" class="w-4 h-4 rounded bg-slate-800 hover:bg-emerald-900/70 text-[10px] font-bold text-slate-300 cursor-pointer">+</button>
                    </div>
                  </div>

                  <div class="flex items-center gap-1">
                    <button type="button" onclick="togglePlayerAllyFlag('${ally.uid}', 'goAgain')"
                      title="Toggle Go Again on this Ally"
                      class="px-1.5 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer ${
                        ally.goAgain
                          ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                          : 'bg-slateforge border-slate-800 text-slate-500 hover:text-slate-300'
                      }">⚡ GA</button>
                    <button type="button" onclick="togglePlayerAllyFlag('${ally.uid}', 'taunt')"
                      title="Toggle Must-Target / Taunt (e.g. Chum activated ability)"
                      class="px-1.5 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer ${
                        ally.taunt
                          ? 'bg-amber-500/25 border-amber-500 text-amber-200'
                          : 'bg-slateforge border-slate-800 text-slate-500 hover:text-slate-300'
                      }">🛡️ Taunt</button>
                  </div>
                </div>

                <button type="button" onclick="attackWithPlayerAlly('${ally.uid}')"
                  ${canAllyAttack ? '' : 'disabled'}
                  class="w-full py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1.5 ${
                    !canAllyAttack
                      ? 'bg-slate-900 text-slate-600 border border-slate-800 cursor-not-allowed'
                      : ally.attackedThisTurn
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer'
                        : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow cursor-pointer'
                  }">
                  <span>${ally.attackedThisTurn ? `✓ Attacked (Swing ${ally.power}⚔️ Again)` : `⚔️ Attack with ${ally.name.split(',')[0]} (${ally.power}⚔️${ally.goAgain ? ' • ⚡' : ''})`}</span>
                </button>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

export function renderCombatLog() {
  const container = document.getElementById('combatLogContainer');
  container.innerHTML = state.logs.map((entry) => {
    let style = 'bg-obsidian/70 border-slate-800/80 text-slate-300';
    if (entry.type === 'player') style = 'bg-emerald-950/25 border-emerald-800/40 text-emerald-200';
    if (entry.type === 'ai') style = 'bg-red-950/25 border-red-800/40 text-red-200';

    let cardBadge = '';
    if (entry.cardObj) {
      const key = registerInspectableCard(entry.cardObj, 'LOG CARD', 'bg-amber-500 text-slate-950');
      cardBadge = `
        <button type="button" onclick="openCardInspectByKey('${key}')"
          class="mt-1.5 inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-[10px] font-semibold text-amber-300 transition cursor-zoom-in">
          ${entry.cardObj.img ? `<img src="${escapeAttr(entry.cardObj.img)}" alt="" width="450" height="628" loading="lazy" decoding="async" class="w-4 h-5 rounded-sm object-cover shrink-0" onerror="this.style.display='none';" />` : '<span>🃏</span>'}
          <span>Inspect ${entry.cardObj.name}</span>
        </button>
      `;
    }

    return `
      <div class="p-2 rounded-lg border ${style} leading-snug">
        <div>
          <span class="font-mono text-[10px] opacity-60 mr-1.5">[T${entry.turn}]</span>
          <span>${entry.message}</span>
        </div>
        ${cardBadge}
      </div>
    `;
  }).join('');
}

export function renderAll() {
  if (!state) return;
  clearInspectCache();

  document.getElementById('turnBadge').textContent = state.isTurnZero
    ? 'Turn 0 (Opening)'
    : `Turn ${state.turnNumber}`;

  const arch = ARCHETYPES[state.ai.archetypeId];
  const heroThumb = document.getElementById('aiHeroCardThumb');
  if (heroThumb && arch) {
    const heroImg = state.format === 'sage' ? arch.youngImg : arch.adultImg;
    const fallbackSvg = ART_LIBRARY[state.ai.heroArt] || ART_LIBRARY.ninja_hero;
    heroThumb.innerHTML = `
      <img src="${escapeAttr(heroImg)}" alt="${escapeAttr(state.ai.name)}" width="450" height="628" decoding="async"
        class="w-full h-full object-cover object-top"
        onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
      <div class="hidden w-full h-full">${fallbackSvg}</div>
    `;
  }

  document.getElementById('aiNameDisplay').textContent = state.ai.name;
  document.getElementById('aiArchetypeTag').textContent = state.ai.shortName;
  document.getElementById('aiFormatTag').textContent = `${state.format === 'sage' ? 'SAGE • Young' : 'CC • Adult'} • 🧠 ${state.ai.intellect}`;
  document.getElementById('aiSubtitleDisplay').textContent = state.ai.subtitle;
  document.getElementById('aiLifeDisplay').textContent = state.ai.life;
  document.getElementById('aiHandCount').textContent = state.ai.hand.length;
  document.getElementById('aiFloatingPitch').textContent = state.ai.floatingPitch;
  const aiDeckEl = document.getElementById('aiDeckCount');
  if (aiDeckEl) {
    const deckLen = state.ai.deck.length;
    aiDeckEl.textContent = deckLen;
    aiDeckEl.className = `font-mono text-lg font-extrabold ${
      deckLen <= 5 ? 'text-rose-400' : deckLen <= 12 ? 'text-amber-300' : 'text-sky-300'
    }`;
  }
  const gyCount = state.ai.graveyard?.length || 0;
  const banCount = state.ai.banished?.length || 0;
  document.getElementById('deckCountBadge').textContent =
    `AI Deck: ${state.ai.deck.length}${gyCount ? ` • GY: ${gyCount}` : ''}${banCount ? ` • Banished: ${banCount}` : ''}`;

  const handEl = document.getElementById('aiHandVisual');
  handEl.innerHTML = state.ai.hand.length === 0
    ? '<span class="text-xs text-slate-500 italic">0 cards</span>'
    : state.ai.hand.map(() => '<div class="w-6 h-9 rounded border border-amber-500/50 card-back shadow-sm"></div>').join('');

  const aiArsEl = document.getElementById('aiArsenalVisual');
  if (!state.ai.arsenal) {
    aiArsEl.innerHTML = '<span class="text-xs text-slate-500 italic">Empty</span>';
  } else if (state.ai.arsenalFaceUp) {
    const arsExtras = [];
    if (state.ai.arsenalBonusPower > 0) arsExtras.push(`+${state.ai.arsenalBonusPower}⚔️`);
    if (state.ai.arsenalDominate) arsExtras.push('DOMINATE');
    const arsBadge = arsExtras.length > 0 ? `FACE-UP (${arsExtras.join(' • ')})` : 'ARSENAL (FACE-UP)';
    const arsKey = registerInspectableCard(state.ai.arsenal, arsBadge, 'bg-amber-500 text-slate-950');
    aiArsEl.innerHTML = `
      <button type="button" onclick="openCardInspectByKey('${arsKey}')"
        title="Face-up Arsenal: ${escapeAttr(state.ai.arsenal.name)} (Click to zoom)"
        class="h-10 px-1.5 rounded-lg border border-amber-400 bg-amber-950/50 hover:bg-amber-900/60 flex items-center gap-1.5 cursor-zoom-in shadow transition">
        ${state.ai.arsenal.img ? `
          <img src="${escapeAttr(state.ai.arsenal.img)}" alt="${escapeAttr(state.ai.arsenal.name)}" width="450" height="628"
            class="w-6 h-8 rounded-sm object-cover border border-amber-300/60 shrink-0"
            onerror="this.style.display='none';" />
        ` : ''}
        <span class="text-[9px] font-extrabold text-amber-200 uppercase leading-tight">
          UP${state.ai.arsenalDominate ? ' 👑' : ''}${state.ai.arsenalBonusPower > 0 ? ` +${state.ai.arsenalBonusPower}` : ''}
        </span>
      </button>
    `;
  } else {
    aiArsEl.innerHTML = '<div class="w-9 h-6 rounded border border-red-500/60 card-back flex items-center justify-center text-[9px] text-amber-300 font-bold shadow" title="Face-down Arsenal Card">ARS</div>';
  }

  const activeWeapon = (state.format === 'sage' && arch.sageWeapon) ? arch.sageWeapon : arch.weapon;
  const weaponKey = registerInspectableCard(activeWeapon, 'SIGNATURE WEAPON', 'bg-amber-500 text-slate-950');
  const weaponStatText = activeWeapon.isArcaneBoost ? '+1✨' : activeWeapon.isBow ? '🏹 Bow' : `⚔️${activeWeapon.attack}`;
  const weaponStatColor = activeWeapon.isArcaneBoost ? 'text-purple-300' : activeWeapon.isBow ? 'text-amber-300' : 'text-red-400';
  const weaponCardHTML = `
    <button type="button" onclick="openCardInspectByKey('${weaponKey}')"
      class="p-1.5 rounded-lg border text-left transition bg-amber-950/35 hover:bg-amber-900/45 border-amber-500/60 cursor-zoom-in flex items-center gap-1.5 min-w-0">
      ${activeWeapon.img ? `
        <img src="${escapeAttr(activeWeapon.img)}" alt="${escapeAttr(activeWeapon.name)}" width="450" height="628" loading="lazy" decoding="async"
          class="w-7 h-10 rounded object-cover border border-amber-400/50 shrink-0"
          onerror="this.style.display='none';" />
      ` : ''}
      <div class="min-w-0 flex-1">
        <div class="flex items-center justify-between text-[9px] text-amber-300">
          <span class="font-bold">Wpn</span>
          <span class="font-mono font-extrabold ${weaponStatColor}">${weaponStatText}</span>
        </div>
        <div class="text-[10px] font-bold text-amber-100 truncate" title="${escapeAttr(activeWeapon.name)}">${activeWeapon.name}</div>
      </div>
    </button>
  `;

  const eqGrid = document.getElementById('aiEquipmentGrid');
  const getEqAB = (eq) => {
    if (!eq || eq.broken) return 0;
    if (typeof eq.arcaneBarrier === 'number') return eq.arcaneBarrier;
    const m = String(eq.text || '').match(/Arcane Barrier\s+(\d+)/i);
    return m ? parseInt(m[1], 10) : 0;
  };
  const totalActiveAB = state.ai.equipment.reduce((sum, eq) => sum + getEqAB(eq), 0);
  const abControls = document.getElementById('aiArcaneBarrierControls');
  if (abControls) {
    const curLevel = state.ai.sideboardABLevel || 0;
    abControls.innerHTML = `
      <span class="text-[10px] font-bold text-purple-300 mr-0.5" title="Sideboard Common Nullrune Arcane Barrier gear onto the AI">✨ AB ${totalActiveAB}:</span>
      ${[
        { lvl: 0, label: 'Std' },
        { lvl: 2, label: 'AB2' },
        { lvl: 3, label: 'AB3' },
        { lvl: 4, label: 'AB4' },
      ].map(({ lvl, label }) => `
        <button type="button" onclick="setInMatchAIArcaneBarrier(${lvl})"
          title="${lvl === 0 ? 'Reset AI to standard equipment' : `Sideboard Nullrune for Arcane Barrier ${lvl}`}"
          class="px-1.5 py-0.5 rounded text-[9px] font-bold border transition cursor-pointer ${
            curLevel === lvl
              ? 'bg-purple-500/30 border-purple-400 text-purple-100'
              : 'bg-obsidian border-slate-700 text-slate-400 hover:border-purple-400/60 hover:text-purple-200'
          }">${label}</button>
      `).join('')}
    `;
  }
  const armorCardsHTML = state.ai.equipment.map((eq) => {
    const isBroken = !!eq.broken;
    const eqAB = getEqAB(eq);
    const isBattlewornZero = !isBroken && eq.type === 'Battleworn' && eq.maxBlock > 0 && eq.block <= 0;
    const eqCardObj = {
      name: eq.name,
      cost: 0,
      block: eq.block,
      art: eq.art || 'armor_gear',
      img: eq.img || '',
      rarity: eq.rarity || 'R',
      cardType: `Equipment • ${eq.slot}`,
      text: eq.text,
    };
    const eqKey = registerInspectableCard(
      eqCardObj,
      isBroken ? 'DESTROYED' : isBattlewornZero ? 'BATTLEWORN (0 DEF)' : eqAB > 0 ? `ARCANE BARRIER ${eqAB}` : eq.type.toUpperCase(),
      isBroken ? 'bg-red-600 text-white' : eqAB > 0 ? 'bg-purple-500 text-white' : 'bg-sky-400 text-slate-950',
    );
    const statBadge = eqAB > 0 && eq.block === 0
      ? `<span class="font-mono font-extrabold text-purple-300">✨AB${eqAB}</span>`
      : eqAB > 0
        ? `<span class="font-mono font-extrabold text-sky-400">🛡️${eq.block}<span class="text-purple-300 ml-0.5">✨${eqAB}</span></span>`
        : `<span class="font-mono font-extrabold ${eq.block > 0 ? 'text-sky-400' : 'text-slate-500'}">🛡️${eq.block}</span>`;
    return `
      <button type="button" onclick="openCardInspectByKey('${eqKey}')"
        class="p-1.5 rounded-lg border text-left transition cursor-zoom-in flex items-center gap-1.5 min-w-0 ${
          isBroken
            ? 'bg-obsidian/40 border-slate-800/60 opacity-45 line-through'
            : eqAB > 0
              ? 'bg-purple-950/35 hover:bg-purple-900/45 border-purple-500/50'
              : 'bg-obsidian/95 hover:bg-slate-800/85 border-slate-700/90'
        }">
        ${eq.img ? `
          <img src="${escapeAttr(eq.img)}" alt="${escapeAttr(eq.name)}" width="450" height="628" loading="lazy" decoding="async"
            class="w-7 h-10 rounded object-cover border border-slate-600/60 shrink-0 ${isBroken ? 'grayscale' : ''}"
            onerror="this.style.display='none';" />
        ` : ''}
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between text-[9px] text-slate-400">
            <span>${eq.slot}</span>
            ${statBadge}
          </div>
          <div class="text-[10px] font-semibold text-slate-200 truncate" title="${escapeAttr(eq.name)}">${eq.name}</div>
        </div>
      </button>
    `;
  }).join('');
  eqGrid.innerHTML = weaponCardHTML + armorCardsHTML;

  renderAIDiseaseTokens();
  renderAIRevealedCardStage();

  document.getElementById('playerNameDisplay').textContent = state.player.name;
  const playerPortrait = document.getElementById('playerHeroPortrait');
  if (playerPortrait) {
    const pArch = getPlayerHero(state.player.heroId);
    if (pArch) {
      const pImg = state.format === 'sage' ? pArch.youngImg : pArch.adultImg;
      const pArtSvg = ART_LIBRARY[pArch.heroArt] || ART_LIBRARY.ninja_hero;
      const pMediaHtml = pImg
        ? `<img src="${escapeAttr(pImg)}" alt="${escapeAttr(state.player.name)}" width="450" height="628"
            class="w-full h-full object-cover object-top"
            onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
          <div class="hidden w-full h-full">${pArtSvg}</div>`
        : `<div class="w-full h-full">${pArtSvg}</div>`;
      playerPortrait.innerHTML = `
        <button type="button" onclick="inspectSetupHeroCard('${escapeAttr(pArch.id)}')"
          title="Click to zoom ${escapeAttr(state.player.name)}"
          class="group w-full h-full relative cursor-zoom-in block">
          ${pMediaHtml}
          <span class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-xs" aria-hidden="true">🔍</span>
        </button>
      `;
    } else {
      playerPortrait.innerHTML = '🧙‍♂️';
    }
  }
  document.getElementById('playerLifeDisplay').textContent = state.player.life;
  document.getElementById('playerApDisplay').textContent = state.player.ap;
  document.getElementById('playerPitchDisplay').textContent = state.player.pitch;

  const arsBtn = document.getElementById('playerArsenalBtn');
  arsBtn.textContent = state.player.arsenal ? 'Occupied' : 'Empty';
  arsBtn.className = `mt-1.5 px-3 py-1 rounded-lg text-xs font-bold border transition ${
    state.player.arsenal
      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
      : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-amber-500'
  }`;

  const markedBtn = document.getElementById('playerMarkedBtn');
  if (markedBtn) {
    markedBtn.textContent = state.player.marked ? '🎯 Marked' : 'Not Marked';
    markedBtn.className = `mt-1.5 px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
      state.player.marked
        ? 'bg-red-500/25 border-red-400 text-red-200'
        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-red-500'
    }`;
  }

  renderPlayerAlliesSection();

  const playerTokensBar = document.getElementById('playerTokensBar');
  if (playerTokensBar) {
    const fbCount = state.player.frostbites || 0;
    const brCount = state.player.bloodrots || 0;
    const frCount = state.player.frailties || 0;
    const inCount = state.player.inertias || 0;
    const isPlayerMarked = !!state.player.marked;
    const tokenCards = [];

    if (isPlayerMarked) {
      const hudMkKey = registerInspectableCard(MARKED_TOKEN, 'YOUR HERO', 'bg-red-500 text-white');
      tokenCards.push(`
        <div class="flex flex-wrap items-center justify-between gap-2 w-full p-2 rounded-xl border bg-red-950/75 border-red-500/60 text-red-100">
          <button type="button" onclick="openCardInspectByKey('${hudMkKey}')" title="Click to inspect Marked"
            class="flex items-center gap-2 text-left cursor-zoom-in group">
            <div class="w-7 h-10 rounded bg-red-900/70 border border-red-400/60 flex items-center justify-center text-base shrink-0 group-hover:scale-105 transition">
              ${MARKED_TOKEN.icon}
            </div>
            <div>
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-bold text-white">🎯 Marked (Your Hero)</span>
              </div>
              <div class="text-[10px] text-red-200/90 leading-tight">Remains marked until hit by an opponent source (enables Marked triggers like Scuttle the Canal).</div>
            </div>
          </button>
          <button type="button" onclick="toggleHeroMarked('player')"
            class="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-extrabold transition cursor-pointer shrink-0">
            Clear
          </button>
        </div>
      `);
    }

    if (fbCount > 0) {
      const hudFbKey = registerInspectableCard(FROSTBITE_TOKEN, `YOUR ARENA ×${fbCount}`, 'bg-cyan-400 text-slate-950');
      tokenCards.push(`
        <div class="flex items-center justify-between gap-2 w-full p-2 rounded-xl border bg-cyan-950/70 border-cyan-500/60 text-cyan-100">
          <button type="button" onclick="openCardInspectByKey('${hudFbKey}')" title="Click to inspect Frostbite"
            class="flex items-center gap-2 text-left cursor-zoom-in group">
            <img src="${escapeAttr(FROSTBITE_TOKEN.img)}" alt="Frostbite" width="450" height="628"
              class="w-7 h-10 rounded object-cover border border-cyan-300/60 shrink-0 group-hover:scale-105 transition"
              onerror="this.style.display='none';" />
            <div>
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-bold text-white">❄️ Frostbite (Your Arena)</span>
                <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${fbCount}</span>
              </div>
              <div class="text-[10px] text-cyan-200/90 leading-tight">Next card or activated ability costs +${fbCount} resource</div>
            </div>
          </button>
          <button type="button" onclick="resolvePlayerFrostbites()"
            class="px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-[11px] font-extrabold transition cursor-pointer shrink-0">
            Paid &amp; Destroy
          </button>
        </div>
      `);
    }

    if (brCount > 0) {
      const hudBrKey = registerInspectableCard(DISEASE_TOKENS.bloodrot, `YOUR ARENA ×${brCount}`, 'bg-rose-500 text-white');
      tokenCards.push(`
        <div class="flex flex-wrap items-center justify-between gap-2 w-full p-2 rounded-xl border bg-rose-950/75 border-rose-500/60 text-rose-100">
          <button type="button" onclick="openCardInspectByKey('${hudBrKey}')" title="Click to inspect Bloodrot Pox"
            class="flex items-center gap-2 text-left cursor-zoom-in group">
            <img src="${escapeAttr(DISEASE_TOKENS.bloodrot.img)}" alt="Bloodrot Pox" width="450" height="628"
              class="w-7 h-10 rounded object-cover border border-rose-300/60 shrink-0 group-hover:scale-105 transition"
              onerror="this.style.display='none';" />
            <div>
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-bold text-white">🩸 Bloodrot Pox (Your Arena)</span>
                <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${brCount}</span>
              </div>
              <div class="text-[10px] text-rose-200/90 leading-tight">End Phase: Destroy — Pay 3 resources or take 2 damage</div>
            </div>
          </button>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" onclick="resolvePlayerBloodrot(true)"
              class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-rose-400/50 text-rose-100 text-[11px] font-bold transition cursor-pointer">
              Paid 3 (0 Dmg)
            </button>
            <button type="button" onclick="resolvePlayerBloodrot(false)"
              class="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold transition cursor-pointer">
              Take 2 Dmg
            </button>
          </div>
        </div>
      `);
    }

    if (frCount > 0) {
      const hudFrKey = registerInspectableCard(DISEASE_TOKENS.frailty, `YOUR ARENA ×${frCount}`, 'bg-amber-500 text-slate-950');
      tokenCards.push(`
        <div class="flex flex-wrap items-center justify-between gap-2 w-full p-2 rounded-xl border bg-amber-950/75 border-amber-500/60 text-amber-100">
          <button type="button" onclick="openCardInspectByKey('${hudFrKey}')" title="Click to inspect Frailty"
            class="flex items-center gap-2 text-left cursor-zoom-in group">
            <img src="${escapeAttr(DISEASE_TOKENS.frailty.img)}" alt="Frailty" width="450" height="628"
              class="w-7 h-10 rounded object-cover border border-amber-300/60 shrink-0 group-hover:scale-105 transition"
              onerror="this.style.display='none';" />
            <div>
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-bold text-white">🦴 Frailty (Your Arena)</span>
                <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${frCount}</span>
              </div>
              <div class="text-[10px] text-amber-200/90 leading-tight">Your Arsenal &amp; Weapon attacks have -${frCount} Power until End of Turn</div>
            </div>
          </button>
          <button type="button" onclick="resolvePlayerFrailties()"
            class="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 text-[11px] font-extrabold transition cursor-pointer shrink-0">
            Clear
          </button>
        </div>
      `);
    }

    if (inCount > 0) {
      const hudInKey = registerInspectableCard(DISEASE_TOKENS.inertia, `YOUR ARENA ×${inCount}`, 'bg-violet-500 text-white');
      tokenCards.push(`
        <div class="flex flex-wrap items-center justify-between gap-2 w-full p-2 rounded-xl border bg-violet-950/75 border-violet-500/60 text-violet-100">
          <button type="button" onclick="openCardInspectByKey('${hudInKey}')" title="Click to inspect Inertia"
            class="flex items-center gap-2 text-left cursor-zoom-in group">
            <img src="${escapeAttr(DISEASE_TOKENS.inertia.img)}" alt="Inertia" width="450" height="628"
              class="w-7 h-10 rounded object-cover border border-violet-300/60 shrink-0 group-hover:scale-105 transition"
              onerror="this.style.display='none';" />
            <div>
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-bold text-white">🌀 Inertia (Your Arena)</span>
                <span class="px-1.5 py-0.5 rounded bg-black/50 font-mono text-[10px] font-extrabold text-amber-300">×${inCount}</span>
              </div>
              <div class="text-[10px] text-violet-200/90 leading-tight">End Phase: Destroy &amp; put all cards from hand &amp; Arsenal on bottom of deck</div>
            </div>
          </button>
          <button type="button" onclick="resolvePlayerInertias()"
            class="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-extrabold transition cursor-pointer shrink-0">
            Bottomed Hand/Ars
          </button>
        </div>
      `);
    }

    if (tokenCards.length > 0) {
      playerTokensBar.classList.remove('hidden');
      playerTokensBar.innerHTML = tokenCards.join('');
    } else {
      playerTokensBar.classList.add('hidden');
      playerTokensBar.innerHTML = '';
    }
  }

  const banner = document.getElementById('activeTurnBanner');
  const tipText = document.getElementById('coachTipText');
  if (state.gameOver) {
    const playerWon = state.winner === 'player';
    banner.textContent = playerWon
      ? `🏆 VICTORY — Defeated ${state.ai.name}!`
      : `⚔️ DEFEAT — ${state.ai.name} Prevails`;
    banner.className = playerWon
      ? 'px-3 py-1 rounded-full text-xs font-bold bg-amber-500/25 text-amber-200 border border-amber-400/60'
      : 'px-3 py-1 rounded-full text-xs font-bold bg-red-500/20 text-red-300 border border-red-500/40';
    tipText.textContent = 'Match complete! Review the final board and combat log, click Undo to step back, or start a Rematch / New Match.';
  } else if (state.pendingInstantArcane) {
    banner.textContent = '✨ INSTANT ARCANE ON THE STACK — Resolve & Return to Combat';
    banner.className = 'px-3 py-1 rounded-full text-xs font-bold bg-purple-500/25 text-purple-200 border border-purple-400/60';
    tipText.textContent = `Review ${state.ai.name}'s Arcane Barrier pitch response, apply any Amp modifiers if needed, then click Resolve Arcane to deal damage and resume your combat step.`;
  } else if (state.pendingContract) {
    banner.textContent = `📜 CONTRACT CHECK — ${state.pendingContract.cardName}`;
    banner.className = 'px-3 py-1 rounded-full text-xs font-bold bg-amber-500/25 text-amber-200 border border-amber-400/60';
    tipText.textContent = `${state.pendingContract.banishInstruction} Then answer "${state.pendingContract.question}" to determine whether ${state.ai.name} creates Silver.`;
  } else if (state.awaitingPlayerTurnStart) {
    banner.textContent = `🏁 ${state.ai.name.toUpperCase()} ENDED TURN — Ready for Your Turn`;
    banner.className = 'px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50';
    tipText.textContent = 'Review the opponent’s End Phase summary and revealed cards above, return any Intimidated cards to your hand, then click Start My Turn.';
  } else if (state.awaitingAITurnStart) {
    banner.textContent = `🃏 YOUR END PHASE — Draw Up Before ${state.ai.name.toUpperCase()}'s Turn`;
    banner.className = 'px-3 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/50';
    tipText.textContent = 'Load your physical Arsenal if desired and draw your hand back up to Intellect, then click Start Opponent Turn when ready.';
  } else if (state.chain.active && state.chain.isInstantInterrupt) {
    const instIcon = state.ai.archetypeId === 'kano' ? '🔥' : '❄️';
    banner.textContent = `${instIcon} ${state.ai.name.toUpperCase()} INSTANT ON YOUR TURN — Resolve Arcane${state.chain.createdFrostbite > 0 ? ' & Frostbite' : ''}!`;
    banner.className = 'px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/60';
    tipText.textContent = state.chain.createdFrostbite > 0
      ? `${state.ai.name} played an Ice card on your turn! Create a Frostbite token under your control (+1 cost to your next card/ability), then enter Arcane Barrier prevented and resolve.`
      : `${state.ai.name} responded at Instant speed on your turn! Enter any Arcane Barrier prevented from your physical cards, then click Confirm & Resolve.`;
  } else if (state.activeTurn === 'player') {
    banner.textContent = 'YOUR TURN — Play Physical Cards & Attack';
    banner.className = 'px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
    tipText.textContent = state.chain.active
      ? 'Inspect the AI’s revealed blocking cards above, apply any Attack Reactions on your physical cards, then click Resolve Chain Link.'
      : 'Play actions or attacks from your physical hand. Use the Attack Builder to declare each attack against the AI, or click End Your Turn when done.';
  } else if (state.chain.active && state.chain.attacker === 'ai' && state.chain.targetAllyId && !state.chain.isRunechantTrigger) {
    banner.textContent = `🎯 ${state.ai.name.toUpperCase()} TARGETS ${(state.chain.targetAllyName || 'YOUR ALLY').toUpperCase()}!`;
    banner.className = 'px-3 py-1 rounded-full text-xs font-bold bg-amber-500/25 text-amber-200 border border-amber-400/60';
    tipText.textContent = `CR 8.2.8d: You cannot declare hand/equipment blocks or Defense Reactions when an Ally is attacked. Enter any Damage Prevention (Ward, Quell, Sawbones) or Instant modifiers, then click Resolve Attack.`;
  } else {
    banner.textContent = `${state.ai.name.toUpperCase()}'S TURN — ${state.chain.aiAttackPhase === 'reaction' ? 'Reaction Step!' : 'Defend!'}`;
    banner.className = 'px-3 py-1 rounded-full text-xs font-bold bg-red-500/20 text-red-300 border border-red-500/40';
    tipText.textContent = state.chain.aiAttackPhase === 'reaction'
      ? 'Reaction Step: Review whether the AI played an Attack Reaction, play any Defense Reactions from your hand or Arsenal, then click Resolve Damage.'
      : 'Defend Step: Place blocking cards from your physical hand/equipment on your playmat, enter your block total, and lock in blocks to move to the Reaction Step.';
  }

  renderChainArea();
  renderCombatLog();
}
