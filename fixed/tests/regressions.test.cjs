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
  for (const file of ['data.js', 'engine.js', 'battle.js', 'ui.js']) {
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
