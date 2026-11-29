(function (global) {
  const BWDL = global.BWDL = global.BWDL || {};
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const FORMATIONS = {
    scale: { name: '鱼鳞阵', desc: '中军稳进 · 攻守均衡', attack: 1, defense: 1,
      points: [[5, 4], [4, 3], [4, 5], [3, 2], [3, 6], [2, 3], [2, 5], [1, 4]] },
    snake: { name: '长蛇阵', desc: '纵队破阵 · 攻强守弱', attack: 1.15, defense: 0.9,
      points: [[6, 4], [5, 4], [4, 4], [3, 4], [2, 4], [3, 3], [3, 5], [1, 4]] },
    crane: { name: '鹤翼阵', desc: '两翼展开 · 适合包抄', attack: 1.05, defense: 0.96,
      points: [[5, 1], [4, 2], [5, 7], [4, 6], [3, 4], [2, 2], [2, 6], [1, 4]] },
    circle: { name: '方圆阵', desc: '护卫中军 · 防强攻缓', attack: 0.88, defense: 1.2,
      points: [[4, 3], [4, 5], [3, 2], [3, 6], [2, 4], [2, 2], [2, 6], [3, 4]] }
  };
  const ORDERS = { advance: '全军推进', flank: '两翼包抄', guard: '坚守阵地', volley: '弓兵齐射', charge: '武将突击' };
  BWDL.FORMATIONS = FORMATIONS;

  // Pure combat model: orders and individual destinations change real casualties.
  class EngagementModel {
    constructor(attacker, defender, terrain = 'plain', cityDefense = 0) {
      this.round = 1;
      this.maxRounds = 8;
      this.terrain = terrain;
      this.cityDefense = cityDefense;
      this.parties = {
        attacker: this.createParty(attacker, 'attacker'),
        defender: this.createParty(defender, 'defender')
      };
      this.events = [];
      this.shots = [];
      this.contacted = false;
      this.deploy('attacker', 'scale');
      this.deploy('defender', defender.troopType === 'archer' || terrain === 'castle' ? 'circle' : 'scale');
    }
    createParty(unit, side) {
      const total = Math.max(0, Math.floor(unit.troops));
      const squads = Array.from({ length: 8 }, (_, i) => {
        const kind = i === 7 ? 'general' : i === 5 || i === 6 ? 'archer' : unit.troopType;
        const troops = Math.floor(total / 8) + (i < total % 8 ? 1 : 0);
        return { id: `${side}-${i}`, side, kind, troops, initial: troops,
          x: 0, y: 0, previousX: 0, previousY: 0, destination: null, targetId: null };
      });
      return { unit, side, start: total, morale: 85, formation: 'scale', order: 'guard', squads };
    }
    total(side) { return this.parties[side].squads.reduce((sum, s) => sum + s.troops, 0); }
    deploy(side, formation) {
      if (!FORMATIONS[formation]) return;
      const party = this.parties[side];
      party.formation = formation;
      FORMATIONS[formation].points.forEach(([x, y], i) => {
        const s = party.squads[i];
        s.x = side === 'attacker' ? x : 19 - x;
        s.y = y;
        s.previousX = s.x; s.previousY = s.y;
        s.destination = null; s.targetId = null;
      });
    }
    chooseAI(side) {
      const p = this.parties[side];
      const enemy = side === 'attacker' ? 'defender' : 'attacker';
      const nearest = Math.min(...p.squads.filter(s => s.troops > 0).flatMap(s =>
        this.parties[enemy].squads.filter(e => e.troops > 0).map(e => distance(s, e))));
      if (p.morale < 35) return 'guard';
      if (p.unit.troopType === 'archer' && nearest < 6) return 'volley';
      if (this.terrain === 'castle' && side === 'defender' && nearest < 4) return 'guard';
      if (p.formation === 'crane') return 'flank';
      if (p.unit.war > 90 && nearest < 4 && this.round % 3 === 0) return 'charge';
      return 'advance';
    }
    setOrders(playerSide, order) {
      if (!ORDERS[order]) return false;
      const enemy = playerSide === 'attacker' ? 'defender' : 'attacker';
      this.parties[playerSide].order = order;
      this.parties[enemy].order = this.chooseAI(enemy);
      for (const party of Object.values(this.parties)) {
        if (party.order === 'guard') party.morale = Math.min(100, party.morale + 3);
        if (party.order === 'charge') party.morale = Math.max(0, party.morale - 4);
      }
      return true;
    }
    tick() {
      this.shots = [];
      const all = Object.values(this.parties).flatMap(p => p.squads).filter(s => s.troops > 0);
      const damage = new Map();
      for (const squad of all) {
        squad.previousX = squad.x; squad.previousY = squad.y;
        const party = this.parties[squad.side];
        const enemies = all.filter(e => e.side !== squad.side);
        if (!enemies.length) continue;
        const locked = enemies.find(e => e.id === squad.targetId);
        const target = locked || [...enemies].sort((a, b) => distance(squad, a) - distance(squad, b))[0];
        let destination = squad.destination || target;
        if (party.order === 'flank' && !squad.destination && squad.kind !== 'archer' && squad.kind !== 'general') {
          const idx = Number(squad.id.split('-')[1]) || 0;
          const wingY = idx % 2 === 0 ? 1 : 7;
          if (Math.abs(squad.y - wingY) > 0.5 && distance(squad, target) > 2) {
            destination = { x: clamp(squad.x + (squad.side === 'attacker' ? 1.5 : -1.5), 0.6, 18.4), y: wingY };
          }
        }
        const range = squad.kind === 'archer' ? (party.order === 'volley' ? 7 : 5) : 1.5;
        const hold = !squad.destination && (party.order === 'guard' || (party.order === 'volley' && squad.kind !== 'archer'));
        if (!hold && (squad.destination || distance(squad, target) > range * 0.85)) {
          let speed = squad.kind === 'cavalry' ? 0.62 : 0.45;
          if (squad.kind === 'general') speed = party.order === 'charge' ? 0.9 : 0.3;
          if (this.terrain === 'forest' || this.terrain === 'mountain') speed *= 0.78;
          if (this.terrain === 'water' && squad.x > 8 && squad.x < 11) speed *= 0.6;
          const d = distance(squad, destination);
          if (d > 0.15) {
            const nx = clamp(squad.x + (destination.x - squad.x) / d * Math.min(speed, d), 0.6, 18.4);
            const ny = clamp(squad.y + (destination.y - squad.y) / d * Math.min(speed, d), 0.6, 7.8);
            if (!all.some(e => e !== squad && distance({ x: nx, y: ny }, e) < 0.4)) {
              squad.x = nx; squad.y = ny;
            }
          } else squad.destination = null;
        }
        if (distance(squad, target) > range) continue;
        if (squad.kind === 'general' && party.order !== 'charge' && distance(squad, target) > 1.3) continue;
        const enemyParty = this.parties[target.side];
        let factor = FORMATIONS[party.formation].attack / FORMATIONS[enemyParty.formation].defense;
        if (enemyParty.order === 'guard') factor *= 0.68;
        if (enemyParty.order === 'charge') factor *= 1.15;
        if (party.order === 'volley' && squad.kind === 'archer') factor *= 1.35;
        if (party.order === 'charge' && squad.kind === 'general') factor *= 1.8;
        if (party.order === 'flank' && party.formation === 'crane') factor *= 1.16;
        const counters = { cavalry: 'infantry', infantry: 'archer', archer: 'cavalry' };
        if (counters[squad.kind] === target.kind) factor *= 1.15;
        if (target.side === 'defender') {
          const cover = this.terrain === 'castle' ? 0.8 : this.terrain === 'forest' ? 0.9 : 1;
          factor *= cover * (1 - Math.min(0.18, this.cityDefense / 550));
        }
        const amount = Math.max(1, Math.round((squad.troops * 0.055 + party.unit.war * 0.065) * factor * (0.6 + party.morale / 180)));
        damage.set(target.id, (damage.get(target.id) || 0) + amount);
        this.shots.push({ from: { x: squad.x, y: squad.y }, to: { x: target.x, y: target.y }, ranged: squad.kind === 'archer', side: squad.side });
      }
      for (const squad of all) {
        const loss = Math.min(squad.troops, damage.get(squad.id) || 0);
        if (loss > 0) this.contacted = true;
        squad.troops -= loss;
        const party = this.parties[squad.side];
        party.morale = Math.max(0, party.morale - loss / Math.max(1, party.start) * 55);
        if (loss && squad.kind === 'general' && squad.troops === 0) {
          party.morale = Math.max(0, party.morale - 25);
          this.events.push(`${party.unit.name}的帅旗被突破，军心动摇！`);
        }
      }
    }
    syncFromUnits() {
      for (const party of Object.values(this.parties)) {
        const total = Math.max(0, Math.floor(party.unit.troops));
        const alive = party.squads.filter(s => s.troops > 0);
        const targets = alive.length ? alive : party.squads;
        const weights = targets.map(s => s.troops);
        const prevTotal = weights.reduce((sum, n) => sum + n, 0);
        party.squads.forEach(s => { s.troops = 0; });
        if (total <= 0) continue;
        if (prevTotal > 0) {
          let assigned = 0;
          const shares = targets.map((s, i) => {
            const exact = total * weights[i] / prevTotal;
            const base = Math.floor(exact);
            assigned += base;
            return { squad: s, base, rem: exact - base };
          });
          shares.sort((a, b) => b.rem - a.rem);
          let left = total - assigned;
          shares.forEach(item => {
            item.squad.troops = item.base + (left > 0 ? 1 : 0);
            if (left > 0) left--;
            if (item.squad.troops > item.squad.initial) item.squad.initial = item.squad.troops;
          });
        } else {
          targets.forEach((s, i) => {
            s.troops = Math.floor(total / targets.length) + (i < total % targets.length ? 1 : 0);
            if (s.troops > s.initial) s.initial = s.troops;
          });
        }
      }
    }
    outcome() {
      if (this.total('attacker') <= 0) return 'attacker-routed';
      if (this.total('defender') <= 0) return 'defender-routed';
      if (Object.values(this.parties).some(p => p.morale < 15)) return 'disengage';
      if (this.round > this.maxRounds) return 'disengage';
      return null;
    }
  }
  BWDL.EngagementModel = EngagementModel;

  class FormationBattle {
    constructor() { this.active = false; this.frame = null; this.phase = 'deployment'; }
    bindDOM() {
      if (this.bound) return;
      this.bound = true;
      this.canvas = document.getElementById('formation-canvas');
      this.ctx = this.canvas.getContext('2d');
      document.querySelectorAll('[data-formation]').forEach(b => b.addEventListener('click', () => {
        if (this.phase !== 'deployment') return;
        this.model.deploy(this.playerSide, b.dataset.formation); this.updateUI();
      }));
      document.querySelectorAll('[data-field-order]').forEach(b => b.addEventListener('click', () => this.order(b.dataset.fieldOrder)));
      document.getElementById('formation-begin').addEventListener('click', () => {
        if (this.phase !== 'deployment') return;
        this.phase = 'orders'; this.message('战鼓已响。选择军令，或点选我方小队再点击地面指定行军位置。'); this.updateUI();
      });
      document.getElementById('formation-retreat').addEventListener('click', () => {
        if (!this.canRetreat()) return;
        this.finish('disengage', true);
      });
      document.getElementById('formation-duel').addEventListener('click', () => this.challenge());
      document.getElementById('formation-return').addEventListener('click', () => this.close());
      this.canvas.addEventListener('click', e => this.pick(e));
    }
    start(config) {
      this.bindDOM();
      this.config = config; this.playerSide = config.playerSide;
      this.enemySide = this.playerSide === 'attacker' ? 'defender' : 'attacker';
      this.model = new EngagementModel(config.attacker, config.defender, config.terrain, config.cityDefense);
      this.active = true; this.phase = 'deployment'; this.selected = null; this.duelUsed = false;
      this.tickAt = 0; this.tickCount = 0; this.lastTick = performance.now();
      document.getElementById('formation-log').innerHTML = '';
      document.getElementById('formation-overlay').classList.remove('hidden');
      this.message('先选阵型，再擂鼓开战。每道军令推进一轮交锋，战斗不会自动全部打完。');
      this.updateUI();
      this.frame = requestAnimationFrame(t => this.draw(t));
    }
    message(text) {
      document.getElementById('formation-status').textContent = text;
      const row = document.createElement('div'); row.textContent = text;
      document.getElementById('formation-log').prepend(row);
    }
    pick(e) {
      if (!this.active || !['orders', 'deployment'].includes(this.phase)) return;
      const rect = this.canvas.getBoundingClientRect();
      const point = { x: (e.clientX - rect.left) / rect.width * 20, y: (e.clientY - rect.top) / rect.height * 9 };
      const own = this.model.parties[this.playerSide].squads.filter(s => s.troops > 0);
      const hit = own.find(s => distance(s, point) < 0.8);
      if (hit) { this.selected = hit; this.updateUI(); return; }
      if (!this.selected || this.phase !== 'orders') return;
      const enemy = this.model.parties[this.enemySide].squads.find(s => s.troops > 0 && distance(s, point) < 0.8);
      this.selected.targetId = enemy ? enemy.id : null;
      this.selected.destination = enemy ? null : { x: clamp(point.x, 0.6, 18.4), y: clamp(point.y, 0.6, 7.8) };
      this.message(enemy ? '小队已锁定目标，下达军令后执行。' : '小队行军位置已标记，下达军令后执行。');
    }
    order(order) {
      if (!this.active || this.phase !== 'orders' || !this.model.setOrders(this.playerSide, order)) return;
      this.phase = 'resolving'; this.tickCount = 0; this.tickAt = performance.now();
      this.before = { attacker: this.model.total('attacker'), defender: this.model.total('defender') };
      this.message(`第 ${this.model.round} 轮：我军「${ORDERS[order]}」，敌军「${ORDERS[this.model.parties[this.enemySide].order]}」。`);
      this.updateUI();
    }
    resolveTick(now) {
      if (this.phase !== 'resolving' || now - this.tickAt < 420) return;
      this.tickAt = now; this.lastTick = now; this.model.tick(); this.tickCount++;
      for (const event of this.model.events.splice(0)) this.message(event);
      const outcome = this.model.outcome();
      if (outcome) { this.finish(outcome); return; }
      if (this.tickCount >= 5) {
        const aLoss = this.before.attacker - this.model.total('attacker');
        const dLoss = this.before.defender - this.model.total('defender');
        this.model.round++;
        this.message(`交锋结束：攻方损失 ${aLoss}，守方损失 ${dLoss}。等待你的下一道军令。`);
        if (this.model.outcome()) this.finish('disengage');
        else this.phase = 'orders';
      }
      this.updateUI();
    }
    canRetreat() {
      if (!this.active || !this.model) return false;
      if (this.playerSide === 'defender') return this.phase === 'orders' && this.model.round >= 2 && this.model.contacted;
      return ['orders', 'deployment'].includes(this.phase);
    }
    challenge() {
      if (this.phase !== 'orders' || this.model.round < 2 || this.duelUsed) return;
      this.duelUsed = true;
      const p = this.model.parties[this.playerSide].unit;
      const e = this.model.parties[this.enemySide].unit;
      if (p.war - e.war > 22 && Math.random() < 0.75) {
        this.model.parties[this.enemySide].morale = Math.max(0, this.model.parties[this.enemySide].morale - 6);
        this.message(`${e.name}拒绝出阵，敌军士气 -6；本次交锋不能再次叫阵。`);
        const outcome = this.model.outcome();
        if (outcome) { this.finish(outcome); return; }
        this.updateUI(); return;
      }
      this.model.contacted = true;
      for (const party of Object.values(this.model.parties)) party.unit.troops = this.model.total(party.side);
      this.phase = 'duel'; this.updateUI();
      BWDL.battle.startDuel(p, e, () => {
        this.model.syncFromUnits();
        const result = this.model.outcome();
        if (result) this.finish(result);
        else { this.phase = 'orders'; this.message('两将回阵，部队伤亡已计入本次交锋。'); this.updateUI(); }
      });
    }
    finish(outcome, retreat = false) {
      if (this.phase === 'result') return;
      this.phase = 'result';
      const engaged = this.model.contacted;
      let retreatLoss = 0;
      if (retreat && (engaged || this.playerSide === 'defender')) {
        const squads = this.model.parties[this.playerSide].squads;
        const before = this.model.total(this.playerSide);
        let rate = 0.05;
        if (this.playerSide === 'defender') {
          const atkP = this.model.parties.attacker;
          const defP = this.model.parties.defender;
          const ratio = (this.model.total('attacker') / Math.max(1, before)) * (atkP.unit.war / Math.max(40, defP.unit.war));
          rate = clamp(0.12 + 0.08 * ratio, 0.12, 0.30);
        }
        const targetLoss = before > 1 ? Math.min(before - 1, Math.max(1, Math.round(before * rate))) : 0;
        let remainingLoss = targetLoss;
        const alive = squads.filter(s => s.troops > 0);
        if (remainingLoss > 0 && alive.length > 0) {
          alive.forEach(s => {
            const cut = Math.min(s.troops, Math.floor(s.troops * rate));
            s.troops -= cut;
            remainingLoss -= cut;
          });
          while (remainingLoss > 0) {
            const largest = squads.filter(s => s.troops > 0).sort((a, b) => b.troops - a.troops)[0];
            if (!largest || this.model.total(this.playerSide) <= 1) break;
            largest.troops -= 1;
            remainingLoss -= 1;
          }
        }
        retreatLoss = before - this.model.total(this.playerSide);
      }
      this.result = { attackerTroops: this.model.total('attacker'), defenderTroops: this.model.total('defender'), outcome, engaged };
      this.message(outcome === 'disengage'
        ? (retreat && retreatLoss > 0
          ? (this.playerSide === 'defender'
            ? `我军强行脱战，遭敌军追击额外损兵 ${retreatLoss} 人。请返回战棋地图继续调度。`
            : `我军鸣金撤回，收兵途中额外损兵 ${retreatLoss} 人。请返回战棋地图继续调度。`)
          : engaged ? '两军脱离接触。本次伤亡保留，返回战棋地图继续调度。' : '我军阵前收兵，未发生实质交锋。')
        : `${this.model.parties[outcome.startsWith('attacker') ? 'attacker' : 'defender'].unit.name}所部溃败！请返回战棋地图查看战局。`);
      this.updateUI();
    }
    close() {
      if (!this.active || this.phase !== 'result') return;
      this.active = false;
      cancelAnimationFrame(this.frame);
      document.getElementById('formation-overlay').classList.add('hidden');
      this.config.onComplete(this.result);
    }
    updateUI() {
      const names = { infantry: '步', cavalry: '骑', archer: '弓', general: '将' };
      for (const side of ['attacker', 'defender']) {
        const party = this.model.parties[side];
        document.getElementById(`formation-${side}`).textContent = `${party.unit.name} · ${side === this.playerSide ? '我军' : '敌军'} · ${FORMATIONS[party.formation].name}`;
        document.getElementById(`formation-${side}-stats`).textContent = `兵力 ${this.model.total(side)} / ${party.start}　士气 ${Math.round(party.morale)}`;
      }
      document.getElementById('formation-round').textContent = this.phase === 'deployment' ? '阵前部署' : `交锋 ${Math.min(this.model.round, 8)} / 8 轮`;
      document.getElementById('formation-terrain').textContent = `${BWDL.TERRAINS[this.model.terrain].name} · ${this.playerSide === 'attacker' ? '我军进攻' : '我军防守'}`;
      document.getElementById('formation-selected').textContent = this.selected ? `${names[this.selected.kind]}队 · ${this.selected.troops}兵 · 点击空地行军 / 敌队锁定` : '可点选我军小队指定行军位置';
      document.querySelectorAll('[data-formation]').forEach(b => {
        b.disabled = this.phase !== 'deployment';
        b.classList.toggle('active', b.dataset.formation === this.model.parties[this.playerSide].formation);
      });
      document.querySelectorAll('[data-field-order]').forEach(b => { b.disabled = this.phase !== 'orders'; });
      document.getElementById('formation-begin').classList.toggle('hidden', this.phase !== 'deployment');
      document.getElementById('formation-duel').disabled = this.phase !== 'orders' || this.model.round < 2 || this.duelUsed;
      const retreatBtn = document.getElementById('formation-retreat');
      retreatBtn.disabled = !this.canRetreat();
      retreatBtn.title = this.playerSide === 'defender'
        ? (!this.model.contacted || this.model.round < 2
          ? '敌军迎面杀来，须至少发生实质交火并打满 1 轮后方可鸣金脱战'
          : '防守方强行脱战将承受敌军追击损兵（12%～30%）')
        : '交锋后撤退额外损失我军 5% 兵力';
      document.getElementById('formation-return').classList.toggle('hidden', this.phase !== 'result');
    }
    draw(now) {
      if (!this.active) return;
      this.resolveTick(now);
      const ctx = this.ctx, width = this.canvas.width, height = this.canvas.height;
      ctx.imageSmoothingEnabled = false;
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, '#182d29'); gradient.addColorStop(1, '#253b2a');
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#344631'; ctx.fillRect(0, height * 0.38, width, height * 0.24);
      if (this.model.terrain === 'water') { ctx.fillStyle = '#204b60'; ctx.fillRect(width * 0.43, 0, width * 0.12, height); }
      if (this.model.terrain === 'forest' || this.model.terrain === 'mountain') {
        for (let i = 0; i < 12; i++) {
          const x = (i * 173 + 23) % width, y = i % 2 ? height - 25 : 25;
          ctx.fillStyle = this.model.terrain === 'forest' ? '#315d3f' : '#64705d';
          ctx.beginPath(); ctx.moveTo(x, y - 20); ctx.lineTo(x - 18, y + 15); ctx.lineTo(x + 18, y + 15); ctx.fill();
        }
      }
      if (this.model.terrain === 'castle') {
        ctx.fillStyle = '#62645c'; ctx.fillRect(width * 0.81, 20, 18, height - 40);
        for (let y = 15; y < height; y += 30) ctx.fillRect(width * 0.8, y, 30, 15);
      }
      ctx.strokeStyle = '#ffffff0a'; ctx.lineWidth = 1;
      for (let x = 0; x < 20; x++) { ctx.beginPath(); ctx.moveTo(x * width / 20, 0); ctx.lineTo(x * width / 20, height); ctx.stroke(); }
      for (let y = 0; y < 9; y++) { ctx.beginPath(); ctx.moveTo(0, y * height / 9); ctx.lineTo(width, y * height / 9); ctx.stroke(); }
      const progress = clamp((now - this.lastTick) / 350, 0, 1);
      for (const party of Object.values(this.model.parties)) {
        const color = party.side === this.playerSide ? '#69e5b0' : '#ff8b7e';
        for (const squad of party.squads) {
          if (squad.troops <= 0) continue;
          const x = (squad.previousX + (squad.x - squad.previousX) * progress) * width / 20;
          const y = (squad.previousY + (squad.y - squad.previousY) * progress) * height / 9;
          if (squad === this.selected) {
            ctx.strokeStyle = '#ffe49a'; ctx.lineWidth = 2; ctx.strokeRect(x - 24, y - 23, 48, 46);
            if (squad.destination) {
              ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(squad.destination.x * width / 20, squad.destination.y * height / 9); ctx.stroke();
            }
          }
          const count = squad.kind === 'general' ? 1 : Math.max(1, Math.ceil(squad.troops / Math.max(1, squad.initial) * 6));
          for (let i = 0; i < Math.min(6, count); i++) {
            const px = x + (i % 3 - 1) * 12, py = y + (Math.floor(i / 3) - 0.5) * 16;
            this.soldier(ctx, px, py, color, squad.kind, party.side === 'attacker' ? 1 : -1, now);
          }
          ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#eef5dd';
          ctx.fillText(squad.kind === 'general' ? party.unit.name : String(squad.troops), x, y + 30);
        }
      }
      if (this.phase === 'resolving') for (const shot of this.model.shots) {
        ctx.strokeStyle = shot.ranged ? '#e9cf8a' : '#fff4d0'; ctx.lineWidth = shot.ranged ? 1.5 : 3;
        const x1 = shot.from.x * width / 20, y1 = shot.from.y * height / 9;
        const x2 = shot.to.x * width / 20, y2 = shot.to.y * height / 9;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + (x2 - x1) * progress, y1 + (y2 - y1) * progress - (shot.ranged ? Math.sin(progress * Math.PI) * 24 : 0)); ctx.stroke();
      }
      ctx.fillStyle = '#0b171a99'; ctx.fillRect(width / 2 - 105, 8, 210, 25);
      ctx.fillStyle = '#e8d9a4'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
      ctx.fillText(this.phase === 'orders' ? '等待主公军令' : this.phase === 'resolving' ? '两军交锋中' : this.phase === 'deployment' ? '两军列阵 · 选择阵型' : this.phase === 'result' ? '本次交锋结束' : '阵前一骑讨', width / 2, 25);
      this.frame = requestAnimationFrame(t => this.draw(t));
    }
    soldier(ctx, x, y, color, kind, direction, now) {
      x = Math.round(x); y = Math.round(y);
      const stride = this.phase === 'resolving' ? Math.floor(now / 180) % 2 * 2 : 0;
      ctx.fillStyle = '#10201e'; ctx.fillRect(x - 5, y + 8, 10, 3);
      if (kind === 'cavalry' || kind === 'general') {
        ctx.fillStyle = '#b3a07a'; ctx.fillRect(x - 7, y + 2, 14, 6); ctx.fillRect(x + direction * 5 - 2, y - 2, 5, 7);
      }
      ctx.fillStyle = color; ctx.fillRect(x - 3, y - 4, 6, 9);
      ctx.fillStyle = '#e4c4a0'; ctx.fillRect(x - 2, y - 8, 4, 4);
      ctx.fillStyle = '#d6dcc4'; ctx.fillRect(x - 4, y - 10, 8, 3);
      ctx.fillStyle = '#132b2c'; ctx.fillRect(x - 3, y + 5, 2, 5 + stride); ctx.fillRect(x + 1, y + 5, 2, 7 - stride);
      ctx.strokeStyle = '#eadfbd'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x + direction * 4, y + 1); ctx.lineTo(x + direction * 9, y - (kind === 'archer' ? 5 : 12)); ctx.stroke();
      if (kind === 'general') {
        ctx.fillStyle = '#f1cb72'; ctx.fillRect(x - direction * 10, y - 22, 10, 9);
        ctx.fillStyle = '#392a1b'; ctx.fillRect(x - direction * 10, y - 22, 2, 25);
      }
    }
  }
  BWDL.formations = new FormationBattle();
})(window);
