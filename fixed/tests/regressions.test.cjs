const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
  const elements = new Map();
  const timers = [];
  const storage = new Map();
  function element() {
    const classes = new Set(['hidden']);
    return {
      textContent: '', innerHTML: '', style: {}, children: [], listeners: {},
      classList: {
        add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c),
        toggle(c, enabled) { enabled ? classes.add(c) : classes.delete(c); }
      },
      addEventListener(type, fn) { this.listeners[type] = fn; },
      appendChild(child) { this.children.push(child); }
    };
  }
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    createElement: element,
    querySelectorAll: () => []
  };
  const context = vm.createContext({
    document, console, Math: Object.create(Math),
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) }
  });
  context.window = context;
  context.addEventListener = () => {};
  for (const file of ['data.js', 'engine.js', 'formations.js', 'battle.js', 'ui.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), context);
  }
  context.BWDL.sound = new Proxy({}, { get: () => () => {} });
  const { engine, ui, battle } = context.BWDL;
  engine.newGame('liubei');
  engine.runAITurns = () => null;
  return { context, engine, ui, battle, document, timers, storage };
}

const defense = () => ({
  targetCityId: 'pingyuan', fromCityId: 'chenliu',
  attackerFactionId: 'caocao', defenderFactionId: 'liubei',
  attackerGenIds: ['g_caocao'], defenderGenIds: ['g_liubei'],
  attackerFood: 300, defenderFood: 400, isPlayerDefender: true
});

test('pending invasion blocks month advancement and orders, and survives saving', () => {
  const { engine } = fixture();
  engine.runAITurns = () => defense();
  engine.endTurn();
  assert.equal(engine.state.month, 2);
  const gold = engine.getCity('pingyuan').gold;
  assert.equal(engine.developLand('pingyuan', 'g_liubei').ok, false);
  assert.equal(engine.getCity('pingyuan').gold, gold);
  assert.ok(engine.saveGame());
  engine.state = null;
  assert.ok(engine.loadGame().pendingDefense);
  let calls = 0;
  engine.endTurn(config => { calls++; assert.equal(config.targetCityId, 'pingyuan'); });
  assert.equal(calls, 1);
  assert.equal(engine.state.month, 2);
  engine.applyBattleResult({ ...defense(), winner: 'defender', attackerStats: [], defenderStats: [],
    remainingAttackerFood: 100, remainingDefenderFood: 200, capturedGeneralIds: [] });
  assert.equal(engine.state.pendingDefense, null);
  engine.runAITurns = () => null;
  engine.endTurn();
  assert.equal(engine.state.month, 3);
});

test('invasion close button/backdrop cannot dismiss; accepting launches battle', () => {
  const { ui, engine, document } = fixture();
  ui.bindGlobalEvents();
  ui.renderAll = () => {};
  engine.state.pendingDefense = defense();
  ui.enterGameScreen();
  const overlay = document.getElementById('modal-overlay');
  assert.ok(document.getElementById('modal-close').classList.contains('hidden'));
  document.getElementById('modal-close').listeners.click();
  overlay.listeners.click({ target: { id: 'modal-overlay' } });
  assert.equal(overlay.classList.contains('hidden'), false);
  let launched;
  ui.launchBattle = config => { launched = config; };
  document.getElementById('modal-footer').children.at(-1).listeners.click();
  assert.equal(launched.targetCityId, 'pingyuan');
  assert.equal(overlay.classList.contains('hidden'), true);
  ui.openModal('普通弹窗', '');
  assert.equal(ui.closeModal(), true);
});

test('repeated swapping preserves inventory/stats but cannot farm loyalty, even after reload', () => {
  const { engine } = fixture();
  const gen = engine.getGeneral('g_jianyong');
  gen.loyalty = 60;
  engine.state.inventory = ['t_sunzi', 't_taiping'];
  assert.equal(engine.equipTreasure(gen.id, 't_sunzi').ok, true);
  assert.equal(gen.loyalty, 68);
  const firstIntel = engine.getGeneralStats(gen).intel;
  engine.equipTreasure(gen.id, 't_taiping');
  assert.equal(gen.loyalty, 68);
  assert.equal(engine.getGeneralStats(gen).intel, firstIntel - 1);
  engine.saveGame();
  engine.loadGame();
  engine.equipTreasure(gen.id, 't_sunzi');
  assert.equal(engine.getGeneral(gen.id).loyalty, 68);
  assert.equal(engine.getGeneralStats(engine.getGeneral(gen.id)).intel, firstIntel);
  assert.equal(engine.state.inventory.length, 1);
  assert.equal(engine.state.inventory[0], 't_taiping');
});

