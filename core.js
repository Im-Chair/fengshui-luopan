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
    '伏位': '安穩平靜，傳統說法認為宜安身休息',
    '生氣': '朝氣蓬勃，傳統說法認為主積極向上',
    '延年': '穩定長久，傳統說法認為利人際和睦',
    '天醫': '安適調養，傳統說法認為宜放鬆休憩',
    '五鬼': '煩擾不安，傳統說法認為宜少停留',
    '六煞': '情緒起伏，傳統說法認為宜保持整潔',
    '禍害': '口舌是非，傳統說法認為宜少爭執',
    '絕命': '氣勢低沉，傳統說法認為宜少久留'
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
  function flyingChart(p, sitDeg) {
    var s = mountainAt(sitDeg);
    var f = mountainAt(opposite(MOUNTAINS[s.index].deg));
    var sm = MOUNTAINS[s.index], fm = MOUNTAINS[f.index];
    var base = fly(p, true);
    var mtn = fly(base[sm.palace], isForward(base[sm.palace], sm));
    var fac = fly(base[fm.palace], isForward(base[fm.palace], fm));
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
      jian: s.jian, // 第一版不做替卦，照正向起盤，只標出兼向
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
  var STATUS_TXT = {
    '當旺': '氣正旺，傳統說法認為較有利',
    '生氣': '氣漸生，傳統說法認為有助力',
    '進氣': '氣漸強，傳統說法認為略有助力',
    '退氣': '氣漸弱，傳統說法認為助力減',
    '死氣': '氣沉滯，傳統說法認為宜靜不宜動',
    '煞氣': '氣不順，傳統說法認為宜保持清靜'
  };
  var STATUS_SCORE = { '當旺': 2, '生氣': 1, '進氣': 1, '退氣': -1, '死氣': -1, '煞氣': -2 };
  var ANNUAL_BAD = { 2: 1, 3: 1, 5: 2, 7: 1 }; // 流年凶星及其扣分
  function short(n) { return STARS[n].name.slice(0, 2); }

  function interpret(chart, annual, ming) {
    var res = [];
    var bz = ming ? bazhai(ming.num) : null;
    ALL.forEach(function (k) {
      var c = chart.palaces[k], a = annual.palaces[k];
      var lines = [], advice = [], score = 0;
      var fs = starStatus(c.facing, chart.period), ms = starStatus(c.mountain, chart.period);
      lines.push('向星' + short(c.facing) + fs + '：' + STATUS_TXT[fs]);
      lines.push('山星' + short(c.mountain) + ms + '：' + STATUS_TXT[ms]);
      score += STATUS_SCORE[fs] + STATUS_SCORE[ms];
      if (ANNUAL_BAD[a]) {
        lines.push('流年' + short(a) + '入宮，傳統說法認為偏不利，宜靜');
        score -= ANNUAL_BAD[a];
      } else {
        lines.push('流年' + short(a) + '入宮，傳統說法認為偏吉');
        score += 1;
      }
      if (bz && k !== 'C') {
        var b = bz[k];
        lines.push('命卦' + ming.gua + '在此為' + b.star);
        lines.push(b.text);
        score += b.good ? 1 : -1;
      }
      var level = score >= 2 ? 'good' : (score <= -2 ? 'bad' : 'mid');
      if (level === 'good') {
        advice.push('傳統說法建議作常用空間');
        advice.push('保持明亮整潔更為相宜');
      } else if (level === 'mid') {
        advice.push('維持整潔、採光通風即可');
      } else {
        advice.push('傳統說法建議少久留、少動土');
        advice.push('保持整潔安靜，避免堆雜物');
      }
      if (a === 2 || a === 5) advice.push('傳統上以金屬擺設（如銅鈴）化解');
      res.push({ palace: k, title: k === 'C' ? '中宮' : PALACES[k].zh + '方・' + PALACES[k].gua + '宮', level: level, lines: lines, advice: advice });
    });
    return res;
  }

  var FS = {
    MOUNTAINS: MOUNTAINS, PALACES: PALACES, STARS: STARS,
    mountainAt: mountainAt, opposite: opposite,
    solarTerm: solarTerm, lichun: lichun,
    fsYear: fsYear, ganzhiYear: ganzhiYear, fsMonth: fsMonth, period: period,
    mingGua: mingGua, bazhai: bazhai, houseGua: houseGua,
    flyingChart: flyingChart, annualChart: annualChart, monthlyChart: monthlyChart,
    starStatus: starStatus, interpret: interpret
  };
  return FS;
})();
if (typeof module !== 'undefined') module.exports = FS;
