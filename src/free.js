// What a site can fix without buying anything: when trucks are booked, when people work and start, and how many of them.
import { CLOSE, TARGETS, describe, matters, miss, weakest } from './advisor.js';
import { DAY, RANGES, TEAM, atOnce, rosterOf, since, startsAt, wholeShift } from './config.js';
import { applyMix, openHours } from './schedule.js';
import { average } from './score.js';

const SHORT = 5000, // $ a day a set-up is worse for missing its targets by their full size, the same as in the business case
  CALL = 10, // $ for every truck that has to be asked for another time
  PEOPLE = {
    crews: [1, -1],
    lifts: [1, -1],
    sorters: [1, -1],
    yardHands: [1, -1],
    nightHands: null,
    shiftStart: [1, -1, 2, -2],
    shiftHours: [8, -8],
  };
const NEAR = 0.1; // a target missed by about a tenth
const off = m => (m < CLOSE ? 0 : m);
const hour = m => Math.floor(m / 60) % 24;

// The trucks of one day that get another time: [{ t, from, to }], times in minutes.
export function rebooked(base, before, after) {
  const was = new Map(applyMix(base, before).map(t => [t.id, t.appt]));
  return applyMix(base, after)
    .filter(t => was.get(t.id) !== t.appt)
    .map(t => ({ t, from: was.get(t.id), to: t.appt }));
}

// Trucks booked in each hour, on an average day.
export function hourly(days, cfg) {
  const out = Array(24).fill(0);
  for (const d of days) for (const t of applyMix(d.base, cfg)) out[hour(t.appt)] += 1 / days.length;
  return out;
}

// The lowest limit that has room for every truck, on the fullest of the days.
export const tightest = (days, cfg) =>
  Math.max(1, Math.ceil(Math.max(...days.map(d => d.base.length)) / openHours(cfg).length));

// The limits on trucks an hour that would change something: from just enough room for all trucks to the fullest hour.
export function limitsFor(days, cfg) {
  if (cfg.level) return [];
  const most = Math.max(...days.flatMap(d => hourly([d], cfg))),
    low = tightest(days, cfg),
    high = Math.min(RANGES.cap[1], Math.round(most) - 1);
  return Array.from({ length: Math.max(0, high - low + 1) }, (_, i) => low + i);
}

// Crews that start when the work is there, for eight hours each, and not all of them for the whole shift.
// from: a site that look(cfg) → { cfg, worth } has judged. small: a gain in worth that is not worth the change.
// coarse: only how many come early and how many late, in a quarter of the time.
export async function spreadCrews(from, look, { small = 10, coarse = false } = {}) {
  const { crews, shiftStart, shiftHours } = from.cfg,
    room = shiftHours - TEAM / 60, // how much later than the shift the last crew can start
    late = h => since(h, shiftStart),
    site = starts => ({ ...from.cfg, ...startsAt(from.cfg, starts) });
  if (!crews || room <= 0) return from;
  const blocks = [...new Set(wholeShift(from.cfg))];
  let starts = rosterOf(from.cfg) ?? wholeShift(from.cfg),
    here = await look(site(starts));
  for (let round = 0; round < 12; round++) {
    const tries = [];
    for (const h of new Set(starts)) {
      const others = starts.toSpliced(starts.indexOf(h), 1);
      if (others.length) tries.push(others);
      if (coarse) for (const to of blocks) if (to !== h) tries.push([...others, to]);
      if (!coarse)
        for (const by of [-4, -2, -1, 1, 2, 4])
          if (shiftHours === 24 || (late(h) + by >= 0 && late(h) + by <= room))
            tries.push([...others, (h + by + 24) % 24]);
    }
    if (coarse) for (const h of blocks) tries.push([...starts, h]);
    else for (let h = 0; h <= room; h += 4) tries.push([...starts, (shiftStart + h) % 24]);
    let best = null;
    for (const t of tries) {
      if (atOnce(t) > RANGES.crews[1]) continue;
      const r = await look(site(t));
      if (r.worth < (best?.r ?? here).worth - small) best = { r, t };
    }
    if (!best) break;
    starts = best.t;
    here = best.r;
  }
  return here.worth < from.worth - 5 * small ? here : from;
}