test('old saves with equipped treasure receive no second loyalty reward', () => {
  const { engine, storage } = fixture();
  const gen = engine.getGeneral('g_jianyong');
  gen.loyalty = 68;
  gen.treasureId = 't_sunzi';
  delete gen.treasureRewarded;
  delete engine.state.pendingDefense;
  engine.state.inventory = ['t_taiping'];
  storage.set('bawang_dalu_save_v1', JSON.stringify(engine.state));
  assert.ok(engine.loadGame());
  engine.equipTreasure(gen.id, 't_taiping');
  assert.equal(engine.getGeneral(gen.id).loyalty, 68);
  engine.endTurn();
  assert.equal(engine.state.month, 2);
});

test('fixed saves import legacy progress without overwriting original save data', () => {
  const { engine, storage } = fixture();
  const original = JSON.stringify(engine.state);
  storage.set('bawang_dalu_save_v1', original);
  engine.state = null;
  assert.equal(engine.hasSave(), true);
  assert.equal(engine.loadGame().month, 1);
  engine.endTurn();
  engine.saveGame();
  assert.equal(storage.get('bawang_dalu_save_v1'), original);
  assert.equal(JSON.parse(storage.get('bawang_dalu_save_bugfix_v1')).month, 2);
  engine.state = null;
  assert.equal(engine.loadGame().month, 2);
});

test('zero and partial food shortages penalize player and AI without negative troops', () => {
  const { engine } = fixture();
  for (const cityId of ['pingyuan', 'nanpi']) {
    const city = engine.getCity(cityId);
    const troops = engine.getCityTroops(cityId);
    const gov = city.gov;
    city.food = 0;
    city.gold = 0; // Insolvent AI still suffers the same shortage rules.
    city.expected = { troops, gov };
  }
  engine.endTurn();
  for (const cityId of ['pingyuan', 'nanpi']) {
    const city = engine.getCity(cityId);
    assert.equal(city.food, 0);
    assert.ok(engine.getCityTroops(cityId) < city.expected.troops);
    assert.equal(city.gov, city.expected.gov - 5);
    assert.ok(engine.getCityGenerals(cityId).every(g => g.troops >= 1));
  }
  const city = engine.getCity('pingyuan');
  const before = engine.getCityTroops(city.id);
  city.food = Math.floor(before * 0.045) - 1;
  engine.endTurn();
  assert.ok(engine.getCityTroops(city.id) < before);
  assert.ok(engine.getCityTroops(city.id) > before * 0.9);
});

test('October harvest is available before upkeep; adequately fed garrisons do not desert', () => {
  const { engine } = fixture();
  engine.state.month = 9;
  const city = engine.getCity('pingyuan');
  city.food = 0;
  const troops = engine.getCityTroops(city.id);
  const gov = city.gov;
  engine.endTurn();
  assert.ok(city.food > 0);
  assert.equal(city.gov, gov);
  assert.equal(engine.getCityTroops(city.id), troops);
});

function setupDuel(f, hp, enemyHp) {
  const unit = (id, side) => ({ id, side, name: id, war: 90, ult: '测试必杀',
    troops: 100, expGained: 0, alive: true, moved: false, acted: false });
  f.battle.duelState = { pUnit: unit('p', 'attacker'), eUnit: unit('e', 'defender'),
    pHp: hp, eHp: enemyHp, pRage: 100, eRage: 0, round: 1, over: false };
  f.battle.capturedIds = [];
  f.battle.updateHUD = () => {};
  f.battle.checkBattleEnd = () => false;
  f.battle.checkAutoEndPhase = () => {};
  f.battle.log = () => {};
  f.context.Math.random = () => 0; // Enemy heavy attack, fixed simultaneous damage.
  return f.battle.duelState;
}

test('simultaneous duel KO is a draw: no capture, both lose troops and consume actions', () => {
  const f = fixture();
  const d = setupDuel(f, 1, 1);
  f.battle.handleDuelMove('ult');
  assert.equal(f.document.getElementById('duel-clash-fx').textContent, '两败俱伤');
  f.timers.shift()();
  assert.equal(f.battle.capturedIds.length, 0);
  assert.equal(d.pUnit.troops, 60);
  assert.equal(d.eUnit.troops, 60);
  assert.equal(d.pUnit.acted, true);
  assert.equal(d.eUnit.acted, true);
});

test('losing a duel with 100 troops does not create troops', () => {
  const f = fixture();
  const d = setupDuel(f, 1, 100);
  f.battle.handleDuelMove('ult');
  f.timers.shift()();
  assert.equal(d.pUnit.troops, 60);
  assert.equal(f.battle.capturedIds.length, 0);
});

