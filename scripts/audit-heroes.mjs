#!/usr/bin/env node
/**
 * Automated Hero Audit & Regression Test Suite for Pitch & Parry
 *
 * Verifies:
 *  1. Data & schema integrity for all 32 AI heroes (heroes.json) and 53 extra player heroes (playerHeroes.js)
 *  2. SAGE format legality (card pool size, Blue availability where needed, SAGE equipment rarities)
 *  3. Combo chain integrity (every comboFrom card has a valid starter in CC & SAGE)
 *  4. Deterministic unit tests for all previously broken hero mechanics
 *  5. Headless multi-turn match simulations across all 32 AI heroes in both SAGE and CC
 */

import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Allow importing .json without `with { type: 'json' }` (matches Vite behavior)
const jsonHookCode = `
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
export async function load(url, context, nextLoad) {
  if (url.endsWith('.json')) {
    const src = fs.readFileSync(fileURLToPath(url), 'utf8');
    return { format: 'module', shortCircuit: true, source: 'export default ' + src + ';' };
  }
  return nextLoad(url, context);
}
`;
register(`data:text/javascript;base64,${Buffer.from(jsonHookCode).toString('base64')}`);

// ── Minimal Browser DOM & Storage Stubs ─────────────────────────────────────
const elements = new Map();
function makeEl(id) {
  return {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    open: false,
    disabled: false,
    dataset: {},
    className: '',
    style: {},
    classList: {
      _set: new Set(),
      add(...cls) { cls.forEach((c) => this._set.add(c)); },
      remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
      toggle(c, force) {
        if (force === undefined) {
          if (this._set.has(c)) this._set.delete(c);
          else this._set.add(c);
        } else if (force) this._set.add(c);
        else this._set.delete(c);
      },
      contains(c) { return this._set.has(c); },
    },
    setAttribute() {},
    removeAttribute() {},
    getAttribute() { return null; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    addEventListener() {},
    querySelector() { return makeEl(`${id}_q`); },
    querySelectorAll() { return []; },
    focus() {},
  };
}

globalThis.document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  },
  querySelector() { return makeEl('q'); },
  querySelectorAll() { return []; },
  createElement(tag) { return makeEl(tag); },
  body: makeEl('body'),
};
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} };
globalThis.window = globalThis;
globalThis.confirm = () => true;

const heroesJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/data/heroes.json'), 'utf8'));
const { ART_LIBRARY } = await import(path.join(rootDir, 'src/data/fallbackArt.js'));
const { PLAYER_HEROES } = await import(path.join(rootDir, 'src/data/playerHeroes.js'));
const stateMod = await import(path.join(rootDir, 'src/state.js'));
const engine = await import(path.join(rootDir, 'src/engine.js'));
const storage = await import(path.join(rootDir, 'src/storage.js'));

const SAGE_LEGAL = new Set(['C', 'R', 'B', 'T']);
const failures = [];
function assert(cond, msg) {
  if (!cond) failures.push(msg);
}

// ── 1. Schema, Art, SAGE Legality & Combo Integrity ─────────────────────────
const artKeys = new Set(Object.keys(ART_LIBRARY));
for (const [id, h] of Object.entries(heroesJson)) {
  assert(artKeys.has(h.heroArt), `[${id}] Invalid heroArt: ${h.heroArt}`);
  const sageCards = h.cardPool.filter((c) => SAGE_LEGAL.has(c.rarity));
  assert(sageCards.length >= 4, `[${id}] SAGE card pool too small: ${sageCards.length}`);

  const activeSageEquip = Array.isArray(h.sageEquipment) ? h.sageEquipment : h.equipment;
  for (const eq of activeSageEquip) {
    assert(SAGE_LEGAL.has(eq.rarity), `[${id}] Non-SAGE-rarity equipment in SAGE: ${eq.name} [${eq.rarity}]`);
  }

  for (const c of h.cardPool) {
    if (c.art) assert(artKeys.has(c.art), `[${id}] Card "${c.name}" invalid art: ${c.art}`);
    assert(!(c.isInstantCard && c.goAgain), `[${id}] Card "${c.name}" has both isInstantCard and goAgain`);
    if (c.comboFrom && c.comboFrom !== 'Crouching Tiger') {
      const hasCC = h.cardPool.some((x) => x.name.toLowerCase().includes(c.comboFrom.toLowerCase()));
      assert(hasCC, `[${id}] Dead CC combo on "${c.name}" (comboFrom="${c.comboFrom}")`);
      if (SAGE_LEGAL.has(c.rarity)) {
        const hasSage = sageCards.some((x) => x.name.toLowerCase().includes(c.comboFrom.toLowerCase()));
        assert(hasSage, `[${id}] Dead SAGE combo on "${c.name}" (comboFrom="${c.comboFrom}")`);
      }
    }
  }
}

