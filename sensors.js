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

  /* 啟動指南針。必須由使用者點擊直接呼叫（iOS 權限）。
   * onHeading(heading, { tilt, accuracy })；回傳 Promise<boolean>。 */
  api.startCompass = function (onHeading) {
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (!done) { done = true; resolve(v); } }
      try {
        if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) { finish(false); return; }
        api.stopCompass();
        var got = false, absSeen = false;
        var emit = function (h, beta, acc) {
          if (typeof h !== 'number' || isNaN(h)) return;
          got = true;
          try { onHeading(norm(h), { tilt: tiltOf(beta), accuracy: (typeof acc === 'number' && !isNaN(acc)) ? acc : null }); } catch (e) { /* 略 */ }
          finish(true);
        };
        var begin = function () {
          // Android：絕對方位事件，heading = (360 - alpha) % 360
          var onAbs = function (e) {
            if (e.alpha == null) return;
            absSeen = true;
            emit((360 - e.alpha) % 360, e.beta, null);
          };
          // iOS：webkitCompassHeading；其他：退而用 deviceorientation（absolute 為真才用）
          var onRel = function (e) {
            if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) {
              emit(e.webkitCompassHeading, e.beta, e.webkitCompassAccuracy);
              return;
            }
            if (absSeen) return;
            if (e.absolute === true && e.alpha != null) emit((360 - e.alpha) % 360, e.beta, null);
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

  api.isDebug = /[?&]debug=1(&|$)/.test(location.search);
  return api;
})();
