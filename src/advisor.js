// Finds a better dock: which single change helps most, and the cheapest set-up that meets the targets.
import { RANGES } from './config.js';
import { average } from './score.js';

export const TARGETS = { turn: 120, held: 10, empty: 240 };   // min on site, % of trucks held past free time, min until a trailer is empty

// What may change. `step` gives the next setting up and down; a switch has only one other setting.
export const LEVERS = {
  crews: { name: 'Crews', step: [1, -1] },
  shiftHours: { name: 'Shift length', step: [8, -8] },
  lifts: { name: 'Forklift drivers', step: [1, -1] },
  robots: { name: 'Pallet robots', step: [1, -1] },
  caseRobots: { name: 'Case robots', step: [1, -1] },
  carts: { name: 'Put-away carts', step: [2, -2] },
  yardTractors: { name: 'Yard tractors', step: [1, -1] },
  autoYard: { name: 'Self-driving yard' },
  autoGate: { name: 'Automated gate' },
  level: { name: 'Booking times' },
  doors: { name: 'Doors', step: [1, -1] },
  stalls: { name: 'Yard stalls', step: [2, -2] },
};
const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
const NOUNS = { crews: 'crew', lifts: 'forklift driver', robots: 'pallet robot', caseRobots: 'case robot', carts: 'put-away cart', yardTractors: 'yard tractor', doors: 'door', stalls: 'yard stall' };

export function describe(key, from, to) {
  if (key === 'autoYard') return to ? 'Let the yard tractors drive themselves' : 'Go back to yard drivers';
  if (key === 'autoGate') return to ? 'Automate the gate' : 'Go back to a staffed gate';
  if (key === 'level') return to ? 'Spread the bookings evenly over the day' : 'Let carriers pick their own times';
  if (key === 'shiftHours') return `Staff the dock ${to} hours a day, not ${from}`;
  return `${to > from ? 'Go up' : 'Go down'} to ${plural(to, NOUNS[key])} from ${from}`;
}
export const changes = (from, to) => Object.keys(LEVERS).filter(k => from[k] !== to[k]).map(k => ({ key: k, from: from[k], to: to[k], text: describe(k, from[k], to[k]) }));

function neighbours(cfg, allowed) {
  const out = [];
  for (const key of allowed) {
    const { step } = LEVERS[key];
    if (!step) { out.push([key, !cfg[key]]); continue; }
    const [lo, hi] = RANGES[key];
    for (const d of step) { const v = Math.min(hi, Math.max(lo, cfg[key] + d)); if (v !== cfg[key]) out.push([key, v]); }
  }
  return out.map(([key, value]) => ({ key, value, cfg: { ...cfg, [key]: value } }));
}

// How far a day is from its targets: 0 when all are met.
export function miss(k, targets) {
  const over = (v, target) => (v == null ? 0 : Math.max(0, v / target - 1));
  return (k.finished ? 0 : 50) + over(k.all.turn, targets.turn) + over(k.toEmpty, targets.empty) + Math.max(0, (k.all.heldPct ?? 0) - targets.held) / 20;
}
const better = (a, b) => (Math.abs(a.miss - b.miss) > 0.002 ? a.miss < b.miss : a.k.cost < b.k.cost - 1);

export function rate(days, cfg, targets) {
  const k = average(days, cfg);
  return { cfg, k, miss: miss(k, targets) };
}

// The best single changes from where the dock is now.
export function nextMoves(days, cfg, targets = TARGETS, allowed = Object.keys(LEVERS), count = 3) {
  const now = rate(days, cfg, targets);
  const list = neighbours(cfg, allowed).map(n => ({ ...n, ...rate(days, n.cfg, targets), text: describe(n.key, cfg[n.key], n.value) }));
  return { now, moves: list.filter(x => better(x, now)).sort((a, b) => (better(a, b) ? -1 : 1)).slice(0, count) };
}

// Steps to the best neighbour until nothing improves, from a few different starts.
// `pause` lets the page stay responsive. `onStep` returns false to stop early.
export async function findBest(days, cfg, { targets = TARGETS, allowed = Object.keys(LEVERS), onStep = () => true, pause = async () => {} } = {}) {
  const seen = new Map(), id = c => Object.keys(LEVERS).map(k => c[k]).join('|');
  let tried = 0;
  const test = async c => {
    const key = id(c);
    if (!seen.has(key)) { seen.set(key, rate(days, c, targets)); tried++; await pause(); }
    return seen.get(key);
  };
  const only = set => Object.fromEntries(Object.entries(set).filter(([k]) => allowed.includes(k)));
  const starts = [
    cfg,
    { ...cfg, ...only({ autoYard: true, autoGate: true }) },
    { ...cfg, ...only({ autoYard: true, autoGate: true, robots: 3, carts: 6, crews: 2, lifts: 2 }) },
    { ...cfg, ...only({ crews: 6, lifts: 4, yardTractors: 2, doors: 10 }) },
  ];
  const now = await test(cfg);
  let best = now;
  for (const [i, start] of starts.entries()) {
    let here = await test(start);
    for (let round = 0; round < 24; round++) {
      let next = here;
      for (const n of neighbours(here.cfg, allowed)) {
        const r = await test(n.cfg);
        if (better(r, next)) next = r;
        if (onStep({ tried, start: i, starts: starts.length }) === false) return { now, best, tried, stopped: true, met: best.miss < 0.002, changes: changes(cfg, best.cfg) };
      }
      if (next === here) break;
      here = next;
    }
    if (better(here, best)) best = here;
  }
  return { now, best, tried, met: best.miss < 0.002, changes: changes(cfg, best.cfg) };
}

// Settings that cannot work, in words. Shown before the day starts.
export function problems(cfg, base) {
  const out = [], open = base.some(t => !t.fixedType);
  const loose = base.some(t => t.fixedType === 'floor') || (open && cfg.floor > 0);
  const pallets = base.some(t => t.fixedType && t.fixedType !== 'floor') || (open && (cfg.floor < 100 || cfg.reefer > 0));
  if (loose && !cfg.crews && !cfg.caseRobots) out.push('Nobody can unload the floor-loaded trailers. Add a crew or a case robot.');
  if (pallets && !cfg.crews && !cfg.robots) out.push('Nobody can unload the pallets. Add a crew or a pallet robot.');
  if (!cfg.lifts && !cfg.carts) out.push('Nobody puts pallets away, so the floor will fill up. Add a forklift driver or a cart.');
  return out;
}
