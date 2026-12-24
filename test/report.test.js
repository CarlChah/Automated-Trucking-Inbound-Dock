import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DEFAULTS, SETUPS } from '../src/config.js';
import { report } from '../src/ui/report.js';

const base = {
  name: 'Driverless hub',
  trucks: 40,
  source: 'sample data',
  cfg: { ...DEFAULTS, ...SETUPS.hub?.set },
  numbers: [['Truck time on site', '48 min', '1 h 36']],
  picture: null,
  date: 'December 23, 2026',
  answers: {
    ready: { title: 'Yes', text: 'It works.', good: true },
    grow: { title: 'It can take 50', text: 'More.', good: false, steps: [{ v: 60, text: 'Add 1 door' }] },
  },
};

test('the report holds the answers, the changes and the numbers', () => {
  const html = report(base);
  for (const part of [
    'Driverless hub',
    '1 of 2 answers are good',
    'It can take 50',
    '<li><b>60 trucks a day:</b> Add 1 door</li>',
    '48 min',
    'planning figures, not quotes',
  ])
    assert.ok(html.includes(part), part);
  assert.ok(!html.includes('<img'), 'no picture, no image');
  assert.ok(!/undefined|NaN|\[object/.test(html));
});

test('names from an uploaded file cannot add markup to the report', () => {
  const html = report({ ...base, name: '<script>alert(1)</script>', source: '"><img src=x onerror=alert(1)>' });
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&#60;script&#62;'));
});

test('a site without vans leaves the van settings out', () =>
  assert.ok(!report({ ...base, cfg: { ...base.cfg, lastMile: 0 } }).includes('Van bays')));

test('the page never turns text into markup, so names in an uploaded file stay names', () => {
  const dir = new URL('../src/ui/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.js')))
    assert.doesNotMatch(
      readFileSync(new URL(f, dir), 'utf8'),
      /\b(innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|srcdoc)\b|document\.write/,
      f,
    );
});
