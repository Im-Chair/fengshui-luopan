/* 風水理氣純邏輯：二十四山、節氣、元運、命卦、八宅、玄空飛星、流年流月、白話解讀。
 * 不碰 DOM、不碰感測器。瀏覽器 <script src> 載入後提供全域 FS；node 可 require。
 * 角度 0–360，0=北、90=東。方位鍵：N NE E SE S SW W NW，中宮 C。
 * 本檔只提供傳統說法的整理，不構成任何保證或專業建議。 */
var FS = (function () {
  'use strict';

  var DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  var ALL = DIRS.concat(['C']);

  // ===== 宮位（洛書） =====
  var PALACES = {
    N: { num: 1, gua: '坎', zh: '北', element: '水' },
    NE: { num: 8, gua: '艮', zh: '東北', element: '土' },
    E: { num: 3, gua: '震', zh: '東', element: '木' },
    SE: { num: 4, gua: '巽', zh: '東南', element: '木' },
    S: { num: 9, gua: '離', zh: '南', element: '火' },
    SW: { num: 2, gua: '坤', zh: '西南', element: '土' },
    W: { num: 7, gua: '兌', zh: '西', element: '金' },
    NW: { num: 6, gua: '乾', zh: '西北', element: '金' },
    C: { num: 5, gua: '中', zh: '中', element: '土' }
  };
  var KEY_BY_NUM = {};
  ALL.forEach(function (k) { KEY_BY_NUM[PALACES[k].num] = k; });

  // ===== 二十四山 =====
  // 依角度由小到大；每宮三山依角度順序為地元(0)、天元(1)、人元(2)
  var M_NAMES = ['子', '癸', '丑', '艮', '寅', '甲', '卯', '乙', '辰', '巽', '巳', '丙', '午', '丁', '未', '坤', '申', '庚', '酉', '辛', '戌', '乾', '亥', '壬'];
  // 各山所屬宮（與上面同序）
  var M_PALACE = ['N', 'N', 'NE', 'NE', 'NE', 'E', 'E', 'E', 'SE', 'SE', 'SE', 'S', 'S', 'S', 'SW', 'SW', 'SW', 'W', 'W', 'W', 'NW', 'NW', 'NW', 'N'];
  // 該宮內的元：壬(地)子(天)癸(人)，所以 子=1、癸=2、壬=0；其餘宮依角度順序 0,1,2
  var M_YUAN = [1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0];
  // 陰陽：坎震離兌（地陽、天陰、人陰）；艮巽坤乾（地陰、天陽、人陽）
  var YANG_PATTERN = { N: [true, false, false], E: [true, false, false], S: [true, false, false], W: [true, false, false],
    NE: [false, true, true], SE: [false, true, true], SW: [false, true, true], NW: [false, true, true] };

  var MOUNTAINS = M_NAMES.map(function (name, i) {
    var p = M_PALACE[i], y = M_YUAN[i];
    return { name: name, deg: i * 15, palace: p, yuan: y, yang: YANG_PATTERN[p][y] };
  });

  function norm360(d) { return ((d % 360) + 360) % 360; }

  function mountainAt(deg) {
    var d = norm360(deg);
    var index = Math.floor(norm360(d + 7.5) / 15) % 24;
    var offset = d - index * 15;
    if (offset > 180) offset -= 360;
    if (offset < -180) offset += 360;
    var m = MOUNTAINS[index];
    return { index: index, name: m.name, palace: m.palace, offset: offset, jian: Math.abs(offset) > 4.5 };
  }

  function opposite(deg) { return (deg + 180) % 360; }

  // ===== 節氣（太陽視黃經，Meeus 低精度公式，精度約 0.01 度≈十來分鐘） =====
  function rad(x) { return x * Math.PI / 180; }
  function sunLon(jd) {
    var T = (jd - 2451545.0) / 36525;
    var L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    var M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    var C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(rad(M)) +
      (0.019993 - 0.000101 * T) * Math.sin(rad(2 * M)) + 0.000289 * Math.sin(rad(3 * M));
    var omega = 125.04 - 1934.136 * T;
    return norm360(L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega)));
  }
  function msToJd(ms) { return ms / 86400000 + 2440587.5; }

  var termCache = {};
  // i：0 小寒、1 大寒、2 立春 … 23 冬至（該西元年內）；黃經 (285+15i) mod 360
  function solarTerm(year, i) {
    var key = year + '/' + i;
    if (termCache[key]) return new Date(termCache[key]);
    var target = (285 + 15 * i) % 360;
    var guess = Date.UTC(year, 0, 5) + 15.2184 * i * 86400000;
    var lo = guess - 12 * 86400000, hi = guess + 12 * 86400000;
    function diff(ms) { return ((sunLon(msToJd(ms)) - target + 540) % 360) - 180; }
    for (var k = 0; k < 60 && hi - lo > 1000; k++) { // 逼近到 1 秒內（遠小於 1 分鐘）
      var mid = (lo + hi) / 2;
      if (diff(mid) < 0) lo = mid; else hi = mid;
    }
    termCache[key] = Math.round((lo + hi) / 2);
    return new Date(termCache[key]);
  }
  function lichun(year) { return solarTerm(year, 2); }

  // ===== 年月干支 =====
  var STEMS = '甲乙丙丁戊己庚辛壬癸';
  var BRANCHES = '子丑寅卯辰巳午未申酉戌亥';

  // 以立春換年後的年份
  function fsYear(date) {
    var y = date.getUTCFullYear();
    return date.getTime() < lichun(y).getTime() ? y - 1 : y;
  }
  function ganzhiYear(y) {
    return STEMS[(((y - 4) % 10) + 10) % 10] + BRANCHES[(((y - 4) % 12) + 12) % 12];
  }
  // 12 個「節」分界（立春起寅月 … 小寒起丑月）；index 1=寅 … 12=丑
  var MONTH_BRANCH = ['寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥', '子', '丑'];
  function fsMonth(date) {
    var y = date.getUTCFullYear(), t = date.getTime();
    // [節氣序, 月 index]
    var nodes = [[0, 12], [2, 1], [4, 2], [6, 3], [8, 4], [10, 5], [12, 6], [14, 7], [16, 8], [18, 9], [20, 10], [22, 11]];
    var idx = 11; // 小寒之前：仍在上一年大雪起的子月
    for (var k = 0; k < nodes.length; k++) {
      if (t >= solarTerm(y, nodes[k][0]).getTime()) idx = nodes[k][1];
    }
    return { index: idx, branch: MONTH_BRANCH[idx - 1] };
  }

  // ===== 元運 =====
  function period(dateOrYear) {
    var Y = typeof dateOrYear === 'number' ? dateOrYear : fsYear(dateOrYear);
    var n = Math.floor((Y - 1864) / 20);
    return (((n % 9) + 9) % 9) + 1;
  }

  // ===== 命卦 =====
  var GUA_BY_NUM = { 1: '坎', 2: '坤', 3: '震', 4: '巽', 5: '中', 6: '乾', 7: '兌', 8: '艮', 9: '離' };
  function mingGua(birthDate, sex) {
    var Y = fsYear(birthDate), r = Y % 9, n;
    if (sex === 'M') {
      n = (11 - r) % 9; if (n === 0) n = 9; if (n === 5) n = 2;
    } else {
      n = (r + 4) % 9; if (n === 0) n = 9; if (n === 5) n = 8;
    }
    return { num: n, gua: GUA_BY_NUM[n], group: (n === 1 || n === 3 || n === 4 || n === 9) ? 'east' : 'west' };
  }

  // ===== 八宅遊年 =====
  // 三爻 [上, 中, 下]，1=陽 0=陰
  var TRI = { 1: [0, 1, 0], 2: [0, 0, 0], 3: [0, 0, 1], 4: [1, 1, 0], 6: [1, 1, 1], 7: [0, 1, 1], 8: [1, 0, 0], 9: [1, 0, 1] };
  function triNum(t) {
    for (var n in TRI) { if (TRI[n][0] === t[0] && TRI[n][1] === t[1] && TRI[n][2] === t[2]) return +n; }
    return 0;
  }
  // 變爻（上中下）→ 星、吉凶
  var YOUNIAN = [
    { mask: [0, 0, 0], star: '伏位', good: true },
    { mask: [1, 0, 0], star: '生氣', good: true },
    { mask: [1, 1, 0], star: '五鬼', good: false },
    { mask: [1, 1, 1], star: '延年', good: true },
    { mask: [1, 0, 1], star: '六煞', good: false },
    { mask: [0, 0, 1], star: '禍害', good: false },
    { mask: [0, 1, 1], star: '天醫', good: true },
    { mask: [0, 1, 0], star: '絕命', good: false }
  ];
  var BAZHAI_TEXT = {
    '伏位': '安穩平靜，傳統上宜安身休息',
    '生氣': '朝氣蓬勃，傳統上主積極向上',
    '延年': '穩定長久，傳統上利人際和睦',
    '天醫': '安適調養，傳統上宜放鬆休憩',
    '五鬼': '煩擾不安，傳統上宜少停留',
    '六煞': '情緒起伏，傳統上宜保持整潔',
    '禍害': '口舌是非，傳統上宜少爭執',
    '絕命': '氣勢低沉，傳統上宜少久留'
  };
  function bazhai(guaNum) {
    var t = TRI[guaNum];
    if (!t) throw new Error('bazhai: 卦數需為 1,2,3,4,6,7,8,9：' + guaNum);
    var out = {};
    YOUNIAN.forEach(function (y) {
      var n = triNum([t[0] ^ y.mask[0], t[1] ^ y.mask[1], t[2] ^ y.mask[2]]);
      out[KEY_BY_NUM[n]] = { star: y.star, good: y.good, text: BAZHAI_TEXT[y.star] };
    });
    return out;
  }
  // 宅卦：坐山所在宮的卦數
  function houseGua(sitDeg) { return PALACES[mountainAt(sitDeg).palace].num; }

  // ===== 玄空飛星 =====
  var FLY_ORDER = ['C', 'NW', 'W', 'NE', 'S', 'N', 'SW', 'E', 'SE'];
  function fly(center, forward) {
    var out = {};
    FLY_ORDER.forEach(function (k, step) {
      var v = forward ? (center - 1 + step) : (center - 1 - step);
      out[k] = (((v % 9) + 9) % 9) + 1;
    });
    return out;
  }
  // 入中星 n 的順逆：n≠5 看 n 本宮內與該山同元的那一山；n=5 看該山自己
  function isForward(n, mt) {
    if (n === 5) return mt.yang;
    var pk = KEY_BY_NUM[n];
    for (var i = 0; i < 24; i++) {
      if (MOUNTAINS[i].palace === pk && MOUNTAINS[i].yuan === mt.yuan) return MOUNTAINS[i].yang;
    }
    return true;
  }
  // 替星表（口訣：子癸並甲申貪狼一路行；壬卯乙未坤五位為巨門；乾亥辰巽巳連戌武曲名；
  // 酉辛丑艮丙天星說破軍；寅午庚丁上右弼四星臨）
  var TIXING = {};
  [['子癸甲申', 1], ['壬卯乙未坤', 2], ['戌乾亥辰巽巳', 6], ['酉辛丑艮丙', 7], ['寅午庚丁', 9]].forEach(function (r) {
    r[0].split('').forEach(function (ch) { TIXING[ch] = r[1]; });
  });
  // 入中星 n（運盤該宮的星）對某山起飛：回傳 {center, forward}
  // 替卦：n≠5 時，找 n 本宮內同元龍那一山，入中改用該山的替星，順逆仍看該山陰陽；n=5 不替
  function startOf(n, mt, tigua) {
    if (n === 5) return { center: 5, forward: mt.yang };
    var pk = KEY_BY_NUM[n], m2 = mt;
    for (var i = 0; i < 24; i++) {
      if (MOUNTAINS[i].palace === pk && MOUNTAINS[i].yuan === mt.yuan) { m2 = MOUNTAINS[i]; break; }
    }
    return { center: tigua ? TIXING[m2.name] : n, forward: m2.yang };
  }
  function flyingChart(p, sitDeg, opts) {
    var s = mountainAt(sitDeg);
    var f = mountainAt(opposite(MOUNTAINS[s.index].deg));
    var sm = MOUNTAINS[s.index], fm = MOUNTAINS[f.index];
    var useTigua = !!(opts && opts.tigua === true && s.jian);
    var base = fly(p, true);
    var ms0 = startOf(base[sm.palace], sm, useTigua), fs0 = startOf(base[fm.palace], fm, useTigua);
    var mtn = fly(ms0.center, ms0.forward);
    var fac = fly(fs0.center, fs0.forward);
    var palaces = {};
    ALL.forEach(function (k) { palaces[k] = { base: base[k], mountain: mtn[k], facing: fac[k] }; });
    var pattern = null;
    if (mtn[sm.palace] === p && fac[fm.palace] === p) pattern = '旺山旺向';
    else if (mtn[fm.palace] === p && fac[fm.palace] === p) pattern = '雙星到向';
    else if (mtn[sm.palace] === p && fac[sm.palace] === p) pattern = '雙星到坐';
    else if (mtn[fm.palace] === p && fac[sm.palace] === p) pattern = '上山下水';
    return {
      period: p,
      sit: { name: sm.name, palace: sm.palace, deg: sm.deg },
      face: { name: fm.name, palace: fm.palace, deg: fm.deg },
      jian: s.jian, // 兼向；opts.tigua 且兼向時才用替卦
      tigua: useTigua,
      pattern: pattern,
      palaces: palaces
    };
  }

  // ===== 流年、流月 =====
  function annualChart(date) {
    var Y = fsYear(date);
    var center = 9 - ((((Y - 2000) % 9) + 9) % 9);
    return { year: Y, ganzhi: ganzhiYear(Y), center: center, palaces: fly(center, true) };
  }
  function monthlyChart(date) {
    var Y = fsYear(date), gz = ganzhiYear(Y), br = gz[1];
    var m = fsMonth(date);
    var start = '子午卯酉'.indexOf(br) >= 0 ? 8 : ('辰戌丑未'.indexOf(br) >= 0 ? 5 : 2);
    var center = ((((start - 1) - (m.index - 1)) % 9) + 9) % 9 + 1;
    return { year: Y, ganzhi: gz, month: m, center: center, palaces: fly(center, true) };
  }

  // ===== 九星 =====
  var STARS = {
    1: { name: '一白貪狼', element: '水', good: '主人緣桃花、智慧', bad: '過旺易思慮多、情緒浮動' },
    2: { name: '二黑巨門', element: '土', good: '當旺時主穩重踏實', bad: '失運傳統稱病符，宜靜' },
    3: { name: '三碧祿存', element: '木', good: '當旺時主積極進取', bad: '失運傳統稱是非星，易口角' },
    4: { name: '四綠文曲', element: '木', good: '主文書學業、創作', bad: '過旺易流於散漫' },
    5: { name: '五黃廉貞', element: '土', good: '當旺時氣勢強', bad: '傳統稱災煞，宜靜忌動' },
    6: { name: '六白武曲', element: '金', good: '主權威、貴人', bad: '失運易固執' },
    7: { name: '七赤破軍', element: '金', good: '當旺時主口才、喜悅', bad: '失運易損耗、口舌' },
    8: { name: '八白左輔', element: '土', good: '傳統稱財星，主穩健', bad: '失運較無助力' },
    9: { name: '九紫右弼', element: '火', good: '主喜慶、名聲', bad: '過旺易急躁' }
  };

  // 星相對元運的狀態：
  // 當旺＝本運；生氣＝下一運；進氣＝下下運；退氣＝上一運；
  // 其餘（上上一運起）：2、5 兩星傳統視為病符／廉貞，歸「煞氣」；其他歸「死氣」。
  function starStatus(star, p) {
    var d = (((star - p) % 9) + 9) % 9;
    if (d === 0) return '當旺';
    if (d === 1) return '生氣';
    if (d === 2) return '進氣';
    if (d === 8) return '退氣';
    return (star === 2 || star === 5) ? '煞氣' : '死氣';
  }

  // ===== 白話解讀 =====
  // 狀態白話（不帶聲明語，聲明由畫面底部統一處理）
  var STATUS_TXT = {
    '當旺': '氣正旺，可多利用',
    '生氣': '氣漸起，有助力',
    '進氣': '氣在轉強，略有助力',
    '退氣': '氣在轉弱，助力少',
    '死氣': '氣沉滯，宜靜不宜動',
    '煞氣': '氣不順，宜清靜少動'
  };
  var STATUS_SCORE = { '當旺': 2, '生氣': 1, '進氣': 1, '退氣': -1, '死氣': -1, '煞氣': -2 };
  var ANNUAL_BAD = { 2: 1, 3: 1, 5: 2, 7: 1 }; // 流年凶星及其扣分
  var BAD_STARS = [2, 3, 5, 7];              // 失令即為凶的星
  function short(n) { return STARS[n].name.slice(0, 2); }
  function palName(k) { return k === 'C' ? '中宮' : PALACES[k].zh + '方'; }

  // ===== 擺設標籤與規則（資料表，之後只要改這裡） =====
  var ROOM_TAGS = [
    { id: 'door', zh: '大門' }, { id: 'bed', zh: '床' }, { id: 'stove', zh: '爐灶' },
    { id: 'desk', zh: '書桌' }, { id: 'sofa', zh: '沙發客廳' }, { id: 'toilet', zh: '廁所' },
    { id: 'window', zh: '大窗陽台' }, { id: 'stairs', zh: '樓梯走道' }, { id: 'storage', zh: '儲物' },
    { id: 'empty', zh: '空著' }
  ];
  var TAG_ZH = {};
  ROOM_TAGS.forEach(function (t) { TAG_ZH[t.id] = t.zh; });

  // 宮內情境 x：f 向星、m 山星、a 流年星、fs/ms 星運狀態；
  // fWang／mWang＝當旺或生氣（得令）；fBad／mBad＝二三五七且失令；a25＝流年二黑五黃到宮；
  // sha＝二黑五黃（失令）在向山星，或流年二五到宮
  function ctxOf(c, a, p) {
    var fs = starStatus(c.facing, p), ms = starStatus(c.mountain, p);
    var fW = fs === '當旺' || fs === '生氣', mW = ms === '當旺' || ms === '生氣';
    var x = { f: c.facing, m: c.mountain, a: a, fs: fs, ms: ms, fWang: fW, mWang: mW,
      fPeak: fs === '當旺',
      fBad: BAD_STARS.indexOf(c.facing) >= 0 && !fW, mBad: BAD_STARS.indexOf(c.mountain) >= 0 && !mW,
      a25: a === 2 || a === 5 };
    x.sha = ((c.facing === 2 || c.facing === 5) && !fW) || ((c.mountain === 2 || c.mountain === 5) && !mW) || x.a25;
    x.anyBad = x.fBad || x.mBad || x.a25;
    return x;
  }
  var YES = function () { return true; };
  // 規則：依序比對，第一條符合者生效。lv 吉凶，t 判讀句（40 字內），act 可照做的一句（照做句 20 字內）
  var RULES_NAQI = [ // 大門、大窗陽台（納氣口）：看向星
    { w: function (x) { return x.fWang; }, lv: 'good', t: function (x) { return '向星' + short(x.f) + '得令，傳統上宜在此納氣，是好位置'; }, act: '保持通暢明亮，多加利用' },
    { w: function (x) { return x.fBad; }, lv: 'bad', t: function (x) { return '向星' + short(x.f) + '失令，傳統上不宜在此開口納氣，宜少開少用'; }, act: '少開少用，保持整潔' },
    { w: YES, lv: 'mid', t: function (x) { return '向星' + short(x.f) + '氣勢普通，開口納氣影響不大，保持通風即可'; }, act: '保持通風整潔即可' }
  ];
  var RULES_SIT = [ // 床、沙發客廳（久待處）：山星為主
    { w: function (x) { return x.a25; }, lv: 'bad', t: function (x) { return '流年' + short(x.a) + '到此，傳統上今年少久待，可放金屬器物化解'; }, act: '今年少久待，放金屬器物' },
    { w: function (x) { return x.mBad; }, lv: 'bad', t: function (x) { return '山星' + short(x.m) + '失令，傳統上不宜久待，宜換位或放金屬器物'; }, act: '換位或放金屬器物' },
    { w: function (x) { return x.mWang; }, lv: 'good', t: function (x) { return '山星' + short(x.m) + '得令，傳統上宜久待，休息起居較相宜'; }, act: '可安心久待，保持整潔' },
    { w: YES, lv: 'mid', t: function (x) { return '山星' + short(x.m) + '氣勢普通，久待影響不大，保持整潔即可'; }, act: '保持整潔即可' }
  ];
  var RULES_STOVE = [ // 爐灶（火）：火生土，助二五凶星
    { w: function (x) { return x.sha; }, lv: 'bad', t: function () { return '二黑五黃之氣在此，火生土助凶，傳統上不宜在此開火'; }, act: '爐灶宜移位或少用' },
    { w: function (x) { return x.fPeak; }, lv: 'mid', t: function () { return '向星當旺，火旺再添火，傳統上屬平，用火多留意'; }, act: '用火多留意安全' },
    { w: YES, lv: 'mid', t: function () { return '此處爐灶沒有特別不利，用火留意安全即可'; }, act: '用火留意安全即可' }
  ];
  var RULES_DESK = [ // 書桌：一、四文昌為吉，二五為凶
    { w: function (x) { return x.sha; }, lv: 'bad', t: function () { return '二黑五黃入宮，傳統上不宜在此長坐讀書，宜換位'; }, act: '書桌宜換位，少在此久坐' },
    { w: function (x) { return (x.f === 1 && x.m === 4) || (x.f === 4 && x.m === 1); }, lv: 'good', t: function () { return '一白四綠同宮，傳統稱文昌旺，適合讀書辦公'; }, act: '適合讀書辦公，好好用' },
    { w: function (x) { return x.f === 1 || x.f === 4; }, lv: 'good', t: function (x) { return '向星' + short(x.f) + '是文昌星，傳統上利讀書辦公'; }, act: '適合讀書辦公，好好用' },
    { w: function (x) { return x.m === 1 || x.m === 4; }, lv: 'good', t: function (x) { return '山星' + short(x.m) + '是文昌星，傳統上利讀書辦公'; }, act: '適合讀書辦公，好好用' },
    { w: YES, lv: 'mid', t: function () { return '此處沒有特別的文昌星，書桌要靠採光整潔取勝'; }, act: '保持明亮整潔' }
  ];
  var RULES_LOW = [ // 廁所、儲物：壓凶星為宜，壓旺氣為忌
    { w: function (x) { return x.fPeak; }, lv: 'bad', t: function () { return '壓在當旺的向星上，傳統上旺氣被耗，不宜放這裡'; }, act: '改放別處，別壓旺方' },
    { w: function (x) { return x.anyBad; }, lv: 'good', t: function () { return '壓在凶星上，傳統上凶方宜靜宜藏，放這裡相宜'; }, act: '維持現況，保持乾淨' },
    { w: YES, lv: 'mid', t: function () { return '這裡不壓旺星也不壓凶星，保持乾淨通風即可'; }, act: '保持乾淨通風' }
  ];
  var RULES_STAIRS = [ // 樓梯走道（動）
    { w: function (x) { return x.a25; }, lv: 'bad', t: function (x) { return '流年' + short(x.a) + '到此，傳統上動則引動，今年少在此走動'; }, act: '今年少在此走動堆物' },
    { w: function (x) { return x.fPeak; }, lv: 'good', t: function () { return '向星當旺，傳統上宜動，常走動反而活絡氣場'; }, act: '保持暢通，多走動' },
    { w: YES, lv: 'mid', t: function () { return '此處走動影響不大，保持暢通整潔即可'; }, act: '保持暢通整潔' }
  ];
  var RULES_EMPTY = [ // 空著：凶星宮宜靜
    { w: function (x) { return x.anyBad; }, lv: 'good', t: function () { return '凶星在此空著，傳統上宜靜，保持空曠整潔即可'; }, act: '維持空曠，別堆雜物' },
    { w: function (x) { return x.fPeak; }, lv: 'mid', t: function () { return '當旺向星空著有些可惜，可改作常用空間'; }, act: '可改作常用空間' },
    { w: YES, lv: 'mid', t: function () { return '空著無妨，保持整潔，需要時再安排用途'; }, act: '保持整潔即可' }
  ];
  var ROOM_RULES = {
    door: RULES_NAQI, window: RULES_NAQI, bed: RULES_SIT, sofa: RULES_SIT, stove: RULES_STOVE,
    desk: RULES_DESK, toilet: RULES_LOW, storage: RULES_LOW, stairs: RULES_STAIRS, empty: RULES_EMPTY
  };
  function judgeRoom(tag, x) {
    var rules = ROOM_RULES[tag];
    for (var i = 0; i < rules.length; i++) {
      if (rules[i].w(x)) return { lv: rules[i].lv, text: rules[i].t(x), act: rules[i].act };
    }
    return null;
  }

  // 內部：算出每宮完整結果（含分數與照做句），interpret 與 summary 共用
  function analyse(chart, annual, ming, rooms) {
    var bz = ming ? bazhai(ming.num) : null;
    var seen = { f: false, m: false, a: false, b: false };
    var items = [];
    ALL.forEach(function (k) {
      var c = chart.palaces[k], a = annual.palaces[k];
      var x = ctxOf(c, a, chart.period);
      var lines = [], advice = [], score = 0;
      lines.push('向星' + short(c.facing) + x.fs + (seen.f ? '' : '（管財與動的那顆）') + '：' + STATUS_TXT[x.fs]);
      lines.push('山星' + short(c.mountain) + x.ms + (seen.m ? '' : '（管人丁與靜的那顆）') + '：' + STATUS_TXT[x.ms]);
      seen.f = seen.m = true;
      score += STATUS_SCORE[x.fs] + STATUS_SCORE[x.ms];
      var aTag = seen.a ? '' : '（今年才輪到的星）';
      seen.a = true;
      if (ANNUAL_BAD[a]) {
        lines.push('流年' + short(a) + '入宮' + aTag + '：偏不利，宜靜少動');
        score -= ANNUAL_BAD[a];
      } else {
        lines.push('流年' + short(a) + '入宮' + aTag + '：偏吉，可好好利用');
        score += 1;
      }
      if (bz && k !== 'C') {
        var b = bz[k];
        lines.push('命卦' + ming.gua + '在此為' + b.star + (seen.b ? '' : '（八宅法的吉凶方）') + '：' + b.text);
        seen.b = true;
        score += b.good ? 1 : -1;
      }
      // 擺設判讀
      var roomNotes = [], acts = [], hasBad = false, hasGood = false;
      var tags = (rooms && rooms[k]) || [];
      tags.forEach(function (tag) {
        if (!ROOM_RULES[tag]) return;
        var j = judgeRoom(tag, x);
        roomNotes.push({ tag: tag, zh: TAG_ZH[tag], level: j.lv, text: j.text });
        acts.push({ tag: tag, zh: TAG_ZH[tag], level: j.lv, act: j.act });
        if (j.lv === 'bad') { hasBad = true; score -= 2; }
        if (j.lv === 'good') { hasGood = true; score += 2; }
      });
      var level = score >= 2 ? 'good' : (score <= -2 ? 'bad' : 'mid');
      if (hasBad && !hasGood) level = 'bad';           // 有擺設踩雷、沒有好擺設可抵：整宮列為要處理
      if (hasGood && !hasBad && level === 'bad') level = 'mid';
      if (a === 5 && level === 'good') level = 'mid';   // 流年五黃宮最高只到 mid（流年二黑不封頂）
      if (level === 'good') {
        advice.push('可當常用空間，保持明亮整潔');
      } else if (level === 'mid') {
        advice.push('維持整潔、採光通風即可');
      } else {
        advice.push('傳統上建議少久留、少動土');
        advice.push('保持整潔安靜，避免堆雜物');
      }
      if (x.a25) advice.push('傳統作法是放金屬器物（如銅鈴）化解');
      // 一句結論
      var self = k === 'C' ? '中宮' : '這一方', headline, nb = null, ng = null;
      roomNotes.forEach(function (n) { if (n.level === 'bad' && !nb) nb = n; if (n.level === 'good' && !ng) ng = n; });
      if (a === 5) headline = nb ? '今年' + self + '宜靜，' + nb.zh + '宜調整' : '今年' + self + '宜靜，少動土少敲打';
      else if (nb) headline = self + '的' + nb.zh + '擺法要留意，宜調整';
      else if (x.a25) headline = '今年' + self + '宜靜，少動土少敲打';
      else if (ng) headline = self + '的' + ng.zh + '擺得不錯，維持就好';
      else if (level === 'bad') headline = self + '今年偏弱，宜靜不宜動';
      else if (level === 'good') headline = self + '氣旺，適合常待、多利用';
      else headline = self + '平順，保持整潔通風即可';
      items.push({ palace: k, title: k === 'C' ? '中宮' : PALACES[k].zh + '方・' + PALACES[k].gua + '宮', level: level,
        lines: lines, advice: advice, headline: headline, roomNotes: roomNotes, _score: score, _acts: acts, _a: a });
    });
    return items;
  }

  function interpret(chart, annual, ming, rooms) {
    return analyse(chart, annual, ming, rooms).map(function (it) {
      return { palace: it.palace, title: it.title, level: it.level, lines: it.lines, advice: it.advice,
        headline: it.headline, roomNotes: it.roomNotes };
    });
  }

  // 總結：top 最多三筆（有擺設且 bad 優先、其次流年二五所到宮、再其次最好的一宮）
  function summary(chart, annual, ming, rooms) {
    var items = analyse(chart, annual, ming, rooms);
    var top = [], used = {};
    function push(it, text, tag) {
      if (top.length >= 3 || used[it.palace]) return;
      used[it.palace] = 1;
      top.push({ palace: it.palace, zh: palName(it.palace), level: it.level, text: text, tag: tag || null });
    }
    // 1. 只收「擺設本身為 bad」的項目；每宮只取一筆（規則表順序在前者），宮分數低者在前
    var tier1 = items.filter(function (it) {
      return it._acts.some(function (a) { return a.level === 'bad'; });
    }).sort(function (p, q) { return p._score - q._score; });
    tier1.forEach(function (it) {
      var bad = it._acts.filter(function (a) { return a.level === 'bad'; })[0];
      push(it, palName(it.palace) + '的' + bad.zh + '：' + bad.act, bad.tag);
    });
    // 2. 流年二五所到的宮（五黃在前）
    items.filter(function (it) { return it._a === 2 || it._a === 5; })
      .sort(function (p, q) { return (q._a === 5) - (p._a === 5); })
      .forEach(function (it) {
        push(it, palName(it.palace) + '今年' + short(it._a) + '到宮：宜靜，少動土少敲打');
      });
    // 3. 最好的一宮（八方中分數最高、尚未列入者）
    var best = null;
    items.forEach(function (it) {
      if (it.palace !== 'C' && !used[it.palace] && (!best || it._score > best._score)) best = it;
    });
    if (best) push(best, palName(best.palace) + '相對最好：適合當常用空間或主要出入口');
    var tagged = 0, missing = [], nBad = tier1.length; // 與第一層（未截斷）筆數一致
    DIRS.forEach(function (k) { if (!rooms || !rooms[k] || !rooms[k].length) missing.push(k); });
    ALL.forEach(function (k) { tagged += rooms && rooms[k] ? rooms[k].filter(function (t) { return ROOM_RULES[t]; }).length : 0; });
    var headline = tagged === 0 ? '還沒標擺設，先標出各方位的用途吧'
      : (nBad > 3 ? '有' + nBad + '處擺設要調整，先看最要緊的3項'
        : (nBad > 0 ? '有' + nBad + '處擺設要調整，先看下面幾項' : '目前擺設沒有明顯問題，維持整潔即可'));
    return { headline: headline, top: top, missing: missing, tagged: tagged };
  }

  var FS = {
    MOUNTAINS: MOUNTAINS, PALACES: PALACES, STARS: STARS,
    mountainAt: mountainAt, opposite: opposite,
    solarTerm: solarTerm, lichun: lichun,
    fsYear: fsYear, ganzhiYear: ganzhiYear, fsMonth: fsMonth, period: period,
    mingGua: mingGua, bazhai: bazhai, houseGua: houseGua,
    flyingChart: flyingChart, annualChart: annualChart, monthlyChart: monthlyChart,
    starStatus: starStatus, interpret: interpret, summary: summary,
    ROOM_TAGS: ROOM_TAGS, TIXING: TIXING
  };
  return FS;
})();
if (typeof module !== 'undefined') module.exports = FS;
