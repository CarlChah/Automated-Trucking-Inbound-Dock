// The dock as a discrete-event simulation. Every arrival, move, inspection and unload is an event on one queue;
// nothing is time-stepped, so a day runs in milliseconds and gives the same answer at any playback speed.
//
// The same day is simulated three times back to back (yesterday, today, tomorrow) and only today's trucks are scored.
// That way the day opens with the trailers yesterday left behind and closes under tomorrow's arrivals.
import { DAY } from './config.js';
import { SITE, buildDoors, dockPos, padX, ringPath, snap, stallX } from './site.js';

const SPEED = 380;          // yard speed, units per minute (about 6.5 mph)
const HOOK = 4, UNHOOK = 3; // min to couple or uncouple a trailer: lines, landing gear, checks
const SETUP = 5;            // min per trailer before pallets move: door, plate, first count
const PAPERWORK = 5;        // min for a driver to sign out; driverless trucks close electronically

class EventQueue {   // binary heap ordered by time, then by insertion
  constructor() { this.heap = []; this.n = 0; }
  static before(a, b) { return a.t < b.t || (a.t === b.t && a.n < b.n); }
  get next() { return this.heap[0]; }
  push(t, run) {
    const h = this.heap, e = { t, n: this.n++, run }; let i = h.length; h.push(e);
    while (i > 0) { const p = (i - 1) >> 1; if (!EventQueue.before(e, h[p])) break; h[i] = h[p]; i = p; }
    h[i] = e;
  }
  pop() {
    const h = this.heap, top = h[0], e = h.pop();
    if (h.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= h.length) break;
        if (c + 1 < h.length && EventQueue.before(h[c + 1], h[c])) c++;
        if (!EventQueue.before(h[c], e)) break;
        h[i] = h[c]; i = c;
      }
      h[i] = e;
    }
    return top;
  }
}

const overlap = (a, b, lo, hi) => Math.max(0, Math.min(b, hi) - Math.max(a, lo));

export class DockSim {
  constructor(day, cfg) {
    this.cfg = cfg; this.t = -DAY; this.queue = new EventQueue(); this.log = [];
    this.doors = buildDoors(cfg);
    this.stalls = Array.from({ length: cfg.stalls }, (_, k) => ({ id: `Y${k + 1}`, x: stallX(k), unit: null }));
    this.pads = Array.from({ length: cfg.pads }, (_, k) => ({ id: `L${k + 1}`, x: padX(k), unit: null }));
    this.unloaders = [
      ...Array.from({ length: cfg.crews }, (_, k) => ({ id: `Crew ${k + 1}`, rate: cfg.rate, robot: false, unit: null, jobs: [] })),
      ...Array.from({ length: cfg.robots }, (_, k) => ({ id: `Robot ${k + 1}`, rate: cfg.robotRate, robot: true, unit: null, jobs: [] })),
    ];
    this.tractors = Array.from({ length: cfg.yardTractors }, (_, k) => ({ id: `T${k + 1}`, x: SITE.rx0 + 8 + k * 14, y: SITE.ry1, h: 0, home: SITE.rx0 + 8 + k * 14, task: null, jobs: [] }));
    this.gate = { queue: [], busy: null };
    this.padQueue = [];
    this.trucks = [];
    for (const d of [-1, 0, 1]) for (const a of day) {
      const u = {
        ...a, key: `${d}|${a.id}`, scored: d === 0, appt: a.appt + d * DAY, arrive: a.arrive + d * DAY,
        st: 'scheduled', x: SITE.W + 60, y: SITE.roadY, h: Math.PI, bare: false, empty: false, door: null, stall: null, trailer: null, tl: {},
      };
      this.trucks.push(u); this.at(u.arrive, () => this.arriveAtGate(u));
    }
    this.scored = this.trucks.filter(u => u.scored);
    this.liveTrucks = day.some(a => a.mode === 'live');
    this.waiting = [];   // trucks and dropped trailers that need a door
    this.at(cfg.shiftStart * 60 - DAY, () => this.shiftStarts());
    this.advance(0);
  }

