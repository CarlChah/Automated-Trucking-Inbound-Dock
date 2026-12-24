import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVERS, matters } from '../src/advisor.js';
import { askBad } from '../src/answers.js';
import { DAY, DEFAULTS, SETUPS, cleanConfig } from '../src/config.js';
import { sampleDay } from '../src/schedule.js';
import { average, buildDay } from '../src/score.js';
import { DockSim, WALK } from '../src/sim.js';

const hub = { ...DEFAULTS, ...SETUPS.hub.set },
  days = c => Array.from({ length: 4 }, (_, i) => ({ base: sampleDay(70 + i, c.volume, c.pattern), seed: 70 + i })),
  run = c => average(days(c), c),
  day = (c, seed = 3) => new DockSim(buildDay(sampleDay(seed, c.volume, c.pattern), c, seed), c);

test('without robot arms, vehicles without a driver wait for a person, and night trucks wait until morning', () => {
  const arm = run(hub),
    shift = run({ ...hub, arm: false }),
    night = run({ ...hub, arm: false, nightHands: true });
  assert.equal(arm.joins.n, 0);
  assert.ok(shift.joins.n > 50 && shift.joins.longest > 240, `${shift.joins.longest} min`);
  assert.ok(night.joins.longest < 90, `${night.joins.longest} min`);
  assert.ok(arm.all.turn < night.all.turn && night.all.turn < shift.all.turn);
  // the person costs a wage for every hour, also when there is nothing to do
  assert.ok(Math.abs(night.laborHours - arm.laborHours - 24) < 1);
  assert.ok(arm.equipment - night.equipment === hub.yardTractors * hub.armDay);
});

test('a site where every trailer has a driver does not need anybody for it', () => {
  const c = { ...DEFAULTS, ...SETUPS.today.set };
  assert.equal(c.arm, false);
  assert.equal(day(c).hands.length, 0);
  assert.equal(run(c).cost, run({ ...c, arm: true }).cost);
  for (const k of ['arm', 'yardHands', 'nightHands']) assert.equal(matters(k, c), false);
  assert.ok(matters('arm', hub) && !matters('yardHands', hub) && matters('yardHands', { ...hub, arm: false }));
  assert.ok(Object.keys(LEVERS).filter(k => matters(k, { ...c, lastMile: 0 })).length > 8);
});

test('one person works on one trailer at a time, only on shift, and walks there first', () => {
  const c = { ...hub, arm: false, yardHands: 2 },
    sim = day(c);
  let seen = 0;
  for (let t = 0; t < DAY; t += 0.5) {
    sim.advance(t);
    const at = [...sim.trucks, ...sim.tractors].filter(u => u.join?.t1);
    assert.ok(at.length <= 2 + [...sim.trucks].filter(u => u.join?.by === 'driver').length);
    for (const u of at) {
      if (u.join.by !== 'hand') continue;
      seen++;
      assert.ok(u.join.t1 - u.join.t0 >= WALK + 3 && !u.move);
    }
  }
  assert.ok(seen > 100);
  for (const w of sim.hands)
    for (const [s] of w.jobs)
      assert.ok(sim.onShift(s) && !w.breaks.some(([a, m]) => sim.shiftMin(s) >= a && sim.shiftMin(s) < a + m));
});

test('failing robot arms are one of the bad days, but only where there are any', async () => {
  const keys = async c => (await askBad(days(c).slice(0, 2), c)).rows.map(r => r.key);
  assert.ok((await keys(hub)).includes('arms'));
  assert.ok(!(await keys({ ...hub, arm: false })).includes('arms'));
  assert.ok(!(await keys({ ...DEFAULTS, ...SETUPS.today.set })).includes('arms'));
});

test('saved settings for it are checked like all others', () => {
  const c = cleanConfig({ arm: 'yes', yardHands: 99, nightHands: true, armDay: -4 });
  assert.deepEqual([c.arm, c.yardHands, c.nightHands, c.armDay], [false, 6, true, 0]);
});
