import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, SETUPS } from '../src/config.js';
import { buildDays, guessColumns, readTable } from '../src/data.js';
import { sampleMonth } from '../src/facts.js';
import { handOver, judge, lanesOf, onTheRoad, siteTakes, together } from '../src/lanes.js';
import { sampleDay } from '../src/schedule.js';
import { laneWords, priceRequest, reason } from '../src/ui/lanes.js';

const read = t => buildDays(t, guessColumns(t.headers, t.rows)),
  load = async text => read(await readTable('a.csv', new TextEncoder().encode(text))),
  at = { speed: 55, usable: 90, site: { av: 60, driver: 90 } },
  hours = parts => parts.reduce((a, [, v]) => a + v, 0);

test('a driver rests on the way, a driverless truck does not', () => {
  assert.deepEqual(onTheRoad(110, 55, true), [['drive', 2]]);
  assert.equal(hours(onTheRoad(495, 55, true)), 9.5); // half an hour in nine at the wheel
  assert.equal(hours(onTheRoad(605, 55, true)), 11.5); // eleven hours: just there
  const far = onTheRoad(660, 55, true);
  assert.deepEqual(far, [
    ['drive', 11],
    ['rest', 0.5],
    ['rest', 10],
    ['drive', 1],
  ]);
  assert.equal(hours(onTheRoad(1650, 55, true)), 30 + 20 + 1);
  assert.equal(hours(onTheRoad(1650, 55, false)), 30);
});

test('routes come from the file, in kilometers too, and odd distances are left out', async () => {
  const text = (head, rows) => `Date,Appointment,Pallets,Carrier,${head}\n${rows.join('\n')}`,
    row = (n, ...x) => `2026-11-16,${String(6 + n).padStart(2, '0')}:00,20,Northline,${x.join(',')}`;
  const { days, notes } = await load(
      text('Ship From,Distance (km)', [
        row(0, 'Mill', 1000),
        row(1, 'Mill', 1000),
        row(2, 'Mill', 'far'),
        row(3, 'Farm', -5),
      ]),
    ),
    lanes = lanesOf(days);
  assert.deepEqual(
    lanes.map(l => [l.name, l.miles, l.perDay, l.carriers]),
    [
      ['Mill', 621, 3, ['Northline']],
      ['Farm', null, 1, ['Northline']],
    ],
  );
  assert.ok(notes.some(n => n.startsWith('2 rows had an optional value')));
  // without a place, the carrier stands for the route
  const plain = await load('Appointment,Pallets,Carrier\n07:00,20,Northline\n08:00,20,Riverbend');
  assert.deepEqual(
    lanesOf(plain.days).map(l => l.name),
    ['Northline', 'Riverbend'],
  );
});

test('long and frequent routes come first, short and rare ones keep their driver', () => {
  const day = (...list) => ({
      date: null,
      trucks: list.flatMap(([from, miles, n]) =>
        Array.from({ length: n }, () => ({ appt: 480, pallets: 20, carrier: 'A', from, miles })),
      ),
    }),
    days = [
      day(['Far', 800, 2], ['Often', 300, 9], ['Town', 40, 9], ['Lost', undefined, 1]),
      ...Array.from({ length: 9 }, () => day(['Far', 800, 2], ['Often', 300, 9], ['Town', 40, 9])),
    ];
  days[0].trucks.push({ appt: 480, pallets: 20, carrier: 'A', from: 'Seldom', miles: 900 });
  const lanes = judge(lanesOf(days), at),
    t = together(lanes);
  assert.deepEqual(
    lanes.map(l => [l.name, l.fit]),
    [
      ['Often', 'go'],
      ['Far', 'go'],
      ['Lost', 'ask'],
      ['Seldom', 'rare'],
      ['Town', 'near'],
    ],
  );
  assert.equal(t.loads, 55);
  assert.ok(t.need.av < t.need.driver);
  assert.ok(lanes.every(l => reason(l).length > 5));
  // a distance that is typed in counts, and changes the order
  const typed = judge(lanesOf(days, { miles: new Map([['Town', 700]]) }), at);
  assert.equal(typed[0].name, 'Town');
});

test('the made-up month gives routes, an effect on the site, and a sheet that is safe to send', async () => {
  const { days, problems } = read(sampleMonth(DEFAULTS)),
    cfg = { ...DEFAULTS, ...SETUPS.today.set },
    lanes = judge(lanesOf(days), at),
    sum = together(lanes),
    run = days.slice(0, 2).map((d, i) => ({ base: d.trucks, seed: i }));
  assert.deepEqual(problems, []);
  assert.equal(lanes.length, 8);
  assert.equal(sum.go.length, 6);
  const steps = await handOver(run, cfg, sum.go);
  assert.deepEqual(
    steps.map(s => s.routes),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.equal(steps[0].trucks, 0);
  assert.ok(steps.at(-1).trucks > steps[1].trucks);
  const takes = siteTakes(steps);
  assert.ok(takes.all || takes.why);
  assert.ok(takes.step.k.all.heldPct < steps[0].k.all.heldPct);
  const words = laneWords(lanes, sum, steps);
  assert.match(words.title, /^Start with /);
  assert.doesNotMatch(words.title + words.text, /undefined|NaN|null/);
  assert.equal(await handOver(run, cfg, sum.go, { onStep: () => false }), null);
  const html = priceRequest(
    { ...sum, go: sum.go.map(l => ({ ...l, name: '<img src=x onerror=alert(1)>' })) },
    { cfg, sample: true, anyHour: true, date: 'December 24, 2026' },
  );
  assert.doesNotMatch(html, /<img|undefined|NaN/);
  assert.match(html, /made-up/);
  // the days of the simulator carry no distance: the made-up one is used only when asked for
  const plain = [{ date: null, trucks: sampleDay(1, 20) }];
  assert.ok(lanesOf(plain).every(l => l.miles == null));
  assert.ok(lanesOf(plain, { sample: true }).every(l => l.miles > 0));
  assert.match(laneWords(judge(lanesOf(plain), at), together([]), steps).title, /How far/);
});
