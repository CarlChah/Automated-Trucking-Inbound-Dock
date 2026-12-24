// Does the model behave like the real site? For a file that says when each truck came and left: finds the crews, the speed
// and the gate time that give the same times on site, then checks them on days that were not used to find them.
import { staffedSite } from './case.js';
import { RANGES } from './config.js';
import { buildDay } from './score.js';
import { rng, sampleDay } from './schedule.js';
import { DockSim } from './sim.js';
import { clock } from './time.js';

export const SAME = 0.35; // below this, the model does not know which trucks take long
const MIN_TRUCKS = 12,
  QUANTILES = [0.1, 0.25, 0.5, 0.75, 0.9];
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const sorted = a => [...a].sort((x, y) => x - y);
const quantile = (list, q) => {
  const i = (list.length - 1) * q,
    k = Math.floor(i);
  return list[k] + ((list[k + 1] ?? list[k]) - list[k]) * (i - k);
};
const clamp = (key, v) => Math.min(RANGES[key][1], Math.max(RANGES[key][0], v));

// Trucks whose real time on site is known, in minutes.
export const timed = days => days.flatMap(d => d.trucks).filter(t => t.fixedStay != null);
export const canMatch = days => timed(days).length >= MIN_TRUCKS;

// People a file says nothing about, because the trucks are gone before their work shows.
export const UNSEEN = ['lifts', 'sorters'];

// When the building works, from the times trucks left it.
function shiftOf(trucks) {
  const outs = trucks.map(t => (t.appt + (t.fixedOffset ?? 0) + t.fixedStay + 2880) % 1440),
    first = quantile(sorted(outs), 0.02);
  for (const shiftHours of [8, 16]) {
    const [low, high] = RANGES.shiftStart,
      starts = Array.from({ length: high - low + 1 }, (_, i) => low + i)
        .map(s => ({ s, in: outs.filter(m => m >= s * 60 && m <= (s + shiftHours) * 60 + 30).length / outs.length }))
        .filter(x => x.in >= 0.97)
        .sort((a, b) => Math.abs(a.s * 60 - (first - 60)) - Math.abs(b.s * 60 - (first - 60)));
    if (starts.length) return { shiftStart: starts[0].s, shiftHours };
  }
  return { shiftStart: 6, shiftHours: 24 };
}

// How long the trucks of these days are on this site. days: [{ base, seed }]
const stays = (days, cfg) =>
  days.map(d => {
    const sim = new DockSim(buildDay(d.base, cfg, d.seed), { ...cfg, quick: true }).finish();
    return new Map(
      sim.scored.filter(u => u.tl.out != null && u.tl.arrive != null).map(u => [u.id, u.tl.out - u.tl.arrive]),
    );
  });

// What is compared: the average, the spread, and the averages of light and heavy loads and of early and late trucks.
const shape = (list, at) => {
  const all = sorted(list.map(at)),
    half = (key, high) => {
      const mid = quantile(sorted(list.map(key)), 0.5);
      return mean(list.filter(t => (high ? key(t) > mid : key(t) <= mid)).map(at));
    },
    hour = t => t.appt + (t.fixedOffset ?? 0);
  return [
    mean(all),
    ...QUANTILES.map(q => quantile(all, q)),
    ...[t => t.pallets, hour].flatMap(key => [half(key, false), half(key, true)]),
  ];
};
const summary = (all, free) => ({
  mean: mean(all),
  p90: quantile(sorted(all), 0.9),
  held: (100 * all.filter(v => v > free).length) / all.length,
});

// Real and modelled times of the same trucks, and how far apart they are as a part of the average.
function compare(days, cfg) {
  const pairs = stays(days, cfg).flatMap((m, i) =>
      days[i].base.filter(t => t.fixedStay != null && m.has(t.id)).map(t => ({ ...t, model: m.get(t.id) })),
    ),
    real = shape(pairs, t => t.fixedStay),
    model = shape(pairs, t => t.model);
  return { pairs, off: mean(real.map((v, i) => Math.abs(v - model[i]))) / Math.max(1, real[0]) };
}