  /* ---------- clock ---------- */
  at(t, run) { this.queue.push(Math.max(t, this.t), run); }
  after(min, run) { this.at(this.t + min, run); }
  advance(t) {
    while (this.queue.next && this.queue.next.t <= t) { const e = this.queue.pop(); this.t = e.t; e.run(); this.dispatch(); }
    this.t = t;
  }
  get done() { return this.t >= DAY && this.scored.every(u => u.tl.out != null && u.tl.unloaded != null); }
  // Run on until today's last trailer is empty. The limit stops a dock that can never catch up.
  finish(limit = 3 * DAY) {
    this.advance(Math.max(this.t, DAY));
    while (!this.done && this.queue.next && this.queue.next.t <= limit) this.advance(this.queue.next.t);
    if (!this.done) this.advance(limit);
    return this;
  }
  shiftStarts() {   // the event itself is enough: after every event, dispatch() gives idle crews work
    if (this.trucks.some(u => u.tl.out == null || u.tl.unloaded == null)) this.after(DAY, () => this.shiftStarts());
  }
  onShift(t = this.t) { const m = (((t - this.cfg.shiftStart * 60) % DAY) + DAY) % DAY; return m < this.cfg.shiftHours * 60; }
  note(u, text, kind) { if (u.scored) this.log.unshift({ t: this.t, text, kind: kind ?? (u.driverless ? 'av' : 'driver') }); }

  /* ---------- movement ---------- */
  // Drive through `pts`, then call `then`. A point with rev: true is reversed into.
  drive(u, pts, then) {
    const p = this.posAt(u), legs = []; let t = this.t, from = p;
    for (const to of pts) {
      const len = Math.hypot(to.x - from.x, to.y - from.y); if (len < 1e-6) continue;
      const h = Math.atan2(to.y - from.y, to.x - from.x) + (to.rev ? Math.PI : 0);
      legs.push({ from, to, h, t0: t, t1: t + len / SPEED }); t += len / SPEED; from = to;
    }
    const last = legs[legs.length - 1];
    Object.assign(u, { x: from.x, y: from.y, h: last ? last.h : p.h, legs });
    this.at(t, () => { u.legs = null; then(); });
  }
  posAt(u, t = this.t) {
    const leg = u.legs && u.legs.find(l => t < l.t1); if (!leg) return { x: u.x, y: u.y, h: u.h };
    const f = Math.max(0, (t - leg.t0) / (leg.t1 - leg.t0));
    return { x: leg.from.x + (leg.to.x - leg.from.x) * f, y: leg.from.y + (leg.to.y - leg.from.y) * f, h: leg.h };
  }
  toRing(u) {   // from where u stands back onto the ring road
    const p = this.posAt(u);
    if (u.door) return [u.door.road];
    if (p.x > SITE.rx1 + 1) return [{ x: p.x, y: SITE.ry1 }, { x: SITE.rx1, y: SITE.ry1 }];
    if (p.y > SITE.ry1 + 1) return [{ x: p.x, y: SITE.ry1 }];
    return [snap(p)];
  }
  route(u, to) { const start = this.toRing(u); return start.concat(ringPath(start[start.length - 1], to)); }
  backInto(slot) { return [{ x: slot.x, y: SITE.parkY, rev: true }]; }

  /* ---------- gate ---------- */
  arriveAtGate(u) {
    u.st = 'gateQueue'; u.tl.arrive = this.t; this.gate.queue.push(u);
    this.note(u, `${u.id} at the gate, ${u.driverless ? 'driverless' : 'with driver'}`);
    this.gateNext();
  }
  gateNext() {
    const g = this.gate; if (g.busy || !g.queue.length) return;
    const u = g.busy = g.queue.shift(); u.st = 'gate'; u.x = SITE.gateOut + 22; u.legs = null;
    this.drive(u, [{ x: SITE.gateIn, y: SITE.roadY }, { x: SITE.gateIn, y: SITE.gateY }], () => {
      this.after(this.cfg.autoGate ? this.cfg.gateAuto : this.cfg.gateManual, () => { g.busy = null; u.tl.gate = this.t; this.enter(u); this.gateNext(); });
    });
  }
  // Arriving trailers never take the last stall. It stays open so an empty can always leave a door; without it a full yard locks up.
  dropStall() { return this.stalls.filter(s => !s.unit).length > 1 ? this.freeStall() : null; }
  freeStall() { return this.stalls.find(s => !s.unit); }
  enter(u) {
    const s = u.mode === 'drop' && this.dropStall();
    if (s) {
      u.st = 'toDrop'; u.stall = s; s.unit = u;
      this.drive(u, this.route(u, { x: s.x, y: SITE.ry1 }).concat(this.backInto(s)), () => this.after(u.assist + UNHOOK, () => this.dropped(u, s)));
      return;
    }
    if (u.mode === 'drop') { u.mode = 'live'; u.turnedAway = true; this.liveTrucks = true; this.note(u, `Yard full: ${u.id} has to be unloaded live`, 'warn'); }
    u.st = 'waiting'; this.waiting.push(u);
  }

