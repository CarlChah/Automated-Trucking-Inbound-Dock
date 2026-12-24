// "Did it work?": the comparison by hand, what it says in each case, and the made-up trial.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SETUPS } from '../src/config.js';
import { buildDays, guessColumns } from '../src/data.js';
import { defaults } from '../src/figures.js';
import { rng, sampleDay } from '../src/schedule.js';
import {
  MIN_DAYS,
  TRIAL,
  compareTrial,
  daily,
  daysFor,
  planTrial,
  sampleTrial,
  sure,
  trialDays,
  worth,
} from '../src/trial.js';
import { trialBrief, trialVerdict } from '../src/ui/trial.js';

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
// n days on each side: held = 20 + 0.5 for each truck more than 30, and the change
const days = (n, change, { more = 0, noise = 0, seed = 1 } = {}) => {
  const R = rng(seed);
  return Array.from({ length: 2 * n }, (_, i) => {
    const since = i >= n,
      trucks = 30 + (i % 5) + (since ? more : 0),
      held = 20 + 0.5 * (trucks - 30) + (since ? change : 0) + noise * (R() - 0.5);
    return {
      date: `2026-${i < 28 ? '01' : '02'}-${String((i % 28) + 1).padStart(2, '0')}`,
      trucks,
      held,
      turn: held * 3,
      over: held / 100,
    };
  });
};
const start = list => list[list.length / 2].date;

test('certainty takes more with few days, as in any table of the t distribution', () => {
  for (const [df, t] of [
    [4, 2.776],
    [10, 2.228],
    [30, 2.042],
    [120, 1.98],
  ])
    near(sure(df), t, 0.01);
});

test('it finds the change, and does not count what more or fewer trucks did', () => {
  const list = days(15, -6, { more: 8, noise: 0.01 }),
    r = compareTrial(list, start(list), 'held');
  near(r.by, -6, 0.02);
  near(r.since.held - r.before.held, -2, 0.02); // eight more trucks took back four points
  assert.equal(r.state, 'better');
  assert.equal(r.before.days, 15);
  assert.equal(r.since.trucks - r.before.trucks, 8);
});

test('fewer trucks alone are not a success', () => {
  const list = days(15, 0, { more: -12, noise: 3 }),
    r = compareTrial(list, start(list), 'held');
  assert.ok(r.since.held < r.before.held - 4);
  assert.equal(r.state, 'same');
});

test('the same number of trucks every day is no reason to fail', () => {
  const list = days(8, -5, { noise: 1 }).map(d => ({ ...d, trucks: 30 })),
    r = compareTrial(list, start(list), 'held');
  near(r.by, -5, 1);
  assert.equal(r.state, 'better');
  const flat = list.map(d => ({ ...d, held: 0, turn: 60 })),
    none = compareTrial(flat, start(flat), 'held');
  assert.equal(none.by, 0);
  assert.equal(none.state, 'same');
});

test('it says worse, too early, or too small to see', () => {
  const at = (n, change, noise) => {
    const list = days(n, change, { noise });
    return compareTrial(list, start(list), 'held');
  };
  assert.equal(at(15, 9, 5).state, 'worse');
  const early = at(6, -7, 45);
  assert.equal(early.state, 'early');
  assert.ok(early.low < 0 && early.high > 0 && early.more >= 1);
  assert.equal(at(6, 0.5, 60).state === 'better', false);
});

test('it takes days on both sides', () => {
  const list = days(MIN_DAYS, -5);
  assert.ok(compareTrial(list, start(list), 'held'));
  assert.equal(compareTrial(list, list[MIN_DAYS - 1].date, 'held'), null);
  assert.equal(compareTrial(list, '2030-01-01', 'held'), null);
});

test('the range holds the real change in about 95 of 100 trials', () => {
  let inside = 0;
  for (let i = 0; i < 400; i++) {
    const list = days(8, -5, { noise: 20, seed: i }),
      r = compareTrial(list, start(list), 'held');
    inside += r.low <= -5 && r.high >= -5;
  }
  assert.ok(inside > 368 && inside < 392, `${inside} of 400`);
});

test('half the gain takes four times the days', () => {
  assert.equal(daysFor(-5, 10), 63); // 2 · (2.8 · 10 / 5)² = 62.7
  assert.equal(daysFor(-2.5, 10), 251);
  assert.equal(daysFor(-50, 10), MIN_DAYS);
  assert.equal(daysFor(0, 10), Infinity);
});

