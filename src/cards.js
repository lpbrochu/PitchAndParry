import ARCHETYPES from './data/heroes.json';
import { getPlayerHero } from './data/playerHeroes.js';
import { ART_LIBRARY } from './data/fallbackArt.js';
import { getHeroIntellect, getHeroLife, inspectedCardsCache, setupConfig, state } from './state.js';

export function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;');
}

export function getPitchMeta(pitch) {
  if (pitch === 1) return { color: '#dc2626', border: 'border-red-500', label: 'RED (1)', pips: '●' };
  if (pitch === 2) return { color: '#eab308', border: 'border-yellow-400', label: 'YELLOW (2)', pips: '●●' };
  if (pitch === 3) return { color: '#2563eb', border: 'border-blue-500', label: 'BLUE (3)', pips: '●●●' };
  return { color: '#f59e0b', border: 'border-amber-500/80', label: 'GEAR / HERO', pips: '★' };
}

export function formatKeywordsBold(text) {
  if (!text) return '';
  const keywords = [
    'Go Again', 'Go again', 'Dominate', 'Crush', 'Intimidate', 'Combo',
    'Reprise', 'Boost', 'Arcane', 'Temper', 'Battleworn', 'Blade Break',
    'Ward', 'Phantasm', 'Overpower', 'Transcend', 'Rupture', 'Clash',
    'Stealth', 'Decompose', 'Crank', 'Charge', 'Piercing',
  ];
  let out = text;
  for (const kw of keywords) {
    const regex = new RegExp(`\\b(${kw})\\b`, 'g');
    out = out.replace(regex, '<strong class="font-extrabold underline decoration-amber-700/40">$1</strong>');
  }
  return out;
}

