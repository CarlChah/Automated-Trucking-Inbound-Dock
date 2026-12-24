// Does the model behave like the real site? For a file that says when each truck came and left: finds the crews, the speed
// and the gate time that give the same times on site, then checks them on days that were not used to find them.
import { staffedSite } from './case.js';
import { RANGES } from './config.js';
import { across } from './data.js';
import { buildDay } from './score.js';
import { ROUTES, rng, sampleDay } from './schedule.js';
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

// When the building works, from the times trucks left it: one shift, or the ones that it could be.
function shiftsOf(trucks) {
  const outs = trucks.map(t => (t.appt + (t.fixedOffset ?? 0) + t.fixedStay + 2880) % 1440),
    first = quantile(sorted(outs), 0.02),
    [low, high] = RANGES.shiftStart,
    // the start that lets this share of the trucks leave during the shift
    from = (shiftHours, part) =>
      Array.from({ length: high - low + 1 }, (_, i) => low + i)
        .filter(s => outs.filter(m => m >= s * 60 && m <= (s + shiftHours) * 60 + 30).length >= part * outs.length)
        .sort((a, b) => Math.abs(a * 60 - (first - 60)) - Math.abs(b * 60 - (first - 60)))[0];
  for (const shiftHours of [8, 16]) {
    const shiftStart = from(shiftHours, 0.97);
    if (shiftStart != null) return [{ shiftStart, shiftHours }];
  }
  const late = from(16, 0.85); // two shifts that often work overtime
  return [{ shiftStart: 6, shiftHours: 24 }, ...(late == null ? [] : [{ shiftStart: late, shiftHours: 16 }])];
}

// How long the trucks of these days are on this site. days: [{ base, seed }]
const stays = (days, cfg) =>
  days.map(d => {
    const sim = new DockSim(buildDay(d.base, cfg, d.seed), { ...cfg, quick: true }).finish();
    return new Map(
      sim.scored.filter(u => u.tl.out != null && u.tl.arrive != null).map(u => [u.id, u.tl.out - u.tl.arrive]),
    );
  });

// What is compared: the average, the share of held trucks, the spread, and the averages of light and heavy loads and of early and late trucks.
const shape = (list, at, free) => {
  const all = sorted(list.map(at)),
    half = (key, high) => {
      const mid = quantile(sorted(list.map(key)), 0.5);
      return mean(list.filter(t => (high ? key(t) > mid : key(t) <= mid)).map(at));
    },
    hour = t => t.appt + (t.fixedOffset ?? 0);
  return [
    mean(all),
    (all.filter(v => v > free).length / all.length) * mean(list.map(t => t.fixedStay)), // counts as much as the others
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
    real = shape(pairs, t => t.fixedStay, cfg.free),
    model = shape(pairs, t => t.model, cfg.free);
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
  const learn = across(
      all.filter((_, i) => i % 2 === 0),
      6,
    ),
    check =
      all.length > 1
        ? across(
            all.filter((_, i) => i % 2),
            6,
          )
        : learn,
    trucks = timed(days),
    knownModes = trucks.every(t => t.fixedMode != null);
  const plain = staffedSite(cfg, learn), // it has as many sorters as the freight needs: no truck waits for them, so the file cannot say
    shifts = shiftsOf(trucks),
    start = { ...plain, share: 0, ...shifts[0] },
    few = across(learn, 3), // to look around quickly
    seen = new Map();
  let steps = 0;
  const look = async (set, on = few) => {
    const id = JSON.stringify([on.length, Object.entries(set).sort()]);
    if (!seen.has(id)) {
      const site = { ...start, ...set },
        // the gate hardly shows in the times, so it only moves away from the usual one for a clearly better fit
        // and of two teams that fit the same, the smaller one is taken
        usual = 0.004 * Math.abs(site.gateManual - start.gateManual) + 0.006 * site.crews + 0.004 * site.lifts;
      seen.set(id, { set, off: compare(on, site).off + usual });
      if (onStep(1 - Math.exp(-++steps / 110)) === false) throw STOP;
      await pause();
    }
    return seen.get(id);
  };
  const load = mean(learn.map(d => d.base.reduce((a, t) => a + t.pallets, 0))),
    set0 = { gateManual: start.gateManual, ...(knownModes ? {} : { dropShare: start.dropShare }) };
  // too few forklifts look like slow crews, so both are tried together
  let best = await look({ ...set0, crews: start.crews, rate: start.rate, lifts: plain.lifts });
  for (let crews = 1; crews <= RANGES.crews[1]; crews++)
    for (const rate of [18, 24, 32, 42, 54]) {
      const spare = (crews * rate * start.shiftHours) / load;
      if (spare < 0.8 || spare > 7) continue; // cannot do the work, or would hardly have any
      for (const lifts of [plain.lifts, plain.lifts + 1, plain.lifts - 1]) {
        if (lifts < 1) continue;
        const r = await look({ ...set0, crews, rate, lifts });
        if (r.off < best.off) best = r;
      }
    }
  // smaller and smaller changes around the best one
  const by = { crews: [1], lifts: [1], rate: [6, 2], gateManual: [3, 1, 0.5], dropShare: [20, 10, 5] },
    people = ['crews', 'lifts'];
  const refine = async (from, on, rounds) => {
    let best = from;
    for (let moved = true, round = 0; moved && round < rounds; round++) {
      moved = false;
      for (const key of Object.keys(by).filter(k => k in best.set))
        for (const size of by[key])
          for (const d of [size, -size]) {
            const v = clamp(key, best.set[key] + d);
            if (v === best.set[key] || (people.includes(key) && v < 1)) continue;
            const tries = [{ ...best.set, [key]: v }];
            // fewer people who work faster can look the same, so both are changed together too
            if (key === 'crews')
              tries.push({
                ...tries[0],
                rate: clamp('rate', Math.round((best.set.rate * best.set.crews) / v / 2) * 2),
              });
            for (const t of tries) {
              const r = await look(t, on);
              if (r.off < best.off - 1e-4) {
                best = r;
                moved = true;
              }
            }
          }
    }
    return best;
  };
  best = await refine(best, few, 12);
  for (const shift of shifts.slice(1)) {
    const r = await look({ ...best.set, ...shift });
    if (r.off < best.off - 0.01) best = await refine(r, few, 6);
  }
  if (learn.length > few.length) best = await refine(await look(best.set, learn), learn, 4);
  const { lifts, ...found } = best.set,
    site = { ...start, ...best.set },
    { pairs, off } = compare(check, site),
    order = sameOrder(pairs),
    real = pairs.map(t => t.fixedStay),
    model = pairs.map(t => t.model),
    says = [real, model].map(all => summary(all, cfg.free)),
    apart = Math.abs(says[0].held - says[1].held), // percent points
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
    fit: off >= 0.25 || apart > 25 ? 'poor' : off >= 0.12 || apart > 12 || order < SAME ? 'rough' : 'good',
    real: says[0],
    model: says[1],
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
          ROUTES[u.carrier]?.from ?? '',
          String(ROUTES[u.carrier]?.miles ?? ''),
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
  'From',
  'Miles',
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
