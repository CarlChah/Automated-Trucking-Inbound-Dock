// Did a change at the site work? Compares the days since it with the days before it, takes out what more or fewer trucks did,
// and says if the rest could be chance. It also says how long a trial has to run before it can tell.
import { staffedSite } from './case.js';
import { ROW_HEAD, rowsOf } from './match.js';
import { resizeDay, rng, sampleDay } from './schedule.js';
import { runDay } from './score.js';

export const MIN_DAYS = 5; // on each side
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const POWER = 1.96 + 0.84; // 95% sure, and it is seen in 8 of 10 trials

// How many standard errors 95% certainty takes, with so many degrees of freedom. Good to 0.01 from four on.
export const sure = df => {
  const z = 1.959964;
  return (
    z +
    (z ** 3 + z) / (4 * df) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2) +
    (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3)
  );
};

// One line for each day with a date and real times. free: minutes on site before a truck counts as held
export const daily = (days, free) =>
  days
    .map(d => {
      const stays = d.trucks.map(t => t.fixedStay).filter(v => v != null);
      return {
        date: d.date,
        trucks: d.trucks.length,
        timed: stays.length,
        turn: stays.length ? mean(stays) : null,
        held: stays.length ? (100 * stays.filter(v => v > free).length) / stays.length : null,
        over: stays.length ? mean(stays.map(v => Math.max(0, v - free))) / 60 : null, // hours past free time, for each truck
      };
    })
    .filter(d => d.date && d.timed >= Math.max(3, d.trucks / 2))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

// Least squares for y = a + b·since + c·trucks. → { by: b, se: its standard error, sd: how far days are from the line, df }
function fit(list, key) {
  const usual = mean(list.map(d => d.trucks)),
    within = side => {
      const n = list.filter(d => d.since === side).map(d => d.trucks);
      return n.reduce((a, v) => a + (v - mean(n)) ** 2, 0);
    },
    varied = within(true) + within(false) > 0.25 * list.length, // the same number every day says nothing about more or fewer
    X = list.map(d => [1, d.since ? 1 : 0, ...(varied ? [d.trucks - usual] : [])]),
    p = X[0].length,
    // the matrix XᵀX next to the unit matrix, turned into its inverse
    M = Array.from({ length: p }, (_, i) => [
      ...Array.from({ length: p }, (_, j) => X.reduce((a, r) => a + r[i] * r[j], 0)),
      ...Array.from({ length: p }, (_, j) => +(i === j)),
    ]);
  for (let i = 0; i < p; i++) {
    const top = M.slice(i).reduce((b, r) => (Math.abs(r[i]) > Math.abs(b[i]) ? r : b));
    M.splice(M.indexOf(top), 1);
    M.splice(i, 0, top);
    const by = top[i];
    for (let j = 0; j < 2 * p; j++) top[j] /= by;
    for (const r of M) if (r !== top) for (let f = r[i], j = 0; j < 2 * p; j++) r[j] -= f * top[j];
  }
  const back = M.map(r => r.slice(p)),
    side = back[0].map((_, i) => X.reduce((a, r, k) => a + r[i] * list[k][key], 0)),
    b = back.map(r => r.reduce((a, v, i) => a + v * side[i], 0)),
    df = list.length - p,
    rest = X.reduce((a, r, k) => a + (list[k][key] - r.reduce((x, v, i) => x + v * b[i], 0)) ** 2, 0),
    sd = Math.sqrt(rest / df);
  return { by: b[1], se: sd * Math.sqrt(back[1][1]), sd, df };
}

// How many days it takes on each side to tell a difference of this size from chance.
export const daysFor = (by, sd) =>
  Math.abs(by) < 1e-9 ? Infinity : Math.max(MIN_DAYS, Math.ceil(2 * ((POWER * sd) / by) ** 2));

// list: from daily. from: the date the change started. key: 'held' or 'turn', where less is better. → null with too few days
export function compareTrial(list, from, key) {
  const all = list.map(d => ({ ...d, since: d.date >= from })),
    sides = [all.filter(d => !d.since), all.filter(d => d.since)];
  if (sides.some(x => x.length < MIN_DAYS)) return null;
  const [before, since] = sides.map(x => ({
      days: x.length,
      ...Object.fromEntries(['trucks', 'turn', 'held', 'over'].map(k => [k, mean(x.map(d => d[k]))])),
    })),
    { by, se, sd, df } = fit(all, key),
    room = sure(df) * se,
    [low, high] = [by - room, by + room],
    small = key === 'held' ? 5 : 0.07 * before.turn, // a difference nobody would act on
    need = daysFor(by, sd),
    state =
      high < 0
        ? 'better'
        : low > 0
          ? 'worse'
          : Math.max(-low, high) < small
            ? 'same'
            : need > 120 // half a year of working days
              ? 'faint'
              : 'early';
  return {
    ...{ key, from, before, since, by, low, high, sd, state },
    more: Math.max(1, need - Math.min(before.days, since.days)),
    // the same for what a truck costs: minutes on site, and hours past free time
    each: { turn: fit(all, 'turn').by, over: fit(all, 'over').by },
  };
}

