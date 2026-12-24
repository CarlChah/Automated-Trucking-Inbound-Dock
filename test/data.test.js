import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../src/config.js';
import {
  across,
  buildDays,
  busiest,
  guessColumns,
  readDate,
  readTable,
  readTime,
  templateCsv,
  templateXlsx,
  typicalDay,
  workdays,
} from '../src/data.js';
import { sampleDay } from '../src/schedule.js';
import { buildDay } from '../src/score.js';

const load = async (text, name = 'a.csv') => {
  const t = await readTable(name, typeof text === 'string' ? new TextEncoder().encode(text) : text);
  return buildDays(t, guessColumns(t.headers, t.rows));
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
  for (const same of ['0730', '730', 730, '7h30', '07 h 30', '7:30 a.m.', '16/11/2026 7:30'])
    assert.equal(readTime(same), 450, String(same));
  assert.equal(readTime('19h'), 1140);
  for (const bad of ['25:00', '9am', '', '13:00 PM', null, '2575', 'PO-0730']) assert.equal(readTime(bad), null);
  assert.equal(readDate('11/16/2026'), '2026-11-16');
  assert.equal(readDate('16/11/2026', true), '2026-11-16');
  assert.equal(readDate(46342), '2026-11-16');
  assert.equal(readDate('2026-02-31'), null);
  for (const same of ['20261116', '16-Nov-2026', '16 nov. 26', 'Nov 16, 2026', 'Mon 11/16/2026', 'Mon, Nov 16 2026'])
    assert.equal(readDate(same), '2026-11-16', same);
  assert.equal(readDate('3 août 2026'), '2026-08-03');
  assert.equal(readDate('mar 16, 2026'), '2026-03-16');
  assert.equal(readDate('soon 16, 2026'), null);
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
  assert.match((await load('Load,Pallets\nA,20\n')).problems[0], /"Appointment", or the one with the actual arrival/);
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

test('a file can cover a year, and a plan takes its days from all of it, without weekends', async () => {
  const lines = n =>
      Array.from({ length: n }, (_, i) => {
        const at = new Date(Date.UTC(2026, 0, 1 + i)),
          trucks = at.getUTCDay() % 6 ? 6 : 2; // a third on a weekend
        return `${at.toISOString().slice(0, 10)},08:00,10\n`.repeat(trucks);
      }).join(''),
    { days: year, problems } = await load(`Date,Appointment,Pallets\n${lines(365)}`),
    busy = workdays(year);
  assert.deepEqual(problems, []);
  assert.equal(year.length, 365);
  assert.equal(busy.length, 261);
  assert.ok(busy.every(d => new Date(d.date).getUTCDay() % 6));
  const four = across(busy, 4).map(d => +d.date.slice(5, 7));
  assert.deepEqual(four, [2, 5, 8, 11]);
  assert.equal(across(year.slice(0, 3), 6).length, 3);
  assert.equal(workdays(year.slice(0, 1)).length, 1);
  assert.deepEqual(workdays([]), []);
  // two busy days and three quiet ones: a typical day is a busy one
  const mixed = [3, 20, 4, 22, 3].map(n => ({ trucks: Array(n).fill({}), pallets: 10 * n }));
  assert.ok(typicalDay([...mixed, mixed[1], mixed[3]]).trucks.length >= 20);
  const more = await load(`Date,Appointment,Pallets\n${lines(401)}`);
  assert.match(more.problems[0], /covers 401 days. Send up to 400/);
});

// The headers and the ways of writing a time that yard, dock, warehouse and gate systems export.
const EXPORTS = {
  yard: `Appointment ID,Appt Date,Appt Time,Check-In Time,Check-Out Time,SCAC,Trailer #,Equip Type,Live/Drop,Pallet Qty,Status
1001,11/16/2026,7:30 AM,11/16/2026 7:12 AM,11/16/2026 8:58 AM,NRTD,53012,Reefer,Live,22,Completed
1002,11/16/2026,8:00 AM,11/16/2026 8:20 AM,11/16/2026 10:02 AM,ATLA,53013,Dry Van,Drop,18,Completed
1003,11/16/2026,9:00 AM,,,ATLA,53014,Dry Van,Drop,18,Cancelled`,
  scheduler: `Reference Number;Scheduled Start;Scheduled End;Arrived At;Departed At;Carrier Name;Load Type;Pallet Count;Dock
PO-1;2026-11-16T07:30:00;2026-11-16T08:30:00;2026-11-16T07:12:00;2026-11-16T08:58:00;North;Live Unload;22;D4
PO-2;2026-11-16T08:00:00;2026-11-16T09:00:00;2026-11-16T08:20:00;2026-11-16T10:02:00;Atlas;Drop Trailer;18;D5`,
  warehouse: `Inbound report\nPrinted 16.11.2026;page 1\nShipment;Plant;Planned Arrival Date;Planned Arrival Time;ATA;ATD;Handling Units;Forwarding Agent
800001;DC01;16.11.2026;07:30:00;07:12:00;08:58:00;22;North
800002;DC01;16.11.2026;08:00:00;08:20:00;10:02:00;18;Atlas`,
  gate: `Gate In,Gate Out,Appointment,Plts,Trucking Co,Location
2026-11-16 07:12,2026-11-16 08:58,07:30,22,North,Door 4
2026-11-16 08:20,2026-11-16 10:02,08:00,18,Atlas,Door 5`,
  numbers: `Delivery Date,ETA,ATA,ATD,Skids,Supplier,Temp\n20261116,0730,0712,0858,22,North,Frozen\n20261116,800,820,1002,18,Atlas,Ambient`,
  french: `Date;Heure de rendez-vous;Arrivée;Départ;Palettes;Transporteur\n2026-11-16;7h30;7h12;8h58;22;North\n2026-11-16;8h00;8h20;10h02;18;Atlas`,
  spanish: `Fecha,Cita,Llegada,Salida,Tarimas,Transportista\n16/11/2026,07:30,07:12,08:58,22,North\n16/11/2026,08:00,08:20,10:02,18,Atlas`,
};
test('files load as other systems export them', async () => {
  const old = Uint8Array.from(EXPORTS.french, c => c.charCodeAt(0)); // é is one byte, as Excel saves it
  for (const [name, text] of [...Object.entries(EXPORTS), ['old french', old]]) {
    const r = await load(text);
    assert.deepEqual(r.problems, [], name);
    assert.deepEqual(
      r.days.map(d => d.date),
      ['2026-11-16'],
      name,
    );
    assert.deepEqual(
      r.days[0].trucks.map(t => [t.appt, t.fixedOffset, t.fixedStay, t.pallets, t.carrier.slice(0, 1)]),
      [
        [450, -18, 106, 22, 'N'],
        [480, 20, 102, 18, 'A'],
      ],
      name,
    );
  }
  const modes = async text => (await load(text)).days[0].trucks.map(t => t.fixedMode);
  assert.deepEqual(await modes(EXPORTS.scheduler), ['live', 'drop'], '"Load type" can say live or drop');
  assert.match((await load(EXPORTS.yard)).notes.join(' '), /1 booking was cancelled/);
});

test('trucks of one company, or with one kind of trailer, are not taken for one truck', async () => {
  const t = await readTable(
    'a.csv',
    new TextEncoder().encode(
      'Trucking Company,Trailer,Location,Appointment,Pallets\nNorth,Dry van,Door 1,08:00,10\nNorth,Dry van,Door 2,08:30,10\nNorth,Reefer,Door 1,09:00,10\n',
    ),
  );
  assert.deepEqual(guessColumns(t.headers, t.rows), { carrier: 0, type: 1, appt: 3, pallets: 4 });
  // the same trailer in the morning and the afternoon came twice
  const twice = await load('Trailer,Appointment,Pallets\n53012,08:00,10\n53012,08:00,5\n53012,14:00,20\n');
  assert.deepEqual(
    twice.days[0].trucks.map(x => [x.id, x.pallets]),
    [
      ['53012', 15],
      ['53012 (2)', 20],
    ],
  );
});

test('a gate log without bookings or pallets loads, and says what is assumed', async () => {
  const log = await load(
    'Gate in,Gate out,Carrier\n2026-11-16 07:12,2026-11-16 08:58,North\n2026-11-16 23:20,2026-11-17 01:02,Atlas\n',
  );
  assert.deepEqual(log.problems, []);
  assert.deepEqual(
    log.days[0].trucks.map(t => [t.appt, t.fixedOffset, t.fixedStay, t.pallets]),
    [
      [432, 0, 106, 22],
      [1400, 0, 102, 22],
    ],
  );
  assert.match(log.notes.join(' '), /no booked times.*no pallets/);
  // a truck without a booking, one that stayed two days, and one that left before it came
  const some = await load(
    'Appointment,Arrived,Departed,Pallets\n2026-11-16 08:00,2026-11-16 08:05,2026-11-18 09:00,10\n,2026-11-16 09:00,2026-11-16 10:00,10\n2026-11-16 11:00,2026-11-16 11:00,2026-11-16 10:00,10\n',
  );
  assert.deepEqual(
    some.days[0].trucks.map(t => [t.appt, t.fixedStay]),
    [
      [480, undefined],
      [540, 60],
      [660, undefined],
    ],
  );
  assert.match(
    some.notes.join(' '),
    /1 truck has no booked time.*2 trucks left before arriving, or more than 20 hours later/,
  );
});

test('the busiest day next to a usual one', () => {
  const days = Array.from({ length: 12 }, (_, i) => ({ trucks: Array(i ? 40 : 52).fill({}) }));
  assert.deepEqual(busiest(days), { most: 52, more: 27 }); // a usual day has 41
  assert.equal(busiest(days.slice(0, 9)), null, 'too few days to tell');
});
