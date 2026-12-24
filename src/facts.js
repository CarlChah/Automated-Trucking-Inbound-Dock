// What a file with real times says by itself, before anything is simulated: how long trucks stay, when they wait,
// how many are there at once, and which carriers are held more often than the hours they come at explain.
import { staffedSite } from './case.js';
import { ROW_HEAD, rowsOf } from './match.js';
import { rng, sampleDay } from './schedule.js';
import { clock } from './time.js';

export const BLOCK = 2, // hours in one cell of the map
  FEW = 5, // fewer trucks than this say nothing about a cell
  SLACK = 30; // minutes from the booking that still count as on time
const SURE = 2.58, // 99% certainty, because many carriers are looked at
  ENOUGH = 20; // trucks of a carrier before it is judged
const sum = a => a.reduce((x, y) => x + y, 0);
const share = list => (list.length ? (100 * list.filter(v => v.held).length) / list.length : null);
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
const by = (list, key) => {
  const groups = new Map();
  for (const v of list) {
    const k = key(v);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(v);
  }
  return groups;
};

// Every truck with real times. at: minutes after midnight when it came. off: minutes after its booking
function visitsOf(days, free) {
  return days.flatMap((d, i) =>
    d.trucks
      .filter(t => t.fixedStay != null)
      .map(t => ({
        day: i,
        weekday: d.date ? (new Date(d.date).getUTCDay() + 6) % 7 : null, // Monday is 0
        at: (((t.appt + (t.fixedOffset ?? 0)) % 1440) + 1440) % 1440,
        off: t.fixedOffset ?? 0,
        stay: t.fixedStay,
        over: Math.max(0, t.fixedStay - free),
        owed: Math.max(0, t.fixedStay + Math.min(0, t.fixedOffset ?? 0) - free), // a truck that comes early waits for its booking first
        held: t.fixedStay > free,
        carrier: t.carrier,
      })),
  );
}

// The hours that hold at least half of the time past free time, and the fewest trucks. null when the waiting is spread over the day
function window(visits) {
  const all = sum(visits.map(v => v.over)),
    hours = Array.from({ length: 24 }, (_, h) => visits.filter(v => Math.floor(v.at / 60) === h)),
    over = hours.map(list => sum(list.map(v => v.over)) / all),
    trucks = hours.map(list => list.length / visits.length);
  let best = null;
  for (let from = 0; all && from < 24; from++)
    for (let to = from + 1; to <= 24; to++) {
      const o = sum(over.slice(from, to)),
        n = sum(trucks.slice(from, to));
      if (o >= 0.5 && (!best || n < best.trucks)) best = { from, to, over: o, trucks: n };
    }
  return best && best.over >= 1.4 * best.trucks ? best : null;
}

// Each carrier next to the other trucks that came at the same hours: a carrier that always comes at ten waits longer for that alone.
function carriersOf(visits) {
  const block = v => Math.floor(v.at / 60 / BLOCK);
  return [...by(visits, v => v.carrier)]
    .map(([name, own]) => {
      const others = visits.filter(v => v.carrier !== name),
        at = by(others, block);
      let expected = 0,
        varies = 0;
      for (const [b, list] of by(own, block)) {
        const like = at.get(b)?.length >= FEW ? at.get(b) : others,
          p = (like.filter(v => v.held).length + 0.5) / (like.length + 1),
          n = list.length;
        expected += n * p;
        varies += n * p * (1 - p) * (1 + n / (like.length + 1));
      }
      const held = own.filter(v => v.held).length,
        far = (held - expected) / Math.sqrt(varies),
        judged = own.length >= ENOUGH && others.length >= ENOUGH && Math.abs(held - expected) >= 0.05 * own.length;
      return {
        name,
        trucks: own.length,
        median: quantile(
          own.map(v => v.stay).sort((a, b) => a - b),
          0.5,
        ),
        held: share(own),
        expected: others.length ? (100 * expected) / own.length : null,
        over: sum(own.map(v => v.over)) / 60,
        onTime: (100 * own.filter(v => Math.abs(v.off) <= SLACK).length) / own.length,
        verdict: judged && far > SURE ? 'slow' : judged && far < -SURE ? 'fast' : null,
      };
    })
    .sort((a, b) => b.over - a.over || b.trucks - a.trucks);
}

// Trucks on site at each half hour: on an average day, and the most on any day.
function presence(visits, days) {
  const each = days.map(() => Array(48).fill(0)),
    next = i => (days[i + 1]?.date && Date.parse(days[i + 1].date) - Date.parse(days[i].date) === 864e5 ? i + 1 : null);
  for (const v of visits)
    for (let s = Math.ceil((v.at - 15) / 30); s * 30 + 15 < v.at + v.stay; s++) {
      const day = s < 48 ? v.day : next(v.day); // the night after belongs to the next day
      if (day != null) each[day][s % 48]++;
    }
  const at = f => Array.from({ length: 48 }, (_, s) => f(each.map(d => d[s])));
  return { usual: at(a => sum(a) / days.length), most: at(a => Math.max(...a)) };
}

