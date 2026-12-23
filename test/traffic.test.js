import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, DEFAULTS, SETUPS } from '../src/config.js';
import { HOURS, tripsADay, trucksNeeded } from '../src/fleet.js';
import { sampleDay } from '../src/schedule.js';
import { buildDay, runDay } from '../src/score.js';
import { DockSim } from '../src/sim.js';
import { PLACES, Traffic, placeOf } from '../src/traffic.js';

const cfg = { ...DEFAULTS, ...SETUPS.hub.set, footfall: 40 },
  base = sampleDay(3, cfg.volume, cfg.pattern),
  sim = () => new DockSim(buildDay(base, cfg, 3), cfg);

test('the traffic map counts every minute driven, and looking more often changes nothing', () => {
  const a = sim(),
    b = sim();
  a.advance(DAY);
  b.advance(0);
  const once = new Traffic(a).upto(DAY),
    often = new Traffic(b);
  for (let t = 0; t <= DAY; t += 7) {
    b.advance(t);
    often.upto(t);
  }
  b.advance(DAY);
  often.upto(DAY);
  const sum = o => Object.values(o.places).reduce((x, y) => x + y, 0),
    told = a.trail.reduce((n, m) => n + Math.max(0, Math.min(DAY, m.to) - Math.max(0, m.t0)), 0);
  assert.ok(Math.abs(sum(once) - told) < 1e-6 * told + 0.01, `${sum(once)} ${told}`);
  assert.ok(Math.abs(sum(often) - sum(once)) < 0.01 * told);
  assert.equal(often.moves, once.moves);
  assert.equal(often.stops.length, once.stops.length);
  assert.equal(often.waits.length, once.waits.length);
  assert.ok(once.stops.length > 10 && once.moves > 200);
  assert.ok(once.heat.every(v => v >= 0 && Number.isFinite(v)));
  assert.ok(once.busiest[0] in PLACES);
  const k = a.kpis().care;
  assert.ok(
    Math.abs(once.waits.reduce((n, w) => n + w.min, 0) - k.room) < k.room * 0.6 + 5,
    'the waits on the map are the waits in the results, plus the vans',
  );
});

test('nothing is on the map before it happened', () => {
  const s = sim();
  s.advance(300);
  const m = new Traffic(s).upto(300),
    before = m.moves;
  s.advance(600);
  m.upto(600);
  assert.ok(m.moves > before);
  assert.equal(new Traffic(s).upto(300).moves, before);
});

test('every spot of the site has a name', () => {
  for (let x = -80; x < 448; x += 6) for (let y = -112; y < 304; y += 6) assert.ok(placeOf(x, y) in PLACES);
});

test('comparing set-ups keeps no traffic, because nobody looks at it', () => {
  const d = new DockSim(buildDay(base, cfg, 3), { ...cfg, quick: true });
  d.advance(DAY);
  assert.equal(d.trail.length, 0);
  assert.ok(runDay(base, cfg, 3).finished);
});

test('fleet size: worked out by hand', () => {
  const trip = { miles: 220, speed: 55, site: 60, usable: 100 }; // 8 h on the road and 2 h at the two ends
  assert.equal(tripsADay(trip), 2.4);
  assert.equal(trucksNeeded({ ...trip, loads: 24 }), 10);
  assert.equal(tripsADay({ ...trip, driver: true }), HOURS.drive / 8);
  assert.equal(tripsADay({ ...trip, driver: true, site: 240 }), HOURS.window / 16);
  assert.equal(
    tripsADay({ ...trip, usable: 50, driver: true }),
    1.2,
    'a driver cannot make a truck go more often than it can run',
  );
  assert.ok(trucksNeeded({ ...trip, loads: 24, site: 120 }) > 10);
});
