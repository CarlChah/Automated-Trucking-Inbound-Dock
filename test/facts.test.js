import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../src/config.js';
import { buildDays, guessColumns } from '../src/data.js';
import { SLOW, bills, facts, sampleMonth } from '../src/facts.js';
import { factsBrief, factsSteps, factsWords } from '../src/ui/facts.js';

const FREE = { free: 120, rate: 75 };
// one truck: when it was booked, how late it came, how long it stayed
const truck = (appt, fixedStay, fixedOffset = 0, carrier = 'North') => ({ appt, fixedStay, fixedOffset, carrier });
const month = () => {
  const table = sampleMonth(DEFAULTS);
  return buildDays(table, guessColumns(table.headers, table.rows)).days;
};

test('times on site are counted from the arrival, not from the booking', () => {
  const f = facts(
    [
      { date: '2026-11-16', trucks: [truck(480, 60, -40), truck(480, 180, 0), truck(600, 121, 45), truck(700, null)] },
      { date: '2026-11-17', trucks: [truck(480, 120, 0)] },
    ],
    FREE,
  );
  assert.equal(f.trucks, 4); // without a departure a truck says nothing
  assert.equal(f.held, 50); // 120 minutes is not past 2 hours
  assert.ok(Math.abs(f.hours - 61 / 60 / 2) < 1e-9);
  assert.equal(f.cost, f.hours * 75);
  assert.deepEqual(
    [f.booked.early, f.booked.onTime, f.booked.late].map(g => g.trucks),
    [1, 2, 1],
  );
  // 07:20 to 08:20, 08:00 to 11:00 and 10:45 to 12:46
  assert.deepEqual(
    [16, 20, 22, 25].map(s => f.site.most[s]),
    [2, 1, 1, 1],
  );
  assert.equal(f.site.usual[17], 1); // one on the first day, one on the second
});

test('a bill for waiting starts at the booking when a truck comes early', () => {
  const days = [
      {
        date: '2026-11-16',
        trucks: [
          truck(480, 180, -40, 'South'), // 07:20 to 10:20: 60 minutes past two hours, 20 of them after its booking
          truck(480, 130, -60, 'South'), // it left 70 minutes after its booking
          truck(600, 150, 0),
          truck(700, 240, 45),
          truck(700, 90, 45),
        ],
      },
    ],
    list = bills(days, FREE);
  assert.deepEqual(
    list.map(b => [b.carrier, b.booked, b.came, b.left, b.past, b.why]),
    [
      ['North', 600, 600, 750, 30, ''],
      ['North', 700, 745, 985, 120, 'late'],
      ['South', 480, 440, 620, 20, 'early'],
      ['South', 480, 420, 550, 0, 'early'],
    ],
  );
  const f = facts(days, FREE),
    owed = list.reduce((a, b) => a + b.dollars, 0);
  assert.equal(owed, (170 / 60) * 75);
  assert.ok(Math.abs(f.bill.owed - owed) < 1e-9 && Math.abs(f.bill.late - 150) < 1e-9);
  assert.equal(f.cost, (220 / 60) * 75);
  const said = factsSteps(f, 10, { matched: true }).find(s => s.act === 'bills');
  assert.match(
    said.text,
    /Then \$60 of the \$300 a day is not owed\. The list says which trucks\. Another \$150 a day is from trucks that came/,
  );
  // a file without the booked times cannot say it
  assert.equal(facts([{ date: '2026-11-16', trucks: [truck(480, 300), truck(500, 300)] }], FREE).bill, null);
});

test('a truck that stays past midnight is there the next morning, when that day is in the file', () => {
  const days = date => [
    { date: '2026-11-16', trucks: [truck(1380, 120)] },
    { date, trucks: [truck(600, 30)] },
  ];
  assert.equal(facts(days('2026-11-17'), FREE).site.most[0], 1);
  assert.equal(facts(days('2026-11-18'), FREE).site.most[0], 0);
});

test('the busy hours are named only when they hold more than their share', () => {
  const day = stay => [{ date: '2026-11-16', trucks: Array.from({ length: 24 }, (_, h) => truck(h * 60, stay(h))) }];
  assert.equal(
    facts(
      day(() => 200),
      FREE,
    ).when,
    null,
  );
  assert.equal(
    facts(
      day(() => 30),
      FREE,
    ).when,
    null,
  );
  const { when } = facts(
    day(h => (h === 9 || h === 10 ? 200 : 60)),
    FREE,
  );
  assert.deepEqual([when.from, when.over >= 0.5], [9, true]);
  const words = factsWords(
    facts(
      day(h => (h > 7 && h < 12 ? 200 : 60)),
      FREE,
    ),
    10,
  );
  assert.match(words.title, /^17 of every 100 trucks stay longer than 2 hours$/);
  assert.match(words.text, /arrive between 08:00 and 10:00/);
});

test('a carrier is not blamed for the hour it comes at', () => {
  // everybody waits at ten. Late Co always comes at ten. Slow Co comes at eight and is held, nobody else is
  const trucks = [];
  for (let i = 0; i < 40; i++) {
    trucks.push(truck(600, i % 5 ? 200 : 60, 0, 'Late Co'), truck(600, i % 5 ? 200 : 60, 0, 'North'));
    trucks.push(truck(480, i % 5 ? 60 : 200, 0, 'North'), truck(480, i % 2 ? 200 : 60, 0, 'Slow Co'));
  }
  const f = facts([{ date: '2026-11-16', trucks }], FREE),
    of = name => f.carriers.find(c => c.name === name);
  assert.equal(of('Late Co').held, 80);
  assert.ok(Math.abs(of('Late Co').expected - 80) < 2);
  assert.equal(of('Late Co').verdict, null);
  assert.equal(of('Slow Co').held, 50);
  assert.equal(of('Slow Co').verdict, 'slow');
  const steps = factsSteps(f, 10, { matched: true });
  assert.deepEqual(
    steps.filter(s => /^Talk to/.test(s.title)).map(s => s.title),
    ['Talk to Slow Co'],
  );
});

test('the made-up month: the one carrier with a problem is found, and no other', () => {
  const f = facts(month(), FREE);
  assert.deepEqual(
    f.carriers.filter(c => c.verdict).map(c => [c.name, c.verdict]),
    [[SLOW, 'slow']],
  );
  assert.equal(f.map.rows.length, 5);
  assert.equal(f.when.from, 9);
  // a week is too thin for a map by weekday
  assert.equal(facts(month().slice(0, 5), FREE).map.rows.length, 1);
});

test('the page to print is safe, whatever the carriers are called', () => {
  const days = month();
  days[0].trucks[0].carrier = '<img src=x onerror=alert(1)>';
  const f = facts(days, { ...FREE, free: 0.5 }), // so that everyone is held, and this carrier is in the list
    page = factsBrief(f, factsWords(f, 10), factsSteps(f, 10, { matched: false }), {
      source: '<b>a.csv',
      date: 'today',
    });
  assert.doesNotMatch(page, /<img|<b>a\.csv/);
  assert.match(page, /&#60;b&#62;a\.csv/);
  assert.match(page, /&#60;img/);
});