test('duel ultimate requires full rage; normal single-sided victory still captures', () => {
  const f = fixture();
  const d = setupDuel(f, 100, 1);
  d.pRage = 99;
  f.battle.handleDuelMove('ult');
  assert.equal(d.round, 1);
  d.pRage = 100;
  let defeated;
  f.battle.defeatUnit = loser => { defeated = loser.id; };
  f.battle.handleDuelMove('ult');
  f.timers.shift()();
  assert.equal(defeated, 'e');
  assert.equal(f.battle.capturedIds[0], 'e');
});


test('30 cities have unique IDs and connected, reciprocal roads', () => {
  const { context } = fixture();
  const cities = context.BWDL.CITIES;
  assert.equal(cities.length, 30);
  const ids = new Set(cities.map(c => c.id));
  assert.equal(ids.size, 30);
  const reached = new Set();
  function visit(id) { if (reached.has(id)) return; reached.add(id); cities.find(c => c.id === id).neighbors.forEach(visit); }
  visit(cities[0].id);
  assert.equal(reached.size, 30);
  cities.forEach(c => c.neighbors.forEach(id => {
    assert.ok(ids.has(id));
    assert.ok(cities.find(n => n.id === id).neighbors.includes(c.id));
  }));
});

test('17-city save expands once, preserving ownership, resources and generals', () => {
  const { context, engine, storage } = fixture();
  const originals = context.BWDL.CITIES.slice(0, 17).map(c => c.id);
  for (const id of Object.keys(engine.state.cities)) if (!originals.includes(id)) delete engine.state.cities[id];
  for (const [id, g] of Object.entries(engine.state.generals)) if (!originals.includes(g.city)) delete engine.state.generals[id];
  const city = engine.getCity('pingyuan');
  city.gold = 4321; city.owner = 'liubei'; city.land = 91;
  const gen = engine.getGeneral('g_liubei'); gen.troops = 123; gen.level = 9; gen.acted = true;
  engine.state.gameOver = 'victory';
  engine.saveGame(); engine.state = null; engine.loadGame();
  assert.equal(Object.keys(engine.state.cities).length, 30);
  assert.equal(engine.getCity('pingyuan').gold, 4321);
  assert.equal(engine.getCity('pingyuan').land, 91);
  assert.equal(engine.getGeneral('g_liubei').troops, 123);
  assert.equal(engine.getGeneral('g_liubei').level, 9);
  assert.equal(engine.getGeneral('g_liubei').acted, true);
  assert.equal(engine.state.gameOver, null);
  const after = JSON.stringify(engine.state);
  engine.upgradeCampaign();
  assert.equal(JSON.stringify(engine.state), after);
});

const fieldUnit = (troops = 1000, extra = {}) => ({ name: '测试将', troops, war: 85, troopType: 'infantry', ...extra });
test('formation allocation conserves exact troops, including tiny armies', () => {
  const { context } = fixture();
  for (const n of [0, 1, 7, 8, 100, 1234]) {
    const m = new context.BWDL.EngagementModel(fieldUnit(n), fieldUnit(n));
    assert.equal(m.total('attacker'), n); assert.equal(m.total('defender'), n);
  }
});

test('formations produce different layouts, mirrored defender positions; orders wait for ticks', () => {
  const { context } = fixture();
  const m = new context.BWDL.EngagementModel(fieldUnit(), fieldUnit());
  const layouts = new Set();
  for (const name of Object.keys(context.BWDL.FORMATIONS)) {
    m.deploy('attacker', name); m.deploy('defender', name);
    layouts.add(JSON.stringify(m.parties.attacker.squads.map(s => [s.x,s.y])));
    m.parties.attacker.squads.forEach((s,i) => assert.equal(s.x + m.parties.defender.squads[i].x, 19));
  }
  assert.equal(layouts.size, 4);
  const before = JSON.stringify(m.parties);
  assert.equal(m.setOrders('attacker', 'invalid'), false);
  assert.equal(JSON.stringify(m.parties), before);
  m.setOrders('attacker', 'advance');
  assert.equal(m.total('attacker'), 1000); assert.equal(m.total('defender'), 1000);
  m.tick();
  assert.notEqual(m.parties.attacker.squads[0].x, context.BWDL.FORMATIONS.circle.points[0][0]);
});

