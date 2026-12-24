import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, Pace, density } from '../src/view/pace.js';

// A computer that needs `full` ms for the whole picture. Its screen shows 60 pictures a second, or `hz`, and the browser may allow fewer.
function computer(full, { hz = 60, allows = hz } = {}) {
  const pace = new Pace(() => full * pace.now.cost),
    tick = 1000 / hz;
  return {
    pace,
    // ms between two pictures
    get every() {
      const ticks = Math.max(1, Math.ceil((full * pace.now.cost) / tick - 0.05));
      return Math.max(ticks * tick, 1000 / allows);
    },
    run(seconds) {
      let changes = 0;
      for (let t = 0; t < seconds * 1000;) {
        const even = pace.half ? Math.max(2 * tick, Math.ceil(this.every / tick / 2) * 2 * tick) : this.every;
        t += even;
        if (pace.frame(even)) changes++;
      }
      return changes;
    },
  };
}

test('a computer that keeps up always has the full picture', () => {
  for (const ms of [3, 10, 15]) {
    const c = computer(ms);
    assert.equal(c.pace.begin(), false);
    assert.equal(c.run(120), 0);
    assert.equal(c.pace.level, 0);
  }
});

test('a slow computer gives up as much detail as it takes, at once', () => {
  const c = computer(40);
  assert.ok(c.run(1.5) >= 1);
  assert.ok(c.every < 17, `${c.every} ms between pictures at level ${c.pace.level}`);
  c.run(60);
  assert.ok(c.every < 17);
  // before the first picture shows
  const slow = computer(60);
  assert.ok(slow.pace.begin());
  assert.ok(slow.every < 34);
});

test('one that is far too slow gets the lightest picture and stays there', () => {
  const c = computer(700);
  c.pace.begin();
  c.run(60);
  assert.equal(c.pace.level, LEVELS.length - 1);
});

test('the detail comes back when there is room for it, and does not swing', () => {
  const pace = new Pace(() => cost * pace.now.cost);
  let cost = 45;
  const every = () => Math.max(16.7, cost * pace.now.cost),
    run = s => {
      let n = 0;
      for (let t = 0; t < s * 1000; t += every()) if (pace.frame(every())) n++;
      return n;
    };
  run(20);
  assert.ok(pace.level > 1);
  assert.ok(run(200) <= 1, 'it stays where it is');
  cost = 8;
  run(60);
  assert.equal(pace.level, 0);
});

test('a browser that allows only 30 pictures a second does not cost detail', () => {
  const c = computer(9, { allows: 30 });
  c.run(5);
  assert.equal(c.pace.level, 0);
  assert.equal(c.run(300), 0, 'and it does not try again and again');
});

test('one hold-up is not a slow computer', () => {
  const pace = new Pace(() => 8);
  for (let i = 0; i < 3000; i++) assert.equal(pace.frame(i % 90 ? 16.7 : 180), false);
});

test('a very fast screen shows every second picture when it cannot show them all', () => {
  const pace = new Pace(() => 9);
  for (let i = 0; i < 400; i++) pace.frame(i % 2 ? 8.3 : 16.7);
  assert.equal(pace.half, true);
  assert.equal(pace.level, 0);
  assert.deepEqual([pace.due(), pace.due(), pace.due(), pace.due()], [false, true, false, true]);
  const quick = new Pace(() => 4);
  for (let i = 0; i < 1000; i++) quick.frame(8.3);
  assert.equal(quick.half, false);
});

test('a level the visitor chose is kept', () => {
  const c = computer(300);
  c.pace.hold(0);
  assert.equal(c.pace.begin(), false);
  assert.equal(c.run(30), 0);
  assert.equal(c.pace.now, LEVELS[0]);
  c.pace.hold(null);
  c.run(30);
  assert.ok(c.pace.level > 0);
});

test('a hidden page does not count as slow', () => {
  const pace = new Pace(() => 5);
  for (let i = 0; i < 500; i++) assert.equal(pace.frame(5000), false);
});

test('less detail is less work, level by level', () => {
  for (let i = 1; i < LEVELS.length; i++) assert.ok(LEVELS[i].cost < LEVELS[i - 1].cost);
});

test('a sharp screen gets more pixels, a very big one is held back', () => {
  assert.equal(density(1440, 570, 1), 1);
  assert.equal(density(1440, 570, 2), 1.75);
  assert.ok(density(3840, 2160, 1) < 0.7);
});
