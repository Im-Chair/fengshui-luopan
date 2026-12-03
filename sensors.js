/* 觀宅 · 玄空羅盤：感測器（指南針、定位、鏡頭）
 * 每一項都能失敗而不報錯（桌機沒有感測器時回傳 false / null）。
 */
var Sensors = (function () {
  'use strict';

  var api = {};
  var offFns = [];
  var stream = null, streamVideo = null;

  function norm(d) { d %= 360; return d < 0 ? d + 360 : d; }
  function tiltOf(beta) {
    if (typeof beta !== 'number' || isNaN(beta)) return null;
    return Math.max(0, Math.min(1, Math.abs(beta) / 90)); // 平放 0、立起 1
  }

  api.stopCompass = function () {
    offFns.forEach(function (f) { try { f(); } catch (e) { /* 略 */ } });
    offFns = [];
  };

  /* ---------- 純函式（不碰 DOM，node 可直接測） ---------- */
  var RAD = Math.PI / 180;
  // 平放用：手機頂端所指的羅盤方位
  function headingTop(alpha) { return norm((360 - alpha) % 360); }
  // 直立用：手機背面（鏡頭）所朝的羅盤方位（W3C DeviceOrientation 規格的算法）
  function headingBack(alpha, beta, gamma) {
    var a = alpha * RAD, b = beta * RAD, g = gamma * RAD;
    var vx = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
    var vy = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
    var h = Math.atan(vx / vy);
    if (vy < 0) h += Math.PI; else if (vx < 0) h += 2 * Math.PI;
    return norm(h / RAD);
  }
  // 姿勢：flat 平放、upright 直立、between 之間
  function postureOf(beta, gamma) {
    var b = Math.abs(beta), g = Math.abs(gamma);
    if (b < 30 && g < 30) return 'flat';
    if (beta >= 55 && beta <= 125) return 'upright';
    return 'between';
  }
  api.headingTop = headingTop;
  api.headingBack = headingBack;
  api.postureOf = postureOf;

  var lastRaw = null;
  api.debugInfo = function () { return lastRaw; };

  /* 啟動指南針。必須由使用者點擊直接呼叫（iOS 權限）。
   * onHeading(heading, { tilt, accuracy, posture, headingFlat, headingUpright })；回傳 Promise<boolean>。
   * heading 依姿勢自動選：flat 用 headingFlat（頂端指向）、upright 用 headingUpright（鏡頭朝向）、between 沿用上一個有效值。 */
  api.startCompass = function (onHeading) {
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (!done) { done = true; resolve(v); } }
      try {
        if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) { finish(false); return; }
        api.stopCompass();
        var got = false, absSeen = false, lastHeading = null;
        // alpha/beta/gamma 與 webkit（iOS 羅盤）擇一可用
        var emit = function (alpha, beta, gamma, webkit, acc) {
          var hasAngles = typeof alpha === 'number' && !isNaN(alpha) && typeof beta === 'number' && typeof gamma === 'number';
          var hasWk = typeof webkit === 'number' && !isNaN(webkit);
          if (!hasAngles && !hasWk) return;
          var b = typeof beta === 'number' ? beta : 0, g = typeof gamma === 'number' ? gamma : 0;
          var posture = postureOf(b, g), hf, hu;
          if (hasWk) {
            // iOS：平放用 webkitCompassHeading。
            // 【待實機驗證的假設】直立時 iOS 的 webkitCompassHeading 也先當成鏡頭朝向直接使用，
            // 實際行為未確認；請用 ?debug=1 設定面板的 debugInfo 回報原始數值。
            hf = webkit; hu = webkit;
          } else {
            hf = headingTop(alpha); hu = headingBack(alpha, b, g);
          }
          lastRaw = { alpha: alpha, beta: beta, gamma: gamma, webkitCompassHeading: webkit, posture: posture };
          var h = posture === 'flat' ? hf : (posture === 'upright' ? hu : (lastHeading != null ? lastHeading : hf));
          lastHeading = h;
          got = true;
          try {
            onHeading(norm(h), {
              tilt: tiltOf(beta), accuracy: (typeof acc === 'number' && !isNaN(acc)) ? acc : null,
              posture: posture, headingFlat: norm(hf), headingUpright: norm(hu)
            });
          } catch (e) { /* 略 */ }
          finish(true);
        };
        var begin = function () {
          // Android：絕對方位事件
          var onAbs = function (e) {
            if (e.alpha == null) return;
            absSeen = true;
            emit(e.alpha, e.beta, e.gamma, null, null);
          };
          // iOS：webkitCompassHeading；其他：退而用 deviceorientation（absolute 為真才用）
          var onRel = function (e) {
            if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) {
              emit(e.alpha, e.beta, e.gamma, e.webkitCompassHeading, e.webkitCompassAccuracy);
              return;
            }
            if (absSeen) return;
            if (e.absolute === true && e.alpha != null) emit(e.alpha, e.beta, e.gamma, null, null);
          };
          window.addEventListener('deviceorientationabsolute', onAbs, true);
          window.addEventListener('deviceorientation', onRel, true);
          offFns.push(function () {
            window.removeEventListener('deviceorientationabsolute', onAbs, true);
            window.removeEventListener('deviceorientation', onRel, true);
          });
          setTimeout(function () { if (!got) { api.stopCompass(); finish(false); } }, 1800);
        };
        var D = window.DeviceOrientationEvent;
        if (D && typeof D.requestPermission === 'function') {
          D.requestPermission().then(function (r) {
            if (r === 'granted') begin(); else finish(false);
          }).catch(function () { finish(false); });
        } else {
          begin();
        }
      } catch (err) { finish(false); }
    });
  };

  /* 定位：回 { lat, lng, accuracy }，失敗回 null */
  api.getLocation = function () {
    return new Promise(function (resolve) {
      try {
        if (!navigator.geolocation) { resolve(null); return; }
        navigator.geolocation.getCurrentPosition(function (p) {
          resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        }, function () { resolve(null); }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
      } catch (e) { resolve(null); }
    });
  };

  /* 鏡頭：回傳 Promise<boolean> */
  api.startCamera = function (videoEl) {
    return new Promise(function (resolve) {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !videoEl) { resolve(false); return; }
        api.stopCamera();
        navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
          .then(function (s) {
            stream = s; streamVideo = videoEl;
            videoEl.srcObject = s;
            videoEl.muted = true;
            videoEl.setAttribute('playsinline', '');
            var p = videoEl.play();
            if (p && p.catch) p.catch(function () { /* 略 */ });
            resolve(true);
          })
          .catch(function () { resolve(false); });
      } catch (e) { resolve(false); }
    });
  };
  api.stopCamera = function () {
    try {
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      if (streamVideo) streamVideo.srcObject = null;
    } catch (e) { /* 略 */ }
    stream = null; streamVideo = null;
  };

  /* 截圖：縮到長邊 480 的 JPEG dataURL；失敗回 null */
  api.snapshot = function (videoEl) {
    try {
      var vw = videoEl && videoEl.videoWidth, vh = videoEl && videoEl.videoHeight;
      if (!vw || !vh) return null;
      var k = 480 / Math.max(vw, vh);
      var c = document.createElement('canvas');
      c.width = Math.round(vw * k); c.height = Math.round(vh * k);
      c.getContext('2d').drawImage(videoEl, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.7);
    } catch (e) { return null; }
  };

  api.isDebug = typeof location !== 'undefined' && /[?&]debug=1(&|$)/.test(location.search);
  return api;
})();
if (typeof module !== 'undefined') module.exports = { headingTop: Sensors.headingTop, headingBack: Sensors.headingBack, postureOf: Sensors.postureOf, Sensors: Sensors };