  /* ---------- drop and hook ---------- */
  dropped(u, s) {
    const { x, y, h } = u;
    const trailer = { trailer: true, of: u, id: u.id, key: u.key, scored: u.scored, driverless: u.driverless, carrier: u.carrier, pallets: u.pallets, appt: u.appt, st: 'waiting', x, y, h, stall: s, door: null, empty: false, tl: { arrive: u.tl.arrive, gate: u.tl.gate } };
    s.unit = trailer; u.dropped = trailer; u.stall = null; u.bare = true; this.waiting.push(trailer);
    this.note(u, `${u.id} dropped its trailer in ${s.id}`);
    if (u.assist) this.note(u, `${u.id} needed remote help to park (${u.assist} min)`, 'warn');
    // take an empty trailer back out if one is ready
    const e = this.stalls.find(q => q.unit && q.unit.st === 'empty');
    if (!e) { this.leave(u); return; }
    const box = e.unit; box.st = 'claimed'; u.st = 'hooking';
    this.drive(u, this.route(u, { x: e.x, y: SITE.ry1 }).concat(this.backInto(e)), () => this.after(HOOK, () => { e.unit = null; box.st = 'gone'; u.bare = false; u.empty = true; this.leave(u); }));
  }

  /* ---------- doors ---------- */
  fits(d, u) { return d.type === 'both' || d.type === (u.driverless || u.trailer ? 'auto' : 'driver'); }
  // Lower goes first. Smart: a waiting driver, then a waiting driverless truck, then parked trailers, oldest first in each group.
  // A trailer parked for more than 8 hours moves up to the front, so a busy day cannot strand it.
  priority(u) {
    if (this.cfg.policy === 'fcfs') return u.tl.gate;
    const group = u.trailer ? (this.t - u.tl.gate > 480 ? 0 : 2) : u.driverless ? 1 : 0;
    return group * 1e6 + u.tl.gate;
  }
  assignDoors() {
    const queue = this.waiting.filter(u => u.st === 'waiting').sort((a, b) => this.priority(a) - this.priority(b));
    for (const u of queue) {
      const open = this.doors.filter(d => !d.unit && this.fits(d, u)); if (!open.length) continue;
      if (!u.trailer) { this.dock(u, open[0]); continue; }
      // Yard moves keep one shared door open for trucks that have to wait, and stage no more trailers than there are unloaders.
      if (open[0].type === 'both' && this.liveTrucks && open.length < 2) continue;
      if (this.doors.filter(d => d.unit && d.unit.trailer && ['fetching', 'docked'].includes(d.unit.st)).length >= this.unloaders.length) continue;
      const tractor = this.idleTractor(); if (!tractor) continue;
      this.fetch(tractor, u, open[0]);
    }
  }
  take(u, d) { this.waiting = this.waiting.filter(x => x !== u); d.unit = u; }
  arriveAtDoor(u, d) { u.st = 'docked'; u.tl.docked = this.t; d.visits.push({ u, t0: this.t, start: null, end: null, t1: null }); }
  dock(u, d) {
    this.take(u, d); u.st = 'toDoor'; const pts = this.route(u, d.road).concat([{ ...dockPos(d), rev: true }]); u.door = d;
    this.drive(u, pts, () => this.after(u.assist, () => {
      this.arriveAtDoor(u, d); this.note(u, `${u.id} at door ${d.id}${u.assist ? ` after ${u.assist} min of remote help` : ''}`, u.assist ? 'warn' : undefined);
    }));
  }
  startUnloading() {
    const queue = this.doors.map(d => d.unit).filter(u => u && u.st === 'docked').sort((a, b) => this.priority(a) - this.priority(b));
    for (const u of queue) {
      const w = this.unloaders.filter(w => !w.unit && (w.robot || this.onShift())).sort((a, b) => b.rate - a.rate)[0]; if (!w) return;
      const need = SETUP + u.pallets / w.rate * 60, visit = u.door.visits[u.door.visits.length - 1];
      w.unit = u; u.st = 'unloading'; u.by = w; u.tl.start = visit.start = this.t; u.tl.need = need; w.jobs.push([this.t, this.t + need]);
      this.after(need, () => { w.unit = null; visit.end = this.t; this.unloaded(u); });
    }
  }
  unloaded(u) {
    u.tl.unloaded = this.t; u.empty = true; if (u.trailer) u.of.tl.unloaded = this.t;
    this.note(u, `${u.id} unloaded at ${u.door.id} by ${u.by.id.toLowerCase()}, ${u.pallets} pallets`);
    if (u.trailer) { u.st = 'pull'; return; }   // waits for a yard tractor
    if (u.driverless) { this.leave(u); return; }
    u.st = 'paperwork'; this.after(PAPERWORK, () => this.leave(u));
  }
  clearDoor(u) { const d = u.door; if (!d) return; d.visits[d.visits.length - 1].t1 = this.t; d.unit = null; }

