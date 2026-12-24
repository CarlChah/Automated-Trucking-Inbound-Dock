import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, Pace, density } from '../src/view/pace.js';

const run = (pace, ms, frames) => {
  let changes = 0;
  for (let i = 0; i < frames; i++) if (pace.frame(typeof ms === 'function' ? ms(pace) : ms)) changes++;
  return changes;
};

test('a fast computer keeps the best picture', () => {
  const p = new Pace();
  assert.equal(run(p, 16.7, 2000), 0);
  assert.equal(p.level, 0);
});

test('a slow computer gives up quality until it is smooth, and never below the last level', () => {
  const cost = p => 70 * p.now.scale ** 2 * (p.now.glow ? 1 : 0.6),
    p = new Pace();
  run(p, cost, 1500);
  assert.ok(p.level > 0 && cost(p) <= 30, `level ${p.level} takes ${cost(p)} ms`);
  const worst = new Pace();
  run(worst, 200, 3000);
  assert.equal(worst.level, LEVELS.length - 1);
});

test('one slow moment does not cost quality for good', () => {
  const p = new Pace();
  run(p, 60, 45);
  assert.ok(p.level > 0);
  run(p, 16.7, 6000);
  assert.equal(p.level, 0);
});

test('it does not swing between two levels', () => {
  const p = new Pace();
  const changes = run(p, q => (q.level === 0 ? 45 : 16), 20000);
  assert.ok(changes <= 3, `${changes} changes`);
  assert.equal(p.level, 1);
});

test('a hidden page does not count as slow', () => {
  const p = new Pace();
  assert.equal(run(p, 5000, 500), 0);
});

test('a sharp screen gets more pixels, a very big one is held back', () => {
  assert.equal(density(1440, 570, 1), 1);
  assert.equal(density(1440, 570, 2), 1.75);
  assert.ok(density(3840, 2160, 1) < 0.7);
});
