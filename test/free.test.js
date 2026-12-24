import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCase } from '../src/case.js';
import { DEFAULTS, SETUPS, cleanConfig } from '../src/config.js';
import { defaults } from '../src/figures.js';
import { askFree, far, hourly, limitsFor, rebooked } from '../src/free.js';
import { applyMix, cappedSlots, sampleDay } from '../src/schedule.js';
import { csv } from '../src/ui/csv.js';

const today = { ...DEFAULTS, ...SETUPS.today.set };
const days = (n, v = 40, pattern = 'morning') =>
  Array.from({ length: n }, (_, i) => ({ base: sampleDay(2026 + i, v, pattern), seed: 2026 + i }));
const truck = (id, hour, min = 0) => ({ id, appt: hour * 60 + min, rankAv: 0.5, rankDrop: 0.5, rankType: 0.5 });

test('trucks that are too many go to the nearest hour with room, and the rest keep their time', () => {
  const list = [
      truck('a', 8),
      truck('b', 8, 15),
      truck('c', 8, 30),
      truck('d', 8, 45),
      truck('e', 9),
      truck('f', 9, 30),
    ],
    out = cappedSlots(list, { cap: 2, shiftStart: 6, shiftHours: 16 });
  assert.deepEqual([...out].map(([t, at]) => [t.id, at]).sort(), [
    ['c', 7 * 60 + 30], // the last two of 08:00 move by one hour, and nobody else does
    ['d', 7 * 60 + 45],
  ]);
});

test('nobody is booked at a time without people, also with a shift over midnight', () => {
  for (const [shiftStart, shiftHours] of [
    [6, 16],
    [10, 8],
    [12, 16],
    [0, 24],
  ])
    for (const cap of [1, 2, 3, 5]) {
      const cfg = { cap, shiftStart, shiftHours },
        base = sampleDay(7, 60),
        out = cappedSlots(base, cfg);
      for (const at of out.values()) {
        assert.ok(at >= 0 && at < 1440);
        if (shiftHours < 24) assert.ok((Math.floor(at / 60) - shiftStart + 24) % 24 < shiftHours - 1.5);
      }
    }
});

test('a limit holds in every hour as long as all trucks fit under it', () => {
  for (const { base } of days(6)) {
    const at = hourly([{ base }], { ...today, cap: 3 });
    assert.ok(Math.max(...at) <= 3);
    assert.equal(
      at.reduce((a, b) => a + b, 0),
      40,
    );
  }
  // 90 trucks do not fit under 2 an hour, so the hours share what is left evenly
  const full = hourly([{ base: sampleDay(1, 90) }], { ...today, cap: 2 }).slice(6, 21);
  assert.ok(Math.max(...full) - Math.min(...full) <= 1, full.join());
});

test('"at most 3 trucks an hour" is true in every hour of every day', async () => {
  for (const cfg of [
    { ...today, volume: 52, pattern: 'twin' },
    { ...today, volume: 58 },
    { ...today, volume: 45, pattern: 'night', shiftHours: 24 },
  ]) {
    const list = days(3, cfg.volume, cfg.pattern),
      caps = limitsFor(list, cfg),
      { both } = await askFree(list, cfg);
    assert.ok(caps.length && both.cfg.cap);
    for (const site of [...caps.map(cap => ({ ...cfg, cap })), both.cfg])
      for (const d of list) {
        const most = Math.max(...hourly([d], site));
        assert.ok(most <= site.cap, `${cfg.pattern}: ${most} trucks in an hour, not ${site.cap}`);
      }
  }
});

test('the same trucks come with and without a limit', () => {
  const { base } = days(1)[0],
    a = applyMix(base, today),
    b = applyMix(base, { ...today, cap: 3 }),
    key = t => `${t.id} ${t.type} ${t.mode} ${t.pallets} ${t.booked}`;
  assert.deepEqual(a.map(key).sort(), b.map(key).sort());
  const moves = rebooked(base, today, { ...today, cap: 3 });
  assert.ok(moves.length > 0 && moves.length < 12);
  assert.ok(moves.every(m => m.from !== m.to));
  assert.deepEqual(far([{ from: 23 * 60, to: 60 }]), [2, 2]);
  assert.equal(far([]), null);
});

test('only limits that change something are tried', () => {
  assert.deepEqual(limitsFor(days(2), { ...today, level: true }), []);
  const list = limitsFor(days(4), today);
  assert.ok(list.length > 0 && list[0] * 14.5 >= 40 - 14.5 && list.at(-1) < Math.max(...hourly(days(4), today)) + 2);
});

test('the free fixes help the conventional site and buy nothing', async () => {
  const r = await askFree(days(4), today);
  assert.ok(r.good && r.both.moved > 0);
  assert.ok(r.both.worth <= r.booked.worth && r.both.worth <= r.people.worth + 50);
  assert.ok(r.both.k.all.heldPct < r.now.k.all.heldPct / 2);
  assert.ok(r.both.k.cost < r.now.k.cost);
  for (const k of [
    'doors',
    'stalls',
    'robots',
    'caseRobots',
    'carts',
    'yardTractors',
    'autoGate',
    'autoYard',
    'sortRobots',
    'vanBays',
  ])
    assert.equal(r.both.cfg[k], today[k]);
  const changed = Object.keys(today).filter(k => r.both.cfg[k] !== today[k]);
  assert.deepEqual(Object.keys(r.set).sort(), [...changed].sort());
  // how many crews is part of when they start
  assert.deepEqual(
    r.steps.map(s => s.key).sort(),
    changed.filter(k => k !== 'crews' || !changed.includes('roster')).sort(),
  );
  for (const s of [r.title, r.text, ...r.steps.flatMap(x => [x.text, x.more ?? 'fine'])])
    assert.doesNotMatch(s, /undefined|NaN|null|Infinity|\.\.|  /, s);
  assert.equal(await askFree(days(1), today, { onStep: () => false }), null);
});

test('a site without people or peaks has nothing to fix for free', async () => {
  const r = await askFree(days(2), { ...DEFAULTS, ...SETUPS.dark.set });
  assert.deepEqual(r.steps, []);
  assert.equal(r.both, r.now);
});

test('the business case puts the free option next to the paid ones', async () => {
  const at = v => days(1, v),
    c = await makeCase(at, today, { ...defaults(), start: 'staffed' });
  assert.equal(c.booked.length, 5);
  assert.ok(c.booked.every(r => r.added.length === 0 && r.cfg.cap > 0));
  assert.ok(c.booked.reduce((a, r) => a + r.worth, 0) < c.asIs.reduce((a, r) => a + r.worth, 0));
  assert.ok(c.risks.some(r => r.key === 'booked'));
  // with a limit already in place there is nothing left to offer
  const own = await makeCase(at, { ...today, cap: 3 }, { ...defaults(), start: 'staffed' });
  assert.equal(own.booked, null);
  assert.ok(!own.risks.some(r => r.key === 'booked'));
});

test('the setting survives a link, and names in the list of trucks to call cannot run as a formula', () => {
  assert.equal(cleanConfig({ cap: '3' }).cap, 3);
  assert.equal(cleanConfig({ cap: 99 }).cap, 12);
  assert.equal(cleanConfig({ cap: 'x' }).cap, 0);
  assert.equal(csv([['=1+1', 'a,b', 'say "hi"', null, 5]]), `'=1+1,"a,b","say ""hi""",,5`);
});
