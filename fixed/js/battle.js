(function (global) {
  const BWDL = (global.BWDL = global.BWDL || {});

  const COLS = 12;
  const ROWS = 9;
  const TILE_W = 70;
  const TILE_H = 65;

  function dist(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  class TacticalBattle {
    constructor() {
      this.active = false;
      this.config = null;
      this.onComplete = null;
      this.grid = [];
      this.fireTiles = {}; // "x,y" -> turnsLeft
      this.units = [];
      this.day = 1;
      this.maxDays = 30;
      this.phase = 'attacker'; // 'attacker' | 'defender'
      this.selectedUnit = null;
      this.mode = 'idle'; // 'idle' | 'move' | 'attack' | 'skill' | 'duel'
      this.activeSkill = null;
      this.reachableTiles = [];
      this.targetTiles = [];
      this.hoverTile = null;
      this.autoBattle = false;
      this.busy = false;
      this.floatingTexts = [];
      this.particles = [];
      this.rafId = null;

      this.duelState = null;
      this.bound = false;
    }

    bindDOM() {
      if (this.bound) return;
      this.bound = true;

      this.canvas = document.getElementById('battle-canvas');
      this.ctx = this.canvas.getContext('2d');

      this.canvas.addEventListener('mousemove', e => this.onCanvasHover(e));
      this.canvas.addEventListener('click', e => this.onCanvasClick(e));

      document.getElementById('b-act-move').addEventListener('click', () => this.enterMode('move'));
      document.getElementById('b-act-attack').addEventListener('click', () => this.enterMode('attack'));
      document.getElementById('b-act-skill').addEventListener('click', () => this.toggleSkillDrawer());
      document.getElementById('b-act-duel').addEventListener('click', () => this.enterMode('duel'));
      document.getElementById('b-act-wait').addEventListener('click', () => this.waitSelectedUnit());

      document.getElementById('btn-battle-end-turn').addEventListener('click', () => {
        if (!this.busy && this.isPlayerTurn()) this.endPhase();
      });
      document.getElementById('btn-battle-retreat').addEventListener('click', () => {
        if (!this.busy) this.handleRetreat();
      });
      document.getElementById('btn-battle-auto').addEventListener('click', () => {
        this.autoBattle = !this.autoBattle;
        document.getElementById('btn-battle-auto').textContent = `自动托管: ${this.autoBattle ? '开' : '关'}`;
        if (this.autoBattle && this.isPlayerTurn() && !this.busy) {
          this.runAITurn();
        }
      });

      document.querySelectorAll('.duel-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.handleDuelMove(btn.dataset.move);
        });
      });
    }

    start(config, onComplete) {
      this.bindDOM();
      this.active = true;
      this.config = { ...config };
      this.onComplete = onComplete;
      this.day = 1;
      this.phaseNotice = null;
      this.phase = 'attacker';
      this.selectedUnit = null;
      this.mode = 'idle';
      this.activeSkill = null;
      this.reachableTiles = [];
      this.targetTiles = [];
      this.fireTiles = {};
      this.floatingTexts = [];
      this.particles = [];
      this.autoBattle = false;
      this.busy = false;
      this.capturedIds = [];

      document.getElementById('btn-battle-auto').textContent = '自动托管: 关';
      document.getElementById('b-log').innerHTML = '';

      const city = BWDL.engine.getCity(config.targetCityId);
      this.generateMap(city.theme || 'plain');
      this.spawnUnits();

      document.getElementById('battle-title').textContent = `${city.name}攻防战`;
      document.getElementById('b-atk-name').textContent = `${BWDL.engine.getFaction(config.attackerFactionId).name}军（攻）`;
      document.getElementById('b-def-name').textContent = `${BWDL.engine.getFaction(config.defenderFactionId).name}军（守）`;
      document.getElementById('battle-overlay').classList.remove('hidden');

      BWDL.sound.warStart();
      this.log(`⚔️ ${city.name}之战打响！攻方占领敌方【主城】或全歼守军即可克城！`);
      this.updateHUD();
      this.startLoop();

      this.showBanner(this.isPlayerTurn() ? '我军回合' : '敌军回合', () => {
        if (!this.isPlayerTurn()) {
          this.runAITurn();
        } else {
          const first = this.units.find(u => u.side === this.phase && u.alive);
          if (first) {
            this.selectUnit(first);
            if (!first.moved && first.confused === 0) this.enterMode('move');
          }
        }
      });
    }

    generateMap(theme) {
      this.grid = [];
      for (let y = 0; y < ROWS; y++) {
        const row = [];
        for (let x = 0; x < COLS; x++) {
          row.push('plain');
        }
        this.grid.push(row);
      }

      // Theme terrain scatter (middle zone x=2..9)
      for (let y = 0; y < ROWS; y++) {
        for (let x = 2; x <= 9; x++) {
          const r = Math.random();
          if (theme === 'forest') {
            if (r < 0.34) this.grid[y][x] = 'forest';
            else if (r < 0.44) this.grid[y][x] = 'mountain';
            else if (r < 0.5) this.grid[y][x] = 'water';
          } else if (theme === 'mountain') {
            if (r < 0.28) this.grid[y][x] = 'mountain';
            else if (r < 0.44) this.grid[y][x] = 'forest';
          } else if (theme === 'water') {
            if (x === 5 || x === 6) {
              this.grid[y][x] = (y === 2 || y === 6) ? 'plain' : 'water';
            } else if (r < 0.22) {
              this.grid[y][x] = 'forest';
            }
          } else {
            if (r < 0.2) this.grid[y][x] = 'forest';
            else if (r < 0.3) this.grid[y][x] = 'mountain';
            else if (r < 0.36) this.grid[y][x] = 'water';
          }
        }
      }

      // Guarantee clear strategic landmarks
      this.grid[4][1] = 'camp';     // Attacker camp
      this.grid[4][10] = 'castle';  // Defender main castle!
      this.grid[2][9] = 'camp';
      this.grid[6][9] = 'camp';
      // Ensure passable path near spawn
      this.grid[4][2] = 'plain';
      this.grid[4][9] = 'plain';
    }

    spawnUnits() {
      this.units = [];
      const atkSpawns = [[1, 4], [1, 2], [1, 6], [0, 3], [0, 5]];
      const defSpawns = [[10, 4], [9, 2], [9, 6], [10, 2], [10, 6]];

      this.config.attackerGenIds.forEach((gid, idx) => {
        const g = BWDL.engine.getGeneral(gid);
        if (!g) return;
        const st = BWDL.engine.getGeneralStats(g);
        const [x, y] = atkSpawns[idx % atkSpawns.length];
        this.units.push({
          id: g.id,
          name: g.name,
          side: 'attacker',
          factionId: this.config.attackerFactionId,
          color: BWDL.engine.getFaction(this.config.attackerFactionId).color,
          troopType: g.troopType,
          troops: g.troops,
          startTroops: g.troops,
          maxTroops: st.maxTroops,
          war: st.war,
          intel: st.intel,
          virtue: st.virtue,
          ult: g.ult,
          mp: 40 + Math.floor(st.intel * 0.6),
          maxMp: 40 + Math.floor(st.intel * 0.6),
          x, y,
          moved: false,
          acted: false,
          confused: 0,
          alive: true,
          expGained: 0
        });
      });

      this.config.defenderGenIds.forEach((gid, idx) => {
        const g = BWDL.engine.getGeneral(gid);
        if (!g) return;
        const st = BWDL.engine.getGeneralStats(g);
        const [x, y] = defSpawns[idx % defSpawns.length];
        this.units.push({
          id: g.id,
          name: g.name,
          side: 'defender',
          factionId: this.config.defenderFactionId,
          color: BWDL.engine.getFaction(this.config.defenderFactionId).color,
          troopType: g.troopType,
          troops: g.troops,
          startTroops: g.troops,
          maxTroops: st.maxTroops,
          war: st.war,
          intel: st.intel,
          virtue: st.virtue,
          ult: g.ult,
          mp: 40 + Math.floor(st.intel * 0.6),
          maxMp: 40 + Math.floor(st.intel * 0.6),
          x, y,
          moved: false,
          acted: false,
          confused: 0,
          alive: true,
          expGained: 0
        });
      });
    }

    isPlayerTurn() {
      return (this.phase === 'attacker' && this.config.isPlayerAttacker) ||
             (this.phase === 'defender' && this.config.isPlayerDefender);
    }

    getUnitAt(x, y) {
      return this.units.find(u => u.alive && u.x === x && u.y === y) || null;
    }

    log(msg) {
      const el = document.getElementById('b-log');
      const div = document.createElement('div');
      div.textContent = `[第${this.day}天] ${msg}`;
      el.prepend(div);
    }

    showBanner(text, cb) {
      const b = document.getElementById('battle-banner');
      b.textContent = text;
      b.classList.remove('hidden');
      this.busy = true;
      setTimeout(() => {
        b.classList.add('hidden');
        this.busy = false;
        if (cb) cb();
      }, 720);
    }

    // ==================== MOVEMENT & RANGE ====================
    computeReachable(unit) {
      const tInfo = BWDL.TROOP_TYPES[unit.troopType];
      const maxMove = tInfo.move;
      const visited = {};
      const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
      visited[`${unit.x},${unit.y}`] = 0;
      const result = [];

      while (queue.length > 0) {
        queue.sort((a, b) => a.cost - b.cost);
        const cur = queue.shift();
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of dirs) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
          const occupant = this.getUnitAt(nx, ny);
          if (occupant && occupant.side !== unit.side) continue;

          const ter = BWDL.TERRAINS[this.grid[ny][nx]];
          const stepCost = ter.cost[unit.troopType] || 1;
          const nextCost = cur.cost + stepCost;
          if (nextCost > maxMove) continue;

          const key = `${nx},${ny}`;
          if (visited[key] === undefined || nextCost < visited[key]) {
            visited[key] = nextCost;
            queue.push({ x: nx, y: ny, cost: nextCost });
            if (!occupant) {
              result.push({ x: nx, y: ny });
            }
          }
        }
      }
      return result;
    }

    computeAttackTargets(unit) {
      const range = BWDL.TROOP_TYPES[unit.troopType].range;
      return this.units
        .filter(u => u.alive && u.side !== unit.side && dist(unit, u) <= range)
        .map(u => ({ x: u.x, y: u.y, unit: u }));
    }

    computeDuelTargets(unit) {
      return this.units
        .filter(u => u.alive && u.side !== unit.side && dist(unit, u) === 1)
        .map(u => ({ x: u.x, y: u.y, unit: u }));
    }

    computeSkillTargets(unit, skill) {
      const targets = [];
      for (const u of this.units) {
        if (!u.alive) continue;
        const d = dist(unit, u);
        if (d > skill.range) continue;
        if (skill.type === 'buff' && u.side === unit.side) {
          targets.push({ x: u.x, y: u.y, unit: u });
        } else if (skill.type !== 'buff' && u.side !== unit.side) {
          targets.push({ x: u.x, y: u.y, unit: u });
        }
      }
      return targets;
    }

    // ==================== PLAYER CONTROLS ====================
    selectUnit(unit) {
      this.selectedUnit = unit;
      this.mode = 'idle';
      this.activeSkill = null;
      this.reachableTiles = [];
      this.targetTiles = [];
      document.getElementById('b-skills-drawer').classList.add('hidden');
      this.updateHUD();
    }

    enterMode(mode) {
      if (!this.selectedUnit || !this.isPlayerTurn() || this.busy) return;
      const u = this.selectedUnit;
      if (u.side !== this.phase || u.acted || u.confused > 0) return;

      this.mode = mode;
      this.reachableTiles = [];
      this.targetTiles = [];
      document.getElementById('b-skills-drawer').classList.add('hidden');

      if (mode === 'move') {
        if (u.moved) {
          this.mode = 'idle';
          this.addFloat(u.x, u.y, '本回合已移动', '#fbbf24');
          this.log(`提示：${u.name}本回合已移动过，可执行攻击、施计或待机。`);
          return;
        }
        this.reachableTiles = this.computeReachable(u);
        if (this.reachableTiles.length === 0) {
          this.mode = 'idle';
          this.addFloat(u.x, u.y, '无可行进格', '#fbbf24');
          this.log(`提示：${u.name}周围地形受阻或被占据，暂无可移动格。`);
          return;
        }
      } else if (mode === 'attack') {
        this.targetTiles = this.computeAttackTargets(u);
        if (this.targetTiles.length === 0) {
          this.addFloat(u.x, u.y, '射程内无敌军', '#fbbf24');
          this.log(`提示：${u.name}当前攻击射程内没有敌军，请先移动靠近。`);
        }
      } else if (mode === 'duel') {
        this.targetTiles = this.computeDuelTargets(u);
        if (this.targetTiles.length === 0) {
          this.addFloat(u.x, u.y, '相邻无敌将', '#fbbf24');
          this.log(`提示：须移动到敌将相邻 1 格内才可发起单挑。`);
        }
      }
      BWDL.sound.click();
    }

    toggleSkillDrawer() {
      if (!this.selectedUnit || !this.isPlayerTurn() || this.busy) return;
      const drawer = document.getElementById('b-skills-drawer');
      if (!drawer.classList.contains('hidden')) {
        drawer.classList.add('hidden');
        return;
      }
      const u = this.selectedUnit;
      const unlocked = BWDL.STRATAGEMS.filter(s => u.intel >= s.minInt);
      drawer.innerHTML = '';
      if (unlocked.length === 0) {
        drawer.innerHTML = '<div class="muted">智力不足 50，尚未习得计谋（可在城池「学问读书」提升智力）。</div>';
      } else {
        unlocked.forEach(skill => {
          const btn = document.createElement('button');
          btn.className = 'skill-btn';
          btn.disabled = u.mp < skill.cost;
          btn.title = skill.desc;
          btn.innerHTML = `<span><strong>${skill.name}</strong> <small class="muted">射程${skill.range}</small></span><span>耗气 ${skill.cost}</span>`;
          btn.addEventListener('click', () => {
            this.mode = 'skill';
            this.activeSkill = skill;
            this.reachableTiles = [];
            this.targetTiles = this.computeSkillTargets(u, skill);
            if (this.targetTiles.length === 0) {
              this.log(`【${skill.name}】射程内没有可用目标。`);
            }
            BWDL.sound.click();
          });
          drawer.appendChild(btn);
        });
      }
      drawer.classList.remove('hidden');
    }

    waitSelectedUnit() {
      if (!this.selectedUnit || !this.isPlayerTurn() || this.busy) return;
      this.selectedUnit.moved = true;
      this.selectedUnit.acted = true;
      this.mode = 'idle';
      this.reachableTiles = [];
      this.targetTiles = [];
      BWDL.sound.click();
      this.updateHUD();
      this.checkAutoEndPhase();
    }

    getCanvasTile(e) {
      const rect = this.canvas.getBoundingClientRect();
      const sx = this.canvas.width / rect.width;
      const sy = this.canvas.height / rect.height;
      const x = Math.floor(((e.clientX - rect.left) * sx) / TILE_W);
      const y = Math.floor(((e.clientY - rect.top) * sy) / TILE_H);
      if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return null;
      return { x, y };
    }

    onCanvasHover(e) {
      const tile = this.getCanvasTile(e);
      this.hoverTile = tile;
      if (!tile) return;
      const ter = BWDL.TERRAINS[this.grid[tile.y][tile.x]];
      const fire = this.fireTiles[`${tile.x},${tile.y}`] ? ' 🔥（烈火燃烧中！）' : '';
      document.getElementById('b-terrain-info').innerHTML =
        `<strong>${ter.name}</strong>（防御 ${ter.def >= 0 ? '+' : ''}${ter.def}%）${fire}<br><span class="muted">${ter.desc}</span>`;
    }

    onCanvasClick(e) {
      if (this.busy || !this.isPlayerTurn()) return;
      const tile = this.getCanvasTile(e);
      if (!tile) return;

      // Executing active mode
      if (this.mode === 'move' && this.selectedUnit) {
        const hit = this.reachableTiles.find(t => t.x === tile.x && t.y === tile.y);
        if (hit) {
          this.moveUnit(this.selectedUnit, tile.x, tile.y);
          return;
        }
        const clickedUnit = this.getUnitAt(tile.x, tile.y);
        if (clickedUnit && clickedUnit !== this.selectedUnit && clickedUnit.side === this.phase && !clickedUnit.acted && clickedUnit.confused === 0) {
          this.selectUnit(clickedUnit);
          if (!clickedUnit.moved) this.enterMode('move');
          return;
        }
        const reason = clickedUnit
          ? (clickedUnit === this.selectedUnit ? '已在当前格，请点蓝色高亮格' : `该格已被${clickedUnit.name}占据`)
          : '超出本回合移动范围，请点蓝色高亮格';
        this.addFloat(tile.x, tile.y, clickedUnit ? '格位被占' : '无法到达', '#fbbf24');
        this.log(`提示：${reason}。`);
        return;
      }

      if (this.mode === 'attack' && this.selectedUnit) {
        const hit = this.targetTiles.find(t => t.x === tile.x && t.y === tile.y);
        if (hit) {
          this.performAttack(this.selectedUnit, hit.unit);
          return;
        }
        const clickedAlly = this.getUnitAt(tile.x, tile.y);
        if (!clickedAlly || clickedAlly.side !== this.phase) {
          this.addFloat(tile.x, tile.y, '非攻击目标', '#fbbf24');
          this.log('提示：请点击红色高亮的敌军目标格，或点击我方部队切换。');
          return;
        }
      }

      if (this.mode === 'skill' && this.selectedUnit && this.activeSkill) {
        const hit = this.targetTiles.find(t => t.x === tile.x && t.y === tile.y);
        if (hit) {
          this.performStratagem(this.selectedUnit, hit.unit, this.activeSkill);
          return;
        }
        const clickedAlly = this.getUnitAt(tile.x, tile.y);
        if (!clickedAlly || clickedAlly.side !== this.phase) {
          this.addFloat(tile.x, tile.y, '非计谋目标', '#fbbf24');
          this.log(`提示：请点击高亮目标格施展【${this.activeSkill.name}】。`);
          return;
        }
      }

      if (this.mode === 'duel' && this.selectedUnit) {
        const hit = this.targetTiles.find(t => t.x === tile.x && t.y === tile.y);
        if (hit) {
          this.startDuel(this.selectedUnit, hit.unit);
          return;
        }
        const clickedAlly = this.getUnitAt(tile.x, tile.y);
        if (!clickedAlly || clickedAlly.side !== this.phase) {
          this.addFloat(tile.x, tile.y, '非单挑目标', '#fbbf24');
          this.log('提示：请点击相邻红色高亮的敌将发起单挑。');
          return;
        }
      }

      // Otherwise select clicked unit
      const clicked = this.getUnitAt(tile.x, tile.y);
      if (clicked) {
        this.selectUnit(clicked);
        // Quick UX: if player's ready unit, immediately show reachable move tiles!
        if (clicked.side === this.phase && !clicked.acted && !clicked.moved && clicked.confused === 0) {
          this.enterMode('move');
        }
      } else {
        this.mode = 'idle';
        this.reachableTiles = [];
        this.targetTiles = [];
      }
    }

    // ==================== COMBAT EXECUTION ====================
    moveUnit(unit, x, y) {
      unit.x = x;
      unit.y = y;
      unit.moved = true;
      this.mode = 'idle';
      this.reachableTiles = [];
      BWDL.sound.click();

      // Check Castle Capture win condition!
      if (unit.side === 'attacker' && this.grid[y][x] === 'castle') {
        this.log(`🚩 ${unit.name}率部突入敌方【主城本阵】！城池易主！`);
        this.spawnParticles(x, y, '#f5c451', 28);
        this.finishBattle('attacker');
        return;
      }

      // Fire tile burn
      if (this.fireTiles[`${x},${y}`]) {
        const burn = Math.min(unit.troops - 1, randInt(90, 160));
        unit.troops -= burn;
        this.addFloat(x, y, `-${burn} 🔥`, '#ff7b3a');
        this.log(`${unit.name}踏入火海，损兵 ${burn}！`);
      }

      this.updateHUD();
    }

    performAttack(attacker, defender, afterAttack = null) {
      const canEngageFormation = dist(attacker, defender) <= 1 && !(defender.confused > 0);
      if (!this.autoBattle && BWDL.formations && canEngageFormation && (this.config.isPlayerAttacker || this.config.isPlayerDefender)) {
        const beforeA = attacker.troops, beforeD = defender.troops;
        this.busy = true; this.mode = 'idle'; this.targetTiles = [];
        const terrain = this.grid[defender.y][defender.x];
        BWDL.formations.start({
          attacker, defender, terrain,
          playerSide: attacker.side === (this.config.isPlayerAttacker ? 'attacker' : 'defender') ? 'attacker' : 'defender',
          cityDefense: terrain === 'castle' ? BWDL.engine.getCity(this.config.targetCityId).def : 0,
          onComplete: result => {
            attacker.troops = result.attackerTroops; defender.troops = result.defenderTroops;
            attacker.moved = true; attacker.acted = true;
            if (result.engaged !== false) attacker.expGained += 28;
            if (attacker.alive && attacker.troops <= 0) this.defeatUnit(attacker, defender);
            if (defender.alive && defender.troops <= 0) this.defeatUnit(defender, attacker);
            this.log(result.engaged === false
              ? `🏳️ ${attacker.name}阵前收兵，双方未发生实质交锋。`
              : `⚔️ 阵战结束：${attacker.name}损失 ${beforeA - attacker.troops}，${defender.name}损失 ${beforeD - defender.troops}。`);
            this.busy = false; this.updateHUD();
            if (this.checkBattleEnd()) return;
            if (afterAttack) { this.busy = true; afterAttack(); }
            else this.checkAutoEndPhase();
          }
        });
        return true;
      }
      const aType = BWDL.TROOP_TYPES[attacker.troopType];
      const dType = BWDL.TROOP_TYPES[defender.troopType];
      const dTer = BWDL.TERRAINS[this.grid[defender.y][defender.x]];

      let counterMod = 1.0;
      let counterText = '';
      if (aType.strongAgainst === defender.troopType) {
        counterMod = 1.28;
        counterText = '（兵种克制！）';
      } else if (dType.strongAgainst === attacker.troopType) {
        counterMod = 0.82;
      }

      const cityDefBonus = (defender.side === 'defender' && this.grid[defender.y][defender.x] === 'castle')
        ? (BWDL.engine.getCity(this.config.targetCityId).def * 0.25)
        : 0;

      const basePower = (attacker.troops * 0.22 + attacker.war * 3.4) * aType.atkMod * counterMod;
      const defenseFactor = Math.max(0.45, 1 - (dTer.def + cityDefBonus) / 145) / dType.defMod;
      const dmg = Math.max(60, Math.round(basePower * defenseFactor * (0.9 + Math.random() * 0.22)));

      defender.troops = Math.max(0, defender.troops - dmg);
      attacker.expGained += 28;
      attacker.moved = true;
      attacker.acted = true;

      BWDL.sound.clash();
      this.spawnParticles(defender.x, defender.y, '#ff4769', 18);
      this.addFloat(defender.x, defender.y, `-${dmg}`, '#ff5c7c');
      this.log(`⚔️ ${attacker.name}攻击${defender.name}${counterText}，斩敌 ${dmg} 人！`);

      if (defender.troops <= 0) {
        this.defeatUnit(defender, attacker);
      } else if (dist(attacker, defender) <= dType.range && defender.confused === 0) {
        // Counter-attack!
        const counterDmg = Math.max(35, Math.round((defender.troops * 0.12 + defender.war * 1.9) * dType.atkMod * 0.65));
        attacker.troops = Math.max(0, attacker.troops - counterDmg);
        this.addFloat(attacker.x, attacker.y, `反击 -${counterDmg}`, '#fbbf24');
        this.log(`↩️ ${defender.name}奋力反击，杀伤 ${counterDmg} 人。`);
        if (attacker.troops <= 0) {
          this.defeatUnit(attacker, defender);
        }
      }

      this.mode = 'idle';
      this.targetTiles = [];
      this.updateHUD();
      if (!this.checkBattleEnd()) {
        this.checkAutoEndPhase();
      }
    }

    performStratagem(caster, target, skill) {
      caster.mp = Math.max(0, caster.mp - skill.cost);
      caster.moved = true;
      caster.acted = true;
      caster.expGained += 36;
      this.mode = 'idle';
      this.targetTiles = [];
      document.getElementById('b-skills-drawer').classList.add('hidden');

      const terId = this.grid[target.y][target.x];
      const intelGap = Math.max(0.65, 1 + (caster.intel - target.intel) / 95);

      if (skill.id === 'inspire') {
        const heal = Math.min(target.maxTroops - target.troops, randInt(160, 280) + Math.floor(caster.intel * 1.6));
        target.troops += Math.max(0, heal);
        target.confused = 0;
        BWDL.sound.magic();
        this.spawnParticles(target.x, target.y, '#34e89e', 20);
        this.addFloat(target.x, target.y, `+${Math.max(0, heal)} 士气`, '#34e89e');
        this.log(`✨ ${caster.name}施展【鼓舞】，${target.name}军心大振，重整兵力 +${Math.max(0, heal)}！`);
      } else if (skill.id === 'confuse') {
        const chance = Math.min(0.92, 0.55 + (caster.intel - target.intel) / 100);
        BWDL.sound.magic();
        if (Math.random() < chance) {
          target.confused = 1;
          this.spawnParticles(target.x, target.y, '#c084fc', 18);
          this.addFloat(target.x, target.y, '混乱!', '#c084fc');
          this.log(`🌀 ${caster.name}施展【疑心】，${target.name}陷入混乱，下回合无法行动！`);
        } else {
          this.addFloat(target.x, target.y, '看破!', '#94a3b8');
          this.log(`${caster.name}施展【疑心】，被${target.name}识破！`);
        }
      } else {
        // Damaging stratagems: fire, water, rock, inferno
        let mult = 1.0;
        let bonusNote = '';
        if (skill.id === 'fire') {
          this.fireTiles[`${target.x},${target.y}`] = 3;
          if (terId === 'forest') { mult = 1.65; bonusNote = '（森林大火连天！）'; }
          BWDL.sound.fire();
        } else if (skill.id === 'water') {
          if (terId === 'water') { mult = 1.65; bonusNote = '（水淹七军！）'; }
          BWDL.sound.magic();
        } else if (skill.id === 'rock') {
          if (terId === 'mountain') { mult = 1.65; bonusNote = '（山崩石裂！）'; }
          BWDL.sound.clash();
        } else if (skill.id === 'inferno') {
          this.fireTiles[`${target.x},${target.y}`] = 3;
          mult = 1.5;
          bonusNote = '（业火焚天！）';
          BWDL.sound.fire();
        }

        const dmg = Math.max(80, Math.round((105 + caster.intel * 1.9) * intelGap * mult));
        target.troops = Math.max(0, target.troops - dmg);
        this.spawnParticles(target.x, target.y, skill.id === 'water' ? '#38e8ff' : '#fb923c', 26);
        this.addFloat(target.x, target.y, `-${dmg} ${skill.name}`, '#fb923c');
        this.log(`🔥 ${caster.name}发动【${skill.name}】${bonusNote}，${target.name}折损 ${dmg} 兵！`);
        if (target.troops <= 0) {
          this.defeatUnit(target, caster);
        }
      }

      this.updateHUD();
      if (!this.checkBattleEnd()) {
        this.checkAutoEndPhase();
      }
    }

    defeatUnit(loser, winner) {
      loser.alive = false;
      loser.troops = 0;
      if (winner) winner.expGained += 55;
      this.spawnParticles(loser.x, loser.y, '#f5c451', 30);
      this.log(`💥 ${loser.name}部队溃败撤出战场！`);

      // Chance to capture enemy general!
      const playerWonUnit = (winner && ((winner.side === 'attacker' && this.config.isPlayerAttacker) ||
        (winner.side === 'defender' && this.config.isPlayerDefender)));
      if (playerWonUnit && Math.random() < 0.42) {
        if (!this.capturedIds.includes(loser.id)) {
          this.capturedIds.push(loser.id);
          this.log(`⛓️ 生擒敌将【${loser.name}】！战后可选择登用或释放！`);
        }
      }
    }

    // ==================== DUEL (一骑讨ち) SYSTEM ====================
    startDuel(playerUnit, enemyUnit, onResolved = null) {
      this.mode = 'idle';
      this.targetTiles = [];
      this.busy = true;
      BWDL.sound.duelFanfare();

      const pGen = BWDL.engine.getGeneral(playerUnit.id);
      const eGen = BWDL.engine.getGeneral(enemyUnit.id);
      const pTr = pGen && pGen.treasureId ? BWDL.engine.getTreasure(pGen.treasureId) : null;
      const eTr = eGen && eGen.treasureId ? BWDL.engine.getTreasure(eGen.treasureId) : null;

      this.duelState = {
        onResolved,
        pUnit: playerUnit,
        eUnit: enemyUnit,
        pHp: 100,
        eHp: 100,
        pRage: 25,
        eRage: 25,
        round: 1,
        over: false
      };

      document.getElementById('duel-p-avatar').textContent = playerUnit.name[0];
      document.getElementById('duel-p-name').textContent = playerUnit.name;
      document.getElementById('duel-p-meta').textContent = `武力 ${playerUnit.war}${pTr ? ` · ${pTr.name}` : ''}`;

      document.getElementById('duel-e-avatar').textContent = enemyUnit.name[0];
      document.getElementById('duel-e-name').textContent = enemyUnit.name;
      document.getElementById('duel-e-meta').textContent = `武力 ${enemyUnit.war}${eTr ? ` · ${eTr.name}` : ''}`;

      document.getElementById('duel-clash-fx').textContent = 'VS';
      document.getElementById('duel-narration').textContent = `${playerUnit.name}拍马出阵喝道：「${enemyUnit.name}，可敢与我大战三百回合！」`;
      document.getElementById('btn-duel-ult').innerHTML = `🔥 ${playerUnit.ult}<small>斗气100%释放</small>`;

      this.updateDuelUI();
      document.getElementById('duel-overlay').classList.remove('hidden');
    }

    updateDuelUI() {
      const d = this.duelState;
      document.getElementById('duel-round').textContent = `第 ${d.round} 合`;
      document.getElementById('duel-p-hp').textContent = `${Math.max(0, d.pHp)}/100`;
      document.getElementById('duel-e-hp').textContent = `${Math.max(0, d.eHp)}/100`;
      document.getElementById('duel-p-hp-bar').style.width = `${Math.max(0, d.pHp)}%`;
      document.getElementById('duel-e-hp-bar').style.width = `${Math.max(0, d.eHp)}%`;

      document.getElementById('duel-p-rage').textContent = `${Math.min(100, d.pRage)}%`;
      document.getElementById('duel-e-rage').textContent = `${Math.min(100, d.eRage)}%`;
      document.getElementById('duel-p-rage-bar').style.width = `${Math.min(100, d.pRage)}%`;
      document.getElementById('duel-e-rage-bar').style.width = `${Math.min(100, d.eRage)}%`;

      document.getElementById('btn-duel-ult').disabled = d.over || d.pRage < 100;
      document.querySelectorAll('.duel-btn').forEach(btn => {
        if (btn.id !== 'btn-duel-ult') btn.disabled = d.over;
      });
    }

    handleDuelMove(pMove) {
      const d = this.duelState;
      if (!d || d.over) return;
      if (!['heavy', 'quick', 'guard', 'ult'].includes(pMove) || (pMove === 'ult' && d.pRage < 100)) return;

      const moves = ['heavy', 'quick', 'guard'];
      let eMove = (d.eRage >= 100 && Math.random() < 0.7) ? 'ult' : moves[randInt(0, 2)];

      const moveNames = { heavy: '猛攻', quick: '快斩', guard: '格挡', ult: '必杀技' };
      const pBase = 14 + d.pUnit.war * 0.22;
      const eBase = 14 + d.eUnit.war * 0.22;

      let pDmg = 0;
      let eDmg = 0;
      let clashText = '激斗!';
      let note = '';

      if (pMove === 'ult') {
        d.pRage = 0;
        pDmg = Math.round(pBase * 1.85);
        eDmg = eMove === 'ult' ? Math.round(eBase * 1.4) : Math.round(eBase * 0.35);
        if (eMove === 'ult') d.eRage = 0;
        clashText = '绝杀!!';
        note = `${d.pUnit.name}怒吼使出绝技【${d.pUnit.ult}】，剑气纵横直击对手（造成 ${pDmg} 伤）！`;
        BWDL.sound.warStart();
      } else if (eMove === 'ult') {
        d.eRage = 0;
        eDmg = pMove === 'guard' ? Math.round(eBase * 0.95) : Math.round(eBase * 1.7);
        pDmg = Math.round(pBase * 0.35);
        d.pRage = Math.min(100, d.pRage + 35);
        clashText = '危急!';
        note = `${d.eUnit.name}爆发绝技【${d.eUnit.ult}】！${pMove === 'guard' ? '幸得架盾格挡减伤！' : ''}（我方受 ${eDmg} 伤）`;
        BWDL.sound.clash();
      } else {
        // Rock-paper-scissors: heavy > guard > quick > heavy
        const pWins = (pMove === 'heavy' && eMove === 'guard') ||
                      (pMove === 'guard' && eMove === 'quick') ||
                      (pMove === 'quick' && eMove === 'heavy');
        const eWins = (eMove === 'heavy' && pMove === 'guard') ||
                      (eMove === 'guard' && pMove === 'quick') ||
                      (eMove === 'quick' && pMove === 'heavy');

        BWDL.sound.clash();
        if (pWins) {
          pDmg = Math.round(pBase * 1.25);
          eDmg = Math.round(eBase * 0.35);
          d.pRage = Math.min(100, d.pRage + 32);
          d.eRage = Math.min(100, d.eRage + 25);
          clashText = '压制!';
          note = `我方【${moveNames[pMove]}】完美克制敌方【${moveNames[eMove]}】！重创对手 ${pDmg} 点体力！`;
        } else if (eWins) {
          eDmg = Math.round(eBase * 1.2);
          pDmg = Math.round(pBase * 0.35);
          d.pRage = Math.min(100, d.pRage + 35);
          d.eRage = Math.min(100, d.eRage + 25);
          clashText = '受创!';
          note = `敌方【${moveNames[eMove]}】识破我方【${moveNames[pMove]}】，反手刺中（受 ${eDmg} 伤）！`;
        } else {
          pDmg = Math.round(pBase * 0.72);
          eDmg = Math.round(eBase * 0.72);
          d.pRage = Math.min(100, d.pRage + 28);
          d.eRage = Math.min(100, d.eRage + 28);
          clashText = '平分秋色';
          note = `双将同出【${moveNames[pMove]}】，金铁交鸣火花四溅（敌 -${pDmg} / 我 -${eDmg}）！`;
        }
      }

      d.eHp = Math.max(0, d.eHp - pDmg);
      d.pHp = Math.max(0, d.pHp - eDmg);
      d.round += 1;

      // Shake visual feedback
      const leftCard = document.getElementById('duel-left-card');
      const rightCard = document.getElementById('duel-right-card');
      leftCard.classList.remove('hit-shake');
      rightCard.classList.remove('hit-shake');
      void leftCard.offsetWidth;
      if (eDmg > 0) leftCard.classList.add('hit-shake');
      if (pDmg > 0) rightCard.classList.add('hit-shake');

      document.getElementById('duel-clash-fx').textContent = clashText;
      document.getElementById('duel-narration').textContent = note;

      if (d.eHp <= 0 || d.pHp <= 0) {
        d.over = true;
        this.updateDuelUI();
        const draw = d.eHp <= 0 && d.pHp <= 0;
        const playerWon = d.eHp <= 0 && !draw;
        document.getElementById('duel-clash-fx').textContent = draw ? '两败俱伤' : playerWon ? '大胜!!' : '惜败...';
        document.getElementById('duel-narration').textContent = draw
          ? `双方同时力竭，各自负伤退回本阵，均折损部分兵力。`
          : playerWon
          ? `🎉 ${d.pUnit.name}一击将${d.eUnit.name}挑落马下！敌军士气崩盘，直接溃败！`
          : `💔 ${d.pUnit.name}力战不敌，拨马撤回本阵，折损部分兵力……`;

        if (draw) BWDL.sound.clash();
        else if (playerWon) BWDL.sound.victory();
        else BWDL.sound.defeat();

        setTimeout(() => {
          document.getElementById('duel-overlay').classList.add('hidden');
          d.pUnit.moved = true;
          d.pUnit.acted = true;
          if (draw) {
            d.pUnit.troops = Math.max(1, Math.floor(d.pUnit.troops * 0.6));
            d.eUnit.troops = Math.max(1, Math.floor(d.eUnit.troops * 0.6));
            d.eUnit.moved = true;
            d.eUnit.acted = true;
            // The inactive side has not received its turn yet. Preserve the
            // injury across the next phase reset (also works when defending).
            for (const unit of [d.pUnit, d.eUnit]) {
              if (unit.side !== this.phase) unit.skipNextTurn = true;
            }
            this.log(`⚡ 单挑平局！${d.pUnit.name}与${d.eUnit.name}两败俱伤，双方各损四成兵力。`);
          } else if (playerWon) {
            d.pUnit.expGained += 80;
            if (!this.capturedIds.includes(d.eUnit.id)) {
              this.capturedIds.push(d.eUnit.id);
            }
            this.defeatUnit(d.eUnit, d.pUnit);
            this.log(`⚡ 单挑大胜！${d.pUnit.name}阵斩/生擒${d.eUnit.name}，三军欢呼！`);
          } else {
            d.pUnit.troops = Math.max(1, Math.floor(d.pUnit.troops * 0.6));
            this.log(`⚡ 单挑落败！${d.pUnit.name}负伤退回本队。`);
          }
          this.busy = !!d.onResolved;
          this.updateHUD();
          if (d.onResolved) { d.onResolved(); return; }
          if (!this.checkBattleEnd()) {
            this.checkAutoEndPhase();
          }
        }, 1500);
      } else {
        this.updateDuelUI();
      }
    }

    // ==================== PHASE & AI TURN ====================
    checkAutoEndPhase() {
      if (!this.isPlayerTurn() || this.busy) return;
      const remaining = this.units.filter(u => u.alive && u.side === this.phase && !u.acted && u.confused === 0);
      if (remaining.length === 0) {
        if (!this.autoBattle) {
          const notice = `${this.day}-${this.phase}`;
          if (this.phaseNotice !== notice) this.log('我军行动完毕，请点击「结束回合」继续。');
          this.phaseNotice = notice;
          return;
        }
        setTimeout(() => {
          if (this.active && !this.busy && this.isPlayerTurn()) this.endPhase();
        }, 350);
      }
    }

    endPhase() {
      // Tick fire tiles & food consumption when defender ends
      if (this.phase === 'defender') {
        this.day += 1;
        // Consume battle food
        const atkTroops = this.getSideTroops('attacker');
        const defTroops = this.getSideTroops('defender');
        this.config.attackerFood = Math.max(0, this.config.attackerFood - Math.ceil(atkTroops * 0.015));
        this.config.defenderFood = Math.max(0, this.config.defenderFood - Math.ceil(defTroops * 0.012));

        // Decay fire tiles
        Object.keys(this.fireTiles).forEach(k => {
          this.fireTiles[k] -= 1;
          if (this.fireTiles[k] <= 0) delete this.fireTiles[k];
        });

        // Camp healing
        this.units.forEach(u => {
          if (!u.alive) return;
          if (this.grid[u.y][u.x] === 'camp' || this.grid[u.y][u.x] === 'castle') {
            u.mp = Math.min(u.maxMp, u.mp + 6);
          }
        });

        if (this.day > this.maxDays) {
          this.log('⏳ 大战已历三十昼夜，攻方久攻不下被迫退兵！');
          this.finishBattle('defender');
          return;
        }
        if (this.config.attackerFood <= 0) {
          this.log('🌾 攻方粮草耗尽，军心涣散，被迫退兵！');
          this.finishBattle('defender');
          return;
        }
        if (this.config.defenderFood <= 0) {
          this.log('🌾 守城粮草断绝，守军开城请降！');
          this.finishBattle('attacker');
          return;
        }
      }

      this.phase = this.phase === 'attacker' ? 'defender' : 'attacker';
      this.units.forEach(u => {
        if (u.side === this.phase) {
          u.moved = false;
          u.acted = false;
          if (u.confused > 0) {
            u.confused -= 1;
            u.acted = true;
            u.moved = true;
          }
          if (u.skipNextTurn) {
            u.skipNextTurn = false;
            u.acted = true;
            u.moved = true;
            this.log(`🩹 ${u.name}单挑负伤，本回合休整。`);
          }
        }
      });

      this.selectedUnit = null;
      this.mode = 'idle';
      this.reachableTiles = [];
      this.targetTiles = [];
      this.updateHUD();

      const label = this.isPlayerTurn() ? '我军回合' : '敌军回合';
      this.showBanner(label, () => {
        if (!this.isPlayerTurn() || this.autoBattle) {
          this.runAITurn();
        } else {
          const next = this.units.find(u => u.alive && u.side === this.phase && !u.acted);
          if (next) {
            this.selectUnit(next);
            if (!next.moved && next.confused === 0) this.enterMode('move');
          }
        }
      });
    }

    runAITurn() {
      if (!this.active) return;
      this.busy = true;
      const actors = this.units.filter(u => u.alive && u.side === this.phase && !u.acted && u.confused === 0);

      let idx = 0;
      const step = () => {
        if (!this.active) return;
        if (idx >= actors.length) {
          this.busy = false;
          this.endPhase();
          return;
        }
        const u = actors[idx++];
        if (!u.alive || u.acted) {
          step();
          return;
        }

        const enemies = this.units.filter(e => e.alive && e.side !== u.side);
        if (enemies.length === 0) {
          this.busy = false;
          this.checkBattleEnd();
          return;
        }

        // Goal tile: attacker aims for castle (10,4) or nearest enemy; defender guards around castle or attacks nearest enemy
        const reachable = this.computeReachable(u);
        reachable.push({ x: u.x, y: u.y });

        let bestTile = { x: u.x, y: u.y };
        let bestScore = -9999;

        for (const tile of reachable) {
          let score = 0;
          if (u.side === 'attacker' && this.grid[tile.y][tile.x] === 'castle') {
            score += 5000;
          }
          // Distance to nearest enemy
          const minEnemyDist = Math.min(...enemies.map(e => Math.abs(e.x - tile.x) + Math.abs(e.y - tile.y)));
          const prefRange = BWDL.TROOP_TYPES[u.troopType].range;
          if (minEnemyDist === prefRange) score += 120;
          else score -= Math.abs(minEnemyDist - prefRange) * 18;

          if (u.side === 'attacker') {
            score -= (Math.abs(tile.x - 10) + Math.abs(tile.y - 4)) * 9;
          }
          if (this.fireTiles[`${tile.x},${tile.y}`]) score -= 80;
          score += BWDL.TERRAINS[this.grid[tile.y][tile.x]].def * 0.6;

          if (score > bestScore) {
            bestScore = score;
            bestTile = tile;
          }
        }

        if (bestTile.x !== u.x || bestTile.y !== u.y) {
          this.moveUnit(u, bestTile.x, bestTile.y);
          if (!this.active) return;
        }

        // Try stratagem if high intel
        const skills = BWDL.STRATAGEMS.filter(s => u.intel >= s.minInt && u.mp >= s.cost && s.type === 'attack');
        let acted = false;
        if (skills.length > 0 && Math.random() < 0.45) {
          const sk = skills[skills.length - 1];
          const sTargets = this.computeSkillTargets(u, sk);
          if (sTargets.length > 0) {
            this.performStratagem(u, sTargets[0].unit, sk);
            acted = true;
          }
        }

        if (!acted) {
          const aTargets = this.computeAttackTargets(u);
          if (aTargets.length > 0) {
            aTargets.sort((a, b) => a.unit.troops - b.unit.troops);
            if (this.performAttack(u, aTargets[0].unit, () => setTimeout(step, 340))) return;
          } else {
            u.acted = true;
          }
        }

        if (!this.active) return;
        setTimeout(step, 340);
      };

      setTimeout(step, 260);
    }

    handleRetreat() {
      const winner = this.config.isPlayerAttacker ? 'defender' : 'attacker';
      this.log('🏳️ 鸣金收兵，撤出战场！');
      this.finishBattle(winner);
    }

    getSideTroops(side) {
      return this.units.filter(u => u.alive && u.side === side).reduce((s, u) => s + u.troops, 0);
    }

    checkBattleEnd() {
      const atkAlive = this.units.some(u => u.alive && u.side === 'attacker');
      const defAlive = this.units.some(u => u.alive && u.side === 'defender');
      if (!defAlive) {
        this.finishBattle('attacker');
        return true;
      }
      if (!atkAlive) {
        this.finishBattle('defender');
        return true;
      }
      return false;
    }

    finishBattle(winner) {
      if (!this.active) return;
      this.active = false;
      this.busy = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);

      const playerWon = (winner === 'attacker' && this.config.isPlayerAttacker) ||
                        (winner === 'defender' && this.config.isPlayerDefender);
      if (playerWon) BWDL.sound.victory();
      else BWDL.sound.defeat();

      const result = {
        winner,
        playerWon,
        targetCityId: this.config.targetCityId,
        fromCityId: this.config.fromCityId,
        attackerFactionId: this.config.attackerFactionId,
        defenderFactionId: this.config.defenderFactionId,
        attackerStats: this.units.filter(u => u.side === 'attacker').map(u => ({ id: u.id, troops: u.troops, expGained: u.expGained + (winner === 'attacker' ? 45 : 20) })),
        defenderStats: this.units.filter(u => u.side === 'defender').map(u => ({ id: u.id, troops: u.troops, expGained: u.expGained + (winner === 'defender' ? 45 : 20) })),
        remainingAttackerFood: this.config.attackerFood,
        remainingDefenderFood: this.config.defenderFood,
        capturedGeneralIds: playerWon ? this.capturedIds : []
      };

      setTimeout(() => {
        document.getElementById('battle-overlay').classList.add('hidden');
        if (this.onComplete) this.onComplete(result);
      }, 650);
    }

    // ==================== HUD & RENDER LOOP ====================
    updateHUD() {
      document.getElementById('battle-day').textContent = `第 ${this.day} / ${this.maxDays} 天`;
      document.getElementById('b-atk-troops').textContent = this.getSideTroops('attacker');
      document.getElementById('b-def-troops').textContent = this.getSideTroops('defender');
      document.getElementById('b-atk-food').textContent = this.config.attackerFood;
      document.getElementById('b-def-food').textContent = this.config.defenderFood;

      const infoEl = document.getElementById('b-unit-info');
      const u = this.selectedUnit;
      const canControl = u && u.alive && this.isPlayerTurn() && u.side === this.phase && !u.acted && u.confused === 0;

      if (!u || !u.alive) {
        infoEl.innerHTML = '<p class="muted">点击战场上的部队查看情报或下达指令。</p>';
      } else {
        const tType = BWDL.TROOP_TYPES[u.troopType];
        const status = u.confused > 0 ? '🌀混乱' : u.acted ? '已待机' : '可行动';
        infoEl.innerHTML = `
          <div><strong style="color:${u.color};font-size:15px;">${u.name}</strong> · ${tType.icon}${tType.name} <span class="gen-lv">${status}</span></div>
          <div>兵力：<strong>${u.troops}</strong> / ${u.maxTroops} · 气力：<strong>${u.mp}</strong>/${u.maxMp}</div>
          <div>武力 <strong>${u.war}</strong> · 智力 <strong>${u.intel}</strong> · 射程 <strong>${tType.range}</strong> · 移动 <strong>${tType.move}</strong></div>
        `;
      }

      document.getElementById('b-act-move').disabled = !(canControl && !u.moved);
      document.getElementById('b-act-attack').disabled = !(canControl && this.computeAttackTargets(u).length > 0);
      document.getElementById('b-act-skill').disabled = !canControl;
      document.getElementById('b-act-duel').disabled = !(canControl && this.computeDuelTargets(u).length > 0);
      document.getElementById('b-act-wait').disabled = !canControl;
    }

    addFloat(gx, gy, text, color) {
      this.floatingTexts.push({
        x: gx * TILE_W + TILE_W / 2,
        y: gy * TILE_H + 16,
        text,
        color,
        life: 55
      });
    }

    spawnParticles(gx, gy, color, count) {
      const cx = gx * TILE_W + TILE_W / 2;
      const cy = gy * TILE_H + TILE_H / 2;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1 + Math.random() * 3.4;
        this.particles.push({
          x: cx, y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color,
          size: 2 + Math.random() * 3.2,
          life: 26 + Math.random() * 18
        });
      }
    }

    startLoop() {
      const tick = () => {
        if (!this.active) return;
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    render() {
      const ctx = this.ctx;
      const now = performance.now() / 1000;
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      // 1. Draw Terrain Grid
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const ter = BWDL.TERRAINS[this.grid[y][x]];
          const px = x * TILE_W;
          const py = y * TILE_H;

          ctx.fillStyle = ter.color;
          ctx.fillRect(px, py, TILE_W, TILE_H);

          // Subtle terrain icons
          ctx.fillStyle = ter.accent;
          if (ter.id === 'forest') {
            ctx.beginPath();
            ctx.arc(px + 22, py + 24, 10, 0, Math.PI * 2);
            ctx.arc(px + 44, py + 38, 12, 0, Math.PI * 2);
            ctx.fill();
          } else if (ter.id === 'mountain') {
            ctx.beginPath();
            ctx.moveTo(px + 14, py + 50);
            ctx.lineTo(px + 35, py + 14);
            ctx.lineTo(px + 56, py + 50);
            ctx.closePath();
            ctx.fill();
          } else if (ter.id === 'water') {
            ctx.strokeStyle = 'rgba(56, 232, 255, 0.25)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(px + 10, py + 26 + Math.sin(now * 2 + x) * 2);
            ctx.quadraticCurveTo(px + 35, py + 18, px + 60, py + 26);
            ctx.stroke();
          } else if (ter.id === 'castle') {
            ctx.fillStyle = 'rgba(245, 196, 81, 0.24)';
            ctx.fillRect(px + 10, py + 10, TILE_W - 20, TILE_H - 20);
            ctx.strokeStyle = '#f5c451';
            ctx.lineWidth = 2;
            ctx.strokeRect(px + 10, py + 10, TILE_W - 20, TILE_H - 20);
            ctx.fillStyle = '#f5c451';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('主城', px + TILE_W / 2, py + TILE_H - 13);
          } else if (ter.id === 'camp') {
            ctx.strokeStyle = 'rgba(245, 196, 81, 0.45)';
            ctx.strokeRect(px + 14, py + 14, TILE_W - 28, TILE_H - 28);
          }

          // Fire overlay
          if (this.fireTiles[`${x},${y}`]) {
            ctx.fillStyle = `rgba(255, 100, 30, ${0.26 + Math.sin(now * 8 + x) * 0.1})`;
            ctx.fillRect(px + 2, py + 2, TILE_W - 4, TILE_H - 4);
            ctx.font = '18px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('🔥', px + TILE_W - 14, py + 20);
          }

          // Grid lines
          ctx.strokeStyle = 'rgba(110, 160, 255, 0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px, py, TILE_W, TILE_H);
        }
      }

      // 2. Reachable Move Tiles
      for (const t of this.reachableTiles) {
        ctx.fillStyle = 'rgba(56, 232, 255, 0.22)';
        ctx.fillRect(t.x * TILE_W + 2, t.y * TILE_H + 2, TILE_W - 4, TILE_H - 4);
        ctx.strokeStyle = '#38e8ff';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(t.x * TILE_W + 2, t.y * TILE_H + 2, TILE_W - 4, TILE_H - 4);
      }

      // 3. Attack / Skill / Duel Target Tiles
      for (const t of this.targetTiles) {
        const col = this.mode === 'skill' ? '#c084fc' : this.mode === 'duel' ? '#f5c451' : '#ff4769';
        ctx.fillStyle = this.mode === 'skill' ? 'rgba(192, 132, 252, 0.28)' : 'rgba(255, 71, 105, 0.28)';
        ctx.fillRect(t.x * TILE_W + 2, t.y * TILE_H + 2, TILE_W - 4, TILE_H - 4);
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.strokeRect(t.x * TILE_W + 2, t.y * TILE_H + 2, TILE_W - 4, TILE_H - 4);
      }

      // 4. Hover Highlight
      if (this.hoverTile) {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(this.hoverTile.x * TILE_W + 1, this.hoverTile.y * TILE_H + 1, TILE_W - 2, TILE_H - 2);
      }

      // 5. Draw Units
      for (const u of this.units) {
        if (!u.alive) continue;
        const cx = u.x * TILE_W + TILE_W / 2;
        const cy = u.y * TILE_H + TILE_H / 2 - 4;
        const isSel = this.selectedUnit && this.selectedUnit.id === u.id;

        if (isSel) {
          ctx.beginPath();
          ctx.arc(cx, cy, 24 + Math.sin(now * 6) * 2, 0, Math.PI * 2);
          ctx.strokeStyle = '#f5c451';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        // Unit token circle
        ctx.save();
        if (u.acted && u.side === this.phase) ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(cx, cy, 20, 0, Math.PI * 2);
        ctx.fillStyle = '#0c1528';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = u.color;
        ctx.stroke();

        // Name & troop icon
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(u.name.slice(0, 3), cx, cy + 4);

        const tIcon = BWDL.TROOP_TYPES[u.troopType].icon;
        ctx.font = '11px sans-serif';
        ctx.fillText(tIcon, cx + 18, cy - 11);

        if (u.confused > 0) {
          ctx.fillText('🌀', cx - 18, cy - 11);
        }

        // HP/Troop bar below token
        const barW = 48;
        const pct = Math.max(0, Math.min(1, u.troops / Math.max(1, u.startTroops)));
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(cx - barW / 2, cy + 21, barW, 6);
        ctx.fillStyle = u.side === 'attacker' ? '#34e89e' : '#ff4769';
        ctx.fillRect(cx - barW / 2, cy + 21, barW * pct, 6);

        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 9.5px sans-serif';
        ctx.fillText(u.troops, cx, cy + 36);
        ctx.restore();
      }

      // 6. Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 1;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life / 40);
        ctx.fillRect(p.x, p.y, p.size, p.size);
        ctx.globalAlpha = 1;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      // 7. Floating Combat Text
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y -= 0.7;
        ft.life -= 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.life / 55);
        ctx.font = 'bold 14px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 3;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }
  }

  BWDL.battle = new TacticalBattle();
})(window);
