// The engine against queueing theory: cases with a known answer, worked out without the engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, DEFAULTS, SETUPS } from '../src/config.js';
import { rng, sampleDay } from '../src/schedule.js';
import { buildDay } from '../src/score.js';
import { DockSim } from '../src/sim.js';

// A site with nothing left to chance except when the trucks come: no breaks, no drops, no faults, open day and night.
const BARE = {
  ...{ ...DEFAULTS, doors: 12, shiftStart: 0, shiftHours: 24, breaks: false, staging: 1e6, lifts: 50, lastMile: 0 },
  ...{
    driverSpread: 0,
    late: 0,
    noShow: 0,
    dropShare: 0,
    reefer: 0,
    floor: 0,
    qc: 0,
    fault: 0,
    threat: 0,
    footfall: 0,
  },
  ...{ assist: 0, link: false, quick: true },
};

const truck = (id, arrive, pallets) => ({
  ...{ id, pallets, arrive, appt: arrive, carrier: 'X', type: 'dry', mode: 'live', driverless: false },
  ...{ assist: 0, luck: 0.5 },
});

// Trucks that come at any moment, whatever the ones before them did.
function atRandom(perDay, seed, pallets = 30) {
  const R = rng(seed),
    out = [];
  for (let t = 0; (t -= (Math.log(1 - R()) / perDay) * DAY) < DAY;) out.push(truck(`T${out.length}`, t, pallets));
  return out;
}

// Mean wait in line, in service times, when `servers` take equally long for every truck and trucks come at random.
// load: trucks that come during one service time. Crommelin's formula of 1932 for the M/D/c queue.
function crommelin(servers, load) {
  let wait = 0;
  for (let i = 1; i < 1000; i++) {
    const mean = i * load;
    let term = Math.exp(-mean),
      below = 0;
    for (let j = 0; j < i * servers; j++) {
      below += term;
      term *= mean / (j + 1);
    }
    const more = 1 - below - (servers / load) * (1 - below - term);
    wait += more;
    if (Math.abs(more) < 1e-9) break;
  }
  return wait;
}

function meanWait(cfg, perDay, pallets, seeds, waitOf) {
  let sum = 0,
    n = 0;
  for (let k = 0; k < seeds; k++)
    for (const u of new DockSim(atRandom(perDay, k * 7 + 1, pallets), cfg).finish().scored) {
      sum += waitOf(u.tl);
      n++;
    }
  return sum / n;
}
const alone = (cfg, pallets = 30) => new DockSim([truck('A', 600, pallets)], cfg).finish().scored[0].tl;
const close = (a, b, share, msg) => {
  assert.ok(Math.abs(a - b) <= share * b, `${msg}: the engine says ${a.toFixed(2)}, theory ${b.toFixed(2)}`);
};

test('the formula itself: with one server it is the textbook one', () => {
  for (const r of [0.2, 0.5, 0.8]) assert.ok(Math.abs(crommelin(1, r) - r / (2 * (1 - r))) < 1e-6);
});

test('the line at the gate is as long as theory says', () => {
  const cfg = { ...BARE, crews: 12, rate: 3000, gateManual: 9 },
    one = alone(cfg, 1),
    each = one.gate - one.arrive + 0.15; // driving up, the check and pulling away
  for (const busy of [0.3, 0.5]) {
    const wait = meanWait(cfg, (busy * DAY) / each, 1, 200, tl => tl.gate - tl.arrive) - (one.gate - one.arrive);
    close(wait, each * crommelin(1, busy), 0.1, `gate busy ${busy * 100}% of the time`);
  }
});

test('trucks wait for a crew as long as theory says', () => {
  for (const [crews, busy] of [
    [2, 0.6],
    [3, 0.6],
    [4, 0.7],
    [6, 0.8],
  ]) {
    const cfg = { ...BARE, crews, gateManual: 0 },
      one = alone(cfg),
      each = one.unloaded - one.start;
    assert.equal(each, 65); // 30 pallets at 30 an hour, and 5 minutes to set up
    const wait =
      meanWait(cfg, (busy * crews * DAY) / each, 30, 300, tl => tl.start - tl.arrive) - (one.start - one.arrive);
    close(wait, each * crommelin(crews, busy * crews), 0.1, `${crews} crews, busy ${busy * 100}% of the time`);
  }
});

test("Little's law: trucks counted on site every minute, against how many come and how long they stay", () => {
  for (const key of ['today', 'lane', 'hub', 'dark']) {
    let seen = 0,
      stays = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const cfg = { ...DEFAULTS, ...SETUPS[key].set },
        sim = new DockSim(buildDay(sampleDay(seed, 40), cfg, seed), cfg);
      for (let t = 0.5; t < DAY; t++) {
        sim.advance(t);
        seen += sim.trucks.filter(u => u.tl.arrive != null && u.tl.out == null).length / DAY;
      }
      const { all } = sim.finish().kpis();
      stays += (all.turn * all.n) / DAY;
    }
    close(seen, stays, 0.03, `${SETUPS[key].name}, trucks on site`);
  }
});
