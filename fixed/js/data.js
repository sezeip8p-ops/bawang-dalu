(function (global) {
  const BWDL = (global.BWDL = global.BWDL || {});

  // Troop Types & Counters
  BWDL.TROOP_TYPES = {
    infantry: { id: 'infantry', name: '步兵', icon: '🛡️', move: 4, range: 1, atkMod: 1.0, defMod: 1.15, strongAgainst: 'archer' },
    cavalry:  { id: 'cavalry',  name: '骑兵', icon: '🐎', move: 5, range: 1, atkMod: 1.2, defMod: 0.95, strongAgainst: 'infantry' },
    archer:   { id: 'archer',   name: '弓兵', icon: '🏹', move: 4, range: 2, atkMod: 1.05, defMod: 0.85, strongAgainst: 'cavalry' }
  };

  // Terrain Types for Tactical Battlefield
  BWDL.TERRAINS = {
    plain:    { id: 'plain',    name: '平原', def: 0,  cost: { infantry: 1, cavalry: 1, archer: 1 }, color: '#1b2d3b', accent: '#243c4f', desc: '开阔地势，适合骑兵高速突击。' },
    forest:   { id: 'forest',   name: '森林', def: 20, cost: { infantry: 1, cavalry: 2, archer: 1 }, color: '#14332b', accent: '#1e5242', desc: '防御+20%，骑兵减速，但极易遭受【火计】重创！' },
    mountain: { id: 'mountain', name: '山地', def: 30, cost: { infantry: 2, cavalry: 3, archer: 2 }, color: '#2b2433', accent: '#483b57', desc: '防御+30%，通行艰难，可发动【落石】伏击。' },
    water:    { id: 'water',    name: '河流', def: -5, cost: { infantry: 2, cavalry: 3, archer: 2 }, color: '#102c4d', accent: '#1d568f', desc: '涉水行军困难，防御-5%，极易遭受【水计】袭击。' },
    camp:     { id: 'camp',     name: '营寨', def: 25, cost: { infantry: 1, cavalry: 1, archer: 1 }, color: '#3b2b1d', accent: '#75532c', desc: '防御+25%，每回合驻守可微幅恢复士气与体力。' },
    castle:   { id: 'castle',   name: '主城', def: 40, cost: { infantry: 1, cavalry: 1, archer: 1 }, color: '#3e2130', accent: '#9e3256', desc: '城池本阵！防御+40%，攻方占领主城即可直接克城！' }
  };

  // Stratagems (unlocked by Intelligence, inspired by Haō no Tairiku's 读书/学问 system)
  BWDL.STRATAGEMS = [
    { id: 'fire',    name: '火计', minInt: 55, cost: 16, range: 2, type: 'attack', desc: '烈火焚敌，森林地形伤害翻倍并点燃地块！' },
    { id: 'confuse', name: '疑心', minInt: 62, cost: 18, range: 2, type: 'debuff', desc: '动摇敌军军心，令目标下回合陷入混乱无法行动。' },
    { id: 'inspire', name: '鼓舞', minInt: 50, cost: 15, range: 2, type: 'buff',   desc: '重振友军士气，恢复部分兵力与体力并提升斗志。' },
    { id: 'water',   name: '水计', minInt: 72, cost: 22, range: 2, type: 'attack', desc: '引水淹敌，对河流及邻近水域敌军造成毁灭打击！' },
    { id: 'rock',    name: '落石', minInt: 75, cost: 22, range: 2, type: 'attack', desc: '借山地滚木礌石轰击，山地与周边敌军重伤。' },
    { id: 'inferno', name: '业火炎阵', minInt: 88, cost: 30, range: 3, type: 'attack', desc: '顶级军师绝计！超远程焚天烈焰，无视地形重创敌军。' }
  ];

  // Legendary Treasures (found via 搜索)
  BWDL.TREASURES = [
    { id: 't_qinglong', name: '青龙偃月刀', stat: 'war', bonus: 7, desc: '重八十二斤，武力+7' },
    { id: 't_fangtian', name: '方天画戟',   stat: 'war', bonus: 8, desc: '天下无双神戟，武力+8' },
    { id: 't_zhangba',  name: '丈八蛇矛',   stat: 'war', bonus: 6, desc: '虎牢关破敌神矛，武力+6' },
    { id: 't_yitian',   name: '倚天剑',     stat: 'war', bonus: 6, desc: '曹孟德佩剑，武力+6' },
    { id: 't_qinggang', name: '青釭剑',     stat: 'war', bonus: 5, desc: '削铁如泥宝剑，武力+5' },
    { id: 't_chitu',    name: '赤兔马',     stat: 'war', bonus: 5, desc: '日行千里宝马，武力+5' },
    { id: 't_dilu',     name: '的卢马',     stat: 'virtue', bonus: 6, desc: '跃檀溪名驹，德行+6' },
    { id: 't_sunzi',    name: '孙子兵法',   stat: 'intel', bonus: 8, desc: '兵家至宝，智力+8' },
    { id: 't_mengde',   name: '孟德新书',   stat: 'intel', bonus: 6, desc: '兵略秘籍，智力+6' },
    { id: 't_taiping',  name: '太平要术',   stat: 'intel', bonus: 7, desc: '奇门遁甲奇书，智力+7' },
    { id: 't_yuxi',     name: '传国玉玺',   stat: 'virtue', bonus: 10, desc: '受命于天既寿永昌，德行+10' },
    { id: 't_bagua',    name: '羽扇纶巾',   stat: 'intel', bonus: 5, desc: '名士风雅，智力+5' }
  ];

  // Playable + AI Factions (189 AD 群雄割据)
  BWDL.FACTIONS = [
    {
      id: 'liubei', name: '刘备', title: '汉室宗亲', color: '#34e89e', playable: true, difficulty: '★★★★☆',
      motto: '虽仅据平原孤城，然有关张万人之敌，更可寻访赵云、卧龙逆天改命！',
      desc: '开局仅1城（平原），经济紧张但武将质量极高，最经典的霸王大陆逆袭体验。'
    },
    {
      id: 'caocao', name: '曹操', title: '乱世枭雄', color: '#38bdf8', playable: true, difficulty: '★★☆☆☆',
      motto: '挟中原腹地之利，文有荀彧郭嘉，武有夏侯曹氏宗亲，志在扫平宇内！',
      desc: '开局坐拥许昌、陈留两城，兵精粮足、人才济济，最适合纵横中原。'
    },
    {
      id: 'sunjian', name: '孙坚', title: '江东猛虎', color: '#fb923c', playable: true, difficulty: '★★★☆☆',
      motto: '雄踞江东与长沙，水陆并进，静待周瑜、太史慈共成霸业！',
      desc: '开局控建业、长沙两城，地势安稳易守难攻，后发制人。'
    },
    {
      id: 'dongzhuo', name: '董卓', title: '西凉霸主', color: '#ff4769', playable: true, difficulty: '★☆☆☆☆',
      motto: '坐镇洛阳长安双都，麾下吕布、张辽天下无双，然四周皆敌！',
      desc: '开局拥有洛阳、长安两大雄城与吕布无双战力，但统治度低且四面受敌。'
    },
    {
      id: 'yuanshao', name: '袁绍', title: '四世三公', color: '#facc15', playable: true, difficulty: '★★☆☆☆',
      motto: '河北名门，据邺城、南皮沃土，颜良文丑威震河朔！',
      desc: '开局富庶，兵力充沛，向南可直取中原，向北可并吞幽州。'
    },
    {
      id: 'mateng', name: '马腾', title: '西凉铁骑', color: '#c084fc', playable: true, difficulty: '★★★☆☆',
      motto: '西凉精骑冠绝天下，马超、庞德冲锋陷阵势不可挡！',
      desc: '偏居西凉一隅，骑兵精锐，直扑长安即可入主关中。'
    },
    {
      id: 'liubiao', name: '刘表', title: '荆州牧', color: '#2dd4bf', playable: false, difficulty: '★★★☆☆',
      motto: '据荆襄九郡，坐观天下之变。',
      desc: '割据荆州襄阳与江陵。'
    },
    {
      id: 'liuzhang', name: '刘璋', title: '益州牧', color: '#a3e635', playable: false, difficulty: '★★★☆☆',
      motto: '天府之国，易守难攻。',
      desc: '据守成都与汉中。'
    }
  ];

  // Thirty-city campaign; stable original IDs preserve old saves.
  BWDL.CITIES = [
    { id: 'youzhou',  name: '北平', x: 745, y: 112, owner: null,       gold: 350, food: 650,  pop: 45000, land: 42, comm: 38, gov: 72, def: 45, theme: 'plain',    neighbors: ['nanpi', 'ye'] },
    { id: 'nanpi',    name: '南皮', x: 740, y: 195, owner: 'yuanshao', gold: 520, food: 900,  pop: 62000, land: 55, comm: 50, gov: 78, def: 52, theme: 'plain',    neighbors: ['youzhou', 'ye', 'pingyuan'] },
    { id: 'ye',       name: '邺城', x: 645, y: 205, owner: 'yuanshao', gold: 760, food: 1200, pop: 88000, land: 68, comm: 66, gov: 80, def: 65, theme: 'plain',    neighbors: ['youzhou', 'nanpi', 'pingyuan', 'luoyang', 'chenliu'] },
    { id: 'pingyuan', name: '平原', x: 725, y: 272, owner: 'liubei',   gold: 460, food: 880,  pop: 56000, land: 50, comm: 46, gov: 88, def: 50, theme: 'forest',   neighbors: ['nanpi', 'ye', 'chenliu', 'xuzhou'] },
    { id: 'xuzhou',   name: '徐州', x: 788, y: 348, owner: null,       gold: 500, food: 950,  pop: 64000, land: 58, comm: 52, gov: 74, def: 55, theme: 'water',    neighbors: ['pingyuan', 'chenliu', 'shouchun', 'jianye'] },
    { id: 'chenliu',  name: '陈留', x: 652, y: 298, owner: 'caocao',   gold: 620, food: 1050, pop: 76000, land: 60, comm: 58, gov: 80, def: 58, theme: 'plain',    neighbors: ['ye', 'pingyuan', 'xuzhou', 'xuchang', 'luoyang'] },
    { id: 'xuchang',  name: '许昌', x: 618, y: 372, owner: 'caocao',   gold: 740, food: 1250, pop: 92000, land: 66, comm: 68, gov: 82, def: 66, theme: 'plain',    neighbors: ['chenliu', 'luoyang', 'xiangyang', 'shouchun'] },
    { id: 'luoyang',  name: '洛阳', x: 520, y: 302, owner: 'dongzhuo', gold: 980, food: 1450, pop: 120000, land: 72, comm: 78, gov: 56, def: 78, theme: 'mountain', neighbors: ['ye', 'chenliu', 'xuchang', 'changan', 'xiangyang'] },
    { id: 'changan',  name: '长安', x: 382, y: 306, owner: 'dongzhuo', gold: 860, food: 1300, pop: 105000, land: 68, comm: 70, gov: 60, def: 75, theme: 'mountain', neighbors: ['luoyang', 'xiliang', 'hanzhong'] },
    { id: 'xiliang',  name: '西凉', x: 220, y: 222, owner: 'mateng',   gold: 560, food: 920,  pop: 58000, land: 48, comm: 45, gov: 82, def: 60, theme: 'mountain', neighbors: ['changan', 'hanzhong'] },
    { id: 'hanzhong', name: '汉中', x: 342, y: 404, owner: 'liuzhang', gold: 520, food: 960,  pop: 60000, land: 56, comm: 48, gov: 76, def: 66, theme: 'mountain', neighbors: ['xiliang', 'changan', 'chengdu', 'xiangyang'] },
    { id: 'chengdu',  name: '成都', x: 268, y: 506, owner: 'liuzhang', gold: 840, food: 1500, pop: 110000, land: 80, comm: 74, gov: 82, def: 70, theme: 'forest',   neighbors: ['hanzhong', 'jiangling'] },
    { id: 'xiangyang',name: '襄阳', x: 522, y: 432, owner: 'liubiao',  gold: 680, food: 1180, pop: 84000, land: 66, comm: 62, gov: 80, def: 64, theme: 'water',    neighbors: ['luoyang', 'xuchang', 'hanzhong', 'jiangling', 'shouchun'] },
    { id: 'jiangling',name: '江陵', x: 472, y: 516, owner: 'liubiao',  gold: 540, food: 1000, pop: 68000, land: 60, comm: 55, gov: 76, def: 58, theme: 'water',    neighbors: ['chengdu', 'xiangyang', 'changsha'] },
    { id: 'shouchun', name: '寿春', x: 716, y: 424, owner: null,       gold: 520, food: 940,  pop: 66000, land: 58, comm: 56, gov: 70, def: 56, theme: 'water',    neighbors: ['xuzhou', 'xuchang', 'xiangyang', 'jianye', 'changsha'] },
    { id: 'jianye',   name: '建业', x: 828, y: 468, owner: 'sunjian',  gold: 800, food: 1320, pop: 98000, land: 70, comm: 75, gov: 84, def: 68, theme: 'water',    neighbors: ['xuzhou', 'shouchun', 'changsha'] },
    { id: 'changsha', name: '长沙', x: 620, y: 558, owner: 'sunjian',  gold: 560, food: 1040, pop: 70000, land: 62, comm: 56, gov: 80, def: 58, theme: 'forest',   neighbors: ['jiangling', 'shouchun', 'jianye'] }
  ];

  const expansionCities = [
    ['liaodong', '辽东', 915, 95, 'forest', ['youzhou']],
    ['jinyang', '晋阳', 550, 125, 'mountain', ['youzhou', 'shangdang', 'ye']],
    ['shangdang', '上党', 515, 195, 'mountain', ['jinyang', 'ye', 'luoyang', 'changan']],
    ['beihai', '北海', 895, 260, 'water', ['pingyuan', 'xuzhou', 'nanpi']],
    ['puyang', '濮阳', 700, 315, 'plain', ['pingyuan', 'chenliu', 'xuzhou', 'ye']],
    ['runan', '汝南', 660, 425, 'plain', ['xuchang', 'shouchun', 'jiangxia', 'wancheng']],
    ['wancheng', '宛城', 505, 355, 'plain', ['luoyang', 'xuchang', 'xiangyang', 'runan']],
    ['jiangxia', '江夏', 590, 485, 'water', ['xiangyang', 'jiangling', 'changsha', 'runan', 'lujiang']],
    ['lujiang', '庐江', 770, 500, 'water', ['shouchun', 'jianye', 'jiangxia']],
    ['wujun', '吴郡', 930, 525, 'water', ['jianye', 'lujiang']],
    ['wuling', '武陵', 420, 565, 'forest', ['jiangling', 'changsha', 'chengdu', 'yunnan']],
    ['yunnan', '云南', 240, 535, 'forest', ['chengdu', 'wuling', 'yongchang']],
    ['yongchang', '永昌', 120, 570, 'mountain', ['yunnan', 'chengdu']]
  ];
  expansionCities.forEach(([id, name, x, y, theme, neighbors], i) => {
    BWDL.CITIES.push({ id, name, x, y, owner: null, gold: 260 + (i % 4) * 60,
      food: 650 + (i % 5) * 80, pop: 38000 + (i % 6) * 5000,
      land: 42 + i % 7 * 3, comm: 38 + i % 6 * 4, gov: 72, def: 45 + i % 4 * 4,
      theme, neighbors });
  });
  const positions = {
    youzhou: [800, 110], nanpi: [765, 185], ye: [650, 205], pingyuan: [785, 260],
    xuzhou: [830, 345], chenliu: [610, 315], xuchang: [600, 385], luoyang: [500, 280],
    changan: [390, 270], xiliang: [210, 160], hanzhong: [350, 355], chengdu: [240, 440],
    xiangyang: [460, 415], jiangling: [450, 490], shouchun: [750, 425],
    jianye: [880, 450], changsha: [575, 575]
  };
  const cityIndex = new Map(BWDL.CITIES.map(c => [c.id, c]));
  BWDL.CITIES.forEach(city => {
    if (positions[city.id]) [city.x, city.y] = positions[city.id];
    city.neighbors.forEach(id => {
      const other = cityIndex.get(id);
      if (other && !other.neighbors.includes(city.id)) other.neighbors.push(city.id);
    });
  });

  // Historical Generals (assigned to starting cities, plus 'wild' in-the-wild heroes discovered via 搜索!)
  BWDL.GENERALS = [
    // 刘备
    { id: 'g_liubei',   name: '刘备', faction: 'liubei', city: 'pingyuan', isLord: true,  war: 78, intel: 80, virtue: 98, loyalty: 100, troopType: 'infantry', troops: 900,  ult: '仁德剑舞' },
    { id: 'g_guanyu',   name: '关羽', faction: 'liubei', city: 'pingyuan', isLord: false, war: 97, intel: 81, virtue: 92, loyalty: 100, troopType: 'cavalry',  troops: 1100, ult: '青龙偃月斩' },
    { id: 'g_zhangfei', name: '张飞', faction: 'liubei', city: 'pingyuan', isLord: false, war: 98, intel: 42, virtue: 65, loyalty: 100, troopType: 'cavalry',  troops: 1000, ult: '长坂怒吼突' },
    { id: 'g_jianyong', name: '简雍', faction: 'liubei', city: 'pingyuan', isLord: false, war: 48, intel: 74, virtue: 76, loyalty: 95,  troopType: 'archer',   troops: 500,  ult: '急射连珠' },

    // 曹操
    { id: 'g_caocao',    name: '曹操',   faction: 'caocao', city: 'xuchang', isLord: true,  war: 84, intel: 95, virtue: 88, loyalty: 100, troopType: 'cavalry',  troops: 1100, ult: '倚天霸王斩' },
    { id: 'g_xiahoudun', name: '夏侯惇', faction: 'caocao', city: 'xuchang', isLord: false, war: 92, intel: 66, virtue: 76, loyalty: 98,  troopType: 'cavalry',  troops: 950,  ult: '独眼烈枪' },
    { id: 'g_xunyu',     name: '荀彧',   faction: 'caocao', city: 'xuchang', isLord: false, war: 45, intel: 96, virtue: 90, loyalty: 96,  troopType: 'archer',   troops: 700,  ult: '王佐奇谋' },
    { id: 'g_xiahouyuan',name: '夏侯渊', faction: 'caocao', city: 'chenliu', isLord: false, war: 91, intel: 64, virtue: 74, loyalty: 96,  troopType: 'archer',   troops: 950,  ult: '疾风神射' },
    { id: 'g_caoren',    name: '曹仁',   faction: 'caocao', city: 'chenliu', isLord: false, war: 88, intel: 75, virtue: 80, loyalty: 98,  troopType: 'infantry', troops: 950,  ult: '铁壁八门阵' },
    { id: 'g_yujin',     name: '于禁',   faction: 'caocao', city: 'chenliu', isLord: false, war: 82, intel: 72, virtue: 70, loyalty: 86,  troopType: 'infantry', troops: 750,  ult: '严阵突击' },

    // 孙坚
    { id: 'g_sunjian',  name: '孙坚', faction: 'sunjian', city: 'jianye',   isLord: true,  war: 93, intel: 78, virtue: 86, loyalty: 100, troopType: 'cavalry',  troops: 1100, ult: '古锭猛虎斩' },
    { id: 'g_sunce',    name: '孙策', faction: 'sunjian', city: 'jianye',   isLord: false, war: 95, intel: 76, virtue: 84, loyalty: 100, troopType: 'cavalry',  troops: 1000, ult: '小霸王破阵' },
    { id: 'g_chengpu',  name: '程普', faction: 'sunjian', city: 'jianye',   isLord: false, war: 84, intel: 78, virtue: 82, loyalty: 96,  troopType: 'infantry', troops: 850,  ult: '铁脊蛇矛' },
    { id: 'g_huanggai', name: '黄盖', faction: 'sunjian', city: 'changsha', isLord: false, war: 86, intel: 74, virtue: 80, loyalty: 97,  troopType: 'infantry', troops: 900,  ult: '苦肉铁鞭' },
    { id: 'g_handang',  name: '韩当', faction: 'sunjian', city: 'changsha', isLord: false, war: 83, intel: 66, virtue: 75, loyalty: 94,  troopType: 'archer',   troops: 800,  ult: '解烦穿云箭' },

    // 董卓
    { id: 'g_dongzhuo', name: '董卓', faction: 'dongzhuo', city: 'luoyang', isLord: true,  war: 86, intel: 70, virtue: 30, loyalty: 100, troopType: 'cavalry',  troops: 1200, ult: '暴虐铁骑' },
    { id: 'g_lvbu',     name: '吕布', faction: 'dongzhuo', city: 'luoyang', isLord: false, war: 100, intel: 48, virtue: 32, loyalty: 72,  troopType: 'cavalry',  troops: 1300, ult: '鬼神无双乱舞' },
    { id: 'g_liru',     name: '李儒', faction: 'dongzhuo', city: 'luoyang', isLord: false, war: 42, intel: 92, virtue: 36, loyalty: 94,  troopType: 'archer',   troops: 700,  ult: '鸩毒诡计' },
    { id: 'g_huaxiong', name: '华雄', faction: 'dongzhuo', city: 'changan', isLord: false, war: 91, intel: 54, virtue: 55, loyalty: 88,  troopType: 'cavalry',  troops: 1000, ult: '汜水狂斩' },
    { id: 'g_zhangliao',name: '张辽', faction: 'dongzhuo', city: 'changan', isLord: false, war: 93, intel: 84, virtue: 85, loyalty: 76,  troopType: 'cavalry',  troops: 950,  ult: '逍遥津疾袭' },
    { id: 'g_lijue',    name: '李傕', faction: 'dongzhuo', city: 'changan', isLord: false, war: 79, intel: 56, virtue: 40, loyalty: 84,  troopType: 'infantry', troops: 850,  ult: '西凉乱战' },

    // 袁绍
    { id: 'g_yuanshao', name: '袁绍', faction: 'yuanshao', city: 'ye',    isLord: true,  war: 76, intel: 76, virtue: 82, loyalty: 100, troopType: 'infantry', troops: 1100, ult: '河北大军压境' },
    { id: 'g_yanliang', name: '颜良', faction: 'yuanshao', city: 'ye',    isLord: false, war: 94, intel: 50, virtue: 62, loyalty: 92,  troopType: 'cavalry',  troops: 1000, ult: '白马狂刀' },
    { id: 'g_tianfeng', name: '田丰', faction: 'yuanshao', city: 'ye',    isLord: false, war: 44, intel: 93, virtue: 82, loyalty: 90,  troopType: 'archer',   troops: 700,  ult: '直谏破局' },
    { id: 'g_wenchou',  name: '文丑', faction: 'yuanshao', city: 'nanpi', isLord: false, war: 93, intel: 48, virtue: 60, loyalty: 92,  troopType: 'cavalry',  troops: 1000, ult: '延津破枪' },
    { id: 'g_zhanghe',  name: '张郃', faction: 'yuanshao', city: 'nanpi', isLord: false, war: 90, intel: 76, virtue: 76, loyalty: 82,  troopType: 'infantry', troops: 900,  ult: '巧变连环击' },
    { id: 'g_jushou',   name: '沮授', faction: 'yuanshao', city: 'nanpi', isLord: false, war: 50, intel: 92, virtue: 84, loyalty: 92,  troopType: 'archer',   troops: 650,  ult: '河朔奇策' },

    // 马腾
    { id: 'g_mateng',   name: '马腾', faction: 'mateng', city: 'xiliang', isLord: true,  war: 86, intel: 70, virtue: 84, loyalty: 100, troopType: 'cavalry',  troops: 1000, ult: '凉州冲阵' },
    { id: 'g_machao',   name: '马超', faction: 'mateng', city: 'xiliang', isLord: false, war: 97, intel: 60, virtue: 74, loyalty: 100, troopType: 'cavalry',  troops: 1100, ult: '锦马超神枪' },
    { id: 'g_pangde',   name: '庞德', faction: 'mateng', city: 'xiliang', isLord: false, war: 93, intel: 66, virtue: 78, loyalty: 94,  troopType: 'cavalry',  troops: 950,  ult: '抬棺死战' },
    { id: 'g_hansui',   name: '韩遂', faction: 'mateng', city: 'xiliang', isLord: false, war: 78, intel: 79, virtue: 62, loyalty: 76,  troopType: 'archer',   troops: 800,  ult: '羌骑乱射' },

    // 刘表
    { id: 'g_liubiao',  name: '刘表', faction: 'liubiao', city: 'xiangyang', isLord: true,  war: 62, intel: 80, virtue: 84, loyalty: 100, troopType: 'infantry', troops: 900,  ult: '荆襄固守' },
    { id: 'g_huangzhong',name:'黄忠', faction: 'liubiao', city: 'xiangyang', isLord: false, war: 94, intel: 70, virtue: 86, loyalty: 80,  troopType: 'archer',   troops: 950,  ult: '百步穿杨斩' },
    { id: 'g_kuailiang',name: '蒯良', faction: 'liubiao', city: 'xiangyang', isLord: false, war: 42, intel: 88, virtue: 80, loyalty: 92,  troopType: 'archer',   troops: 650,  ult: '水乡策论' },
    { id: 'g_wenpin',   name: '文聘', faction: 'liubiao', city: 'jiangling', isLord: false, war: 86, intel: 72, virtue: 82, loyalty: 88,  troopType: 'infantry', troops: 900,  ult: '江夏铁盾' },
    { id: 'g_caimao',   name: '蔡瑁', faction: 'liubiao', city: 'jiangling', isLord: false, war: 75, intel: 74, virtue: 56, loyalty: 84,  troopType: 'archer',   troops: 850,  ult: '荆州水师齐射' },

    // 刘璋
    { id: 'g_liuzhang', name: '刘璋', faction: 'liuzhang', city: 'chengdu',  isLord: true,  war: 50, intel: 68, virtue: 76, loyalty: 100, troopType: 'infantry', troops: 850,  ult: '益州守御' },
    { id: 'g_zhangren', name: '张任', faction: 'liuzhang', city: 'chengdu',  isLord: false, war: 88, intel: 82, virtue: 84, loyalty: 95,  troopType: 'archer',   troops: 950,  ult: '落凤伏箭' },
    { id: 'g_yanyan',   name: '严颜', faction: 'liuzhang', city: 'chengdu',  isLord: false, war: 86, intel: 74, virtue: 88, loyalty: 90,  troopType: 'infantry', troops: 850,  ult: '断头老将刀' },
    { id: 'g_fazheng',  name: '法正', faction: 'liuzhang', city: 'hanzhong', isLord: false, war: 52, intel: 94, virtue: 68, loyalty: 74,  troopType: 'archer',   troops: 750,  ult: '奇兵绝谋' },
    { id: 'g_zhanglu',  name: '张鲁', faction: 'liuzhang', city: 'hanzhong', isLord: false, war: 66, intel: 78, virtue: 80, loyalty: 82,  troopType: 'infantry', troops: 850,  ult: '五斗米道阵' },

    // ==================== 在野名将 (Discoverable via 搜索!) ====================
    { id: 'g_zhaoyun',   name: '赵云',   faction: null, city: 'pingyuan',  isLord: false, war: 97, intel: 82, virtue: 94, loyalty: 95, troopType: 'cavalry',  troops: 600, ult: '七进七出龙胆枪' },
    { id: 'g_zhugeliang',name: '诸葛亮', faction: null, city: 'xiangyang', isLord: false, war: 55, intel: 100,virtue: 96, loyalty: 95, troopType: 'archer',   troops: 600, ult: '卧龙八阵天火' },
    { id: 'g_guojia',    name: '郭嘉',   faction: null, city: 'xuchang',   isLord: false, war: 42, intel: 98, virtue: 82, loyalty: 92, troopType: 'archer',   troops: 550, ult: '十胜奇策' },
    { id: 'g_dianwei',   name: '典韦',   faction: null, city: 'chenliu',   isLord: false, war: 96, intel: 46, virtue: 82, loyalty: 96, troopType: 'infantry', troops: 650, ult: '古之恶来双戟' },
    { id: 'g_xuchu',     name: '许褚',   faction: null, city: 'xuchang',   isLord: false, war: 96, intel: 44, virtue: 76, loyalty: 94, troopType: 'infantry', troops: 650, ult: '虎痴碎岳锤' },
    { id: 'g_zhouyu',    name: '周瑜',   faction: null, city: 'jianye',    isLord: false, war: 78, intel: 97, virtue: 90, loyalty: 95, troopType: 'archer',   troops: 650, ult: '赤壁业火琴音' },
    { id: 'g_taishici',  name: '太史慈', faction: null, city: 'xuzhou',    isLord: false, war: 94, intel: 72, virtue: 88, loyalty: 92, troopType: 'archer',   troops: 650, ult: '神亭双戟连射' },
    { id: 'g_ganning',   name: '甘宁',   faction: null, city: 'jiangling', isLord: false, war: 94, intel: 74, virtue: 74, loyalty: 88, troopType: 'cavalry',  troops: 650, ult: '百骑劫营斩' },
    { id: 'g_lvmeng',    name: '吕蒙',   faction: null, city: 'shouchun',  isLord: false, war: 84, intel: 90, virtue: 84, loyalty: 92, troopType: 'infantry', troops: 600, ult: '白衣渡江袭' },
    { id: 'g_simayi',    name: '司马懿', faction: null, city: 'luoyang',   isLord: false, war: 70, intel: 98, virtue: 68, loyalty: 84, troopType: 'archer',   troops: 600, ult: '冢虎狼顾阵' },
    { id: 'g_jiaxu',     name: '贾诩',   faction: null, city: 'changan',   isLord: false, war: 52, intel: 97, virtue: 60, loyalty: 84, troopType: 'archer',   troops: 550, ult: '毒士乱武计' },
    { id: 'g_weiyan',    name: '魏延',   faction: null, city: 'changsha',  isLord: false, war: 92, intel: 74, virtue: 62, loyalty: 80, troopType: 'cavalry',  troops: 650, ult: '子午狂刀' },
    { id: 'g_pangtong',  name: '庞统',   faction: null, city: 'jiangling', isLord: false, war: 50, intel: 97, virtue: 84, loyalty: 90, troopType: 'archer',   troops: 550, ult: '凤雏连环火' },
    { id: 'g_xuhuang',   name: '徐晃',   faction: null, city: 'ye',        isLord: false, war: 91, intel: 76, virtue: 84, loyalty: 92, troopType: 'infantry', troops: 650, ult: '周亚夫巨斧' },
    { id: 'g_gongsunzan',name: '公孙瓒', faction: null, city: 'youzhou',   isLord: false, war: 86, intel: 70, virtue: 74, loyalty: 86, troopType: 'cavalry',  troops: 700, ult: '白马义从突' },
    { id: 'g_jiangwei',  name: '姜维',   faction: null, city: 'xiliang',   isLord: false, war: 90, intel: 92, virtue: 88, loyalty: 92, troopType: 'cavalry',  troops: 600, ult: '天水麒麟枪' },
    { id: 'g_luxun',     name: '陆逊',   faction: null, city: 'jianye',    isLord: false, war: 74, intel: 96, virtue: 88, loyalty: 94, troopType: 'archer',   troops: 600, ult: '夷陵连营火' },
    { id: 'g_chengyu',   name: '程昱',   faction: null, city: 'nanpi',     isLord: false, war: 58, intel: 91, virtue: 72, loyalty: 90, troopType: 'archer',   troops: 550, ult: '十面埋伏阵' }
  ];

  // Extra frontier talent gives each new region a reason to explore.
  const frontierTalent = [
    ['g_gongsundu', '公孙度', 'liaodong', 78, 68, 'infantry'],
    ['g_tianyu', '田豫', 'jinyang', 81, 84, 'cavalry'],
    ['g_zhangyang', '张杨', 'shangdang', 76, 65, 'cavalry'],
    ['g_kongrong', '孔融', 'beihai', 45, 85, 'archer'],
    ['g_chengong', '陈宫', 'puyang', 55, 93, 'archer'],
    ['g_chendao', '陈到', 'runan', 86, 75, 'infantry'],
    ['g_xushu', '徐庶', 'wancheng', 71, 95, 'archer'],
    ['g_lusu', '鲁肃', 'jiangxia', 58, 94, 'archer'],
    ['g_zhoutai', '周泰', 'lujiang', 91, 65, 'infantry'],
    ['g_zhuran', '朱然', 'wujun', 82, 80, 'archer'],
    ['g_liaohua', '廖化', 'wuling', 79, 72, 'infantry'],
    ['g_huoli', '霍弋', 'yunnan', 80, 78, 'infantry'],
    ['g_lvkai', '吕凯', 'yongchang', 61, 83, 'archer']
  ];
  frontierTalent.forEach(([id, name, city, war, intel, troopType]) => {
    BWDL.GENERALS.push({ id, name, city, faction: null,
      isLord: false, war, intel, virtue: 80, loyalty: 88, troopType, troops: 450, ult: '奋勇破阵' });
  });
})(window);
