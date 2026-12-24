// The business case: what the next years cost if the site stays as it is, and what to buy, when, and what that pays back.
// Every year is simulated with its own number of trucks and its own share of driverless ones.
import { CLOSE, TARGETS, handsOff, miss } from './advisor.js';
import { RANGES, SETUPS, rosterOf } from './config.js';
import { BUILT, PRICES } from './figures.js';
import { limitsFor, spreadCrews } from './free.js';
import { average } from './score.js';

// What somebody would do, in the words of a plan. Each one changes a few settings of the site.
export const MOVES = {
  drop: {
    name: 'Drop trailers',
    text: 'Driverless trucks leave their trailer in the yard and go. They can come at any hour.',
    keys: ['avMode', 'aroundClock'],
  },
  gate: { name: 'Automate the gate', text: 'Trucks are checked without stopping at a window.', keys: ['autoGate'] },
  yard: {
    name: 'Self-driving yard',
    text: 'Yard tractors without drivers connect and move trailers day and night.',
    keys: ['autoYard', 'arm', 'yardTractors'],
  },
  unload: { name: 'Unload with robots', text: 'Robots empty trailers, also at night.', keys: ['robots', 'caseRobots'] },
  away: {
    name: 'Put away with carts',
    text: 'Self-driving carts take over from forklift drivers.',
    keys: ['carts'],
  },
  sort: { name: 'Sort with robots', text: 'Freight for the vans is sorted at any hour.', keys: ['sortRobots'] },
  doors: { name: 'Add dock doors', text: 'More trailers can be worked on at once.', keys: ['doors'] },
  stalls: { name: 'Add trailer stalls', text: 'More trailers can wait in the yard.', keys: ['stalls'] },
  bays: { name: 'Add van bays', text: 'More vans can load at once.', keys: ['vanBays'] },
};

/* ---------- money ---------- */
const count = (price, n) =>
  Object.entries(PRICES)
    .map(([key, p]) => ({ key, name: p.name, n: n(p), each: price[key] }))
    .filter(x => x.n > 0)
    .map(x => ({ ...x, cost: x.n * x.each }));
// What a site has, and what site b has that site a has not.
export const owned = (c, price) => count(price, p => p.count(c));
export const bought = (a, b, price) => count(price, p => p.count(b) - p.count(a));
const machines = items => items.filter(x => !BUILT.includes(x.key));
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
export const invest = (items, f) => sum(items, x => x.cost) * (1 + f.extra / 100);
const LOOKED_AFTER = ['gate', 'tractor', 'robot', 'caseRobot', 'cart', 'sortRobot'];

// One year of running costs. has: everything on the site. added: what was bought since today.
export function yearCost(k, has, added, f) {
  const hours = who => sum(k.runs, r => ((r[who].turn ?? 0) * r[who].left) / 60) / k.runs.length,
    time = (hours('driver') + hours('av') * (1 - f.driverPart / 100)) * f.truckHour,
    n = sum(has, x => (LOOKED_AFTER.includes(x.key) ? x.n : 0)),
    care = n ? Math.max(1, n / f.minds) * 24 : 0, // hours a day somebody looks after them, also at night
    staff = (k.labor + care * f.wage) * f.days,
    trucks = (f.ours ? time : k.detention) * f.days,
    service = list => (sum(machines(list), x => x.cost) * f.upkeep) / 100,
    upkeep = service(has);
  return {
    staff,
    trucks,
    upkeep,
    fresh: service(added), // the part of the service that comes with the purchases
    total: staff + trucks + upkeep,
    hours: k.laborHours + care,
  };
}

// What a purchase costs in one year of its life, with interest. Buildings last longer than machines.
const share = (years, rate) => (rate ? rate / 100 / (1 - (1 + rate / 100) ** -years) : 1 / years);
const yearly = (items, f) =>
  sum(items, x => x.cost * share(BUILT.includes(x.key) ? 20 : f.life, f.rate)) * (1 + f.extra / 100);

