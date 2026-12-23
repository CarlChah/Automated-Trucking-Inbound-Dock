import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../src/config.js';
import { readTrucks, writeTrucks } from '../src/csv.js';
import { applyMix, sampleDay } from '../src/schedule.js';

test('a written file reads back the same', () => {
  const day = applyMix(sampleDay(1, 20), { ...DEFAULTS, share: 40 }), { trucks, errors } = readTrucks(writeTrucks(day));
  assert.deepEqual(errors, []);
  const back = applyMix(trucks, { ...DEFAULTS, share: 0, dropShare: 0 });
  assert.deepEqual(back.map(t => [t.id, t.appt, t.pallets, t.driverless, t.mode]), day.map(t => [t.id, t.appt, t.pallets, t.driverless, t.mode]));
});
test('quotes, blank rows and optional columns', () => {
  const { trucks, errors } = readTrucks('Appointment,Pallets,Carrier\n07:30,20,"Smith, Sons"\n\n08:00,12,\n');
  assert.deepEqual(errors, []); assert.equal(trucks.length, 2); assert.equal(trucks[0].carrier, 'Smith, Sons');
});
test('errors name the row and nothing loads', () => {
  const { trucks, errors } = readTrucks('id,appointment,pallets,driverless\nA,25:00,20,no\nB,08:00,99,maybe\nB,09:00,5,');
  assert.equal(trucks.length, 0); assert.equal(errors.length, 4); assert.match(errors[0], /^Row 2/);
});
test('a missing column is reported', () => assert.match(readTrucks('id,time\nA,08:00').errors[0], /pallets/));
