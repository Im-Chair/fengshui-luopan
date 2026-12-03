/* 觀宅 · 玄空羅盤：畫面邏輯（分頁、排盤、解讀、實景、地圖佔位、儲存）
 * 依賴：FS（core.js，可能尚未載入）、Luopan、Sensors
 */
(function () {
  'use strict';

  var KEY = 'fengshui-luopan-v1';
  var NAMES = '子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬';
  var DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  var DIR_ZH = { N: '北', NE: '東北', E: '東', SE: '東南', S: '南', SW: '西南', W: '西', NW: '西北', C: '中' };
  var LV_ZH = { good: '吉', mid: '平', bad: '凶' };
  var EAST = { 1: 1, 3: 1, 4: 1, 9: 1 };
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  var state = {
    heading: 0, tilt: 0.25, facing: 0, hasFacing: false, locked: false, sitDeg: 0,
    year: new Date().getFullYear(), birth: '', gender: '', tab: 'compass',
    sensor: false, manual: false, accuracy: null, loc: null, cam: false,
    shots: {}, mode: 'compass'
  };
  var calc = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function norm(d) { d %= 360; return d < 0 ? d + 360 : d; }
  function fsOK() { return typeof FS !== 'undefined' && FS && typeof FS.flyingChart === 'function'; }

  /* ---------- 儲存（鏡頭縮圖不存） ---------- */
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        facing: state.facing, hasFacing: state.hasFacing, locked: state.locked, sitDeg: state.sitDeg,
        year: state.year, birth: state.birth, gender: state.gender, tab: state.tab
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
      if (s.tab === 'chart' || s.tab === 'read') state.tab = s.tab;
    } catch (e) { /* 略 */ }
  }

  /* ---------- toast ---------- */
  var toastTimer = 0;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2200);
  }

  /* ---------- 山向小工具（優先用 FS，沒有就用本地算法） ---------- */
  function mtAt(deg) {
    if (fsOK() && FS.mountainAt) { try { return FS.mountainAt(deg); } catch (e) { /* 退回本地 */ } }
    var d = norm(deg), idx = Math.floor(norm(d + 7.5) / 15) % 24, off = d - idx * 15;
    if (off > 180) off -= 360;
    return { index: idx, name: NAMES.charAt(idx), offset: off, jian: Math.abs(off) > 4.5 };
  }
  function dirKeyAt(deg) { return DIRS[Math.floor(norm(deg + 22.5) / 45) % 8]; }
  function currentDeg() { return state.locked ? state.facing : state.heading; }
  function setSitFromFacing() { state.sitDeg = norm(state.facing + 180); }

  /* ---------- 運算（FS） ---------- */
  function birthDate() {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(state.birth || '');
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 4)); // 台灣當天正午
  }
  function compute() {
    if (!fsOK()) return null;
    try {
      var period = FS.period(state.year);
      var chart = FS.flyingChart(period, state.sitDeg);
      var annual = FS.annualChart(new Date());
      var bd = birthDate(), ming = null;
      if (bd && state.gender) ming = FS.mingGua(bd, state.gender);
      var house = null;
      try { house = FS.houseGua(state.sitDeg); } catch (e) { /* 略 */ }
      var interp = FS.interpret(chart, annual, ming) || [];
      var lv = {};
      interp.forEach(function (it) { lv[it.palace] = it; });
      return { period: period, chart: chart, annual: annual, ming: ming, house: house, interp: interp, lv: lv };
    } catch (e) {
      if (window.console) console.error(e);
      return { error: e };
    }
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
    if (state.tab === 'ar') { renderArCard(true); }
  }

  /* ---------- 一、羅盤頁 ---------- */
  var lastRead = 0;
  function updateReadout(force) {
    var now = Date.now();
    if (!force && now - lastRead < 90) return;
    lastRead = now;
    var has = state.sensor || state.manual || state.locked || state.hasFacing && state.locked;
    var main = $('readMain'), sit = $('readSit'), jian = $('readJian'), acc = $('readAcc');
    if (!has) {
      main.textContent = '— — —'; sit.textContent = '請先啟用指南針'; jian.hidden = true; acc.textContent = '';
      return;
    }
    var d = currentDeg(), mt = mtAt(d), sitMt = mtAt(norm(d + 180));
    main.textContent = mt.name + '山 ' + d.toFixed(1) + '°';
    sit.textContent = '坐' + sitMt.name + '向' + mt.name;
    jian.hidden = !mt.jian;
    if (state.accuracy != null && state.accuracy >= 0 && !state.locked) acc.textContent = '指南針精度 ±' + Math.round(state.accuracy) + '°';
    else acc.textContent = state.locked ? '已鎖定' : '';
  }

  function renderCtl() {
    var h = '';
    if (state.locked) {
      h += '<button class="btn-main" data-act="unlock">重新量測</button>';
      h += '<div class="row nudge">' + [-5, -0.5, 0.5, 5].map(function (d) {
        return '<button class="btn-sub" data-act="nudge" data-d="' + d + '">' + (d > 0 ? '+' : '−') + Math.abs(d) + '°</button>';
      }).join('') + '</div>';
    } else if (state.sensor || state.manual) {
      h += '<button class="btn-main" data-act="lock">鎖定坐向</button>';
    } else {
      h += '<button class="btn-main" data-act="enable">啟用指南針</button>';
    }
    $('ctl').innerHTML = h;
  }

  function pushHeading() {
    Luopan.setHeading(state.tab === 'ar' ? state.heading : currentDeg());
  }

  function onSensor(h, ex) {
    state.heading = h;
    if (ex) {
      if (ex.tilt != null) { state.tilt = ex.tilt; Luopan.setTilt(ex.tilt); }
      if (ex.accuracy != null) state.accuracy = ex.accuracy;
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
    state.facing = norm(state.heading);
    state.hasFacing = true; state.locked = true;
    setSitFromFacing();
    Luopan.setLocked(true);
    pushHeading(); renderCtl(); updateReadout(true); save(); recompute();
    var mt = mtAt(state.facing), sm = mtAt(state.sitDeg);
    toast('已鎖定：坐' + sm.name + '向' + mt.name);
  }
  function doUnlock() {
    state.locked = false;
    state.heading = state.facing;
    Luopan.setLocked(false);
    pushHeading(); renderCtl(); updateReadout(true); save();
  }
  function doNudge(d) {
    state.facing = norm(state.facing + d);
    setSitFromFacing();
    pushHeading(); updateReadout(true); save(); recompute();
  }

  /* ---------- 二、排盤頁 ---------- */
  var chartBuilt = false;
  function buildChartPage() {
    var opts = '';
    for (var i = 0; i < 24; i++) {
      var sn = NAMES.charAt(i), fn = NAMES.charAt((i + 12) % 24);
      opts += '<option value="' + i + '">坐' + sn + '向' + fn + '</option>';
    }
    $('pg-chart').innerHTML =
      '<div class="ptitle"><i></i><b>排盤</b><i></i></div>' +
      '<section class="card"><div class="form">' +
      '<div class="fld"><label for="fYear">建造或入住年份</label><input id="fYear" type="number" inputmode="numeric" min="1864" max="2200"></div>' +
      '<div class="fld"><label for="fGender">性別（可留空）</label><select id="fGender"><option value="">不填</option><option value="M">男</option><option value="F">女</option></select></div>' +
      '<div class="fld wide"><label for="fBirth">出生年月日（可留空）</label><input id="fBirth" type="date" min="1864-01-01"></div>' +
      '<div class="fld wide"><label for="fSit">坐向</label><div class="sitrow"><select id="fSit">' + opts + '</select>' +
      '<button type="button" data-act="useLock">帶入鎖定值</button></div></div>' +
      '</div></section><div id="chartOut"></div>';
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
    chartBuilt = true;
  }

  var GRID_ROWS = [['SE', 'S', 'SW'], ['E', 'C', 'W'], ['NE', 'N', 'NW']]; // 上南下北、左東右西
  function renderChart() {
    if (!chartBuilt) buildChartPage();
    $('fSit').value = String(mtAt(state.sitDeg).index);
    var out = $('chartOut');
    if (!fsOK()) { out.innerHTML = '<div class="card msg">算法載入中…</div>'; return; }
    if (!calc || calc.error || !calc.chart) { out.innerHTML = '<div class="card msg">排盤時發生錯誤，請檢查輸入。</div>'; return; }
    var c = calc.chart, sm = mtAt(state.sitDeg), fm = mtAt(norm(state.sitDeg + 180));
    var h = '<section class="card">';
    h += c.pattern ? '<div class="pattern">' + esc(c.pattern) + '</div>' : '<div class="pattern none">此坐向無特殊格局</div>';
    h += '<div class="psub">第 ' + c.period + ' 運・坐' + esc(c.sit.name) + '向' + esc(c.face.name) + (c.jian ? '・<em>兼向</em>' : '') +
      (state.hasFacing ? '' : '・預設坐向，可至羅盤頁量測') + '</div>';
    h += '<div class="panwrap"><span class="ax t">南</span><span class="ax b">北</span><span class="ax l">東</span><span class="ax r">西</span><div class="pan">';
    GRID_ROWS.forEach(function (row) {
      row.forEach(function (k) {
        var p = c.palaces[k], it = calc.lv[k], an = calc.annual.palaces[k];
        var cls = 'cell' + (it && it.level === 'good' ? ' good' : (it && it.level === 'bad' ? ' bad' : ''));
        var tm = starTone(p.mountain), tf = starTone(p.facing);
        h += '<div class="' + cls + '">';
        if (c.sit.palace === k) h += '<span class="tg">坐</span>';
        else if (c.face.palace === k) h += '<span class="tg f">向</span>';
        h += '<span class="st mt' + (tm ? ' t-' + tm : '') + '" title="山星">' + p.mountain + '</span>';
        h += '<span class="st fc' + (tf ? ' t-' + tf : '') + '" title="向星">' + p.facing + '</span>';
        h += '<span class="st bs" title="運星">' + p.base + '</span>';
        h += '<span class="dn">' + DIR_ZH[k] + '</span>';
        h += '<span class="yr" title="流年星">流' + an + '</span>';
        h += '</div>';
      });
    });
    h += '</div></div><div class="legend"><span class="g">吉（旺、生、進氣）</span><span class="r">凶（死、煞氣）</span><span>左上山星・右上向星・中下運星</span></div>';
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
      if (hasHouse) h += '<div class="bzhead" style="margin-top:10px"><span>宅卦 <b>' + esc(hg) + '（' + (EAST[houseNum] ? '東四宅' : '西四宅') + '）</b></span></div>';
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

  /* ---------- 三、解讀頁 ---------- */
  function renderRead() {
    var el = $('pg-read');
    var h = '<div class="ptitle"><i></i><b>解讀</b><i></i></div>';
    if (!fsOK()) { el.innerHTML = h + '<div class="card msg">算法載入中…</div>'; return; }
    if (!calc || calc.error || !calc.chart) { el.innerHTML = h + '<div class="card msg">解讀時發生錯誤，請回排盤頁檢查輸入。</div>'; return; }
    var list = calc.interp, g = 0, m = 0, b = 0, best = [], worst = [];
    list.forEach(function (it) {
      if (it.level === 'good') { g++; best.push(it.title); } else if (it.level === 'bad') { b++; worst.push(it.title); } else m++;
    });
    var c = calc.chart;
    h += '<section class="card rc sum"><div class="rh"><h4>總評</h4><span class="tag">第 ' + c.period + ' 運</span></div>';
    h += '<div class="note">坐' + esc(c.sit.name) + '向' + esc(c.face.name) + (c.jian ? '（兼向）' : '') + '・' + esc(c.pattern || '無特殊格局') +
      '・流年 ' + esc(calc.annual.ganzhi) + '</div>';
    h += '<div class="sumnum"><span class="g"><b>' + g + '</b>吉</span><span class="m"><b>' + m + '</b>平</span><span class="r"><b>' + b + '</b>凶</span></div>';
    h += '<ul>';
    if (best.length) h += '<li>相對較佳：' + esc(best.join('、')) + '</li>';
    if (worst.length) h += '<li>相對需留意：' + esc(worst.join('、')) + '</li>';
    if (!best.length && !worst.length) h += '<li>各宮表現平均，維持整潔通風即可。</li>';
    h += '</ul>';
    if (!calc.ming) h += '<ul class="adv"><li>填入出生資料與性別，可加入命卦八宅的個人化建議。</li></ul>';
    h += '</section>';
    list.forEach(function (it) {
      h += '<section class="card rc"><div class="rh"><h4>' + esc(it.title) + '</h4><span class="tag ' + it.level + '">' + LV_ZH[it.level] + '</span></div>';
      if (it.lines && it.lines.length) h += '<ul>' + it.lines.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>';
      if (it.advice && it.advice.length) h += '<ul class="adv">' + it.advice.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>';
      h += '</section>';
    });
    h += '<p class="disc">傳統術數內容，僅供參考。</p>';
    el.innerHTML = h;
  }

  /* ---------- 四、實景頁 ---------- */
  var lastArHtml = '';
  function renderArCard(force) {
    var k = dirKeyAt(state.heading), el = $('arCard');
    var h = '<div class="dir">' + DIR_ZH[k] + '方</div>';
    if (!fsOK()) h += '<div class="one">算法載入中…</div>';
    else if (calc && calc.chart) {
      var p = calc.chart.palaces[k], it = calc.lv[k];
      var tm = starTone(p.mountain), tf = starTone(p.facing);
      h += '<div class="stars">山星 <b' + (tm ? ' class="t-' + tm + '"' : '') + '>' + p.mountain + '</b>　向星 <b' + (tf ? ' class="t-' + tf + '"' : '') + '>' + p.facing + '</b>　運星 <b>' + p.base + '</b></div>';
      var one = '';
      if (it && it.lines && it.lines.length) one = it.lines[0];
      if (it) h += '<div class="one"><span class="tag ' + it.level + '" style="margin-right:6px">' + LV_ZH[it.level] + '</span>' + esc(one) + '</div>';
    } else h += '<div class="one">尚無排盤資料</div>';
    if (force || h !== lastArHtml) { el.innerHTML = h; lastArHtml = h; }
    // 目前朝向的方位格加框
    var cells = document.querySelectorAll('.th');
    for (var i = 0; i < cells.length; i++) cells[i].classList.toggle('cur', cells[i].getAttribute('data-k') === k);
  }

  function renderThumbs() {
    var order = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], h = '';
    order.forEach(function (k) {
      var s = state.shots[k];
      h += '<div class="th' + (s ? ' has' : '') + '" data-k="' + k + '"' + (s ? ' style="background-image:url(' + s + ')"' : '') + '><span>' + DIR_ZH[k] + '</span></div>';
    });
    $('thumbs').innerHTML = h;
  }

  function setArMsg() {
    var m = '';
    if (!state.cam) m = '鏡頭未開啟；沒有鏡頭權限也能使用方位尺與小羅盤。';
    if (!state.sensor && !state.manual) m += (m ? '　' : '') + '尚未啟用指南針，可先到羅盤頁啟用，或左右拖曳小羅盤手動轉向。';
    $('arMsg').textContent = m;
    $('btnCam').textContent = state.cam ? '關閉鏡頭' : '開啟鏡頭';
    $('btnCam').classList.toggle('on', state.cam);
  }
  function camOff() {
    Sensors.stopCamera();
    state.cam = false;
    document.body.classList.remove('cam-on');
  }
  function doCam() {
    if (state.cam) { camOff(); setArMsg(); return; }
    Sensors.startCamera($('cam')).then(function (ok) {
      if (ok) { state.cam = true; document.body.classList.add('cam-on'); }
      else toast('無法開啟鏡頭（未授權或裝置不支援）');
      setArMsg();
    });
  }
  function doShot() {
    if (!state.cam) { toast('請先開啟鏡頭'); return; }
    var url = Sensors.snapshot($('cam'));
    if (!url) { toast('鏡頭畫面尚未就緒'); return; }
    var k = dirKeyAt(state.heading);
    state.shots[k] = url;
    renderThumbs(); renderArCard(true);
    toast('已記錄' + DIR_ZH[k] + '方實景');
  }
  function toggleSheet() {
    var sh = $('arSheet'), on = !sh.classList.contains('on');
    sh.classList.toggle('on', on);
    if (on) { renderThumbs(); renderArCard(true); renderMap(); }
  }
  function renderMap() {
    renderMapPlaceholder($('mapBox'), {
      facing: state.hasFacing ? state.facing : norm(state.sitDeg + 180),
      chart: calc && calc.chart ? calc.chart : null, loc: state.loc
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
   * state：{ facing（向度數）, chart（可為 null）, loc（{lat,lng} 或 null） } */
  function renderMapPlaceholder(el, st) {
    var cv = el.querySelector('canvas');
    if (!cv) { cv = document.createElement('canvas'); el.appendChild(cv); }
    var w = el.clientWidth || 320, h = Math.round(w * 0.75);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.height = h + 'px';
    var g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0a0d16'; g.fillRect(0, 0, w, h);
    var face = (st && typeof st.facing === 'number') ? st.facing : 0, fr = face * Math.PI / 180;
    var cxm = w / 2, cym = h / 2, big = Math.sqrt(w * w + h * h);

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
    var cs = Math.min(w, h) * 0.2, rows = [['NW', 'N', 'NE'], ['W', 'C', 'E'], ['SW', 'S', 'SE']];
    function upright(x, y, fn) { g.save(); g.translate(x, y); g.rotate(fr); fn(); g.restore(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    var ch = st && st.chart;
    for (var r = 0; r < 3; r++) {
      for (var q = 0; q < 3; q++) {
        var k = rows[r][q], x = (q - 1) * cs, y = (r - 1) * cs;
        g.fillStyle = 'rgba(8,10,16,.62)'; g.strokeStyle = 'rgba(243,217,139,.7)'; g.lineWidth = 1.2;
        g.beginPath(); g.rect(x - cs / 2, y - cs / 2, cs, cs); g.fill(); g.stroke();
        (function (kk, xx, yy) {
          upright(xx, yy, function () {
            g.font = '700 ' + Math.round(cs * 0.3) + 'px "Noto Serif TC","Songti TC","PMingLiU",serif';
            g.fillStyle = '#f3d98b';
            g.fillText(DIR_ZH[kk], 0, ch ? -cs * 0.14 : 0);
            if (ch && ch.palaces[kk]) {
              g.font = '500 ' + Math.round(cs * 0.22) + 'px "Noto Serif TC","Songti TC","PMingLiU",serif';
              g.fillStyle = '#9aa3b5';
              g.fillText(ch.palaces[kk].mountain + ' ・ ' + ch.palaces[kk].facing, 0, cs * 0.2);
            }
          });
        })(k, x, y);
      }
    }
    // 外圍四正方位字（隨坐向旋轉）
    var dd = cs * 1.5 + 15;
    [['北', 0, -dd], ['南', 0, dd], ['東', dd, 0], ['西', -dd, 0]].forEach(function (a) {
      upright(a[1], a[2], function () {
        g.font = '900 15px "Noto Serif TC","Songti TC","PMingLiU",serif';
        g.fillStyle = '#d4af37'; g.fillText(a[0], 0, 0);
      });
    });
    g.restore();

    // 住家標記（畫面中央）
    g.save(); g.translate(cxm, cym);
    g.fillStyle = '#e05a47'; g.strokeStyle = '#faecc3'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(-9, 2); g.lineTo(-9, 12); g.lineTo(9, 12); g.lineTo(9, 2); g.lineTo(0, -8); g.closePath(); g.fill(); g.stroke();
    g.restore();

    // 「向」箭頭（畫面正上方 = 坐向的向）
    g.fillStyle = '#e05a47';
    g.beginPath(); g.moveTo(cxm - 7, 26); g.lineTo(cxm + 7, 26); g.lineTo(cxm, 14); g.closePath(); g.fill();
    g.font = '700 12px "Noto Serif TC","Songti TC","PMingLiU",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#faecc3'; g.fillText('向 ' + mtAt(face).name, cxm, 38);

    // 角落字
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.font = '500 11px "Noto Serif TC","Songti TC","PMingLiU",serif';
    g.fillStyle = 'rgba(243,217,139,.85)'; g.fillText('地圖（示意）', 8, 8);
    g.textAlign = 'right'; g.textBaseline = 'bottom';
    g.fillStyle = 'rgba(232,234,240,.85)';
    var loc = st && st.loc;
    g.fillText(loc ? loc.lat.toFixed(4) + ', ' + loc.lng.toFixed(4) : '未定位', w - 8, h - 8);
    g.strokeStyle = 'rgba(212,175,55,.5)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, h - 1);
  }
  window.renderMapPlaceholder = renderMapPlaceholder;

  /* ---------- 分頁切換 ---------- */
  function setTab(name) {
    if (state.tab === 'ar' && name !== 'ar') {
      camOff(); $('arSheet').classList.remove('on'); setArMsg();
      Luopan.setManual(state.manual);
    }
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
      renderThumbs(); renderArCard(true); setArMsg();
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
        if (!state.hasFacing) { toast('尚未鎖定坐向，請先到羅盤頁量測'); break; }
        setSitFromFacing(); save(); recompute(); toast('已帶入鎖定值');
        break;
      case 'camToggle': doCam(); break;
      case 'shot': doShot(); break;
      case 'sheet': toggleSheet(); break;
      case 'locate': doLocate(); break;
    }
  });

  window.addEventListener('resize', function () {
    if ($('arSheet').classList.contains('on')) renderMap();
  });

  /* ---------- 除錯：模擬方位與傾斜 ---------- */
  function buildDebug() {
    var d = document.createElement('div');
    d.className = 'dbg';
    d.innerHTML = '<div>模擬方位 <span id="dbgH">0</span>°</div><input id="dbgHeading" type="range" min="0" max="359" value="0">' +
      '<label>傾斜 <span id="dbgT">25</span>%</label><input id="dbgTilt" type="range" min="0" max="100" value="25">';
    document.body.appendChild(d);
    $('dbgHeading').addEventListener('input', function () {
      var v = +this.value; $('dbgH').textContent = v;
      if (!state.sensor) { state.sensor = true; state.manual = false; renderCtl(); }
      onSensor(v, null);
    });
    $('dbgTilt').addEventListener('input', function () {
      var v = +this.value; $('dbgT').textContent = v;
      state.tilt = v / 100; Luopan.setTilt(state.tilt);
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
      else state.heading = deg;
      updateReadout();
      if (state.tab === 'ar') renderArCard();
    };
    if (state.locked) { Luopan.setLocked(true); state.heading = state.facing; }
    Luopan.init($('bg'));
    Luopan.setTilt(state.tilt);
    Luopan.setManual(false);
    renderCtl();
    updateReadout(true);
    if (Sensors.isDebug) buildDebug();
    recompute();
    // 還原分頁（首次進場前先把頁面指好）
    var tab = state.tab;
    state.tab = 'compass';
    setTab(tab);
    pushHeading();
    // FS 較晚載入時補算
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