// The best limit on trucks an hour, the best team, and both together. → null when it was stopped
export async function askFree(days, cfg, { targets = TARGETS, onStep = () => true, pause = async () => {} } = {}) {
  const stop = Symbol('stop'),
    seen = new Map(),
    loads = days.reduce((a, d) => a + d.base.length, 0) / days.length,
    caps = limitsFor(days, cfg);
  let n = 0;
  const look = async set => {
    const site = { ...cfg, ...set };
    if (!rosterOf(site)) site.roster = ''; // other crews or another shift: everyone works the whole shift again
    const id = JSON.stringify(site);
    if (!seen.has(id)) {
      const k = average(days, site),
        moves = days.flatMap(d => rebooked(d.base, cfg, site)),
        moved = moves.length / days.length,
        by = miss(k, targets);
      seen.set(id, { cfg: site, k, moves, moved, miss: by, worth: k.cost + SHORT * off(by) + CALL * moved });
      await pause();
      if (onStep({ done: 40 * (1 - Math.exp(-++n / 30)), of: 40 }) === false) throw stop;
    }
    return seen.get(id);
  };
  const book = async from => {
    let best = from;
    for (const cap of caps) {
      const r = await look({ ...from.cfg, cap });
      if (r.moved && r.worth < best.worth - 1) best = r;
    }
    return best;
  };
  const team = async from => {
    let here = from;
    for (let more = true, round = 0; more && round < 8; round++) {
      more = false;
      for (const [key, by] of Object.entries(PEOPLE)) {
        if (!matters(key, here.cfg) || (key === 'shiftStart' && here.cfg.shiftHours === 24)) continue;
        const now = here.cfg[key],
          [low, high] = RANGES[key] ?? [];
        for (const v of by ? by.map(d => now + d).filter(v => v >= low && v <= high) : [!now]) {
          const next = { ...here.cfg, [key]: v };
          if (next.cap && next.cap < tightest(days, next)) continue; // a shorter shift has no room for all of them
          const r = await look(next);
          if (r.worth < here.worth - 25) {
            here = r;
            more = true;
            break;
          }
        }
      }
    }
    return here;
  };
  const spread = from => spreadCrews(from, c => look(c));
  try {
    const now = await look({}),
      booked = await book(now),
      alone = await team(now),
      people = await spread(alone),
      ways = [await team(booked), await team(await book(alone))],
      first = await spread([booked, ...ways].sort((a, b) => a.worth - b.worth)[0]),
      both = people.worth - first.worth < 50 ? people : first, // nobody rebooks a truck for a few dollars
      gain = now.worth - both.worth > Math.max(50, now.k.cost * 0.005);
    return {
      now,
      booked,
      people,
      both: gain ? both : now,
      loads,
      // what is different, to use it on the site
      set: gain ? Object.fromEntries(Object.entries(both.cfg).filter(([k, v]) => now.cfg[k] !== v)) : {},
      ...words(now, gain ? both : now, people, loads, targets),
    };
  } catch (e) {
    if (e === stop) return null;
    throw e;
  }
}

const dollars = v => `$${(Math.round(v / 10) * 10).toLocaleString('en-US')}`;
const and = list => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
const time = h => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;
const share = v => `${Math.round(v ?? 0)}%`;

// How far trucks are moved, in whole hours: [least, most], over midnight the short way.
export function far(moves) {
  const list = moves.map(m => {
    const d = Math.abs(m.to - m.from);
    return Math.max(1, Math.round(Math.min(d, DAY - d) / 60));
  });
  return list.length ? [Math.min(...list), Math.max(...list)] : null;
}

// "6 crews from 06:00 to 14:00 and 3 from 14:00 to 22:00"
export function rosterText(cfg) {
  const starts = rosterOf(cfg);
  if (!starts)
    return `${cfg.crews} ${cfg.crews === 1 ? 'crew' : 'crews'} ${cfg.shiftHours === 24 ? 'day and night' : `from ${time(cfg.shiftStart)} to ${time(cfg.shiftStart + cfg.shiftHours)}`}`;
  return and(
    [...new Set(starts)].map((h, i) => {
      const n = starts.filter(x => x === h).length;
      return `${n}${i ? '' : n === 1 ? ' crew' : ' crews'} from ${time(h)} to ${time(h + TEAM / 60)}`;
    }),
  );
}
const crewHours = cfg => (rosterOf(cfg)?.length ?? (cfg.crews * cfg.shiftHours) / (TEAM / 60)) * (TEAM / 60);
function rosterWords(a, b) {
  const [was, is] = [a, b].map(crewHours);
  return `${rosterText(b)}. Now it is ${rosterText(a)}. ${was === is ? `Both are ${is} crew hours a day.` : `That is ${is} crew hours a day and not ${was}.`}`;
}

