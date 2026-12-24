import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, account, bought, invest, makeCase, staffedSite } from '../src/case.js';
import { DEFAULTS, SETUPS, rosterOf } from '../src/config.js';
import { FIGURES, PRICES, RAMPS, cleanFigures, defaults, packFigures, perDay, unpackFigures } from '../src/figures.js';
import { sampleDay } from '../src/schedule.js';
import { brief, curve, headroom, nextSteps, optionTable, riskWords, sheet, verdict } from '../src/ui/brief.js';

const days = v => [{ base: sampleDay(5, v, 'morning'), seed: 5 }],
  small = { ...DEFAULTS, volume: 14 },
  close = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const run = (staff, trucks = 0, upkeep = 0) => ({
  staff,
  trucks,
  upkeep,
  fresh: upkeep,
  total: staff + trucks + upkeep,
  hours: 1,
});
const item = cost => [{ key: 'robot', n: 1, each: cost, cost }];
const free = { ...defaults(), extra: 0, rate: 10 };

test('payback, the most money out and the end result add up', () => {
  const asIs = Array.from({ length: 5 }, () => ({ run: run(1000), added: [] })),
    // 600 is spent at the start and 300 comes back every year
    m = account(
      asIs.map(() => ({ run: run(700), added: item(600) })),
      asIs,
      free,
    );
  assert.equal(m.put, 600);
  assert.equal(m.back, 2);
  assert.equal(m.net, 900);
  assert.equal(m.most, 600);
  close(m.now, -600 + [0.5, 1.5, 2.5, 3.5, 4.5].reduce((a, t) => a + 300 / 1.1 ** t, 0));
  // a second purchase in year 4 puts it under water once more, so it is paid back later
  const twice = account(
    asIs.map((_, i) => ({ run: run(700), added: item(i < 3 ? 600 : 1500) })),
    asIs,
    free,
  );
  assert.equal(twice.put, 1500);
  assert.equal(twice.net, 0);
  close(twice.back, 5);
  // half more for everything, and half of the staff saving
  assert.equal(
    account(
      asIs.map(() => ({ run: run(700), added: item(600) })),
      asIs,
      free,
      { dearer: 1.5 },
    ).net,
    600,
  );
  assert.equal(
    account(
      asIs.map(() => ({ run: run(700), added: item(600) })),
      asIs,
      free,
      { kept: 0.5 },
    ).net,
    150,
  );
  // never earns it back
  assert.equal(
    account(
      asIs.map(() => ({ run: run(990), added: item(600) })),
      asIs,
      free,
    ).back,
    null,
  );
  // nothing bought, and it still saves
  assert.deepEqual(
    (({ put, back, net }) => ({ put, back, net }))(
      account(
        asIs.map(() => ({ run: run(900), added: [] })),
        asIs,
        free,
      ),
    ),
    { put: 0, back: 0, net: 500 },
  );
});