  /* ---------- yard tractors ---------- */
  idleTractor() { return this.cfg.autoYard || this.onShift() ? this.tractors.find(T => !T.task) : null; }
  hitched(T, u, then) { u.tow = T; T.towing = u; then(); }
  release(T, u) { const p = this.posAt(T); u.tow = null; T.towing = null; return p; }
  finishMove(T) {
    T.jobs[T.jobs.length - 1][1] = this.t; T.task = null;
    this.drive(T, this.route(T, { x: T.home, y: SITE.ry1 }), () => {});
  }
  fetch(T, u, d) {   // stall → door
    const s = u.stall; this.take(u, d); u.st = 'fetching'; u.door = d; T.task = u; T.jobs.push([this.t, null]);
    this.drive(T, this.route(T, { x: s.x, y: SITE.ry1 }).concat([{ x: s.x, y: SITE.parkY - 10, rev: true }]), () => this.after(HOOK, () => this.hitched(T, u, () => {
      s.unit = null; u.stall = null;
      this.drive(T, this.route(T, d.road).concat([{ ...dockPos(d, 32), rev: true }]), () => this.after(UNHOOK, () => {
        this.release(T, u); Object.assign(u, dockPos(d), { h: Math.atan2(d.ny, d.nx) }); this.arriveAtDoor(u, d); this.finishMove(T);
      }));
    })));
  }
  pullEmpties() {   // door → stall
    for (const d of this.doors) {
      const u = d.unit; if (!u || u.st !== 'pull') continue;
      const T = this.idleTractor(), s = T && (this.freeStall() ?? this.collectEmpty()); if (!s) return;
      u.st = 'pulling'; s.unit = u; T.task = u; T.jobs.push([this.t, null]);
      this.drive(T, this.route(T, d.road).concat([{ ...dockPos(d, 32), rev: true }]), () => this.after(HOOK, () => this.hitched(T, u, () => {
        this.clearDoor(u); u.door = null;
        this.drive(T, this.route(T, { x: s.x, y: SITE.ry1 }).concat([{ x: s.x, y: SITE.parkY - 10, rev: true }]), () => this.after(UNHOOK, () => {
          this.release(T, u); Object.assign(u, { x: s.x, y: SITE.parkY, h: -Math.PI / 2, stall: s, st: 'empty' }); this.finishMove(T);
        }));
      })));
    }
  }

  collectEmpty() {   // the yard is full: a carrier picks up one of the empties already parked
    const s = this.stalls.find(q => q.unit && q.unit.st === 'empty'); if (!s) return null;
    this.note(s.unit, `Yard full: the empty trailer in ${s.id} was collected`, 'info'); s.unit.st = 'gone'; s.unit = null;
    return s;
  }

  /* ---------- way out ---------- */
  leave(u) {
    if (u.driverless && this.cfg.launchMin > 0) { u.st = 'padQueue'; this.padQueue.push(u); return; }   // stays put until a pad is free
    this.exit(u);
  }
  launchChecks() {
    for (const pad of this.pads) {
      if (pad.unit || !this.padQueue.length) continue;
      const u = pad.unit = this.padQueue.shift(); u.st = 'toPad';
      const pts = this.route(u, { x: pad.x, y: SITE.ry1 }).concat(this.backInto(pad)); this.clearDoor(u); u.door = null;
      this.drive(u, pts, () => { u.st = 'launchCheck'; this.after(this.cfg.launchMin, () => { pad.unit = null; this.note(u, `${u.id} passed its launch inspection`); this.exit(u); }); });
    }
  }
  exit(u) {
    const pts = this.route(u, { x: SITE.rx1, y: SITE.ry1 }).concat([{ x: SITE.gateOut, y: SITE.ry1 }, { x: SITE.gateOut, y: SITE.roadY }]);
    this.clearDoor(u); u.door = null; u.st = 'leaving';
    this.drive(u, pts, () => {
      u.tl.out = this.t; const over = this.t - u.tl.arrive - this.cfg.free;
      if (over > 0) this.note(u, `${u.id} left ${Math.round(over)} min past free time`, 'bad');
      this.drive(u, [{ x: SITE.W + 60, y: SITE.roadY }], () => { u.st = 'gone'; });
    });
  }
  dispatch() { this.launchChecks(); this.pullEmpties(); this.assignDoors(); this.startUnloading(); }