// The money of one option next to keeping the site as it is. Purchases are paid when a year starts, and running costs through it.
// rows, asIs: one { run, added } a year. dearer: purchases cost that many times as much. kept: how much of the staff saving comes true.
export function account(rows, asIs, f, { dearer = 1, kept = 1 } = {}) {
  let before = 0;
  const years = rows.map((r, i) => {
      const all = invest(r.added, f) * dearer,
        buy = Math.max(0, all - before),
        was = asIs[i].run,
        run = r.run.total + r.run.fresh * (dearer - 1) + Math.max(0, was.staff - r.run.staff) * (1 - kept);
      before = Math.max(before, all);
      return { buy, run, was: was.total, saves: was.total - run };
    }),
    d = 1 + f.rate / 100;
  let at = 0,
    low = 0,
    back = 0;
  years.forEach((y, i) => {
    at -= y.buy;
    low = Math.min(low, at);
    if (at < 0)
      back = at + y.saves >= 0 ? i - at / y.saves : null; // null: still under water when the year ends
    else if (at + y.saves < 0) back = null;
    at += y.saves;
    low = Math.min(low, at);
  });
  const put = sum(years, y => y.buy);
  return {
    years,
    put, // all purchases
    run: sum(years, y => y.run),
    net: at, // what is left after the last year
    now: years.reduce((a, y, i) => a - y.buy / d ** i + y.saves / d ** (i + 0.5), 0), // the same in today's money
    back, // years until it has paid for itself, or null
    most: -low, // the most money out at any time
    per: put ? (at + put) / put : null, // what each $1 brings back
  };
}

// The highest price at which a step of the plan still earns its cost of money and service. null: it was not bought to save money.
export function worthUpTo({ before, after }, f) {
  const items = bought(before.cfg, after.cfg, f.price),
    all = invest(items, f),
    service = after.run.fresh - before.run.fresh,
    gain = before.run.total - after.run.total + service,
    each = (yearly(items, f) + service) / all; // $ a year for each $ spent
  return all && gain > 0 ? gain / each : null;
}

// The machines that can be taken out of a plan to see what they are worth: their settings, and the one that says how fast they work.
export const MACHINES = {
  gate: { keys: ['autoGate'] },
  tractor: { keys: ['autoYard', 'arm', 'yardTractors'] },
  robot: { keys: ['robots'], rate: 'robotRate', unit: 'pallets an hour' },
  caseRobot: { keys: ['caseRobots'], rate: 'caseRobotRate', unit: 'loose cases an hour' },
  cart: { keys: ['carts'], rate: 'cartRate', unit: 'pallets an hour' },
  sortRobot: { keys: ['sortRobots'], rate: 'sortRobotRate', unit: 'pallets an hour' },
};

/* ---------- the search ---------- */
const FINE = 1.5e6, // $ a year a set-up is worse for missing its targets by their full size, so the search looks for one that meets them
  ROLES = ['crews', 'lifts', 'sorters', 'yardTractors', 'yardHands', 'nightHands'];
const off = m => (m < CLOSE ? 0 : m);

