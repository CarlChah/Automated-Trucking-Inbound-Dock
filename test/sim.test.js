import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, DEFAULTS, EVENTS, PATTERNS, RANGES, SECURITY, SETUPS, WEATHER } from '../src/config.js';
import { applyMix, rng, sampleDay } from '../src/schedule.js';
import { average, buildDay, runDay } from '../src/score.js';
import { DockSim } from '../src/sim.js';
import { LAYOUTS, buildDoors } from '../src/site.js';

const CALM = {
  ...DEFAULTS,
  driverSpread: 0,
  avSpread: 0,
  late: 0,
  assist: 0,
  dropShare: 0,
  breaks: false,
  reefer: 0,
  floor: 0,
  qc: 0,
  noShow: 0,
  fault: 0,
  threat: 0,
  link: false,
  security: 'basic',
};

const truck = (over = {}) => ({
  id: 'A',
  carrier: 'X',
  pallets: 30,
  appt: 600,
  arrive: 600,
  driverless: false,
  mode: 'live',
  assist: 0,
  ...over,
});

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} got ${a}, expected ${b} ± ${tol}`);
const DRIVING = 8; // all driving on site fits in a few minutes

test('a live truck takes gate + setup + unload + paperwork', () => {
  const k = new DockSim([truck()], CALM).finish().kpis();
  near(k.driver.turn, 5 + 5 + 60 + 5 + DRIVING / 2, DRIVING / 2);
  assert.equal(k.pallets, 30);
  assert.equal(k.all.held, 0);
});

test('a driverless truck that drops is gone after gate, uncoupling, hooking an empty and the launch check', () => {
  const c = { ...CALM, autoGate: true };
  const k = new DockSim([truck({ driverless: true, mode: 'drop' })], c).finish().kpis();
  near(k.av.turn, 0.6 + 3 + 4 + 30 + DRIVING / 2, DRIVING / 2); // yesterday's trailer is the empty it takes out
  assert.ok(k.toEmpty > k.av.turn, 'the trailer is unloaded after the truck has left');
});

test('a truck that arrives after the last shift waits for the next one unless a robot is there', () => {
  const night = [truck({ appt: 23 * 60, arrive: 23 * 60 })];
  assert.ok(new DockSim(night, CALM).finish().kpis().driver.turn > 7 * 60);
  assert.ok(new DockSim(night, { ...CALM, robots: 1 }).finish().kpis().driver.turn < 2.5 * 60);
});

test('detention is charged on every minute past free time', () => {
  const k = new DockSim([truck({ appt: 23 * 60, arrive: 23 * 60 })], CALM).finish().kpis();
  near(k.detention, ((k.driver.turn - 120) / 60) * 75, 0.01);
});

test('remote help adds its minutes to the truck', () => {
  const turn = assist => new DockSim([truck({ driverless: true, assist })], CALM).finish().kpis().av.turn;
  near(turn(20) - turn(0), 20, 0.01);
});

test('playback speed does not change the result', () => {
  const c = { ...DEFAULTS, ...SETUPS.hub.set },
    day = buildDay(sampleDay(7, 40), c, 7),
    slow = new DockSim(day, c);
  for (let t = 0; !slow.done && t < 3 * DAY; t += 0.73) slow.advance(t);
  const a = slow.kpis(),
    b = new DockSim(day, c).finish().kpis();
  for (const f of ['toEmpty', 'cost', 'detention', 'unloaded', 'yardUse']) near(a[f], b[f], 1e-6, f);
  near(a.av.turn, b.av.turn, 1e-6);
});

test('raising the driverless share only adds trucks to the group', () => {
  const base = sampleDay(3, 40),
    ids = share =>
      new Set(
        applyMix(base, { ...DEFAULTS, share })
          .filter(t => t.driverless)
          .map(t => t.id),
      );
  assert.equal(ids(0).size, 0);
  assert.equal(ids(50).size, 20);
  assert.equal(ids(100).size, 40);
  for (const id of ids(30)) assert.ok(ids(60).has(id));
});

test('around-the-clock arrivals cover the night and leave drivers alone', () => {
  const mix = applyMix(sampleDay(3, 40), { ...DEFAULTS, share: 60, aroundClock: true });
  assert.ok(mix.some(t => t.driverless && t.appt < 180) && mix.some(t => t.driverless && t.appt > 1260));
  assert.ok(mix.every(t => t.driverless || t.appt === t.booked));
});

test('every layout builds the doors it was asked for', () => {
  for (const layout of Object.keys(LAYOUTS))
    for (let doors = 2; doors <= 12; doors++)
      assert.equal(buildDoors({ ...DEFAULTS, layout, doors, autoDoors: 11 }).length, doors);
});

test('the dock never runs without doors or unloaders, and says so when it cannot finish', () => {
  assert.equal(runDay(sampleDay(1, 10), { ...DEFAULTS, crews: 0, robots: 0 }, 1).finished, false);
});

test('200 random docks: nothing overlaps, no trailer is lost and no yard locks up', () => {
  const R = rng(42),
    pick = a => a[Math.floor(R() * a.length)];
  for (let n = 0; n < 200; n++) {
    const c = {
      ...DEFAULTS,
      avMode: pick(['drop', 'door']),
      policy: pick(['smart', 'fcfs']),
      layout: pick(Object.keys(LAYOUTS)),
      aroundClock: R() < 0.5,
      autoYard: R() < 0.5,
      autoGate: R() < 0.5,
    };
    for (const key of [
      'volume',
      'share',
      'dropShare',
      'doors',
      'autoDoors',
      'stalls',
      'yardTractors',
      'pads',
      'shiftHours',
      'assist',
      'launchMin',
    ]) {
      const [lo, hi, st] = RANGES[key];
      c[key] = lo + Math.floor(R() * ((hi - lo) / st + 1)) * st;
    }
    c.crews = 1 + Math.floor(R() * 6);
    c.robots = Math.floor(R() * 4);
    c.caseRobots = Math.floor(R() * 3);
    c.lifts = 1 + Math.floor(R() * 5);
    c.staging = 60 + Math.floor(R() * 10) * 20;
    Object.assign(c, {
      weather: pick(Object.keys(WEATHER)),
      pattern: pick(Object.keys(PATTERNS)),
      doorsDown: Math.floor(R() * 4),
      level: R() < 0.3,
      breaks: R() < 0.8,
      reefer: pick([0, 30, 70]),
      floor: pick([0, 20, 50]),
      noShow: 5,
      fault: 20,
      qc: 15,
      link: R() < 0.7,
      security: pick(Object.keys(SECURITY)),
      threat: 15,
      arm: n % 2 > 0,
      nightHands: n % 4 > 1,
      yardHands: 1 + (n % 3),
    });
    c.outbound = [0, 40, 100][n % 3];
    const events = R() < 0.5 ? Object.keys(EVENTS).map(type => ({ type, t: Math.floor(R() * DAY) })) : [];
    const label = `dock ${n}: ${JSON.stringify(c)}`,
      sim = new DockSim(buildDay(sampleDay(n, c.volume, c.pattern), c, n), c, events);
    while (sim.queue.next && sim.queue.next.t < 60 * DAY) sim.advance(sim.queue.next.t); // far past the last arrival
    assert.ok(
      sim.trucks.every(u => u.st === 'gone' && u.tl.unloaded != null),
      `every truck leaves and is unloaded · ${label}`,
    );
    for (const d of sim.doors)
      for (let i = 1; i < d.visits.length; i++)
        assert.ok(d.visits[i].t0 >= d.visits[i - 1].t1, `one unit at a door · ${label}`);
    for (const w of [...sim.unloaders, ...sim.tractors, ...sim.hands])
      for (let i = 1; i < w.jobs.length; i++)
        assert.ok(w.jobs[i][0] >= w.jobs[i - 1][1] - 1e-9, `one job at a time · ${label}`);
    for (const u of sim.trucks)
      assert.ok(
        u.tl.gate >= u.tl.arrive && u.tl.out > u.tl.gate && u.tl.unloaded > u.tl.gate,
        `times in order · ${label}`,
      );
    const k = sim.kpis();
    for (const f of ['doorUse', 'yardUse', 'unloadUse'])
      assert.ok(k[f] <= 100 + 1e-6 || f === 'unloadUse', `${f} ${k[f]} · ${label}`);
  }
});

test('trailer types, quality checks and breaks add the time they should', () => {
  const need = (over, cfg = {}) => {
    const s = new DockSim([truck(over)], { ...CALM, ...cfg }).finish();
    return s.scored[0].tl.unloaded - s.scored[0].tl.start;
  };
  near(need(), 65, 1e-6);
  near(need({ type: 'reefer' }), 73, 1e-6);
  near(need({ qc: true }), 90, 1e-6);
  near(need({ type: 'floor' }), 5 + ((30 * 40) / 400) * 60, 1e-6);
  near(
    need({ arrive: 570, appt: 570 }, { breaks: true, crews: 1 }) - need({ arrive: 570, appt: 570 }, { crews: 1 }),
    30,
    1e-6,
    'the meal break at 09:45',
  );
});

test('only the right robot opens a trailer', () => {
  const by = (type, set) => {
    const s = new DockSim([truck({ type })], { ...CALM, crews: 0, lifts: 9, ...set }).finish();
    return s.scored[0].by?.kind;
  };
  assert.equal(by('dry', { robots: 1 }), 'pallet');
  assert.equal(by('floor', { caseRobots: 1 }), 'case');
  assert.equal(by('floor', { robots: 1 }), undefined);
  assert.equal(by('dry', { caseRobots: 1 }), undefined);
});

test('a full staging floor stops unloading until pallets are put away', () => {
  const day = Array.from({ length: 12 }, (_, i) => truck({ id: `T${i}`, appt: 600 + i, arrive: 600 + i })),
    run = set => new DockSim(day, { ...CALM, crews: 6, ...set }).finish().kpis();
  const tight = run({ staging: 60, lifts: 1 }),
    roomy = run({ staging: 600, lifts: 12 });
  assert.ok(tight.staging.blocked > 60 && roomy.staging.blocked === 0);
  assert.ok(tight.staging.peak <= 60 + 1e-6);
  assert.ok(tight.toEmpty > roomy.toEmpty);
});

test('driverless trucks wait out snow and drivers run late', () => {
  const c = { ...CALM, weather: 'snow', stormStart: 9, stormHours: 4 },
    s = new DockSim(
      [
        truck({ driverless: true, luck: 0.5 }),
        truck({ id: 'B', luck: 0.5 }),
        truck({ id: 'C', appt: 900, arrive: 900 }),
      ],
      c,
    ).finish();
  const at = id => s.scored.find(u => u.id === id).tl.arrive;
  assert.equal(at('A'), 13 * 60 + 30);
  assert.equal(at('B'), 645);
  assert.equal(at('C'), 900);
});

test('surprises replay: a rebuilt day gives the same result', () => {
  const day = buildDay(sampleDay(4, 40), DEFAULTS, 4),
    live = new DockSim(day, DEFAULTS);
  let t = 500;
  for (const type of Object.keys(EVENTS)) {
    live.advance((t += 37));
    live.inject(type);
  }
  const a = live.finish().kpis(),
    b = new DockSim(day, DEFAULTS, live.events).finish().kpis();
  for (const f of ['total', 'toEmpty', 'cost', 'unloaded']) near(a[f], b[f], 1e-6, f);
  assert.equal(a.total, runDay(sampleDay(4, 40), DEFAULTS, 4).total + 1);
});

test('a stronger check stops more, and strangers never become deliveries', () => {
  const day = ['clone', 'replay', 'detour', 'seal', 'fault'].map((threat, i) =>
    truck({ id: `T${i}`, driverless: true, threat, appt: 600 + i * 40, arrive: 600 + i * 40, luck: 0.3 }),
  );
  const run = (security, set = {}) => new DockSim(day, { ...CALM, security, ...set }).finish().kpis();
  const [basic, standard, strict] = ['basic', 'standard', 'strict'].map(s => run(s));
  assert.equal(basic.link.breaches, 5);
  assert.equal(standard.link.breaches, 3);
  assert.equal(strict.link.breaches, 0);
  assert.equal(strict.link.blocked, 2);
  for (const k of [basic, standard, strict]) {
    assert.equal(k.total, 5);
    assert.equal(k.unloaded, 5);
  }
});

test('trucks that plan their arrival with the dock spend less time on site', () => {
  const c = { ...CALM, share: 100, avMode: 'door', volume: 45, crews: 3, autoGate: true },
    days = [1, 2, 3].map(seed => ({ base: sampleDay(seed, 45), seed }));
  const off = average(days, c),
    on = average(days, { ...c, link: true });
  assert.ok(on.paced > 3, `${on.paced}`);
  assert.ok(on.av.turn < off.av.turn * 0.85, `${on.av.turn} against ${off.av.turn}`);
  near(on.pallets, off.pallets, 1);
});

// Three circles along each truck; a tractor may only touch the trailer it is coupling to.
const circles = (p, bare) =>
  (bare ? [14] : [14, 0, -14]).map(i =>
    i > 9
      ? { x: p.cab.x + Math.cos(p.cab.h) * (i - 9), y: p.cab.y + Math.sin(p.cab.h) * (i - 9) }
      : { x: p.x + Math.cos(p.h) * i, y: p.y + Math.sin(p.h) * i },
  );
test('moving trucks never drive through each other', () => {
  for (const layout of Object.keys(LAYOUTS)) {
    const c = { ...DEFAULTS, ...SETUPS.hub.set, layout, volume: 60, avMode: layout === 'corner' ? 'door' : 'drop' },
      sim = new DockSim(buildDay(sampleDay(5, 60), c, 5), c);
    for (let t = 0; t < DAY; t += 0.1) {
      sim.advance(t);
      const moving = [...sim.trucks, ...sim.tractors]
        .filter(u => u.move && t >= u.move.t0)
        .map(u => circles(sim.posAt(u, t), u.bare && !u.towing));
      for (let i = 0; i < moving.length; i++)
        for (let j = i + 1; j < moving.length; j++)
          assert.ok(
            !moving[i].some(p => moving[j].some(q => Math.hypot(p.x - q.x, p.y - q.y) < 5)),
            `${layout} at ${t.toFixed(1)}`,
          );
    }
  }
});