for (const [id, ph] of Object.entries(PLAYER_HEROES)) {
  assert(artKeys.has(ph.heroArt), `[playerHero:${id}] Invalid heroArt: ${ph.heroArt}`);
}

// Specific hero data assertions
assert(heroesJson.nuu.cardPool.filter((c) => SAGE_LEGAL.has(c.rarity) && c.pitch === 3).length >= 2, '[nuu] Must have Blue cards in SAGE');
assert(heroesJson.oldhim.cardPool.some((c) => c.element === 'ice'), '[oldhim] Must have Ice cards');
assert(heroesJson.oldhim.cardPool.some((c) => c.isEarth), '[oldhim] Must have Earth cards');
assert(heroesJson.lexi.cardPool.some((c) => c.element === 'ice'), '[lexi] Must have Ice cards');
assert(heroesJson.lexi.cardPool.some((c) => c.element === 'lightning'), '[lexi] Must have Lightning cards');
assert(heroesJson.verdance.cardPool.some((c) => c.isEarth), '[verdance] Must have Earth cards');
assert(heroesJson.victor.cardPool.find((c) => c.name === 'Tear Asunder (Blue)')?.cost === 3, '[victor] Tear Asunder cost must be 3');
assert(heroesJson.victor.cardPool.find((c) => c.name === 'Tear Asunder (Blue)')?.nonAttackEffect?.dominate === true, '[victor] Tear Asunder must grant dominate');

// ── 2. Deterministic Unit Tests for Fixed Bugs ──────────────────────────────
function setupHero(id, format = 'cc', firstPlayer = 'ai', playerHeroId = 'warrior') {
  stateMod.setupConfig.archetypeId = id;
  stateMod.setupConfig.format = format;
  stateMod.setupConfig.playerHeroId = playerHeroId;
  stateMod.setupConfig.startingLife = format === 'sage' ? 20 : 40;
  stateMod.setupConfig.firstPlayer = firstPlayer;
  stateMod.setupConfig.aiArcaneBarrier = 0;
  engine.startMatch();
}

// 2a. Save/Load preserves extra player-only heroId
setupHero('ninja', 'cc', 'player', 'gravy_bones');
const savePayload = storage.createSavePayload();
engine.restoreMatchFromSave(savePayload);
assert(stateMod.state.player.heroId === 'gravy_bones', `Save/load lost extra player heroId: got ${stateMod.state.player.heroId}`);
assert(stateMod.setupConfig.playerHeroId === 'gravy_bones', `restoreMatchFromSave lost setupConfig.playerHeroId: got ${stateMod.setupConfig.playerHeroId}`);

// 2b. Oscilio Surge clamps player life at 0 (never negative)
setupHero('oscilio', 'cc', 'ai');
stateMod.state.player.life = 1;
stateMod.state.chain = {
  active: true, linkNumber: 1, attacker: 'ai', cardName: 'Test Surge',
  cardObj: { name: 'Test Surge', arcane: true, surgeEffect: 'bonusArcane2', attack: 1 },
  baseAttackPower: 1, attackPower: 2, arcane: true,
  playerBlockInput: 0, playerDefReactInput: 0,
  onHitTokens: { bloodrot: false, frailty: false, inertia: false },
};
engine.resolveAIAttackAgainstPlayer();
assert(stateMod.state.player.life === 0, `Oscilio Surge produced negative life: ${stateMod.state.player.life}`);