test('ranged volleys inflict casualties; guard holds ground; damage stays bounded', () => {
  const { context } = fixture();
  const m = new context.BWDL.EngagementModel(fieldUnit(), fieldUnit());
  m.parties.attacker.squads.forEach((s,i) => { s.x = 7; s.y = i; });
  m.parties.defender.squads.forEach((s,i) => { s.x = 13; s.y = i; });
  m.parties.attacker.order = 'volley'; m.parties.defender.order = 'guard';
  m.tick(); assert.ok(m.total('defender') < 1000);
  assert.ok(m.parties.defender.squads.every(s => s.x === 13));
  for(let i=0;i<100;i++) m.tick();
  for(const p of Object.values(m.parties)) for(const s of p.squads) assert.ok(Number.isInteger(s.troops) && s.troops >= 0 && s.troops <= s.initial);
});

test('manual attack suspends damage until formation completes, including reversed AI attacks', () => {
  const { context, battle } = fixture();
  let config;
  context.BWDL.formations.start = c => { config = c; };
  battle.config = { isPlayerAttacker: true, targetCityId: 'nanpi' };
  battle.grid = [['plain']]; battle.autoBattle = false;
  battle.updateHUD = () => {}; battle.log = () => {}; battle.checkBattleEnd = () => false;
  battle.checkAutoEndPhase = () => {};
  const enemy = fieldUnit(800, { side:'defender', x:0,y:0,alive:true,expGained:0 });
  const player = fieldUnit(900, { side:'attacker',x:0,y:0,alive:true,expGained:0 });
  let resumed = 0;
  assert.equal(battle.performAttack(enemy, player, () => resumed++), true);
  assert.equal(config.playerSide, 'defender');
  assert.equal(player.troops, 900); assert.equal(enemy.troops, 800);
  assert.equal(battle.busy, true); assert.equal(resumed, 0);
  config.onComplete({attackerTroops:700,defenderTroops:850});
  assert.equal(enemy.troops,700); assert.equal(player.troops,850);
  assert.equal(enemy.acted,true); assert.equal(resumed,1);
});

test('manual tactical turns never auto-end after the last unit acts', () => {
  const { battle, timers } = fixture();
  battle.config = { isPlayerAttacker:true }; battle.phase = 'attacker';
  battle.units = []; battle.busy = false; battle.autoBattle = false; battle.log = () => {};
  const before = timers.length;
  battle.checkAutoEndPhase();
  assert.equal(timers.length, before);
});


test('eight engagement rounds stop for confirmation instead of auto-closing', () => {
  const { context } = fixture();
  const field = context.BWDL.formations;
  field.model = new context.BWDL.EngagementModel(fieldUnit(), fieldUnit());
  field.message = () => {}; field.updateUI = () => {};
  let now = 0;
  for(let round=1;round<=8;round++) {
    field.phase = 'resolving'; field.tickCount = 0; field.tickAt = now;
    field.before = {attacker:1000,defender:1000};
    // Both sides stay put, isolating the round limit from casualties.
    for(let tick=0;tick<5;tick++) { now+=421; field.resolveTick(now); }
    assert.equal(field.phase, round===8 ? 'result' : 'orders');
  }
  assert.equal(field.result.outcome,'disengage');
  assert.equal(field.result.attackerTroops,1000);
});

test('30-city saves retain new city progress and recruited frontier generals', () => {
  const {engine} = fixture();
  engine.getCity('jiangxia').owner = 'liubei'; engine.getCity('jiangxia').gold = 987;
  const g = engine.getGeneral('g_lusu'); g.faction = 'liubei'; g.troops = 321; g.level = 4;
  engine.saveGame(); engine.state = null; assert.ok(engine.loadGame());
  assert.equal(engine.getCity('jiangxia').owner,'liubei');
  assert.equal(engine.getCity('jiangxia').gold,987);
  assert.equal(engine.getGeneral('g_lusu').troops,321);
  assert.equal(engine.getGeneral('g_lusu').level,4);
});

test('duel draw skips the inactive side for exactly its next turn, on either phase', () => {
  for (const phase of ['attacker', 'defender']) {
    const f = fixture();
    const d = setupDuel(f, 1, 1);
    const b = f.battle;
    b.phase = phase; b.units = [d.pUnit, d.eUnit]; b.day = 1; b.maxDays = 30;
    b.config = {isPlayerAttacker:true, attackerFood:100000, defenderFood:100000};
    b.fireTiles = {}; b.showBanner = () => {}; b.grid = [['plain']];
    b.units.forEach(u => {u.x = 0; u.y = 0;});
    d.pUnit.confused = 0; d.eUnit.confused = 0;
    b.handleDuelMove('ult'); f.timers.shift()();
    const inactive = b.units.find(u => u.side !== phase);
    const current = b.units.find(u => u.side === phase);
    assert.equal(inactive.skipNextTurn, true);
    assert.equal(current.skipNextTurn, undefined);
    b.endPhase();
    assert.equal(inactive.skipNextTurn, false);
    assert.equal(inactive.acted, true); assert.equal(inactive.moved, true);
    b.endPhase(); assert.equal(current.acted, false);
    b.endPhase(); assert.equal(inactive.acted, false); assert.equal(inactive.moved, false);
  }
});

