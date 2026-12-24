import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, SETUPS } from '../src/config.js';
import { sampleMonth } from '../src/facts.js';
import { buildDays, guessColumns, templateCsv, readTable } from '../src/data.js';
import { canMatch, matchSite, sampleWeek, withTimes } from '../src/match.js';
import { sampleDay } from '../src/schedule.js';
import { buildDay } from '../src/score.js';
import { matchWords } from '../src/ui/brief.js';

const read = t => buildDays(t, guessColumns(t.headers, t.rows)),
  load = async text => read(await readTable('a.csv', new TextEncoder().encode(text)));

test('departures become the time on site, also across midnight', async () => {
  const { days, notes } = await load(
      'Load,Date,Appointment,Check-in,Gate out,Pallets\nA,2026-11-16,08:00,08:10,09:40,20\nB,2026-11-16,23:00,23:30,00:45,20\nC,2026-11-16,10:00,,11:00,20\nD,2026-11-16,11:00,11:00,later,20\n',
    ),
    stay = Object.fromEntries(days[0].trucks.map(t => [t.id, t.fixedStay]));
  assert.deepEqual(stay, { A: 90, B: 75, C: undefined, D: undefined });
  assert.match(notes.join(), /1 row had an optional value/);
  const alone = await load('Load,Appointment,Departure,Pallets\nA,08:00,09:40,20\n');
  assert.equal(alone.days[0].trucks[0].fixedStay, undefined);
  assert.match(alone.notes.join(), /actual arrival/);
});

test('it finds the site behind a week of trucks, and says how close it is', async () => {
  const { days, problems } = read(sampleWeek(DEFAULTS));
  assert.deepEqual(problems, []);
  assert.equal(days.length, 5);
  // whatever set-up is open: the times decide
  const m = await matchSite(days, { ...DEFAULTS, ...SETUPS.dark.set });
  assert.equal(m.fit, 'good');
  assert.ok(m.order > 0.6, `the same trucks take long: ${m.order}`);
  assert.ok(m.apart, 'checked on days it has not seen');
  assert.ok(Math.abs(m.real.mean - m.model.mean) < 0.1 * m.real.mean, `${m.real.mean} and ${m.model.mean}`);
  // the week was made with 4 crews at 26 pallets an hour, from 06:00 to 22:00
  const pace = m.found.crews * m.found.rate;
  assert.ok(pace > 104 * 0.8 && pace < 104 * 1.25, `${m.found.crews} crews at ${m.found.rate}`);
  assert.deepEqual([m.found.shiftStart, m.found.shiftHours], [6, 16]);
  assert.equal(m.site.robots + m.site.caseRobots + m.site.share, 0);
  for (const side of ['real', 'model'])
    assert.ok(Math.abs(m.chart[side].reduce((a, b) => a + b, 0) - 100) < 1e-6, 'every truck is in the chart');
  assert.match(matchWords(m).text, /not used to set it up/);
});

test('with a month of trucks, the share of held ones fits too, on days it has not seen', async () => {
  const { days } = read(sampleMonth(DEFAULTS)),
    m = await matchSite(days, { ...DEFAULTS, doors: 7 });
  assert.equal(m.days, 6);
  assert.ok(Math.abs(m.real.held - m.model.held) <= 8, `${m.real.held}% and ${m.model.held}%`);
  // it was made with 5 crews at 26 pallets an hour
  const pace = m.found.crews * m.found.rate;
  assert.ok(pace > 130 * 0.8 && pace < 130 * 1.25, `${m.found.crews} crews at ${m.found.rate}`);
});

test('times that no such site can have are called out', async () => {
  const { days } = read(sampleWeek(DEFAULTS)),
    odd = days.map(d => ({ ...d, trucks: d.trucks.map((t, i) => ({ ...t, fixedStay: i % 2 ? 9 : 600 })) })),
    m = await matchSite(odd, DEFAULTS);
  assert.equal(m.fit, 'poor');
  assert.match(matchWords(m).title, /does not/);
});

test('right on average is not enough: it says when it does not know which trucks take long', async () => {
  const { days } = read(sampleWeek(DEFAULTS)),
    // the same times on site, handed out to other trucks of the same day
    mixed = days.map(d => ({
      ...d,
      trucks: d.trucks.map((t, i) => ({ ...t, fixedStay: d.trucks[(i * 7 + 3) % d.trucks.length].fixedStay })),
    })),
    m = await matchSite(mixed, DEFAULTS);
  assert.ok(m.order < 0.35, `${m.order}`);
  assert.notEqual(m.fit, 'good');
  assert.match(matchWords({ ...m, fit: 'rough' }).text, /does not see which trucks take long/);
  assert.match(matchWords({ ...m, fit: 'rough', modes: false }).text, /"Live or drop" column/);
});

test('too few trucks, or a visitor who leaves', async () => {
  const { days } = read(sampleWeek(DEFAULTS)),
    few = [{ ...days[0], trucks: days[0].trucks.slice(0, 5) }];
  assert.equal(canMatch(few), false);
  assert.equal(await matchSite(few, DEFAULTS), null);
  assert.equal(await matchSite(days, DEFAULTS, { onStep: () => false }), null);
});

test('the template says when trucks leave, so it can be checked too', async () => {
  const trucks = withTimes(buildDay(sampleDay(3, 24), DEFAULTS, 3), DEFAULTS),
    { days, problems } = await load(templateCsv([{ date: '2026-11-16', trucks }]));
  assert.deepEqual(problems, []);
  assert.ok(canMatch(days));
  const m = await matchSite(days, DEFAULTS);
  assert.equal(m.apart, false);
  assert.match(matchWords(m).text, /harder test/);
});