// Every truck that stayed too long, to hold next to what its carrier bills. The clock starts when it comes, or at its booking when it comes early.
export function bills(days, { free, rate }) {
  return days
    .flatMap(d =>
      d.trucks
        .filter(t => t.fixedStay > free)
        .map(t => {
          const off = t.fixedOffset ?? 0,
            past = Math.max(0, t.fixedStay + Math.min(0, off) - free);
          return {
            ...{ carrier: t.carrier ?? '', truck: t.id ?? '', date: d.date ?? '', booked: t.appt, came: t.appt + off },
            ...{ left: t.appt + off + t.fixedStay, stay: t.fixedStay, past, dollars: (past / 60) * rate },
            why: off < 0 ? 'early' : off > SLACK ? 'late' : '',
          };
        }),
    )
    .sort((a, b) => a.carrier.localeCompare(b.carrier) || a.date.localeCompare(b.date) || a.booked - b.booked);
}

// days: with real times. free: minutes on site before a truck counts as held. rate: dollars for each hour after that
export function facts(days, { free, rate }) {
  const visits = visitsOf(days, free);
  if (!visits.length) return null;
  const stays = visits.map(v => v.stay).sort((a, b) => a - b),
    hours = sum(visits.map(v => v.over)) / 60 / days.length,
    blocks = visits.map(v => Math.floor(v.at / 60 / BLOCK)),
    cols = Array.from({ length: Math.max(...blocks) - Math.min(...blocks) + 1 }, (_, i) => Math.min(...blocks) + i),
    cells = list => cols.map(b => list.filter(v => Math.floor(v.at / 60 / BLOCK) === b)).map(c => ({ n: c.length, held: share(c) })), // prettier-ignore
    weekdays = [...by(visits, v => v.weekday)]
      .filter(([d]) => d != null)
      .sort((a, b) => a[0] - b[0])
      .map(([weekday, list]) => ({ weekday, cells: cells(list) })),
    seen = weekdays.flatMap(r => r.cells.map(c => c.n)).filter(Boolean),
    thin = seen.filter(n => n < FEW).length > seen.length / 3, // then all days go in one row
    booked = days.some(d => d.trucks.some(t => t.fixedOffset)),
    group = f => {
      const list = visits.filter(f);
      return { trucks: list.length, share: (100 * list.length) / visits.length, held: share(list) };
    };
  return {
    days: days.length,
    trucks: visits.length,
    free,
    rate,
    median: quantile(stays, 0.5),
    slow: quantile(stays, 0.9),
    held: share(visits),
    hours, // past free time, all trucks of a day
    cost: hours * rate, // a day
    when: window(visits),
    map: {
      from: cols.map(b => b * BLOCK),
      rows: weekdays.length > 1 && !thin ? weekdays : [{ weekday: null, cells: cells(visits) }],
    },
    site: presence(visits, days),
    carriers: carriersOf(visits),
    // dollars a day: what the wait costs when the clock starts at the booking, and the part of it that comes from late trucks
    bill: booked
      ? {
          owed: ((sum(visits.map(v => v.owed)) / 60) * rate) / days.length,
          late: ((sum(visits.filter(v => v.off > SLACK).map(v => v.owed)) / 60) * rate) / days.length,
        }
      : null,
    booked: booked
      ? {
          early: group(v => v.off < -SLACK),
          onTime: group(v => Math.abs(v.off) <= SLACK),
          late: group(v => v.off > SLACK),
        }
      : null,
  };
}

// Four weeks at a made-up site with a busy morning and one carrier whose papers are never ready.
export const SLOW = 'Eastgate Cartage';
export function sampleMonth(cfg) {
  const R = rng(31),
    days = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2026, 9, 5 + i)))
      .filter(d => d.getUTCDay() % 6)
      .map((d, i) => ({
        date: d.toISOString().slice(0, 10),
        base: sampleDay(300 + i, 34 + Math.round((R() - 0.5) * 8), 'morning'),
        seed: 300 + i,
      })),
    site = { ...staffedSite(cfg, days.slice(0, 3)), share: 0, crews: 5, rate: 26, gateManual: 6, doors: 7 },
    left = ROW_HEAD.indexOf('Departure'),
    rows = rowsOf(days, site, R).map(r => {
      if (r[1] !== SLOW) return r;
      const [h, m] = r[left].split(':').map(Number);
      return r.map((v, i) => (i === left ? clock((h * 60 + m + 20 + Math.round(R() * 50)) % 1440) : v));
    });
  return { name: 'sample-month.csv', madeUp: true, headers: ROW_HEAD, rows, line: 2 };
}
