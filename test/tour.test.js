import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, FLEETS, PATTERNS, SETUPS, WAVES } from '../src/config.js';
import { rng, sampleDay } from '../src/schedule.js';
import { buildDay } from '../src/score.js';
import { DockSim } from '../src/sim.js';
import { roadLeft } from '../src/site.js';
import { planTour, stepTour } from '../src/ui/tour.js';

const maker = (c, seed) => {
  const day = buildDay(sampleDay(seed, c.volume, c.pattern), c, seed);
  return () => new DockSim(day, c);
};

test('the tour runs forward in time and only follows vehicles that are on site, on random sites', () => {
  const R = rng(17),
    pick = a => a[Math.floor(R() * a.length)],
    all = Object.values(SETUPS);
  let planned = 0;
  for (let n = 0; n < 40; n++) {
    const c = {
      ...DEFAULTS,
      ...all[n % all.length].set,
      volume: 6 + Math.floor(R() * 70),
      pattern: pick(Object.keys(PATTERNS)),
      share: Math.floor(R() * 5) * 25,
      lastMile: pick([0, 0, 30, 50, 100]),
      fleet: pick(Object.keys(FLEETS)),
      waves: pick(Object.keys(WAVES)),
      dropShare: pick([0, 50, 100]),
      arm: n % 3 > 0,
      nightHands: n % 2 > 0,
    };
    const make = maker(c, n),
      tour = planTour(make, R() * 1440);
    if (!tour) continue;
    planned++;
    assert.ok(tour.steps.length >= 4, `site ${n}: ${tour.steps.length} steps`);
    let clock = -Infinity;
    const sim = make();
    for (const s of tour.steps) {
      assert.ok(s.t0 >= clock - 1e-9 && s.t1 > s.t0 && s.secs > 0, `site ${n}: ${s.title}`);
      assert.doesNotMatch(`${s.title} ${s.text}`, /undefined|NaN|null|Infinity/);
      clock = s.t1;
      const key = s.cam.ride ?? s.cam.sensors ?? s.cam.close;
      for (const t of [s.t0, (s.t0 + s.t1) / 2]) {
        sim.advance(t);
        if (!key) continue;
        const u = [...sim.trucks, ...sim.lastMile.vans, ...sim.tractors].find(u => (u.key ?? u.id) === key);
        assert.ok(
          u && !['scheduled', 'booked', 'coming', 'gone'].includes(u.st),
          `site ${n}: ${s.title}, ${key} is ${u?.st}`,
        );
      }
    }
    let t = tour.steps[0].t0,
      ticks = 0;
    while (tour.i < tour.steps.length && ticks++ < 6000) {
      const next = stepTour(tour, t, 0.05);
      if (next == null) {
        tour.i++;
        tour.hold = 0;
        t = tour.steps[tour.i]?.t0;
      } else {
        assert.ok(next >= t);
        t = next;
      }
    }
    assert.equal(tour.i, tour.steps.length);
  }
  assert.ok(planned >= 36, `${planned} tours`);
});

test('a truck on the highway slows down as it comes closer and is at the gate on time', () => {
  assert.equal(roadLeft(0), 0);
  let far = roadLeft(3),
    speed = Infinity;
  for (let left = 2.99; left >= 0; left -= 0.01) {
    const d = roadLeft(left),
      v = (far - d) / 0.01;
    assert.ok(v > 0 && v <= speed + 1e-6);
    far = d;
    speed = v;
  }
  assert.ok(speed < 420);
});

test('the tour shows the van from before it backs in, also when the truck leaves at that time', () => {
  for (const [name, set] of Object.entries(SETUPS))
    for (let seed = 1; seed <= 6; seed++) {
      const c = { ...DEFAULTS, ...set.set },
        tour = planTour(maker(c, name === 'dark' ? 2020 + seed : seed), 600),
        van = tour.steps.find(s => s.title === 'Into the van');
      assert.ok(!van || van.t1 - van.t0 > 2, `${name}, day ${seed}: ${van?.t1 - van?.t0} min`);
    }
});
