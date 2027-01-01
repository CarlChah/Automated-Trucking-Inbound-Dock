// The questions a site can be tested on. Each one runs days and comes back with an answer in words and the numbers behind it.
import { CLOSE, TARGETS, findBest, growth, handsOff, miss, weakest } from './advisor.js';
import { DEFAULTS, SETUPS } from './config.js';
import { trucksNeeded, tripsADay } from './fleet.js';
import { average } from './score.js';
import { perDay, roomFor, setupFor } from './size.js';

const mins = m =>
  m < 100
    ? `${Math.round(m)} min`
    : `${Math.floor(Math.round(m) / 60)} h ${String(Math.round(m) % 60).padStart(2, '0')}`;
const trucks = n => `${n} ${n === 1 ? 'truck' : 'trucks'}`;
const cap = s => s[0].toUpperCase() + s.slice(1);

// at: how far along a step in its list is, in words
export const QUESTIONS = {
  ready: {
    name: 'Can my site take driverless trucks?',
    short: 'Driverless trucks',
    text: 'Raises their share step by step and finds what has to change.',
    at: v => `${v}% driverless`,
    start: 'today',
    view: 'gate',
  },
  free: {
    name: 'What can I fix for free?',
    short: 'Free fixes',
    text: 'Rebooks some trucks, moves the shift, fits the team. Buys nothing.',
    start: 'today',
    view: 'gate',
  },
  jam: {
    name: 'Do careful trucks cause a jam?',
    short: 'Careful trucks',
    text: 'Slow trucks that keep room and stop for people, next to normal ones.',
    start: 'hub',
    view: 'yard',
  },
  grow: {
    name: 'How many trucks a day can it take?',
    short: 'Trucks a day',
    text: 'Adds trucks until something breaks, and lists what to add next.',
    at: v => `${v} ${v === 1 ? 'truck' : 'trucks'} a day`,
    start: 'hub',
    view: 'overview',
  },
  send: {
    name: 'Can it send loads out too?',
    short: 'Loads out',
    text: 'Loads the emptied trailers again, until the doors run out.',
    at: v => `${v}% loaded again`,
    start: 'hub',
    set: { outbound: 40 },
    view: 'doors',
  },
  route: {
    name: 'How many trucks does the route need?',
    short: 'Fleet size',
    text: 'Driverless trucks next to trucks with a driver, on your route.',
    start: 'dark',
    view: 'gate',
  },
  bad: {
    name: 'Does it survive a bad day?',
    short: 'Bad days',
    text: 'Storms, broken doors, stopped robots, a lost link and more.',
    start: 'dark',
    view: 'doors',
  },
  best: {
    name: 'What is the cheapest way to run it?',
    short: 'Lowest cost',
    text: 'Searches hundreds of set-ups that meet your targets.',
    start: 'hub',
    view: 'inside',
  },
};

// The changes of an answer, together per point where they are needed: [{ v, list }]
export function stepsBy(steps) {
  const groups = [];
  for (const s of steps) {
    if (groups.length && groups.at(-1).v === s.v) groups.at(-1).list.push(s);
    else groups.push({ v: s.v, list: [s] });
  }
  return groups;
}

/* ---------- how far can it go ---------- */
export async function askGrowth(at, cfg, { values, from, targets = TARGETS, ...more }) {
  const r = await growth(at, cfg, { values, from, targets, ...more });
  if (!r) return null;
  const last = values.at(-1),
    past = r.broke && (r.limit == null || r.limit < from);
  return {
    ...r,
    title: past
      ? `It is past its limit at ${trucks(from)} a day`
      : r.broke
        ? `It can take ${trucks(r.limit)} a day`
        : `It can take at least ${trucks(last)} a day`,
    text: past
      ? `${cap(r.broke.text)}. The list shows what fixes that.`
      : r.broke
        ? `You plan ${from}. At ${r.broke.v}, ${r.broke.text}.`
        : 'Nothing breaks in the range that was tried.',
    good: !past,
  };
}