function words(now, best, people, loads, targets) {
  const was = !off(now.miss),
    met = !off(best.miss),
    less = now.k.cost - best.k.cost,
    a = now.cfg,
    b = best.cfg,
    starts = a.roster !== b.roster,
    n = Math.max(1, Math.round(best.moved)),
    span = far(best.moves),
    steps = [
      ...(best.moved
        ? [
            {
              key: 'cap',
              text: `Book at most ${b.cap} ${b.cap === 1 ? 'truck' : 'trucks'} an hour`,
              more: `That moves about ${n} of ${Math.round(loads)} trucks a day, by ${span[0] === span[1] ? span[0] : `${span[0]} to ${span[1]}`} ${span[1] === 1 ? 'hour' : 'hours'}. The others keep their time.`,
            },
          ]
        : []),
      ...(starts
        ? [
            {
              key: 'roster',
              text: rosterOf(b)
                ? rosterOf(a)
                  ? 'Change when crews start'
                  : 'Let crews start at different times'
                : 'Let all crews work the whole shift',
              more: rosterWords(a, b),
            },
          ]
        : []),
      ...Object.keys(PEOPLE)
        .filter(k => a[k] !== b[k] && !(starts && k === 'crews'))
        .map(key => ({
          key,
          text:
            key === 'shiftStart'
              ? `Start the shift at ${time(b[key])}, not ${time(a[key])}`
              : describe(key, a[key], b[key]),
        })),
    ];
  const near = best.miss < NEAR,
    why = weakest(best.k, targets),
    left =
      why?.key === 'held'
        ? `${share(best.k.all.heldPct)} are still held, and your target is ${targets.held}%.`
        : `Still, ${why?.text ?? 'a target is missed'}.`;
  if (!steps.length)
    return {
      steps,
      good: near,
      title: was
        ? 'Nothing. It is already well run'
        : near
          ? 'Nothing more. It is close'
          : 'Nothing that is free helps',
      text: near
        ? `The bookings, the shift and the number of people fit these trucks.${was ? '' : ` ${left}`}`
        : `Other bookings, shifts or numbers of people do not fix it: ${why?.text ?? 'a target is missed'}. The site itself has to change.`,
    };
  const held = (now.k.all.heldPct ?? 0) - (best.k.all.heldPct ?? 0),
    what = and([
      ...(best.moved ? [`rebooking ${n} of ${Math.round(loads)} trucks`] : []),
      ...(steps.some(s => s.key !== 'cap' && s.key !== 'roster' && !s.key.startsWith('shift'))
        ? ['adjusting the team']
        : []),
      ...(starts ? [rosterOf(b) ? 'letting crews start at different times' : 'giving all crews the whole shift'] : []),
      ...(steps.some(s => s.key.startsWith('shift')) ? ['moving the shift'] : []),
    ]),
    money =
      Math.abs(less) < 50
        ? 'for the same money'
        : less > 0
          ? `and saves ${dollars(less)} a day`
          : `for ${dollars(-less)} a day more`,
    extra = people.k.cost - best.k.cost;
  return {
    steps,
    good: near,
    title:
      now.miss < 1.5 * NEAR && near && less >= 50
        ? `You can save ${dollars(less)} a day`
        : `${met ? 'All of it' : near ? 'Nearly all of it' : best.miss < now.miss * 0.4 ? 'Most of it' : 'Some of it'}${less >= 50 ? `, and save ${dollars(less)} a day` : ''}`,
    text: [
      Math.abs(held) >= 1
        ? `${what[0].toUpperCase()}${what.slice(1)} takes the trucks held past free time from ${share(now.k.all.heldPct)} to ${share(best.k.all.heldPct)}, ${money}.`
        : `${what[0].toUpperCase()}${what.slice(1)} does the same work ${money}.`,
      best.moved && !off(people.miss) && met && extra > 50
        ? `With the bookings as they are, the same result costs ${dollars(extra)} a day more in staff.`
        : '',
      met ? '' : near ? left : `${left} That takes a change to the site.`,
    ]
      .filter(Boolean)
      .join(' '),
  };
}
