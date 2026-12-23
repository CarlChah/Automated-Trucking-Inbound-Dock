// The last-mile side: freight that came off a truck is sorted by route, loaded on vans and sent out again.
// Vans have their own street, waiting spots and bays, and run on the same event queue as the trucks.
import { CASES, DAY, FLEETS, WAVES } from './config.js';
import { Route, VAN as DRIVE, vanGap } from './path.js';
import { VAN, buildVanBays, buildVanSpots } from './site.js';

const LEAD = 110; // min from a truck's slot until its freight is sorted, for planning, on top of unloading and loading
const EARLY = 12; // min a van is on site before its loading slot
const ENOUGH = 0.7; // share of a full load that is enough once the slot has come
const PATIENCE = 40; // min past its slot after which a van leaves with whatever there is
const GIVE_UP = 180; // min past its slot after which an empty van goes home
const LATE = 15; // min past the plan that still count as on time
const hash = n => {
  const s = Math.sin(n * 91.7 + 4.1) * 43758.5453;
  return s - Math.floor(s);
};

export class LastMile {
  constructor(sim, day) {
    const c = sim.cfg;
    this.sim = sim;
    this.fleet = FLEETS[c.fleet];
    this.share = c.lastMile / 100;
    this.bays = buildVanBays(c.vanBays).sort((a, b) => Math.abs(a.x - 150) - Math.abs(b.x - 150)); // the bays nearest the waiting spots fill first
    this.spots = buildVanSpots();
    this.unsorted = 0;
    this.ready = 0; // pallets waiting to be sorted, and sorted
    this.freight = []; // what is on its way through, oldest first: { n: pallets, arrive: when its truck came, key: that truck }
    this.vans = [];
    this.line = [];
    this.moving = [];
    this.extra = 0;
    this.moved = 0;
    this.upcoming = 0; // line: vans called in and not yet at a bay
    const volume = this.share * day.reduce((a, t) => a + t.pallets, 0);
    this.plan = volume ? this.departures(day, Math.ceil(volume / this.fleet.pallets)) : [];
    for (const d of [-1, 0, 1])
      this.plan.forEach((m, i) => this.book(m + d * DAY, `${d}|van${i}`, `V${String(i + 1).padStart(3, '0')}`));
  }

  // The planned departure of each van, in minutes after midnight, one van for every full load.
  departures(day, n) {
    const { fleet, share } = this,
      w = WAVES[this.sim.cfg.waves],
      bays = this.bays.length,
      gap = fleet.min + 10;
    if (!w.steady)
      return Array.from({ length: n }, (_, i) => {
        const block = Math.floor((i * w.from.length) / n),
          first = Math.ceil((block * n) / w.from.length);
        return w.from[block] + fleet.min + 10 + Math.floor((i - first) / bays) * Math.ceil(gap / 5) * 5;
      });
    // All day: follow the freight. A van is due when enough booked trucks will have been unloaded and sorted. What comes in overnight leaves first.
    const c = this.sim.cfg,
      rate = Math.max(c.crews && c.rate, c.robots && c.robotRate) || c.rate,
      lead = LEAD + (25 / rate) * 60 + fleet.min;
    const [open, close] = w.steady,
      late = m => (m - close + DAY) % DAY,
      ready = day.map(a => ({ m: (a.appt + lead) % DAY, n: a.pallets * share })).sort((a, b) => late(a.m) - late(b.m)),
      out = [];
    let sum = 0;
    for (const f of ready) {
      sum += f.n;
      while (out.length < n && sum >= (out.length + 1) * fleet.pallets - 1e-6)
        out.push(Math.max(f.m >= close || f.m < open ? open : f.m, out[out.length - bays] + gap || 0));
    }
    while (out.length < n) out.push(close);
    return out;
  }

  book(due, key, id) {
    const v = {
      van: true,
      id,
      key,
      due,
      st: 'booked',
      x: VAN.from,
      y: VAN.street,
      h: 0,
      at: null,
      load: 0,
      cap: this.fleet.pallets,
      tl: {},
    };
    this.vans.push(v);
    this.sim.at(due - this.fleet.min - EARLY + (hash(due + this.vans.length) - 0.5) * 8, () => {
      if (v.st === 'booked') this.call(v);
      return 'vans';
    });
    return v;
  }

