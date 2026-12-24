// How big a site is for the trucks it gets: doors, stalls, people and machines.
import { DEFAULTS, RANGES, SETUPS } from './config.js';

const BUSY = 8.5; // trucks a day at each door, before the ready-made sites cannot take them any more
const TEAM = ['yardTractors', 'crews', 'lifts', 'sorters', 'robots', 'caseRobots', 'carts', 'sortRobots'];
export const MOST = 100; // the most trucks a day that this many doors can take in here

const within = (key, v) => Math.min(RANGES[key][1], Math.max(RANGES[key][0], Math.round(v)));

// Doors, stalls and van bays that a site with this many trucks a day usually has here, until somebody says how many there are.
export const roomFor = trucks => ({
  doors: within('doors', trucks / 6),
  stalls: within('stalls', trucks * 0.35),
  vanBays: within('vanBays', trucks / 4),
});

// The same people and machines, for another number of trucks a day than the usual one.
const teamFor = (cfg, trucks) =>
  Object.fromEntries(
    TEAM.filter(k => cfg[k]).map(k => [
      k,
      within(k, Math.max(1, Math.ceil((cfg[k] * trucks) / DEFAULTS.volume - 0.2))),
    ]),
  );

// The same kind of site for another number of trucks a day.
export function sizeFor(cfg, trucks) {
  const room = roomFor(trucks);
  return {
    ...room,
    autoDoors: within('autoDoors', (cfg.autoDoors / cfg.doors) * room.doors),
    ...teamFor(cfg, trucks),
    roster: '',
  };
}

// One of the ready-made sites, with the people and machines for these trucks. How many doors there are is up to the client.
export function setupFor(key, trucks) {
  const { set } = SETUPS[key];
  return trucks > BUSY * DEFAULTS.doors ? { ...set, ...teamFor(set, trucks) } : set;
}

export const perDay = days => days.reduce((a, d) => a + d.base.length, 0) / Math.max(1, days.length);

// What a file with this many trucks a day does to a site whose doors nobody has set yet. → { set, text }, or null when they fit
export function fitTo(cfg, trucks) {
  const full = trucks > MOST;
  if (trucks <= BUSY * cfg.doors || (!full && (cfg.doors !== DEFAULTS.doors || cfg.stalls !== DEFAULTS.stalls)))
    return null;
  const set = sizeFor(cfg, trucks),
    many = (n, one) => (n ? `, ${n} ${one}${n === 1 ? '' : 's'}` : '');
  return {
    set,
    text: full
      ? `${trucks} trucks a day are more than ${RANGES.doors[1]} doors can take, and Handoff has no bigger site. "Your trucks today" and "Which loads first?" count all of them. For the other answers, send one building or one group of doors.`
      : `${trucks} trucks a day are too many for ${cfg.doors} doors. Handoff sizes the site for them: ${set.doors} doors${many(set.crews, 'crew')}${many(set.robots, 'pallet robot')}. Change that in Set up.`,
  };
}