function renderFallbackFabCard(card, size = 'compact', options = {}) {
  const {
    badgeText = '',
    badgeColor = 'bg-amber-500 text-slate-950',
    onClickAttr = '',
  } = options;

  const pitchInfo = getPitchMeta(card.pitch || 0);
  const artSvg = ART_LIBRARY[card.art] || ART_LIBRARY.slash_red;
  const rawRules = card.onHitDesc || card.text || (card.goAgain ? 'Go again.' : 'Standard combat action.');
  const formattedRules = formatKeywordsBold(rawRules);
  const costVal = card.cost !== undefined ? card.cost : '—';
  const atkVal = card.attack !== undefined && !card.isBow && !card.isArcaneBoost ? card.attack : null;
  const defVal = card.block !== undefined ? card.block : null;
  const rarityBadge = card.rarity || 'C';
  const rarityStyle = rarityBadge === 'R'
    ? 'bg-sky-400 text-slate-950'
    : rarityBadge === 'M'
      ? 'bg-red-500 text-white'
      : rarityBadge === 'L'
        ? 'bg-amber-400 text-slate-950'
        : 'bg-slate-400 text-slate-950';

  if (size === 'compact') {
    return `
      <div ${onClickAttr} class="fab-card-frame cursor-pointer shrink-0 w-[138px] rounded-xl bg-gradient-to-b from-slate-900 via-[#151924] to-black border-2 ${pitchInfo.border} overflow-hidden flex flex-col justify-between select-none relative">
        <div>
          <div class="h-1.5 w-full" style="background-color: ${pitchInfo.color};"></div>
          <div class="px-2 py-1 bg-slate-950/95 flex items-center justify-between gap-1 border-b border-slate-800">
            <span class="text-[9px] font-mono font-extrabold tracking-tighter" style="color: ${pitchInfo.color};">${pitchInfo.pips}</span>
            <span class="text-[10px] font-bold text-white truncate flex-1">${card.name}</span>
            <span class="w-4 h-4 rounded-full bg-amber-500/20 border border-amber-400 text-amber-300 font-mono text-[9px] font-extrabold flex items-center justify-center shrink-0">${costVal}</span>
          </div>
        </div>
        <div class="relative h-[68px] w-full overflow-hidden border-b border-slate-800">
          ${artSvg}
          ${badgeText ? `<span class="absolute top-1 left-1 px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase tracking-wider shadow ${badgeColor}">${badgeText}</span>` : ''}
        </div>
        <div class="p-1.5 bg-[#e7dec8] text-slate-900 flex-1 flex flex-col justify-between">
          <p class="text-[9px] leading-tight line-clamp-2">${formattedRules}</p>
          <div class="flex items-center justify-between pt-1 mt-1 border-t border-slate-900/15 text-[10px] font-mono font-extrabold">
            ${atkVal !== null ? `<span class="text-red-700">⚔️${atkVal}</span>` : `<span class="text-slate-400">—</span>`}
            <span class="w-3.5 h-3.5 rounded-full ${rarityStyle} text-[8px] flex items-center justify-center font-sans font-extrabold">${rarityBadge}</span>
            ${defVal !== null ? `<span class="text-blue-700">🛡️${defVal}</span>` : `<span class="text-slate-400">—</span>`}
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="fab-card-frame w-full rounded-2xl bg-gradient-to-b from-slate-900 via-[#161a26] to-black border-[3px] ${pitchInfo.border} overflow-hidden shadow-2xl select-none">
      <div class="h-2.5 w-full" style="background-color: ${pitchInfo.color};"></div>
      <div class="px-3.5 py-2.5 bg-slate-950 flex items-center justify-between gap-2 border-b border-slate-800">
        <span class="font-mono text-xs font-extrabold" style="color: ${pitchInfo.color};">${pitchInfo.pips}</span>
        <h4 class="font-display font-bold text-sm text-white truncate flex-1 text-center">${card.name}</h4>
        <div class="w-7 h-7 rounded-full bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 font-mono text-sm font-extrabold flex items-center justify-center shadow border border-amber-200 shrink-0">${costVal}</div>
      </div>
      <div class="relative h-44 w-full overflow-hidden border-b border-slate-800 bg-obsidian">
        ${artSvg}
        ${badgeText ? `<span class="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider shadow-lg ${badgeColor}">${badgeText}</span>` : ''}
      </div>
      <div class="px-3.5 py-1.5 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between">
        <span class="text-[11px] font-semibold text-amber-300">${card.cardType || 'Action Card'}</span>
        <span class="text-[10px] font-mono font-bold text-slate-400">${pitchInfo.label}</span>
      </div>
      <div class="p-4 bg-[#e7dec8] text-slate-900 min-h-[100px] flex flex-col justify-between">
        <p class="text-xs font-medium leading-relaxed">${formattedRules}</p>
        <div class="flex items-center justify-between pt-2 mt-2 border-t border-slate-900/15 text-[10px] font-bold text-slate-700">
          <span>PITCH &amp; PARRY • SAGE / CC</span>
          <span class="px-1.5 py-0.5 rounded ${rarityStyle} font-extrabold">${rarityBadge}</span>
        </div>
      </div>
      <div class="px-4 py-2.5 bg-slate-950 flex items-center justify-between font-mono font-extrabold text-base">
        <div class="flex items-center gap-1.5 ${atkVal !== null ? 'text-red-400' : 'text-slate-600'}"><span>⚔️</span><span>${atkVal !== null ? atkVal : '—'}</span></div>
        <div class="text-[10px] font-sans uppercase tracking-widest text-slate-500">Flesh &amp; Blood</div>
        <div class="flex items-center gap-1.5 ${defVal !== null ? 'text-sky-400' : 'text-slate-600'}"><span>🛡️</span><span>${defVal !== null ? defVal : '—'}</span></div>
      </div>
    </div>
  `;
}

export function renderFabCard(card, size = 'compact', options = {}) {
  if (!card || !card.img) {
    return renderFallbackFabCard(card || { name: 'Card' }, size, options);
  }

  const {
    badgeText = '',
    badgeColor = 'bg-amber-500 text-slate-950',
    onClickAttr = '',
  } = options;

  const pitchInfo = getPitchMeta(card.pitch || 0);
  const rawRules = card.onHitDesc || card.text || '';
  const altText = escapeAttr(card.name);

  if (size === 'compact') {
    const fallbackHtml = renderFallbackFabCard(card, 'compact', { badgeText, badgeColor, onClickAttr: '' });
    return `
      <div ${onClickAttr} class="fab-card-frame group cursor-zoom-in shrink-0 w-[138px] rounded-xl bg-obsidian border-2 ${pitchInfo.border} overflow-hidden relative select-none" title="Click to zoom ${altText}">
        <img src="${escapeAttr(card.img)}" alt="${altText}" width="450" height="628" loading="lazy" decoding="async"
          class="fab-card-img w-full h-auto"
          onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
        <div class="hidden">${fallbackHtml}</div>
        ${badgeText ? `
          <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase tracking-wider shadow-lg ${badgeColor}">
            ${badgeText}
          </span>
        ` : ''}
        <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-bold text-amber-300 opacity-0 group-hover:opacity-100 transition pointer-events-none">
          🔍 Zoom
        </span>
      </div>
    `;
  }

  const fallbackFull = renderFallbackFabCard(card, 'full', { badgeText, badgeColor });
  return `
    <div class="w-full space-y-2.5 select-none">
      <div class="relative rounded-[16px] overflow-hidden border-2 ${pitchInfo.border} shadow-2xl bg-obsidian">
        <img src="${escapeAttr(card.img)}" alt="${altText}" width="450" height="628" decoding="async" fetchpriority="low"
          class="fab-card-img w-full h-auto"
          onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
        <div class="hidden">${fallbackFull}</div>
        ${badgeText ? `
          <span class="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider shadow-lg ${badgeColor}">
            ${badgeText}
          </span>
        ` : ''}
      </div>
      <div class="bg-slateforge/95 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-left space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="font-display font-bold text-xs text-white truncate">${card.name}</span>
          <span class="text-[10px] font-mono font-bold text-amber-300 shrink-0">${card.cardType || ''}</span>
        </div>
        ${rawRules ? `<p class="text-[11px] text-slate-300 leading-snug">${rawRules}</p>` : ''}
      </div>
    </div>
  `;
}

export function renderHeroCard(arch, format = 'sage', size = 'compact') {
  const isSage = format === 'sage';
  const displayName = isSage ? arch.youngName : arch.adultName;
  const hpVal = getHeroLife(arch, format);
  const intVal = getHeroIntellect(arch, format);
  const activeWeapon = (isSage && arch.sageWeapon) ? arch.sageWeapon : arch.weapon;
  const imgUrl = isSage ? arch.youngImg : arch.adultImg;
  const artSvg = ART_LIBRARY[arch.heroArt] || ART_LIBRARY.ninja_hero;
  const altText = escapeAttr(displayName);

  if (size === 'compact') {
    return `
      <button type="button" onclick="inspectSetupHeroCard()" title="Click to zoom full Hero Card"
        class="fab-card-frame group relative w-44 rounded-xl overflow-hidden border-2 border-amber-500/85 bg-obsidian shadow-2xl block text-left cursor-zoom-in">
        <img src="${escapeAttr(imgUrl)}" alt="${altText}" width="450" height="628" fetchpriority="high" decoding="async"
          class="fab-card-img w-full h-auto"
          onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
        <div class="hidden">
          <div class="px-2.5 py-1.5 bg-slate-950 border-b border-amber-500/35 flex items-center justify-between gap-1">
            <span class="font-display font-bold text-xs text-amber-300 truncate">${displayName}</span>
            <span class="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold shrink-0">${isSage ? 'YOUNG' : 'ADULT'}</span>
          </div>
          <div class="h-28 w-full relative overflow-hidden">${artSvg}</div>
          <div class="px-2.5 py-1.5 bg-slate-950 flex items-center justify-between text-[11px] font-mono font-extrabold">
            <span class="text-sky-400">🧠 ${intVal}</span>
            <span class="text-red-400">❤️ ${hpVal}</span>
          </div>
        </div>
        <span class="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 border border-amber-400/50 text-[9px] font-mono font-bold text-amber-300">
          ${isSage ? 'SAGE • YOUNG' : 'CC • ADULT'}
        </span>
        <span class="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-black/80 text-[10px] font-bold text-amber-300 opacity-0 group-hover:opacity-100 transition">
          🔍 Zoom
        </span>
      </button>
    `;
  }

  const fullMediaHtml = imgUrl
    ? `<img src="${escapeAttr(imgUrl)}" alt="${altText}" width="450" height="628" decoding="async" fetchpriority="low"
          class="fab-card-img w-full h-auto"
          onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" />
        <div class="hidden bg-slate-900 p-4 text-center">
          <div class="h-44 rounded-lg overflow-hidden mb-3">${artSvg}</div>
          <h4 class="font-display font-bold text-base text-amber-300">${displayName}</h4>
        </div>`
    : `<div class="bg-slate-900 p-4 text-center">
          <div class="h-44 rounded-lg overflow-hidden mb-3">${artSvg}</div>
          <h4 class="font-display font-bold text-base text-amber-300">${displayName}</h4>
        </div>`;

  return `
    <div class="w-full space-y-2.5 select-none">
      <div class="relative rounded-[16px] overflow-hidden border-[3px] border-amber-500 shadow-2xl bg-obsidian">
        ${fullMediaHtml}
        <span class="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/80 border border-amber-400/50 text-amber-300 font-mono text-[10px] font-bold">
          ${isSage ? 'SILVER AGE • YOUNG' : 'CC • ADULT'}
        </span>
      </div>
      <div class="bg-slateforge/95 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-left space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="font-display font-bold text-sm text-amber-300">${displayName}</span>
          <span class="text-[11px] font-mono font-bold text-slate-300">🧠 ${intVal} • ❤️ ${hpVal}</span>
        </div>
        <p class="text-[11px] text-slate-300 leading-snug">${arch.subtitle} • Weapon: <strong class="text-amber-200">${activeWeapon.name}</strong></p>
      </div>
    </div>
  `;
}

export function showCardInspectDialog() {
  const dlg = document.getElementById('cardInspectModal');
  if (!dlg) return;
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

export function openCardInspectByKey(key) {
  const entry = inspectedCardsCache[key];
  if (!entry) return;
  document.getElementById('cardInspectSlot').innerHTML = renderFabCard(entry.card, 'full', {
    badgeText: entry.badgeText,
    badgeColor: entry.badgeColor,
  });
  showCardInspectDialog();
}

export function inspectHeroCard() {
  if (!state) return;
  const arch = ARCHETYPES[state.ai.archetypeId];
  if (!arch) return;
  document.getElementById('cardInspectSlot').innerHTML = renderHeroCard(arch, state.format, 'full');
  showCardInspectDialog();
}

export function inspectSetupHeroCard(archId) {
  const id = archId || setupConfig.archetypeId;
  const arch = getPlayerHero(id);
  if (!arch) return;
  document.getElementById('cardInspectSlot').innerHTML = renderHeroCard(arch, setupConfig.format, 'full');
  showCardInspectDialog();
}

export function closeCardInspectModal() {
  const dlg = document.getElementById('cardInspectModal');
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

export function setupDialogBackdropDismiss() {
  const dlg = document.getElementById('cardInspectModal');
  if (!dlg) return;
  dlg.addEventListener('click', (e) => {
    const inner = dlg.querySelector('.fab-dialog-inner');
    if (!inner || !inner.contains(e.target)) {
      closeCardInspectModal();
    }
  });
}