test('invasion auto-saves before callback; refresh restores the advanced month and same attack', () => {
  const {engine, storage} = fixture();
  const attack = defense(); engine.runAITurns = () => attack;
  let raw;
  engine.endTurn(() => { raw = storage.get('bawang_dalu_save_bugfix_v1'); });
  assert.ok(raw);
  assert.equal(JSON.parse(raw).month, 2);
  assert.deepEqual(JSON.parse(raw).pendingDefense, attack);
  engine.state = null; engine.loadGame();
  assert.equal(engine.state.month, 2);
  assert.equal(engine.state.pendingDefense.targetCityId, attack.targetCityId);
  engine.endTurn(); assert.equal(engine.state.month, 2);
  assert.equal(storage.has('bawang_dalu_save_v1'), false);
});

test('storage failure keeps invasion blocking and the modal reports unsaved progress honestly', () => {
  const {engine, context, ui, document} = fixture();
  context.localStorage.setItem = () => {throw new Error('quota exceeded');};
  engine.runAITurns = () => defense();
  assert.doesNotThrow(() => engine.endTurn());
  assert.ok(engine.state.pendingDefense);
  ui.showDefenseModal(engine.state.pendingDefense);
  assert.match(document.getElementById('modal-body').innerHTML, /自动存档失败/);
  assert.equal(ui.modalDismissible, false);
});

test('solvent AI buys before upkeep at the current price, preventing avoidable desertion', () => {
  for(const price of [7, 16]) {
    const {engine, context} = fixture(); context.Math.random = () => 0.5;
    engine.state.ricePrice = price;
    const city = engine.getCity('nanpi'); city.food = 0; city.gold = 1000;
    const troops = engine.getCityTroops(city.id), gov = city.gov;
    const upkeep = Math.floor(troops * 0.045);
    const lots = Math.ceil(upkeep * 3 / 100);
    engine.endTurn();
    assert.equal(engine.getCityTroops(city.id), troops);
    assert.equal(city.gov, gov);
    assert.equal(city.food, lots * 100 - upkeep);
    assert.equal(city.gold, 1000 - lots * price + Math.floor(city.comm * 0.9));
  }
});

test('AI food purchases are limited by cash, leave supplied cities alone, and never buy for players', () => {
  const {engine} = fixture(); const ai = engine.getCity('nanpi');
  engine.state.ricePrice = 10; ai.food = 0; ai.gold = 19;
  engine.ensureAIFood(ai, 200);
  assert.equal(ai.food, 100); assert.equal(ai.gold, 9);
  engine.ensureAIFood(ai, 200);
  assert.equal(ai.food, 100); assert.equal(ai.gold, 9);
  ai.food = 400; ai.gold = 1000; engine.ensureAIFood(ai, 200);
  assert.equal(ai.food, 400); assert.equal(ai.gold, 1000);
  const player = engine.getCity('pingyuan'); player.food = 0; player.gold = 1000;
  engine.ensureAIFood(player, 200);
  assert.equal(player.food, 0); assert.equal(player.gold, 1000);
});

test('one-food shortages have zero governance penalty; half and full shortages scale up', () => {
  for(const fraction of [0, 0.5, 1]) {
    const {engine} = fixture(); const city = engine.getCity('pingyuan');
    const upkeep = Math.floor(engine.getCityTroops(city.id) * 0.045);
    const shortage = fraction === 0 ? 1 : Math.round(upkeep * fraction);
    const gov = city.gov; city.food = upkeep - shortage;
    engine.endTurn();
    assert.equal(city.gov, gov - Math.round(5 * shortage / upkeep));
    assert.ok(city.food >= 0);
  }
});