test('every price and figure says where it is from', () => {
  for (const [k, x] of [...Object.entries(FIGURES), ...Object.entries(PRICES)]) {
    assert.ok(['source', 'assumption'].includes(x.kind), k);
    if (x.kind === 'source') assert.ok(x.from && /^https:\/\//.test(x.url) && x.text, `${k} names its source`);
    if (x.range) assert.ok(x.value >= x.range[0] && x.value <= x.range[1], k);
  }
  for (const r of Object.values(RAMPS)) assert.equal(r.shares.length, 5);
});

test('saved figures that make no sense are replaced', () => {
  assert.deepEqual(cleanFigures(null), defaults());
  assert.deepEqual(cleanFigures('x'), defaults());
  const f = cleanFigures({
    shares: ['a', 200, -5, 33.4],
    ours: 'yes',
    start: 'elsewhere',
    growth: 1e9,
    price: { robot: -4, gate: '<b>', door: NaN },
    extra: { toString: () => 'boo' },
    nonsense: 1,
  });
  assert.deepEqual(f.shares, [5, 100, 0, 33, 70]);
  assert.equal(f.ours, false);
  assert.equal(f.start, 'auto');
  assert.equal(f.growth, 25);
  assert.equal(f.price.robot, 0);
  assert.equal(f.price.gate, PRICES.gate.value);
  assert.equal(f.price.door, PRICES.door.value);
  assert.equal(f.extra, FIGURES.extra.value);
  assert.ok(!('nonsense' in f));
});

test('a link carries only what was changed, and any text gives valid figures', () => {
  assert.equal(packFigures(defaults()), '{}');
  const f = { ...defaults(), shares: [0, 5, 10, 20, 30], who: 'carrier', ours: true, growth: 7, start: 'mine' };
  f.price.robot = 123000;
  const text = packFigures(f);
  assert.ok(text.length < 110, text);
  assert.deepEqual(unpackFigures(text), f);
  for (const odd of ['', 'x', '7', '[]', 'null', '{"price":5}', '{"shares":{"0":1}}'])
    assert.deepEqual(unpackFigures(odd), defaults(), odd);
});

let made;
const once = () =>
  (made ??= makeCase(days, { ...small, ...SETUPS.dark.set }, { ...defaults(), shares: [10, 30, 60, 80, 100] }));

test('a plan only ever adds, year after year, and the money follows from the sites', async () => {
  const c = await once();
  assert.equal(c.years.length, 5);
  for (const rows of [c.asIs, c.steps.rows, c.people.rows, c.once, c.yours]) assert.equal(rows.length, 5);
  assert.ok(
    c.asIs.every(r => !r.added.length),
    'keeping it as it is buys nothing',
  );
  let before = 0;
  for (const [i, r] of c.steps.rows.entries()) {
    assert.deepEqual([r.cfg.share, r.cfg.volume], [c.years[i].share, c.years[i].volume]);
    const cost = bought(c.today, r.cfg, c.f.price).reduce((a, x) => a + x.cost, 0);
    assert.ok(cost >= before, `year ${i + 1} sells nothing`);
    before = cost;
  }
  for (const s of c.steps.list) {
    assert.ok(MOVES[s.move]);
    assert.ok(s.from >= 0 && s.from <= c.years[s.y].share);
    assert.ok(c.steps.list.filter(x => x.y === s.y).length <= c.f.pace);
  }
  const m = account(c.steps.rows, c.asIs, c.f);
  close(curve(c.steps.rows, c.asIs, c.f).at(-1)[1], m.net, 0.01);
  assert.ok(m.net > 0, 'robots pay on a site that runs two shifts');
  close(c.risks.find(r => r.key === 'dear').net, account(c.steps.rows, c.asIs, c.f, { dearer: 1.5 }).net, 0.01);
  // a year later: nothing in year 1, and never more bought than in the plan
  const later = c.risks.find(r => r.key === 'wait');
  assert.equal(later.years[0].buy, 0);
  close(later.years[0].saves, 0);
  assert.ok(later.put <= m.put + 1 && later.net < m.net);
  assert.match(verdict(c).text, /Start a year later, and .+ is gone\./);
  // what the site could have without a machine is not the machines' to claim
  const rows = c.steps.rows;
  assert.doesNotMatch(verdict({ ...c, booked: null, people: null }).text, /would also come from/);
  assert.match(
    verdict({ ...c, booked: null, people: { rows } }).text,
    /As much would also come from more people, other hours and doors alone\./,
  );
  assert.match(verdict({ ...c, booked: rows }).text, /As much would also come from better booking times/);
  // a site that cannot take its own trucks is not a site to save money on
  const first = c.asIs[0],
    swamped = {
      ...c,
      asIs: [{ ...first, k: { ...first.k, all: { ...first.k.all, heldPct: 90 } } }, ...c.asIs.slice(1)],
    };
  assert.equal(verdict(swamped).good, false);
  assert.match(verdict(swamped).title, /like yours first/);
  const room = headroom(c);
  if (room < 10) close(account(c.steps.rows, c.asIs, c.f, { dearer: room }).net, 0, 10);
});

test('the same site gives the same plan, also from what was kept from an earlier search', async () => {
  const sims = new Map(),
    f = { ...defaults(), shares: [0, 20, 40, 60, 80] },
    a = await makeCase(days, small, f, { sims }),
    size = sims.size,
    b = await makeCase(days, small, f, { sims });
  assert.equal(sims.size, size);
  assert.deepEqual(
    a.steps.rows.map(r => r.cfg),
    b.steps.rows.map(r => r.cfg),
  );
  assert.deepEqual(a.risks, b.risks);
  assert.ok(a.free, 'four crews for 14 trucks a day are too many');
  assert.ok(a.free.after.run.total < a.free.before.run.total);
});

test('when nothing is worth its price, it says so', async () => {
  const f = defaults();
  for (const k of Object.keys(f.price)) f.price[k] = 9e6;
  const c = await makeCase(days, small, f),
    v = verdict(c);
  assert.equal(account(c.steps.rows, c.asIs, c.f).put, 0);
  assert.match(v.title, /nothing|anything/i);
  assert.ok(nextSteps(c, { sample: true }).length >= 2);
});

test('when every year is the same, waiting never pays: all is bought in year 1', async () => {
  for (const volume of [28, 45]) {
    const c = await makeCase(
      days,
      { ...small, volume },
      { ...defaults(), shares: [40, 40, 40, 40, 40], growth: 0, pace: 9 },
    );
    assert.ok(c.steps.list.length, `something is worth buying for ${volume} trucks`);
    assert.deepEqual([...new Set(c.steps.list.map(s => s.y))], [0]);
    // the steps together cost what the plan costs
    const cost = c.steps.list.reduce((a, s) => a + invest(bought(s.before.cfg, s.after.cfg, c.f.price), c.f), 0);
    close(cost, account(c.steps.rows, c.asIs, c.f).put, 1);
  }
});

test('people get the best hours too, not only the plan', async () => {
  const c = await makeCase(days, { ...small, volume: 45 }, { ...defaults(), shares: [0, 0, 0, 0, 0], growth: 0 });
  assert.ok(
    c.people.rows.some(r => rosterOf(r.cfg)),
    'crews that start at different times',
  );
  for (const rows of [c.steps.rows, c.people.rows, c.once])
    for (const r of rows) assert.ok(!r.cfg.roster || rosterOf(r.cfg), 'the hours fit the shift and the crews');
  const { list, rows } = optionTable(c),
    [, get, show] = rows.find(r => r[0].startsWith('Unloading crews')),
    words = list.map(o => show(get(o), o));
  assert.match(words[0], /^\d all day$/, 'the site as it is keeps its shift');
  assert.match(words.join(), /\d from \d\d:00/);
});

test('machines that are there already need service and somebody to look after them', async () => {
  const f = { ...defaults(), shares: [50, 50, 50, 50, 50], growth: 0, start: 'mine' },
    c = await makeCase(days, { ...small, ...SETUPS.dark.set }, f),
    r = c.asIs[0].run;
  assert.equal(r.fresh, 0);
  assert.ok(r.upkeep > 100000 && r.hours > 24, JSON.stringify(r));
});

test('it stops when it is asked to', async () => {
  let n = 0;
  assert.equal(await makeCase(days, small, defaults(), { onStep: () => ++n < 20 }), null);
  assert.equal(n, 20);
});

test('a conventional site gets about as many people as its freight takes', () => {
  const at = v => staffedSite({ ...DEFAULTS, ...SETUPS.dark.set }, [{ base: sampleDay(3, v, 'morning'), seed: 3 }]);
  assert.ok(at(80).crews > at(20).crews);
  assert.equal(at(40).robots, 0);
  assert.equal(at(40).autoGate, false);
  assert.ok(staffedSite({ ...DEFAULTS, lastMile: 100 }, days(30)).lifts >= 1);
});

test('the printed business case holds the plan, the risks and the sources, and stays free of markup from outside', async () => {
  const c = await once(),
    html = brief(c, {
      site: '<script>alert(1)</script>',
      source: '"><img src=x>',
      sample: true,
      cfg: small,
      date: 'December 24, 2026',
    });
  assert.ok(!/<script|<img/.test(html));
  assert.ok(!/undefined|NaN|\[object|null/.test(html), html.match(/.{40}(undefined|NaN|\[object|null).{40}/)?.[0]);
  for (const part of [
    'Next steps',
    'What could go wrong',
    'Planning assumption',
    'not quotes',
    verdict(c).title.slice(0, 20),
  ])
    assert.ok(html.includes(part), part);
  for (const w of riskWords(c)) assert.ok(html.includes(w.name), w.name);
  const snow = net => riskWords({ ...c, risks: [{ key: 'snow', net }] })[1].text;
  assert.match(snow(-1e9), /Careful trucks slow down/);
  assert.match(snow(1e9), /the site as it is back even further/);
  for (const url of html.matchAll(/href="([^"]+)"/g)) assert.match(url[1], /^https:\/\//);
  const { list } = optionTable(c),
    lines = sheet(c).split('\n');
  assert.equal(lines.length, 1 + 5 * list.length);
  assert.ok(lines.every(l => l.split(',').length === 14));
});

test('a day and a business case are counted with the same prices', () => {
  const near = (value, name) =>
    assert.ok(Math.abs(DEFAULTS[name] - value) <= 0.07 * value, `${name} is ${DEFAULTS[name]}, not ${value}`);
  near(perDay('gate'), 'gateDay');
  near(perDay('tractor'), 'yardDay');
  near(perDay('arm'), 'armDay');
  near(perDay('yardTruck'), 'tractorDay');
  near(perDay('cart'), 'cartDay');
  near(perDay('sortRobot'), 'sortDay');
  near(perDay('door'), 'doorDay');
  near(perDay('stall'), 'stallDay');
  near(perDay('bay'), 'bayDay');
  // two pallet robots and a case robot, as at the driverless hub
  near((2 * perDay('robot') + perDay('caseRobot')) / 3, 'robotDay');
});

test('the busiest weeks: the same people, more trucks, on both sides', async () => {
  const c = await once(),
    peak = c.risks.find(r => r.key === 'peak'),
    plan = account(c.steps.rows, c.asIs, c.f);
  assert.ok(peak.then.plan.held < peak.then.asIs.held, JSON.stringify(peak.then));
  assert.ok(peak.then.asIs.held >= c.asIs.at(-1).k.all.heldPct, 'more trucks do not make an unchanged site quicker');
  assert.equal(peak.put, plan.put, 'nothing more is bought for them');
  for (const [i, y] of peak.years.entries()) assert.ok(y.was >= plan.years[i].was - 1, 'nor is anything saved');

  const say = (plan, asIs, more = null) =>
      riskWords({ ...c, risks: [{ ...peak, then: { plan, asIs, more } }] })[1].text.split('By year 5, ')[1],
    ok = held => ({ held, finished: true }),
    late = { held: 90, finished: false };
  assert.equal(say(ok(5), ok(76)), '5% of trucks are held then, and 76% if nothing changes.');
  assert.match(say(ok(18), ok(85), { ...ok(10), hours: 16 }), /16 more staff hours a day bring the 18% down to 10%\.$/);
  assert.doesNotMatch(say(ok(0), ok(85), { ...ok(0), hours: 16 }), /staff hours/, 'no help without an effect');
  assert.match(say(ok(5), late), /If nothing changes, the site cannot finish those days\.$/);
  assert.match(
    say(late, late, { ...ok(9), hours: 30 }),
    /neither can the site as it is\. It needs 30 more staff hours a day\.$/,
  );
  assert.match(riskWords(c).find(r => r.key === 'peak').name, /25% more trucks/);
  const paper = then => riskWords({ ...c, risks: [{ ...peak, then }] })[1].short;
  assert.equal(paper({ plan: ok(5), asIs: ok(76) }), '5% held then, 76% if nothing changes');
  assert.equal(paper({ plan: ok(5), asIs: late }), '5% held then, not done in the day if nothing changes');
});