  call(v) {
    v.st = 'coming';
    this.line.push(v);
    this.line.sort((a, b) => a.due - b.due);
  }

  // pallets sorted an hour
  rate(t) {
    const c = this.sim.cfg;
    return (this.sim.onShift(t) ? c.sorters * c.sortRate : 0) + c.sortRobots * c.sortRobotRate;
  }
  take(n, arrive, key) {
    if (this.share) this.freight.push({ n: n * this.share, arrive, key });
  }

  drive(v, pts, slot, then) {
    const sim = this.sim,
      route = new Route(
        { x: v.x, y: v.y, h: v.h },
        pts,
        slot,
        (sim.weather()?.pace ?? 1) * (sim.cfg.fleet === 'auto' ? sim.cfg.avPace / 100 : 1),
        DRIVE,
      );
    this.moving = this.moving.filter(m => m.t0 + m.route.time > sim.t);
    let t0 = sim.t;
    if (!sim.cfg.quick) for (let k = 0; k < 30 && this.blocked(route, t0); k++) t0 += 0.1;
    const move = { route, t0 };
    this.moving.push(move);
    if (!sim.cfg.quick) sim.trail.push({ route, t0, asked: sim.t, to: t0 + route.time, van: true });
    Object.assign(v, { x: route.end.x, y: route.end.y, h: route.end.h, move });
    sim.at(t0 + route.time, () => {
      v.move = null;
      then();
      return 'vans';
    });
  }

  blocked(route, t0) {
    for (const m of this.moving) {
      const end = Math.min(t0 + route.time, m.t0 + m.route.time);
      for (let t = Math.max(t0, m.t0); t < end;) {
        const room = vanGap(route.at(t - t0), m.route.at(t - m.t0));
        if (room < 0) return true;
        t += Math.max(0.012, room / (2 * DRIVE.v));
      }
    }
    return false;
  }

  posAt(v, t) {
    return v.move ? v.move.route.at(Math.max(0, t - v.move.t0)) : v;
  }

  dispatch() {
    if (!this.share) return;
    const { sim, fleet } = this,
      t = sim.t;
    for (const v of this.line) {
      // in from the street
      if (v.st !== 'coming') continue;
      const spot = this.spots.find(s => !s.unit);
      if (!spot) break;
      spot.unit = v;
      v.spot = spot;
      v.st = 'toSpot';
      v.tl.arrive = t;
      this.drive(
        v,
        [
          { x: VAN.inX, y: VAN.street },
          { x: VAN.inX, y: VAN.back },
          { x: spot.x, y: VAN.back },
          { x: spot.x, y: spot.y },
        ],
        null,
        () => {
          v.st = 'spot';
        },
      );
    }
    for (const v of this.line.filter(v => v.st === 'spot')) {
      // the van that is due first gets the next full load
      const bay = this.bays.find(b => !b.unit),
        slot = v.due - fleet.min;
      if (!bay) break;
      const [least, until] =
        t < slot ? [v.cap, slot] : t < slot + PATIENCE ? [ENOUGH * v.cap, slot + PATIENCE] : [1, slot + GIVE_UP];
      if (this.ready >= least - 1e-6) {
        this.load(v, bay);
        continue;
      }
      if (t >= slot + GIVE_UP) {
        v.st = 'leaving';
        v.spot.unit = null;
        v.tl.out = t;
        v.empty = true;
        this.line = this.line.filter(x => x !== v);
        this.leave(v);
        continue;
      }
      this.wake(least, until);
      break;
    }
    // More freight is ready than the next vans can take: bring a later van forward, or call an extra one.
    const m = ((t % DAY) + DAY) % DAY;
    if (this.ready < 2 * fleet.pallets || m < this.plan[0] || m > this.plan[this.plan.length - 1]) return;
    while (this.upcoming < this.vans.length && this.vans[this.upcoming].st !== 'booked') this.upcoming++;
    let soon = this.line.length;
    for (let i = this.upcoming; i < this.vans.length && this.vans[i].due - t < 90; i++)
      soon += this.vans[i].st === 'booked';
    if (this.ready <= (soon + 2) * fleet.pallets) return;
    const end = t - m + DAY;
    let later = null;
    for (let i = this.upcoming; i < this.vans.length && this.vans[i].due < end; i++)
      if (this.vans[i].st === 'booked') later = this.vans[i];
    if (later) this.moved++;
    else {
      later = this.book(end, `extra|${++this.extra}`, `X${String(this.extra).padStart(3, '0')}`);
      this.vans.pop();
      this.vans.unshift(later);
      this.upcoming++;
    }
    later.due = t + fleet.min + EARLY + 6;
    this.call(later);
  }