test('ranged 2-tile archer shots and attacks on confused targets bypass formation battle', () => {
  const { context, battle } = fixture();
  let formationCalls = 0;
  context.BWDL.formations.start = () => { formationCalls++; };
  battle.config = { isPlayerAttacker: true, targetCityId: 'nanpi' };
  battle.grid = Array.from({ length: 4 }, () => Array(4).fill('plain'));
  battle.autoBattle = false;
  battle.updateHUD = () => {}; battle.log = () => {}; battle.addFloat = () => {};
  battle.spawnParticles = () => {}; battle.checkBattleEnd = () => false; battle.checkAutoEndPhase = () => {};

  const archer = fieldUnit(600, { side: 'attacker', troopType: 'archer', x: 0, y: 0, alive: true, expGained: 0, confused: 0 });
  const targetFar = fieldUnit(600, { side: 'defender', troopType: 'infantry', x: 2, y: 0, alive: true, expGained: 0, confused: 0 });
  battle.performAttack(archer, targetFar);
  assert.equal(formationCalls, 0);
  assert.ok(targetFar.troops < 600);
  assert.equal(archer.troops, 600); // No melee counterattack at range 2.

  const melee = fieldUnit(600, { side: 'attacker', troopType: 'infantry', x: 0, y: 1, alive: true, expGained: 0, confused: 0 });
  const confusedDef = fieldUnit(600, { side: 'defender', troopType: 'infantry', x: 1, y: 1, alive: true, expGained: 0, confused: 1 });
  battle.performAttack(melee, confusedDef);
  assert.equal(formationCalls, 0);
  assert.ok(confusedDef.troops < 600);
  assert.equal(melee.troops, 600); // Confused defender cannot counterattack.
});

test('defending player cannot retreat before real contact (even at round 2 after 0-0 round 1) and suffers pursuit loss; attacker unengaged retreat grants no exp', () => {
  const { context, battle } = fixture();
  const field = context.BWDL.formations;
  field.active = true;
  field.playerSide = 'defender'; field.enemySide = 'attacker';
  field.model = new context.BWDL.EngagementModel(fieldUnit(800, { war: 95 }), fieldUnit(800, { war: 75 }));
  field.phase = 'deployment';
  assert.equal(field.canRetreat(), false);
  field.phase = 'orders'; field.model.round = 1;
  assert.equal(field.canRetreat(), false);
  // Even after round 1 ends 0-0 (round becomes 2, contacted still false), defender still cannot retreat!
  field.model.round = 2;
  assert.equal(field.model.contacted, false);
  assert.equal(field.canRetreat(), false);
  // Once real combat contact occurs, defender may retreat but pays pursuit loss (12%-30%, well above 5%).
  field.model.contacted = true;
  assert.equal(field.canRetreat(), true);
  field.message = () => {}; field.updateUI = () => {};
  field.finish('disengage', true);
  const lossRatio = (800 - field.result.defenderTroops) / 800;
  assert.ok(lossRatio >= 0.12 && lossRatio <= 0.30, `Expected pursuit loss in [0.12, 0.30], got ${lossRatio}`);

  let config;
  context.BWDL.formations.start = c => { config = c; };
  battle.config = { isPlayerAttacker: true, targetCityId: 'nanpi' };
  battle.grid = [['plain']]; battle.autoBattle = false;
  battle.updateHUD = () => {}; battle.log = () => {}; battle.checkBattleEnd = () => false; battle.checkAutoEndPhase = () => {};
  const atk = fieldUnit(800, { side: 'attacker', x: 0, y: 0, alive: true, expGained: 0, confused: 0 });
  const def = fieldUnit(800, { side: 'defender', x: 0, y: 0, alive: true, expGained: 0, confused: 0 });
  battle.performAttack(atk, def);
  config.onComplete({ attackerTroops: 800, defenderTroops: 800, engaged: false });
  assert.equal(atk.expGained, 0);
});

