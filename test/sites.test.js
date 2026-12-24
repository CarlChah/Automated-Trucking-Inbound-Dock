import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, SETUPS, cleanConfig } from '../src/config.js';
import { MAX_SITES, buildDays, companyIn, guessColumns, readTable, sitesIn, typicalDay } from '../src/data.js';
import { defaults } from '../src/figures.js';
import { resizeDay } from '../src/schedule.js';
import { ranked, sampleCompany, siteCase, spend } from '../src/sites.js';
import { MOST, fitTo, roomFor, setupFor, sizeFor } from '../src/size.js';
import { curveOf, sitesBrief, sitesSheet, sitesVerdict, standing } from '../src/ui/ranking.js';

const read = text => readTable('a.csv', new TextEncoder().encode(text));
const plan = (name, put, net, now = net * 0.7) => ({
  name,
  trucks: 20,
  cfg: { doors: 4, stalls: 8 },
  match: null,
  now: 9e6,
  m: { put, net, now, back: net > 0 ? 2 : null, most: put },
  c: { f: defaults(), steps: { list: [], rows: [{ cfg: DEFAULTS }] }, asIs: [{ cfg: DEFAULTS }] },
  pays: put > 0 && net > 0 && now > 0,
});

test('a file with several sites is split, and one without stays as it was', async () => {
  const table = await read(
      'Site,Appointment,Pallets,Date\nB,08:00,20,2026-11-16\nA,09:00,20,2026-11-16\nB,10:00,x,2026-11-16\nB,11:00,20,2026-11-17\n,12:00,20,2026-11-17\n',
    ),
    map = guessColumns(table.headers, table.rows);
  assert.equal(map.site, 0);
  assert.deepEqual(
    sitesIn(table, map).map(s => [s.name, s.rows]),
    [
      ['B', 3],
      ['A', 1],
      ['No site name', 1],
    ],
  );
  const b = buildDays(table, map, 'B');
  assert.deepEqual(
    b.days.map(d => d.trucks.length),
    [1, 1],
  );
  assert.match(b.problems.join(), /Row 4: "x"/, 'rows keep the number they have in the file');
  assert.equal(buildDays(table, map).used, 4, 'without a site, every row counts');
  const c = companyIn(table, map);
  assert.deepEqual([c.site, c.sites.length], ['B', 3]);

  const one = await read('Site,Appointment,Pallets\nA,08:00,20\nA,09:00,20\n');
  assert.deepEqual(sitesIn(one, guessColumns(one.headers, one.rows)), []);
  assert.equal(companyIn(one, guessColumns(one.headers, one.rows)), null);
  const minutes = await read('Minutes on site,Appointment,Pallets\n40,08:00,20\n55,09:00,20\n');
  assert.equal(
    guessColumns(minutes.headers, minutes.rows).site,
    undefined,
    'minutes on site are not the name of a site',
  );
  const many = await read(
    `Site,Appointment,Pallets\n${Array.from({ length: 30 }, (_, i) => `S${i},08:00,20`).join('\n')}\n`,
  );
  assert.equal(companyIn(many, guessColumns(many.headers, many.rows)).sites.length, MAX_SITES);
});

test('money goes where it brings the most', () => {
  const a = plan('A', 4e6, 6e6),
    b = plan('B', 2e6, 4e6),
    c = plan('C', 3e6, 2.5e6),
    d = plan('D', 1e6, -5e5),
    all = [c, d, a, b];
  assert.deepEqual(
    ranked(all).map(s => s.name),
    ['B', 'A', 'C', 'D'],
  );
  const names = budget =>
    spend(all, budget)
      .sites.map(s => s.name)
      .sort()
      .join('');
  assert.equal(names(1e6), '', 'a site that does not pay back is never bought');
  assert.equal(names(2e6), 'B');
  assert.equal(names(4e6), 'A', 'one big site can beat the best one for each dollar');
  assert.equal(names(5e6), 'BC');
  assert.equal(names(6e6), 'AB');
  assert.equal(names(9e6), 'ABC');
  assert.equal(spend(all, 6e6).put, 6e6);
  // the line in the chart ends where all the money is spent
  assert.deepEqual(curveOf(all).at(-1), { name: 'C', x: 9e6, y: 12.5e6 });
  assert.deepEqual(
    standing(all, 2e6).rows.map(s => s.state),
    ['now', 'later', 'later', 'no'],
  );
});