// Do the trucks that took long at the real site also take long in the model? 1: in the same order. 0: no connection.
function sameOrder(pairs) {
  const ranks = at => {
      const order = pairs.map((p, i) => i).sort((a, b) => at(pairs[a]) - at(pairs[b])),
        out = [];
      order.forEach((i, r) => (out[i] = r));
      return out;
    },
    a = ranks(p => p.fixedStay),
    b = ranks(p => p.model),
    mid = (pairs.length - 1) / 2,
    both = a.reduce((s, v, i) => s + (v - mid) * (b[i] - mid), 0),
    all = a.reduce((s, v) => s + (v - mid) ** 2, 0);
  return all ? both / all : 0;
}

const STOP = Symbol('stop');
export const matchSite = (...args) =>
  search(...args).catch(e => {
    if (e === STOP) return null;
    throw e;
  });

// days: what buildDays found. → the site as it is today, and how well the model fits it. null when there is too little to go by, or when onStep says to stop.
async function search(days, cfg, { onStep = () => {}, pause = async () => {} } = {}) {
  const good = days.filter(d => timed([d]).length >= 4),
    all = (good.length ? good : days).map((d, i) => ({ base: d.trucks, seed: 2026 + i }));
  if (!canMatch(days)) return null;
  // days that are spread over the file, in turn used to find the site and to check it
  const spread = (list, n) =>
      list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / n)]),
    learn = spread(
      all.filter((_, i) => i % 2 === 0),
      3,
    ),
    check =
      all.length > 1
        ? spread(
            all.filter((_, i) => i % 2),
            5,
          )
        : learn,
    trucks = timed(days),
    knownModes = trucks.every(t => t.fixedMode != null);
  const plain = staffedSite(cfg, learn),
    ample = key => clamp(key, Math.ceil(plain[key] * 1.5) + 1),
    // more than enough people behind the crews, so that they do not hide how fast the crews are
    start = { ...plain, lifts: ample('lifts'), sorters: ample('sorters'), share: 0, ...shiftOf(trucks) },
    seen = new Map();
  let steps = 0;
  const look = async set => {
    const site = { ...start, ...set },
      id = JSON.stringify(set);
    if (!seen.has(id)) {
      // the gate hardly shows in the times, so it only moves away from the usual one for a clearly better fit
      // and of two teams that fit the same, the smaller one is taken
      const usual = 0.004 * Math.abs((set.gateManual ?? start.gateManual) - start.gateManual) + 0.006 * site.crews;
      seen.set(id, { set, off: compare(learn, site).off + usual });
      if (onStep(1 - Math.exp(-++steps / 55)) === false) throw STOP;
      await pause();
    }
    return seen.get(id);
  };
  const load = mean(learn.map(d => d.base.reduce((a, t) => a + t.pallets, 0))),
    set0 = { gateManual: start.gateManual, ...(knownModes ? {} : { dropShare: start.dropShare }) };
  let best = null;
  for (let crews = 1; crews <= RANGES.crews[1]; crews++)
    for (const rate of [12, 18, 24, 32, 42, 54]) {
      const spare = (crews * rate * start.shiftHours) / load;
      if (spare < 0.8 || spare > 9) continue; // cannot do the work, or would hardly have any
      const r = await look({ ...set0, crews, rate });
      if (!best || r.off < best.off) best = r;
    }
  best ??= await look({ ...set0, crews: start.crews, rate: start.rate });
  // smaller and smaller changes around the best one
  const by = { crews: [1], rate: [6, 2], gateManual: [3, 1, 0.5], dropShare: [20, 10, 5] };
  for (let moved = true, round = 0; moved && round < 12; round++) {
    moved = false;
    for (const key of Object.keys(best.set))
      for (const size of by[key])
        for (const d of [size, -size]) {
          const v = clamp(key, best.set[key] + d);
          if (v === best.set[key] || (key === 'crews' && v < 1)) continue;
          const tries = [{ ...best.set, [key]: v }];
          // fewer people who work faster can look the same, so both are changed together too
          if (key === 'crews')
            tries.push({ ...tries[0], rate: clamp('rate', Math.round((best.set.rate * best.set.crews) / v / 2) * 2) });
          for (const t of tries) {
            const r = await look(t);
            if (r.off < best.off - 1e-4) {
              best = r;
              moved = true;
            }
          }
        }
  }
  // no more forklift drivers and sorters than these times need
  for (const key of UNSEEN)
    for (let n = start[key] - 1; n >= 1; n--) {
      const r = await look({ ...best.set, [key]: n });
      if (r.off > best.off + 0.004) break;
      best = { ...r, off: Math.min(r.off, best.off) };
    }
  const { lifts = start.lifts, sorters = start.sorters, ...found } = best.set,
    site = { ...start, ...found, lifts, sorters },
    { pairs, off } = compare(check, site),
    order = sameOrder(pairs),
    real = pairs.map(t => t.fixedStay),
    model = pairs.map(t => t.model),
    top = Math.max(...[real, model].map(v => quantile(sorted(v), 0.95))),
    step = [10, 15, 30, 60, 120].find(s => top / s <= 11) ?? 240,
    last = Math.floor(top / step) + 1, // what is even longer goes in the last pair
    bins = list => {
      const out = Array.from({ length: last + 1 }, () => 0);
      for (const v of list) out[Math.min(last, Math.floor(v / step))] += 100 / list.length;
      return out;
    };
  return {
    site,
    found: { ...found, shiftStart: site.shiftStart, shiftHours: site.shiftHours },
    n: pairs.length,
    days: check.length,
    apart: all.length > 1, // checked on other days than those it was found on
    off,
    order,
    modes: knownModes, // the file says which trailers were dropped
    fit: off >= 0.25 ? 'poor' : off >= 0.12 || order < SAME ? 'rough' : 'good',
    real: summary(real, cfg.free),
    model: summary(model, cfg.free),
    chart: { step, real: bins(real), model: bins(model) },
  };
}

