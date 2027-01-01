import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOSE, LEVERS, TARGETS, growth, miss } from '../src/advisor.js';
import { QUESTIONS, askBad, askGrowth, askJam, askReady, askRoute, routeTimes } from '../src/answers.js';
import { DEFAULTS, SETUPS } from '../src/config.js';
import { PAGES, PARTS } from '../src/ui/welcome.js';
import { resizeDay, sampleDay } from '../src/schedule.js';
import { average } from '../src/score.js';

const site = name => ({ ...DEFAULTS, ...SETUPS[name].set });
const at = (v, n = 2) =>
  Array.from({ length: n }, (_, i) => ({ base: sampleDay(2026 + i, v, DEFAULTS.pattern), seed: 2026 + i }));
const reads = r => {
  for (const s of [r.title, r.text]) {
    assert.ok(s.length > 5);
    assert.doesNotMatch(s, /undefined|NaN|null|Infinity|\.\.|  /, s);
  }
};

test('every question starts from a site that exists', () => {
  for (const q of Object.values(QUESTIONS)) assert.ok(q.start in SETUPS && q.name.endsWith('?'));
});

test('the changes it lists are the changes that make a busier site work', async () => {
  const c = site('hub'),
    r = await askGrowth(at, c, { values: [40, 55, 60], from: 40 });
  reads(r);
  assert.ok(r.path.length && r.steps.length);
  for (const p of r.path) {
    const k = average(at(p.v), { ...p.cfg, volume: p.v });
    assert.ok(miss(k, TARGETS) < CLOSE, `${p.v} trucks`);
    assert.equal(k.cost, p.k.cost);
  }
  const last = r.path.at(-1),
    want = { ...c };
  for (const s of r.steps.filter(s => s.v <= last.v)) want[s.key] = s.to;
  for (const k of Object.keys(LEVERS)) assert.equal(want[k], last.cfg[k], k);
  for (const s of r.steps) assert.ok(s.to === true || s.to > s.from, 'it only ever adds');
});

test('a site that already copes gets no list, and a stopped run gives nothing', async () => {
  const c = site('dark'),
    r = await growth(at, c, { values: [20, 30], from: 20 });
  assert.equal(r.steps.length, 0);
  assert.equal(r.broke, null);
  assert.equal(r.limit, 30);
  assert.equal(await askGrowth(at, c, { values: [20, 30], from: 20, onStep: () => false }), null);
  assert.equal(await askBad(at(40), c, { onStep: () => false }), null);
});

test('every set-up gets a readable answer to every question', async () => {
  for (const name of Object.keys(SETUPS)) {
    const c = site(name);
    reads(await askReady(at(40), c));
    reads(await askJam(at, c, { values: [20, 40], from: 40 }));
    reads(await askBad(at(40), c));
  }
});

test('more careful trucks are never faster', async () => {
  const r = await askJam(at, { ...site('hub'), footfall: 60 }, { values: [40], from: 40 });
  assert.ok(r.at.extra.care.stopped > r.at.yours.care.stopped && r.at.yours.care.stopped > r.at.person.care.stopped);
  assert.ok(r.at.extra.all.turn > r.at.person.all.turn);
});

test("a day of someone else's data can be made busier or quieter", () => {
  const base = sampleDay(5, 30, DEFAULTS.pattern);
  for (const n of [1, 12, 30, 31, 75]) {
    const d = resizeDay(base, n, 3);
    assert.equal(d.length, n);
    assert.equal(new Set(d.map(t => t.id)).size, n, 'no two trucks share a name');
    assert.deepEqual(resizeDay(base, n, 3), d, 'same seed, same day');
  }
});

test('a fleet with drivers is counted from a site that can take its trucks', async () => {
  const days = [{ base: sampleDay(5, 90, DEFAULTS.pattern), seed: 5 }],
    { driver } = await routeTimes(days, site('dark'));
  assert.ok(driver < 240, `a visit of ${Math.round(driver)} minutes`);
  assert.match(askRoute({ av: 100, driver: 100 }, site('dark'), 40).text, /one person can only work/);
  assert.match(askRoute({ av: 900, driver: 90 }, site('dark'), 40).text, /a visit takes 15 h 00 here, and 90 min at/);
});

test('at a site that is stuck, nobody can say what careful driving does', async () => {
  const days = v => [{ base: sampleDay(5, v, DEFAULTS.pattern), seed: 5 }],
    r = await askJam(days, site('today'), { values: [90], from: 90 });
  assert.equal(r.good, false);
  assert.match(r.title, /too full to tell/);
});

test('careful trucks: with both kinds on site, the answer says what it costs the drivers', async () => {
  const at = (v, n) => Array.from({ length: n }, (_, i) => ({ base: sampleDay(2026 + i, v), seed: 2026 + i })),
    ask = name => askJam(at, site(name), { values: [40], from: 40 }),
    [mix, none] = [await ask('lane'), await ask('dark')];
  assert.match(mix.text, /Your drivers lose (almost no time|about \d+ min)\./);
  assert.doesNotMatch(none.text, /drivers/); // nobody there has one
});

test('the opening screen asks only what Handoff answers, and each question once', () => {
  const keys = PARTS.flatMap(p => [p.lead, ...p.more]);
  assert.equal(new Set(keys).size, keys.length);
  for (const k of keys) assert.ok(k in QUESTIONS || k in PAGES, k);
});
