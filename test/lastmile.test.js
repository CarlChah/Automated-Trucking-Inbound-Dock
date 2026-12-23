import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, DEFAULTS, FLEETS, SETUPS, WAVES } from '../src/config.js';
import { TARGETS, findBest, miss, nextMoves, problems, rate } from '../src/advisor.js';
import { vanGap } from '../src/path.js';
import { rng, sampleDay } from '../src/schedule.js';
import { average, buildDay } from '../src/score.js';
import { DockSim } from '../src/sim.js';

const run = (c, seed = 1, events) => new DockSim(buildDay(sampleDay(seed, c.volume, c.pattern), c, seed), c, events),
  sum = a => a.reduce((x, y) => x + y, 0);

test('every pallet for the last mile is waiting, on a van or out, for every van type and plan', () => {
  for (const fleet of Object.keys(FLEETS))
    for (const waves of Object.keys(WAVES)) {
      const c = { ...DEFAULTS, ...SETUPS.hub.set, fleet, waves },
        sim = run(c, 4),
        L = sim.lastMile;
      for (const t of [300, 700, 1100, DAY, DAY + 500]) {
        sim.advance(t);
        const f = sim.flow(t),
          off = sum(
            sim.trucks.flatMap(u => {
              const x = u.dropped ?? u;
              if (x.tl.start == null) return [];
              const k = x.tl.unloaded != null ? 4 : Math.floor(((t - x.tl.start) / x.tl.need) * 4 + 1e-9);
              return [(u.pallets * k) / 4];
            }),
          );
        const away = sum(L.vans.map(v => v.load)),
          stored = (off - sim.staging.stock) * (1 - L.share);
        assert.ok(stored >= -1e-6);
        assert.ok(f.ready >= -1e-9 && f.unsorted >= -1e-9);
        assert.ok(
          Math.abs(off * L.share - (f.stock * L.share + f.unsorted + f.ready + away)) < 1e-6,
          `${fleet} ${waves} at ${t}`,
        );
      }
    }
});

test('vans are never overfull, never share a bay or a spot, and never touch while driving', () => {
  const R = rng(5);
  for (let n = 0; n < 12; n++) {
    const c = {
        ...DEFAULTS,
        ...SETUPS[Object.keys(SETUPS)[n % 4]].set,
        volume: 20 + Math.floor(R() * 60),
        vanBays: 2 + Math.floor(R() * 15),
        lastMile: 20 + Math.floor(R() * 9) * 10,
        fleet: Object.keys(FLEETS)[n % 3],
        waves: Object.keys(WAVES)[Math.floor(n / 3) % 3],
      },
      sim = run(c, n),
      L = sim.lastMile;
    let hits = 0;
    for (let t = 330; t < DAY; t += 0.5) {
      sim.advance(t);
      const at = L.vans.filter(v => v.move && t >= v.move.t0);
      for (let i = 0; i < at.length; i++)
        for (let j = 0; j < i; j++) if (vanGap(L.posAt(at[i], t), L.posAt(at[j], t)) < -1.2) hits++;
      const bays = L.bays.map(b => b.unit).filter(Boolean);
      assert.equal(new Set(bays).size, bays.length);
    }
    assert.ok(L.vans.every(v => v.load <= v.cap + 1e-9));
    assert.equal(hits, 0, `set-up ${n}`);
  }
});

test('with no last mile there are no vans and no van costs, and everything else stays the same', () => {
  const c = { ...DEFAULTS, lastMile: 0, sorters: 0 },
    k = run(c).finish().kpis();
  assert.equal(k.vans.planned, 0);
  assert.equal(k.vans.handoff, null);
  assert.equal(k.vans.out, 0);
  const more = run({ ...c, lastMile: 50 })
    .finish()
    .kpis();
  assert.equal(more.pallets, k.pallets);
  assert.ok(Math.abs(more.all.turn - k.all.turn) < 1e-6);
});

test('leaving all day beats one morning wave, and too few sorters show up as a long handoff', () => {
  const days = [1, 2, 3].map(s => ({ base: sampleDay(s, 40), seed: s })),
    hand = over => average(days, { ...DEFAULTS, ...over }).vans.handoff;
  assert.ok(
    hand({ waves: 'steady' }) < hand({ waves: 'twice' }) && hand({ waves: 'twice' }) < hand({ waves: 'morning' }),
  );
  assert.ok(hand({ sorters: 1 }) > 1.5 * hand({}));
});

/* ---------- the advisor ---------- */
const days = [1, 2].map(s => ({ base: sampleDay(s, 30), seed: s })),
  base = { ...DEFAULTS, volume: 30 };
test('the best set-up is never worse than the start, meets the targets and explains every change', async () => {
  const r = await findBest(days, base);
  assert.ok(r.met);
  assert.ok(r.best.miss <= r.now.miss);
  if (r.now.miss < 0.002) assert.ok(r.best.k.cost <= r.now.k.cost);
  assert.ok(r.changes.length > 0);
  const again = rate(days, { ...base, ...Object.fromEntries(r.changes.map(c => [c.key, c.to])) }, TARGETS);
  assert.ok(Math.abs(again.k.cost - r.best.k.cost) < 1e-6);
  assert.ok(r.changes.every(c => c.text.length > 10));
});

test('the search only touches what it is allowed to, and stops when asked', async () => {
  const r = await findBest(days, base, { allowed: ['robots', 'doors'] });
  assert.ok(r.changes.every(c => ['robots', 'doors'].includes(c.key)));
  let n = 0;
  const s = await findBest(days, base, { onStep: () => ++n < 5 });
  assert.ok(s.stopped);
  assert.equal(n, 5);
});

test('the next moves really help, and set-ups that cannot work are named', () => {
  const { now, moves } = nextMoves(days, base);
  for (const m of moves) assert.ok(m.miss < now.miss - 0.001 || m.k.cost < now.k.cost);
  assert.equal(miss({ finished: true, all: { turn: 60, heldPct: 0 }, toEmpty: 60, vans: { planned: 0 } }, TARGETS), 0);
  assert.equal(problems({ ...DEFAULTS, sorters: 0 }, sampleDay(1, 5)).length, 1);
  assert.equal(problems(DEFAULTS, sampleDay(1, 5)).length, 0);
});