export async function askReady(days, cfg, { targets = TARGETS, ...more } = {}) {
  const from = Math.floor(cfg.share / 10) * 10,
    r = await growth(
      () => days,
      { ...cfg, link: true },
      { key: 'share', values: Array.from({ length: 11 }, (_, i) => i * 10), from, targets, ...more },
    );
  if (!r) return null;
  const ok = r.now.filter(x => x.miss < CLOSE).map(x => x.v),
    top = ok.at(-1),
    all = top === 100,
    why = v => weakest(r.now.find(x => x.v === v).k, targets).text,
    reach = r.path.at(-1)?.v ?? null;
  let low = top;
  while (ok.includes(low - 10)) low -= 10;
  const next =
    reach === 100
      ? 'With the changes in the list, every truck can be driverless.'
      : reach != null && reach > (top ?? -1)
        ? `With the changes in the list, ${reach}% of its trucks can be driverless.`
        : 'No single change fixes that.';
  return {
    ...r,
    from,
    limit: top ?? null,
    title: all
      ? 'Yes, all of its trucks can be driverless'
      : top == null
        ? 'Not as it is'
        : `Yes, up to ${top}% of its trucks`,
    text:
      all && !low
        ? 'The site meets every target at any share, without changes.'
        : all
          ? `It works best when most of them are. Below ${low}%, ${why(low - 10)}, because trucks with a driver need more people here.`
          : top == null
            ? `${from ? `At ${from}% driverless` : 'Even without driverless trucks'}, ${why(from)}. ${next}`
            : `${low ? `It meets every target between ${low}% and ${top}%. ` : ''}At ${top + 10}%, ${why(top + 10)}. ${next}`,
    good: top != null,
  };
}

/* ---------- loads going out ---------- */
// Raises the share of trailers that are loaded again. A conventional site with the same trucks is run next to it.
export async function askSend(days, cfg, { targets = TARGETS, onStep = () => true, pause = async () => {} } = {}) {
  const values = Array.from({ length: 11 }, (_, i) => i * 10),
    some = values.filter(v => v % 20 === 0),
    of = values.length + some.length,
    from = Math.floor(cfg.outbound / 10) * 10,
    plain = [];
  for (const [i, v] of some.entries()) {
    plain.push({ v, k: average(days, { ...cfg, ...setupFor('today', perDay(days)), outbound: v }) });
    await pause();
    if (onStep({ done: i, of }) === false) return null;
  }
  const r = await growth(() => days, cfg, {
    key: 'outbound',
    values,
    from,
    targets,
    pause,
    onStep: p => onStep({ done: some.length + p.done, of }),
  });
  if (!r) return null;
  const ok = r.now.filter(x => x.miss < CLOSE).map(x => x.v),
    top = ok.at(-1),
    at = v => r.now.find(x => x.v === v)?.k,
    why = v => weakest(at(v), targets).text,
    reach = r.path.at(-1)?.v ?? null,
    base = { ...r, plain, from, limit: top ?? null };
  if (!cfg.crews && !cfg.robots)
    return {
      ...base,
      steps: [],
      title: 'Nobody here can load a trailer',
      text: 'Case robots only unload. Add a crew or a pallet robot.',
      good: false,
    };
  const next =
      top === 100
        ? ''
        : reach === 100
          ? 'With the changes in the list, every trailer can leave with a load.'
          : reach != null && reach > (top ?? -1)
            ? `With the changes in the list, ${reach}% of them can.`
            : 'No single change fixes that.',
    left = top ? at(top).out.pct : 0;
  return {
    ...base,
    title:
      top === 100
        ? 'Yes, every trailer can leave with a load'
        : top
          ? `Yes, up to ${top}% of the trailers`
          : 'Not as it is',
    good: !!top,
    text: `${top ? `Then ${Math.round(milesFull(left))}% of the miles carry freight, not 50%. ` : ''}${top === 100 ? '' : top == null ? `${cap(why(0))}, even without loads going out. ` : `At ${top + 10}%, ${why(top + 10)}. `}${next}`.trim(),
  };
}

export const milesFull = pct => 50 + (pct ?? 0) / 2; // every truck comes in full; pct of them also leave full

/* ---------- careful driving ---------- */
export const STYLES = {
  person: { name: 'Like a person', set: { avPace: 100, avGap: 0, avStop: 8 } },
  yours: { name: 'Your setting', set: {} },
  extra: { name: 'Extra careful', set: { avPace: 50, avGap: 30, avStop: 60 } },
};

