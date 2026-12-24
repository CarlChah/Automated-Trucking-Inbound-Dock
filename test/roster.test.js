import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, DEFAULTS, SETUPS, atOnce, cleanConfig, crewsAt, rosterOf, startsAt, wholeShift } from '../src/config.js';
import { DockSim } from '../src/sim.js';
import { sampleDay } from '../src/schedule.js';
import { average, buildDay } from '../src/score.js';
import { rosterText, spreadCrews } from '../src/free.js';

const site = set => cleanConfig({ ...DEFAULTS, ...SETUPS.today.set, ...set });
const run = cfg => new DockSim(buildDay(sampleDay(2026, 40), cfg, 2026), cfg).finish();

test('crews with their own hours are only believed when they fit the shift', () => {
  const ok = { crews: 3, shiftStart: 6, shiftHours: 16 };
  assert.deepEqual(rosterOf(site({ ...ok, roster: '6,6,10,14' })), [6, 6, 10, 14]);
  assert.equal(atOnce([6, 6, 10, 14]), 3, 'the first two are gone when the last one starts');
  for (const roster of ['', '6,6', '5,6,10', '6,6,15', '6,6,x', '6;6;10', '6,6,24', 'Infinity', 12, {}, ['6,6,10']])
    assert.equal(cleanConfig({ ...site(ok), roster }).roster, '', JSON.stringify(roster));
  // one more crew, or another shift: everyone works the whole shift again
  const c = site({ ...ok, roster: '6,6,10,14' });
  assert.equal(cleanConfig({ ...c, crews: 4 }).roster, '');
  assert.equal(cleanConfig({ ...c, shiftHours: 8 }).roster, '');
  assert.equal(cleanConfig({ ...c, sorters: 2 }).roster, '6,6,10,14');
  // a day that never closes takes any hour, and crews may work past midnight
  const night = site({ crews: 2, shiftHours: 24, roster: '22,22,3' });
  assert.equal(night.roster, '');
  const all = site({ crews: 3, shiftHours: 24, roster: '22,22,3' });
  assert.deepEqual(crewsAt(all).slice(0, 12), [2, 2, 2, 3, 3, 3, 1, 1, 1, 1, 1, 0]);
});

test('the hours of a crew count once, and only while it is there', () => {
  const cfg = site({}),
    same = site({ ...startsAt(cfg, wholeShift(cfg)) });
  assert.equal(same.crews, cfg.crews);
  assert.deepEqual(crewsAt(same), crewsAt(cfg));
  assert.equal(rosterText(same), '4 crews from 06:00 to 14:00 and 4 from 14:00 to 22:00');
  assert.equal(rosterText(cfg), '4 crews from 06:00 to 22:00');
  // four crews all day are eight teams of eight hours
  const [a, b] = [cfg, same].map(c => run(c).kpis());
  assert.ok(Math.abs(a.hours.crews - b.hours.crews) < 4, `${a.hours.crews} and ${b.hours.crews} hours`);
  assert.ok(Math.abs(a.cost - b.cost) < 200, `$${a.cost} and $${b.cost}`);
  const few = run(site({ ...startsAt(cfg, [6, 6, 6, 14]) })).kpis();
  assert.ok(few.hours.crews >= 32 && few.hours.crews < 38, `${few.hours.crews} hours for four teams`);
  assert.ok(few.crewUse > a.crewUse);
});

test('nobody starts a load before or after their own hours', () => {
  const cfg = site({ crews: 5, roster: '6,6,6,8,8,14,14' }),
    sim = run(cfg),
    crews = sim.unloaders.filter(w => !w.robot);
  assert.equal(crews.length, 7);
  let jobs = 0;
  for (const w of crews)
    for (const [from] of w.jobs) {
      jobs++;
      const m = (((from - w.from) % DAY) + DAY) % DAY;
      assert.ok(m < 480, `${w.name ?? w.id} of ${w.from / 60}:00 starts work ${m} minutes after its shift began`);
      assert.ok(!w.breaks.some(([at, min]) => m >= at && m < at + min), 'not in a break');
    }
  assert.ok(jobs > 40);
  // never more at work than there are
  const most = Math.max(...crewsAt(cfg));
  assert.equal(most, 5);
  assert.deepEqual(run(cfg).kpis(), sim.kpis(), 'the same day twice');
});

test('spreading the crews never costs more, and stays inside the shift', async () => {
  const days = [0, 1, 2].map(i => ({ base: sampleDay(2026 + i, 40), seed: 2026 + i })),
    look = c => {
      const k = average(days, c);
      return { cfg: c, k, worth: k.cost + 100 * k.all.heldPct };
    },
    before = look(site({})),
    after = await spreadCrews(before, look);
  assert.ok(after.worth < before.worth - 50, `${before.worth} and ${after.worth}`);
  assert.ok(after.k.all.heldPct < before.k.all.heldPct);
  assert.equal(cleanConfig(after.cfg).roster, after.cfg.roster, 'it survives a link and a reload');
  // nothing to spread
  for (const set of [{ crews: 0 }, { shiftHours: 8 }]) {
    const x = look(site(set));
    assert.equal(await spreadCrews(x, look), x);
  }
});
