// "Which loads first?": the routes the trucks come on, which of them suit a truck without a driver, and in which order to hand them over.
import { CLOSE, TARGETS, miss, weakest } from './advisor.js';
import { workdays } from './data.js';
import { HOURS, trucksNeeded } from './fleet.js';
import { ROUTES } from './schedule.js';
import { average } from './score.js';

export const NEAR = 150, // miles one way. Shorter trips are mostly streets, not highway
  RARE = 3; // loads a week. A route is checked before the first truck drives it alone, and that has to be worth it
const REST = 10, // hours off after 11 at the wheel
  BREAK = { after: 8, hours: 0.5 },
  WEEKS = 50, // in a year
  PAY = 1.028; // $ a mile for a driver with benefits: ATRI, see driverPart in figures.js
const sum = a => a.reduce((x, y) => x + y, 0);
const middle = list => list.toSorted((a, b) => a - b)[list.length >> 1];

// Where a truck comes from. Without that, its carrier stands for the route.
const routeOf = t => t.from || t.carrier || 'Carrier';

// The hours between leaving and arriving, as [kind, hours]: 'drive', and 'rest' when there is a driver.
export function onTheRoad(miles, speed, driver) {
  let left = miles / speed;
  if (!driver) return [['drive', left]];
  const out = [];
  while (left > 0) {
    const part = Math.min(HOURS.drive, left);
    out.push(['drive', part]);
    if (part > BREAK.after) out.push(['rest', BREAK.hours]);
    left -= part;
    if (left > 1e-9) out.push(['rest', REST]);
  }
  return out;
}
const hoursOf = parts => sum(parts.map(p => p[1]));

// Every route in these days, with what is known about it. miles: what the visitor typed in, by name. sample: made-up distances
export function lanesOf(all, { miles = new Map(), sample = false } = {}) {
  const days = workdays(all),
    dates = days.map(d => d.date && Date.parse(d.date) / 864e5).filter(Boolean),
    span = dates.length ? Math.max(...dates) - Math.min(...dates) + 1 : 0,
    week = span >= 7 ? days.length / Math.ceil(span / 7) : 5, // days like these in a week
    routes = new Map();
  for (const [i, d] of days.entries())
    for (const raw of d.trucks) {
      const t = sample ? { ...raw, ...ROUTES[raw.carrier] } : raw,
        name = routeOf(t);
      if (!routes.has(name)) routes.set(name, { name, trucks: [], on: new Set(), carriers: new Map() });
      const r = routes.get(name);
      r.trucks.push(t);
      r.on.add(i);
      r.carriers.set(t.carrier, (r.carriers.get(t.carrier) ?? 0) + 1);
    }
  return [...routes.values()].map(({ name, trucks, on, carriers }) => {
    const far = trucks.map(t => t.miles).filter(v => v > 0),
      times = trucks.map(t => t.appt).sort((a, b) => a - b),
      some = f => Math.round((100 * trucks.filter(f).length) / trucks.length);
    return {
      name,
      carriers: [...carriers].sort((a, b) => b[1] - a[1]).map(x => x[0]).filter(c => c && c !== name && c !== 'Carrier'), // prettier-ignore
      miles: miles.get(name) ?? (far.length ? Math.round(middle(far)) : null),
      perDay: trucks.length / days.length,
      perWeek: (trucks.length / days.length) * week,
      daysOn: (on.size / days.length) * week,
      pallets: sum(trucks.map(t => t.pallets)) / trucks.length,
      cold: some(t => t.fixedType === 'reefer'),
      loose: some(t => t.fixedType === 'floor'),
      driverless: some(t => t.fixedDriverless),
      from: times[Math.floor(times.length * 0.1)],
      to: times[Math.floor(times.length * 0.9)],
    };
  });
}

// What each route means with and without a driver, the ones to start with first. site: { av, driver }, minutes at each end
export function judge(lanes, { speed, usable, site }) {
  return lanes
    .map(l => {
      if (!l.miles) return { ...l, fit: 'ask' };
      const road = { driver: onTheRoad(l.miles, speed, true), av: onTheRoad(l.miles, speed, false) },
        need = kind =>
          trucksNeeded({ loads: l.perDay, miles: l.miles, speed, usable, site: site[kind], driver: kind === 'driver' });
      return {
        ...l,
        road,
        sooner: hoursOf(road.driver) - hoursOf(road.av),
        nights: road.driver.filter(([k, v]) => k === 'rest' && v === REST).length,
        need: { driver: need('driver'), av: need('av') },
        wheel: (l.perWeek * l.miles) / speed, // hours at the wheel a week
        pay: l.perWeek * WEEKS * l.miles * PAY,
        fit: l.miles < NEAR ? 'near' : l.perWeek < RARE ? 'rare' : 'go',
      };
    })
    .sort((a, b) => ORDER[a.fit] - ORDER[b.fit] || (b.wheel ?? b.perWeek) - (a.wheel ?? a.perWeek));
}
const ORDER = { go: 0, ask: 1, rare: 2, near: 3 };

// The routes that can start, added up.
export function together(lanes) {
  const go = lanes.filter(l => l.fit === 'go'),
    loads = sum(go.map(l => l.perWeek));
  return {
    go,
    loads,
    of: sum(lanes.map(l => l.perWeek)),
    sooner: loads ? sum(go.map(l => l.sooner * l.perWeek)) / loads : 0,
    need: { driver: Math.ceil(sum(go.map(l => l.need.driver))), av: Math.ceil(sum(go.map(l => l.need.av))) },
    pay: sum(go.map(l => l.pay)),
  };
}

// This site, while one route after the other loses its drivers. days: [{ base, seed }] → [{ routes, trucks, k, anyHour }], or null when stopped
export async function handOver(days, cfg, go, { sample, onStep = () => true, pause = async () => {} } = {}) {
  const site = { ...cfg, share: 0, link: true },
    out = [],
    name = t => routeOf(sample ? { ...t, ...ROUTES[t.carrier] } : t),
    parts = Math.min(go.length, 8), // of a long list only some points are run
    stops = Array.from({ length: parts + 1 }, (_, i) => Math.round((i * go.length) / (parts || 1))),
    of = 2 * parts + 1;
  let done = 0;
  for (const n of stops) {
    const first = new Set(go.slice(0, n).map(l => l.name)),
      set = days.map(d => ({
        ...d,
        base: d.base.map(t => ({ ...t, fixedDriverless: first.has(name(t)) || !!t.fixedDriverless })),
      })),
      trucks = sum(set.map(d => d.base.filter(t => t.fixedDriverless).length)) / set.length;
    let best = null;
    for (const anyHour of trucks ? [false, true] : [false]) {
      const k = average(set, { ...site, aroundClock: anyHour });
      if (!best || k.cost < best.k.cost) best = { routes: n, trucks, k, anyHour };
      await pause();
      if (onStep({ done: done++, of }) === false) return null;
    }
    out.push(best);
  }
  return out;
}

// How many of these routes make the site better, and what gives way with more of them.
export function siteTakes(steps, targets = TARGETS) {
  const by = steps.map(s => miss(s.k, targets)),
    n = by.findLastIndex(v => v <= Math.min(...by) + CLOSE),
    all = n === steps.length - 1;
  return {
    routes: steps[n].routes,
    step: steps[n],
    all,
    ...(all ? {} : { why: weakest(steps[n + 1].k, targets).text }),
  };
}