// What each move can be next, from the site as it is. The first one is the usual size. The others are tried once the move is chosen.
const NEXT = {
  drop: c => (c.avMode === 'drop' ? [] : [{ avMode: 'drop', aroundClock: true }]),
  gate: c => (c.autoGate ? [] : [{ autoGate: true }]),
  yard: c =>
    c.autoYard
      ? c.yardTractors < 4
        ? [{ yardTractors: c.yardTractors + 1 }]
        : []
      : [2, 1].map(n => ({ autoYard: true, arm: true, yardTractors: n })),
  unload: c =>
    [
      ...(c.robots ? [] : [{ robots: 2, caseRobots: c.caseRobots + 1 }]),
      { robots: c.robots + 1 },
      { robots: c.robots + 2 },
      { caseRobots: c.caseRobots + 1 },
    ].filter(x => (x.robots ?? 0) <= 6 && (x.caseRobots ?? 0) <= 3),
  away: c => (c.carts ? [2, 4] : [4, 2, 6]).map(n => ({ carts: c.carts + n })).filter(x => x.carts <= 12),
  sort: c =>
    c.lastMile
      ? (c.sortRobots ? [1, 2] : [2, 1, 3]).map(n => ({ sortRobots: c.sortRobots + n })).filter(x => x.sortRobots <= 5)
      : [],
  doors: c => [1, 2].map(n => ({ doors: c.doors + n })).filter(x => x.doors <= 12),
  stalls: c => (c.stalls < 16 ? [{ stalls: Math.min(16, c.stalls + 2) }] : []),
  bays: c => (c.lastMile && c.vanBays < 16 ? [{ vanBays: Math.min(16, c.vanBays + 2) }] : []),
};
const ROOM = ['doors', 'stalls', 'bays'], // only worth a look when the site misses a target
  PEOPLE = ['drop', ...ROOM]; // what a site can do without robots

// The same change on another site: so many more, or the same new way of working.
const adding = (c, set) => to =>
  Object.fromEntries(
    Object.entries(set).map(([k, v]) => [
      k,
      typeof v === 'number' && (k !== 'yardTractors' || c.autoYard) ? to[k] + v - c[k] : v,
    ]),
  );

const roles = c =>
  ROLES.filter(
    r =>
      (r !== 'sorters' || c.lastMile > 0) &&
      (r !== 'yardTractors' || !c.autoYard) &&
      (!['yardHands', 'nightHands'].includes(r) || (handsOff(c) && !c.arm)),
  );
const turn = (c, r, d) => {
  if (r === 'nightHands') return { ...c, nightHands: !c.nightHands };
  const [lo, hi] = RANGES[r],
    v = c[r] + d;
  return v < lo || v > hi ? null : { ...c, [r]: v };
};
export const automated = c =>
  c.autoGate || c.autoYard || c.robots + c.caseRobots + c.carts + (c.lastMile ? c.sortRobots : 0) > 0;

// The conventional site with these trucks and this freight, with about as many people as the work takes.
export function staffedSite(cfg, days) {
  const site = { ...cfg, ...SETUPS.today.set, avMode: 'door', aroundClock: false, link: true, nightHands: false },
    pallets = sum(days, d => sum(d.base, a => a.pallets)) / days.length,
    people = (key, rate, part) =>
      Math.min(RANGES[key][1], Math.max(1, Math.ceil((pallets * part) / (rate * site.shiftHours * 0.75))));
  return {
    ...site,
    crews: people('crews', site.rate, 1),
    lifts: people('lifts', site.liftRate, 1 - site.lastMile / 100),
    sorters: site.lastMile ? people('sorters', site.sortRate, site.lastMile / 100) : site.sorters,
  };
}

