import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS } from '../src/answers.js';
import { BUSINESSES } from '../src/business.js';
import { account, bought, makeCase } from '../src/case.js';
import { cleanConfig } from '../src/config.js';
import { cleanFigures, defaults, packFigures, unpackFigures } from '../src/figures.js';
import { sampleDay } from '../src/schedule.js';
import { average } from '../src/score.js';
import { heldIn, nextSteps, optionTable, perTruck, verdict } from '../src/ui/brief.js';

const days = (cfg, n, v = cfg.volume) =>
  Array.from({ length: n }, (_, i) => ({ base: sampleDay(2026 + i, v, cfg.pattern), seed: 2026 + i }));
const cases = {};
const caseOf = key => {
  const { cfg, figures } = BUSINESSES[key];
  return (cases[key] ??= makeCase(v => days(cfg, 1, v), cfg, cleanFigures(figures)));
};

test('the made-up businesses are valid, and say things that are true of their sites', () => {
  for (const [key, b] of Object.entries(BUSINESSES)) {
    assert.deepEqual(cleanConfig(b.cfg), b.cfg, key);
    const f = cleanFigures(b.figures);
    for (const [k, v] of Object.entries(b.figures)) assert.deepEqual(f[k], v, key);
    assert.ok(b.ask === 'case' ? b.question : QUESTIONS[b.ask], key);
    assert.match(b.problem, new RegExp(`^${b.cfg.volume} `));
  }
  const held = key => average(days(BUSINESSES[key].cfg, 6), BUSINESSES[key].cfg);
  const grocer = held('grocer'),
    { cfg } = BUSINESSES.grocer;
  assert.ok(grocer.all.heldPct > 27 && grocer.all.heldPct < 40, 'one in three'); // 33%
  assert.ok(grocer.finished);
  assert.match(BUSINESSES.grocer.problem, new RegExp(`${cfg.doors} doors.*past two hours`));
  assert.equal(cfg.free, 120);
  assert.match(BUSINESSES.carrier.problem, new RegExp(`${BUSINESSES.carrier.cfg.routeMiles} miles`));
});

test('who is asking decides if a truck costs its time or the fee for holding it', () => {
  assert.equal(cleanFigures({ who: 'carrier' }).ours, true);
  assert.equal(cleanFigures({ who: 'terminal', ours: true }).ours, false);
  assert.equal(cleanFigures({ ours: true }).who, 'carrier'); // a link from before the question was asked this way
  assert.equal(cleanFigures({ who: '__proto__' }).who, 'shipper');
  const f = cleanFigures({ who: 'carrier' });
  assert.equal(packFigures(f), '{"who":"carrier"}');
  assert.deepEqual(unpackFigures(packFigures(f)), f);
});

test('the cost of a truck: worked out by hand', () => {
  const c = { years: [{ volume: 10 }, { volume: 30 }], f: { ...defaults(), days: 250 } };
  assert.equal(perTruck({ put: 400000, run: 1600000 }, c), 200); // $2 million over 10,000 trucks
});

test('a terminal operator gets a price to ask for, and it pays for the plan', async () => {
  const c = await caseOf('terminal'),
    m = account(c.steps.rows, c.asIs, c.f),
    now = perTruck(account(c.asIs, c.asIs, c.f), c),
    then = perTruck(m, c),
    trucks = c.years.reduce((a, y) => a + y.volume, 0) * c.f.days;
  assert.ok(then < now);
  assert.ok(Math.abs(then * trucks - m.put - m.run) < 1);
  const said = v => `$${Math.round(v).toLocaleString('en-US')}`;
  assert.ok(verdict(c).text.includes(`costs ${said(now)} if nothing changes, and ${said(then)} with the plan`));
  assert.ok(nextSteps(c, { sample: true }).some(s => s.title.includes(`at least ${said(then)} for each truck`)));
  const row = optionTable(c).rows.find(r => r[0] === 'Cost of each truck it handles');
  assert.deepEqual(
    optionTable(c)
      .list.filter(o => ['asIs', 'steps'].includes(o.key))
      .map(row[1])
      .map(said),
    [now, then].map(said),
  );
});

test('doing nothing costs what the site costs today, and what is free buys nothing', async () => {
  for (const key of ['grocer', 'carrier']) {
    const c = await caseOf(key),
      { cfg } = BUSINESSES[key],
      dearer = c.free && c.free.after.run.total > c.free.before.run.total * 1.0001;
    assert.ok(!dearer, `${key}: people nobody has yet are not counted as today's cost`);
    for (const r of c.booked ?? [])
      assert.deepEqual(bought(c.today, r.cfg, c.f.price), [], `${key}: ${JSON.stringify(r.added)}`);
    if (key === 'grocer') {
      assert.equal(c.today.crews, cfg.crews); // it is short of people, and stays that way when nothing is done
      assert.ok(heldIn(c.steps.rows[0]) < heldIn(c.asIs[0]));
    }
    const words = nextSteps(c, { sample: true })
      .map(s => s.title)
      .join('\n');
    assert.equal(/trucking company/.test(words), key === 'grocer'); // a carrier does not agree terms with itself
    assert.equal(/trucks you no longer need/.test(words), key === 'carrier');
  }
});

test('doing nothing gets worse with more driverless trucks, because nobody drops a trailer for them yet', async () => {
  for (const key of Object.keys(BUSINESSES)) {
    const c = await caseOf(key),
      held = c.asIs.map(heldIn);
    assert.equal(BUSINESSES[key].cfg.share, 0);
    assert.equal(c.today.avMode, 'door');
    assert.ok(held.at(-1) > held[0] + 5, `${key}: ${held}`);
    assert.ok(heldIn(c.steps.rows.at(-1)) < held.at(-1), key);
  }
});