export async function askJam(at, cfg, { values, from, onStep = () => true, pause = async () => {} }) {
  const used = cfg.share || cfg.autoYard ? cfg : { ...cfg, share: 50, link: true },
    at0 = {},
    curves = {};
  let done = 0;
  const of = Object.keys(STYLES).length * (values.length + 1);
  for (const [k, s] of Object.entries(STYLES)) {
    at0[k] = average(at(from, 6), { ...used, ...s.set, volume: from });
    await pause();
    if (onStep({ done: done++, of }) === false) return null;
    curves[k] = [];
    for (const v of values) {
      curves[k].push(average(at(v, 2), { ...used, ...s.set, volume: v }).all.turn);
      await pause();
      if (onStep({ done: done++, of }) === false) return null;
    }
  }
  const { person, yours, extra } = at0,
    adds = yours.all.turn - person.all.turn,
    worst = extra.all.turn - person.all.turn,
    both = yours.driver.turn != null && yours.av.turn != null,
    drivers = both ? yours.driver.turn - person.driver.turn : 0, // what the others' careful driving costs a truck with a driver
    jam = yours.care.queue > person.care.queue + 1.5 || adds > 0.15 * person.all.turn,
    parts = [
      ['its inspection', yours.av.turn != null ? used.launchMin : 0],
      ['waiting for a door', yours.doorWait ?? 0],
      ['the gate', yours.wait ?? 0],
    ].sort((a, b) => b[1] - a[1])[0];
  const base = { at: at0, curves, values, share: used.share, assumed: used !== cfg, adds, jam };
  if (!yours.finished || person.all.heldPct > 50)
    return {
      ...base,
      title: 'The site is too full to tell',
      text: `${yours.finished ? `A visit takes ${mins(person.all.turn)}` : 'Freight is left over at the end of the day'}, however the trucks drive. "Trucks a day" shows what fixes that.`,
      good: false,
    };
  return {
    ...base,
    title: jam ? 'Yes, they slow the site down' : 'No, not at this size',
    text: `Careful driving ${adds < 0.5 ? 'adds almost nothing to' : `adds about ${mins(adds)} to`} a visit of ${mins(yours.all.turn)}.${both ? ` ${drivers < 0.5 ? 'Your drivers lose almost no time' : `Your drivers lose about ${mins(drivers)}`}.` : ''} Extra careful trucks would add ${mins(Math.max(0, worst))}. ${jam || parts[1] < 1 ? '' : `What really takes the time is ${parts[0]}, at ${mins(parts[1])}.`}`.trim(),
    good: !jam,
  };
}

/* ---------- the cheapest set-up ---------- */
const dollars = v => `$${Math.round(v).toLocaleString('en-US')}`;
export async function askBest(days, cfg, { onStep = () => true, ...more } = {}) {
  const r = await findBest(days, cfg, { ...more, onStep: p => onStep({ ...p, done: p.start - 0.5, of: p.starts }) });
  if (r.stopped) return null;
  const less = r.now.k.cost - r.best.k.cost,
    cost = dollars(r.best.k.cost),
    met = r.now.miss < 0.002;
  return {
    ...r,
    good: r.met,
    title: !r.met ? 'Nothing meets every target' : r.changes.length ? `For ${cost} a day` : 'The way it runs now',
    text: `${!r.met ? 'This one comes closest. Ease a target or let more things change.' : !r.changes.length ? `Nothing cheaper meets every target. It costs ${cost} a day.` : less > 0 ? `That is ${dollars(less)} a day less than now${met ? '' : ', and it meets every target'}.` : `That is ${dollars(-less)} a day more than now, but now it misses a target.`} ${r.tried} set-ups were tried on ${days.length} days.`,
  };
}

/* ---------- the fleet that serves it ---------- */
// Driverless trucks at this site against trucks with a driver at a conventional one. Both ends of the route take as long as the site does.
export async function routeTimes(days, cfg, { onStep = () => true, pause = async () => {} } = {}) {
  const av = average(days, { ...cfg, share: 100, link: true }).all.turn;
  await pause();
  if (onStep({ done: 0, of: 2 }) === false) return null;
  const n = perDay(days),
    today = setupFor('today', n),
    room = today === SETUPS.today.set ? {} : roomFor(n), // no smaller than the trucks need
    most = k => Math.max(room[k] ?? 0, DEFAULTS[k], cfg[k]),
    site = { ...DEFAULTS, ...today, doors: most('doors'), stalls: most('stalls'), vanBays: most('vanBays') },
    own = average(days, { ...site, volume: cfg.volume }).all.turn;
  await pause();
  if (onStep({ done: 1, of: 2 }) === false) return null;
  return { av, driver: own };
}

