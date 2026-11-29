(function (global) {
  const BWDL = (global.BWDL = global.BWDL || {});

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  }

  class GameUI {
    constructor() {
      this.selectedFaction = 'liubei';
      this.toastTimer = null;
    }

    init() {
      this.renderTitleScreen();
      this.bindGlobalEvents();
    }

    // ==================== TITLE SCREEN ====================
    renderTitleScreen() {
      const grid = document.getElementById('faction-grid');
      grid.innerHTML = '';

      const playable = BWDL.FACTIONS.filter(f => f.playable);
      playable.forEach(fac => {
        const cities = BWDL.CITIES.filter(c => c.owner === fac.id).map(c => c.name);
        const gens = BWDL.GENERALS.filter(g => g.faction === fac.id).map(g => g.name);

        const card = document.createElement('div');
        card.className = 'faction-card' + (this.selectedFaction === fac.id ? ' selected' : '');
        card.style.setProperty('--f-color', fac.color);
        card.innerHTML = `
          <div class="fc-top">
            <span class="fc-name"><span class="dot" style="background:${fac.color};box-shadow:0 0 8px ${fac.color}"></span>${fac.name} <small class="muted">${fac.title}</small></span>
            <span class="fc-diff" title="推荐挑战难度">${fac.difficulty}</span>
          </div>
          <div class="fc-cities">初始城池：${cities.join('、')}</div>
          <div class="fc-gens">麾下名将：${gens.join('、')}</div>
        `;
        card.addEventListener('click', () => {
          this.selectedFaction = fac.id;
          BWDL.sound.click();
          this.renderTitleScreen();
        });
        grid.appendChild(card);
      });

      const chosen = BWDL.FACTIONS.find(f => f.id === this.selectedFaction);
      if (chosen) {
        document.getElementById('selected-faction-preview').innerHTML =
          `<strong>【${chosen.name} · ${chosen.title}】</strong>${chosen.motto}<br><span>${chosen.desc}</span>`;
        document.getElementById('btn-start-game').disabled = false;
      }

      const contBtn = document.getElementById('btn-continue-save');
      if (BWDL.engine.hasSave()) {
        contBtn.classList.remove('hidden');
      } else {
        contBtn.classList.add('hidden');
      }
    }

    bindGlobalEvents() {
      document.getElementById('btn-start-game').addEventListener('click', () => {
        BWDL.sound.warStart();
        BWDL.engine.newGame(this.selectedFaction);
        this.enterGameScreen();
      });

      document.getElementById('btn-continue-save').addEventListener('click', () => {
        if (BWDL.engine.loadGame()) {
          BWDL.sound.turnEnd();
          this.enterGameScreen();
          this.showToast('已读取上次征程存档！');
        }
      });

      document.getElementById('btn-how-to-play').addEventListener('click', () => this.showHelpModal());
      document.getElementById('btn-help-ingame').addEventListener('click', () => this.showHelpModal());

      document.getElementById('btn-audio-toggle').addEventListener('click', e => {
        const on = BWDL.sound.toggle();
        e.currentTarget.textContent = on ? '🔊' : '🔇';
      });

      document.getElementById('btn-save-game').addEventListener('click', () => {
        if (BWDL.engine.saveGame()) {
          BWDL.sound.coin();
          this.showToast('💾 战局进度已保存至本地浏览器！');
        }
      });

      document.getElementById('btn-end-turn').addEventListener('click', () => {
        BWDL.sound.turnEnd();
        BWDL.engine.endTurn(defenseConfig => {
          this.renderAll();
          this.showDefenseModal(defenseConfig);
        });
        this.renderAll();
        this.checkGameOverModal();
      });

      // Command tabs
      document.querySelectorAll('.cmd-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          document.querySelectorAll('.cmd-tab').forEach(t => t.classList.remove('active'));
          document.querySelectorAll('.cmd-pane').forEach(p => p.classList.remove('active'));
          tab.classList.add('active');
          document.getElementById(`pane-${tab.dataset.tab}`).classList.add('active');
          BWDL.sound.click();
        });
      });

      // Command buttons
      document.querySelectorAll('.cmd-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.handleCommand(btn.dataset.action);
        });
      });

      // Modal close
      document.getElementById('modal-close').addEventListener('click', () => this.closeModal());
      document.getElementById('modal-overlay').addEventListener('click', e => {
        if (e.target.id === 'modal-overlay') this.closeModal();
      });
    }

    enterGameScreen() {
      document.getElementById('title-screen').classList.remove('active');
      document.getElementById('game-screen').classList.add('active');
      this.renderAll();
      if (BWDL.engine.state.pendingDefense) this.showDefenseModal(BWDL.engine.state.pendingDefense);
    }

    // ==================== RENDER ALL ====================
    renderAll() {
      this.renderTopBar();
      this.renderMap();
      this.renderSidePanel();
      this.renderChronicle();
    }

    renderTopBar() {
      const st = BWDL.engine.state;
      const fac = BWDL.engine.getFaction(st.playerFactionId);
      const myCities = BWDL.engine.getFactionCities(st.playerFactionId);
      const totalCities = Object.keys(st.cities).length;

      document.getElementById('hud-lord-name').textContent = `${fac.name}军`;
      const dot = document.getElementById('hud-lord-dot');
      dot.style.background = fac.color;
      dot.style.color = fac.color;

      document.getElementById('hud-date').textContent = `${st.year}年 ${st.month}月`;
      document.getElementById('hud-season').textContent = BWDL.engine.getSeason();
      document.getElementById('hud-orders').textContent = `${st.ordersLeft} / ${st.maxOrders}`;

      document.getElementById('hud-cities').textContent = myCities.length;
      document.getElementById('hud-total-cities').textContent = totalCities;
      document.getElementById('hud-troops').textContent = myCities.reduce((s, c) => s + BWDL.engine.getCityTroops(c.id), 0);
      document.getElementById('hud-gold').textContent = myCities.reduce((s, c) => s + c.gold, 0);
      document.getElementById('hud-food').textContent = myCities.reduce((s, c) => s + c.food, 0);
      document.getElementById('hud-rice-price').textContent = `${st.ricePrice}金/百粮`;
    }

    renderMap() {
      const svg = document.getElementById('china-map');
      svg.innerHTML = '';
      const st = BWDL.engine.state;
      const selCity = BWDL.engine.getCity(st.selectedCityId);

      // Defs for neon glow
      const defs = svgEl('defs');
      defs.innerHTML = `
        <filter id="neon-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <linearGradient id="land-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#13223e" stop-opacity="0.88" />
          <stop offset="100%" stop-color="#0b1428" stop-opacity="0.92" />
        </linearGradient>
      `;
      svg.appendChild(defs);

      // Stylized Ancient China landmass silhouette
      const continent = svgEl('path', {
        d: 'M 90 160 Q 260 70 450 70 Q 690 40 940 65 Q 975 180 950 300 Q 980 440 950 550 Q 800 620 660 625 Q 450 650 110 610 Q 65 520 95 400 Q 80 270 90 160 Z',
        fill: 'url(#land-grad)',
        stroke: 'rgba(56, 232, 255, 0.22)',
        'stroke-width': '2'
      });
      svg.appendChild(continent);

      // Stylized Yellow River & Yangtze River
      const yellowRiver = svgEl('path', {
        d: 'M 175 245 Q 290 250 385 268 Q 500 282 610 255 Q 715 242 840 225',
        fill: 'none',
        stroke: 'rgba(245, 196, 81, 0.16)',
        'stroke-width': '5',
        'stroke-linecap': 'round'
      });
      const yangtzeRiver = svgEl('path', {
        d: 'M 210 520 Q 350 535 480 485 Q 615 462 745 456 Q 825 454 888 446',
        fill: 'none',
        stroke: 'rgba(56, 232, 255, 0.2)',
        'stroke-width': '6',
        'stroke-linecap': 'round'
      });
      svg.appendChild(yellowRiver);
      svg.appendChild(yangtzeRiver);

      // Subtle region watermarks
      const regions = [
        { x: 200, y: 180, text: '西凉' },
        { x: 470, y: 245, text: '中原' },
        { x: 790, y: 155, text: '河北' },
        { x: 240, y: 455, text: '益州' },
        { x: 525, y: 482, text: '荆襄' },
        { x: 810, y: 535, text: '江东' }
      ];
      regions.forEach(r => {
        const t = svgEl('text', {
          x: r.x, y: r.y,
          fill: 'rgba(142, 161, 199, 0.11)',
          'font-size': '28',
          'font-weight': '900',
          'letter-spacing': '8'
        });
        t.textContent = r.text;
        svg.appendChild(t);
      });

      // Draw Roads (deduplicated)
      const drawnEdges = new Set();
      Object.values(st.cities).forEach(city => {
        city.neighbors.forEach(nid => {
          const key = [city.id, nid].sort().join('--');
          if (drawnEdges.has(key)) return;
          drawnEdges.add(key);
          const other = st.cities[nid];
          if (!other) return;

          let cls = 'road-line';
          if (selCity && selCity.owner === st.playerFactionId && (city.id === selCity.id || other.id === selCity.id)) {
            const target = city.id === selCity.id ? other : city;
            cls += target.owner === st.playerFactionId ? ' reachable-ally' : ' reachable-attack';
          }

          svg.appendChild(svgEl('line', {
            x1: city.x, y1: city.y,
            x2: other.x, y2: other.y,
            class: cls
          }));
        });
      });

      // Draw City Nodes
      Object.values(st.cities).forEach(city => {
        const fac = BWDL.engine.getFaction(city.owner);
        const troops = BWDL.engine.getCityTroops(city.id);
        const genCount = BWDL.engine.getCityGenerals(city.id).length;
        const isSel = city.id === st.selectedCityId;

        const g = svgEl('g', {
          class: 'city-node',
          transform: `translate(${city.x}, ${city.y})`
        });

        // Territory soft aura
        g.appendChild(svgEl('circle', {
          r: 28,
          fill: fac.color,
          opacity: city.owner ? '0.12' : '0.05'
        }));

        if (isSel) {
          g.appendChild(svgEl('circle', { r: 22, class: 'city-selected-pulse' }));
        }

        // Outer neon ring
        g.appendChild(svgEl('circle', {
          r: 17,
          fill: '#0c1528',
          stroke: isSel ? '#f5c451' : fac.color,
          'stroke-width': isSel ? '3.5' : '2.4',
          class: 'city-ring',
          filter: city.owner === st.playerFactionId ? 'url(#neon-glow)' : ''
        }));

        // Lord single char crest inside circle
        const crest = svgEl('text', {
          y: 5,
          'text-anchor': 'middle',
          fill: fac.color,
          'font-size': '13',
          'font-weight': '900'
        });
        crest.textContent = city.owner ? fac.name[0] : '空';
        g.appendChild(crest);

        // City Name Pill below
        const pill = svgEl('rect', {
          x: -32, y: 20, width: 64, height: 19, rx: 6,
          fill: 'rgba(7, 11, 20, 0.88)',
          stroke: isSel ? '#f5c451' : 'rgba(110, 160, 255, 0.28)',
          'stroke-width': '1'
        });
        g.appendChild(pill);

        const nameTxt = svgEl('text', {
          y: 33,
          'text-anchor': 'middle',
          fill: '#eef4ff',
          'font-size': '11.5',
          'font-weight': '800'
        });
        nameTxt.textContent = city.name;
        g.appendChild(nameTxt);

        // Troops badge top-right
        if (troops > 0) {
          const badge = svgEl('rect', {
            x: 11, y: -23, width: 38, height: 15, rx: 7,
            fill: '#0f172a',
            stroke: fac.color,
            'stroke-width': '1'
          });
          g.appendChild(badge);
          const trTxt = svgEl('text', {
            x: 30, y: -12,
            'text-anchor': 'middle',
            fill: '#f8fafc',
            'font-size': '9.5',
            'font-weight': '700'
          });
          trTxt.textContent = troops >= 1000 ? `${(troops / 1000).toFixed(1)}k` : troops;
          g.appendChild(trTxt);
        }

        // Wild hero shimmer hint if player owns city and wild heroes exist
        if (city.owner === st.playerFactionId && BWDL.engine.getWildGenerals(city.id).length > 0) {
          const star = svgEl('text', { x: -22, y: -12, 'font-size': '12' });
          star.textContent = '✨';
          g.appendChild(star);
        }

        // Tooltip title
        const titleEl = svgEl('title');
        titleEl.textContent = `${city.name}（${fac.name}） 武将:${genCount} 兵力:${troops} 金:${city.gold} 粮:${city.food}`;
        g.appendChild(titleEl);

        g.addEventListener('click', () => {
          st.selectedCityId = city.id;
          BWDL.sound.click();
          this.renderAll();
        });

        svg.appendChild(g);
      });
    }

    renderSidePanel() {
      const st = BWDL.engine.state;
      const city = BWDL.engine.getCity(st.selectedCityId);
      const fac = BWDL.engine.getFaction(city.owner);
      const gens = BWDL.engine.getCityGenerals(city.id);
      const isMine = city.owner === st.playerFactionId;

      document.getElementById('panel-city-name').textContent = city.name;
      const ownerEl = document.getElementById('panel-city-owner');
      ownerEl.textContent = city.owner ? `${fac.name}军` : '无主空城';
      ownerEl.style.color = fac.color;
      ownerEl.style.borderColor = fac.color;

      const gov = gens.find(g => g.isLord) || gens[0];
      document.getElementById('panel-city-governor').textContent = gov ? gov.name : '无';

      document.getElementById('c-gold').textContent = city.gold;
      document.getElementById('c-food').textContent = city.food;
      document.getElementById('c-troops').textContent = BWDL.engine.getCityTroops(city.id);
      document.getElementById('c-pop').textContent = `${(city.pop / 10000).toFixed(1)}万`;
      document.getElementById('c-land').textContent = city.land;
      document.getElementById('c-comm').textContent = city.comm;
      document.getElementById('c-gov').textContent = city.gov;
      document.getElementById('c-def').textContent = city.def;

      // Toggle command console vs enemy notice
      document.getElementById('cmd-tabs').classList.toggle('hidden', !isMine);
      document.getElementById('cmd-body').classList.toggle('hidden', !isMine);
      document.getElementById('enemy-city-notice').classList.toggle('hidden', isMine);

      const readyCount = gens.filter(g => !g.acted).length;
      const genNeedActions = new Set(['develop_land', 'develop_comm', 'charity', 'fortify', 'recruit_troops', 'search', 'study', 'train', 'espionage', 'attack', 'auto_manage']);
      document.querySelectorAll('.cmd-btn').forEach(btn => {
        const needsGen = isMine && genNeedActions.has(btn.dataset.action);
        const exhausted = needsGen && readyCount === 0;
        btn.disabled = exhausted;
        btn.classList.toggle('cmd-btn-exhausted', exhausted);
        btn.title = exhausted ? '本城武将本月均已行动（每名武将每月限行动 1 次），请切换城池或结束本月' : '';
      });

      // Render generals list
      document.getElementById('panel-gen-count').textContent = isMine ? `${gens.length} · 待命 ${readyCount}` : gens.length;
      const list = document.getElementById('panel-generals-list');
      list.innerHTML = '';

      if (gens.length === 0) {
        list.innerHTML = '<div class="muted" style="text-align:center;padding:18px;">城内暂无驻守武将</div>';
        return;
      }

      gens.forEach(gen => {
        const stats = BWDL.engine.getGeneralStats(gen);
        const tType = BWDL.TROOP_TYPES[gen.troopType];
        const tr = gen.treasureId ? BWDL.engine.getTreasure(gen.treasureId) : null;

        const row = document.createElement('div');
        row.className = 'gen-row';
        row.innerHTML = `
          <div class="gen-row-top">
            <div class="gen-name-wrap">
              <span class="gen-name">${gen.isLord ? '👑 ' : ''}${gen.name}</span>
              <span class="gen-lv">Lv.${gen.level}</span>
              <span class="troop-tag troop-${gen.troopType}">${tType.icon}${tType.name}</span>
              ${tr ? `<span title="${tr.name} (${tr.desc})">🗡️</span>` : ''}
            </div>
            ${isMine ? (gen.acted ? '<span class="gen-acted-badge">本月已行动</span>' : `<span class="gen-ready-badge">待命 · 忠 ${gen.loyalty}</span>`) : `<span class="muted">忠 ${gen.loyalty}</span>`}
          </div>
          <div class="gen-stats-line">
            <span>武 <b>${stats.war}</b> · 智 <b>${stats.intel}</b> · 德 <b>${stats.virtue}</b></span>
            <span>兵 <b style="color:var(--cyan)">${gen.troops}</b>/${stats.maxTroops}</span>
          </div>
        `;
        row.addEventListener('click', () => this.showGeneralDetailModal(gen));
        list.appendChild(row);
      });
    }

    renderChronicle() {
      const el = document.getElementById('chronicle-log');
      el.innerHTML = BWDL.engine.state.logs.map(l =>
        `<div class="log-entry ${l.type}"><span class="log-date">[${l.date}]</span>${l.text}</div>`
      ).join('');
    }

    showToast(msg) {
      const el = document.getElementById('map-toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.add('hidden'), 4200);
    }

    // ==================== COMMAND DISPATCHER ====================
    handleCommand(action) {
      const st = BWDL.engine.state;
      if (st.pendingDefense) {
        this.showDefenseModal(st.pendingDefense);
        return;
      }
      const cityId = st.selectedCityId;
      const city = BWDL.engine.getCity(cityId);
      if (!city || city.owner !== st.playerFactionId) return;

      if (action === 'auto_manage') {
        const res = BWDL.engine.autoManageCity(cityId);
        if (res.ok) BWDL.sound.coin();
        this.showToast(res.msg);
        this.renderAll();
        return;
      }

      if (st.ordersLeft <= 0 && action !== 'equip') {
        this.showToast('本月指令书已用完，请点击右上角「结束本月」！');
        return;
      }

      if (['develop_land', 'develop_comm', 'charity', 'fortify', 'search', 'study', 'train'].includes(action)) {
        this.openPickGeneralModal(cityId, action);
      } else if (action === 'reward') {
        this.openRewardModal(cityId);
      } else if (action === 'trade_rice') {
        this.openTradeModal(cityId);
      } else if (action === 'recruit_troops') {
        this.openRecruitModal(cityId);
      } else if (action === 'equip') {
        this.openEquipModal(cityId);
      } else if (action === 'espionage') {
        this.openEspionageModal(cityId);
      } else if (action === 'switch_troop') {
        this.openSwitchTroopModal(cityId);
      } else if (action === 'transport') {
        this.openTransportModal(cityId);
      } else if (action === 'attack') {
        this.openAttackModal(cityId);
      }
    }

    // ==================== INTERACTIVE MODALS ====================
    showDefenseModal(config) {
      const saved = BWDL.engine.saveGame();
      this.openModal(
        '🚨 紧急军情 · 敌军来袭！',
        `<p><strong>${BWDL.engine.getFaction(config.attackerFactionId).name}</strong>率领大军自【${BWDL.engine.getCity(config.fromCityId).name}】突袭我方【${BWDL.engine.getCity(config.targetCityId).name}】！</p>
         <p class="muted" style="margin-top:8px;">${saved ? '已自动存档，刷新后继续征程仍需处理本次来袭。' : '自动存档失败（浏览器存储不可用或已满），请勿刷新或关闭页面，以免丢失进度。'}</p>`,
        [{ label: '⚔️ 率军迎敌！', cls: 'btn-danger', onClick: () => {
          this.closeModal(true);
          this.launchBattle(config);
        } }],
        { dismissible: false }
      );
    }

    openModal(title, bodyHTML, footerButtons = [], { dismissible = true } = {}) {
      this.modalDismissible = dismissible;
      document.getElementById('modal-close').classList.toggle('hidden', !dismissible);
      document.getElementById('modal-title').textContent = title;
      document.getElementById('modal-body').innerHTML = bodyHTML;
      const footer = document.getElementById('modal-footer');
      footer.innerHTML = '';
      footerButtons.forEach(btnCfg => {
        const b = document.createElement('button');
        b.className = `btn ${btnCfg.cls || 'btn-ghost'}`;
        b.textContent = btnCfg.label;
        b.addEventListener('click', btnCfg.onClick);
        footer.appendChild(b);
      });
      document.getElementById('modal-overlay').classList.remove('hidden');
    }

    closeModal(force = false) {
      if (this.modalDismissible === false && !force) return false;
      document.getElementById('modal-overlay').classList.add('hidden');
      this.modalDismissible = true;
      return true;
    }

    showGeneralDetailModal(gen) {
      const st = BWDL.engine.getGeneralStats(gen);
      const tType = BWDL.TROOP_TYPES[gen.troopType];
      const tr = gen.treasureId ? BWDL.engine.getTreasure(gen.treasureId) : null;
      const skills = BWDL.engine.getUnlockedStratagems(gen);

      this.openModal(
        `武将列传 · ${gen.name}`,
        `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
            <div class="c-stat"><span>势力 / 兵种</span><strong>${BWDL.engine.getFaction(gen.faction).name} · ${tType.icon}${tType.name}</strong></div>
            <div class="c-stat"><span>等级 / 经验</span><strong>Lv.${gen.level} (${gen.exp}/${gen.level * 100})</strong></div>
            <div class="c-stat"><span>武力 / 智力 / 德行</span><strong>${st.war} / ${st.intel} / ${st.virtue}</strong></div>
            <div class="c-stat"><span>统兵 / 忠诚</span><strong>${gen.troops}/${st.maxTroops} · 忠 ${gen.loyalty}</strong></div>
          </div>
          <div class="c-stat" style="margin-bottom:10px;">
            <span>单挑必杀技</span><strong style="color:var(--gold)">⚡ ${gen.ult}</strong>
          </div>
          <div class="c-stat" style="margin-bottom:10px;">
            <span>佩带神兵宝物</span><strong>${tr ? `${tr.name}（${tr.desc}）` : '暂无装备'}</strong>
          </div>
          <div class="c-stat">
            <span>已领悟战场计谋（可通过「学问读书」提升智力解锁）</span>
            <strong style="margin-top:4px;">${skills.length ? skills.map(s => `${s.name}(智${s.minInt})`).join(' · ') : '暂无（智力达 50 解锁鼓舞，55 解锁火计）'}</strong>
          </div>
        `,
        [{ label: '关闭', cls: 'btn-primary', onClick: () => this.closeModal() }]
      );
    }

    openPickGeneralModal(cityId, action) {
      const meta = {
        develop_land: { title: '🌱 开垦土地（耗金50）', statKey: 'intel', hint: '智力越高，农田开垦增幅越大。' },
        develop_comm: { title: '🏮 发展商业（耗金50）', statKey: 'intel', hint: '智力越高，商业增幅越大。' },
        charity:      { title: '❤️ 施舍巡查（耗粮100）', statKey: 'virtue', hint: '德行越高，民心提升越快。' },
        fortify:      { title: '🛡️ 修筑城防（耗金80）', statKey: 'war', hint: '武力越高，城防工程进度越快。' },
        search:       { title: '🔍 搜索在野名将与宝物', statKey: 'virtue', hint: '德行与智力越高，越容易觅得隐世名将或神兵！' },
        study:        { title: '📚 学问读书（耗金80）', statKey: 'intel', hint: '经典霸王大陆读书系统：永久提升智力并解锁火计/水计/落石/业火炎阵！' },
        train:        { title: '🥋 演武练兵（耗金60）', statKey: 'war', hint: '提升武将经验等级并锤炼武力！' }
      }[action];

      const gens = BWDL.engine.getCityGenerals(cityId).filter(g => !g.acted);
      if (gens.length === 0) {
        this.showToast('本城所有武将本月均已行动（每名武将每月限行动 1 次），请切换城池或点击「结束本月」。');
        return;
      }

      gens.sort((a, b) => (action === 'study' ? a.intel - b.intel : b[meta.statKey] - a[meta.statKey]));
      let chosenId = gens[0].id;

      const buildList = () => gens.map(g => {
        const st = BWDL.engine.getGeneralStats(g);
        return `
          <div class="select-item ${g.id === chosenId ? 'active' : ''}" data-gid="${g.id}">
            <div><strong>${g.name}</strong> <span class="gen-lv">Lv.${g.level}</span></div>
            <div class="muted">武 ${st.war} · 智 ${st.intel} · 德 ${st.virtue}</div>
          </div>
        `;
      }).join('');

      this.openModal(
        meta.title,
        `<p class="muted" style="margin-bottom:10px;">${meta.hint}</p><div class="select-list" id="pick-gen-list">${buildList()}</div>`,
        [
          { label: '取消', cls: 'btn-ghost', onClick: () => this.closeModal() },
          {
            label: '下达指令',
            cls: 'btn-primary',
            onClick: () => {
              const fnMap = {
                develop_land: 'developLand',
                develop_comm: 'developComm',
                charity: 'charity',
                fortify: 'fortify',
                search: 'search',
                study: 'study',
                train: 'train'
              };
              const res = BWDL.engine[fnMap[action]](cityId, chosenId);
              if (res.ok) {
                if (res.highlight) BWDL.sound.victory();
                else BWDL.sound.coin();
                this.closeModal();
              }
              this.showToast(res.msg);
              this.renderAll();
            }
          }
        ]
      );

      document.getElementById('pick-gen-list').addEventListener('click', e => {
        const item = e.target.closest('.select-item');
        if (!item) return;
        chosenId = item.dataset.gid;
        document.querySelectorAll('#pick-gen-list .select-item').forEach(el => {
          el.classList.toggle('active', el.dataset.gid === chosenId);
        });
      });
    }

    openRewardModal(cityId) {
      const gens = BWDL.engine.getCityGenerals(cityId).filter(g => !g.isLord);
      if (gens.length === 0) {
        this.showToast('本城没有可赏赐的部将。');
        return;
      }
      gens.sort((a, b) => a.loyalty - b.loyalty);
      let chosenId = gens[0].id;

      this.openModal(
        '🎁 赏赐武将（耗金60）',
        `<div class="select-list" id="reward-list">
          ${gens.map(g => `
            <div class="select-item ${g.id === chosenId ? 'active' : ''}" data-gid="${g.id}">
              <strong>${g.name}</strong>
              <span class="muted">当前忠诚：${g.loyalty}</span>
            </div>
          `).join('')}
        </div>`,
        [
          { label: '取消', onClick: () => this.closeModal() },
          {
            label: '赐予金帛',
            cls: 'btn-gold',
            onClick: () => {
              const res = BWDL.engine.reward(cityId, chosenId);
              if (res.ok) { BWDL.sound.coin(); this.closeModal(); }
              this.showToast(res.msg);
              this.renderAll();
            }
          }
        ]
      );

      document.getElementById('reward-list').addEventListener('click', e => {
        const item = e.target.closest('.select-item');
        if (!item) return;
        chosenId = item.dataset.gid;
        document.querySelectorAll('#reward-list .select-item').forEach(el => el.classList.toggle('active', el.dataset.gid === chosenId));
      });
    }

    openTradeModal(cityId) {
      const city = BWDL.engine.getCity(cityId);
      const price = BWDL.engine.state.ricePrice;

      this.openModal(
        `⚖️ 粮商交易（本月米价：${price} 金 / 100 粮）`,
        `
          <p class="muted" style="margin-bottom:12px;">当前城存：🪙 ${city.gold} 金 · 🌾 ${city.food} 粮。低价买进、高价卖出可赚取军费！</p>
          <div class="form-group">
            <label>交易方向</label>
            <select id="trade-mode" class="form-select">
              <option value="buy">购入粮草（用金买粮）</option>
              <option value="sell">抛售粮草（卖粮换金）</option>
            </select>
          </div>
          <div class="form-group">
            <label>交易手数（每手 = 100 粮 / ${price} 金）</label>
            <input id="trade-units" type="number" class="form-input" min="1" max="50" value="5" />
          </div>
        `,
        [
          { label: '取消', onClick: () => this.closeModal() },
          {
            label: '确认成交',
            cls: 'btn-gold',
            onClick: () => {
              const mode = document.getElementById('trade-mode').value;
              const units = parseInt(document.getElementById('trade-units').value, 10) || 0;
              const res = BWDL.engine.tradeRice(cityId, mode, units);
              if (res.ok) { BWDL.sound.coin(); this.closeModal(); }
              this.showToast(res.msg);
              this.renderAll();
            }
          }
        ]
      );
    }

    openRecruitModal(cityId) {
      const gens = BWDL.engine.getCityGenerals(cityId).filter(g => !g.acted);
      if (gens.length === 0) {
        this.showToast('本城暂无待命武将负责征兵（每名武将每月限行动 1 次），请切换城池或结束本月。');
        return;
      }

      this.openModal(
        '🪖 征兵编军',
        `
          <p class="muted" style="margin-bottom:10px;">每招募 100 兵消耗 25 金与 30 粮；每 250 人扣 1 点统治，不足 250 人按 250 人算（最低降至 20）。</p>
          <div class="form-group">
            <label>选择带兵武将</label>
            <select id="rec-gen" class="form-select">
              ${gens.map(g => {
                const st = BWDL.engine.getGeneralStats(g);
                return `<option value="${g.id}">${g.name}（现兵 ${g.troops} / 上限 ${st.maxTroops}）</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>征兵数量</label>
            <input id="rec-amt" type="number" class="form-input" min="100" max="1500" step="100" value="400" />
          </div>
        `,
        [
          { label: '取消', onClick: () => this.closeModal() },
          {
            label: '征召入伍',
            cls: 'btn-primary',
            onClick: () => {
              const gid = document.getElementById('rec-gen').value;
              const amt = parseInt(document.getElementById('rec-amt').value, 10) || 0;
              const res = BWDL.engine.recruitTroops(cityId, gid, amt);
              if (res.ok) { BWDL.sound.drum(); this.closeModal(); }
              this.showToast(res.msg);
              this.renderAll();
            }
          }
        ]
      );
    }

    openEquipModal(cityId) {
      const inv = BWDL.engine.state.inventory;
      if (inv.length === 0) {
        this.showToast('宝库暂无闲置神兵，请多执行「搜索人才/宝物」寻访！');
        return;
      }
      const gens = BWDL.engine.getCityGenerals(cityId);
      if (gens.length === 0) return;

      this.openModal(
        '🗡️ 赐予传世神兵（不消耗指令）',
        `
          <p class="muted">每位武将首次受赐宝物增加 8 忠诚；后续换装仅改变属性，不重复增加忠诚。</p>
          <div class="form-group">
            <label>选择宝库神兵</label>
            <select id="eq-tr" class="form-select">
              ${inv.map(tid => {
                const t = BWDL.engine.getTreasure(tid);
                return `<option value="${tid}">${t.name}（${t.desc}）</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>受赐武将</label>
            <select id="eq-gen" class="form-select">
              ${gens.map(g => `<option value="${g.id}">${g.name}（武${g.war} 智${g.intel} 德${g.virtue}）</option>`).join('')}
            </select>
          </div>
        `,
        [
          { label: '取消', onClick: () => this.closeModal() },
          {
            label: '赐予装备',
            cls: 'btn-gold',
            onClick: () => {
              const res = BWDL.engine.equipTreasure(
                document.getElementById('eq-gen').value,
                document.getElementById('eq-tr').value
              );
              if (res.ok) { BWDL.sound.victory(); this.closeModal(); }
              this.showToast(res.msg);
              this.renderAll();
            }
          }
        ]
      );
    }

    openEspionageModal(cityId) {
      const city = BWDL.engine.getCity(cityId);
      const actors = BWDL.engine.getCityGenerals(cityId).filter(g => !g.acted);
      if (actors.length === 0) {
        this.showToast('本城已无未行动武将执行离间。');
        return;
      }

      const enemyTargets = [];
      city.neighbors.forEach(nid => {
        const nc = BWDL.engine.getCity(nid);
        if (nc && nc.owner && nc.owner !== BWDL.engine.state.playerFactionId) {
          BWDL.engine.getCityGenerals(nid).filter(g => !g.isLord).forEach(g => {
            enemyTargets.push({ city: nc, gen: g });
          });
        }
      });

      if (enemyTargets.length === 0) {
        this.showToast('相邻城池暂无可离间的敌方部将。');
        return;
      }

      actors.sort((a, b) => b.intel - a.intel);
      enemyTargets.sort((a, b) => a.gen.loyalty - b.gen.loyalty);

      this.openModal(
        '🕵️ 离间招揽（耗金100）',
        `
          <p class="muted" style="margin-bottom:10px;">对相邻敌城忠诚较低的武将施放离间，可降低其忠诚甚至直接策反来降！</p>
          <div class="form-group">
            <label>派遣我方谋士</label>
            <select id="esp-actor" class="form-select">
              ${actors.map(g => `<option value="${g.id}">${g.name}（智 ${BWDL.engine.getGeneralStats(g).intel}）</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>策反目标敌将</label>
            <select id="esp-target" class="form-select">
              ${enemyTargets.map(t => `<option value="${t.city.id}|${t.gen.id}">[${t.city.name}] ${t.gen.name}（武${t.gen.war} 智${t.gen.intel} · 忠 ${t.gen.loyalty}）</option>`).join('')}
            </select>
          </div>
        `,
        [
          { label: '取消', onClick: () => this.closeModal() },
          {
            label: '秘密行计',
            cls: 'btn-purple',
            onClick: () => {
              const actorId = document.getElementById('esp-actor').value;
              const [tCityId, tGenId] = document.getElementById('esp-target').value.split('|');
              const res = BWDL.engine.espionage(cityId, tCityId, actorId, tGenId);
              if (res.ok) {
                if (res.highlight) BWDL.sound.victory();
                else BWDL.sound.magic();
                this.closeModal();
              }
              this.showToast(res.msg);
              this.renderAll();
            }
          }
        ]
      );
    }

    openSwitchTroopModal(cityId) {
      const gens = BWDL.engine.getCityGenerals(cityId);
      if (gens.length === 0) return;

      this.openModal(
        '🏹 更换兵种（耗金60）',
        `
          <p class="muted" style="margin-bottom:10px;">兵种相克：<strong>骑兵</strong> 克 <strong>步兵</strong> · <strong>步兵</strong> 克 <strong>弓兵</strong> · <strong>弓兵</strong> 克 <strong>骑兵</strong>（且弓兵射程2格！）</p>
          <div class="form-group">
            <label>选择整编武将</label>
            <select id="sw-gen" class="form-select">
              ${gens.map(g => `<option value="${g.id}">${g.name}（现为 ${BWDL.TROOP_TYPES[g.troopType].name}）</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>目标兵种</label>
            <select id="sw-type" class="form-select">
              <option value="infantry">🛡️ 步兵（高防均衡，克制弓兵）</option>
              <option value="cavalry">🐎 骑兵（高机动强攻，克制步兵）</option>
              <option value="archer">🏹 弓兵（2格远程齐射，克制骑兵）</option>
            </select>
          </div>
        `,
        [
          { label: '取消', onClick: () => this.closeModal() },
          {
            label: '完成换装',
            cls: 'btn-primary',
            onClick: () => {
              const res = BWDL.engine.switchTroopType(
                cityId,
                document.getElementById('sw-gen').value,
                document.getElementById('sw-type').value
              );
              if (res.ok) { BWDL.sound.coin(); this.closeModal(); }
              this.showToast(res.msg);
              this.renderAll();
            }
          }
        ]
      );
    }

    openTransportModal(cityId) {
      const city = BWDL.engine.getCity(cityId);
      const allyNeighbors = city.neighbors
        .map(nid => BWDL.engine.getCity(nid))
        .filter(nc => nc && nc.owner === BWDL.engine.state.playerFactionId);

      if (allyNeighbors.length === 0) {
        this.showToast('相邻没有己方城池可供输送。');
        return;
      }

      const gens = BWDL.engine.getCityGenerals(cityId);
      const selectedGenIds = new Set();

      this.openModal(
        `🐎 调兵运粮 · 自【${city.name}】出发`,
        `
          <div class="form-group">
            <label>接收城池</label>
            <select id="tr-dest" class="form-select">
              ${allyNeighbors.map(c => `<option value="${c.id}">${c.name}（金${c.gold} 粮${c.food}）</option>`).join('')}
            </select>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div class="form-group"><label>调运金币（存 ${city.gold}）</label><input id="tr-gold" type="number" class="form-input" min="0" max="${city.gold}" value="0" /></div>
            <div class="form-group"><label>调运粮草（存 ${city.food}）</label><input id="tr-food" type="number" class="form-input" min="0" max="${city.food}" value="0" /></div>
          </div>
          <div class="form-group">
            <label>点选调防武将（原城至少留 1 人）</label>
            <div class="select-list" id="tr-gen-list">
              ${gens.map(g => `<div class="select-item" data-gid="${g.id}"><span>${g.name}</span><span class="muted">兵 ${g.troops}</span></div>`).join('')}
            </div>
          </div>
        `,
        [
          { label: '取消', onClick: () => this.closeModal() },
          {
            label: '启程输送',
            cls: 'btn-primary',
            onClick: () => {
              const res = BWDL.engine.transport(cityId, document.getElementById('tr-dest').value, {
                gold: parseInt(document.getElementById('tr-gold').value, 10) || 0,
                food: parseInt(document.getElementById('tr-food').value, 10) || 0,
                genIds: Array.from(selectedGenIds)
              });
              if (res.ok) { BWDL.sound.click(); this.closeModal(); }
              this.showToast(res.msg);
              this.renderAll();
            }
          }
        ]
      );

      document.getElementById('tr-gen-list').addEventListener('click', e => {
        const item = e.target.closest('.select-item');
        if (!item) return;
        const gid = item.dataset.gid;
        if (selectedGenIds.has(gid)) selectedGenIds.delete(gid);
        else selectedGenIds.add(gid);
        item.classList.toggle('active', selectedGenIds.has(gid));
      });
    }

    openAttackModal(cityId) {
      const city = BWDL.engine.getCity(cityId);
      const targets = city.neighbors
        .map(nid => BWDL.engine.getCity(nid))
        .filter(nc => nc && nc.owner !== BWDL.engine.state.playerFactionId);

      if (targets.length === 0) {
        this.showToast('周边城池皆已归附我军，请从前线城池出征！');
        return;
      }

      const gens = BWDL.engine.getCityGenerals(cityId).filter(g => !g.acted);
      if (gens.length === 0) {
        this.showToast('本城已无待命武将可出征（每名武将每月限行动 1 次），请先结束本月或从其他城池调兵。');
        return;
      }

      // Pre-select up to 3 strongest generals (leaving 1 if multiple exist, though allowing all if only 1)
      const sorted = [...gens].sort((a, b) => b.troops - a.troops);
      const maxPick = Math.min(5, gens.length);
      const picked = new Set(sorted.slice(0, Math.max(1, Math.min(3, gens.length))).map(g => g.id));
      const defaultFood = Math.min(city.food, Math.max(250, Math.floor(city.food * 0.6)));

      this.openModal(
        `🔥 出征攻城 · 自【${city.name}】点将`,
        `
          <div class="form-group">
            <label>攻打目标城池</label>
            <select id="atk-target" class="form-select">
              ${targets.map(c => {
                const fac = BWDL.engine.getFaction(c.owner);
                const tr = BWDL.engine.getCityTroops(c.id);
                return `<option value="${c.id}">${c.name}（${c.owner ? fac.name + '军 · 守兵 ' + tr : '无主空城 · 可直接进占'}）</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>随军粮草（城存 ${city.food}，战场每日消耗粮草）</label>
            <input id="atk-food" type="number" class="form-input" min="100" max="${city.food}" value="${defaultFood}" />
          </div>
          <div class="form-group">
            <label>点选出战武将（最多 ${maxPick} 名；倾城出征后原城无将留守，遇敌袭会直接陷落）</label>
            <div class="select-list" id="atk-gen-list">
              ${sorted.map(g => {
                const st = BWDL.engine.getGeneralStats(g);
                const tType = BWDL.TROOP_TYPES[g.troopType];
                return `
                  <div class="select-item ${picked.has(g.id) ? 'active' : ''}" data-gid="${g.id}">
                    <span><strong>${g.name}</strong> ${tType.icon}${tType.name}</span>
                    <span class="muted">武${st.war} 智${st.intel} · 兵 ${g.troops}</span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `,
        [
          { label: '取消', onClick: () => this.closeModal() },
          {
            label: '⚔️ 擂鼓出征！',
            cls: 'btn-danger',
            onClick: () => {
              if (picked.size === 0) {
                this.showToast('请至少选择一名出战武将！');
                return;
              }
              const targetId = document.getElementById('atk-target').value;
              const targetCity = BWDL.engine.getCity(targetId);
              const sendFood = Math.min(city.food, Math.max(100, parseInt(document.getElementById('atk-food').value, 10) || 300));
              if (city.food < 100) {
                this.showToast('城内粮草不足 100，无法出征！');
                return;
              }

              city.food -= sendFood;
              BWDL.engine.markOrderUsed(null);
              const atkGenIds = Array.from(picked);
              this.closeModal();

              // Empty city -> instant peaceful occupation!
              const defGens = BWDL.engine.getCityGenerals(targetId);
              if (!targetCity.owner || defGens.length === 0) {
                BWDL.engine.applyBattleResult({
                  winner: 'attacker',
                  targetCityId: targetId,
                  fromCityId: cityId,
                  attackerFactionId: BWDL.engine.state.playerFactionId,
                  defenderFactionId: targetCity.owner,
                  attackerStats: atkGenIds.map(id => ({ id, troops: BWDL.engine.getGeneral(id).troops, expGained: 25 })),
                  defenderStats: [],
                  remainingAttackerFood: sendFood,
                  remainingDefenderFood: 0,
                  capturedGeneralIds: []
                });
                BWDL.sound.victory();
                this.showToast(`🚩 不战而屈人之兵，顺利进占【${targetCity.name}】！`);
                this.renderAll();
                this.checkGameOverModal();
                return;
              }

              // Launch Tactical Battle!
              this.launchBattle({
                targetCityId: targetId,
                fromCityId: cityId,
                attackerFactionId: BWDL.engine.state.playerFactionId,
                defenderFactionId: targetCity.owner,
                attackerGenIds: atkGenIds,
                defenderGenIds: defGens.slice(0, 5).map(g => g.id),
                attackerFood: sendFood,
                defenderFood: Math.max(300, targetCity.food),
                isPlayerAttacker: true,
                isPlayerDefender: false
              });
            }
          }
        ]
      );

      document.getElementById('atk-gen-list').addEventListener('click', e => {
        const item = e.target.closest('.select-item');
        if (!item) return;
        const gid = item.dataset.gid;
        if (picked.has(gid)) {
          picked.delete(gid);
        } else if (picked.size < 5) {
          picked.add(gid);
        }
        item.classList.toggle('active', picked.has(gid));
      });
    }

    launchBattle(config) {
      BWDL.battle.start(config, result => {
        BWDL.engine.applyBattleResult(result);
        this.renderAll();

        // Handle captured prisoners sequentially if player won and captured any!
        if (result.playerWon && result.capturedGeneralIds && result.capturedGeneralIds.length > 0) {
          const queue = [...result.capturedGeneralIds];
          const destCity = result.winner === 'attacker' ? result.targetCityId : result.targetCityId;
          this.processPrisonerQueue(queue, destCity);
        } else {
          this.checkGameOverModal();
        }
      });
    }

    processPrisonerQueue(queue, cityId) {
      if (queue.length === 0) {
        this.renderAll();
        this.checkGameOverModal();
        return;
      }
      const gid = queue.shift();
      const g = BWDL.engine.getGeneral(gid);
      if (!g) {
        this.processPrisonerQueue(queue, cityId);
        return;
      }

      this.openModal(
        `⛓️ 战后发落俘将 · ${g.name}`,
        `
          <p>我军阵前生擒敌将<strong>【${g.name}】</strong>（武力 ${g.war} · 智力 ${g.intel} · 德行 ${g.virtue}）！</p>
          <p class="muted" style="margin-top:8px;">主公欲如何处置？请选择后继续战局。</p>
        `,
        [
          {
            label: '🤝 招降登用',
            cls: 'btn-primary',
            onClick: () => {
              const msg = BWDL.engine.resolveCapturedGeneral(gid, 'recruit', BWDL.engine.state.playerFactionId, cityId);
              BWDL.sound.victory();
              this.showToast(msg);
              this.closeModal(true);
              this.processPrisonerQueue(queue, cityId);
            }
          },
          {
            label: '🕊️ 义释（民心+5）',
            cls: 'btn-gold',
            onClick: () => {
              const msg = BWDL.engine.resolveCapturedGeneral(gid, 'release', BWDL.engine.state.playerFactionId, cityId);
              BWDL.sound.coin();
              this.showToast(msg);
              this.closeModal(true);
              this.processPrisonerQueue(queue, cityId);
            }
          },
          {
            label: '🗡️ 推出斩首',
            cls: 'btn-danger',
            onClick: () => {
              const msg = BWDL.engine.resolveCapturedGeneral(gid, 'execute', BWDL.engine.state.playerFactionId, cityId);
              BWDL.sound.clash();
              this.showToast(msg);
              this.closeModal(true);
              this.processPrisonerQueue(queue, cityId);
            }
          }
        ],
        { dismissible: false }
      );
    }

    checkGameOverModal() {
      const go = BWDL.engine.state.gameOver;
      if (!go) return;
      const fac = BWDL.engine.getFaction(BWDL.engine.state.playerFactionId);
      if (go === 'victory') {
        BWDL.sound.victory();
        this.openModal(
          '👑 一统九州 · 千秋霸业达成！',
          `<p>公元 ${BWDL.engine.state.year} 年 ${BWDL.engine.state.month} 月，<strong>${fac.name}</strong>横扫六合、平定天下全部名城！</p>
           <p style="margin-top:10px;color:var(--gold);">恭喜主公完成《霸王的大陆》统一霸业！</p>`,
          [{ label: '返回主界面再开新局', cls: 'btn-gold', onClick: () => location.reload() }]
        );
      } else {
        BWDL.sound.defeat();
        this.openModal(
          '💔 霸业未竟 · 势孤力竭',
          `<p>我军最后一座城池已陷落，乱世风云暂歇……</p>`,
          [{ label: '重整旗鼓 · 重新开始', cls: 'btn-primary', onClick: () => location.reload() }]
        );
      }
    }

    showHelpModal() {
      this.openModal(
        '📜 《霸王的大陆》玩法指南',
        `
          <ol class="guide-list">
            <li><strong>战略目标</strong>：发展内政、招揽三国名将、攻克全部 30 座名城一统天下！</li>
            <li><strong>季节收入与指令书</strong>：每月拥有有限的<strong>指令书</strong>，且<strong>每名武将每月限行动 1 次</strong>（可在右侧武将列表查看「待命 / 本月已行动」）；<strong>4 月</strong>征收春季赋税，<strong>10 月</strong>秋季丰收。征兵每 250 人扣 1 点统治，不足 250 人按 250 人算。驻军缺粮时，按缺口比例流失最多 10% 兵力，并按缺粮比例降低 0～5 点统治度（玩家与电脑同样适用；电脑会优先按市价买粮）。</li>
            <li><strong>经典「搜索」与「学问读书」</strong>：城池旁带 <strong>✨</strong> 标记代表城内藏有在野名将（如赵云、诸葛亮、郭嘉、周瑜、典韦、司马懿等）！执行<strong>「学问读书」</strong>可永久提升智力，解锁<strong>火计、疑心、水计、落石、业火炎阵</strong>等强力计谋！</li>
            <li><strong>战棋攻城</strong>：兵种相克为 <strong>骑兵 → 步兵 → 弓兵 → 骑兵</strong>（弓兵可 2 格远射）。森林放<strong>火计</strong>、河道放<strong>水计</strong>、山地放<strong>落石</strong>均享受 <strong>1.65×</strong> 地形伤害加成！攻方直接占领敌方<strong>【主城】</strong>或全歼敌军即告克城。</li>
            <li><strong>两军阵型战</strong>：手动近战接敌（1 格相邻且守方未混乱）后，先选择鱼鳞、长蛇、鹤翼或方圆阵，再擂鼓开战；弓兵 2 格远射或打击混乱目标仍在战棋直接结算。逐轮下达推进、包抄、坚守、齐射、武将突击；点选小队后可指定行军位置或目标。第二轮起可叫阵，最多八轮后脱离接触，手动返回战棋继续攻城。攻方交锋后鸣金额外损兵 5%；防守方须实质交火并打满 1 轮后才可脱战，且会承受敌军追击损兵（12%～30%）。自动托管开启时采用快速结算。</li>
            <li><strong>一骑讨ち · 武将单挑</strong>：与敌将相邻时可发起单挑！招式相克：<strong>猛攻克格挡、格挡克快斩、快斩克猛攻</strong>，斗气满 100% 可释放武将专属必杀技！双方体力同时归零则平局，各损四成兵力，不判生擒。</li>
          </ol>
        `,
        [{ label: '明白了，纵横天下！', cls: 'btn-primary', onClick: () => this.closeModal() }]
      );
    }
  }

  BWDL.ui = new GameUI();
  window.addEventListener('DOMContentLoaded', () => {
    BWDL.ui.init();
  });
})(window);
