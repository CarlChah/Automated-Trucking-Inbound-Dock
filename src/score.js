// Benchmarks for a day at the dock, and the runs that compare set-ups.
import { SETUPS } from './config.js';
import { applyMix, drawDay } from './schedule.js';
import { DockSim } from './sim.js';

// good: the target. warn: past this the value misses instead of being close.
export const BENCHMARKS = {
  driverTurn: { label: 'Turn time, trucks with a driver', unit: 'min', good: 120, warn: 150, value: k => k.driver.turn },
  avTurn: { label: 'Turn time, driverless trucks', unit: 'min', good: 60, warn: 120, value: k => k.av.turn },
  held: { label: 'Trucks held past free time', unit: '%', good: 10, warn: 20, value: k => k.all.heldPct },
  toEmpty: { label: 'Arrival to empty trailer', unit: 'min', good: 240, warn: 360, value: k => k.toEmpty },
  unload: { label: 'Unloading capacity used', unit: '%', good: 85, warn: 95, value: k => k.unloadUse },
};
export function grade(key, k) {
  const b = BENCHMARKS[key], v = b.value(k);
  return v == null ? null : v <= b.good + 1e-9 ? 'good' : v <= b.warn + 1e-9 ? 'warn' : 'bad';
}
export function summary(k) {
  const g = Object.keys(BENCHMARKS).map(key => grade(key, k)).filter(Boolean);
  return { met: g.filter(x => x === 'good').length, of: g.length };
}

export const buildDay = (base, cfg, seed) => drawDay(applyMix(base, cfg), cfg, seed);
export const runDay = (base, cfg, seed) => new DockSim(buildDay(base, cfg, seed), cfg).finish().kpis();

// The average of several days. days: [{ base, seed }]
export function average(days, cfg) {
  const runs = days.map(d => runDay(d.base, cfg, d.seed));
  const mean = f => { const v = runs.map(f).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const part = g => ({ turn: mean(k => k[g].turn), heldPct: mean(k => k[g].heldPct) });
  const out = { driver: part('driver'), av: part('av'), all: part('all'), finished: runs.every(k => k.finished), runs };
  for (const f of ['toEmpty', 'toEmptyMax', 'unloadUse', 'yardUse', 'labor', 'laborHours', 'equipment', 'facility', 'detention', 'cost', 'night', 'turnedAway', 'wait', 'pallets', 'onTime', 'doorWait', 'dwell', 'costPerPallet', 'moves', 'doorUse', 'crewUse', 'robotUse']) out[f] = mean(k => k[f]);
  out.stages = Object.fromEntries(['gate', 'yard', 'door', 'unload'].map(s => [s, mean(k => k.stages[s])])); out.paced = mean(k => k.link.paced); out.breaches = mean(k => k.link.breaches); out.blocked = mean(k => k.link.blocked); out.reeferLate = mean(k => k.reefers.late); out.stagingBlocked = mean(k => k.staging.blocked);
  return out;
}

export const compareSetups = (days, cfg) => [
  ...Object.entries(SETUPS).map(([key, s]) => ({ key, name: s.name, k: average(days, { ...cfg, ...s.set }) })),
  { key: 'yours', name: 'Your set-up', k: average(days, cfg) },
];

// Driverless share from 0 to 100% for the two ways a driverless truck can hand over its trailer.
export function sweepShare(days, cfg, step = 10) {
  const shares = Array.from({ length: Math.floor(100 / step) + 1 }, (_, i) => i * step);
  return { shares, drop: shares.map(share => average(days, { ...cfg, share, avMode: 'drop' })), door: shares.map(share => average(days, { ...cfg, share, avMode: 'door' })) };
}
