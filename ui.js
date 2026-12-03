/* 觀宅 · 玄空羅盤：畫面邏輯（分頁、排盤、解讀、八方標記、地圖佔位、儲存）
 * 依賴：FS（core.js，可能尚未載入；新介面不存在時退回舊行為）、Luopan、Sensors
 */
(function () {
  'use strict';

  var KEY = 'fengshui-luopan-v1';
  var NAMES = '子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬';
  var DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  var DIR_ZH = { N: '北', NE: '東北', E: '東', SE: '東南', S: '南', SW: '西南', W: '西', NW: '西北', C: '中' };
  var LV_ZH = { good: '吉', mid: '平', bad: '凶' };
  var EAST = { 1: 1, 3: 1, 4: 1, 9: 1 };
  // FS.ROOM_TAGS 不存在時的備用清單與縮寫
  var TAGS_FALLBACK = [{ id: 'door', zh: '大門' }, { id: 'bed', zh: '床' }, { id: 'stove', zh: '爐灶' }, { id: 'desk', zh: '書桌' },
    { id: 'sofa', zh: '沙發客廳' }, { id: 'toilet', zh: '廁所' }, { id: 'window', zh: '大窗陽台' }, { id: 'stairs', zh: '樓梯走道' },
    { id: 'storage', zh: '儲物' }, { id: 'empty', zh: '空著' }];
  var ABBR = { door: '門', bed: '床', stove: '灶', desk: '書', sofa: '廳', toilet: '廁', window: '窗', stairs: '梯', storage: '儲', empty: '空' };

  var state = {
    heading: 0, raw: 0, tilt: 0.25, facing: 0, hasFacing: false, locked: false, sitDeg: 0,
    year: new Date().getFullYear(), birth: '', gender: '', tab: 'compass', tigua: true, corr: 0, rooms: {},
    sensor: false, manual: false, posture: 'flat', accuracy: null, loc: null, cam: false, shots: {}, edit: null
  };
  var calc = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function norm(d) { d %= 360; return d < 0 ? d + 360 : d; }
  function fsOK() { return typeof FS !== 'undefined' && FS && typeof FS.flyingChart === 'function'; }
  function roomTags() { return (fsOK() && FS.ROOM_TAGS && FS.ROOM_TAGS.length) ? FS.ROOM_TAGS : TAGS_FALLBACK; }
  function tagZh(id) {
    var t = roomTags();
    for (var i = 0; i < t.length; i++) if (t[i].id === id) return t[i].zh;
    return id;
  }
  function tagsOf(k) { return (state.rooms[k] && state.rooms[k].length) ? state.rooms[k] : []; }
  function taggedCount() { return DIRS.filter(function (k) { return tagsOf(k).length; }).length; }
  function roomsForFS() {
    var o = {}, any = false;
    DIRS.forEach(function (k) { if (tagsOf(k).length) { o[k] = tagsOf(k).slice(); any = true; } });
    return any ? o : null;
  }

  /* ---------- 儲存（鏡頭縮圖不存） ---------- */
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        facing: state.facing, hasFacing: state.hasFacing, locked: state.locked, sitDeg: state.sitDeg,
        year: state.year, birth: state.birth, gender: state.gender, tab: state.tab,
        tigua: state.tigua, corr: state.corr, rooms: state.rooms
      }));
    } catch (e) { /* 略 */ }
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!s || typeof s !== 'object') return;
      if (typeof s.facing === 'number') state.facing = norm(s.facing);
      state.hasFacing = !!s.hasFacing;
      state.locked = !!s.locked && state.hasFacing;
      if (typeof s.sitDeg === 'number') state.sitDeg = norm(s.sitDeg);
      if (typeof s.year === 'number' && s.year >= 1864 && s.year <= 2200) state.year = s.year;
      if (typeof s.birth === 'string') state.birth = s.birth;
      if (s.gender === 'M' || s.gender === 'F') state.gender = s.gender;
      if (s.tab === 'chart' || s.tab === 'read' || s.tab === 'ar') state.tab = s.tab === 'ar' ? 'compass' : s.tab;
      if (typeof s.tigua === 'boolean') state.tigua = s.tigua;
      if (typeof s.corr === 'number' && isFinite(s.corr)) state.corr = Math.max(-180, Math.min(180, s.corr));
      if (s.rooms && typeof s.rooms === 'object') {
        DIRS.forEach(function (k) {
          if (Array.isArray(s.rooms[k])) state.rooms[k] = s.rooms[k].filter(function (x) { return typeof x === 'string'; });
        });
      }
    } catch (e) { /* 略 */ }
  }

  /* ---------- toast ---------- */
  var toastTimer = 0;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }

  /* ---------- 山向小工具（優先用 FS，沒有就用本地算法） ---------- */
  function mtAt(deg) {
    if (fsOK() && FS.mountainAt) { try { return FS.mountainAt(deg); } catch (e) { /* 退回本地 */ } }
    var d = norm(deg), idx = Math.floor(norm(d + 7.5) / 15) % 24, off = d - idx * 15;
    if (off > 180) off -= 360;
    return { index: idx, name: NAMES.charAt(idx), offset: off, jian: Math.abs(off) > 4.5 };
  }
  // 二十四山 → 白話方位
  var PLAIN = { '子': '正北', '癸': '北偏東', '丑': '東北偏北', '艮': '正東北', '寅': '東北偏東', '甲': '東偏北', '卯': '正東', '乙': '東偏南',
    '辰': '東南偏東', '巽': '正東南', '巳': '東南偏南', '丙': '南偏東', '午': '正南', '丁': '南偏西', '未': '西南偏南', '坤': '正西南',
    '申': '西南偏西', '庚': '西偏南', '酉': '正西', '辛': '西偏北', '戌': '西北偏西', '乾': '正西北', '亥': '西北偏北', '壬': '北偏西' };
  var CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  function plainDir(name) { return PLAIN[name] || name; }
  // 參數：數字＝大門朝向（向）的度數；或 chart（用 chart.face / chart.sit 的山名）
  function plainSitFace(x) {
    var fn, sn;
    if (typeof x === 'number') { fn = mtAt(x).name; sn = mtAt(norm(x + 180)).name; }
    else { fn = x.face.name; sn = x.sit.name; }
    return { face: plainDir(fn), sit: plainDir(sn), trad: '坐' + sn + '向' + fn };
  }
  // 「大門朝正南・2024–2043 年間的運（九運）」與「今年 2026 丙午年」
  function periodLines(c, annual) {
    var Y = state.year, st = 1864 + Math.floor((Y - 1864) / 20) * 20;
    var l1 = '大門朝' + plainSitFace(c).face + '・' + st + '–' + (st + 19) + ' 年間的運（' + CN[c.period] + '運）' + (c.jian ? '・<em>靠近方位交界</em>' : '');
    var l2 = '今年 ' + annual.year + ' ' + esc(annual.ganzhi) + '年';
    return [l1, l2];
  }
  var PATTERN_TXT = {
    '旺山旺向': '這個朝向在這段運裡人與財兩方面都得位，是最理想的組合。',
    '雙星到向': '旺氣集中在大門這一側，利於財與對外；背後那一側較弱。',
    '雙星到坐': '旺氣集中在房子背後那一側，利於人與安定；大門這一側較弱。',
    '上山下水': '旺氣的位置前後顛倒，傳統上認為要靠擺設調整。'
  };
  function dirKeyAt(deg) { return DIRS[Math.floor(norm(deg + 22.5) / 45) % 8]; }
  function currentDeg() { return state.locked ? state.facing : state.heading; }
  function setSitFromFacing() { state.sitDeg = norm(state.facing + 180); }

  /* ---------- 運算（FS） ---------- */
  function birthDate() {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(state.birth || '');
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 4)); // 台灣當天正午
  }
  function headlineOf(it) { return it.headline || (it.lines && it.lines[0]) || ''; }
  function compute() {
    if (!fsOK()) return null;
    try {
      var period = FS.period(state.year);
      var chart = FS.flyingChart(period, state.sitDeg, { tigua: !!state.tigua });
      var annual = FS.annualChart(new Date());
      var bd = birthDate(), ming = null, rooms = roomsForFS();
      if (bd && state.gender) ming = FS.mingGua(bd, state.gender);
      var house = null;
      try { house = FS.houseGua(state.sitDeg); } catch (e) { /* 略 */ }
      var interp = FS.interpret(chart, annual, ming, rooms) || [];
      var lv = {};
      interp.forEach(function (it) { lv[it.palace] = it; });
      var sum = null;
      if (typeof FS.summary === 'function') { try { sum = FS.summary(chart, annual, ming, rooms); } catch (e) { sum = null; } }
      if (!sum || typeof sum.headline !== 'string') sum = fallbackSummary(interp);
      return { period: period, chart: chart, annual: annual, ming: ming, house: house, interp: interp, lv: lv, sum: sum };
    } catch (e) {
      if (window.console) console.error(e);
      return { error: e };
    }
  }
  // FS.summary 不存在時的舊式總評
  function fallbackSummary(interp) {
    var g = 0, m = 0, b = 0, top = [];
    interp.forEach(function (it) { if (it.level === 'good') g++; else if (it.level === 'bad') { b++; top.push(it); } else m++; });
    return {
      headline: '吉 ' + g + ' 處、平 ' + m + ' 處、凶 ' + b + ' 處',
      top: top.slice(0, 3).map(function (it) { return { palace: it.palace, zh: it.title, level: 'bad', text: headlineOf(it) }; }),
      missing: DIRS.filter(function (k) { return !tagsOf(k).length; }),
      tagged: taggedCount()
    };
  }
  // 星的吉凶色：當旺／生氣／進氣為青，死氣／煞氣為朱紅，退氣不上色
  function starTone(n) {
    if (!calc || !calc.chart || !FS.starStatus) return null;
    try {
      var s = FS.starStatus(n, calc.chart.period);
      if (s === '當旺' || s === '生氣' || s === '進氣') return 'good';
      if (s === '死氣' || s === '煞氣') return 'bad';
    } catch (e) { /* 略 */ }
    return null;
  }
  function recompute() {
    calc = compute();
    var ok = calc && calc.chart;
    Luopan.setChart(ok ? calc.chart : null, ok ? starTone : null);
    if (state.tab === 'chart') renderChart();
    if (state.tab === 'read') renderRead();
    if (state.tab === 'ar') { renderArCard(true); renderRooms(); if (isMapVisible()) renderMap(); }
  }

  /* ---------- 一、羅盤頁 ---------- */
  var lastRead = 0;
  function updateReadout(force) {
    var now = Date.now();
    if (!force && now - lastRead < 90) return;
    lastRead = now;
    var has = state.sensor || state.manual || state.locked;
    var main = $('readMain'), sit = $('readSit'), jian = $('readJian'), acc = $('readAcc'), trad = $('readTrad');
    if (!has) {
      sit.classList.remove('warn');
      main.textContent = '— — —'; sit.textContent = '請先啟用指南針'; jian.hidden = true; acc.textContent = ''; trad.textContent = '';
      return;
    }
    var d = currentDeg(), mt = mtAt(d), pf = plainSitFace(d);
    main.textContent = (state.locked ? '朝' : '指向') + pf.face + ' ' + d.toFixed(1) + '°';
    sit.textContent = state.locked ? '大門朝' + pf.face + '，背靠' + pf.sit : '鎖定後就是大門朝向';
    if (!postureOk()) { sit.textContent = '請把手機放平（螢幕朝上）'; sit.classList.add('warn'); } else sit.classList.remove('warn');
    trad.textContent = '傳統寫法：' + pf.trad;
    jian.hidden = !mt.jian;
    if (state.accuracy != null && state.accuracy >= 0 && !state.locked) acc.textContent = '指南針精度 ±' + Math.round(state.accuracy) + '°';
    else acc.textContent = state.locked ? '已鎖定' : (state.corr ? '讀數修正 ' + (state.corr > 0 ? '+' : '') + state.corr + '°' : '');
  }

  function renderCtl() {
    var h = '';
    if (state.locked) {
      h += '<button class="btn-main" data-act="unlock">重新量測</button>';
      h += '<div class="row nudge">' + [-5, -0.5, 0.5, 5].map(function (d) {
        return '<button class="btn-sub" data-act="nudge" data-d="' + d + '">' + (d > 0 ? '+' : '−') + Math.abs(d) + '°</button>';
      }).join('') + '</div>';
    } else if (state.sensor || state.manual) {
      h += '<button class="btn-main" data-act="lock"' + (postureOk() ? '' : ' disabled') + '>鎖定朝向</button>';
    } else {
      h += '<button class="btn-main" data-act="enable">啟用指南針</button>';
    }
    $('ctl').innerHTML = h;
  }

  // 有感測器、未鎖定時，手機必須放平才能量大門朝向（手動模式不檢查）
  function postureOk() { return !state.sensor || state.manual || state.locked || state.posture === 'flat'; }
  function pushHeading() {
    Luopan.setHeading(state.tab === 'ar' ? state.heading : currentDeg());
  }

  function onSensor(h, ex) {
    state.raw = h;
    state.heading = norm(h + state.corr); // 讀數修正加在感測器讀數上
    if (ex) {
      if (ex.tilt != null) { state.tilt = ex.tilt; Luopan.setTilt(ex.tilt); }
      if (ex.accuracy != null) state.accuracy = ex.accuracy;
      if (ex.posture && ex.posture !== state.posture) {
        var wasOk = postureOk();
        state.posture = ex.posture;
        if (wasOk !== postureOk()) { renderCtl(); updateReadout(true); }
      }
    }
    pushHeading();
    updateReadout();
    if (state.tab === 'ar') renderArCard();
  }

  function doEnable() {
    Sensors.startCompass(onSensor).then(function (ok) {
      if (ok) {
        state.sensor = true; state.manual = false;
        toast('指南針已啟用');
      } else {
        state.sensor = false; state.manual = true;
        toast('無法取得指南針，改用手動模式：左右拖曳盤面');
      }
      Luopan.setManual(state.manual);
      renderCtl(); updateReadout(true);
    });
  }
  function doLock() {
    if (!postureOk()) { toast('請先把手機放平（螢幕朝上）'); return; }
    state.facing = norm(state.heading);
    state.hasFacing = true; state.locked = true;
    setSitFromFacing();
    Luopan.setLocked(true);
    pushHeading(); renderCtl(); updateReadout(true); save(); recompute();
    var pf = plainSitFace(state.facing);
    toast('已鎖定：大門朝' + pf.face + '（' + pf.trad + '）');
  }
  function doUnlock() {
    state.locked = false;
    state.heading = state.facing;
    state.raw = norm(state.heading - state.corr);
    Luopan.setLocked(false);
    pushHeading(); renderCtl(); updateReadout(true); save();
  }
  function doNudge(d) {
    state.facing = norm(state.facing + d);
    setSitFromFacing();
    pushHeading(); updateReadout(true); save(); recompute();
  }

  /* ---------- 設定（讀數修正） ---------- */
  function openSettings() {
    $('fCorr').value = state.corr;
    $('setSheet').classList.add('on');
  }
  function applyCorr(v) {
    if (!isFinite(v)) v = 0;
    state.corr = Math.max(-180, Math.min(180, v));
    state.heading = norm(state.raw + state.corr);
    pushHeading(); updateReadout(true); save();
  }

  /* ---------- 二、排盤頁 ---------- */
  var chartBuilt = false;
  function buildChartPage() {
    var opts = '';
    for (var j = 0; j < 24; j++) { // 依大門朝向（向）的角度排；value 仍是坐山索引
      var si = (j + 12) % 24;
      opts += '<option value="' + si + '">大門朝' + plainDir(NAMES.charAt(j)) + '（坐' + NAMES.charAt(si) + '向' + NAMES.charAt(j) + '）</option>';
    }
    $('pg-chart').innerHTML =
      '<div class="ptitle"><i></i><b>排盤</b><i></i></div>' +
      '<section class="card"><div class="form">' +
      '<div class="fld"><label for="fYear">建造或入住年份</label><input id="fYear" type="number" inputmode="numeric" min="1864" max="2200"></div>' +
      '<div class="fld"><label for="fGender">性別（可留空）</label><select id="fGender"><option value="">不填</option><option value="M">男</option><option value="F">女</option></select></div>' +
      '<div class="fld wide"><label for="fBirth">出生年月日（可留空）</label><input id="fBirth" type="date" min="1864-01-01"></div>' +
      '<div class="fld wide"><label for="fSit">大門朝向</label><div class="sitrow"><select id="fSit">' + opts + '</select>' +
      '<button type="button" data-act="useLock">帶入鎖定值</button></div></div>' +
      '</div><div id="tiguaRow"></div></section><div id="chartOut"></div>';
    $('fYear').value = state.year;
    $('fGender').value = state.gender;
    $('fBirth').value = state.birth;
    $('fYear').addEventListener('change', function () {
      var v = parseInt(this.value, 10);
      if (v >= 1864 && v <= 2200) { state.year = v; save(); recompute(); }
      else { this.value = state.year; toast('年份請填 1864 至 2200'); }
    });
    $('fGender').addEventListener('change', function () { state.gender = this.value; save(); recompute(); });
    $('fBirth').addEventListener('change', function () { state.birth = this.value; save(); recompute(); });
    $('fSit').addEventListener('change', function () {
      state.sitDeg = parseInt(this.value, 10) * 15; save(); recompute();
    });
    $('pg-chart').addEventListener('change', function (e) {
      if (e.target && e.target.id === 'fTigua') { state.tigua = e.target.checked; save(); recompute(); }
    });
    chartBuilt = true;
  }

  var GRID_ROWS = [['SE', 'S', 'SW'], ['E', 'C', 'W'], ['NE', 'N', 'NW']]; // 上南下北、左東右西
  function roomChipsHtml(k) {
    var t = tagsOf(k);
    if (!t.length) return '<div class="rms"></div>';
    var h = '<div class="rms">';
    t.slice(0, 2).forEach(function (id) { h += '<span>' + esc(ABBR[id] || tagZh(id).slice(0, 2)) + '</span>'; });
    if (t.length > 2) h += '<span>+' + (t.length - 2) + '</span>';
    return h + '</div>';
  }
  function renderChart() {
    if (!chartBuilt) buildChartPage();
    $('fSit').value = String(mtAt(state.sitDeg).index);
    var jian = mtAt(state.sitDeg).jian;
    $('tiguaRow').innerHTML = jian
      ? '<div class="swrow"><label for="fTigua">兼向用替卦起盤<small>目前朝向靠近兩個方位的交界，傳統上可改用替卦</small></label><input id="fTigua" type="checkbox"' + (state.tigua ? ' checked' : '') + '></div>'
      : '';
    var out = $('chartOut');
    if (!fsOK()) { out.innerHTML = '<div class="card msg">算法載入中…</div>'; return; }
    if (!calc || calc.error || !calc.chart) { out.innerHTML = '<div class="card msg">排盤時發生錯誤，請檢查輸入。</div>'; return; }
    var c = calc.chart;
    var h = '<section class="card">';
    var tgt = c.tigua ? '<span class="tgtag">替卦</span>' : '';
    if (c.pattern) h += '<div class="pattern">' + esc(c.pattern) + tgt + '</div><p class="pdesc">' + esc(PATTERN_TXT[c.pattern] || '') + '</p>';
    else h += '<p class="pdesc">沒有特別的格局名稱，以各方位的星為準。' + tgt + '</p>';
    var pl = periodLines(c, calc.annual);
    h += '<div class="psub">' + pl[0] + '<br>' + pl[1] + (state.hasFacing ? '' : '<br>目前是預設朝向，可至羅盤頁量測') + '</div>';
    h += '<div class="panwrap"><span class="ax t">南</span><span class="ax b">北</span><span class="ax l">東</span><span class="ax r">西</span><div class="pan">';
    GRID_ROWS.forEach(function (row) {
      row.forEach(function (k) {
        var p = c.palaces[k], it = calc.lv[k], an = calc.annual.palaces[k];
        var cls = 'cell' + (it && it.level === 'good' ? ' good' : (it && it.level === 'bad' ? ' bad' : ''));
        var tm = starTone(p.mountain), tf = starTone(p.facing);
        h += '<div class="' + cls + '"><div class="ch"><span class="dn">' + DIR_ZH[k] + '</span>';
        if (c.sit.palace === k) h += '<span class="tg">背</span>';
        else if (c.face.palace === k) h += '<span class="tg f">門</span>';
        h += '</div><div class="sr">';
        h += '<div class="nn"><i>山</i><b class="' + (tm ? 't-' + tm : '') + '">' + p.mountain + '</b></div>';
        h += '<div class="nn"><i>向</i><b class="' + (tf ? 't-' + tf : '') + '">' + p.facing + '</b></div></div>';
        h += '<div class="sm"><span><i>運</i><b>' + p.base + '</b></span><span><i>年</i><b>' + an + '</b></span></div>';
        h += k === 'C' ? '<div class="rms"></div>' : roomChipsHtml(k);
        h += '</div>';
      });
    });
    h += '</div></div>';
    h += '<p class="legend"><b>山</b>＝人丁健康　<b>向</b>＝財運與外在環境<br><b>運</b>＝本運的底盤星　<b>年</b>＝今年流動的星<br><b>門</b>＝大門朝向這一側，<b>背</b>＝房子背後這一側<br>框青＝偏吉、框紅＝偏凶；數字青＝旺氣、紅＝煞氣</p>';
    h += '</section>';
    h += renderBazhai();
    out.innerHTML = h;
  }

  function renderBazhai() {
    var h = '<section class="card"><h3>八宅</h3>';
    var houseNum = calc.house, hasHouse = typeof houseNum === 'number' && houseNum !== 5;
    var hg = hasHouse ? FS.PALACES[FS.mountainAt(state.sitDeg).palace].gua : '';
    if (!calc.ming) {
      h += '<p class="note">填入出生年月日與性別，可查命卦與東西四命。</p>';
      if (hasHouse) h += '<div class="bzhead" style="margin-top:12px"><span>宅卦 <b>' + esc(hg) + '（' + (EAST[houseNum] ? '東四宅' : '西四宅') + '）</b></span></div>';
      h += '</section>';
      return h;
    }
    var m = calc.ming, mEast = m.group === 'east';
    h += '<div class="bzhead"><span>命卦 <b>' + esc(m.gua) + '（' + (mEast ? '東四命' : '西四命') + '）</b></span>';
    if (hasHouse) {
      var hEast = !!EAST[houseNum], ok = hEast === mEast;
      h += '<span>宅卦 <b>' + esc(hg) + '（' + (hEast ? '東四宅' : '西四宅') + '）</b></span>';
      h += '<span class="bzmatch ' + (ok ? 'ok' : 'no') + '">' + (ok ? '命宅相配' : '命宅不相配') + '</span>';
    }
    h += '</div>';
    try {
      var bz = FS.bazhai(m.num);
      h += '<ul class="bzlist">';
      DIRS.forEach(function (k) {
        var b = bz[k];
        if (!b) return;
        h += '<li><span class="d">' + DIR_ZH[k] + '</span><span class="s ' + (b.good ? 'good' : 'bad') + '">' + esc(b.star) + '</span><span class="x">' + esc(b.text || '') + '</span></li>';
      });
      h += '</ul>';
    } catch (e) { h += '<p class="note">八宅資料暫時無法產生。</p>'; }
    h += '</section>';
    return h;
  }

  /* ---------- 三、解讀頁：先結論、後細節 ---------- */
  function dot(level) { return '<span class="dot ' + (level === 'good' || level === 'bad' ? level : '') + '"></span>'; }
  function renderRead() {
    var el = $('pg-read');
    var h = '<div class="ptitle"><i></i><b>解讀</b><i></i></div>';
    if (!fsOK()) { el.innerHTML = h + '<div class="card msg">算法載入中…</div>'; return; }
    if (!calc || calc.error || !calc.chart) { el.innerHTML = h + '<div class="card msg">解讀時發生錯誤，請回排盤頁檢查輸入。</div>'; return; }
    var c = calc.chart, sum = calc.sum;
    // 總結卡
    h += '<section class="card sumcard"><div class="big">' + esc(sum.headline) + '</div>';
    var pl = periodLines(c, calc.annual);
    h += '<div class="meta">' + pl[0] + '<br>' + pl[1] + (c.pattern ? '<br>格局：' + esc(c.pattern) + (c.tigua ? '（替卦）' : '') : '') + '</div>';
    var top = (sum.top || []).slice(0, 3);
    if (top.length) {
      h += '<ul class="toplist">';
      top.forEach(function (t) {
        h += '<li>' + dot(t.level) + '<span><b>' + esc(t.zh || DIR_ZH[t.palace] || '') + '</b>' + esc(t.text || '') + '</span></li>';
      });
      h += '</ul>';
    } else h += '<p class="note">目前沒有特別需要優先處理的事。</p>';
    h += '</section>';
    // 未標記提示列
    var miss = Array.isArray(sum.missing) ? sum.missing : [];
    if (miss.length) {
      h += '<button class="missbar" data-act="gotoRooms"><span>還有 ' + miss.length + ' 方沒標記擺設，標了解讀會更具體</span><span class="go">去標記 ›</span></button>';
    }
    // 每宮卡片：有擺設且凶 → 凶 → 吉 → 平
    var rank = function (it) {
      var tagged = it.palace !== 'C' && tagsOf(it.palace).length > 0;
      if (tagged && it.level === 'bad') return 0;
      if (it.level === 'bad') return 1;
      if (it.level === 'good') return 2;
      return 3;
    };
    var list = calc.interp.map(function (it, i) { return { it: it, i: i, r: rank(it) }; });
    list.sort(function (a, b) { return a.r - b.r || a.i - b.i; });
    list.forEach(function (o) {
      var it = o.it;
      h += '<section class="card rc"><div class="rh"><h4>' + esc(it.title) + '</h4><span class="tag ' + it.level + '">' + LV_ZH[it.level] + '</span></div>';
      h += '<div class="hl">' + esc(headlineOf(it)) + '</div>';
      (it.roomNotes || []).forEach(function (n) {
        h += '<div class="rn">' + dot(n.level) + '<span class="rt">' + esc(n.zh || tagZh(n.tag)) + '</span><span>' + esc(n.text || '') + '</span></div>';
      });
      if (it.lines && it.lines.length) h += '<details><summary>為什麼</summary><ul>' + it.lines.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></details>';
      if (it.advice && it.advice.length) h += '<details><summary>可以怎麼做</summary><ul>' + it.advice.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></details>';
      h += '</section>';
    });
    h += '<p class="disc">傳統術數內容，僅供參考。</p>';
    el.innerHTML = h;
  }

  /* ---------- 四、八方頁 ---------- */
  var lastArHtml = '';
  function renderArCard(force) {
    var k = dirKeyAt(state.heading), el = $('arCard');
    Luopan.setRulerText('朝' + plainDir(mtAt(state.heading).name) + ' ' + state.heading.toFixed(1) + '°');
    var h = '<div class="dir">' + DIR_ZH[k] + '方</div>';
    if (!fsOK()) h += '<div class="one">算法載入中…</div>';
    else if (calc && calc.chart) {
      var p = calc.chart.palaces[k], it = calc.lv[k];
      var tm = starTone(p.mountain), tf = starTone(p.facing);
      h += '<div class="stars">山星<b' + (tm ? ' class="t-' + tm + '"' : '') + '>' + p.mountain + '</b>向星<b' + (tf ? ' class="t-' + tf + '"' : '') + '>' + p.facing + '</b>運星<b>' + p.base + '</b></div>';
      if (it) h += '<div class="one"><span class="tag ' + it.level + '" style="margin-right:8px">' + LV_ZH[it.level] + '</span>' + esc(roomLine(it)) + '</div>';
    } else h += '<div class="one">尚無排盤資料</div>';
    var t = tagsOf(k);
    h += '<div class="sub">' + (t.length ? '已標記：' + esc(t.map(tagZh).join('、')) : '這一方還沒標記擺設') + '</div>';
    if (state.sensor) {
      h += '<div class="sub">' + (state.posture === 'upright' ? '手機直立，以鏡頭朝向為準'
        : (state.posture === 'flat' ? '手機平放，以頂端指向為準' : '手機傾斜中，沿用上一次的方位')) + '</div>';
    }
    if (!state.cam) h += '<div class="sub">鏡頭未開啟也能用：轉到想記錄的方向按「記下這一方」，或直接點下方任一方位。</div>';
    if (!state.sensor && !state.manual) h += '<div class="sub">尚未啟用指南針：可先到羅盤頁啟用，或左右拖曳小羅盤手動轉向。</div>';
    if (force || h !== lastArHtml) { el.innerHTML = h; lastArHtml = h; }
    var rows = document.querySelectorAll('.rrow');
    for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('cur', rows[i].getAttribute('data-k') === k);
  }
  function roomLine(it) {
    var n = it.roomNotes && it.roomNotes[0];
    return (n && n.text) || headlineOf(it);
  }

  function renderRooms() {
    var n = taggedCount();
    $('arProg').innerHTML = '已標記 <b>' + n + '</b>／8';
    $('arBar').style.width = (n / 8 * 100) + '%';
    var h = '';
    DIRS.forEach(function (k) {
      var t = tagsOf(k), it = calc && calc.lv ? calc.lv[k] : null, s = state.shots[k];
      h += '<button class="rrow" data-act="room" data-k="' + k + '"><div class="rt1"><span class="dn">' + DIR_ZH[k] + '</span><span class="chips2">';
      h += t.length ? t.map(function (id) { return '<span>' + esc(tagZh(id)) + '</span>'; }).join('') : '<em>未標記</em>';
      h += '</span>' + (s ? '<span class="th" style="background-image:url(' + s + ')"></span>' : '') + '</div>';
      if (it) h += '<div class="rl">' + esc(roomLine(it)) + '</div>';
      h += '</button>';
    });
    $('roomList').innerHTML = h;
    renderArCard(true);
  }

  function camOff() {
    Sensors.stopCamera();
    state.cam = false;
    document.body.classList.remove('cam-on');
    $('btnCam').textContent = '開啟鏡頭';
    $('btnCam').classList.remove('on');
  }
  function doCam() {
    if (state.cam) { camOff(); renderArCard(true); return; }
    Sensors.startCamera($('cam')).then(function (ok) {
      if (ok) {
        state.cam = true; document.body.classList.add('cam-on');
        $('btnCam').textContent = '關閉鏡頭'; $('btnCam').classList.add('on');
      } else toast('無法開啟鏡頭（未授權或裝置不支援）');
      renderArCard(true);
    });
  }

  /* 標記面板 */
  function openRoom(k) {
    state.edit = { k: k, tags: tagsOf(k).slice() };
    $('roomTitle').textContent = DIR_ZH[k] + '方有什麼？';
    drawChips();
    var cb = $('roomPhoto');
    cb.checked = false; cb.disabled = !state.cam;
    $('roomPhotoNote').textContent = state.cam ? '縮圖只留在記憶體，不上傳也不存檔' : '要先開啟鏡頭才能拍';
    $('roomSheet').classList.add('on');
  }
  function drawChips() {
    var cur = state.edit ? state.edit.tags : [];
    $('roomChips').innerHTML = roomTags().map(function (t) {
      return '<button class="chip' + (cur.indexOf(t.id) >= 0 ? ' on' : '') + '" data-act="chip" data-id="' + esc(t.id) + '" aria-pressed="' + (cur.indexOf(t.id) >= 0) + '">' + esc(t.zh) + '</button>';
    }).join('');
  }
  function toggleChip(id) {
    if (!state.edit) return;
    var i = state.edit.tags.indexOf(id);
    if (i >= 0) state.edit.tags.splice(i, 1); else state.edit.tags.push(id);
    drawChips();
  }
  function closeRoom() { $('roomSheet').classList.remove('on'); state.edit = null; }
  function doneRoom() {
    var e = state.edit;
    if (!e) return;
    if (e.tags.length) state.rooms[e.k] = e.tags; else delete state.rooms[e.k];
    if ($('roomPhoto').checked && state.cam) {
      var url = Sensors.snapshot($('cam'));
      if (url) state.shots[e.k] = url; else toast('鏡頭畫面尚未就緒，沒拍到照片');
    }
    var k = e.k;
    closeRoom(); save(); recompute();
    renderRooms();
    toast('已記下' + DIR_ZH[k] + '方' + (tagsOf(k).length ? '：' + tagsOf(k).map(tagZh).join('、') : '（清空）'));
  }

  function isMapVisible() { var m = $('mapBox'); return state.tab === 'ar' && m && m.clientWidth > 0; }
  function renderMap() {
    renderMapPlaceholder($('mapBox'), {
      facing: state.hasFacing ? state.facing : norm(state.sitDeg + 180),
      chart: calc && calc.chart ? calc.chart : null, loc: state.loc, rooms: state.rooms
    });
  }
  function doLocate() {
    toast('定位中…');
    Sensors.getLocation().then(function (loc) {
      state.loc = loc;
      toast(loc ? '已取得定位' : '無法取得定位');
      renderMap();
    });
  }

  /* 地圖佔位：之後換真地圖時只要換掉這個函式。
   * state：{ facing（大門朝向度數）, chart（可為 null）, loc（{lat,lng} 或 null）, rooms（{N:['bed']} 或 undefined） } */
  function renderMapPlaceholder(el, st) {
    var cv = el.querySelector('canvas');
    if (!cv) { cv = document.createElement('canvas'); el.appendChild(cv); }
    var w = el.clientWidth || 320, h = Math.round(w * 0.8);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.height = h + 'px';
    var g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0a0d16'; g.fillRect(0, 0, w, h);
    var SERIF = '"Noto Serif TC","Songti TC","PMingLiU",serif';
    var face = (st && typeof st.facing === 'number') ? st.facing : 0, fr = face * Math.PI / 180;
    var cxm = w / 2, cym = h / 2, big = Math.sqrt(w * w + h * h);
    var rooms = (st && st.rooms) || {};

    // 假街廓圖（固定亂數種子，北在上，整體依坐向旋轉使「向」朝上）
    g.save();
    g.translate(cxm, cym); g.rotate(-fr);
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    var xs = [], ys = [], p;
    for (p = -big; p < big; p += 38 + rnd() * 34) xs.push(p);
    for (p = -big; p < big; p += 34 + rnd() * 34) ys.push(p);
    g.fillStyle = 'rgba(212,175,55,.05)'; g.strokeStyle = 'rgba(212,175,55,.16)'; g.lineWidth = 1;
    for (var i = 0; i < xs.length - 1; i++) {
      for (var j = 0; j < ys.length - 1; j++) {
        if (rnd() < 0.12) continue;
        g.beginPath(); g.rect(xs[i] + 5, ys[j] + 5, xs[i + 1] - xs[i] - 10, ys[j + 1] - ys[j] - 10); g.fill(); g.stroke();
      }
    }
    g.strokeStyle = 'rgba(212,175,55,.5)'; g.lineWidth = 2.5; g.lineCap = 'round';
    xs.forEach(function (x) { g.beginPath(); g.moveTo(x, -big); g.lineTo(x, big); g.stroke(); });
    g.strokeStyle = 'rgba(212,175,55,.38)'; g.lineWidth = 2;
    ys.forEach(function (y) { g.beginPath(); g.moveTo(-big, y); g.lineTo(big, y); g.stroke(); });

    // 九宮格（北在上的真實方位；整體已旋轉）
    var cs = Math.min(w, h) * 0.24, rows = [['NW', 'N', 'NE'], ['W', 'C', 'E'], ['SW', 'S', 'SE']];
    function upright(x, y, fn) { g.save(); g.translate(x, y); g.rotate(fr); fn(); g.restore(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    var ch = st && st.chart;
    for (var r = 0; r < 3; r++) {
      for (var q = 0; q < 3; q++) {
        var k = rows[r][q], x = (q - 1) * cs, y = (r - 1) * cs;
        g.fillStyle = 'rgba(8,10,16,.7)'; g.strokeStyle = 'rgba(243,217,139,.7)'; g.lineWidth = 1.2;
        g.beginPath(); g.rect(x - cs / 2, y - cs / 2, cs, cs); g.fill(); g.stroke();
        (function (kk, xx, yy) {
          upright(xx, yy, function () {
            var tg = (rooms[kk] || []).map(function (id) { return tagZh(id); });
            var fz = Math.max(11, Math.round(cs * 0.22));
            g.font = '700 ' + Math.max(12, Math.round(cs * 0.26)) + 'px ' + SERIF;
            g.fillStyle = '#f3d98b';
            g.fillText(DIR_ZH[kk], 0, ch ? -cs * 0.3 : -cs * 0.15);
            if (ch && ch.palaces[kk]) {
              g.font = '700 ' + fz + 'px ' + SERIF;
              g.fillStyle = '#e8eaf0';
              g.fillText(ch.palaces[kk].mountain + ' ・ ' + ch.palaces[kk].facing, 0, -cs * 0.04);
            }
            if (tg.length && kk !== 'C') {
              g.font = '500 ' + fz + 'px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
              g.fillStyle = '#faecc3';
              var txt = tg.slice(0, 2).map(function (s) { return s.slice(0, 2); }).join('・') + (tg.length > 2 ? '…' : '');
              g.fillText(txt, 0, cs * 0.28);
            }
          });
        })(k, x, y);
      }
    }
    // 外圍四正方位字（隨坐向旋轉）
    var dd = cs * 1.5 + 16;
    [['北', 0, -dd], ['南', 0, dd], ['東', dd, 0], ['西', -dd, 0]].forEach(function (a) {
      upright(a[1], a[2], function () {
        g.font = '900 16px ' + SERIF;
        g.fillStyle = '#d4af37'; g.fillText(a[0], 0, 0);
      });
    });
    g.restore();

    // 住家標記（畫面中央，疊在中宮）
    g.save(); g.translate(cxm, cym + cs * 0.2);
    g.fillStyle = '#e05a47'; g.strokeStyle = '#faecc3'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(-8, 1); g.lineTo(-8, 10); g.lineTo(8, 10); g.lineTo(8, 1); g.lineTo(0, -8); g.closePath(); g.fill(); g.stroke();
    g.restore();

    // 「向」箭頭（畫面正上方 = 坐向的向）
    g.fillStyle = '#e05a47';
    g.beginPath(); g.moveTo(cxm - 7, 28); g.lineTo(cxm + 7, 28); g.lineTo(cxm, 16); g.closePath(); g.fill();
    g.font = '700 13px ' + SERIF; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#faecc3'; g.fillText('朝 ' + plainDir(mtAt(face).name), cxm, 42);

    // 角落字
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.font = '500 13px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillStyle = 'rgba(243,217,139,.95)'; g.fillText('地圖（示意）', 8, 8);
    g.textAlign = 'right'; g.textBaseline = 'bottom';
    g.fillStyle = 'rgba(232,234,240,.95)';
    var loc = st && st.loc;
    g.fillText(loc ? loc.lat.toFixed(4) + ', ' + loc.lng.toFixed(4) : '未定位', w - 8, h - 8);
    g.strokeStyle = 'rgba(212,175,55,.5)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, h - 1);
  }
  window.renderMapPlaceholder = renderMapPlaceholder;

  /* ---------- 分頁切換 ---------- */
  function layoutAr() {
    $('arScroll').style.setProperty('--artop', Luopan.arBottom() + 'px');
  }
  function setTab(name) {
    if (state.tab === 'ar' && name !== 'ar') {
      camOff(); closeRoom();
      Luopan.setManual(state.manual);
    }
    $('setSheet').classList.remove('on');
    state.tab = name;
    var pages = document.querySelectorAll('.page');
    for (var i = 0; i < pages.length; i++) pages[i].classList.toggle('on', pages[i].getAttribute('data-page') === name);
    var tb = document.querySelectorAll('#tabs button');
    for (var j = 0; j < tb.length; j++) tb[j].classList.toggle('on', tb[j].getAttribute('data-tab') === name);
    var canvasOn = name === 'compass' || name === 'ar';
    document.body.classList.toggle('canvas-off', !canvasOn);
    Luopan.setMode(name === 'ar' ? 'ar' : 'compass');
    Luopan.setActive(canvasOn);
    pushHeading();
    if (name === 'chart') renderChart();
    if (name === 'read') renderRead();
    if (name === 'compass') { renderCtl(); updateReadout(true); }
    if (name === 'ar') {
      Luopan.setManual(state.manual || !state.sensor);
      layoutAr(); renderRooms();
      if (isMapVisible()) renderMap();
    }
    save();
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-tab],[data-act]') : null;
    if (!t) return;
    if (t.hasAttribute('data-tab')) { setTab(t.getAttribute('data-tab')); return; }
    switch (t.getAttribute('data-act')) {
      case 'enable': doEnable(); break;
      case 'lock': doLock(); break;
      case 'unlock': doUnlock(); break;
      case 'nudge': doNudge(parseFloat(t.getAttribute('data-d'))); break;
      case 'useLock':
        if (!state.hasFacing) { toast('尚未鎖定朝向，請先到羅盤頁量測'); break; }
        setSitFromFacing(); save(); recompute(); toast('已帶入鎖定值');
        break;
      case 'camToggle': doCam(); break;
      case 'roomOpen': openRoom(dirKeyAt(state.heading)); break;
      case 'room': openRoom(t.getAttribute('data-k')); break;
      case 'chip': toggleChip(t.getAttribute('data-id')); break;
      case 'roomCancel': closeRoom(); break;
      case 'roomDone': doneRoom(); break;
      case 'locate': doLocate(); break;
      case 'gotoRooms': setTab('ar'); break;
      case 'settings': openSettings(); break;
      case 'setDone': $('setSheet').classList.remove('on'); break;
    }
  });
  $('fCorr').addEventListener('input', function () { applyCorr(parseFloat(this.value)); });

  window.addEventListener('resize', function () {
    if (state.tab === 'ar') { layoutAr(); if (isMapVisible()) renderMap(); }
  });

  /* ---------- 除錯：模擬方位與傾斜（最上方，可收合） ---------- */
  function buildDebug() {
    var d = document.createElement('div');
    d.className = 'dbg';
    d.innerHTML = '<button type="button" id="dbgBtn">除錯 ▾</button><div class="body"><div>模擬方位 <span id="dbgH">0</span>°</div><input id="dbgHeading" type="range" min="0" max="359" value="0">' +
      '<div style="margin-top:6px">傾斜 <span id="dbgT">25</span>%</div><input id="dbgTilt" type="range" min="0" max="100" value="25">' +
      '<div style="margin-top:8px"><button type="button" id="dbgPos" class="btn-sub" style="height:36px;width:100%">姿勢：平放（點此切換）</button></div></div>';
    document.body.appendChild(d);
    $('dbgBtn').addEventListener('click', function () {
      var o = d.classList.toggle('open'); this.textContent = o ? '除錯 ▴' : '除錯 ▾';
    });
    $('dbgHeading').addEventListener('input', function () {
      var v = +this.value; $('dbgH').textContent = v;
      if (!state.sensor) { state.sensor = true; state.manual = false; renderCtl(); }
      onSensor(v, null);
    });
    $('dbgTilt').addEventListener('input', function () {
      var v = +this.value; $('dbgT').textContent = v;
      state.tilt = v / 100; Luopan.setTilt(state.tilt);
    });
    $('dbgPos').addEventListener('click', function () {
      var up = state.posture !== 'upright';
      if (!state.sensor) { state.sensor = true; state.manual = false; }
      var wasOk = postureOk();
      state.posture = up ? 'upright' : 'flat';
      this.textContent = '姿勢：' + (up ? '直立' : '平放') + '（點此切換）';
      if (wasOk !== postureOk()) renderCtl();
      updateReadout(true); renderArCard(true);
    });
    // 設定面板最下方：感測器原始數值，供實機回報（尤其 iOS 直立時）
    var box = document.createElement('div');
    box.innerHTML = '<pre id="dbgInfo" style="margin:10px 0 8px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#aab2c2;white-space:pre-wrap;user-select:text;-webkit-user-select:text"></pre>' +
      '<div class="row" style="margin-top:0"><button class="btn-sub" id="dbgCopy" style="height:38px">複製</button></div>';
    var sheet = $('setSheet'), doneRow = sheet.lastElementChild;
    sheet.insertBefore(box, doneRow);
    function infoText() {
      var r = Sensors.debugInfo() || {};
      return 'alpha=' + fmt(r.alpha) + ' beta=' + fmt(r.beta) + ' gamma=' + fmt(r.gamma) + '\nwebkit=' + fmt(r.webkitCompassHeading) +
        ' posture=' + (r.posture || '-') + '\nUI posture=' + state.posture + ' heading=' + state.heading.toFixed(1);
    }
    function fmt(v) { return typeof v === 'number' ? v.toFixed(1) : '-'; }
    setInterval(function () { if (sheet.classList.contains('on')) $('dbgInfo').textContent = infoText(); }, 400);
    $('dbgCopy').addEventListener('click', function () {
      var pre = $('dbgInfo'), txt = infoText();
      pre.textContent = txt;
      function manual() {
        var rg = document.createRange(); rg.selectNodeContents(pre);
        var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(rg);
        toast('請手動複製已選取的文字');
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast('已複製'); }, manual);
        else manual();
      } catch (e) { manual(); }
    });
    window.__fs = { Luopan: Luopan, Sensors: Sensors, state: state };
  }

  /* ---------- 啟動 ---------- */
  function boot() {
    document.title = APP_NAME + ' · ' + APP_SUB;
    $('brandText').textContent = APP_NAME + ' ・ ' + APP_SUB;
    $('splashName').textContent = APP_NAME;
    $('splashSub').textContent = APP_SUB;
    load();
    Luopan.onManual = function (deg) {
      if (state.locked && state.tab !== 'ar') { state.facing = deg; setSitFromFacing(); save(); recompute(); }
      else { state.heading = deg; state.raw = norm(deg - state.corr); }
      updateReadout();
      if (state.tab === 'ar') renderArCard();
    };
    if (state.locked) { Luopan.setLocked(true); state.heading = state.facing; state.raw = norm(state.facing - state.corr); }
    Luopan.init($('bg'));
    Luopan.setTilt(state.tilt);
    Luopan.setManual(false);
    renderCtl();
    updateReadout(true);
    if (Sensors.isDebug) buildDebug();
    recompute();
    var tab = state.tab;
    state.tab = 'compass';
    setTab(tab);
    pushHeading();
    if (!fsOK()) {
      var tries = 0, iv = setInterval(function () {
        tries++;
        if (fsOK()) { clearInterval(iv); recompute(); }
        else if (tries > 20) clearInterval(iv);
      }, 300);
    }
    setTimeout(function () { document.body.classList.remove('intro'); }, 1500);
  }
  boot();
})();