test('the ranking in words', () => {
  const all = [plan('A', 4e6, 6e6), plan('B', 2e6, 4e6), plan('D', 1e6, -5e5)];
  assert.match(sitesVerdict(all, 6e6).title, /Start with B, then A/);
  assert.match(sitesVerdict(all, 6e6).text, /^Two of three sites .* \$6\.0 million .* \$10 million better off/);
  assert.match(sitesVerdict(all, 2e6).title, /Get B ready first/);
  assert.match(sitesVerdict(all, 1e6).text, /smallest plan .* B: \$2\.0 million/);
  assert.match(sitesVerdict([all[2], plan('E', 0, 0)], 0).title, /Do not buy anything/);
});

test('names from a file stay text, on paper and in a spreadsheet', () => {
  const list = [plan('<img src=x onerror=alert(1)>', 4e6, 6e6), plan('=HYPERLINK("http://x","y")', 2e6, 4e6)],
    html = sitesBrief(list, 9e6, { source: 'from uploaded data', date: 'today' }),
    csv = sitesSheet(list, 9e6).split('\n');
  assert.ok(!/<img|<script/.test(html));
  assert.match(csv[1], /^1,"'=HYPERLINK/);
  assert.equal(csv.length, 3);
});

test('one site of the made-up company, from its rows to its plan', async () => {
  const table = sampleCompany(DEFAULTS),
    found = companyIn(table, guessColumns(table.headers, table.rows));
  assert.equal(found.sites.length, 5);
  assert.ok(found.sites.every(s => !s.problems.length && s.days.length === 3));
  const site = found.sites.find(s => s.name === 'Airport depot'),
    day = typicalDay(site.days),
    at = (n, v) => [{ base: resizeDay(day.trucks, v, 1), seed: 1 }],
    r = await siteCase(site, at, day.trucks.length, DEFAULTS, defaults());
  assert.equal(r.match.fit, 'good');
  assert.equal(r.cfg.doors, roomFor(day.trucks.length).doors);
  assert.ok(r.now > 0 && Number.isFinite(r.m.net));
  // somebody who knows the site says how many doors it has
  const wide = await siteCase({ ...site, room: { doors: 9 } }, at, day.trucks.length, DEFAULTS, defaults());
  assert.equal(wide.c.today.doors, 9);
  assert.equal(await siteCase(site, at, day.trucks.length, DEFAULTS, defaults(), { onStep: () => false }), null);
});

test('a site that nobody has set up grows with the file, and one that somebody has stays as it is', () => {
  const start = cleanConfig({ ...DEFAULTS, ...SETUPS.today.set }),
    big = fitTo(start, 80);
  assert.equal(fitTo(start, 40), null);
  assert.equal(fitTo(start, 12), null); // a small file does not take doors away
  assert.equal(big.set.doors, 12);
  assert.equal(big.set.crews, Math.ceil(start.crews * 2));
  assert.match(big.text, /^80 trucks a day are too many for 6 doors\. .*: 12 doors, \d+ crews/);
  assert.equal(fitTo({ ...start, doors: 7 }, 80), null);
  assert.equal(fitTo({ ...start, stalls: 9 }, 80), null);
  const own = cleanConfig({ ...start, ...big.set });
  assert.equal(own.doors, 12);
  assert.equal(own.roster, '');
  assert.equal(fitTo(own, 80), null);
});

test('a site bigger than the tool can take is told so, whatever the set-up', () => {
  const over = fitTo({ ...DEFAULTS, doors: 9 }, MOST + 10);
  assert.match(over.text, /^110 trucks a day are more than 12 doors can take/);
  assert.equal(over.set.doors, 12);
});

test('a sized site has machines only where the old one had them', () => {
  const set = sizeFor({ ...DEFAULTS, crews: 0, robots: 2, autoDoors: 3 }, 80);
  assert.equal(set.crews, undefined);
  assert.equal(set.robots, 4);
  assert.equal(set.autoDoors, 6);
});

test('a ready-made site next to a busy one gets the people and machines for its trucks', () => {
  assert.equal(setupFor('today', 40), SETUPS.today.set);
  assert.equal(setupFor('dark', 50), SETUPS.dark.set);
  const busy = setupFor('today', 80);
  assert.equal(busy.crews, SETUPS.today.set.crews * 2);
  assert.equal(busy.doors, undefined, 'the doors are those of the client');
  assert.equal(setupFor('dark', 80).crews, 0);
});