test('what it is worth, by hand', () => {
  const f = { ...defaults(), ours: false, days: 250, extra: 25, upkeep: 10 },
    cfg = { ...DEFAULTS, detRate: 80, wage: 25, benefits: 40 },
    r = { state: 'better', since: { trucks: 40 }, each: { turn: -15, over: -0.2 } },
    w = worth(r, { staff: [200, 168], cost: 500000 }, cfg, f);
  near(w.time, 40 * 0.2 * 80);
  near(w.people, 32 * 25 * 1.4);
  near(w.year, (640 + 1120) * 250 - (500000 / 1.25) * 0.1);
  near(w.back, 500000 / w.year);
  near(worth(r, {}, cfg, { ...f, ours: true }).time, 40 * 0.25 * f.truckHour); // your own trucks: their time counts
  // as long as it could be chance, the time of the trucks is worth nothing
  const early = worth({ ...r, state: 'early' }, {}, cfg, f);
  assert.equal(early.year, 0);
  assert.equal(early.back, null);
  assert.equal(early.people, null);
});

test('only days with a date and real times count', () => {
  const day = (date, stays, blank = 0) => ({
    date,
    trucks: [...stays.map(fixedStay => ({ fixedStay })), ...Array.from({ length: blank }, () => ({}))],
  });
  const list = daily(
    [day('2026-03-02', [60, 100, 180, 200]), day(null, [60, 60, 60]), day('2026-03-01', [90, 90, 90], 9)],
    120,
  );
  assert.deepEqual(list, [{ date: '2026-03-02', trucks: 4, timed: 4, turn: 135, held: 50, over: 140 / 4 / 60 }]);
});

test('the made-up trial worked, and half of what it shows was fewer trucks', () => {
  const table = sampleTrial(DEFAULTS),
    list = daily(buildDays(table, guessColumns(table.headers, table.rows)).days, DEFAULTS.free),
    r = compareTrial(list, TRIAL.from, 'held'),
    w = worth(r, TRIAL, DEFAULTS, defaults());
  assert.equal(list.length, 35);
  assert.equal(r.state, 'better');
  assert.ok(r.since.held - r.before.held < 1.5 * r.by);
  assert.ok(w.back > 0.5 && w.back < 5);
  const v = trialVerdict(r, w);
  assert.ok(v.good);
  assert.match(v.text, /fewer trucks/);
  const page = trialBrief(r, w, TRIAL, { madeUp: true, free: 120, ours: false, date: '<b>today</b>' });
  assert.match(page, /made-up trial/);
  assert.ok(!page.includes('<b>today'));
});

test('no answer calls chance a success', () => {
  const some = (state, more = {}) =>
      trialVerdict(
        {
          ...{ key: 'held', state, by: -3, low: -9, high: 3, more: 12 },
          ...{ before: { days: 9, trucks: 30, held: 20 }, since: { days: 9, trucks: 30, held: 17 } },
        },
        { year: 0, people: null, back: null, time: 0, ...more },
      ),
    text = v => `${v.title} ${v.text}`;
  for (const state of ['worse', 'same', 'early', 'faint']) assert.equal(some(state).good, false);
  assert.match(text(some('early')), /Too early.*12 more days/s);
  assert.match(text(some('faint')), /too small to see/);
  assert.match(text(some('same', { people: 900, year: 200000, back: 1.5 })), /saves people.*1\.5 years/s);
  assert.equal(some('better', { year: -50000 }).good, false);
  assert.equal(some('better', { year: 9000, back: 140 }).good, false);
  assert.equal(some('better').title, 'It worked');
  for (const state of ['better', 'worse', 'same', 'early', 'faint'])
    assert.ok(!/NaN|undefined|null|Infinity/.test(text(some(state))));
});

test('what to expect from a purchase, and how long a trial has to run', async () => {
  const today = { ...DEFAULTS, ...SETUPS.today.set, share: 0, crews: 2, free: 120 },
    at = trialDays([{ trucks: sampleDay(1, 30) }], 7),
    [more, none] = await planTrial(
      [
        { before: today, after: { ...today, crews: 5 } },
        { before: today, after: today },
      ],
      at,
      120,
      { days: 8 },
    );
  assert.ok(more.held.after < more.held.before && more.hours.after > more.hours.before);
  assert.ok(more.held.need >= 2 * MIN_DAYS);
  assert.equal(none.held.by, 0);
  assert.equal(none.held.need, Infinity);
});