/* ---------- made-up files ---------- */
// The trucks of a made-up day, with the time each one leaves this site.
export const withTimes = (trucks, cfg) => {
  const sim = new DockSim(trucks, { ...cfg, quick: true }).finish(),
    left = new Map(sim.scored.map(u => [u.id, u.tl.out]));
  return trucks.map(t => ({ ...t, left: left.get(t.id) }));
};

// Rows of a receiving file for these days. The times come from the model of this site, with everyday noise on top.
export const rowsOf = (days, site, R) =>
  days.flatMap(d =>
    withTimes(buildDay(d.base, site, d.seed), site)
      .filter(u => u.left != null)
      .map(u => {
        const stay = Math.max(8, (u.left - u.arrive) * (0.9 + R() * 0.2) + (R() - 0.5) * 8);
        return [
          `${d.date.slice(-2)}-${u.id.slice(3)}`,
          u.carrier,
          d.date,
          clock(u.appt),
          clock((Math.round(u.arrive) + 1440) % 1440),
          clock((Math.round(u.arrive + stay) + 1440) % 1440),
          String(u.pallets),
          { dry: 'dry', reefer: 'refrigerated', floor: 'floor-loaded' }[u.type],
          u.mode,
        ];
      }),
  );
export const ROW_HEAD = [
  'Truck or load ID',
  'Carrier',
  'Date',
  'Appointment',
  'Actual arrival',
  'Departure',
  'Pallets',
  'Trailer type',
  'Live or drop',
];

// One week at a site with four crews, a slow gate and a busy morning.
export function sampleWeek(cfg) {
  const R = rng(404),
    days = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'].map((date, i) => ({
      date,
      base: sampleDay(700 + i, 31 + Math.round(R() * 7), i === 3 ? 'twin' : 'morning'),
      seed: 700 + i,
    })),
    site = {
      ...staffedSite(cfg, days),
      share: 0,
      crews: 4,
      rate: 26,
      gateManual: 8,
      doors: 6,
      shiftStart: 6,
      shiftHours: 16,
    };
  return { name: 'sample-week.csv', madeUp: true, headers: ROW_HEAD, rows: rowsOf(days, site, R), line: 2 };
}
