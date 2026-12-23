import test from 'node:test';
import assert from 'node:assert/strict';
import { askSend, milesFull } from '../src/answers.js';
import { DAY, DEFAULTS, SETUPS } from '../src/config.js';
import { sampleDay } from '../src/schedule.js';
import { average, buildDay } from '../src/score.js';
import { DockSim } from '../src/sim.js';

const hub = { ...DEFAULTS, ...SETUPS.hub.set },
  days = n => Array.from({ length: n }, (_, i) => ({ base: sampleDay(i + 1, 40), seed: i + 1 }));
const run = (cfg, seed = 3) => new DockSim(buildDay(sampleDay(seed, cfg.volume), cfg, seed), cfg).finish();

test('without loads going out nothing is loaded', () => {
  const sim = run(hub),
    k = sim.kpis();
  assert.equal(k.out.loads, 0);
  assert.equal(k.out.pct, 0);
  assert.ok(sim.doors.every(d => d.visits.every(v => !v.load)));
});

test('a trailer is loaded after it is empty, at the same door, by one team at a time', () => {
  const sim = run({ ...hub, outbound: 60 });
  let n = 0;
  for (const d of sim.doors)
    for (const v of d.visits)
      if (v.load) {
        n++;
        assert.ok(v.load[0] >= v.end - 1e-6, 'empty first');
        assert.ok(v.t1 == null || v.t1 >= v.load[1] - 1e-6, 'leaves after loading');
      }
  assert.ok(n > 10);
  for (const w of sim.unloaders) {
    const jobs = [...w.jobs].sort((a, b) => a[0] - b[0]);
    jobs.slice(1).forEach((j, i) => assert.ok(j[0] >= jobs[i][1] - 1e-6, `${w.id} does two things at once`));
  }
});

test('loads leave on trucks, and none is counted twice', () => {
  const sim = run({ ...hub, outbound: 100 }),
    left = sim.trucks.filter(u => u.full && u.st === 'gone'),
    boxes = left.map(u => u.hauls ?? u);
  assert.equal(new Set(boxes).size, boxes.length);
  assert.ok(boxes.every(b => b.tl.loaded != null && b.tl.loaded <= b.tl.unloaded + 3 * DAY));
  assert.ok(sim.kpis().out.pct > 60);
});

test('more loads out never means fewer trailers are loaded', () => {
  let last = -1;
  for (const outbound of [0, 20, 40, 60, 80, 100]) {
    const k = average(days(3), { ...hub, outbound });
    assert.ok(k.out.loads >= last);
    last = k.out.loads;
  }
});

test('loading costs a waiting driver time, but not a truck that drops its trailer', () => {
  const today = { ...DEFAULTS, ...SETUPS.today.set },
    dark = { ...DEFAULTS, ...SETUPS.dark.set },
    turn = (cfg, outbound) => average(days(3), { ...cfg, outbound }).all.turn;
  assert.ok(turn(today, 40) > turn(today, 0) + 20);
  assert.ok(Math.abs(turn(dark, 40) - turn(dark, 0)) < 3);
});

test('the answer names a limit and what to add', async () => {
  const r = await askSend(days(2), { ...hub, outbound: 40 });
  assert.match(r.title, /^Yes, /);
  assert.match(r.text, /% of the miles carry freight/);
  assert.equal(r.plain.length, 6);
  assert.ok(r.now.length >= 10);
  const none = await askSend(days(1), { ...hub, crews: 0, robots: 0, caseRobots: 3, floor: 100, reefer: 0 });
  assert.equal(none.good, false);
  assert.match(none.text, /pallet robot/);
  assert.equal(milesFull(100), 100);
  assert.equal(milesFull(null), 50);
});

test('the cost per pallet counts what goes out as well as what comes in', () => {
  const cfg = { ...DEFAULTS, ...SETUPS.dark.set, outbound: 40 };
  const k = run(cfg).kpis();
  assert.ok(Math.abs(k.costPerPallet - k.cost / (k.pallets + k.out.loads * cfg.outPallets)) < 1e-9);
});
