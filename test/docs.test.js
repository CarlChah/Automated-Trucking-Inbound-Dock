// The numbers in the README and the docs are what the tool says today. When a change moves one, this says which.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askRoute, routeTimes } from '../src/answers.js';
import { BUSINESSES } from '../src/business.js';
import { makeCase } from '../src/case.js';
import { DEFAULTS, SETUPS, cleanConfig } from '../src/config.js';
import { buildDays, guessColumns, workdays } from '../src/data.js';
import { facts, sampleMonth } from '../src/facts.js';
import { defaults } from '../src/figures.js';
import { askFree } from '../src/free.js';
import { sampleDay } from '../src/schedule.js';
import { average } from '../src/score.js';
import { big, optionTable, riskWords, verdict } from '../src/ui/brief.js';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'),
  README = read('README.md'),
  days = (cfg, n, v = cfg.volume) =>
    Array.from({ length: n }, (_, i) => ({ base: sampleDay(2026 + i, v, cfg.pattern), seed: 2026 + i })),
  minutes = v => {
    const m = Math.round(v);
    return v < 100 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
  };

// The first table after a heading: { name of the row: [cells] }
function table(text, heading) {
  const lines = text.slice(text.indexOf(heading)).split('\n'),
    first = lines.findIndex(l => l.startsWith('|')),
    rest = lines.slice(first),
    end = rest.findIndex(l => !l.startsWith('|')),
    out = {};
  for (const line of rest.slice(2, end)) {
    const [name, ...cells] = line
      .slice(1, -1)
      .split('|')
      .map(x => x.replaceAll('**', '').trim());
    out[name] = cells;
  }
  return out;
}

test('four sites, the same trucks', () => {
  const said = table(read('docs/numbers.md'), '## Four sites'),
    found = Object.values(SETUPS).map(s => {
      const cfg = cleanConfig({ ...DEFAULTS, ...s.set });
      return { cfg, ...average(days(cfg, 10), cfg) };
    }),
    rows = {
      'Driverless trucks': k => `${k.cfg.share}%`,
      'Truck time on site': k => minutes(k.all.turn),
      'Trucks held past 2 h free time': k => `${Math.round(k.all.heldPct)}%`,
      'From truck gate to a leaving van': k => minutes(k.vans.handoff),
      'Vans leaving on time': k => `${Math.round(k.vans.onTime)}%`,
      'Staff hours a day': k => String(Math.round(k.laborHours)),
      'Cost a day': k => `$${(Math.round(k.cost / 10) * 10).toLocaleString('en-US')}`,
    };
  assert.deepEqual(Object.keys(said), Object.keys(rows), 'every row is checked');
  for (const [name, f] of Object.entries(rows)) assert.deepEqual(said[name], found.map(f), name);
});

test('what holds a truck up', () => {
  const said = read('docs/numbers.md'),
    of = (key, set) => {
      const cfg = cleanConfig({ ...DEFAULTS, ...SETUPS[key].set, ...set });
      return average(days(cfg, 10), cfg);
    },
    hub = of('hub'),
    alone = of('hub', { arm: false, nightHands: false }),
    people = of('hub', { arm: false, nightHands: true });
  assert.match(said, /the average visit grows from 49 minutes to over 4 hours/);
  assert.ok(Math.round(hub.all.turn) === 49 && alone.all.turn > 240, `${hub.all.turn}, ${alone.all.turn}`);
  assert.match(said, /for about \$800 a day more than robot arms/);
  assert.equal(Math.round((people.cost - hub.cost) / 100), 8);
  assert.match(said, /adds an hour to every visit at the conventional site\. At the lights-out hub it adds nothing/);
  assert.equal(Math.round((of('today', { outbound: 40 }).all.turn - of('today').all.turn) / 10), 6);
  assert.ok(of('dark', { outbound: 40 }).all.turn < of('dark').all.turn + 1);
});

test('how many trucks do the work of how many', async () => {
  const of = async cfg => askRoute(await routeTimes(days(cfg, 4), cfg), cfg, cfg.volume).title;
  const hub = await of(cleanConfig({ ...DEFAULTS, ...SETUPS.dark.set }));
  assert.ok(read('docs/numbers.md').includes(`${hub} with one driver each`), hub);
  const carrier = await of(BUSINESSES.carrier.cfg);
  assert.ok(README.includes(`${carrier}, if the site lets them go quickly`), carrier);
});

test('what the made-up month says about bills for waiting', () => {
  const { headers, rows } = sampleMonth(DEFAULTS),
    month = workdays(buildDays({ headers, rows }, guessColumns(headers, rows)).days),
    f = facts(month, { free: DEFAULTS.free, rate: DEFAULTS.detRate }),
    off = Math.round((f.cost - f.bill.owed) / 10) * 10;
  assert.ok(read('docs/your-data.md').includes(`In the made-up month, that takes $${off} a day off`), String(off));
});

test('what the grocer can fix for free', async () => {
  const { cfg } = BUSINESSES.grocer,
    r = await askFree(days(cfg, 6), cfg);
  assert.match(r.text, /Rebooking 10 of 52 trucks.* from 33% to 8%, and saves \$970 a day/);
  assert.match(README, /Another time for 10 trucks a day.* take it to 8%, and save \$970 a day/);
});

test('the business case for the site it starts with', async () => {
  const text = read('docs/business-case.md'),
    said = table(text, 'With the default inputs'),
    cfg = cleanConfig({ ...DEFAULTS, ...SETUPS.dark.set }),
    c = await makeCase(v => days(cfg, 2, v), cfg, defaults()),
    { list, rows } = optionTable(c),
    five = list.slice(0, 5); // the sixth is the set-up on the page
  for (const [name, cells] of Object.entries(said)) {
    const row = rows.find(r => r[0] === name);
    assert.ok(row, `the tool has no row "${name}"`);
    const [, get, show] = row;
    assert.deepEqual(
      cells,
      five.map(o => (get(o) == null ? '' : show(get(o), o))),
      name,
    );
  }
  const v = verdict(c);
  assert.equal(v.title, 'Put in $3.3 million, get it back in 2.6 years');
  assert.match(v.text, /Start a year later, and \$2\.4 million of that is gone\. 7 of 9 steps/);
  assert.match(README, /Seven of the nine steps/);
  assert.match(README, /\$2\.4M of the \$4\.3M/);
  // what could go wrong, and what is free
  const left = name => riskWords(c).find(x => x.name === name).net,
    free = list.find(o => o.name === 'What is free').m.net;
  assert.ok(text.includes(`$${Math.round(left('Only half of the staff saving comes true') / 1e4)}0,000 is left`));
  assert.ok(text.includes(`still worth ${big(left('You fix what is free first'), true)} more`));
  const { then } = c.risks.find(r => r.key === 'peak');
  assert.ok(
    text.includes(`${Math.round(then.plan.held)}% of trucks are held in year 5, and ${Math.round(then.asIs.held)}% if`),
  );
  for (const x of [README, text])
    assert.ok(x.includes(`save $${Math.round(free / 1000)},000 before anything is bought`));
});