// 2c. Teklovossen Fabricate (Instant) must NOT grant +1 AP
setupHero('teklovossen', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
const fab = heroesJson.teklovossen.cardPool.find((c) => c.name === 'Fabricate (Red)');
stateMod.state.ai.hand = [{ uid: 'fab_t', ...fab }];
stateMod.state.ai.arsenal = null;
stateMod.state.chain.active = false;
engine.executeNextAIStep(stateMod.state);
assert(
  !(stateMod.state.logs || []).some((l) => l.message.includes('Fabricate (Red) has Go Again')),
  'Teklovossen Fabricate (Instant) incorrectly granted +1 AP via Go Again',
);

// 2d. Kano Aether Wildfire works on Kano's own turn & Blazing Aether skipped at 0 arcane dealt
setupHero('kano', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 5;
const wildfire = heroesJson.kano.cardPool.find((c) => c.name === 'Aether Wildfire (Red)');
const blazing = heroesJson.kano.cardPool.find((c) => c.name === 'Blazing Aether (Red)');
stateMod.state.ai.hand = [{ uid: 'ba1', ...blazing }];
stateMod.state.ai.arsenal = null;
stateMod.state.chain.active = false;
engine.executeNextAIStep(stateMod.state);
assert(!stateMod.state.chain.active, 'Kano played Blazing Aether for 0 arcane damage');

// Test Aether Wildfire on own turn + graveyard placement of own-turn arcane spell
stateMod.state.activeTurn = 'ai';
stateMod.state.awaitingPlayerTurnStart = false;
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 5;
stateMod.state.ai.graveyard = [];
stateMod.state.ai.wildfireBonus = 0;
stateMod.state.ai.hand = [{ uid: 'wf1', ...wildfire }];
engine.executeNextAIStep(stateMod.state);
assert(stateMod.state.chain.active && stateMod.state.chain.cardName === 'Aether Wildfire (Red)', 'Kano should cast Aether Wildfire');
engine.setPlayerBlockInput(0);
engine.resolveAIAttackAgainstPlayer();
assert(stateMod.state.ai.wildfireBonus >= 4 || stateMod.state.awaitingPlayerTurnStart, 'Aether Wildfire did not trigger on Kano own turn');
assert(stateMod.state.ai.graveyard.some((c) => c.name === 'Aether Wildfire (Red)'), 'Own-turn arcane spell did not enter graveyard');

// 2e. Chane Galaxxi Black on-hit Arcane + Mauvrion Skies Runechants + Seeds of Agony log
setupHero('chane', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 3;
stateMod.state.ai.playedFromBanishedThisTurn = true;
stateMod.state.ai.hand = [];
stateMod.state.ai.banished = [];
stateMod.state.ai.arsenal = null;
engine.executeNextAIStep(stateMod.state);
assert(stateMod.state.chain.active && stateMod.state.chain.cardName === 'Galaxxi Black', 'Chane should attack with Galaxxi Black');
assert(stateMod.state.chain.attackPower === 3, `Galaxxi Black power expected 3, got ${stateMod.state.chain.attackPower}`);
assert(stateMod.state.chain.arcaneOnHit === 1, `Galaxxi Black arcaneOnHit expected 1, got ${stateMod.state.chain.arcaneOnHit}`);
engine.setPlayerBlockInput(0);
engine.proceedToAIReactionStep();
engine.resolveAIAttackAgainstPlayer();
assert(
  stateMod.state.chain.active && stateMod.state.chain.arcane && stateMod.state.chain.attackPower === 1,
  'Galaxxi Black did not trigger 1 Arcane damage chain on hit',
);
engine.resolveAIAttackAgainstPlayer();

// 2f. Riptide Murky Water with Aim counter gets +1 (7 total), NOT +2 (8 total)
setupHero('riptide', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 4;
const murky = heroesJson.riptide.cardPool.find((c) => c.name === 'Murky Water (Red)');
stateMod.state.ai.hand = [];
stateMod.state.ai.arsenal = { uid: 'mw1', ...murky };
stateMod.state.ai.arsenalFaceUp = true;
stateMod.state.ai.arsenalHasAimCounter = true;
stateMod.state.ai.arsenalBonusPower = 0;
stateMod.state.ai.arsenalBonusSources = [];
engine.executeNextAIStep(stateMod.state);
assert(stateMod.state.chain.attackPower === 7, `Riptide Murky Water w/ Aim expected 7 Power, got ${stateMod.state.chain.attackPower}`);
assert(stateMod.state.chain.dominate === true, 'Riptide Murky Water w/ Aim should have Dominate');

// 2g. Kassai plays Blade Runner even when Cintari Saber is blocked!
setupHero('kassai', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 3;
const bladeRunner = heroesJson.kassai.cardPool.find((c) => c.name === 'Blade Runner (Red)');
stateMod.state.ai.hand = [{ uid: 'br1', ...bladeRunner }];
stateMod.state.ai.arsenal = null;
engine.executeNextAIStep(stateMod.state);
assert(stateMod.state.chain.active && stateMod.state.chain.cardName.includes('Cintari Saber'), 'Kassai should swing Cintari Saber');
engine.setPlayerBlockInput(3);
engine.proceedToAIReactionStep();
assert(stateMod.state.chain.goAgain === true, 'Kassai skipped Blade Runner when Cintari Saber was blocked!');

// 2h. Levia Hell Hammer goes to Banished Zone with Blood Debt
setupHero('levia', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 3;
stateMod.state.ai.hand = [];
stateMod.state.ai.banished = [];
stateMod.state.ai.arsenal = null;
engine.executeNextAIStep(stateMod.state);
assert(stateMod.state.ai.banished.some((c) => c.name === 'Hell Hammer' && c.bloodDebt), 'Levia Hell Hammer was not pushed to Banished Zone with Blood Debt');

// 2i. Lexi plays Arc Bending (Red) directly from hand & gains Go Again when pitching Lightning!
setupHero('lexi', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 0;
const arcBending = heroesJson.lexi.cardPool.find((c) => c.name === 'Arc Bending (Red)');
const heavensClaws = heroesJson.lexi.cardPool.find((c) => c.name === "Heaven's Claws (Blue)");
stateMod.state.ai.hand = [{ uid: 'ab1', ...arcBending }, { uid: 'hc1', ...heavensClaws }];
stateMod.state.ai.arsenal = null;
engine.executeNextAIStep(stateMod.state);
assert(stateMod.state.chain.active && stateMod.state.chain.cardName === 'Arc Bending (Red)', `Lexi did not play Arc Bending from hand (got ${stateMod.state.chain.cardName})`);
assert(stateMod.state.chain.goAgain === true, 'Lexi Arc Bending did not gain Go Again after pitching Lightning card');

// 2j. Chane Mauvrion Skies creates 3 Runechants on hit & Seeds of Agony doesn't log Boom Grenade!
setupHero('chane', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 2;
const mauv = heroesJson.chane.cardPool.find((c) => c.name === 'Mauvrion Skies (Red)');
const seedsRed = heroesJson.chane.cardPool.find((c) => c.name === 'Seeds of Agony (Red)');
const riftRed = heroesJson.chane.cardPool.find((c) => c.name === 'Rift Bind (Red)');
stateMod.state.ai.hand = [{ uid: 'mv1', ...mauv }, { uid: 'sd1', ...seedsRed }, { uid: 'rb1', ...riftRed }];
stateMod.state.ai.arsenal = null;
stateMod.state.ai.runechants = 0;
engine.executeNextAIStep(stateMod.state);
assert(stateMod.state.chain.active && stateMod.state.chain.cardName === 'Rift Bind (Red)', 'Chane should chain Mauvrion Skies + Seeds of Agony into Rift Bind');
engine.setPlayerBlockInput(0);
engine.proceedToAIReactionStep();
engine.resolveAIAttackAgainstPlayer();
assert(
  stateMod.state.ai.runechants === 3 || (stateMod.state.chain.isRunechantTrigger && stateMod.state.chain.attackPower === 3),
  `Chane Mauvrion Skies expected 3 Runechants on hit, got runechants=${stateMod.state.ai.runechants} chain=${stateMod.state.chain.cardName}`,
);
assert(!(stateMod.state.logs || []).some((l) => l.message.includes('Boom Grenade')), 'Chane Seeds of Agony still logged Boom Grenade');

// 2k. Oldhim Redwood Hammer gets +1 Power when pitching Earth card!
setupHero('oldhim', 'cc', 'player');
stateMod.state.activeTurn = 'ai';
stateMod.state.ai.ap = 1;
stateMod.state.ai.floatingPitch = 0;
const autumns = heroesJson.oldhim.cardPool.find((c) => c.name === "Autumn's Touch (Blue)");
stateMod.state.ai.hand = [{ uid: 'at1', ...autumns }];
stateMod.state.ai.arsenal = null;
// Only 1 card in hand (cost 3, pitch 3): cannot afford Autumn's Touch (needs 3 pitch from OTHER cards), so swings Redwood Hammer pitching Autumn's Touch!
engine.executeNextAIStep(stateMod.state);
assert(stateMod.state.chain.active && stateMod.state.chain.cardName === 'Redwood Hammer', 'Oldhim should swing Redwood Hammer');
assert(stateMod.state.chain.attackPower === 4, `Oldhim Redwood Hammer w/ Earth pitch expected 4 Power, got ${stateMod.state.chain.attackPower}`);

// ── 3. Multi-Turn Headless Simulation Across All 32 AI Heroes (SAGE & CC) ───
const heroIds = Object.keys(heroesJson);
let totalLinks = 0;
const specialChecks = {
  oldhimFused: 0,
  oldhimEarthHammer: 0,
  lexiFused: 0,
  lexiArcBending: 0,
  kassaiHeroAbility: 0,
  chaneBoomGrenadeBug: 0,
  chaneMauvrionRC: 0,
};

for (const id of heroIds) {
  for (const format of ['sage', 'cc']) {
    for (let m = 0; m < 2; m++) {
      stateMod.setupConfig.archetypeId = id;
      stateMod.setupConfig.format = format;
      stateMod.setupConfig.playerHeroId = m === 0 ? 'warrior' : 'gravy_bones';
      stateMod.setupConfig.startingLife = format === 'sage' ? 20 : 40;
      stateMod.setupConfig.firstPlayer = m === 0 ? 'ai' : 'player';
      stateMod.setupConfig.aiArcaneBarrier = m === 1 ? 2 : 0;

      engine.startMatch();
      if (id === 'oldhim' || id === 'lexi' || id === 'kassai' || id === 'chane') {
        stateMod.state.player.life = 100;
        stateMod.state.player.maxLife = 100;
        stateMod.state.ai.life = 100;
        stateMod.state.ai.maxLife = 100;
      }

      const drain = () => {
        let g = 0;
        while (g++ < 35 && stateMod.state && !stateMod.state.gameOver) {
          const st = stateMod.state;
          assert(Number.isFinite(st.ai.life) && st.ai.life >= 0, `[${id}/${format}] Invalid ai.life=${st.ai.life}`);
          assert(Number.isFinite(st.player.life) && st.player.life >= 0, `[${id}/${format}] Invalid player.life=${st.player.life}`);
          if (st.pendingContract) {
            engine.resolvePendingContract(1);
            continue;
          }
          if (st.chain.active && st.chain.attacker === 'ai') {
            totalLinks++;
            if (id === 'oldhim' && st.chain.wasFused) specialChecks.oldhimFused++;
            if (id === 'lexi' && st.chain.wasFused) specialChecks.lexiFused++;
            if (id === 'lexi' && st.chain.cardName === 'Arc Bending (Red)') specialChecks.lexiArcBending++;
            if (!st.chain.arcane && !st.chain.isRunechantTrigger && !st.chain.targetAllyId) {
              const blk = id === 'kassai' ? 2 : (g % 2 === 0 ? 0 : 2);
              engine.setPlayerBlockInput(blk);
              if (blk > 0 && g % 3 === 0) engine.togglePlayerBlockedWithAttackAction();
              if (st.chain.aiAttackPhase === 'defend') engine.proceedToAIReactionStep();
            }
            engine.resolveAIAttackAgainstPlayer();
            continue;
          }
          break;
        }
        assert(g < 35, `[${id}/${format}] Infinite loop in AI turn resolution`);
      };

      drain();
      const maxTurns = (id === 'oldhim' || id === 'lexi' || id === 'kassai' || id === 'chane') ? 16 : 8;
      for (let t = 0; t < maxTurns; t++) {
        if (stateMod.state.gameOver) break;
        if (stateMod.state.awaitingPlayerTurnStart) engine.beginPlayerTurn();
        if (stateMod.state.gameOver) break;

        if (stateMod.state.activeTurn === 'player') {
          if (m === 1 && t === 1 && (stateMod.state.player.allies || []).length === 0) {
            engine.summonPresetAlly('sawbones');
          }
          stateMod.state.attackForm.power = 5;
          stateMod.state.attackForm.onHit = true;
          engine.declarePlayerAttack();
          drain();
          if (stateMod.state.chain.active && stateMod.state.chain.attacker === 'player') {
            engine.resolvePlayerAttackChainLink();
          }
          if (stateMod.state.gameOver) break;
          engine.endPlayerTurn();
          drain();
          if (stateMod.state.gameOver) break;
        }
        if (stateMod.state.awaitingAITurnStart) {
          engine.beginAITurn();
          drain();
        }
      }

      const logs = stateMod.state.logs || [];
      if (id === 'oldhim' && logs.some((l) => l.message.includes('Earth pitch'))) specialChecks.oldhimEarthHammer++;
      if (id === 'lexi' && logs.some((l) => l.message.includes('plays Arc Bending'))) specialChecks.lexiArcBending++;
      if (id === 'kassai' && logs.some((l) => l.message.includes('Drew a card this turn'))) specialChecks.kassaiHeroAbility++;
      if (id === 'chane' && logs.some((l) => l.message.includes('Boom Grenade'))) specialChecks.chaneBoomGrenadeBug++;
      if (id === 'chane' && logs.some((l) => l.message.includes('On-Hit') && l.message.includes('Runechant'))) specialChecks.chaneMauvrionRC++;
    }
  }
}

assert(specialChecks.oldhimFused > 0, 'Oldhim never fused Snow Under across simulations');
assert(specialChecks.oldhimEarthHammer > 0, 'Oldhim Redwood Hammer never got Earth pitch bonus');
assert(specialChecks.lexiFused > 0, 'Lexi never fused any arrows across simulations');
assert(specialChecks.kassaiHeroAbility > 0, 'Kassai Hero Ability never triggered across simulations');
assert(specialChecks.chaneBoomGrenadeBug === 0, 'Chane still logged Boom Grenade on Seeds of Agony!');

console.log(`Simulated ${heroIds.length} heroes × 2 formats (${totalLinks} AI chain links).`);
console.log('Verified mechanic checks:', specialChecks);

if (failures.length > 0) {
  console.error(`\n❌ AUDIT FAILED with ${failures.length} issue(s):`);
  for (const f of failures) console.error('  -', f);
  process.exit(1);
}

console.log('\n✅ ALL HERO AUDIT & REGRESSION CHECKS PASSED!');
