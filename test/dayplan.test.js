import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, SETUPS, cleanConfig } from '../src/config.js';
import { askDay, evening, free, sheet, tryDay } from '../src/dayplan.js';
import { sampleDay } from '../src/schedule.js';

const site = set => cleanConfig({ ...DEFAULTS, ...SETUPS.today.set, ...set });

test('a day is planned from its bookings, not from when trucks really came', () => {
  const base = sampleDay(2026, 20).map((t, i) => ({ ...t, fixedOffset: i === 3 ? 240 : 0 })),
    cfg = site({ cap: 1, level: true }),
    list = evening(base, cfg);
  assert.equal(list.length, 20);
  assert.ok(list.every(t => t.fixedOffset == null));
  assert.deepEqual(
    list.map(t => t.appt).sort((a, b) => a - b),
    base.map(t => t.appt).sort((a, b) => a - b),
    'and from the bookings as they are, whatever limit the site tries out',
  );
});

test('a few calls take the load off a full morning, and the numbers come from other tries than the search', async () => {
  const cfg = site({}),
    base = sampleDay(2026, 40),
    r = await askDay(base, cfg);
  assert.ok(r.calls.length >= 2 && r.calls.length <= 5, `${r.calls.length} calls`);
  assert.ok(r.after.held < 0.6 * r.now.held, `${r.now.held} held, then ${r.after.held}`);
  assert.ok(r.saves > 200, `saves $${r.saves}`);
  const open = free(r.calls[0].t, cfg);
  let last = r.now.held;
  for (const c of r.calls) {
    assert.ok(open.includes(Math.floor(c.to / 60)), 'moves to an hour with people');
    assert.ok(Math.abs(c.to - c.from) >= 60);
    assert.equal(base.find(t => t.id === c.t.id).appt, c.from);
    assert.ok(c.held <= last + 1, 'no call makes it worse');
    last = c.held;
  }
  assert.equal(last, r.after.held);
  // one more crew is the other way out, and it has to be paid
  assert.ok(r.extra && r.extra.held < 0.8 * r.now.held && r.extra.start >= 6 && r.extra.start <= 14);
  const more = tryDay(evening(base, cfg), cleanConfig({ ...cfg, crews: 5 }), { from: 500 });
  assert.ok(more.held < tryDay(evening(base, cfg), cfg, { from: 500 }).held);
  // the same day gives the same calls
  const again = await askDay(base, cfg);
  assert.deepEqual([...again.after.moves], [...r.after.moves]);
  // and it holds for tries nobody has looked at
  const trucks = evening(base, cfg),
    [a, b] = [new Map(), r.after.moves].map(moves => tryDay(trucks, cfg, { moves, from: 500 }));
  assert.ok(b.held < 0.65 * a.held, `${a.held} and ${b.held}`);
  assert.ok(b.cost < a.cost);
});

test('a truck that cannot move keeps its time', async () => {
  const cfg = site({}),
    base = sampleDay(2026, 40),
    first = await askDay(base, cfg, { most: 1 });
  assert.equal(first.calls.length, 1);
  const keep = new Set([first.calls[0].t.id]),
    then = await askDay(base, cfg, { most: 1, keep });
  assert.ok(then.calls.every(c => !keep.has(c.t.id)));
});

test('odd days: empty, one truck, no people, no drivers, and one that is stopped', async () => {
  const cfg = site({}),
    none = await askDay([], cfg);
  assert.deepEqual([none.calls, none.now.held], [[], 0]);
  assert.deepEqual(sheet([], cfg).rows, []);
  const one = await askDay(sampleDay(1, 1), cfg);
  assert.equal(one.calls.length, 0);
  for (const set of [SETUPS.dark.set, { ...SETUPS.hub.set, aroundClock: false }, { shiftHours: 24 }]) {
    const x = await askDay(sampleDay(3, 12), site(set), { most: 1 });
    assert.equal(x.now.trucks.length, 12);
    assert.ok(Number.isFinite(x.now.cost) && x.after.held <= x.now.held + 1);
  }
  let n = 0;
  assert.equal(await askDay(sampleDay(2026, 40), cfg, { onStep: () => ++n < 5 }), null);
  assert.equal(n, 5);
});

test('the day sheet gives each truck a door and a time, and no door two trucks at once', () => {
  const cfg = site({ share: 20 }),
    base = sampleDay(2026, 40),
    moves = new Map([[base[5].id, 14 * 60]]),
    { rows, busy } = sheet(base, cfg, moves);
  assert.equal(rows.length, 40);
  assert.equal(busy.length, 24);
  assert.ok(Math.max(...busy) <= cfg.doors);
  const moved = rows.find(x => x.id === base[5].id);
  assert.deepEqual([moved.at, moved.moved], [840, true]);
  assert.ok(rows.every((x, i) => !i || x.at >= rows[i - 1].at));
  assert.ok(rows.some(x => x.driverless) && rows.some(x => x.drops && !x.driverless));
  for (const x of rows) {
    assert.ok(x.door, `${x.id} has a door`);
    assert.ok(x.start >= x.at - 1 && x.end > x.start, `${x.id}: ${x.at} ${x.start} ${x.end}`);
    for (const y of rows) if (y !== x && y.door === x.door) assert.ok(y.start >= x.end || y.end <= x.start);
  }
});

test('a day that is far too much for the site gets no list of calls, and is told so quickly', async () => {
  const r = await askDay(sampleDay(2026, 80), site({}));
  assert.equal(r.full, true);
  assert.equal(r.calls.length, 0);
  assert.equal(r.extra, null);
  assert.ok(r.now.held > 40);
});
