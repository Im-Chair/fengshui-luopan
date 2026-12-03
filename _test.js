// 風水理氣核心測試：node _test.js
const assert = require('assert');
const FS = require('./core.js');
let n = 0;
function t(name, fn) { fn(); n++; }
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const tw = d => new Date(d.getTime() + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 16);
const jun1 = y => new Date(y, 5, 1);

// 二十四山
eq(FS.MOUNTAINS.length, 24);
eq(FS.mountainAt(0).name, '子');
eq(FS.mountainAt(352.6).name, '子');
eq(FS.mountainAt(7.6).name, '癸');
eq(FS.mountainAt(180).name, '午');
eq(FS.mountainAt(5).jian, true);
eq(FS.mountainAt(2).jian, false);
eq(FS.opposite(200), 20);
eq(FS.MOUNTAINS.filter(m => m.palace === 'N').map(m => m.name).sort(), ['壬', '子', '癸']);
eq(FS.MOUNTAINS.find(m => m.name === '子').yuan, 1);
eq(FS.MOUNTAINS.find(m => m.name === '壬').yang, true);
eq(FS.MOUNTAINS.find(m => m.name === '艮').yang, true);
eq(FS.MOUNTAINS.find(m => m.name === '丑').yang, false);

// 立春
const l26 = FS.lichun(2026), l25 = FS.lichun(2025);
console.log('立春2026（台灣時間）', tw(l26), '；記憶值 2026-02-04 04:02，差', Math.round((l26 - new Date('2026-02-04T04:02:00+08:00')) / 60000), '分');
console.log('立春2025（台灣時間）', tw(l25), '；記憶值 2025-02-03 22:10，差', Math.round((l25 - new Date('2025-02-03T22:10:00+08:00')) / 60000), '分');
eq(tw(l26).slice(0, 10), '2026-02-04');
eq(tw(l25).slice(0, 10), '2025-02-03');
eq(FS.solarTerm(2026, 2).getTime(), l26.getTime());
eq(tw(FS.solarTerm(2026, 23)).slice(0, 10), '2026-12-22'.replace('22', tw(FS.solarTerm(2026, 23)).slice(8, 10))); // 冬至在 12/21–22
assert.ok(['2026-12-21', '2026-12-22'].includes(tw(FS.solarTerm(2026, 23)).slice(0, 10))); n++;

// 年柱、元運
eq(FS.fsYear(new Date('2026-02-03T00:00:00+08:00')), 2025);
eq(FS.fsYear(new Date('2026-03-01T00:00:00+08:00')), 2026);
eq(FS.ganzhiYear(2026), '丙午');
eq(FS.ganzhiYear(1984), '甲子');
eq(FS.period(1990), 7); eq(FS.period(2010), 8); eq(FS.period(2026), 9);
eq(FS.period(1984), 7); eq(FS.period(2003), 7); eq(FS.period(2004), 8); eq(FS.period(2024), 9);

// 命卦
const mg = (y, s) => FS.mingGua(jun1(y), s).num;
eq(mg(1984, 'M'), 7); eq(mg(1984, 'F'), 8);
eq(mg(1990, 'M'), 1); eq(mg(1990, 'F'), 8);
eq(mg(2000, 'M'), 9); eq(mg(2000, 'F'), 6);
eq(FS.mingGua(jun1(1990), 'M').group, 'east');
eq(FS.mingGua(jun1(1990), 'F').group, 'west');

// 八宅坎命
const bz1 = FS.bazhai(1);
const star = k => bz1[k].star;
eq([star('N'), star('SE'), star('E'), star('S'), star('W'), star('NE'), star('NW'), star('SW')],
  ['伏位', '生氣', '天醫', '延年', '禍害', '五鬼', '六煞', '絕命']);