test('recruit logs governance drop, pingyuan routes via puyang instead of chenliu, stratagem damage is balanced, and invalid move click keeps move mode with feedback', () => {
  const { context, engine, battle } = fixture();
  // 1. Pingyuan -> Chenliu direct overlap removed; routes through Puyang.
  const py = context.BWDL.CITIES.find(c => c.id === 'pingyuan');
  const cl = context.BWDL.CITIES.find(c => c.id === 'chenliu');
  const pu = context.BWDL.CITIES.find(c => c.id === 'puyang');
  assert.equal(py.neighbors.includes('chenliu'), false);
  assert.equal(cl.neighbors.includes('pingyuan'), false);
  assert.equal(py.neighbors.includes('puyang'), true);
  assert.equal(pu.neighbors.includes('chenliu'), true);

  // 2. Recruiting 400 drops governance by 2 and mentions it in the message/log.
  const city = engine.getCity('pingyuan');
  city.gov = 100; city.gold = 500; city.food = 500;
  const rec = engine.recruitTroops('pingyuan', 'g_liubei', 400);
  assert.equal(rec.ok, true);
  assert.equal(city.gov, 98);
  assert.match(rec.msg, /统治度 -2（现 98）/);

  // 3. Balanced stratagem formula: 105 + intel*1.9, terrain 1.65x.
  battle.grid = [['plain', 'mountain']];
  battle.fireTiles = {}; battle.updateHUD = () => {}; battle.addFloat = () => {};
  battle.spawnParticles = () => {}; battle.log = () => {};
  battle.checkBattleEnd = () => false; battle.checkAutoEndPhase = () => {};
  const caster = { id: 'c', side: 'attacker', name: '刘备', intel: 80, mp: 100, expGained: 0, moved: false, acted: false, alive: true, x: 0, y: 0 };
  const plainTarget = { id: 't1', side: 'defender', name: '守军', intel: 80, troops: 1000, alive: true, x: 0, y: 0 };
  const rockSkill = context.BWDL.STRATAGEMS.find(s => s.id === 'rock');
  battle.performStratagem(caster, plainTarget, rockSkill);
  assert.equal(1000 - plainTarget.troops, Math.round(105 + 80 * 1.9)); // 257 on plain

  const mtnTarget = { id: 't2', side: 'defender', name: '守军', intel: 80, troops: 1000, alive: true, x: 1, y: 0 };
  battle.performStratagem(caster, mtnTarget, rockSkill);
  assert.equal(1000 - mtnTarget.troops, Math.round((105 + 80 * 1.9) * 1.65)); // 424 on mountain

  // 4. Clicking an unreachable tile in move mode keeps move mode active and logs feedback.
  const logs = [];
  battle.log = m => logs.push(m);
  battle.active = true; battle.busy = false; battle.phase = 'attacker';
  battle.config = { isPlayerAttacker: true };
  battle.canvas = { width: 840, height: 585, getBoundingClientRect: () => ({ left: 0, top: 0, width: 840, height: 585 }) };
  const u = { id: 'u1', side: 'attacker', name: '关羽', x: 0, y: 0, alive: true, moved: false, acted: false, confused: 0 };
  battle.units = [u];
  battle.selectedUnit = u;
  battle.mode = 'move';
  battle.reachableTiles = [{ x: 1, y: 0 }];
  battle.onCanvasClick({ clientX: 70 * 5 + 10, clientY: 10 }); // Click far unreachable tile (5, 0)
  assert.equal(battle.mode, 'move');
  assert.equal(battle.reachableTiles.length, 1);
  assert.ok(logs.some(m => m.includes('超出本回合移动范围')));
});

test('exhausted city natively disables general-consuming command buttons and recruit copy states ceil(250) rule', () => {
  const { engine, ui, document } = fixture();
  const makeBtn = action => {
    const classes = new Set();
    return {
      dataset: { action }, disabled: false, title: '',
      classList: { toggle(c, v) { v ? classes.add(c) : classes.delete(c); }, contains: c => classes.has(c) }
    };
  };
  const buttons = [makeBtn('attack'), makeBtn('develop_land'), makeBtn('recruit_troops'), makeBtn('auto_manage'), makeBtn('trade_rice'), makeBtn('transport')];
  document.querySelectorAll = sel => (sel === '.cmd-btn' ? buttons : []);

  // Initially generals are ready -> none disabled
  ui.renderSidePanel();
  assert.equal(buttons[0].disabled, false);
  assert.equal(buttons[1].disabled, false);
  assert.equal(buttons[2].disabled, false);
  assert.equal(buttons[3].disabled, false);

  // Recruit modal copy states exact ceil-per-250 rule
  ui.openRecruitModal('pingyuan');
  assert.match(document.getElementById('modal-body').innerHTML, /每 250 人扣 1 点统治，不足 250 人按 250 人算/);

  // Mark all generals in pingyuan as acted -> general-consuming buttons (including auto_manage) become genuinely disabled
  engine.getCityGenerals('pingyuan').forEach(g => { g.acted = true; });
  ui.renderSidePanel();
  assert.equal(buttons[0].disabled, true);  // attack
  assert.equal(buttons[1].disabled, true);  // develop_land
  assert.equal(buttons[2].disabled, true);  // recruit_troops
  assert.equal(buttons[3].disabled, true);  // auto_manage
  assert.equal(buttons[4].disabled, false); // trade_rice does not require an idle general
  assert.equal(buttons[5].disabled, false); // transport does not require an idle general
});

