import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, DEFAULTS, SETUPS } from '../src/config.js';
import { STEPS, mind } from '../src/mind.js';
import { sampleDay } from '../src/schedule.js';
import { buildDay } from '../src/score.js';
import { DockSim } from '../src/sim.js';

const day = (c, seed) => new DockSim(buildDay(sampleDay(seed, c.volume, c.pattern), c, seed), c);

test('every self-driving vehicle can say what it is doing and why, at every moment of the day', () => {
  const said = new Set();
  for (const [n, s] of Object.values(SETUPS).entries())
    for (const weather of ['clear', 'snow']) {
      const c = { ...DEFAULTS, ...s.set, weather, footfall: 40, threat: 15, assist: 30 },
        sim = day(c, n);
      for (let t = 0; t < DAY; t += 1.7) {
        sim.advance(t);
        const list = [
          ...sim.trucks.filter(u => u.driverless && !['scheduled', 'gone'].includes(u.st)),
          ...(c.autoYard ? sim.tractors : []),
          ...(c.fleet === 'auto' ? sim.lastMile.vans.filter(v => !['booked', 'coming', 'gone'].includes(v.st)) : []),
        ];
        for (const u of list) {
          const m = mind(sim, u, t, [{ name: 'Trailer IN-01', far: 42 }]);
          said.add(m.doing.replace(/\d+|IN-\S+|RUSH-\S+/g, '#'));
          assert.ok(STEPS[m.step] && m.watch.length >= 2);
          assert.doesNotMatch(
            JSON.stringify(m),
            /undefined|NaN|null|stall 0|door 0|bay 0/,
            `${u.st} ${JSON.stringify(m)}`,
          );
        }
      }
    }
  for (const x of [
    'Stopped for a person',
    'Waiting for a clear path',
    'Proving who it is',
    'Backing into stall #',
    'Waiting for remote help',
    'Being inspected',
    'Holding for the weather',
    'Held for a closer look',
  ])
    assert.ok(said.has(x), x);
});

test('a stop for a person brings the vehicle to a halt and costs the right time', () => {
  const c = { ...DEFAULTS, ...SETUPS.hub.set, footfall: 60 },
    sim = day(c, 2);
  let stops = 0;
  for (let t = 0; t < DAY; t += 0.5) {
    sim.advance(t);
    for (const { route, careful } of sim.moving)
      for (const s of route.stops) {
        stops++;
        const lost = route.time - route.legs.reduce((a, l) => a + l.time, 0);
        assert.ok(Math.abs(lost - s.min - 0.06) < 1e-9);
        assert.ok(careful ? Math.abs(s.min - c.avStop / 60) < 1e-9 : s.min < c.avStop / 60);
        let last = route.at(0);
        for (let k = 0; k <= 200; k++) {
          const p = route.at((route.time * k) / 200);
          assert.ok(Math.hypot(p.x - last.x, p.y - last.y) <= ((380 * route.time) / 200) * 1.2 + 1e-6, 'no jumps');
          last = p;
        }
        const w = Array.from({ length: 400 }, (_, k) => route.stopAt((route.time * k) / 400)).find(Boolean);
        assert.ok(w);
        const a = route.at(w.t0 + 0.0601),
          b = route.at(w.t1 - 0.0601);
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.01, 'it stands still');
      }
    if (stops > 300) break;
  }
  assert.ok(stops > 20);
});
