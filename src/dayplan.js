// One day before it happens: which trucks will probably stay too long, and which few of them to call the evening before.
import { applyMix, drawDay, openHours } from './schedule.js';
import { DAY, RANGES, atOnce, rosterOf, startsAt, wholeShift } from './config.js';
import { DockSim } from './sim.js';

const TRIES = 24, // versions of the day behind every number that is shown
  QUICK = 3, // and behind a first look at an hour
  CLOSER = 6, // before a call is chosen
  WORTH = 50, // $ a call has to save, or nobody makes it
  FAR = 6; // $ for every hour a truck is moved, so that the nearest good hour wins

// A day as it is known the evening before: the bookings, and not when anybody really came.
export const evening = (base, cfg) =>
  applyMix(
    base.map(({ fixedOffset, ...t }) => t),
    { ...cfg, cap: 0, level: false },
  );

const hours = (a, b) => {
  const d = Math.abs(a - b) / 60;
  return Math.min(d, 24 - d);
};
export const free = (t, cfg) =>
  t.driverless && cfg.aroundClock ? Array.from({ length: 24 }, (_, h) => h) : openHours(cfg);

// The same day many times over, with other trucks early, late or in trouble each time.
// moves: Map of truck → new time. → each truck with how often it is held, and an average day
export function tryDay(trucks, cfg, { moves = new Map(), without, from = 0, n = TRIES } = {}) {
  const list = trucks.filter(t => t.id !== without).map(t => (moves.has(t.id) ? { ...t, appt: moves.get(t.id) } : t)),
    per = new Map(list.map(t => [t.id, { t, came: 0, held: 0, stay: 0 }]));
  let cost = 0,
    held = 0;
  for (let i = from; i < from + n; i++) {
    const sim = new DockSim(drawDay(list, cfg, 7919 * (i + 1)), { ...cfg, quick: true }).finish(),
      k = sim.kpis();
    cost += k.cost / n;
    held += k.all.held / n;
    for (const u of sim.scored) {
      const p = per.get(u.id);
      if (!p || u.tl.arrive == null) continue;
      const stay = (u.tl.out ?? sim.t) - u.tl.arrive;
      p.came++;
      p.stay += stay;
      if (stay > sim.freeFor(u) + 1e-6) p.held++;
    }
  }
  return {
    moves,
    cost,
    held,
    // a held truck counts for one more hour than it is late: carriers bill by the hour that has begun
    worth:
      cost +
      cfg.detRate * held +
      FAR * [...moves].reduce((a, [id, at]) => a + hours(at, per.get(id)?.t.appt0 ?? at), 0),
    trucks: [...per.values()].map(p => ({
      ...p.t,
      chance: p.came ? p.held / p.came : 0,
      stay: p.came ? p.stay / p.came : null,
    })),
  };
}