test('conquering a 6+ general city displaces unengaged garrison, prisoner modal is non-dismissible, undefended player city falls without 0-unit battle, and tiny squads do not inflate to 100', () => {
  const { context, engine, ui, document } = fixture();

  // 1. Tiny squad (20 troops) retreating from battle stays 20, never inflates to 100
  const jy = engine.getGeneral('g_jianyong');
  jy.troops = 20;
  engine.applyBattleResult({
    winner: 'defender', targetCityId: 'nanpi', fromCityId: 'pingyuan',
    attackerFactionId: 'liubei', defenderFactionId: 'yuanshao',
    attackerStats: [{ id: 'g_jianyong', troops: 20, expGained: 10 }],
    defenderStats: [], remainingAttackerFood: 100, remainingDefenderFood: 400, capturedGeneralIds: []
  });
  assert.equal(engine.getGeneral('g_jianyong').troops, 20);

  // 2. Conquering a city with 6 garrisoned defenders displaces the 6th unengaged defender too
  const yuanshaoGens = Object.values(engine.state.generals).filter(g => g.faction === 'yuanshao');
  yuanshaoGens.forEach(g => { g.city = 'nanpi'; });
  assert.ok(yuanshaoGens.length >= 6);
  const engaged5 = yuanshaoGens.slice(0, 5);
  const sixth = yuanshaoGens[5];
  engine.applyBattleResult({
    winner: 'attacker', targetCityId: 'nanpi', fromCityId: 'pingyuan',
    attackerFactionId: 'liubei', defenderFactionId: 'yuanshao',
    attackerStats: [{ id: 'g_liubei', troops: 800, expGained: 40 }],
    defenderStats: engaged5.map(g => ({ id: g.id, troops: 200, expGained: 20 })),
    remainingAttackerFood: 300, remainingDefenderFood: 0, capturedGeneralIds: []
  });
  assert.equal(engine.getCity('nanpi').owner, 'liubei');
  assert.notEqual(sixth.city, 'nanpi'); // 6th defender displaced cleanly to ye instead of ghosting in nanpi
  assert.equal(sixth.city, 'ye');

  // 3. Prisoner disposition modal cannot be dismissed via X/backdrop
  ui.renderAll = () => {};
  ui.processPrisonerQueue(['g_yanliang'], 'nanpi');
  assert.equal(ui.modalDismissible, false);
  assert.equal(ui.closeModal(), false);
  document.getElementById('modal-footer').children[0].listeners.click(); // Recruit
  assert.equal(engine.getGeneral('g_yanliang').faction, 'liubei');
  assert.equal(document.getElementById('modal-overlay').classList.contains('hidden'), true);

  // 4. Undefended player city (0 generals) attacked by AI falls immediately without launching a 0-defender battle
  const f2 = fixture();
  f2.context.Math.random = () => 0; // Ensure AI triggers attack
  f2.engine.state.month = 4;
  // Move all liubei generals out of pingyuan into beihai (making pingyuan a 0-general player city)
  f2.engine.getCity('beihai').owner = 'liubei';
  f2.engine.getCityGenerals('pingyuan').forEach(g => { g.city = 'beihai'; });
  // Ensure yuanshao at nanpi attacks pingyuan (not empty cities)
  f2.engine.getCity('youzhou').owner = 'yuanshao';
  f2.engine.getCity('nanpi').food = 1200;
  // Restore real runAITurns (fixture mocked it to () => null)
  delete f2.engine.runAITurns;
  const pending = f2.engine.runAITurns();
  assert.equal(pending, null); // No 0-unit defense battle queued
  assert.notEqual(f2.engine.getCity('pingyuan').owner, 'liubei'); // Undefended city fell directly
});

test('duel refusal clamps morale at 0 and ends engagement immediately when morale drops below 15', () => {
  const { context } = fixture();
  context.Math.random = () => 0;
  const field = context.BWDL.formations;
  field.active = true; field.phase = 'orders'; field.duelUsed = false;
  field.playerSide = 'attacker'; field.enemySide = 'defender';
  field.model = new context.BWDL.EngagementModel(fieldUnit(800, { war: 98 }), fieldUnit(800, { war: 60 }));
  field.model.round = 2;
  field.model.parties.defender.morale = 18;
  field.message = () => {}; field.updateUI = () => {};
  field.challenge();
  assert.equal(field.model.parties.defender.morale, 12);
  assert.equal(field.phase, 'result');
  assert.equal(field.result.outcome, 'disengage');
});

test('explicit squad destination still moves under guard, and syncFromUnits preserves proportions', () => {
  const { context } = fixture();
  const m = new context.BWDL.EngagementModel(fieldUnit(800), fieldUnit(800));
  const sq = m.parties.attacker.squads[0];
  sq.x = 4; sq.y = 4; sq.destination = { x: 8, y: 4 };
  m.parties.attacker.order = 'guard';
  m.tick();
  assert.ok(sq.x > 4);

  m.parties.attacker.squads.forEach((s, i) => { s.troops = i === 0 ? 300 : i === 1 ? 100 : 0; });
  m.parties.attacker.unit.troops = 200;
  m.syncFromUnits();
  assert.equal(m.total('attacker'), 200);
  assert.equal(m.parties.attacker.squads[0].troops, 150);
  assert.equal(m.parties.attacker.squads[1].troops, 50);
});
