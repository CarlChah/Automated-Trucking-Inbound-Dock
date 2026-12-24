// Runs whole days and averages them, to compare set-ups.
import { SETUPS } from './config.js';
import { applyMix, drawDay } from './schedule.js';
import { DockSim } from './sim.js';
import { perDay, setupFor } from './size.js';

export const buildDay = (base, cfg, seed) => drawDay(applyMix(base, cfg), cfg, seed);
export const runDay = (base, cfg, seed, events) =>
  new DockSim(buildDay(base, cfg, seed), { ...cfg, quick: true }, events).finish().kpis(); // quick: vans do not wait for each other in the lane, a few seconds at most

// The average of several days. days: [{ base, seed }]
export function average(days, cfg, events) {
  // events: things thrown at every one of the days
  const runs = days.map(d => runDay(d.base, cfg, d.seed, events));
  const mean = f => {
    const v = runs.map(f).filter(x => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };

  const part = g => ({ turn: mean(k => k[g].turn), heldPct: mean(k => k[g].heldPct) });
  const out = { driver: part('driver'), av: part('av'), all: part('all'), finished: runs.every(k => k.finished), runs };
  for (const f of [
    'toEmpty',
    'toEmptyMax',
    'unloadUse',
    'yardUse',
    'labor',
    'laborHours',
    'equipment',
    'facility',
    'detention',
    'cost',
    'night',
    'turnedAway',
    'wait',
    'pallets',
    'onTime',
    'doorWait',
    'dwell',
    'costPerPallet',
    'moves',
    'doorUse',
    'crewUse',
    'robotUse',
  ])
    out[f] = mean(k => k[f]);
  out.stages = Object.fromEntries(['gate', 'yard', 'door', 'unload'].map(s => [s, mean(k => k.stages[s])]));
  out.paced = mean(k => k.link.paced);
  out.care = Object.fromEntries(
    ['stops', 'stopped', 'slower', 'room', 'queue', 'perTruck'].map(f => [f, mean(k => k.care[f])]),
  );
  out.joins = Object.fromEntries(['n', 'wait', 'longest'].map(f => [f, mean(k => k.joins[f])]));
  out.breaches = mean(k => k.link.breaches);
  out.blocked = mean(k => k.link.blocked);
  out.reeferLate = mean(k => k.reefers.late);
  out.stagingBlocked = mean(k => k.staging.blocked);
  out.out = { loads: mean(k => k.out.loads), pct: mean(k => k.out.pct) };
  out.vans = Object.fromEntries(
    ['handoff', 'out', 'onTime', 'fill', 'late', 'planned'].map(f => [f, mean(k => k.vans[f])]),
  );
  return out;
}

export const compareSetups = (days, cfg) => [
  ...Object.entries(SETUPS).map(([key, s]) => ({
    key,
    name: s.name,
    k: average(days, { ...cfg, ...setupFor(key, perDay(days)) }),
  })),
  { key: 'yours', name: 'Your set-up', k: average(days, cfg) },
];

// Driverless share from 0 to 100% for the two ways a driverless truck can hand over its trailer.
export function sweepShare(days, cfg, step = 10) {
  const shares = Array.from({ length: Math.floor(100 / step) + 1 }, (_, i) => i * step);
  return {
    shares,
    drop: shares.map(share => average(days, { ...cfg, share, avMode: 'drop' })),
    door: shares.map(share => average(days, { ...cfg, share, avMode: 'door' })),
  };
}