// keep: trucks that cannot move. most: how many calls to look for. → null when it was stopped
export async function askDay(
  base,
  cfg,
  { keep = new Set(), most = 5, onStep = () => true, pause = async () => {} } = {},
) {
  const trucks = evening(base, cfg).map(t => ({ ...t, appt0: t.appt })),
    stop = Symbol('stop'),
    large = trucks.length > 45, // every try takes longer: look at fewer of them
    of = trucks.length / 2 + most * (large ? 40 : 60);
  let done = 0;
  const look = async (moves, { site = cfg, ...o } = {}) => {
    const r = tryDay(trucks, site, { moves, ...o });
    await pause();
    if (onStep({ done: Math.min(done++, of - 1), of }) === false) throw stop;
    return r;
  };
  // the trucks without which the others would wait least, whether they are held themselves or not
  const rank = async (list, moves) => {
    const out = [];
    for (const t of list) out.push({ t, w: (await look(moves, { without: t.id, n: large ? 2 : 4 })).worth });
    return out.sort((a, b) => a.w - b.w).map(x => x.t);
  };
  try {
    const path = [new Map()];
    let here = await look(path[0], { n: CLOSER }),
      list = [];
    const late = here.trucks.filter(t => t.chance > 0.1).map(t => t.appt),
      // a truck that comes after the last one that waits, or long before the first, is in nobody's way
      near = t => t.appt <= Math.max(...late) + 30 && t.appt >= Math.min(...late) - 240;
    const full = here.held > trucks.length / 2; // then a few calls change nothing, and neither does one more crew
    if (!full && late.length && here.held >= 1.5) list = await rank(trucks.filter(t => !keep.has(t.id) && near(t)), path[0]); // prettier-ignore
    while (list.length && path.length <= most) {
      const first = [];
      for (const t of list.slice(0, large ? 3 : 4))
        for (const h of free(t, cfg).filter((_, i) => !large || i % 2 === path.length % 2)) {
          const at = h * 60 + (t.appt % 60);
          if (hours(at, t.appt) < 1 || at >= DAY) continue;
          first.push(await look(new Map(here.moves).set(t.id, at), { n: QUICK }));
        }
      let best = null;
      for (const r of first.sort((a, b) => a.worth - b.worth).slice(0, 5)) {
        const x = await look(r.moves, { n: CLOSER });
        if (x.worth < (best?.worth ?? here.worth - WORTH)) best = x;
      }
      if (!best) break;
      here = best;
      path.push(best.moves);
      list = await rank(list.filter(t => !best.moves.has(t.id)).slice(0, 10), best.moves); // prettier-ignore
    }
    // what each call brings, on versions of the day that were not used to find it
    const steps = [];
    for (const moves of path) steps.push(await look(moves, { from: 100 }));
    let end = 0;
    steps.forEach((s, i) => {
      if (s.worth < steps[end].worth - WORTH * (i - end)) end = i;
    });
    const now = steps[0],
      after = steps[end];
    // the other way out: one more crew for eight hours, at the best hour, and no calls
    let extra = null;
    if (!full && cfg.crews && now.held > 0.5) {
      const crews = rosterOf(cfg) ?? wholeShift(cfg);
      for (let h = 0; h <= (cfg.shiftHours === 24 ? 23 : cfg.shiftHours - 8); h++) {
        const start = (cfg.shiftStart + h) % 24,
          starts = [...crews, start];
        if (atOnce(starts) > RANGES.crews[1]) continue;
        const site = { ...cfg, ...startsAt(cfg, starts) },
          r = await look(path[0], { n: CLOSER, site });
        if (!extra || r.worth < extra.worth) extra = { start, site, worth: r.worth };
      }
      if (extra) {
        const r = await look(path[0], { from: 100, site: extra.site });
        extra = r.held < 0.8 * now.held ? { start: extra.start, held: r.held, costs: r.cost - now.cost } : null;
      }
    }
    return {
      full,
      extra,
      now,
      after,
      calls: [...after.moves].map(([id, to], i) => {
        const [a, b] = [now, after].map(x => x.trucks.find(t => t.id === id));
        return { t: a, from: a.appt0, to, was: a.chance, is: b.chance, held: steps[i + 1].held };
      }),
      saves: now.cost - after.cost,
      tries: TRIES,
    };
  } catch (e) {
    if (e === stop) return null;
    throw e;
  }
}

// The day with nobody early or late and nothing broken: which door each truck gets, and when it is unloaded.
export function sheet(base, cfg, moves = new Map()) {
  const calm = { ...cfg, driverSpread: 0, avSpread: 0, late: 0, assist: 0, qc: 0, noShow: 0, fault: 0, threat: 0 },
    list = evening(base, cfg).map(t => (moves.has(t.id) ? { ...t, appt: moves.get(t.id) } : t)),
    sim = new DockSim(drawDay(list, calm, 1), calm).finish();
  const inside = u => u.dropped ?? u, // a trailer that was dropped goes to a door later than its truck
    busy = Array(24).fill(0);
  for (const d of sim.doors)
    for (let h = 0; h < 24; h++) if (d.visits.some(v => v.t0 < h * 60 + 60 && (v.t1 ?? sim.t) > h * 60)) busy[h]++;
  return {
    busy,
    rows: sim.scored
      .map(u => ({
        id: u.id,
        carrier: u.carrier,
        pallets: u.pallets,
        type: u.type,
        driverless: u.driverless,
        drops: u.mode === 'drop',
        at: u.appt,
        moved: moves.has(u.id),
        door: sim.doors.find(d => d.visits.some(v => v.u === inside(u) || v.u === u))?.id ?? null,
        start: inside(u).tl.start ?? null,
        end: inside(u).tl.unloaded ?? null,
        out: u.tl.out ?? null,
      }))
      .sort((a, b) => a.at - b.at),
  };
}