  wake(pallets, latest) {
    // come back when that much is sorted, or when the van runs out of patience
    const { sim } = this,
      rate = this.rate(sim.t),
      t = Math.min(
        latest,
        rate && this.unsorted > 0 ? sim.t + Math.max(0.5, ((pallets - this.ready) / rate) * 60 + 0.01) : Infinity,
      );
    if (t <= sim.t || (this.next > sim.t && this.next <= t)) return;
    this.next = t;
    sim.at(t, () => 'vans');
  }

  load(v, bay) {
    const { sim } = this,
      n = Math.min(v.cap, this.ready);
    this.ready -= n;
    this.line = this.line.filter(x => x !== v);
    bay.unit = v;
    v.bay = bay;
    v.load = n;
    v.st = 'toBay';
    v.freight = [];
    for (let left = n; left > 1e-9 && this.freight.length;) {
      const f = this.freight[0],
        k = Math.min(left, f.n);
      v.freight.push({ n: k, arrive: f.arrive, key: f.key });
      f.n -= k;
      left -= k;
      if (f.n < 1e-9) this.freight.shift();
    }
    this.drive(v, [{ x: v.x, y: VAN.lane }], bay, () => {
      v.st = 'loading';
      v.tl.start = sim.t;
      v.tl.need = (this.fleet.min * n) / v.cap;
      sim.after(v.tl.need, () => {
        v.st = 'leaving';
        v.tl.out = sim.t;
        sim.note(
          null,
          `Van ${v.id} left with ${Math.round(n * CASES)} parcels${sim.t > v.due + LATE ? `, ${Math.round(sim.t - v.due)} min late` : ''}`,
          'info',
        );
        this.leave(v);
        return 'vans';
      });
    });
    v.spot.unit = null;
  }

  leave(v) {
    this.drive(
      v,
      [
        { x: v.x, y: VAN.lane },
        { x: VAN.outX, y: VAN.lane },
        { x: VAN.outX, y: VAN.street },
        { x: VAN.to, y: VAN.street },
      ],
      null,
      () => {
        v.st = 'gone';
      },
    );
    if (v.bay) {
      const bay = v.bay;
      this.sim.at(v.move.t0 + 0.12, () => {
        bay.unit = null;
        return 'vans';
      });
    }
  }

  // Today's vans up to the current time.
  kpis() {
    const t = this.sim.t,
      end = Math.min(t, DAY),
      out = this.vans.filter(v => v.tl.out >= 0 && v.tl.out < DAY && v.tl.out <= t && !v.empty),
      due = this.vans.filter(v => v.due >= 0 && v.due + LATE <= end),
      kept = due.filter(v => v.tl.out <= v.due + LATE && !v.empty),
      f = this.sim.flow(t);
    let n = 0,
      wait = 0,
      quick = 0;
    for (const v of out)
      for (const x of v.freight) {
        n += x.n;
        wait += x.n * (v.tl.out - x.arrive);
        if (v.tl.out - x.arrive <= 240) quick += x.n;
      }
    return {
      handoff: n ? wait / n : null,
      quick: n ? (100 * quick) / n : null,
      out: out.length,
      planned: this.plan.length,
      pallets: n,
      onTime: due.length ? (100 * kept.length) / due.length : null,
      late: due.length - kept.length,
      fill: out.length ? (100 * n) / (out.length * this.fleet.pallets) : null,
      waiting: f.unsorted + f.ready,
      unsorted: f.unsorted,
      ready: f.ready,
      baysNow: this.bays.filter(b => b.unit).length,
      extra: this.extra,
      moved: this.moved,
    };
  }
}