[1, 2, 3, 4, 6, 7, 8, 9].forEach(g => {
  const b = FS.bazhai(g);
  eq(Object.keys(b).sort(), ['E', 'N', 'NE', 'NW', 'S', 'SE', 'SW', 'W']);
  eq(new Set(Object.values(b).map(x => x.star)).size, 8);
  Object.values(b).forEach(x => assert.ok(x.text && typeof x.good === 'boolean')); n++;
  eq(b[FS.mingGua ? ({ 1: 'N', 2: 'SW', 3: 'E', 4: 'SE', 6: 'NW', 7: 'W', 8: 'NE', 9: 'S' })[g] : 'N'].star, '伏位');
});
eq(FS.houseGua(0), 1);
eq(FS.houseGua(180), 9);

// 八運子山午向
const c = FS.flyingChart(8, 0);
const pick = key => ['C', 'NW', 'W', 'NE', 'S', 'N', 'SW', 'E', 'SE'].map(k => c.palaces[k][key]);
eq(pick('base'), [8, 9, 1, 2, 3, 4, 5, 6, 7]);
eq(pick('mountain'), [4, 5, 6, 7, 8, 9, 1, 2, 3]);
eq(pick('facing'), [3, 2, 1, 9, 8, 7, 6, 5, 4]);
eq(c.pattern, '雙星到向');
eq(c.sit.name, '子'); eq(c.face.name, '午'); eq(c.sit.palace, 'N'); eq(c.face.palace, 'S');
eq(c.jian, false);

// 流年、流月
eq(FS.annualChart(jun1(2024)).center, 3);
eq(FS.annualChart(jun1(2025)).center, 2);
eq(FS.annualChart(jun1(2026)).center, 1);
eq(FS.annualChart(jun1(2026)).ganzhi, '丙午');
eq(FS.monthlyChart(new Date('2026-02-20T12:00:00+08:00')).center, 8);
eq(FS.monthlyChart(new Date('2026-02-20T12:00:00+08:00')).month.branch, '寅');
eq(FS.fsMonth(jun1(2026)).index, 4);
eq(FS.fsMonth(new Date('2026-01-02T12:00:00+08:00')).index, 11);
eq(FS.fsMonth(new Date('2026-01-10T12:00:00+08:00')).index, 12);
eq(FS.monthlyChart(new Date('2026-03-10T12:00:00+08:00')).center, 7);

// 星運狀態
eq(FS.starStatus(8, 8), '當旺'); eq(FS.starStatus(9, 8), '生氣'); eq(FS.starStatus(1, 8), '進氣');
eq(FS.starStatus(7, 8), '退氣'); eq(FS.starStatus(5, 8), '煞氣'); eq(FS.starStatus(4, 8), '死氣');
eq(Object.keys(FS.STARS).length, 9);

// 每層九宮 1-9 各一次：9 運 × 24 山
for (let p = 1; p <= 9; p++) {
  for (let i = 0; i < 24; i++) {
    const ch = FS.flyingChart(p, FS.MOUNTAINS[i].deg);
    ['base', 'mountain', 'facing'].forEach(key => {
      const vals = Object.values(ch.palaces).map(x => x[key]).sort((a, b) => a - b);
      assert.deepStrictEqual(vals, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    });
  }
}
n += 9 * 24 * 3;
[1, 2, 3, 4, 5, 6, 7, 8, 9].forEach(p => {
  const ch = FS.flyingChart(p, 100);
  assert.ok(ch.pattern === null || typeof ch.pattern === 'string');
}); n++;

// 解讀
const len = s => Array.from(s).length;
[null, FS.mingGua(jun1(1990), 'M')].forEach(ming => {
  const r = FS.interpret(FS.flyingChart(8, 0), FS.annualChart(jun1(2026)), ming);
  eq(r.length, 9);
  eq(r.map(x => x.palace), ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'C']);
  r.forEach(x => {
    assert.ok(['good', 'mid', 'bad'].includes(x.level));
    assert.ok(x.title && x.lines.length >= 3 && x.advice.length >= 1);
    x.lines.concat(x.advice).forEach(s => assert.ok(len(s) <= 30, '超過 30 字：' + s));
  });
  n += 9;
});

console.log('ALL PASS ' + n);
