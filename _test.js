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
    x.lines.forEach(s => assert.ok(len(s) <= 34, '超過 34 字：' + s));
    x.advice.forEach(s => assert.ok(len(s) <= 30, '超過 30 字：' + s));
    assert.ok(x.headline && len(x.headline) <= 24, 'headline：' + x.headline);
    eq(x.roomNotes, []);
  });
  n += 9;
});

// 替卦
const tg = FS.flyingChart(8, 5, { tigua: true });
const ORD = ['C', 'NW', 'W', 'NE', 'S', 'N', 'SW', 'E', 'SE'];
eq(tg.jian, true); eq(tg.tigua, true);
// 山星入中 6 順飛、向星入中 2 逆飛
eq(ORD.map(k => tg.palaces[k].mountain), [6, 7, 8, 9, 1, 2, 3, 4, 5]);
eq(ORD.map(k => tg.palaces[k].facing), [2, 1, 9, 8, 7, 6, 5, 4, 3]);
eq(FS.flyingChart(8, 5).tigua, false);
eq(FS.flyingChart(8, 5, {}).tigua, false);
const ng0 = FS.flyingChart(8, 0, { tigua: true });
eq(ng0.tigua, false);
eq(JSON.stringify(ng0), JSON.stringify(FS.flyingChart(8, 0)));
FS.MOUNTAINS.forEach(m => assert.ok([1, 2, 6, 7, 9].includes(FS.TIXING[m.name]), m.name)); n += 24;
for (let p = 1; p <= 9; p++) for (let d = 0; d < 360; d += 5) {
  const ch = FS.flyingChart(p, d, { tigua: true });
  eq(Object.values(ch.palaces).map(x => x.base).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
}

// 擺設
eq(FS.ROOM_TAGS.map(t => t.id), ['door', 'bed', 'stove', 'desk', 'sofa', 'toilet', 'window', 'stairs', 'storage', 'empty']);
{
  const ch = FS.flyingChart(8, 0), an = FS.annualChart(jun1(2026));
  const r = FS.interpret(ch, an, null, { N: ['bed', 'window'], SE: ['door'] });
  eq(r[0].roomNotes.length, 2); eq(r[3].roomNotes.length, 1); eq(r[1].roomNotes.length, 0);
  r.forEach(x => x.roomNotes.forEach(o => assert.ok(o.text && len(o.text) <= 40 && ['good', 'mid', 'bad'].includes(o.level) && o.zh))); n++;
  eq(FS.interpret(ch, an, null, null).length, 9);

  // 9 運 × 24 山 × 每標籤 × 每宮
  const keys = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'C'];
  const ming = FS.mingGua(jun1(1990), 'F');
  for (let p = 1; p <= 9; p++) for (let i = 0; i < 24; i++) {
    const c2 = FS.flyingChart(p, FS.MOUNTAINS[i].deg), a2 = FS.annualChart(jun1(2020 + i % 9));
    FS.ROOM_TAGS.forEach(tag => keys.forEach(k => {
      const it = FS.interpret(c2, a2, ming, { [k]: [tag.id] }).find(x => x.palace === k);
      assert.strictEqual(it.roomNotes.length, 1);
      assert.ok(it.roomNotes[0].text && it.roomNotes[0].level && ['good', 'mid', 'bad'].includes(it.level));
      assert.ok(len(it.roomNotes[0].text) <= 40 && it.headline && len(it.headline) <= 24, it.headline);
    }));
  }
  n += 9 * 24 * 10 * 9;

  // summary
  const s0 = FS.summary(ch, an, null, null);
  eq(s0.missing.length, 8); eq(s0.tagged, 0);
  assert.ok(s0.headline && len(s0.headline) <= 30 && s0.top.length <= 3); n++;
  const five = Object.keys(an.palaces).find(k => an.palaces[k] === 5 && k !== 'C');
  const s1 = FS.summary(ch, an, null, { [five]: ['bed'] });
  eq(s1.top[0].palace, five); eq(s1.top[0].level, 'bad');
  eq(s1.tagged, 1); eq(s1.missing.length, 7);
  s1.top.forEach(x => assert.ok(len(x.text) <= 40 && x.zh));
  assert.ok(len(s1.headline) <= 30); n++;
  eq(s1.top[0].tag, 'bed');

  // 實例：九運子山午向、2026、多處擺設
  const c9 = FS.flyingChart(9, 0), rm9 = { S: ['bed'], N: ['door'], SE: ['toilet'], W: ['stove', 'desk'] };
  const s9 = FS.summary(c9, an, null, rm9);
  const i9 = FS.interpret(c9, an, null, rm9);
  eq(s9.top[0].palace, 'S'); eq(s9.top[0].tag, 'bed');
  s9.top.forEach(x => {
    if (x.tag !== null) {
      const note = i9.find(i => i.palace === x.palace).roomNotes.find(o => o.tag === x.tag);
      assert.strictEqual(note.level, 'bad');
    }
  }); n++;
  // 全掃：有 tag 的項目排在最前且都是 bad 擺設；五黃宮 level 不為 good 且 headline 提宜靜；headline 數量一致
  for (let p = 1; p <= 9; p++) for (let i = 0; i < 24; i++) {
    const cc = FS.flyingChart(p, FS.MOUNTAINS[i].deg);
    const rr = { N: ['bed', 'stove'], NE: ['door'], E: ['desk', 'toilet'], SE: ['sofa'], S: ['stairs'], SW: ['window', 'storage'], W: ['empty'], NW: ['bed'] };
    const ss = FS.summary(cc, an, null, rr), ii = FS.interpret(cc, an, null, rr);
    let seenNull = false;
    ss.top.forEach(x => {
      if (x.tag === null) seenNull = true;
      else {
        assert.ok(!seenNull, '有 tag 的項目排在非擺設項目之後');
        assert.strictEqual(ii.find(q => q.palace === x.palace).roomNotes.find(o => o.tag === x.tag).level, 'bad');
      }
    });
    const k5 = Object.keys(an.palaces).find(k => an.palaces[k] === 5);
    const it5 = ii.find(q => q.palace === k5), it5n = FS.interpret(cc, an, null, null).find(q => q.palace === k5);
    assert.notStrictEqual(it5.level, 'good'); assert.notStrictEqual(it5n.level, 'good');
    assert.ok(it5.headline.includes('宜靜') && it5n.headline.includes('宜靜'));
    const m = ss.headline.match(/^有(\d+)處/);
    const cnt = ii.filter(q => q.roomNotes.some(o => o.level === 'bad')).length;
    if (cnt > 0) eq(+m[1], cnt); else assert.ok(!m);
  }
  n += 9 * 24 * 4;
  // 各年流年五黃宮不為 good
  for (let y = 2018; y <= 2034; y++) for (let p = 1; p <= 9; p++) for (let i = 0; i < 24; i++) {
    const a5 = FS.annualChart(jun1(y)), k5 = Object.keys(a5.palaces).find(k => a5.palaces[k] === 5);
    assert.notStrictEqual(FS.interpret(FS.flyingChart(p, FS.MOUNTAINS[i].deg), a5, null, null).find(q => q.palace === k5).level, 'good');
  }
  n += 17 * 9 * 24;
}

console.log('ALL PASS ' + n);
