// 感測器純函式測試（node _sensors_test.js；底線開頭不部署）
var assert = require('assert');
var S = require('./sensors.js');
var n = 0;
function near(a, b, tol, msg) {
  var d = Math.abs(((a - b + 540) % 360) - 180);
  assert.ok(d <= (tol || 0.5), (msg || '') + ' got ' + a + ' want ' + b);
  n++;
}
near(S.headingBack(0, 90, 0), 0, 0.5, 'a0');
near(S.headingBack(270, 90, 0), 90, 0.5, 'a270');
near(S.headingBack(180, 90, 0), 180, 0.5, 'a180');
near(S.headingBack(90, 90, 0), 270, 0.5, 'a90');
near(S.headingBack(0, 70, 0), 0, 0.5, 'tilt70');
near(S.headingBack(0, 110, 0), 0, 0.5, 'tilt110');
assert.strictEqual(S.headingTop(90), 270); n++;
assert.strictEqual(S.postureOf(5, 3), 'flat'); n++;
assert.strictEqual(S.postureOf(88, 2), 'upright'); n++;
assert.strictEqual(S.postureOf(40, 0), 'between'); n++;
console.log('ALL PASS ' + n);
