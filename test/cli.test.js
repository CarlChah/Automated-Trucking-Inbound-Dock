import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { HELP, answer } from '../cli.js';
import { DEFAULTS } from '../src/config.js';
import { sampleMonth } from '../src/facts.js';
import { sampleDay } from '../src/schedule.js';
import { sampleCompany } from '../src/sites.js';
import { csv } from '../src/ui/csv.js';
import { clock } from '../src/time.js';

const file = table => ({ read: async () => new TextEncoder().encode(csv([table.headers, ...table.rows])) });
const month = file(sampleMonth(DEFAULTS)),
  bookings = (n, name = 'Carrier A') =>
    file({
      headers: ['Date', 'Load', 'Carrier', 'Appointment', 'Pallets'],
      rows: sampleDay(2026, n).map((t, i) => ['2026-11-17', `L${i}`, name, clock(t.appt), t.pallets]),
    }),
  TODAY = 'crews=4&robots=0&caseRobots=0&share=0&avMode=door&autoGate=false&autoYard=false';

test('typed without anything, or wrong, it says what to type', async () => {
  assert.equal(await answer([]), HELP);
  assert.equal(await answer(['case', 'a.csv', '--help']), HELP);
  const wrong = async (args, words, io = month) => assert.rejects(answer(args, io), e => words.test(e.message));
  await wrong(['cost', 'a.csv'], /not one of: today, tonight, routes, case/);
  await wrong(['toString', 'a.csv'], /not one of/);
  await wrong(['today'], /Which file/);
  await wrong(['today', 'a.csv', '--site'], /needs a value/);
  await wrong(['today', 'a.csv', '--sight', 'x'], /not an option/);
  await wrong(['today', 'a.doc'], /Excel \(\.xlsx\) or CSV/);
  await wrong(['tonight', 'a.csv', '--site', 'nothing'], /not a link or a code/);
  await wrong(['tonight', 'a.csv', '--site', TODAY, '--day', '2031-01-01'], /no 2031-01-01 in the file/);
  await wrong(['today', 'a.csv'], /cannot be read/, {
    read: async () => {
      throw new Error('ENOENT');
    },
  });
  await wrong(['today', 'a.csv'], /really came and left/, bookings(20));
});

test('the example files work, and the evening plan learns the site from the gate log', async () => {
  const at = name => fileURLToPath(new URL(`../examples/${name}`, import.meta.url)),
    said = await answer(['today', at('gate-log.csv')]);
  assert.match(said, /36 of every 100 trucks stay longer than 2 hours/);
  const plan = await answer(['tonight', at('tomorrow.csv'), '--like', at('gate-log.csv')]);
  assert.match(plan, /10 of 34 trucks will probably stay too long. Two calls make it 4/);
  assert.match(plan, /A site that fits the times in gate-log.csv: 6 doors, 5 crews/);
  assert.match(
    await answer(['tonight', at('tomorrow.csv'), '--like', at('gate-log.csv'), '--site', 'doors=9']),
    /in gate-log.csv: 9 doors/,
  );
  await assert.rejects(
    answer(['tonight', at('tomorrow.csv'), '--like', at('tomorrow.csv')]),
    /--like needs a file with the times/,
  );
});

test('--print writes the page for the dock, the meeting or the carriers', async () => {
  const at = name => fileURLToPath(new URL(`../examples/${name}`, import.meta.url)),
    print = async (...args) => {
      let page = null;
      const said = await answer([...args, '--print', 'out.html'], { write: async (to, html) => (page = [to, html]) });
      return { said, page };
    };
  for (const [args, words] of [
    [['today', at('gate-log.csv')], '36 of every 100 trucks stay longer than 2 hours'],
    [['tonight', at('tomorrow.csv'), '--site', TODAY], 'Monday, November 2, 2026'],
    [['routes', at('gate-log.csv'), '--site', TODAY], 'loads a week for trucks without a driver'],
  ]) {
    const { said, page } = await print(...args);
    assert.match(said, /The page to print is in out\.html\.$/);
    assert.equal(page[0], 'out.html');
    assert.ok(page[1].includes(words), words);
    assert.doesNotMatch(page[1], /undefined|NaN|\[object/);
  }
  const none = await answer(['routes', 'a.csv', '--site', TODAY, '--print', 'out.html'], bookings(40));
  assert.match(none, /There is nothing to print/);
  await assert.rejects(
    answer(['today', at('gate-log.csv'), '--print', 'x.html'], {
      write: async () => {
        throw new Error('EACCES');
      },
    }),
    /x\.html cannot be written/,
  );
});

test('what the file says comes without a site', async () => {
  const text = await answer(['today', 'log.csv'], month);
  assert.match(text, /^\d+ of every 100 trucks stay longer than 2 hours/);
  assert.doesNotMatch(text, /doors/);
  const { answer: a } = JSON.parse(await answer(['today', 'log.csv', '--json'], month));
  assert.ok(a.trucks > 500 && a.heldPercent > 0 && a.costPerDay > 0);
});

test('who to call tonight, in words and for another program', async () => {
  const args = ['tonight', 'b.csv', '--site', `https://example.test/handoff.html#${TODAY}`],
    text = await answer(args, bookings(40)),
    { site, answer: a } = JSON.parse(await answer([...args, '--json'], bookings(40)));
  assert.equal(a.date, '2026-11-17');
  assert.ok(a.calls.length > 0 && a.heldWith < a.heldWithout);
  for (const c of a.calls) assert.ok(text.includes(`Come at ${c.to}, not at ${c.from}.`));
  assert.equal(a.doors.length, a.trucks);
  // the site it used, given back, is the same site
  assert.deepEqual(JSON.parse(await answer(['tonight', 'b.csv', '--site', site, '--json'], bookings(40))).answer, a);
});

test('a name in the file cannot steer the terminal', async () => {
  const text = await answer(['tonight', 'b.csv', '--site', TODAY], bookings(40, 'Bad\u001b[2J\u0007 Carrier'));
  assert.match(text, /Bad \[2J {1,2}Carrier/);
  assert.doesNotMatch(text, /[\u0000-\u0009\u000b-\u001f]/);
});

test('of a file with several sites, one has to be named', async () => {
  const company = file(sampleCompany(DEFAULTS));
  await assert.rejects(answer(['today', 'c.csv'], company), /5 sites\. Add --only with one of: .*North hub/);
  await assert.rejects(answer(['today', 'c.csv', '--only', 'Nowhere'], company), /--only can be/);
  assert.match(await answer(['today', 'c.csv', '--only', 'North hub'], company), /trucks stay/);
});

test('the business case, from a file to the steps', async () => {
  const { answer: a } = JSON.parse(await answer(['case', 'b.csv', '--site', TODAY, '--json'], bookings(18)));
  assert.equal(a.trucks, 18);
  assert.equal(a.yearsAsIs.length, 5);
  assert.ok(a.steps.every(s => s.year >= 1 && s.year <= 5 && s.name && s.cost >= 0));
});