// at(volume, like) → days. sims: a Map that keeps what was simulated, for the next time. onPart(name, value): each part as soon as it is known.
// short: only the plan itself. unknown: roles of today's site that nobody counted, which get as many people as they need. → { today, years, asIs, steps, once, people, booked, yours, risks }, or null when it was stopped.
export async function makeCase(
  at,
  cfg,
  figures,
  {
    from = cfg.volume,
    targets = TARGETS,
    sims = new Map(),
    onStep = () => true,
    onPart = () => {},
    pause = async () => {},
    short = false,
    unknown = [],
  } = {},
) {
  const f = { ...figures, wage: cfg.wage * (1 + cfg.benefits / 100) },
    stop = Symbol('stop'),
    rows = new Map(),
    kept = new Map();
  const trucks = i => Math.max(1, Math.round(from * (1 + f.growth / 100) ** i)),
    years = f.shares.map((s, i) => ({ i, share: s, volume: trucks(i + 1) })),
    // like: the usual number of trucks, when this is a year with more of them. It is sampled on as many days.
    daysAt = (v, like = v) => {
      const id = `${v} ${like}`;
      return kept.get(id) ?? kept.set(id, at(v, like)).get(id);
    };
  let today,
    asIs = [],
    phase = [0, 0.02, 5],
    steps = 0;
  const part = (a, b, expect) => {
    phase = [a, b, expect];
    steps = 0;
  };

  // One site in one year. few: a quick look at a single day
  const look = async (c, y, set = {}, few = false) => {
    const site = { ...c, share: y.share, volume: y.volume, ...set };
    if (!rosterOf(site)) site.roster = ''; // other crews: all of them work the whole shift again
    const id = `${few ? 1 : ''}${y.like ?? ''}${JSON.stringify(site)}`;
    if (!rows.has(id)) {
      let k = sims.get(id);
      if (!k) {
        const days = daysAt(y.volume, y.like);
        k = average(few ? days.slice(0, 1) : days, site);
        k.runs = k.runs.map(({ driver, av }) => ({ driver, av }));
        if (sims.size > 20000) sims.clear();
        sims.set(id, k);
      }
      const added = today ? bought(today, site, f.price) : [],
        run = yearCost(k, owned(site, f.price), added, f),
        m = miss(k, targets);
      rows.set(id, { cfg: site, k, added, run, miss: m, worth: run.total + yearly(added, f) + FINE * off(m) });
      await pause();
      const [a, b, expect] = phase;
      if (onStep({ part: a + (b - a) * (1 - Math.exp(-++steps / expect)) }) === false) throw stop;
    }
    return rows.get(id);
  };

  // The number of people that suits this equipment best in this year.
  const staffed = async (c, y, few, rounds = 6, only = ROLES) => {
    let here = await look(few ? c : (await staffed(c, y, true, 6, only)).cfg, y, {}, few); // most of the way on one day, the rest on all of them
    const no = new Set(); // a change that did not help is not tried again
    for (let n = 0, moved = true; moved && n < rounds; n++) {
      moved = false;
      for (const r of roles(here.cfg).filter(r => only.includes(r)))
        for (const d of [...(off(here.miss) ? [1] : []), ...(here.cfg[r] > 2 ? [-here.cfg[r], -2] : []), -1]) {
          const id = r + Math.sign(d) * Math.min(2, Math.abs(d)),
            next = !no.has(id) && turn(here.cfg, r, d),
            there = next && (await look(next, y, {}, few));
          if (there && there.worth < here.worth - 1) {
            here = there;
            moved = true;
            break;
          }
          no.add(id);
        }
    }
    return here;
  };

  // Crews that start when the work is there. Every option gets this: next to people who all work the whole shift, machines would look too good.
  // list: [row, year] → Map of row → the row with better starts, or itself
  const spread = async list => {
    const out = new Map(),
      small = 10 * f.days;
    for (const [r, y] of list) {
      if (out.has(r)) continue;
      const quick = await look(r.cfg, y, {}, true),
        found = await spreadCrews(quick, c => look(c, y, {}, true), { small, coarse: true }),
        full = found === quick ? r : await look(found.cfg, y);
      out.set(r, full.worth < r.worth - small ? full : r);
    }
    return out;
  };
  const spreadPlan = async p => {
    const to = await spread([
        ...p.rows.map((r, i) => [r, years[i]]),
        ...p.list.flatMap(s => [s.before, s.after].map(r => [r, years[s.y]])),
      ]),
      rows = p.rows.map(r => to.get(r));
    return {
      ...p,
      rows,
      list: p.list.map(s => ({ ...s, before: to.get(s.before), after: to.get(s.after) })),
      worth: sum(rows, r => r.worth),
    };
  };

  // The same steps from today on. Each year starts with the people of the year before.
  const build = async todo => {
    const rows = [],
      list = [];
    let c = today;
    for (const y of years) {
      let here = await staffed(c, y);
      for (const { move, add } of todo.filter(s => s.y === y.i)) {
        const next = await staffed({ ...here.cfg, ...add(here.cfg) }, y);
        list.push({ y: y.i, move, add, before: here, after: next });
        here = next;
      }
      rows.push(here);
      c = here.cfg;
    }
    return { rows, list, worth: sum(rows, r => r.worth) };
  };
  // The same kind of step twice in a year is one step.
  const merged = todo =>
    todo.reduce((out, s) => {
      const same = out.findIndex(x => x.y === s.y && x.move === s.move);
      return same < 0
        ? [...out, s]
        : out.with(same, {
            ...s,
            add: to => {
              const x = out[same].add(to);
              return { ...x, ...s.add({ ...to, ...x }) };
            },
          });
    }, []);

  // Buys whatever is worth its price this year, one move at a time, and keeps it from then on.
  const plan = async (moves, name) => {
    const todo = [];
    let c = today,
      near = null;
    const rows = [],
      list = [];
    for (const y of years) {
      let here = await staffed(c, y),
        open = moves;
      for (let n = 0; n < f.pace; n++) {
        const base = await look(here.cfg, y, {}, true),
          trial = async (move, set) => {
            const r = await staffed({ ...here.cfg, ...set }, y, true, 3);
            return { move, set, cfg: r.cfg, before: base, after: r, gain: base.worth - r.worth };
          },
          found = [];
        for (const m of open) {
          const [usual] = ROOM.includes(m) && !off(here.miss) ? [] : NEXT[m](here.cfg);
          if (usual) found.push(await trial(m, usual));
        }
        if (!off(here.miss)) open = found.filter(x => x.gain > 0).map(x => x.move); // what does not help now is not tried again this year
        found.sort((a, b) => b.gain - a.gain);
        if (!(found[0]?.gain > 0)) {
          if (!todo.length)
            for (const x of found) {
              const part = worthUpTo(x, f) / invest(bought(x.before.cfg, x.after.cfg, f.price), f);
              if (part > (near?.part ?? 0.05)) near = { ...x, part };
            }
          break;
        }
        const sizes = [found[0]];
        for (const set of NEXT[found[0].move](here.cfg).slice(1)) sizes.push(await trial(found[0].move, set));
        const { move, set, cfg } = sizes.sort((a, b) => b.gain - a.gain)[0],
          next = await staffed(cfg, y);
        if (next.worth >= here.worth - 1) break;
        todo.push({ y: y.i, move, add: adding(here.cfg, set) });
        list.push({ y: y.i, move, before: here, after: next });
        here = next;
      }
      rows.push(here);
      c = here.cfg;
      onPart(name, { rows: [...rows], list: [...list] });
    }
    if (!todo.length) return { ...(await spreadPlan({ rows, list })), near };
    let best = await build(merged(todo));
    const better = async next => {
      const b = await build(merged(next));
      if (b.worth >= best.worth - 1000) return false;
      best = b;
      onPart(name, best);
      return true;
    };
    // Room that was built early can turn out not to be needed once the later purchases are there.
    for (const move of ROOM)
      for (let i = best.list.length - 1; i >= 0; i--)
        if (best.list[i]?.move === move) await better(best.list.toSpliced(i, 1));
    // Some purchases only pay together, and one at a time they are found late. So each is tried earlier, with the ones before it.
    for (let more = true; more;) {
      more = false;
      const ways = [];
      for (const [n, s] of best.list.entries())
        for (let y = s.y - 1; y >= 0; y--) {
          const next = best.list.map((x, i) => (i <= n && x.y > y ? { ...x, y } : x));
          if (merged(next).filter(x => x.y === y).length > f.pace) break;
          let gain = 0;
          for (let i = y; i < s.y; i++)
            gain += best.rows[i].worth - (await staffed(s.after.cfg, years[i], true, 3)).worth;
          if (gain > 1000) ways.push({ next, gain });
        }
      for (const { next } of ways.sort((a, b) => b.gain - a.gain).slice(0, 3)) if (!more) more = await better(next);
    }
    let last = await spreadPlan(best);
    // A machine that only paid because people started at the wrong hours has to go.
    for (let i = last.list.length - 1; i >= 0; i--) {
      const s = last.list[i];
      if (!s || s.before.worth - s.after.worth > 5000) continue;
      const without = await spreadPlan(await build(merged(last.list.toSpliced(i, 1))));
      if (without.worth < last.worth - 1000) last = without;
    }
    onPart(name, last);
    return last;
  };
  // The same purchases in other years. People are only moved around where a target is missed.
  const again = async (list, ys, set = {}) => {
    const out = [];
    for (const [i, r] of list.entries()) {
      const c = { ...r.cfg, ...set },
        here = await look(c, ys[i]);
      out.push(off(here.miss) ? await staffed(c, ys[i]) : here);
    }
    return out;
  };
  const same = async (c, ys, set) => {
    const out = [];
    for (const y of ys) out.push(await look({ ...c, ...set }, y));
    return out;
  };

  // Nothing is bought: fewer trucks in the busy hours, and each year the number of people that suits it. → rows, or null when that does not help
  const free = async () => {
    const limits = cfg.cap ? [] : limitsFor(daysAt(years[0].volume), today),
      team = ROLES.filter(r => r !== 'yardTractors'), // those are bought
      out = [];
    let best = null;
    for (const cap of limits) {
      const r = await staffed({ ...today, cap }, years[0], true, 3, team);
      if (!best || r.worth < best.worth - 1000) best = r;
    }
    if (!best) return null;
    let c = best.cfg;
    for (const y of years) {
      const same = await staffed(c, y, false, 6, team),
        more = c.cap < RANGES.cap[1] ? await staffed({ ...same.cfg, cap: c.cap + 1 }, y, true, 2, team) : null,
        next =
          more && more.worth < (await look(same.cfg, y, {}, true)).worth
            ? await staffed(more.cfg, y, false, 6, team)
            : same;
      out.push(next.worth < same.worth ? next : same);
      c = out.at(-1).cfg;
    }
    const to = await spread(out.map((r, i) => [r, years[i]])),
      last = out.map(r => to.get(r));
    return sum(last, r => r.worth) < sum(asIs, r => r.worth) - 5000 ? last : null;
  };

  // From which share of driverless trucks a purchase pays, after the ones before it. 0: also without any.
  const pays = async s => {
    const y = years[s.y],
      // outside, the people who connect trailers come and go with the driverless trucks
      at = (c, share) =>
        ['drop', 'gate', 'yard'].includes(s.move)
          ? staffed({ ...c, share }, { ...y, share }, true, 2)
          : look(c, y, { share });
    for (let share = 0; share < y.share; share += share < 10 ? 5 : 10) {
      const a = await at(s.before.cfg, share),
        b = await at(s.after.cfg, share);
      if (b.worth < a.worth - 5000) return share;
    }
    return y.share;
  };

  // How wrong the figures of one kind of machine may be: the whole plan in its last year, next to the same site without them.
  // People fill the gap. → { rate: the slowest they may work, price: the most one may cost, needed: the targets need them }, or null when they do not pay by themselves.
  const limit = async (kind, plan) => {
    const y = years.at(-1),
      { keys, rate } = MACHINES[kind],
      set = Object.fromEntries(keys.map(k => [k, today[k]])),
      without = await staffed({ ...plan.cfg, ...set }, y, true, 3),
      all = await staffed(plan.cfg, y, true, 2),
      items = bought(without.cfg, all.cfg, f.price).filter(
        x => x.key === kind || (kind === 'tractor' && x.key === 'arm'),
      ),
      gain = without.worth - all.worth,
      pay = yearly(items, f) + sum(items, x => x.cost) * (f.upkeep / 100);
    if (!items.length || gain <= 0) return null;
    const saved = without.run.total - all.run.total + sum(items, x => x.cost) * (f.upkeep / 100),
      out = {
        n: items[0].n,
        rate: null,
        price: (f.price[kind] * saved) / pay,
        needed: off(without.miss) > off(all.miss), // without them the site misses a target, whatever they cost
      };
    if (!rate) return out;
    const [low, , step] = RANGES[rate];
    for (const part of [1, 0.85, 0.7, 0.55, 0.4, 0.3]) {
      const v = Math.max(low, Math.round((cfg[rate] * part) / step) * step);
      if (part < 1 && (await staffed({ ...all.cfg, [rate]: v }, y, true, 2)).worth >= without.worth) break;
      out.rate = v;
    }
    return out;
  };

  try {
    const mine = f.start === 'mine' || (f.start === 'auto' && !automated(cfg)),
      zero = { i: -1, share: 0, volume: trucks(0) },
      // where no driverless truck comes yet, nobody drops a trailer for one either: that is a step of the plan
      start = !mine
        ? staffedSite(cfg, daysAt(zero.volume))
        : { ...cfg, ...(cfg.share ? {} : { avMode: 'door', aroundClock: false }) },
      now = mine && unknown.length ? await staffed(start, zero, false, 6, unknown) : await look(start, zero),
      lean = await staffed(now.cfg, zero);
    // Start from a site with no more people than it needs, so that robots do not get the credit for what a change of shift would do.
    // A real site with too few people stays as it is: doing nothing costs what it costs today, and the plan has to pay for the people it adds.
    const thin = mine && now.k.finished && lean.run.total > now.run.total;
    today = thin ? now.cfg : lean.cfg;
    rows.clear();
    const other = lean.run.total < now.run.total * 0.98 || off(now.miss) > off(lean.miss) + 0.05,
      first = mine && now.k.finished && other && !thin ? { before: now, after: lean, found: unknown.length > 0 } : null;
    for (const y of years) {
      const r = await look(today, y);
      asIs.push(r.k.finished ? r : await staffed(today, y)); // a dock that cannot finish its day has to hire
    }
    onPart('asIs', { years, today, mine, free: first, rows: asIs });
    part(0.03, short ? 1 : 0.55, 260);
    const steps = await plan(Object.keys(MOVES), 'steps');
    if (short) return { today, mine, free: first, years, asIs, steps, f };
    part(0.55, 0.62, 30);
    const once = steps.list.length
      ? await again(
          years.map(() => steps.rows.at(-1)),
          years,
        )
      : steps.rows;
    onPart('once', { rows: once });
    part(0.62, 0.66, 60);
    const booked = await free();
    part(0.66, 0.85, 180);
    const people = await plan(PEOPLE, 'people'),
      yours = automated(cfg) ? await same(cfg, years) : null;
    if (yours) onPart('yours', { rows: yours });
    part(0.85, 0.9, 30);
    for (const s of steps.list) s.from = await pays(s);
    onPart('steps', steps);
    part(0.9, 0.94, 40);
    const limits = {},
      last = steps.rows.at(-1),
      kinds = new Set(bought(today, last.cfg, f.price).map(x => x.key));
    for (const kind of Object.keys(MACHINES)) if (kinds.has(kind)) limits[kind] = await limit(kind, last);
    part(0.94, 1, 60);
    const risks = await troubles();
    return { today, mine, free: first, years, asIs, steps, once, people, booked, yours, risks, limits, targets, f };

    // What the plan is worth when the world turns out differently.
    async function troubles() {
      const ys = steps.rows,
        plain = { rows: ys, asIs },
        late = years.map(y => ({ ...y, share: f.shares[y.i - 2] ?? 0 })),
        flat = years.map(y => ({ ...y, volume: trucks(0) })),
        slow = Object.fromEntries(
          ['robotRate', 'caseRobotRate', 'cartRate', 'sortRobotRate'].map(k => [
            k,
            Math.max(RANGES[k][0], Math.round(cfg[k] * 0.75)),
          ]),
        ),
        busy = years.map(y => ({ ...y, volume: Math.round(y.volume * (1 + f.busy / 100)), like: y.volume })),
        snow = { weather: 'snow' },
        // the year with some of its days as in b
        mix = (a, b, part) =>
          a.map((r, i) => ({
            ...r,
            run: Object.fromEntries(Object.keys(r.run).map(k => [k, (1 - part) * r.run[k] + part * b[i].run[k]])),
          }));
      const make = {
        late: async () => ({ rows: await again(ys, late), asIs: await same(today, late) }),
        dear: async () => ({ ...plain, dearer: 1.5 }),
        slow: async () => ({ ...plain, rows: await again(ys, years, slow) }),
        people: async () => ({ ...plain, kept: 0.5 }),
        flat: async () => ({ rows: await again(ys, flat), asIs: await same(today, flat) }),
        snow: async () => ({
          rows: mix(ys, await sameRows(ys, years, snow), 0.1),
          asIs: mix(asIs, await same(today, years, snow), 0.1),
        }),
        // the people of a usual week, on both sides
        peak: async () => {
          const plan = await sameRows(ys, busy),
            was = await sameRows(asIs, busy),
            part = BUSY_WEEKS / 52,
            last = plan.at(-1),
            more = off(last.miss) ? await staffed(last.cfg, busy.at(-1)) : null, // the people to book for those weeks
            seen = r => ({ held: r.k.all.heldPct ?? 0, finished: r.k.finished });
          return {
            rows: mix(ys, plan, part),
            asIs: mix(asIs, was, part),
            then: {
              plan: seen(last),
              asIs: seen(was.at(-1)),
              more:
                more && off(more.miss) < off(last.miss)
                  ? { ...seen(more), hours: more.run.hours - last.run.hours }
                  : null,
            },
          };
        },
        booked: async () => ({ rows: await again(ys, years, { cap: booked[0].cfg.cap }), asIs: booked }),
        wait: async () => ({ rows: [asIs[0], ...(await again(ys.slice(0, -1), years.slice(1)))], asIs }),
      };
      async function sameRows(list, ys, set) {
        const out = [];
        for (const [i, r] of list.entries()) out.push(await look(r.cfg, ys[i], set));
        return out;
      }
      const out = [];
      const skip = { booked: !booked, wait: !steps.list.length, peak: !f.busy };
      for (const key of Object.keys(RISKS).filter(k => !skip[k])) {
        const w = await make[key](),
          money = account(w.rows, w.asIs, f, w);
        out.push({ key, ...money, met: w.rows.filter(r => !off(r.miss)).length, ...(w.then ? { then: w.then } : {}) });
        onPart('risks', out);
      }
      return out;
    }
  } catch (e) {
    if (e === stop) return null;
    throw e;
  }
}

export const BUSY_WEEKS = 8; // a year
export const RISKS = {
  late: { name: 'Driverless trucks come two years later', text: 'You still buy everything on the same dates.' },
  dear: { name: 'Everything you buy costs half more', text: 'Purchases and their service.' },
  slow: { name: 'Robots work a quarter slower', text: 'Unloading, sorting and putting away. People fill the gap.' },
  people: {
    name: 'Only half of the staff saving comes true',
    text: 'People stay for longer, or are needed after all.',
  },
  flat: { name: 'Your volume does not grow', text: 'The same number of trucks for five years.' },
  peak: { name: 'The busiest weeks', text: '' }, // in words where it is shown, with what happens then
  snow: {
    name: 'One day in ten is a snow day',
    text: 'Six hours of snow. Careful trucks slow down more than drivers.',
    better: 'Six hours of snow. It sets the site as it is back even further.', // when the plan gains from it
  },
  booked: {
    name: 'You fix what is free first',
    text: 'Next to a site with better booking times, there is less left to win.',
  },
  wait: { name: 'You start a year later', text: 'The same purchases, each one a year later.' },
};