// What the change is worth, with as many trucks as there are now. staff: hours a day [before, since], cost: what was bought; both may be missing.
// f: the figures. A site with its own trucks saves their time, any other the fees for holding them. As long as that could be chance, only staff counts.
export function worth(r, { staff = [], cost }, cfg, f) {
  const sure = ['better', 'worse'].includes(r.state),
    time = sure ? -r.since.trucks * (f.ours ? (r.each.turn / 60) * f.truckHour : r.each.over * cfg.detRate) : 0,
    people = staff[0] > 0 && staff[1] >= 0 ? (staff[0] - staff[1]) * cfg.wage * (1 + cfg.benefits / 100) : null,
    care = cost > 0 ? (cost / (1 + f.extra / 100)) * (f.upkeep / 100) : 0,
    year = (time + (people ?? 0)) * f.days - care;
  return { time, people, year, back: cost > 0 && year > 0 ? cost / year : null };
}

// What to expect from each of these changes, and how long it takes to see it. steps: [{ before: cfg, after: cfg }], at(i) → a day
export async function planTrial(steps, at, free, { days = 24, pause = async () => {} } = {}) {
  const seen = new Map(), // one step starts where the one before it ended
    look = async cfg => {
      const id = JSON.stringify(cfg);
      if (!seen.has(id)) {
        const rows = [];
        for (let i = 0; i < days; i++) {
          const d = at(i),
            run = runDay(d.base, { ...cfg, free }, d.seed);
          rows.push({ trucks: d.base.length, turn: run.all.turn, held: run.all.heldPct, hours: run.laborHours });
          await pause();
        }
        seen.set(id, rows);
      }
      return seen.get(id);
    },
    out = [];
  for (const s of steps) {
    const before = await look(s.before),
      after = await look(s.after),
      both = [before, after].flatMap((rows, i) => rows.map(d => ({ ...d, since: !!i }))),
      of = key => ({ before: mean(before.map(d => d[key])), after: mean(after.map(d => d[key])) });
    out.push({
      ...Object.fromEntries(
        ['turn', 'held'].map(key => {
          const { by, sd } = fit(both, key);
          return [key, { ...of(key), by, need: 2 * daysFor(by, sd) }]; // twice, because real days differ more than modelled ones
        }),
      ),
      hours: of('hours'),
    });
  }
  return out;
}

// Trials on different days, with the everyday ups and downs in the number of trucks. days: the days there are
export const trialDays = (days, seed) => i => {
  const base = days[i % days.length].trucks,
    n = Math.max(1, Math.round(base.length * (0.85 + 0.3 * rng(seed + i)())));
  return { base: resizeDay(base, n, seed + i), seed: seed + i };
};

// Seven weeks at a made-up site. After three of them, two robots took over the work of one crew.
export const TRIAL = { from: '2026-10-26', cost: 460000, staff: [208, 176] };
export function sampleTrial(cfg) {
  const R = rng(9),
    dates = Array.from({ length: 49 }, (_, i) => new Date(Date.UTC(2026, 9, 5 + i)))
      .filter(d => d.getUTCDay() % 6)
      .map(d => d.toISOString().slice(0, 10)),
    days = dates.map((date, i) => ({
      date,
      base: sampleDay(900 + i, (date < TRIAL.from ? 36 : 33) + Math.round((R() - 0.5) * 8), 'morning'),
      seed: 900 + i,
    })),
    site = { ...staffedSite(cfg, days.slice(0, 3)), share: 0, crews: 4, rate: 28, gateManual: 6, doors: 6 },
    after = { ...site, robots: 2, crews: 3 },
    rows = days.flatMap(d => rowsOf([d], d.date < TRIAL.from ? site : after, R));
  return { name: 'sample-trial.csv', madeUp: true, headers: ROW_HEAD, rows, line: 2 };
}
