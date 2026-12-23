import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEATHER } from '../src/config.js';
import { settled } from '../src/view/snow.js';

test('snow settles during a snowstorm and melts after it', () => {
  const storm = { kind: WEATHER.snow, from: 540, to: 900 };
  assert.equal(settled(storm, 500), 0);
  assert.ok(settled(storm, 560) > 0 && settled(storm, 560) < settled(storm, 580));
  assert.equal(settled(storm, 800), 1);
  assert.ok(settled(storm, 1000) < 1 && settled(storm, 1000) > 0);
  assert.equal(settled(storm, 1400), 0);
});

test('a short storm leaves less snow, and rain or a clear day leaves none', () => {
  const short = { kind: WEATHER.snow, from: 540, to: 570 };
  assert.ok(settled(short, 570) < 0.5);
  assert.equal(settled({ kind: WEATHER.rain, from: 540, to: 900 }, 700), 0);
  assert.equal(settled(null, 700), 0);
});