  /* ---------- results ---------- */
  // Today's numbers up to the current time. Utilization counts only today's 24 hours.
  kpis() {
    const c = this.cfg, now = this.t, end = Math.min(now, DAY), mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const here = this.scored.filter(u => u.tl.arrive != null), stay = u => (u.tl.out ?? now) - u.tl.arrive;
    const group = list => {
      const left = list.filter(u => u.tl.out != null), held = list.filter(u => stay(u) > c.free + 1e-6);
      return { n: list.length, left: left.length, turn: mean(left.map(stay)), held: held.length, heldPct: list.length ? 100 * held.length / list.length : null, over: list.reduce((a, u) => a + Math.max(0, stay(u) - c.free), 0) };
    };
    const driver = group(here.filter(u => !u.driverless)), av = group(here.filter(u => u.driverless)), all = group(here);
    const emptied = here.filter(u => u.tl.unloaded != null), toEmpty = emptied.map(u => u.tl.unloaded - u.tl.arrive);

    let duty = 0, over = 0;   // minutes on shift so far today; minutes worked past the end of a shift
    for (const d of [-1, 0]) duty += overlap(d * DAY + c.shiftStart * 60, d * DAY + (c.shiftStart + c.shiftHours) * 60, 0, end);
    const busy = list => list.reduce((a, w) => a + w.jobs.reduce((b, [s, e]) => b + overlap(s, e ?? now, 0, end), 0), 0);
    const crews = this.unloaders.filter(w => !w.robot), robots = this.unloaders.filter(w => w.robot);
    if (c.shiftHours < 24) for (const w of crews) for (const [s, e] of w.jobs) for (const d of [-1, 0]) {
      const off = d * DAY + (c.shiftStart + c.shiftHours) * 60; if (s < off && e > off) over += overlap(off, e, 0, end);
    }
    const share = (list, minutes) => list.length && minutes > 0 ? 100 * busy(list) / (list.length * minutes) : null;
    const yardDuty = c.autoYard ? end : duty;

    const rate = c.wage * (1 + c.benefits / 100), checks = here.filter(u => u.driverless && u.tl.out != null).length * c.launchMin;
    const hours = {
      crews: (crews.length * duty + over) / 60, yard: c.autoYard ? 0 : this.tractors.length * duty / 60,
      gate: c.autoGate ? 0 : (c.aroundClock ? end : duty) / 60, checks: checks / 60,
    };
    const laborHours = hours.crews + hours.yard + hours.gate + hours.checks, labor = laborHours * rate;
    const equipment = (robots.length * c.robotDay + (c.autoYard ? this.tractors.length * c.yardDay : 0) + (c.autoGate ? c.gateDay : 0)) * end / DAY;
    const detention = all.over / 60 * c.detRate, cost = labor + equipment + detention, pallets = emptied.reduce((a, u) => a + u.pallets, 0);
    return {
      total: this.scored.length, arrived: here.length, unloaded: emptied.length, pallets, driver, av, all,
      wait: mean(here.filter(u => u.tl.gate != null).map(u => u.tl.gate - u.tl.arrive)),   // queue and check-in at the gate
      toEmpty: mean(toEmpty), toEmptyMax: toEmpty.length ? Math.max(...toEmpty) : null,
      night: here.filter(u => !this.onShift(u.tl.arrive)).length, turnedAway: here.filter(u => u.turnedAway).length,
      assists: here.filter(u => u.assist).length,
      crewUse: share(crews, duty), robotUse: share(robots, end), unloadUse: this.unloaders.length ? 100 * busy(this.unloaders) / Math.max(1, crews.length * duty + robots.length * end) : null,
      yardUse: share(this.tractors, yardDuty), doorUse: end > 0 ? 100 * this.doors.reduce((a, d) => a + d.visits.reduce((b, v) => b + overlap(v.t0, v.t1 ?? now, 0, end), 0), 0) / (this.doors.length * end) : null,
      hours, laborHours, labor, equipment, detention, cost, costPerPallet: pallets ? cost / pallets : null, finished: this.done,
    };
  }
}
