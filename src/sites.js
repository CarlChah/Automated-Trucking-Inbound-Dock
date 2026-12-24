// Which site first? Works out the business case of every site in a file, and where a limited amount of money does the most.
import { account, makeCase, staffedSite } from './case.js';
import { DEFAULTS, RANGES } from './config.js';
import { workdays } from './data.js';
import { ROW_HEAD, UNSEEN, canMatch, matchSite, rowsOf } from './match.js';
import { rng, sampleDay } from './schedule.js';

const within = (key, v) => Math.min(RANGES[key][1], Math.max(RANGES[key][0], Math.round(v)));
// Doors, stalls and van bays that a site with this many trucks a day usually has here, until somebody says how many there are.
export const roomFor = trucks => ({
  doors: within('doors', trucks / 6),
  stalls: within('stalls', trucks * 0.35),
  vanBays: within('vanBays', trucks / 4),
});

// The most trucks a day that this many doors can take in here.
export const MOST = 100;
// The same kind of site for another number of trucks a day: more or fewer doors, stalls, people and machines.
export function sizeFor(cfg, trucks) {
  const by = trucks / DEFAULTS.volume,
    room = roomFor(trucks),
    out = { ...room, autoDoors: within('autoDoors', (cfg.autoDoors / cfg.doors) * room.doors), roster: '' };
  for (const k of ['yardTractors', 'crews', 'lifts', 'sorters', 'robots', 'caseRobots', 'carts', 'sortRobots'])
    if (cfg[k]) out[k] = within(k, Math.max(1, Math.ceil(cfg[k] * by - 0.2)));
  return out;
}

// What a file with this many trucks a day does to a site whose doors nobody has set yet. → { set, text }, or null when they fit
export function fitTo(cfg, trucks) {
  const full = trucks > MOST;
  if (trucks <= 8.5 * cfg.doors || (!full && (cfg.doors !== DEFAULTS.doors || cfg.stalls !== DEFAULTS.stalls)))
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

// One site: what it is like today, and what the plan for it brings.
// site: { name, days, room }. at(n, volume) → days to simulate. from: trucks a day. → null when it was stopped.
export async function siteCase(site, at, from, cfg, figures, { onStep = () => true, ...rest } = {}) {
  const own = { ...cfg, ...roomFor(from), ...site.room },
    known = canMatch(site.days),
    match = known
      ? await matchSite(workdays(site.days), own, { ...rest, onStep: p => onStep({ part: p * 0.15 }) })
      : null;
  if (known && !match) return null;
  const today = match ? match.site : staffedSite(own, at(1, from)),
    c = await makeCase(
      v => at(1, v),
      today,
      { ...figures, start: 'mine' },
      {
        ...rest,
        from,
        short: true,
        unknown: match ? UNSEEN : [],
        onStep: ({ part }) => onStep({ part: known ? 0.15 + part * 0.85 : part }),
      },
    );
  if (!c) return null;
  const m = account(c.steps.rows, c.asIs, c.f),
    now = c.asIs.reduce((a, r) => a + r.run.total, 0);
  return { name: site.name, trucks: from, cfg: today, match, c, m, now, pays: m.put > 0 && m.net > 0 && m.now > 0 };
}

// The sites in the order in which money does the most: today's money gained for each $1 spent. The ones that do not pay back come last.
export const ranked = list =>
  [...list].sort((a, b) => b.pays - a.pays || (a.pays ? b.m.now / b.m.put - a.m.now / a.m.put : b.m.net - a.m.net));

// The sites to do with this much money: of all the ways to spend it, the one that brings the most in today's money.
export function spend(list, budget) {
  const open = list.filter(s => s.pays);
  let best = { sites: [], now: 0, put: 0, net: 0 };
  for (let way = 1; way < 2 ** open.length; way++) {
    const sites = open.filter((_, i) => way & (1 << i)),
      put = sites.reduce((a, s) => a + s.m.put, 0);
    if (put > budget + 1) continue;
    const now = sites.reduce((a, s) => a + s.m.now, 0);
    if (now > best.now) best = { sites, now, put, net: sites.reduce((a, s) => a + s.m.net, 0) };
  }
  return best;
}

/* ---------- a made-up company ---------- */
const COMPANY = [
  {
    name: 'North hub',
    trucks: 44,
    pattern: 'morning',
    set: { crews: 5, rate: 27, gateManual: 6, lifts: 4, sorters: 6 },
  },
  { name: 'River terminal', trucks: 33, pattern: 'twin', set: { crews: 5, rate: 26, gateManual: 5 } },
  { name: 'South depot', trucks: 26, pattern: 'steady', set: { crews: 3, rate: 28, gateManual: 4 } },
  { name: 'Airport depot', trucks: 19, pattern: 'night', set: { crews: 3, rate: 30, gateManual: 6, shiftHours: 24 } },
  { name: 'Old town depot', trucks: 9, pattern: 'steady', set: { crews: 1, rate: 34, gateManual: 5 } },
];
// Three days at each of its sites, in one file.
export function sampleCompany(cfg) {
  const rows = COMPANY.flatMap(({ name, trucks, pattern, set }, n) => {
    const R = rng(90 + n),
      days = ['2026-11-17', '2026-11-18', '2026-11-19'].map((date, i) => ({
        date,
        base: sampleDay(810 + n * 10 + i, trucks + Math.round((R() - 0.5) * 4), pattern),
        seed: 810 + n * 10 + i,
      })),
      site = { ...staffedSite({ ...cfg, ...roomFor(trucks) }, days), shiftStart: 6, shiftHours: 16, ...set };
    return rowsOf(days, site, R).map(r => [name, ...r]);
  });
  return { name: 'sample-company.csv', madeUp: true, headers: ['Site', ...ROW_HEAD], rows, line: 2 };
}