export function askRoute(times, cfg, loads) {
  const trip = (kind, more) => ({
      miles: cfg.routeMiles,
      speed: cfg.routeSpeed,
      usable: cfg.uptime,
      site: times[kind],
      driver: kind === 'driver',
      loads,
      ...more,
    }),
    need = (kind, more) => trucksNeeded(trip(kind, more)),
    av = Math.ceil(need('av')),
    driver = Math.ceil(need('driver')),
    hour = need('av', { site: times.av + 60 }) - need('av');
  return {
    av,
    driver,
    trips: { av: tripsADay(trip('av')), driver: tripsADay(trip('driver')) },
    need,
    hour,
    title:
      av < driver
        ? `${av} driverless ${av === 1 ? 'truck does' : 'trucks do'} the work of ${driver}`
        : `It takes ${trucks(av)} either way`,
    text: `Each one makes ${tripsADay(trip('av')).toFixed(1)} round trips a day on this route. With a driver it is ${tripsADay(trip('driver')).toFixed(1)}, ${times.av > times.driver + 60 && av >= driver ? `because a visit takes ${mins(times.av)} here, and ${mins(times.driver)} at a conventional site` : 'because one person can only work so many hours a day'}. An extra hour at each end costs ${hour.toFixed(1)} more driverless trucks.`,
    good: av < driver,
  };
}

/* ---------- bad days ---------- */
export const TROUBLE = {
  storm: {
    name: 'Snowstorm',
    text: 'Six hours of snow from 09:00',
    set: { weather: 'snow', stormStart: 9, stormHours: 6 },
    from: 9 * 60,
  },
  fog: {
    name: 'Dense fog',
    text: 'Six hours of fog from 06:00',
    set: { weather: 'fog', stormStart: 6, stormHours: 6 },
    from: 6 * 60,
  },
  doors: { name: 'Two doors broken', text: 'From 09:00 to 13:00', set: { doorsDown: 2 }, from: 9 * 60 },
  robots: {
    name: 'Robots keep stopping',
    text: 'A third of the trailers need a person to help the robot',
    set: { fault: 33, faultMin: 25 },
    from: 8 * 60,
  },
  arms: {
    name: 'Robot arms fail',
    text: 'All day, people on shift have to connect the trailers',
    set: { arm: false, nightHands: false },
    from: 8 * 60,
    only: c => c.arm && handsOff(c),
  },
  link: {
    name: 'Fleet link lost',
    text: 'Three times, for an hour each',
    events: [7, 11, 15].map(h => ({ t: h * 60, type: 'link' })),
    from: 7 * 60,
  },
  help: {
    name: 'Trucks get stuck',
    text: 'A third of the parking moves need remote help',
    set: { assist: 33, assistMin: 20 },
    from: 8 * 60,
  },
  people: { name: 'A busy yard', text: '60 people an hour cross the truck lanes', set: { footfall: 60 }, from: 8 * 60 },
  fakes: {
    name: 'Many failed checks',
    text: 'One in five driverless trucks has something wrong',
    set: { threat: 20 },
    from: 8 * 60,
  },
};

export async function askBad(days, cfg, { targets = TARGETS, onStep = () => true, pause = async () => {} } = {}) {
  const normal = average(days, cfg),
    rows = [],
    list = Object.entries(TROUBLE).filter(([, x]) => x.only?.(cfg) ?? true);
  for (const [i, [key, x]] of list.entries()) {
    const k = average(days, { ...cfg, ...x.set }, x.events);
    rows.push({ key, ...x, k, by: miss(k, targets), broke: weakest(k, targets) });
    await pause();
    if (onStep({ done: i, of: list.length }) === false) return null;
  }
  rows.sort((a, b) => b.by - a.by || b.k.all.turn - a.k.all.turn);
  const ok = rows.filter(r => r.by < CLOSE).length,
    w = rows[0],
    base = miss(normal, targets) < CLOSE;
  return {
    normal,
    rows,
    ok,
    title: !base
      ? 'It already struggles on a normal day'
      : ok === rows.length
        ? 'Yes, it copes with all of them'
        : `It copes with ${ok} of ${rows.length} bad days`,
    text: !base
      ? `${cap(weakest(normal, targets).text)}, even when nothing goes wrong.`
      : w.by < CLOSE
        ? `The hardest is "${w.name.toLowerCase()}", with ${mins(w.k.all.turn)} on site for each truck.`
        : `The worst is "${w.name.toLowerCase()}": ${w.broke.text}. ${w.k.cost - normal.cost < 1 ? 'It costs the same as a normal day.' : `It costs ${dollars(w.k.cost - normal.cost)} more than a normal day.`}`,
    good: base && ok > rows.length / 2,
  };
}
