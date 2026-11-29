(function (global) {
  const BWDL = (global.BWDL = global.BWDL || {});
  const SAVE_KEY = 'bawang_dalu_save_bugfix_v1';
  const LEGACY_SAVE_KEY = 'bawang_dalu_save_v1';

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  class StrategyEngine {
    constructor() {
      this.state = null;
    }

    newGame(playerFactionId) {
      const cities = {};
      BWDL.CITIES.forEach(c => {
        cities[c.id] = {
          ...c,
          neighbors: [...c.neighbors]
        };
      });

      const generals = {};
      BWDL.GENERALS.forEach(g => {
        generals[g.id] = {
          ...g,
          level: 1,
          exp: 0,
          maxTroops: 1500,
          hp: 100,
          acted: false,
          treasureId: null,
          capturedBy: null
        };
      });

      // Give iconic starting treasures to a few famous generals for flavor? Better: keep treasures discoverable via 搜索!
      const playerCities = Object.values(cities).filter(c => c.owner === playerFactionId);

      this.state = {
        year: 189,
        month: 1,
        playerFactionId,
        ordersLeft: 5,
        maxOrders: 5,
        ricePrice: 10, // gold per 100 food
        cities,
        generals,
        inventory: [], // array of treasureIds owned by player
        foundTreasures: {}, // treasureId -> true
        logs: [],
        selectedCityId: playerCities[0] ? playerCities[0].id : 'pingyuan',
        pendingDefense: null, // Persist unresolved invasions across saves/reloads.
        campaignVersion: 2,
        gameOver: null // 'victory' | 'defeat' | null
      };

      const fac = this.getFaction(playerFactionId);
      this.addLog(`公元 189 年春，${fac.name}于${this.getCity(this.state.selectedCityId).name}举义旗，逐鹿中原！`, 'important');
      this.addLog(`提示：每月可消耗指令书执行内政、读书解锁计谋、搜索名将神兵，或出征相邻城池。`, 'normal');
      return this.state;
    }

    hasSave() {
      try {
        return !!(localStorage.getItem(SAVE_KEY) || localStorage.getItem(LEGACY_SAVE_KEY));
      } catch (e) {
        return false;
      }
    }

    saveGame() {
      if (!this.state) return false;
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
        return true;
      } catch (e) {
        return false;
      }
    }

    loadGame() {
      try {
        // Read legacy saves as a starting copy; never overwrite the original slot.
        const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem(LEGACY_SAVE_KEY);
        if (!raw) return null;
        this.state = JSON.parse(raw);
        this.upgradeCampaign();
        return this.state;
      } catch (e) {
        return null;
      }
    }

    getFaction(id) {
      if (!id) return { id: null, name: '空城', color: '#94a3b8' };
      return BWDL.FACTIONS.find(f => f.id === id) || { id, name: id, color: '#94a3b8' };
    }

    upgradeCampaign() {
      const state = this.state;
      let added = 0;
      BWDL.CITIES.forEach(base => {
        if (!state.cities[base.id]) {
          state.cities[base.id] = { ...base, neighbors: [...base.neighbors] };
          added++;
        } else {
          // Preserve ownership, resources, garrisons and development.
          Object.assign(state.cities[base.id], { x: base.x, y: base.y, neighbors: [...base.neighbors] });
        }
      });
      BWDL.GENERALS.forEach(base => {
        if (!state.generals[base.id]) state.generals[base.id] = {
          ...base, level: 1, exp: 0, maxTroops: 1500, hp: 100,
          acted: false, treasureId: null, capturedBy: null
        };
      });
      if (added) {
        if (state.gameOver === 'victory') state.gameOver = null;
        this.addLog(`🗺️ 天下版图扩展至 ${BWDL.CITIES.length} 城！新增 ${added} 座城池与边地人才，原有进度保留。`, 'important');
      }
      state.campaignVersion = 2;
    }

    getCity(id) {
      return this.state.cities[id];
    }

    getGeneral(id) {
      return this.state.generals[id];
    }

    getTreasure(id) {
      return BWDL.TREASURES.find(t => t.id === id) || null;
    }

    getCityGenerals(cityId, includeWild = false) {
      const city = this.getCity(cityId);
      if (!city) return [];
      return Object.values(this.state.generals).filter(g => {
        if (g.city !== cityId) return false;
        if (includeWild) return true;
        return g.faction && g.faction === city.owner;
      });
    }

    getWildGenerals(cityId) {
      return Object.values(this.state.generals).filter(g => g.city === cityId && !g.faction);
    }

    getFactionCities(factionId) {
      return Object.values(this.state.cities).filter(c => c.owner === factionId);
    }

    getFactionGenerals(factionId) {
      return Object.values(this.state.generals).filter(g => g.faction === factionId);
    }

    getCityTroops(cityId) {
      return this.getCityGenerals(cityId).reduce((sum, g) => sum + g.troops, 0);
    }

    getGeneralStats(gen) {
      const lvBonus = (gen.level - 1) * 2;
      let war = gen.war + lvBonus;
      let intel = gen.intel + Math.floor(lvBonus * 0.8);
      let virtue = gen.virtue;
      if (gen.treasureId) {
        const t = this.getTreasure(gen.treasureId);
        if (t) {
          if (t.stat === 'war') war += t.bonus;
          if (t.stat === 'intel') intel += t.bonus;
          if (t.stat === 'virtue') virtue += t.bonus;
        }
      }
      const maxTroops = 1400 + gen.level * 250 + Math.floor(virtue * 4);
      return {
        war: Math.min(115, war),
        intel: Math.min(115, intel),
        virtue: Math.min(110, virtue),
        maxTroops
      };
    }

    getUnlockedStratagems(gen) {
      const stats = this.getGeneralStats(gen);
      return BWDL.STRATAGEMS.filter(s => stats.intel >= s.minInt);
    }

    getSeason() {
      const m = this.state.month;
      if (m >= 3 && m <= 5) return '春';
      if (m >= 6 && m <= 8) return '夏';
      if (m >= 9 && m <= 11) return '秋';
      return '冬';
    }

    addLog(text, type = 'normal') {
      const dateStr = `${this.state.year}年${this.state.month}月`;
      this.state.logs.unshift({ date: dateStr, text, type });
      if (this.state.logs.length > 80) this.state.logs.pop();
    }

    consumeOrder(cityId, genId) {
      if (this.state.pendingDefense) {
        return { ok: false, msg: '敌军正在来袭，请先完成守城战！' };
      }
      if (this.state.ordersLeft <= 0) {
        return { ok: false, msg: '本月指令书已用完，请点击「结束本月」进入下一月！' };
      }
      const city = this.getCity(cityId);
      if (!city || city.owner !== this.state.playerFactionId) {
        return { ok: false, msg: '无法对非己方城池下达指令。' };
      }
      if (genId) {
        const gen = this.getGeneral(genId);
        if (!gen || gen.city !== cityId || gen.faction !== this.state.playerFactionId) {
          return { ok: false, msg: '该武将不在此城中。' };
        }
        if (gen.acted) {
          return { ok: false, msg: `${gen.name}本月已执行过任务，待下月再行调遣。` };
        }
      }
      return { ok: true };
    }

    markOrderUsed(genId) {
      this.state.ordersLeft = Math.max(0, this.state.ordersLeft - 1);
      if (genId) {
        const gen = this.getGeneral(genId);
        if (gen) gen.acted = true;
      }
    }

    gainExp(gen, amount) {
      gen.exp += amount;
      let leveled = false;
      while (gen.exp >= gen.level * 100 && gen.level < 10) {
        gen.exp -= gen.level * 100;
        gen.level += 1;
        leveled = true;
      }
      return leveled;
    }

    // ==================== DOMESTIC ACTIONS ====================
    developLand(cityId, genId) {
      const chk = this.consumeOrder(cityId, genId);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      if (city.gold < 50) return { ok: false, msg: '城内金币不足（需 50 金）。' };
      if (city.land >= 100) return { ok: false, msg: `${city.name}土地开垦已达满值 100！` };

      const gen = this.getGeneral(genId);
      const st = this.getGeneralStats(gen);
      const gain = clamp(Math.round(4 + st.intel / 16 + randInt(0, 3)), 4, 14);
      city.gold -= 50;
      city.land = clamp(city.land + gain, 0, 100);
      this.gainExp(gen, 20);
      this.markOrderUsed(genId);

      const msg = `${gen.name}在${city.name}兴修水利开垦农田，土地 +${gain}（当前 ${city.land}）。`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    developComm(cityId, genId) {
      const chk = this.consumeOrder(cityId, genId);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      if (city.gold < 50) return { ok: false, msg: '城内金币不足（需 50 金）。' };
      if (city.comm >= 100) return { ok: false, msg: `${city.name}商业繁荣已达满值 100！` };

      const gen = this.getGeneral(genId);
      const st = this.getGeneralStats(gen);
      const gain = clamp(Math.round(4 + st.intel / 16 + randInt(0, 3)), 4, 14);
      city.gold -= 50;
      city.comm = clamp(city.comm + gain, 0, 100);
      this.gainExp(gen, 20);
      this.markOrderUsed(genId);

      const msg = `${gen.name}在${city.name}广招商贾振兴集市，商业 +${gain}（当前 ${city.comm}）。`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    charity(cityId, genId) {
      const chk = this.consumeOrder(cityId, genId);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      if (city.food < 100) return { ok: false, msg: '城内粮草不足（需 100 粮）。' };
      if (city.gov >= 100) return { ok: false, msg: `${city.name}民心归附，统治度已达 100！` };

      const gen = this.getGeneral(genId);
      const st = this.getGeneralStats(gen);
      const gain = clamp(Math.round(6 + st.virtue / 14 + randInt(0, 3)), 6, 16);
      city.food -= 100;
      city.gov = clamp(city.gov + gain, 0, 100);
      city.pop += randInt(800, 1800);
      this.gainExp(gen, 20);
      this.markOrderUsed(genId);

      const msg = `${gen.name}开仓赈济${city.name}百姓，统治度 +${gain}（当前 ${city.gov}），流民慕名来归！`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    fortify(cityId, genId) {
      const chk = this.consumeOrder(cityId, genId);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      if (city.gold < 80) return { ok: false, msg: '城内金币不足（需 80 金）。' };
      if (city.def >= 100) return { ok: false, msg: `${city.name}城防已固若金汤（100）！` };

      const gen = this.getGeneral(genId);
      const st = this.getGeneralStats(gen);
      const gain = clamp(Math.round(5 + st.war / 18 + randInt(1, 3)), 5, 14);
      city.gold -= 80;
      city.def = clamp(city.def + gain, 0, 100);
      this.gainExp(gen, 20);
      this.markOrderUsed(genId);

      const msg = `${gen.name}督造${city.name}城垣箭楼，城防 +${gain}（当前 ${city.def}）。`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    tradeRice(cityId, mode, unitsOf100) {
      const chk = this.consumeOrder(cityId, null);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      const foodAmt = unitsOf100 * 100;
      const goldAmt = unitsOf100 * this.state.ricePrice;
      if (unitsOf100 <= 0) return { ok: false, msg: '请输入有效的交易数量。' };

      if (mode === 'buy') {
        if (city.gold < goldAmt) return { ok: false, msg: `金币不足（需要 ${goldAmt} 金）。` };
        city.gold -= goldAmt;
        city.food += foodAmt;
        this.markOrderUsed(null);
        const msg = `${city.name}以 ${goldAmt} 金购入粮草 ${foodAmt} 石。`;
        this.addLog(msg, 'normal');
        return { ok: true, msg };
      } else {
        if (city.food < foodAmt) return { ok: false, msg: `粮草不足（需要 ${foodAmt} 粮）。` };
        city.food -= foodAmt;
        city.gold += goldAmt;
        this.markOrderUsed(null);
        const msg = `${city.name}售出粮草 ${foodAmt} 石，获利 ${goldAmt} 金。`;
        this.addLog(msg, 'good');
        return { ok: true, msg };
      }
    }

    recruitTroops(cityId, genId, amount) {
      const chk = this.consumeOrder(cityId, genId);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      const gen = this.getGeneral(genId);
      const st = this.getGeneralStats(gen);

      const maxAdd = st.maxTroops - gen.troops;
      if (maxAdd <= 0) return { ok: false, msg: `${gen.name}带兵已达上限（${st.maxTroops}），提升等级或德行可扩编。` };
      const actual = Math.min(amount, maxAdd);
      const goldCost = Math.ceil(actual * 0.25);
      const foodCost = Math.ceil(actual * 0.3);

      if (city.gold < goldCost || city.food < foodCost) {
        return { ok: false, msg: `征兵 ${actual} 人需要 ${goldCost} 金与 ${foodCost} 粮。` };
      }
      if (city.pop < actual * 3) {
        return { ok: false, msg: '城内青壮人口不足，请先安民增口。' };
      }

      city.gold -= goldCost;
      city.food -= foodCost;
      city.pop -= actual;
      const prevGov = city.gov;
      city.gov = clamp(city.gov - Math.ceil(actual / 250), 20, 100);
      const govDrop = prevGov - city.gov;
      gen.troops += actual;
      this.gainExp(gen, 15);
      this.markOrderUsed(genId);

      const msg = `${gen.name}在${city.name}招募精兵 ${actual} 人（现统兵 ${gen.troops}）${govDrop > 0 ? `，统治度 -${govDrop}（现 ${city.gov}）` : ''}。`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    // ==================== PERSONNEL ACTIONS ====================
    search(cityId, genId) {
      const chk = this.consumeOrder(cityId, genId);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      const gen = this.getGeneral(genId);
      const st = this.getGeneralStats(gen);

      this.markOrderUsed(genId);
      this.gainExp(gen, 22);

      // 1. Priority: check wild generals in this city
      const localWild = this.getWildGenerals(cityId);
      const findChance = clamp(0.48 + st.virtue / 220 + st.intel / 350, 0.5, 0.92);
      if (localWild.length > 0 && Math.random() < findChance) {
        const found = localWild[randInt(0, localWild.length - 1)];
        found.faction = this.state.playerFactionId;
        found.loyalty = clamp(85 + Math.floor(st.virtue / 12), 82, 100);
        const msg = `🎉 大喜！${gen.name}在${city.name}寻访到隐世名将【${found.name}】（武${found.war}/智${found.intel}/德${found.virtue}），慨然入幕！`;
        this.addLog(msg, 'important');
        return { ok: true, msg, highlight: true };
      }

      // 2. Chance to discover an unfound legendary treasure
      const remainingTreasures = BWDL.TREASURES.filter(t => !this.state.foundTreasures[t.id]);
      if (remainingTreasures.length > 0 && Math.random() < 0.36) {
        const tr = remainingTreasures[randInt(0, remainingTreasures.length - 1)];
        this.state.foundTreasures[tr.id] = true;
        this.state.inventory.push(tr.id);
        const msg = `✨ 奇遇！${gen.name}在${city.name}市井觅得传世至宝【${tr.name}】（${tr.desc}），已收入宝库！`;
        this.addLog(msg, 'important');
        return { ok: true, msg, highlight: true };
      }

      // 3. Fallback: discover gold / rice stash or local volunteer
      if (Math.random() < 0.6) {
        const bonusGold = randInt(70, 160);
        const bonusFood = randInt(100, 220);
        city.gold += bonusGold;
        city.food += bonusFood;
        const msg = `${gen.name}巡访${city.name}乡绅，获赠军资 ${bonusGold} 金、${bonusFood} 粮。`;
        this.addLog(msg, 'good');
        return { ok: true, msg };
      }

      const msg = `${gen.name}遍访${city.name}山野，暂未觅得隐士，却增进了见闻。`;
      this.addLog(msg, 'normal');
      return { ok: true, msg };
    }

    // Classic 霸王大陆 读书/学问 system!
    study(cityId, genId) {
      const chk = this.consumeOrder(cityId, genId);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      if (city.gold < 80) return { ok: false, msg: '求学延师需要 80 金。' };

      const gen = this.getGeneral(genId);
      if (gen.intel >= 100) return { ok: false, msg: `${gen.name}已学究天人，智力满值 100！` };

      const beforeSkills = this.getUnlockedStratagems(gen).map(s => s.name);
      const gain = randInt(3, 6);
      city.gold -= 80;
      gen.intel = clamp(gen.intel + gain, 1, 100);
      this.gainExp(gen, 35);
      this.markOrderUsed(genId);

      const afterSkills = this.getUnlockedStratagems(gen).map(s => s.name);
      const newlyUnlocked = afterSkills.filter(n => !beforeSkills.includes(n));

      let msg = `📚 ${gen.name}在${city.name}闭门研读兵书，智力 +${gain}（当前 ${gen.intel}）！`;
      if (newlyUnlocked.length > 0) {
        msg += ` 领悟新计谋：【${newlyUnlocked.join('、')}】！`;
      }
      this.addLog(msg, newlyUnlocked.length > 0 ? 'important' : 'good');
      return { ok: true, msg };
    }

    train(cityId, genId) {
      const chk = this.consumeOrder(cityId, genId);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      if (city.gold < 60) return { ok: false, msg: '演武校场耗费 60 金。' };

      const gen = this.getGeneral(genId);
      const warGain = gen.war < 100 ? randInt(1, 3) : 0;
      city.gold -= 60;
      gen.war = clamp(gen.war + warGain, 1, 100);
      const leveled = this.gainExp(gen, 55);
      this.markOrderUsed(genId);

      let msg = `🥋 ${gen.name}在${city.name}校场演武操练，经验大幅提升${warGain ? `，武力 +${warGain}` : ''}！`;
      if (leveled) msg += ` 晋升至 Lv.${gen.level}！`;
      this.addLog(msg, leveled ? 'important' : 'good');
      return { ok: true, msg };
    }

    reward(cityId, genId) {
      const chk = this.consumeOrder(cityId, null);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      if (city.gold < 60) return { ok: false, msg: '赏赐需消耗 60 金。' };

      const gen = this.getGeneral(genId);
      if (!gen || gen.city !== cityId) return { ok: false, msg: '武将不在此城。' };
      city.gold -= 60;
      const gain = randInt(10, 18);
      gen.loyalty = clamp(gen.loyalty + gain, 0, 100);
      this.markOrderUsed(null);

      const msg = `赐予${gen.name}金帛美酒，忠诚度 +${gain}（当前 ${gen.loyalty}）。`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    equipTreasure(genId, treasureId) {
      const gen = this.getGeneral(genId);
      if (!gen || gen.faction !== this.state.playerFactionId) return { ok: false, msg: '只能给己方武将装备宝物。' };
      const tr = this.getTreasure(treasureId);
      if (!tr) return { ok: false, msg: '未找到宝物。' };
      const idx = this.state.inventory.indexOf(treasureId);
      if (idx === -1) return { ok: false, msg: '宝库中无此宝物。' };
      // Old saves with an equipped treasure have already received this reward.
      const firstGift = !gen.treasureRewarded && !gen.treasureId;

      // Return previous treasure if any
      if (gen.treasureId) {
        this.state.inventory.push(gen.treasureId);
      }
      this.state.inventory.splice(idx, 1);
      gen.treasureId = treasureId;
      gen.treasureRewarded = true;
      if (firstGift) gen.loyalty = clamp(gen.loyalty + 8, 0, 100);

      const msg = `将传世至宝【${tr.name}】赐予${gen.name}（${tr.desc}）${firstGift ? '，首次受赐忠诚 +8！' : '，更换装备不重复增加忠诚。'}`;
      this.addLog(msg, 'important');
      return { ok: true, msg };
    }

    espionage(fromCityId, targetCityId, actorGenId, targetGenId) {
      const chk = this.consumeOrder(fromCityId, actorGenId);
      if (!chk.ok) return chk;
      const fromCity = this.getCity(fromCityId);
      if (fromCity.gold < 100) return { ok: false, msg: '实施离间招揽需准备 100 金活动经费。' };

      const actor = this.getGeneral(actorGenId);
      const target = this.getGeneral(targetGenId);
      if (!target || target.city !== targetCityId) return { ok: false, msg: '目标武将不存在。' };
      if (target.isLord) return { ok: false, msg: '无法策反敌方君主！' };

      fromCity.gold -= 100;
      this.markOrderUsed(actorGenId);
      this.gainExp(actor, 30);

      const aSt = this.getGeneralStats(actor);
      const tSt = this.getGeneralStats(target);

      // Direct defection if loyalty <= 72
      const defectChance = clamp((aSt.intel - tSt.intel * 0.45 + (90 - target.loyalty) * 1.4) / 140, 0.1, 0.85);
      if (target.loyalty <= 78 && Math.random() < defectChance) {
        target.faction = this.state.playerFactionId;
        target.city = fromCityId;
        target.loyalty = 86;
        target.troops = Math.max(400, Math.floor(target.troops * 0.65));
        const msg = `🕵️ 妙计得售！${actor.name}巧舌如簧，成功策反敌将【${target.name}】携部曲投奔${fromCity.name}！`;
        this.addLog(msg, 'important');
        return { ok: true, msg, highlight: true };
      }

      // Otherwise lower loyalty
      const drop = clamp(Math.round(8 + (aSt.intel - tSt.intel * 0.35) / 6 + randInt(0, 6)), 6, 22);
      target.loyalty = clamp(target.loyalty - drop, 20, 100);
      const msg = `${actor.name}潜入${this.getCity(targetCityId).name}散布谣言，${target.name}对旧主猜忌渐生，忠诚 -${drop}（现 ${target.loyalty}）！`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    // ==================== MILITARY ACTIONS ====================
    switchTroopType(cityId, genId, newType) {
      const chk = this.consumeOrder(cityId, null);
      if (!chk.ok) return chk;
      const city = this.getCity(cityId);
      const gen = this.getGeneral(genId);
      if (!BWDL.TROOP_TYPES[newType]) return { ok: false, msg: '无效兵种。' };
      if (gen.troopType === newType) return { ok: false, msg: `${gen.name}当前已是${BWDL.TROOP_TYPES[newType].name}。` };
      if (city.gold < 60) return { ok: false, msg: '换装整编需消耗 60 金。' };

      city.gold -= 60;
      gen.troopType = newType;
      this.markOrderUsed(null);

      const msg = `${gen.name}部曲换装整编为【${BWDL.TROOP_TYPES[newType].name}】！`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    transport(fromCityId, toCityId, { gold = 0, food = 0, genIds = [] }) {
      const chk = this.consumeOrder(fromCityId, null);
      if (!chk.ok) return chk;
      const from = this.getCity(fromCityId);
      const to = this.getCity(toCityId);
      if (!to || to.owner !== this.state.playerFactionId) return { ok: false, msg: '目标必须是相邻己方城池。' };
      if (!from.neighbors.includes(toCityId)) return { ok: false, msg: '两城不相邻，无法直接输送。' };

      const gAmt = clamp(Math.floor(gold), 0, from.gold);
      const fAmt = clamp(Math.floor(food), 0, from.food);
      const curGens = this.getCityGenerals(fromCityId);
      if (genIds.length >= curGens.length && curGens.length > 0 && genIds.length > 0) {
        return { ok: false, msg: '至少需留一名武将镇守原城！' };
      }

      from.gold -= gAmt;
      to.gold += gAmt;
      from.food -= fAmt;
      to.food += fAmt;
      genIds.forEach(gid => {
        const g = this.getGeneral(gid);
        if (g && g.city === fromCityId) {
          g.city = toCityId;
          g.acted = true;
        }
      });

      this.markOrderUsed(null);
      const msg = `从${from.name}调运 ${gAmt} 金、${fAmt} 粮${genIds.length ? `及 ${genIds.length} 名武将` : ''}驰援${to.name}。`;
      this.addLog(msg, 'good');
      return { ok: true, msg };
    }

    autoManageCity(cityId) {
      const gens = this.getCityGenerals(cityId).filter(g => !g.acted);
      if (gens.length === 0) return { ok: false, msg: '本城已无未行动的武将。' };
      const city = this.getCity(cityId);
      // Pick highest intel general
      gens.sort((a, b) => b.intel - a.intel);
      const gen = gens[0];
      if (city.gov < 75 && city.food >= 100) return this.charity(cityId, gen.id);
      if (city.land <= city.comm && city.land < 100 && city.gold >= 50) return this.developLand(cityId, gen.id);
      if (city.comm < 100 && city.gold >= 50) return this.developComm(cityId, gen.id);
      if (city.def < 90 && city.gold >= 80) return this.fortify(cityId, gen.id);
      return this.search(cityId, gen.id);
    }

    // ==================== BATTLE RESULT APPLICATION ====================
    applyBattleResult(result) {
      const {
        winner, // 'attacker' | 'defender'
        targetCityId,
        fromCityId,
        attackerFactionId,
        defenderFactionId,
        attackerStats, // [{ id, troops, expGained }]
        defenderStats, // [{ id, troops, expGained }]
        remainingAttackerFood,
        remainingDefenderFood,
        capturedGeneralIds // enemy generals captured by winner
      } = result;

      const targetCity = this.getCity(targetCityId);
      const fromCity = fromCityId ? this.getCity(fromCityId) : null;
      const pending = this.state.pendingDefense;
      if (pending && pending.targetCityId === targetCityId &&
          pending.fromCityId === fromCityId && pending.attackerFactionId === attackerFactionId &&
          pending.defenderFactionId === defenderFactionId) {
        this.state.pendingDefense = null;
      }

      // Update surviving troops & EXP (never inflate tiny pre-battle squads up to 100)
      attackerStats.forEach(s => {
        const g = this.getGeneral(s.id);
        if (!g) return;
        const floor = Math.max(1, Math.min(100, g.troops));
        g.troops = Math.max(floor, s.troops);
        this.gainExp(g, s.expGained || 40);
        g.acted = true;
      });
      defenderStats.forEach(s => {
        const g = this.getGeneral(s.id);
        if (!g) return;
        const floor = Math.max(1, Math.min(100, g.troops));
        g.troops = Math.max(floor, s.troops);
        this.gainExp(g, s.expGained || 35);
      });

      const atkFac = this.getFaction(attackerFactionId);
      const defFac = this.getFaction(defenderFactionId);

      if (winner === 'attacker') {
        targetCity.owner = attackerFactionId;
        targetCity.food = Math.max(200, Math.floor(remainingAttackerFood + targetCity.food * 0.45));
        targetCity.gov = clamp(targetCity.gov - 12, 35, 95);
        targetCity.def = clamp(targetCity.def - 10, 25, 100);

        // Move attackers into captured city
        attackerStats.forEach(s => {
          const g = this.getGeneral(s.id);
          if (g) g.city = targetCityId;
        });

        // Displace ALL surviving uncaptured defenders in the city (including 6th+ unengaged garrison)
        const defOtherCities = this.getFactionCities(defenderFactionId).filter(c => c.id !== targetCityId);
        const capturedSet = new Set(capturedGeneralIds || []);
        const displacedIds = new Set(defenderStats.map(s => s.id));
        if (defenderFactionId) {
          Object.values(this.state.generals).forEach(g => {
            if (g.faction === defenderFactionId && g.city === targetCityId) displacedIds.add(g.id);
          });
        }

        displacedIds.forEach(gid => {
          const g = this.getGeneral(gid);
          if (!g || capturedSet.has(g.id)) return;
          if (defOtherCities.length > 0) {
            g.city = defOtherCities[0].id;
            g.troops = Math.max(Math.min(200, g.troops), Math.floor(g.troops * 0.6));
          } else {
            // Faction wiped out!
            g.faction = null;
            g.troops = 400;
          }
        });

        this.addLog(`🏆 ${atkFac.name}大破${defFac.name}，成功攻克名城【${targetCity.name}】！`, 'important');
        if (defenderFactionId && defOtherCities.length === 0) {
          this.addLog(`💀 ${defFac.name}势力已覆灭，余部流散在野！`, 'important');
        }
      } else {
        // Defender holds!
        if (fromCity) {
          fromCity.food += Math.floor(remainingAttackerFood * 0.6);
        }
        targetCity.food = Math.max(150, Math.floor(remainingDefenderFood));
        this.addLog(`🛡️ ${defFac.name}死守【${targetCity.name}】，成功击退${atkFac.name}大军！`, attackerFactionId === this.state.playerFactionId ? 'danger' : 'good');
      }

      this.checkVictoryOrDefeat();
    }

    resolveCapturedGeneral(genId, decision, newFactionId, cityId) {
      const g = this.getGeneral(genId);
      if (!g) return '';
      if (decision === 'recruit') {
        g.faction = newFactionId;
        g.city = cityId;
        g.isLord = false;
        g.loyalty = 82;
        g.troops = Math.max(400, g.troops);
        const msg = `俘将【${g.name}】感佩大义，正式归降入幕！`;
        this.addLog(msg, 'important');
        return msg;
      } else if (decision === 'release') {
        const other = this.getFactionCities(g.faction).filter(c => c.id !== cityId);
        if (other.length > 0) {
          g.city = other[0].id;
        } else {
          g.faction = null;
          g.city = cityId;
        }
        const city = this.getCity(cityId);
        city.gov = clamp(city.gov + 5, 0, 100);
        const msg = `义释【${g.name}】，仁德远播，${city.name}民心 +5！`;
        this.addLog(msg, 'good');
        return msg;
      } else {
        // Execute -> remove from map (mark exiled)
        g.faction = '__dead__';
        g.city = null;
        const msg = `斩杀敌将【${g.name}】以儆效尤！`;
        this.addLog(msg, 'danger');
        return msg;
      }
    }

    checkVictoryOrDefeat() {
      const totalCities = Object.keys(this.state.cities).length;
      const myCities = this.getFactionCities(this.state.playerFactionId).length;
      if (myCities === totalCities) {
        this.state.gameOver = 'victory';
        this.addLog(`👑 普天之下莫非王土！${this.getFaction(this.state.playerFactionId).name}一统九州，成就千秋霸业！`, 'important');
      } else if (myCities === 0) {
        this.state.gameOver = 'defeat';
        this.addLog(`💔 城池尽失，霸业未成，唯有来日再图东山再起……`, 'danger');
      }
    }

    // ==================== END TURN & AI ENGINE ====================
    endTurn(onPlayerAttacked) {
      if (this.state.gameOver) return;
      if (this.state.pendingDefense) {
        if (onPlayerAttacked) onPlayerAttacked(this.state.pendingDefense);
        return;
      }

      // 1. Advance month
      this.state.month += 1;
      if (this.state.month > 12) {
        this.state.month = 1;
        this.state.year += 1;
      }

      // 2. Dynamic rice market price (7 to 16 gold per 100 rice)
      this.state.ricePrice = clamp(this.state.ricePrice + randInt(-2, 2), 7, 16);

      // 3. Reset general acted flags & refresh orders based on city count
      Object.values(this.state.generals).forEach(g => {
        g.acted = false;
      });
      const myCityCount = this.getFactionCities(this.state.playerFactionId).length;
      this.state.maxOrders = clamp(4 + myCityCount, 5, 12);
      this.state.ordersLeft = this.state.maxOrders;

      // 4. Monthly upkeep & Seasonal Income
      let totalTax = 0;
      let totalHarvest = 0;
      Object.values(this.state.cities).forEach(city => {
        if (!city.owner) return;
        const troops = this.getCityTroops(city.id);
        const upkeepFood = Math.floor(troops * 0.045);

        // Spring Tax (April)
        if (this.state.month === 4) {
          const tax = Math.floor(city.comm * 6.5 + (city.pop / 380) * (city.gov / 100));
          city.gold += tax;
          if (city.owner === this.state.playerFactionId) totalTax += tax;
        }
        // Autumn Harvest (October)
        if (this.state.month === 10) {
          const harvest = Math.floor(city.land * 11 + (city.pop / 240) * (city.gov / 100));
          city.food += harvest;
          if (city.owner === this.state.playerFactionId) totalHarvest += harvest;
        }
        // Buy before upkeep, so solvent AI cities do not starve needlessly.
        if (city.owner !== this.state.playerFactionId) this.ensureAIFood(city, upkeepFood);
        // Harvest is available before this month's upkeep. Both player and AI
        // suffer proportional desertion (up to 10%) when food runs short.
        const shortage = Math.max(0, upkeepFood - city.food);
        city.food = Math.max(0, city.food - upkeepFood);
        if (shortage > 0) {
          const rate = 0.1 * shortage / upkeepFood;
          let deserters = 0;
          this.getCityGenerals(city.id).forEach(gen => {
            const loss = Math.min(Math.max(0, gen.troops - 1), Math.ceil(gen.troops * rate));
            gen.troops -= loss;
            deserters += loss;
          });
          const govLoss = Math.round(5 * shortage / upkeepFood);
          city.gov = clamp(city.gov - govLoss, 0, 100);
          if (city.owner === this.state.playerFactionId) {
            this.addLog(`🌾 ${city.name}军粮短缺 ${shortage} 石，逃兵 ${deserters} 人，统治度 -${govLoss}！`, 'danger');
          }
        }
        // Small monthly steady trickle so gameplay flows smoothly
        city.gold += Math.floor(city.comm * 0.9);
        city.pop += Math.floor(city.gov * 8);
      });

      if (this.state.month === 4) {
        this.addLog(`🌸 春季赋税入库！我军共收税银 ${totalTax} 金。`, 'important');
      } else if (this.state.month === 10) {
        this.addLog(`🌾 秋季大丰收！我军共征粮草 ${totalHarvest} 石。`, 'important');
      }

      // 5. AI Factions take actions
      const pendingPlayerDefense = this.runAITurns();
      this.state.pendingDefense = pendingPlayerDefense;

      this.checkVictoryOrDefeat();
      // Persist the advanced month and the invasion before showing a blocking modal.
      if (pendingPlayerDefense) this.saveGame();
      if (pendingPlayerDefense && onPlayerAttacked) {
        onPlayerAttacked(pendingPlayerDefense);
      }
    }

    ensureAIFood(city, upkeepFood) {
      if (!city.owner || city.owner === this.state.playerFactionId || upkeepFood <= 0) return;
      if (city.food >= upkeepFood * 2) return;
      // Same market price and 100-food lots as player trades; no free resources.
      const price = this.state.ricePrice;
      const lots = Math.min(Math.ceil((upkeepFood * 3 - city.food) / 100), Math.floor(city.gold / price));
      if (lots <= 0) return;
      city.gold -= lots * price;
      city.food += lots * 100;
    }

    runAITurns() {
      let playerDefenseBattle = null;
      const aiFactions = BWDL.FACTIONS.filter(f => f.id !== this.state.playerFactionId);

      for (const fac of aiFactions) {
        const cities = this.getFactionCities(fac.id);
        if (cities.length === 0) continue;

        // Develop & recruit in each AI city
        for (const city of cities) {
          const gens = this.getCityGenerals(city.id);
          if (gens.length === 0) continue;

          if (city.gold >= 120 && Math.random() < 0.6) {
            city.gold -= 60;
            if (city.land < 88) city.land += randInt(2, 4);
            if (city.comm < 88) city.comm += randInt(2, 4);
          }

          // Recruit troops if below cap
          if (city.gold >= 150 && city.food >= 400) {
            const targetGen = gens[randInt(0, gens.length - 1)];
            const st = this.getGeneralStats(targetGen);
            if (targetGen.troops < st.maxTroops - 150) {
              const add = Math.min(250, st.maxTroops - targetGen.troops);
              targetGen.troops += add;
              city.gold -= Math.ceil(add * 0.22);
              city.food -= Math.ceil(add * 0.25);
            }
          }

          // Occasionally recruit local wild general
          const wild = this.getWildGenerals(city.id);
          if (wild.length > 0 && Math.random() < 0.14) {
            const recruited = wild[0];
            recruited.faction = fac.id;
            this.addLog(`传闻：${fac.name}在${city.name}礼贤下士，招得【${recruited.name}】！`, 'normal');
          }
        }

        // Consider launching 1 attack per turn if strong enough (start attacking from month 3+)
        const elapsedMonths = (this.state.year - 189) * 12 + this.state.month;
        if (elapsedMonths >= 3 && Math.random() < 0.34) {
          // Pick strongest border city
          for (const city of cities) {
            const gens = this.getCityGenerals(city.id).sort((a, b) => b.troops - a.troops);
            if (gens.length < 2 || city.food < 450) continue;
            const attackGens = gens.slice(0, Math.min(3, gens.length - 1));
            const atkPower = attackGens.reduce((s, g) => s + g.troops, 0);
            if (atkPower < 1400) continue;

            // Find weakest adjacent non-friendly city
            const targets = city.neighbors
              .map(nid => this.getCity(nid))
              .filter(nc => nc && nc.owner !== fac.id)
              .sort((a, b) => this.getCityTroops(a.id) - this.getCityTroops(b.id));

            if (targets.length === 0) continue;
            const target = targets[0];
            const defPower = this.getCityTroops(target.id);

            // Claim empty city easily
            if (!target.owner) {
              target.owner = fac.id;
              attackGens[0].city = target.id;
              this.addLog(`🚩 ${fac.name}派${attackGens[0].name}进驻无主之城【${target.name}】。`, 'normal');
              break;
            }

            if (atkPower > defPower * 1.18) {
              if (target.owner === this.state.playerFactionId) {
                const defGens = this.getCityGenerals(target.id);
                const sentFood = Math.min(Math.floor(city.food * 0.55), 750);
                if (defGens.length === 0) {
                  // Undefended player city falls immediately instead of launching a 0-unit battle
                  city.food -= sentFood;
                  this.addLog(`🚨 【${target.name}】城内无将留守，被${fac.name}大军乘虚占领！`, 'danger');
                  this.applyBattleResult({
                    winner: 'attacker',
                    targetCityId: target.id,
                    fromCityId: city.id,
                    attackerFactionId: fac.id,
                    defenderFactionId: this.state.playerFactionId,
                    attackerStats: attackGens.map(g => ({ id: g.id, troops: g.troops, expGained: 25 })),
                    defenderStats: [],
                    remainingAttackerFood: sentFood,
                    remainingDefenderFood: target.food,
                    capturedGeneralIds: []
                  });
                  break;
                }
                if (!playerDefenseBattle) {
                  // Trigger tactical defense battle for the player!
                  city.food -= sentFood;
                  playerDefenseBattle = {
                    targetCityId: target.id,
                    fromCityId: city.id,
                    attackerFactionId: fac.id,
                    defenderFactionId: this.state.playerFactionId,
                    attackerGenIds: attackGens.map(g => g.id),
                    defenderGenIds: defGens.slice(0, 5).map(g => g.id),
                    attackerFood: sentFood,
                    defenderFood: target.food,
                    isPlayerAttacker: false,
                    isPlayerDefender: true
                  };
                  this.addLog(`🚨 紧急军情！${fac.name}率大军自${city.name}直扑我方【${target.name}】！`, 'danger');
                  break;
                }
              } else if (target.owner !== this.state.playerFactionId) {
                // Simulate AI vs AI clash
                this.simulateAIBattle(city, target, attackGens);
                break;
              }
            }
          }
        }
      }

      return playerDefenseBattle;
    }

    simulateAIBattle(fromCity, targetCity, attackGens) {
      const defGens = this.getCityGenerals(targetCity.id);
      const atkScore = attackGens.reduce((s, g) => s + g.troops * (0.7 + g.war / 140), 0);
      const defScore = defGens.reduce((s, g) => s + g.troops * (0.75 + g.war / 140), 0) * (1 + targetCity.def / 260);
      const atkFac = this.getFaction(fromCity.owner);
      const defFac = this.getFaction(targetCity.owner);

      if (atkScore * (0.88 + Math.random() * 0.25) > defScore) {
        attackGens.forEach(g => { g.troops = Math.max(250, Math.floor(g.troops * 0.72)); });
        defGens.forEach(g => { g.troops = Math.max(150, Math.floor(g.troops * 0.45)); });
        this.applyBattleResult({
          winner: 'attacker',
          targetCityId: targetCity.id,
          fromCityId: fromCity.id,
          attackerFactionId: fromCity.owner,
          defenderFactionId: targetCity.owner,
          attackerStats: attackGens.map(g => ({ id: g.id, troops: g.troops, expGained: 45 })),
          defenderStats: defGens.map(g => ({ id: g.id, troops: g.troops, expGained: 25 })),
          remainingAttackerFood: 350,
          remainingDefenderFood: 200,
          capturedGeneralIds: []
        });
      } else {
        attackGens.forEach(g => { g.troops = Math.max(200, Math.floor(g.troops * 0.6)); });
        defGens.forEach(g => { g.troops = Math.max(250, Math.floor(g.troops * 0.78)); });
        this.addLog(`⚔️ ${atkFac.name}攻打${defFac.name}的${targetCity.name}，未能克城而退。`, 'normal');
      }
    }
  }

  BWDL.engine = new StrategyEngine();
})(window);
