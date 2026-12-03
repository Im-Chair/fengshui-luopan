/* 觀宅 · 玄空羅盤：會動的羅盤（全螢幕 canvas）
 * 全域 Luopan：init / setHeading / setTilt / setChart / setLocked / setMode
 * 另有 setManual / setActive / onManual / burst / mountainName 供 ui.js 使用
 * 五層離屏貼圖（刻度、二十四山、八卦、九宮飛星、天池），主迴圈只貼圖。
 */
var Luopan = (function () {
  'use strict';

  var OFF = 1024, M = 512;
  var GOLD = ['#faecc3', '#f3d98b', '#d4af37', '#b89228', '#8c6b15'];
  var VERM = '#e05a47', TEAL = '#2dd4bf';
  var SERIF = '"Noto Serif TC","Songti TC","PMingLiU",serif';
  var NAMES = '子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬';
  var BRANCH = '子丑寅卯辰巳午未申酉戌亥';
  var DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  var DIR_ZH = { N: '北', NE: '東北', E: '東', SE: '東南', S: '南', SW: '西南', W: '西', NW: '西北' };
  var YAO = { N: '010', NE: '100', E: '001', SE: '110', S: '101', SW: '000', W: '011', NW: '111' };
  var LUOSHU = { N: 1, NE: 8, E: 3, SE: 4, S: 9, SW: 2, W: 7, NW: 6, C: 5 };
  var GRID = [['NW', 'N', 'NE'], ['W', 'C', 'E'], ['SW', 'S', 'SE']];
  var TAU = Math.PI * 2;

  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var SPEED = reduce ? 0.12 : 1;

  var canvas = null, ctx = null;
  var W = 0, H = 0, dpr = 1;
  var layers = {};
  var S = {
    heading: 0, cur: 0, tilt: 0.25, curTilt: 0.25,
    locked: false, mode: 'compass', chart: null, tone: null,
    manual: false, active: true
  };
  var L = { R: 160, cy: 300, ruler: 0, bgA: 0.9, init: false };
  var raf = 0, last = 0, t = 0, introT = 0;
  var ripples = [], bursts = [], parts = [];
  var sprGold = null, sprTeal = null;
  var api = { onManual: null };

  /* ---------- 小工具 ---------- */
  function norm(d) { d %= 360; return d < 0 ? d + 360 : d; }
  function delta(a, b) { var d = norm(b - a); return d > 180 ? d - 360 : d; }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function ring(g, r, a, lw) {
    g.beginPath(); g.arc(0, 0, r, 0, TAU);
    g.strokeStyle = 'rgba(212,175,55,' + a + ')'; g.lineWidth = lw; g.stroke();
  }
  function ray(g, ang, r1, r2) {
    g.beginPath();
    g.moveTo(Math.sin(ang) * r1, -Math.cos(ang) * r1);
    g.lineTo(Math.sin(ang) * r2, -Math.cos(ang) * r2);
    g.stroke();
  }
  function font(w, s) { return w + ' ' + s + 'px ' + SERIF; }
  function mountainName(deg) { return NAMES.charAt(Math.floor(norm(deg + 7.5) / 15) % 24); }

  /* ---------- 第一層：360 度刻度 ---------- */
  function buildScale() {
    var c = mk(OFF, OFF), g = c.getContext('2d');
    g.translate(M, M);
    ring(g, 502, 0.65, 1.8);
    ring(g, 442, 0.5, 1.3);
    ring(g, 497, 0.2, 1);
    for (var i = 0; i < 72; i++) {
      var a = i * 5 * Math.PI / 180, major = i % 3 === 0;
      g.strokeStyle = 'rgba(243,217,139,' + (major ? 0.7 : 0.35) + ')';
      g.lineWidth = major ? 1.6 : 1;
      ray(g, a, 500, major ? 478 : 490);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (var k = 0; k < 24; k++) {
      g.save();
      g.rotate(k * 15 * Math.PI / 180);
      g.translate(0, -461);
      g.font = font(500, 17);
      g.fillStyle = k % 6 === 0 ? GOLD[1] : GOLD[3];
      g.globalAlpha = k % 6 === 0 ? 1 : 0.85;
      g.fillText(String(k * 15), 0, 0);
      g.restore();
    }
    layers.scale = c;
  }

  /* ---------- 第二層：二十四山 ---------- */
  function buildMount() {
    var c = mk(OFF, OFF), g = c.getContext('2d');
    g.translate(M, M);
    ring(g, 442, 0.5, 1.3);
    ring(g, 360, 0.55, 1.4);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (var k = 0; k < 24; k++) {
      var ang = k * 15 * Math.PI / 180, ch = NAMES.charAt(k);
      var branch = BRANCH.indexOf(ch) >= 0, kua = '艮巽坤乾'.indexOf(ch) >= 0;
      g.save();
      g.rotate(ang);
      g.translate(0, -401);
      g.font = font(700, k % 6 === 0 ? 40 : (kua ? 36 : 32));
      g.fillStyle = branch ? GOLD[0] : (kua ? GOLD[1] : GOLD[2]);
      g.globalAlpha = 0.96;
      g.fillText(ch, 0, 0);
      g.restore();
      g.strokeStyle = 'rgba(212,175,55,.32)'; g.lineWidth = 1;
      ray(g, ang + Math.PI / 24, 360, 442);
    }
    layers.mount = c;
  }

  /* ---------- 第三層：八卦爻象 + 方位字 ---------- */
  function buildBagua() {
    var c = mk(OFF, OFF), g = c.getContext('2d');
    g.translate(M, M);
    ring(g, 360, 0.5, 1.4);
    ring(g, 285, 0.55, 1.4);
    ring(g, 352, 0.18, 1);
    for (var i = 0; i < 8; i++) {
      var key = DIRS[i];
      g.save();
      g.rotate(i * Math.PI / 4);
      g.strokeStyle = 'rgba(212,175,55,.22)'; g.lineWidth = 1;
      ray(g, Math.PI / 8, 285, 360);
      for (var j = 0; j < 3; j++) {
        var y = -343 + j * 12, w = 66, h = 7;
        g.fillStyle = j === 1 ? GOLD[1] : GOLD[2];
        g.globalAlpha = 0.92;
        if (YAO[key].charAt(j) === '1') g.fillRect(-w / 2, y - h / 2, w, h);
        else { g.fillRect(-w / 2, y - h / 2, w * 0.42, h); g.fillRect(w / 2 - w * 0.42, y - h / 2, w * 0.42, h); }
      }
      g.globalAlpha = 1;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = font(700, i % 2 === 0 ? 30 : 22);
      g.fillStyle = i % 2 === 0 ? GOLD[0] : GOLD[3];
      g.fillText(DIR_ZH[key], 0, -304);
      g.restore();
    }
    layers.bagua = c;
  }

  /* ---------- 第四層：九宮飛星（八個扇形格；有盤顯示山星、向星、運星，沒盤畫洛書數） ---------- */
  function buildGrid() {
    var c = mk(OFF, OFF), g = c.getContext('2d');
    g.translate(M, M);
    var RIN = 122, ROUT = 280, chart = S.chart, tone = S.tone;
    ring(g, ROUT, 0.55, 1.4);
    ring(g, ROUT - 8, 0.2, 1);
    ring(g, RIN, 0.5, 1.3);
    // 扇形分隔線（八卦環內側多的這一環）
    g.strokeStyle = 'rgba(212,175,55,.38)'; g.lineWidth = 1.2;
    for (var d = 0; d < 8; d++) ray(g, (d * 45 + 22.5) * Math.PI / 180, RIN, ROUT);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    function star(n, kind, x, y, size, base) {
      var tn = tone ? tone(n, kind) : null;
      g.font = font(900, size);
      g.fillStyle = tn === 'good' ? TEAL : (tn === 'bad' ? VERM : base);
      g.fillText(String(n), x, y);
    }
    for (var i = 0; i < 8; i++) {
      var key = DIRS[i];
      g.save();
      g.rotate(i * Math.PI / 4);
      if (!chart) {
        g.font = font(700, 86); g.fillStyle = GOLD[2]; g.globalAlpha = 0.85;
        g.fillText(String(LUOSHU[key]), 0, -200);
        g.globalAlpha = 1;
      } else {
        var pl = chart.palaces && chart.palaces[key];
        if (pl) {
          star(pl.mountain, 'mountain', -44, -214, 64, GOLD[0]);
          star(pl.facing, 'facing', 44, -214, 64, GOLD[0]);
          g.font = font(700, 40); g.fillStyle = GOLD[3];
          g.fillText(String(pl.base), 0, -158);
          var mark = '';
          if (chart.sit && chart.sit.palace === key) mark = '背';
          else if (chart.face && chart.face.palace === key) mark = '門';
          if (mark) {
            g.font = font(700, 26);
            g.fillStyle = mark === '門' ? VERM : GOLD[2];
            g.fillText(mark, 0, -258);
          }
        }
      }
      g.restore();
    }
    // 中宮：小牌放在天池外圈上方（盤面北側）
    if (chart && chart.palaces && chart.palaces.C) {
      var cp = chart.palaces.C;
      g.fillStyle = 'rgba(8,10,16,.92)'; g.strokeStyle = 'rgba(243,217,139,.6)'; g.lineWidth = 1.5;
      g.beginPath();
      if (g.roundRect) g.roundRect(-74, -108, 148, 44, 10); else g.rect(-74, -108, 148, 44);
      g.fill(); g.stroke();
      star(cp.mountain, 'mountain', -44, -85, 36, GOLD[0]);
      g.font = font(700, 26); g.fillStyle = GOLD[3]; g.fillText(String(cp.base), 0, -85);
      star(cp.facing, 'facing', 44, -85, 36, GOLD[0]);
    } else if (!chart) {
      g.font = font(700, 40); g.fillStyle = GOLD[3]; g.globalAlpha = 0.8;
      g.fillText(String(LUOSHU.C), 0, -86); g.globalAlpha = 1;
    }
    layers.grid = c;
  }

  /* ---------- 第五層：天池 + 紅白磁針 ---------- */
  function buildPool() {
    var c = mk(OFF, OFF), g = c.getContext('2d');
    g.translate(M, M);
    var rg = g.createRadialGradient(0, 0, 4, 0, 0, 50);
    rg.addColorStop(0, '#1a2033'); rg.addColorStop(1, '#090b12');
    g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.fill();
    ring(g, 50, 0.85, 2.2);
    ring(g, 43, 0.35, 1);
    // 磁針：紅端指北、白端指南（磁針與盤面同轉，盤上北向即真北）
    g.beginPath(); g.moveTo(0, -42); g.lineTo(-8, 0); g.lineTo(8, 0); g.closePath();
    g.fillStyle = VERM; g.fill();
    g.beginPath(); g.moveTo(0, 42); g.lineTo(-8, 0); g.lineTo(8, 0); g.closePath();
    g.fillStyle = '#e8eaf0'; g.fill();
    g.fillStyle = GOLD[2]; g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.fill();
    g.fillStyle = '#0b0d14'; g.beginPath(); g.arc(0, 0, 1.8, 0, TAU); g.fill();
    layers.pool = c;
  }

  function buildStatic() { buildScale(); buildMount(); buildBagua(); buildPool(); buildGrid(); }

  /* ---------- 粒子貼圖 ---------- */
  function sprite(inner, mid) {
    var c = mk(64, 64), g = c.getContext('2d');
    var r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, inner); r.addColorStop(0.28, mid); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return c;
  }
  function initParts() {
    parts = [];
    for (var i = 0; i < 120; i++) {
      var z = Math.pow(Math.random(), 1.6) * 0.8 + 0.2;
      parts.push({
        bx: Math.random(), y: Math.random(), z: z,
        v: 8 + z * 26 + Math.random() * 6, amp: 6 + Math.random() * 16,
        f: 0.25 + Math.random() * 0.5, ph: Math.random() * TAU, tw: 0.8 + Math.random() * 1.8,
        sp: Math.random() < 0.05 ? sprTeal : sprGold
      });
    }
  }

  /* ---------- 尺寸與版面 ---------- */
  function rulerY() { return Math.max(56, H * 0.065); }
  function arR() { return Math.min(Math.min(W, 480) * 0.2, 72, H * 0.095); }
  function layoutFor(mode) {
    var Wc = Math.min(W, 480);
    if (mode === 'ar') return { R: arR(), cy: rulerY() + 74 + 16 + arR(), ruler: 1, bgA: 0.5 };
    return { R: Math.min(Wc * 0.40, H * 0.2, 210), cy: H * 0.48, ruler: 0, bgA: 0.9 };
  }
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var t0 = layoutFor(S.mode);
    L.R = t0.R; L.cy = t0.cy; L.ruler = t0.ruler; L.bgA = t0.bgA; L.init = true;
  }

  /* ---------- 繪圖：水平方位尺（AR） ---------- */
  function drawRuler(a) {
    var Wc = Math.min(W, 480), x0 = (W - Wc) / 2 + 14, w = Wc - 28;
    var y0 = rulerY(), h = 74, ppd = w / 90, cxr = W / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(8,10,16,.55)';
    ctx.strokeStyle = 'rgba(212,175,55,.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
    var start = Math.floor((S.cur - 50) / 5) * 5;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var d = start; d <= S.cur + 50; d += 5) {
      var x = cxr + (d - S.cur) * ppd, nd = norm(d), major = nd % 15 === 0;
      ctx.strokeStyle = major ? 'rgba(243,217,139,.85)' : 'rgba(243,217,139,.4)';
      ctx.lineWidth = major ? 1.5 : 1;
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + (major ? 22 : 10)); ctx.stroke();
      if (major) {
        ctx.font = font(700, 20); ctx.fillStyle = GOLD[0];
        ctx.fillText(mountainName(nd), x, y0 + 40);
        ctx.font = font(500, 11); ctx.fillStyle = GOLD[3];
        ctx.fillText(String(Math.round(nd)), x, y0 + 61);
      }
    }
    ctx.restore();
    if (S.rulerText) {
      ctx.font = font(700, 16); ctx.fillStyle = GOLD[0]; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(S.rulerText, cxr, y0 - 24);
    }
    ctx.strokeStyle = VERM; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cxr, y0 - 6); ctx.lineTo(cxr, y0 + h); ctx.stroke();
    ctx.fillStyle = VERM;
    ctx.beginPath(); ctx.moveTo(cxr - 6, y0 - 8); ctx.lineTo(cxr + 6, y0 - 8); ctx.lineTo(cxr, y0 + 2); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }

  /* ---------- 主迴圈 ---------- */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt * SPEED;
    introT = Math.min(introT + dt, 1.2);
    var ease = 1 - Math.pow(1 - introT / 1.2, 3);

    // 平滑：方位走角度最短路徑，有慣性但不拖泥帶水
    var k = 1 - Math.exp(-dt * (reduce ? 30 : 9));
    S.cur = norm(S.cur + delta(S.cur, S.heading) * k);
    S.curTilt += (S.tilt - S.curTilt) * (1 - Math.exp(-dt * (reduce ? 30 : 5)));
    var tg = layoutFor(S.mode), kl = 1 - Math.exp(-dt * (reduce ? 30 : 7));
    L.R += (tg.R - L.R) * kl; L.cy += (tg.cy - L.cy) * kl;
    L.ruler += (tg.ruler - L.ruler) * kl; L.bgA += (tg.bgA - L.bgA) * kl;

    var R = L.R, cx = W / 2, cy = L.cy;
    var sq = 1 - 0.6 * S.curTilt;
    var ar = S.mode === 'ar';
    var sc = R / 502 * (0.8 + 0.2 * ease);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 背景粒子
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    var pa = ar ? 0.35 : 1;
    for (var q = 0; q < parts.length; q++) {
      var o = parts[q];
      o.y -= o.v * dt * SPEED / H;
      if (o.y < -0.03) { o.y = 1.03; o.bx = Math.random(); }
      var px = o.bx * W + Math.sin(t * o.f + o.ph) * o.amp, py = o.y * H;
      var tw = 0.5 + 0.5 * Math.sin(t * o.tw + o.ph);
      ctx.globalAlpha = (0.18 + 0.82 * tw) * o.z * 0.8 * ease * pa;
      var sz = 5 + o.z * 15;
      ctx.drawImage(o.sp, px - sz / 2, py - sz / 2, sz, sz);
    }

    // 盤下金色光暈（壓扁的橢圓）
    var th = Math.max(5, R * 0.045);
    ctx.setTransform(dpr, 0, 0, dpr * sq, cx * dpr, (cy + th * 1.5) * dpr);
    var glow = ctx.createRadialGradient(0, 0, R * 0.3, 0, 0, R * 1.4);
    var pulse = 0.85 + 0.15 * Math.sin(t * 1.1);
    glow.addColorStop(0, 'rgba(212,175,55,' + (0.2 * pulse * ease * (ar ? 0.6 : 1)) + ')');
    glow.addColorStop(0.55, 'rgba(184,146,40,' + (0.1 * ease) + ')');
    glow.addColorStop(1, 'rgba(140,107,21,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = glow;
    ctx.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);

    // 盤邊厚度 + 盤底
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var Rd = R * 0.985 * (0.8 + 0.2 * ease);
    ctx.globalAlpha = ease;
    var rim = ctx.createLinearGradient(0, cy, 0, cy + Rd * sq + th);
    rim.addColorStop(0, GOLD[4]); rim.addColorStop(1, '#1a1406');
    ctx.fillStyle = rim;
    ctx.beginPath(); ctx.ellipse(cx, cy + th, Rd, Rd * sq, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(184,146,40,.7)'; ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(8,10,16,' + L.bgA + ')';
    ctx.beginPath(); ctx.ellipse(cx, cy, Rd, Rd * sq, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(243,217,139,.75)'; ctx.lineWidth = 1.5;
    ctx.stroke();

    // 五層貼圖：盤面依 heading 反向旋轉，盤上的北永遠指向真北
    var rot = -S.cur * Math.PI / 180, order = ['scale', 'mount', 'bagua', 'grid', 'pool'];
    var s = OFF * sc;
    for (var i = 0; i < order.length; i++) {
      var img = layers[order[i]];
      if (!img) continue;
      ctx.setTransform(dpr, 0, 0, dpr * sq, cx * dpr, cy * dpr);
      ctx.rotate(rot);
      ctx.drawImage(img, -s / 2, -s / 2, s, s);
      if (order[i] === 'mount') {
        // 讀數線所指的那一山高亮
        var idx = Math.floor(norm(S.cur + 7.5) / 15) % 24, cd = idx * 15;
        var a1 = (cd - 7.5 - 90) * Math.PI / 180, a2 = (cd + 7.5 - 90) * Math.PI / 180;
        ctx.save();
        ctx.scale(sc, sc);
        ctx.globalCompositeOperation = 'lighter';
        var wg = ctx.createRadialGradient(0, 0, 360, 0, 0, 442);
        wg.addColorStop(0, 'rgba(212,175,55,.12)'); wg.addColorStop(1, 'rgba(243,217,139,.5)');
        ctx.fillStyle = wg;
        ctx.beginPath(); ctx.arc(0, 0, 442, a1, a2); ctx.arc(0, 0, 360, a2, a1, true); ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalAlpha = 1;

    // 固定的朱紅「天心十道」讀數線 + 橫向淡線
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var top = cy - Rd * sq - 14;
    ctx.strokeStyle = 'rgba(224,90,71,.28)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - Rd, cy); ctx.lineTo(cx + Rd, cy); ctx.stroke();
    var widths = [7, 3, 1.4], alphas = [0.1, 0.3, 0.95];
    for (var w = 0; w < 3; w++) {
      ctx.strokeStyle = VERM; ctx.globalAlpha = alphas[w] * ease; ctx.lineWidth = widths[w]; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx, cy + Rd * sq); ctx.stroke();
    }
    ctx.globalAlpha = ease;
    ctx.fillStyle = VERM;
    ctx.beginPath(); ctx.moveTo(cx - 7, top - 8); ctx.lineTo(cx + 7, top - 8); ctx.lineTo(cx, top + 4); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;

    // 鎖定的金色波紋與粒子迸發
    ctx.globalCompositeOperation = 'lighter';
    for (var r = ripples.length - 1; r >= 0; r--) {
      var age = (performance.now() - ripples[r]) / (reduce ? 500 : 1100);
      if (age >= 1) { ripples.splice(r, 1); continue; }
      var rr = R * (0.3 + 1.3 * age);
      ctx.strokeStyle = 'rgba(243,217,139,' + ((1 - age) * 0.85) + ')';
      ctx.lineWidth = 1 + 3 * (1 - age);
      ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * sq, 0, 0, TAU); ctx.stroke();
    }
    for (var b = bursts.length - 1; b >= 0; b--) {
      var p = bursts[b];
      p.life -= dt * (reduce ? 2.4 : 1.1);
      if (p.life <= 0) { bursts.splice(b, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97;
      ctx.globalAlpha = Math.min(1, p.life) * 0.9;
      var bs = 6 + p.life * 12;
      ctx.drawImage(p.sp, p.x - bs / 2, p.y - bs / 2, bs, bs);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (L.ruler > 0.02) drawRuler(L.ruler * ease);
  }

  function running() { return S.active && !document.hidden; }
  function start() {
    if (raf || !running() || !canvas) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }

  /* ---------- 手指拖曳 ---------- */
  function bindPointer() {
    var drag = null;
    canvas.addEventListener('pointerdown', function (e) {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: '' };
      try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* 略 */ }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.axis) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
      }
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.axis === 'h') {
        if (!(S.manual || S.locked)) return;
        S.heading = norm(S.heading - dx * 0.35);
        if (api.onManual) api.onManual(S.heading);
      } else {
        S.tilt = Math.max(0, Math.min(1, S.tilt - dy / 300));
      }
    });
    function end(e) { if (drag && e.pointerId === drag.id) drag = null; }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  /* ---------- 對外介面 ---------- */
  api.init = function (cv) {
    canvas = cv; ctx = cv.getContext('2d');
    sprGold = sprite('rgba(250,236,195,1)', 'rgba(212,175,55,.45)');
    sprTeal = sprite('rgba(200,255,248,1)', 'rgba(45,212,191,.4)');
    initParts();
    resize();
    buildStatic();
    if (document.fonts && document.fonts.load) {
      document.fonts.load('700 34px "Noto Serif TC"', NAMES + '0123456789東南西北').then(buildStatic).catch(function () {});
    }
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
    bindPointer();
    start();
  };
  api.setHeading = function (deg) { S.heading = norm(+deg || 0); };
  api.getHeading = function () { return S.heading; };
  api.setTilt = function (v) { S.tilt = Math.max(0, Math.min(1, +v || 0)); };
  api.setChart = function (chart, toneFn) {
    S.chart = chart || null; S.tone = toneFn || null;
    if (canvas) buildGrid();
  };
  api.setLocked = function (b) {
    b = !!b;
    if (b && !S.locked) api.burst();
    S.locked = b;
  };
  api.setRulerText = function (t) { S.rulerText = t || ''; };
  api.setMode = function (m) { S.mode = m === 'ar' ? 'ar' : 'compass'; };
  api.setManual = function (b) { S.manual = !!b; };
  api.setActive = function (b) { S.active = !!b; if (S.active) start(); else stop(); };
  api.burst = function () {
    if (!canvas) return 0; // 尚未初始化（例如還原鎖定狀態）時不放特效
    ripples.push(performance.now());
    var R = L.R, sq = 1 - 0.6 * S.curTilt, n = reduce ? 12 : 60;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU, sp = 80 + Math.random() * 220;
      bursts.push({
        x: W / 2, y: L.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * sq,
        life: 0.6 + Math.random() * 0.6, sp: Math.random() < 0.15 ? sprTeal : sprGold
      });
    }
    return R;
  };
  api.arBottom = function () { return rulerY() + 74 + 16 + 2 * arR() + 14; };
  api.mountainName = mountainName;
  api.getState = function () { return S; };
  return api;
})();
