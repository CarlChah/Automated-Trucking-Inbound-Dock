import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../src/config.js';
import { buildDays, guessColumns, readDate, readTable, readTime, templateCsv, templateXlsx } from '../src/data.js';
import { sampleDay } from '../src/schedule.js';
import { buildDay } from '../src/score.js';

const load = async (text, name = 'a.csv') => {
  const t = await readTable(name, typeof text === 'string' ? new TextEncoder().encode(text) : text);
  return buildDays(t, guessColumns(t.headers));
};

const days = ['2026-11-16', '2026-11-17'].map((date, i) => ({
  date,
  trucks: buildDay(sampleDay(i, 12), { ...DEFAULTS, share: 40 }, i),
}));

test('both templates load back with every truck', async () => {
  for (const [name, file] of [
    ['a.csv', templateCsv(days)],
    ['a.xlsx', templateXlsx(days)],
  ]) {
    const r = await load(file, name);
    assert.deepEqual(r.problems, []);
    assert.equal(r.days.length, 2);
    r.days.forEach((d, i) =>
      assert.deepEqual(
        d.trucks.map(t => [t.id, t.appt, t.pallets, t.fixedDriverless, t.fixedMode, t.fixedType]),
        days[i].trucks.map(t => [t.id, t.appt, t.pallets, t.driverless, t.mode, t.type]),
      ),
    );
  }
});

test('columns are found under the names warehouses use', () => {
  const m = guessColumns([
    'PO Number',
    'Scheduled Arrival',
    'Check-In Time',
    'Pallet Qty',
    'Carrier Name',
    'Receipt Date',
  ]);
  assert.deepEqual(m, { id: 0, appt: 1, arrived: 2, pallets: 3, carrier: 4, date: 5 });
});

test('times and dates in the usual formats', () => {
  assert.equal(readTime('7:30 PM'), 1170);
  assert.equal(readTime('2026-11-16T07:30:00Z'), 450);
  assert.equal(readTime(0.3125), 450);
  assert.equal(readTime(46342.3125), 450);
  for (const bad of ['25:00', '9am', '', '13:00 PM', null]) assert.equal(readTime(bad), null);
  assert.equal(readDate('11/16/2026'), '2026-11-16');
  assert.equal(readDate('16/11/2026', true), '2026-11-16');
  assert.equal(readDate(46342), '2026-11-16');
  assert.equal(readDate('2026-02-31'), null);
});

test('receiving lines for one truck are added up', async () => {
  const r = await load('Load,Appointment,Pallets\nA,08:00,10\nA,08:00,6\nB,09:00,12\n');
  assert.deepEqual(
    r.days[0].trucks.map(t => [t.id, t.pallets]),
    [
      ['A', 16],
      ['B', 12],
    ],
  );
});

test('bad rows are left out and named, good rows still load', async () => {
  const r = await load('My receiving log,,\nLoad,Appointment,Pallets\nA,08:00,10\nB,soon,6\nC,09:00,\n');
  assert.equal(r.used, 1);
  assert.equal(r.skipped, 2);
  assert.match(r.problems[0], /^Row 4: "soon" is not a time/);
  assert.match(r.problems[1], /^Row 5: pallets is blank/);
});

test('a missing column, an empty file and a wrong type are explained', async () => {
  assert.match((await load('Load,Appointment\nA,08:00\n')).problems[0], /Pallets/);
  await assert.rejects(load(''), /empty/);
  await assert.rejects(load('x', 'a.pdf'), /Excel/);
  await assert.rejects(load('x', 'a.xlsx'), /could not be opened/);
});

test('real arrivals replace the random ones, also across midnight', async () => {
  const r = await load('Appointment,Actual arrival,Pallets\n23:50,00:20,10\n08:00,07:45,10\n'),
    d = buildDay(r.days[0].trucks, DEFAULTS, 1);
  assert.deepEqual(
    d.map(t => t.arrive - t.appt),
    [-15, 30],
  );
});
