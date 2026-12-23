import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, DEFAULTS, RANGES, SETUPS } from '../src/config.js';
import { applyMix, rng, sampleDay } from '../src/schedule.js';
import { buildDay, runDay } from '../src/score.js';
import { DockSim } from '../src/sim.js';
import { LAYOUTS, buildDoors } from '../src/site.js';

const CALM = { ...DEFAULTS, driverSpread: 0, avSpread: 0, late: 0, assist: 0, dropShare: 0 };
const truck = (over = {}) => ({ id: 'A', carrier: 'X', pallets: 30, appt: 600, arrive: 600, driverless: false, mode: 'live', assist: 0, ...over });
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} got ${a}, expected ${b} ± ${tol}`);
const DRIVING = 8;   // all driving on site fits in a few minutes

test('a live truck takes gate + setup + unload + paperwork', () => {
  const k = new DockSim([truck()], CALM).finish().kpis();
  near(k.driver.turn, 5 + 5 + 60 + 5 + DRIVING / 2, DRIVING / 2);
  assert.equal(k.pallets, 30); assert.equal(k.all.held, 0);
});

test('a driverless truck that drops is gone after gate, uncoupling, hooking an empty and the launch check', () => {
  const c = { ...CALM, autoGate: true };
  const k = new DockSim([truck({ driverless: true, mode: 'drop' })], c).finish().kpis();
  near(k.av.turn, 0.5 + 3 + 4 + 30 + DRIVING / 2, DRIVING / 2);   // yesterday's trailer is the empty it takes out
  assert.ok(k.toEmpty > k.av.turn, 'the trailer is unloaded after the truck has left');
});

test('a truck that arrives after the last shift waits for the next one unless a robot is there', () => {
  const night = [truck({ appt: 23 * 60, arrive: 23 * 60 })];
  assert.ok(new DockSim(night, CALM).finish().kpis().driver.turn > 7 * 60);
  assert.ok(new DockSim(night, { ...CALM, robots: 1 }).finish().kpis().driver.turn < 2.5 * 60);
});

test('detention is charged on every minute past free time', () => {
  const k = new DockSim([truck({ appt: 23 * 60, arrive: 23 * 60 })], CALM).finish().kpis();
  near(k.detention, (k.driver.turn - 120) / 60 * 75, 0.01);
});

test('remote help adds its minutes to the truck', () => {
  const turn = assist => new DockSim([truck({ driverless: true, assist })], CALM).finish().kpis().av.turn;
  near(turn(20) - turn(0), 20, 0.01);
});

test('playback speed does not change the result', () => {
  const c = { ...DEFAULTS, ...SETUPS.yard.set }, day = buildDay(sampleDay(7, 40), c, 7), slow = new DockSim(day, c);
  for (let t = 0; !slow.done && t < 3 * DAY; t += 0.73) slow.advance(t);
  const a = slow.kpis(), b = new DockSim(day, c).finish().kpis();
  for (const f of ['toEmpty', 'cost', 'detention', 'unloaded', 'yardUse']) near(a[f], b[f], 1e-6, f);
  near(a.av.turn, b.av.turn, 1e-6);
});

test('raising the driverless share only adds trucks to the group', () => {
  const base = sampleDay(3, 40), ids = share => new Set(applyMix(base, { ...DEFAULTS, share }).filter(t => t.driverless).map(t => t.id));
  assert.equal(ids(0).size, 0); assert.equal(ids(50).size, 20); assert.equal(ids(100).size, 40);
  for (const id of ids(30)) assert.ok(ids(60).has(id));
});

test('around-the-clock arrivals cover the night and leave drivers alone', () => {
  const mix = applyMix(sampleDay(3, 40), { ...DEFAULTS, share: 60, aroundClock: true });
  assert.ok(mix.some(t => t.driverless && t.appt < 180) && mix.some(t => t.driverless && t.appt > 1260));
  assert.ok(mix.every(t => t.driverless || t.appt === t.booked));
});

test('every layout builds the doors it was asked for', () => {
  for (const layout of Object.keys(LAYOUTS)) for (let doors = 2; doors <= 12; doors++) assert.equal(buildDoors({ ...DEFAULTS, layout, doors, autoDoors: 11 }).length, doors);
});

test('the dock never runs without doors or unloaders, and says so when it cannot finish', () => {
  assert.equal(runDay(sampleDay(1, 10), { ...DEFAULTS, crews: 0, robots: 0 }, 1).finished, false);
});

test('200 random docks: nothing overlaps, no trailer is lost and no yard locks up', () => {
  const R = rng(42), pick = a => a[Math.floor(R() * a.length)];
  for (let n = 0; n < 200; n++) {
    const c = { ...DEFAULTS, avMode: pick(['drop', 'door']), policy: pick(['smart', 'fcfs']), layout: pick(Object.keys(LAYOUTS)), aroundClock: R() < 0.5, autoYard: R() < 0.5, autoGate: R() < 0.5 };
    for (const key of ['volume', 'share', 'dropShare', 'doors', 'autoDoors', 'stalls', 'yardTractors', 'pads', 'shiftHours', 'assist', 'launchMin']) { const [lo, hi, st] = RANGES[key]; c[key] = lo + Math.floor(R() * ((hi - lo) / st + 1)) * st; }
    c.crews = 1 + Math.floor(R() * 6); c.robots = Math.floor(R() * 4);
    const label = `dock ${n}: ${JSON.stringify(c)}`, sim = new DockSim(buildDay(sampleDay(n, c.volume), c, n), c);
    while (sim.queue.next && sim.queue.next.t < 40 * DAY) sim.advance(sim.queue.next.t);   // far past the last arrival
    assert.ok(sim.trucks.every(u => u.st === 'gone' && u.tl.unloaded != null), `every truck leaves and is unloaded · ${label}`);
    for (const d of sim.doors) for (let i = 1; i < d.visits.length; i++) assert.ok(d.visits[i].t0 >= d.visits[i - 1].t1, `one unit at a door · ${label}`);
    for (const w of [...sim.unloaders, ...sim.tractors]) for (let i = 1; i < w.jobs.length; i++) assert.ok(w.jobs[i][0] >= w.jobs[i - 1][1] - 1e-9, `one job at a time · ${label}`);
    for (const u of sim.trucks) assert.ok(u.tl.gate >= u.tl.arrive && u.tl.out > u.tl.gate && u.tl.unloaded > u.tl.gate, `times in order · ${label}`);
    const k = sim.kpis(); for (const f of ['doorUse', 'yardUse', 'unloadUse']) assert.ok(k[f] <= 100 + 1e-6 || f === 'unloadUse', `${f} ${k[f]} · ${label}`);
  }
});
