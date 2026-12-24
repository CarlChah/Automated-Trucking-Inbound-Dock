import test from 'node:test';
import assert from 'node:assert/strict';
import { MACHINES, makeCase } from '../src/case.js';
import { DEFAULTS, SETUPS } from '../src/config.js';
import { defaults } from '../src/figures.js';
import { sampleDay } from '../src/schedule.js';
import { big, limitWords, nextSteps, thinnest } from '../src/ui/brief.js';
import { handoffTerms, shopping, stayOf, supplierRequest } from '../src/ui/papers.js';

const days = v => [{ base: sampleDay(5, v, 'morning'), seed: 5 }],
  cfg = { ...DEFAULTS, ...SETUPS.today.set, volume: 22 },
  told = { cfg, date: 'today' };
const c = await makeCase(days, cfg, defaults());

test('each machine is worth it at the figures it was counted with, and has a limit', () => {
  const list = limitWords(c, cfg);
  assert.ok(list.length > 1);
  for (const [key, l] of Object.entries(c.limits)) {
    if (!l) continue;
    const { rate } = MACHINES[key];
    if (rate) assert.ok(l.rate > 0 && l.rate <= cfg[rate], `${key}: ${l.rate}`);
    assert.ok(l.needed || l.price > 0, `${key} pays or is needed`);
  }
  // the sentence names the one with the least room, and only when it is little
  const at = (name, room) => ({ name, room, slow: 'x' });
  assert.match(thinnest([at('Cart', 0.6), at('Pallet robot', 0.1), at('Gate', null)]), /pallet robot/);
  assert.equal(thinnest([at('Cart', 0.6), at('Gate', null)]), null);
});

test('the request for a price asks for everything in the plan, and does not say what you would pay', () => {
  const html = supplierRequest(c, told),
    goods = shopping(c);
  assert.ok(goods.length > 1);
  for (const x of goods) {
    assert.ok(html.toLowerCase().includes(x.name.toLowerCase()), x.name);
    assert.equal(
      x.n,
      x.years.reduce((a, y) => a + y.n, 0),
    );
  }
  assert.doesNotMatch(html, /\$/, 'no price of ours is in it');
  for (const l of Object.values(c.limits))
    if (l?.price) assert.ok(!html.includes(big(l.price)) && !html.includes(big(l.price, true)));
  assert.match(html, /20 pallets an hour|18 pallets an hour|12 pallets an hour/);
});

test('the handoff terms follow the plan', () => {
  const all = (n, v) => Array.from({ length: n }, (_, i) => ({ base: sampleDay(5 + i, v, 'morning'), seed: 5 + i })),
    html = handoffTerms(c, all, told);
  assert.match(html, /nine of ten within/);
  assert.match(html, /\$75 an hour after 2 hours/);
  assert.doesNotMatch(html, /undefined|NaN|null/);
  // a plan that keeps drivers at the door still gives a paper that makes sense
  const door = {
    ...c,
    steps: { ...c.steps, rows: c.steps.rows.map(r => ({ ...r, cfg: { ...r.cfg, avMode: 'door' } })) },
  };
  assert.match(handoffTerms(door, all, told), /waits until it is empty/);
  // and one without any driverless truck
  const none = { ...c, years: c.years.map(y => ({ ...y, share: 0 })) };
  assert.doesNotMatch(handoffTerms(none, all, told), /undefined|NaN|null/);
  const s = stayOf(days(22), { ...cfg, ...SETUPS.hub.set });
  assert.ok(s.half <= s.most && s.n > 10);
});

test('the next steps open the papers', () => {
  const acts = nextSteps(c, { sample: true }).map(s => s.act);
  assert.ok(acts.includes('supplier'));
});
