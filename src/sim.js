// The dock as a discrete-event simulation. Every arrival, move, inspection and unload is an event on one queue;
// nothing is time-stepped, so a day runs in milliseconds and gives the same answer at any playback speed.
//
// The same day is simulated three times back to back (yesterday, today, tomorrow) and only today's trucks are scored.
// That way the day opens with the trailers yesterday left behind and closes under tomorrow's arrivals.
import { CASES, DAY, SECURITY, TEAM, THREATS, WEATHER, rosterOf } from './config.js';
import { LastMile } from './lastmile.js';
import { CLOSING, Route, between, parked } from './path.js';
import { rng } from './schedule.js';
import { SITE, buildBays, buildDoors, buildHomes, buildPads, buildStalls, queueSpot, roads } from './site.js';

const FEET = 1.5; // one unit of the site plan
const DRIVER_STOP = 8; // s a driver waits for somebody on foot: a wave, and they go
const HOOK = 4,
  UNHOOK = 3; // min to couple or uncouple a trailer: lines, landing gear, checks
export const WALK = 2; // min for a person in the yard to get to a trailer and check that it is safe to touch
const SEAL = 5; // min after the last pallet of a load going out: straps, seal, papers
const SETUP = 5; // min per trailer before pallets move: door, plate, first count
const COLD = 8; // more min for a refrigerated trailer: temperature check and log
const PAPERWORK = 5; // min for a driver to sign out; driverless trucks close electronically
const CHUNKS = 4; // a trailer reaches the staging floor in this many parts
const OUTAGE = { door: 120, link: 60, storm: 180, robot: 60 }; // min, for things thrown at the dock while it runs
const AHEAD = 45,
  STRETCH = 75; // min before arrival that a truck and the dock agree on its time; the most the dock may push it back

class EventQueue {
  // binary heap ordered by time, then by insertion
  constructor() {
    this.heap = [];
    this.n = 0;
  }

  static before(a, b) {
    return a.t < b.t || (a.t === b.t && a.n < b.n);
  }

  get next() {
    return this.heap[0];
  }

  push(t, run) {
    const h = this.heap,
      e = { t, n: this.n++, run };
    let i = h.length;
    h.push(e);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!EventQueue.before(e, h[p])) break;
      h[i] = h[p];
      i = p;
    }
    h[i] = e;
  }

  pop() {
    const h = this.heap,
      top = h[0],
      e = h.pop();
    if (h.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= h.length) break;
        if (c + 1 < h.length && EventQueue.before(h[c + 1], h[c])) c++;
        if (!EventQueue.before(h[c], e)) break;
        h[i] = h[c];
        i = c;
      }
      h[i] = e;
    }
    return top;
  }
}

const clock = t => {
  const m = ((Math.round(t) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const selfDriving = (u, c) => (u.home ? c.autoYard : !!u.driverless);
const hash = s => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

const wrap = m => ((m % DAY) + DAY) % DAY;
const overlap = (a, b, lo, hi) => Math.max(0, Math.min(b, hi) - Math.max(a, lo));

// Two short breaks and a meal in every 8 hours, as [minutes into the shift, length]. Every second crew goes half an hour later, so the dock never empties.
const breaks = (hours, k) =>
  Array.from({ length: hours / 8 }, (_, s) =>
    [
      [105, 15],
      [225, 30],
      [345, 15],
    ].map(([from, min]) => [s * 480 + from + (k % 2) * 30, min]),
  ).flat();

export class DockSim {
  // events: things thrown at the dock while it ran, [{ t, type }], replayed when the day is rebuilt
  constructor(day, cfg, events = []) {
    this.cfg = cfg;
    this.t = -DAY;
    this.queue = new EventQueue();
    this.log = [];
    this.events = [...events];
    this.doors = buildDoors(cfg);
    this.stalls = buildStalls(cfg.stalls);
    this.pads = buildPads(cfg.pads);
    this.bays = buildBays();
    const team = (n, name, kind) =>
      Array.from({ length: n }, (_, k) => ({
        id: `${name} ${k + 1}`,
        k,
        kind,
        robot: kind !== 'crew',
        unit: null,
        out: -Infinity,
        jobs: [],
        breaks: kind === 'crew' && cfg.breaks ? breaks(cfg.shiftHours, k) : [],
      }));
    const starts = rosterOf(cfg); // crews that start at different times, eight hours each
    this.unloaders = [
      ...(starts
        ? team(starts.length, 'Crew', 'crew').map((w, k) => ({
            ...w,
            from: starts[k] * 60,
            breaks: cfg.breaks ? breaks(TEAM / 60, k) : [],
          }))
        : team(cfg.crews, 'Crew', 'crew')),
      ...team(cfg.robots, 'Robot', 'pallet'),
      ...team(cfg.caseRobots, 'Case robot', 'case'),
    ];
    this.loaders = cfg.crews + cfg.robots > 0;
    // without a robot arm, somebody has to connect and disconnect trailers for vehicles that have no driver
    const nobody = cfg.autoYard || day.some(a => a.driverless && a.mode === 'drop');
    this.hands = nobody && !cfg.arm ? team(cfg.yardHands, 'Yard hand', 'crew') : [];
    if (cfg.nightHands)
      for (const w of this.hands) Object.assign(w, { always: true, breaks: cfg.breaks ? breaks(24, w.k) : [] });
    this.toJoin = []; // trailers that wait for one of them
    this.joins = { n: 0, wait: 0, longest: 0 };
    this.staging = { stock: 0, coming: 0, t: -DAY, put: 0, peak: 0, blocked: 0, wake: null, log: [] };
    this.storm =
      cfg.weather === 'clear'
        ? null
        : { kind: WEATHER[cfg.weather], from: cfg.stormStart * 60, to: (cfg.stormStart + cfg.stormHours) * 60 };
    this.tractors = buildHomes(cfg.yardTractors).map((home, k) => ({
      id: `T${k + 1}`,
      x: home.x,
      y: home.y,
      h: home.h,
      home,
      at: home,
      bare: true,
      task: null,
      jobs: [],
    }));
    this.gate = { queue: [], busy: null, openAt: -Infinity };
    this.link = { down: -Infinity, planned: 0, paced: 0, checked: 0, reviewed: 0, blocked: 0, breaches: 0 };
    this.moving = [];
    this.trail = []; // every drive of the day, for the traffic map
    this.care = { moves: 0, stops: 0, stopped: 0, slower: 0, room: 0, queue: 0 }; // what careful driving costs today: stops, and minutes
    this.padQueue = [];
    this.trucks = [];
    this.noShows = day.filter(a => a.noShow).length;
    this.lastMile = new LastMile(this, day);
    for (const d of [-1, 0, 1])
      for (const a of day)
        if (!a.noShow) {
          const stranger = THREATS[a.threat]?.stranger,
            at = { appt: a.appt + d * DAY, arrive: a.arrive + d * DAY };
          this.expect({ ...a, ...at, threat: stranger ? null : a.threat, key: `${d}|${a.id}`, scored: d === 0 });
          if (stranger && d === 0) this.stranger(a.threat, a.id, at.arrive + 20 + a.luck * 60); // the real truck comes too
        }
    this.scored = this.trucks.filter(u => u.scored);
    this.liveTrucks = day.some(a => a.mode === 'live');
    this.waiting = []; // trucks and dropped trailers that need a door
    // shift changes and ends of breaks; dispatch() does the rest
    const wakes = new Set([
      0,
      cfg.shiftHours * 60,
      ...[...this.unloaders, ...this.hands].flatMap(w =>
        [...(w.from == null ? [] : [0, TEAM]), ...w.breaks.map(([from, min]) => from + min)].map(m =>
          w.from == null ? m : wrap(w.from - cfg.shiftStart * 60) + m,
        ),
      ),
    ]);
    for (const m of wakes) this.daily(cfg.shiftStart * 60 - DAY + m);
    if (cfg.doorsDown)
      this.at(9 * 60, () =>
        [...this.doors]
          .sort((a, b) => ((a.x * 7) % 5) - ((b.x * 7) % 5))
          .slice(0, Math.min(cfg.doorsDown, this.doors.length - 1))
          .forEach(d => this.closeDoor(d, 240)),
      );
    if (this.storm)
      this.at(this.storm.from, () =>
        this.note(
          null,
          `${cfg.weather === 'rain' ? 'Heavy rain' : cfg.weather === 'fog' ? 'Dense fog' : 'Snowstorm'} until ${clock(this.storm.to)}`,
          'warn',
        ),
      );
    for (const e of this.events) this.at(e.t, () => this.happen(e.type));
    this.advance(0);
  }

  /* ---------- clock ---------- */
  at(t, run) {
    this.queue.push(Math.max(t, this.t), run);
  }

  after(min, run) {
    this.at(this.t + min, run);
  }

  advance(t) {
    while (this.queue.next && this.queue.next.t <= t) {
      const e = this.queue.pop();
      this.t = e.t;
      if (e.run() === 'vans') {
        this.settle();
        this.lastMile.dispatch();
      } else this.dispatch();
    }
    this.t = t;
  }

  get done() {
    return this.t >= DAY && this.scored.every(u => u.tl.out != null && u.tl.unloaded != null);
  }

  // Run on until today's last trailer is empty. The limit stops a dock that can never catch up.
  finish(limit = 3 * DAY) {
    this.advance(Math.max(this.t, DAY));
    while (!this.done && this.queue.next && this.queue.next.t <= limit) this.advance(this.queue.next.t);
    if (!this.done) this.advance(limit);
    return this;
  }

  // minutes since the first shift began
  shiftMin(t = this.t) {
    return wrap(t - this.cfg.shiftStart * 60);
  }
  onShift(t = this.t) {
    return this.shiftMin(t) < this.cfg.shiftHours * 60;
  }

  // Is this crew or this person at work? w.from: when its own shift starts, if it has one
  atWork(w, t = this.t) {
    return w.robot || w.always || (w.from == null ? this.onShift(t) : wrap(t - w.from) < TEAM);
  }

  daily(t) {
    this.at(t, () => {
      if (this.trucks.some(u => u.tl.out == null || u.tl.unloaded == null)) this.daily(t + DAY);
    });
  }

  onBreak(w) {
    const m = w.from == null ? this.shiftMin() : wrap(this.t - w.from);
    return w.breaks.some(([from, min]) => m >= from && m < from + min);
  }

  ready(w) {
    return !w.unit && this.t >= w.out && (w.robot || (this.atWork(w) && !this.onBreak(w)));
  }

  note(u, text, kind) {
    if (!u || u.scored) this.log.unshift({ t: this.t, text, kind: kind ?? (u?.driverless ? 'av' : 'driver') });
  }

  /* ---------- movement ---------- */
  // Drive from where u stands to a slot (reversing in), or along `pts` when there is no slot. Then call `then`.
  // Routes are known in advance, so a truck holds still until its whole route is clear of the ones already rolling.
  drive(u, slot, then, pts) {
    const from = { x: u.x, y: u.y, h: u.h },
      start = u.at ? u.at.road : from;
    const c = this.cfg,
      careful = selfDriving(u, c),
      pace = (this.weather()?.pace ?? 1) * (careful ? c.avPace / 100 : 1),
      route = new Route(from, pts ?? roads(start, slot.road), slot, pace),
      usual = route.time;
    const met = this.crossing(u, route);
    if (met != null) route.stop(met, (careful ? c.avStop : Math.min(c.avStop, DRIVER_STOP)) / 60);
    this.moving = this.moving.filter(m => m.t0 + m.route.time > this.t);
    let t0 = this.t;
    for (let k = 0; k < 80 && this.blocked(route, t0, careful, k < 40 ? c.avGap / FEET : 0); k++) t0 += 0.1; // after 4 min it settles for less room, after 8 it goes anyway
    if (this.t >= 0 && this.t < DAY) {
      const k = this.care;
      k.room += t0 - this.t;
      if (careful) {
        k.moves++;
        k.slower += usual * (1 - c.avPace / 100);
        if (met != null) {
          k.stops++;
          k.stopped += route.time - usual;
        }
      }
    }
    const move = { route, t0, careful };
    this.moving.push(move);
    if (!c.quick) this.trail.push({ route, t0, asked: this.t, to: t0 + route.time });
    Object.assign(u, { x: route.end.x, y: route.end.y, h: route.end.h, at: slot, move });
    this.at(t0 + route.time, () => {
      u.move = null;
      then();
    });
    return t0;
  }

  // Somebody on foot crosses in front of it, at a moment that depends on the truck and the move alone. → minutes into the drive, or null
  crossing(u, route) {
    const c = this.cfg,
      first = route.legs[0],
      R = rng(hash(`${u.key ?? u.id}|${(u.n = (u.n ?? 0) + 1)}`) ^ Math.floor((this.trucks[0]?.luck ?? 0) * 1e9)),
      odds = 1 - Math.exp(((-c.footfall * (this.onShift() ? 1 : 0.25)) / 60) * route.time * 0.5);
    if (!first || first.time < 0.3 || R() > odds) return null;
    for (let k = 0; k < 4; k++) {
      const t = first.time * (0.2 + 0.6 * R()),
        p = route.at(t);
      if (p.y > SITE.by1 + 12 && p.y < SITE.gateY - 22 && p.x > SITE.rx0 && p.x < SITE.gateIn + 6) return t;
    }
    return null;
  }

  blocked(route, t0, careful, more) {
    for (const m of this.moving) {
      const room0 = careful || m.careful ? more : 0;
      const end = Math.min(t0 + route.time, m.t0 + m.route.time);
      for (let t = Math.max(t0, m.t0); t < end;) {
        const room = between(route, t - t0, m.route, t - m.t0);
        if (room < room0) return true;
        t += Math.max(0.01, (room - room0) / CLOSING); // they cannot meet sooner than this
      }
    }
    return false;
  }

  posAt(u, t = this.t) {
    if (u.tow) return this.posAt(u.tow, t); // a towed trailer moves as one with its yard tractor
    return u.move ? u.move.route.at(Math.max(0, t - u.move.t0)) : parked(u.x, u.y, u.h);
  }

  /* ---------- weather, breakdowns and surprises ---------- */
  weather(t = this.t) {
    return this.storm && t >= this.storm.from && t < this.storm.to ? this.storm.kind : null;
  }

  closeDoor(d, min) {
    d.down = Math.max(d.down ?? -Infinity, this.t + min);
    this.note(null, `Door ${d.id} out of service until ${clock(d.down)}`, 'warn');
    this.at(d.down, () => {
      if (this.t >= d.down) this.note(null, `Door ${d.id} is back in service`, 'info');
    });
  }

  inject(type) {
    this.events.push({ t: this.t, type });
    this.happen(type);
    this.dispatch();
  }

  happen(type) {
    if (type === 'door') {
      const d = this.doors.find(d => !d.unit && !this.isDown(d)) ?? this.doors.find(d => !this.isDown(d));
      if (d) this.closeDoor(d, OUTAGE.door);
    } else if (type === 'robot') {
      const w = this.unloaders.filter(w => this.t >= w.out).sort((a, b) => b.robot - a.robot || !!a.unit - !!b.unit)[0];
      if (!w) return;
      w.out = this.t + OUTAGE.robot;
      this.note(null, `${w.id} is out until ${clock(w.out)}${w.unit ? ', after this trailer' : ''}`, 'warn');
      this.at(w.out, () => {});
    } else if (type === 'storm') {
      this.storm = { kind: WEATHER.snow, from: this.t, to: this.t + OUTAGE.storm };
      this.note(null, `Snowstorm until ${clock(this.storm.to)}`, 'warn');
    } else if (type === 'link') {
      this.link.down = this.t + OUTAGE.link;
      this.note(null, `Fleet link down until ${clock(this.link.down)}, trucks are checked by hand`, 'warn');
      this.at(this.link.down, () => {
        if (!this.offline()) this.note(null, 'Fleet link is back', 'info');
      });
    } else if (type === 'fake') {
      const known =
        this.trucks.find(u => u.driverless && u.scored && u.arrive > this.t) ??
        this.trucks.find(u => u.driverless && u.scored);
      this.stranger('clone', known?.id ?? 'IN-01', this.t + 4);
    } else if (type === 'seal') {
      const u = this.trucks
        .filter(
          u =>
            u.driverless && ['scheduled', 'approach', 'gateQueue', 'toGate'].includes(u.st) && u.arrive > this.t - 30,
        )
        .sort((a, b) => a.arrive - b.arrive)[0];
      if (u) u.threat = 'seal';
      this.note(u, u ? `${u.id}: the seal opened on the way here` : 'No driverless truck is on its way', 'warn');
    } else if (type === 'rush') {
      const n = this.trucks.filter(u => u.rush).length + 1,
        t = this.t + 10;
      const u = this.expect({
        id: `RUSH-${n}`,
        key: `rush|${n}`,
        carrier: 'Rush load',
        pallets: 14,
        type: 'dry',
        mode: 'live',
        driverless: false,
        rush: true,
        scored: true,
        booked: t,
        appt: t,
        arrive: t,
        assist: 0,
        luck: 0,
      });
      this.scored.push(u);
      this.liveTrucks = true;
      this.note(u, `${u.id} is 10 minutes out, urgent`, 'warn');
    }
  }

  isDown(d) {
    return this.t < (d.down ?? -Infinity);
  }

  /* ---------- gate ---------- */
  expect(a) {
    const u = {
      ...a,
      st: 'scheduled',
      x: SITE.W + 200,
      y: SITE.roadIn,
      h: Math.PI,
      at: null,
      bare: false,
      empty: false,
      door: null,
      stall: null,
      tl: {},
    };
    this.trucks.push(u);
    if (u.driverless && this.cfg.link && !u.stranger) this.at(u.arrive - AHEAD, () => this.plan(u));
    else this.at(u.arrive - 1, () => this.approach(u));
    return u;
  }

  stranger(threat, copy, arrive) {
    const n = this.trucks.filter(u => u.stranger).length + 1;
    this.expect({
      id: `FAKE-${n}`,
      key: `fake|${n}`,
      copy,
      carrier: 'Unknown',
      pallets: 0,
      type: 'dry',
      mode: 'live',
      driverless: true,
      stranger: true,
      threat,
      scored: false,
      booked: arrive,
      appt: arrive,
      arrive,
      assist: 0,
      luck: 0,
    });
  }

  offline() {
    return this.t < this.link.down;
  }

  // The truck shares its arrival time. If nobody could unload it when it gets here, the dock asks it to come later,
  // so it waits on the road at an easy speed and not in the yard.
  plan(u) {
    if (!this.offline()) {
      this.link.planned += u.scored ? 1 : 0;
      let wait = 0;
      if (u.mode === 'live') {
        const due = this.trucks.filter(
            v =>
              v !== u &&
              v.mode === 'live' &&
              v.driverless &&
              ['planned', 'approach'].includes(v.st) &&
              v.arrive <= u.arrive,
          ),
          team = this.unloaders.filter(w => this.atWork(w, u.arrive));
        const units = [...this.waiting, ...this.doors.map(d => d.unit).filter(x => x && x.st === 'docked'), ...due],
          who = team[0] ?? this.unloaders[0] ?? { kind: 'crew' },
          work =
            units.reduce((a, x) => a + this.workTime(who, x) + (this.sends(x) ? this.loadTime(who) : 0), 0) +
            team.reduce((a, w) => a + (w.unit ? Math.max(0, w.jobs[w.jobs.length - 1][1] - this.t) : 0), 0);
        wait = work / Math.min(this.doors.length, team.length || 1) - (u.arrive - this.t);
      } else {
        const inbound = this.trucks.filter(
          v => v !== u && v.mode === 'drop' && ['planned', 'approach', 'gateQueue', 'toGate', 'gate'].includes(v.st),
        ).length;
        if (this.stalls.filter(s => !s.unit).length - 1 <= inbound) wait = 30;
      }
      if (wait > 5) {
        const by = Math.min(STRETCH, wait);
        u.arrive += by;
        u.appt += by;
        u.paced = by;
        this.link.paced += u.scored ? 1 : 0;
        this.note(
          u,
          `${u.id} eases off and comes ${Math.round(by)} min later, at ${clock(u.arrive)}, when it can be unloaded`,
        );
      }
    }
    u.st = 'planned';
    this.at(u.arrive - 1, () => this.approach(u));
  }

  approach(u) {
    // a minute out. Bad weather holds the truck up once.
    const bad = this.weather(u.arrive);
    if (bad && !u.stormed) {
      u.stormed = true;
      const held = bad.hold && u.driverless;
      u.arrive = held ? this.storm.to + u.luck * 60 : u.arrive + bad.delay * 2 * u.luck;
      if (held) this.note(u, `${u.id} is holding for the weather, due ${clock(u.arrive)}`, 'warn');
      this.at(u.arrive - 1, () => this.approach(u));
      return;
    }
    u.st = 'approach';
    this.at(u.arrive, () => this.arriveAtGate(u));
  }

  arriveAtGate(u) {
    u.st = 'gateQueue';
    u.tl.arrive = this.t;
    this.gate.queue.push(u);
    if (this.t >= 0 && this.t < DAY) this.care.queue = Math.max(this.care.queue, this.gate.queue.length);
    Object.assign(u, queueSpot(this.gate.queue.length - 1));
    this.note(u, `${u.id} at the gate, ${u.driverless ? 'driverless' : 'with driver'}`);
    this.gateNext();
  }

  gateNext() {
    const g = this.gate;
    if (g.busy || !g.queue.length) return;
    const u = (g.busy = g.queue.shift());
    u.st = 'toGate';
    Object.assign(u, queueSpot(0));
    g.queue.forEach((q, i) => Object.assign(q, queueSpot(i)));
    this.drive(
      u,
      null,
      () => {
        u.st = 'gate';
        u.atGate = this.t;
        this.after(this.gateTime(u), () => {
          u.tl.gate = this.t;
          if (this.check(u)) this.enter(u);
        });
      },
      [
        { x: SITE.gateIn, y: SITE.roadIn },
        { x: SITE.gateIn, y: SITE.gateY },
      ],
    );
  }

  gateTime(u) {
    const c = this.cfg;
    if (!u.driverless) return c.autoGate ? c.gateAuto : c.gateManual;
    if (this.offline()) return c.gateManual * 2; // a remote person goes through every check
    return (c.autoGate ? c.gateAuto : c.gateManual) + SECURITY[c.security].min;
  }

  // The security check. A truck that fails goes to a holding bay, where a remote person clears it or sends it away.
  check(u) {
    if (!u.driverless) return true;
    const found = u.threat && (this.offline() || SECURITY[this.cfg.security].checks.includes(THREATS[u.threat].check)),
      today = u.scored || u.stranger;
    u.verified = !found;
    if (today) this.link.checked++;
    if (found) {
      u.st = 'flagged';
      if (today) this.link.reviewed++;
      this.note(u.stranger ? null : u, `Stopped at the gate: ${u.id} ${THREATS[u.threat].text}`, 'bad');
      return false;
    }
    if (u.threat) {
      if (today) this.link.breaches++;
      u.missed = true;
      this.note(u.stranger ? null : u, `Let in without noticing: ${u.id} ${THREATS[u.threat].text}`, 'bad');
    }
    // it got in, looks around from a holding bay and leaves
    if (u.stranger) {
      u.st = 'flagged';
      return false;
    }
    return true;
  }

  review(u) {
    if (u.stranger) {
      if (!u.missed) {
        this.link.blocked++;
        this.note(null, `${u.id} was sent away and its details shared with the fleet`, 'warn');
      }
      this.exit(u);
      return;
    }
    this.note(u, `${u.id} cleared by a person after ${this.cfg.reviewMin} min`, 'info');
    u.verified = true;
    this.enter(u);
  }

  clearGate(u) {
    // called once u has somewhere to go; the next truck is called when it has pulled away
    if (this.gate.busy !== u) return;
    if (!this.cfg.quick)
      this.trail.push({ stand: { x: SITE.gateIn, y: SITE.gateY, h: -Math.PI / 2 }, t0: u.atGate, to: this.t });
    u.at = { road: { x: SITE.gateIn, y: SITE.gateY - 1 } };
    this.gate.openAt = this.t;
    this.after(0.15, () => {
      this.gate.busy = null;
      this.gateNext();
    });
  }

  // Arriving trailers never take the last stall. It stays open so an empty can always leave a door; without it a full yard locks up.
  dropStall() {
    return this.stalls.filter(s => !s.unit).length > 1 ? this.freeStall() : null;
  }

  freeStall() {
    return this.stalls.find(s => !s.unit);
  }

  enter(u) {
    const s = u.mode === 'drop' && this.dropStall();
    if (s) {
      u.st = 'toDrop';
      u.stall = s;
      s.unit = u;
      this.freeBay(u);
      this.clearGate(u);
      this.drive(u, s, () => this.after(u.assist, () => this.join(u, UNHOOK, () => this.dropped(u, s))));
      return;
    }
    if (u.mode === 'drop') {
      u.mode = 'live';
      u.turnedAway = true;
      this.liveTrucks = true;
      this.note(u, `Yard full: ${u.id} has to be unloaded live`, 'warn');
    }
    u.st = 'waiting';
    this.waiting.push(u);
  }

  freeBay(u) {
    if (u.bay) {
      u.bay.unit = null;
      u.bay = null;
    }
  }

  holdWaiting() {
    // a truck that failed a check, or has no door yet, moves from the gate to a holding bay
    const u = this.gate.busy;
    if (!u || (u.st !== 'waiting' && u.st !== 'flagged')) return;
    const bay = this.bays.find(b => !b.unit);
    if (!bay) return; // bays full: it blocks the gate
    bay.unit = u;
    u.bay = bay;
    const flagged = u.st === 'flagged';
    u.st = 'toBay';
    this.clearGate(u);
    this.drive(u, bay, () => {
      if (!flagged) {
        u.st = 'waiting';
        return;
      }
      u.st = 'review';
      this.after(this.cfg.reviewMin, () => this.review(u));
    });
  }

  /* ---------- drop and hook ---------- */
  dropped(u, s) {
    const { x, y, h } = u;
    const trailer = {
      trailer: true,
      of: u,
      id: u.id,
      key: u.key,
      scored: u.scored,
      driverless: u.driverless,
      carrier: u.carrier,
      pallets: u.pallets,
      type: u.type,
      qc: u.qc,
      fault: u.fault,
      appt: u.appt,
      st: 'waiting',
      x,
      y,
      h,
      stall: s,
      door: null,
      empty: false,
      tl: { arrive: u.tl.arrive, gate: u.tl.gate },
    };
    s.unit = trailer;
    u.dropped = trailer;
    u.stall = null;
    u.bare = true;
    this.waiting.push(trailer);
    this.note(u, `${u.id} dropped its trailer in ${s.id}`);
    if (u.assist) this.note(u, `${u.id} needed remote help to park (${u.assist} min)`, 'warn');
    // take a trailer back out if one is ready
    const e = this.readyStall();
    if (!e) {
      this.leave(u);
      return;
    }
    const box = e.unit;
    box.st = 'claimed';
    u.st = 'hooking';
    this.drive(u, e, () =>
      this.join(u, HOOK, () => {
        e.unit = null;
        box.st = 'gone';
        u.bare = false;
        u.empty = !box.full;
        u.full = box.full;
        u.hauls = box;
        this.leave(u);
      }),
    );
  }

  // Connects or disconnects a trailer: air and power lines, legs, a last look. A driver or a robot arm starts at once.
  // u: the vehicle that needs it. u.join says who does it, for the 3D view: { t0, t1, by }, with t1 null while it waits
  join(u, min, then) {
    if (!selfDriving(u, this.cfg) || this.cfg.arm) {
      u.join = { t0: this.t, t1: this.t + min, by: selfDriving(u, this.cfg) ? 'arm' : 'driver' };
      this.after(min, () => {
        u.join = null;
        then();
      });
      return;
    }
    u.join = { t0: this.t, t1: null, by: 'hand' };
    this.toJoin.push({ u, min, then, t: this.t });
  }

  startJoining() {
    while (this.toJoin.length) {
      const w = this.hands.find(w => this.ready(w));
      if (!w) return;
      const { u, min, then, t } = this.toJoin.shift(),
        end = this.endOf(w, WALK + min);
      if (t >= 0 && t < DAY) {
        const wait = this.t - t,
          k = this.joins;
        k.n++;
        k.wait += wait;
        k.longest = Math.max(k.longest, wait);
        if (wait >= 30)
          this.note(
            u.home ? null : u,
            `${u.id} waited ${Math.round(wait)} min for somebody to connect or disconnect a trailer`,
            'warn',
          );
      }
      w.unit = u;
      w.jobs.push([this.t, end]);
      w.spot = { x: u.x, y: u.y, h: u.h, t0: this.t, t1: end };
      u.join = { t0: this.t, t1: end, by: 'hand' };
      this.at(end, () => {
        w.unit = null;
        u.join = null;
        then();
      });
    }
  }

  // a parked trailer that may leave, one with a load first
  readyStall(full = true) {
    const list = this.stalls.filter(q => q.unit?.st === 'empty');
    return list.find(q => !!q.unit.full === full) ?? list[0];
  }

  /* ---------- doors ---------- */
  fits(d, u) {
    return d.type === 'both' || d.type === (u.driverless || u.trailer ? 'auto' : 'driver');
  }

  // Lower goes first. Smart: rush loads, a waiting driver, a waiting driverless truck, refrigerated trailers, then the other parked trailers.
  // A trailer parked for more than 8 hours moves up to the front, so a busy day cannot strand it.
  priority(u) {
    if (this.cfg.policy === 'fcfs' && !u.rush) return u.tl.gate;
    const group = u.rush
      ? -1
      : u.trailer
        ? this.t - u.tl.gate > 480
          ? 0
          : u.type === 'reefer'
            ? 2
            : 3
        : u.driverless
          ? 1
          : 0;
    return group * 1e6 + u.tl.gate;
  }

  assignDoors() {
    if (!this.waiting.length || this.doors.every(d => d.unit || this.isDown(d))) return;
    const queue = this.waiting.filter(u => u.st === 'waiting').sort((a, b) => this.priority(a) - this.priority(b));
    for (const u of queue) {
      const open = this.doors.filter(d => !d.unit && !this.isDown(d) && this.fits(d, u));
      if (!open.length) continue;
      if (!u.trailer) {
        this.dock(u, open[0]);
        continue;
      }
      // Yard moves keep one shared door open for trucks that have to wait, and stage no more trailers than there are unloaders.
      if (open[0].type === 'both' && this.liveTrucks && open.length < 2) continue;
      if (
        this.doors.filter(d => d.unit && d.unit.trailer && ['fetching', 'docked'].includes(d.unit.st)).length >=
        this.unloaders.length
      )
        continue;
      const tractor = this.idleTractor();
      if (!tractor) continue;
      this.fetch(tractor, u, open[0]);
    }
  }

  take(u, d) {
    this.waiting = this.waiting.filter(x => x !== u);
    d.unit = u;
  }

  arriveAtDoor(u, d) {
    u.st = 'docked';
    u.tl.docked = this.t;
    d.visits.push({ u, t0: this.t, start: null, end: null, t1: null });
  }

  dock(u, d) {
    this.take(u, d);
    u.st = 'toDoor';
    u.door = d;
    this.freeBay(u);
    this.clearGate(u);
    this.drive(u, d, () =>
      this.after(u.assist, () => {
        this.arriveAtDoor(u, d);
        this.note(
          u,
          `${u.id} at door ${d.id}${u.assist ? ` after ${u.assist} min of remote help` : ''}`,
          u.assist ? 'warn' : undefined,
        );
      }),
    );
  }

  canUnload(w, u) {
    return w.kind === 'crew' || (w.kind === 'case') === (u.type === 'floor');
  }

  workTime(w, u) {
    // min of work, breaks not counted
    const c = this.cfg,
      loose = u.type === 'floor',
      rate = { crew: loose ? c.caseRate : c.rate, pallet: c.robotRate, case: c.caseRobotRate }[w.kind];
    return (
      SETUP +
      (u.type === 'reefer' ? COLD : 0) +
      (u.qc ? c.qcMin : 0) +
      (w.robot && u.fault ? c.faultMin : 0) +
      ((u.pallets * (loose ? CASES : 1)) / rate) * 60
    );
  }

  endOf(w, min) {
    // when work of `min` minutes is done, with the breaks that fall inside it
    let end = this.t + min;
    const day = this.t - this.shiftMin();
    for (const d of [day, day + DAY])
      for (const [from, off] of w.breaks) if (d + from >= this.t && d + from < end) end += off;
    return end;
  }

  // Loads going out. The freight stands ready behind the door. Whether a trailer gets one depends on the truck alone, so a higher share only adds loads.
  sends(u) {
    return (
      this.cfg.outbound > 0 && !u.stranger && this.loaders && rng(hash(`${u.key}|out`))() * 100 < this.cfg.outbound
    );
  }

  loadTime(w) {
    return (this.cfg.outPallets / (w.kind === 'pallet' ? this.cfg.robotRate : this.cfg.rate)) * 60 + SEAL;
  }

  startLoading() {
    if (!this.cfg.outbound) return;
    for (const u of this.doors
      .map(d => d.unit)
      .filter(u => u?.st === 'toLoad')
      .sort((a, b) => this.priority(a) - this.priority(b))) {
      const w = this.unloaders
        .filter(w => w.kind !== 'case' && this.ready(w))
        .sort((a, b) => this.loadTime(a) - this.loadTime(b))[0];
      if (!w) return;
      const end = this.endOf(w, this.loadTime(w)),
        visit = u.door.visits[u.door.visits.length - 1];
      visit.load = [this.t, end];
      Object.assign(u.tl, { load: this.t, loadNeed: end - this.t });
      w.unit = u;
      u.st = 'loading';
      u.by = w;
      w.jobs.push([this.t, end]);
      this.at(end, () => {
        w.unit = null;
        u.tl.loaded = this.t;
        u.empty = false;
        u.full = true;
        this.note(u, `${u.id} loaded at ${u.door.id} with ${this.cfg.outPallets} pallets going out`);
        this.release(u);
      });
    }
  }

  startUnloading() {
    if (this.doors.every(d => d.unit?.st !== 'docked')) return;
    const free = this.unloaders.filter(w => this.ready(w));
    if (!free.length) return;
    const queue = this.doors
        .map(d => d.unit)
        .filter(u => u && u.st === 'docked')
        .sort((a, b) => this.priority(a) - this.priority(b)),
      s = this.staging;
    for (const u of queue) {
      const w = free
        .filter(w => !w.unit && this.canUnload(w, u))
        .sort((a, b) => this.workTime(a, u) - this.workTime(b, u))[0];
      if (!w) continue;
      const over = s.stock + s.coming + u.pallets - this.cfg.staging;
      if (over > 1e-6) {
        u.tl.noRoom ??= this.t;
        this.wakeWhenCleared(over);
        continue;
      }
      const end = this.endOf(w, this.workTime(w, u));
      const visit = u.door.visits[u.door.visits.length - 1],
        took = end - this.t;
      s.coming += u.pallets;
      if (u.tl.noRoom != null) s.blocked += this.t - u.tl.noRoom;
      Object.assign(visit, { start: this.t, by: w });
      Object.assign(u.tl, { start: this.t, need: took });
      w.unit = u;
      u.st = 'unloading';
      u.by = w;
      w.jobs.push([this.t, end]);
      if (u.qc) this.note(u, `${u.id} opened for a quality check`, 'info');
      if (w.robot && u.fault)
        this.note(u, `${w.id} stopped on ${u.id} and needed a person (${this.cfg.faultMin} min)`, 'warn');
      for (let k = 1; k <= CHUNKS; k++)
        this.after((took * k) / CHUNKS, () => {
          s.coming -= u.pallets / CHUNKS;
          s.stock += u.pallets / CHUNKS;
          this.lastMile.take(u.pallets / CHUNKS, u.tl.arrive, u.key);
        });
      this.at(end, () => {
        w.unit = null;
        visit.end = this.t;
        this.unloaded(u);
      });
    }
  }

  /* ---------- staging floor ---------- */
  // pallets an hour
  putRate(t) {
    return (this.onShift(t) ? this.cfg.lifts * this.cfg.liftRate : 0) + this.cfg.carts * this.cfg.cartRate;
  }
  // Freight leaves the staging floor for the racks or for the sorting area. Between two events every rate is constant, because each shift change is an event.
  flow(t) {
    const s = this.staging,
      L = this.lastMile,
      put = this.putRate(s.t),
      hours = Math.max(0, t - s.t) / 60,
      out = Math.min(s.stock, put * hours),
      work = put ? out / put : 0,
      rate = L.rate(s.t);
    const first = Math.min(rate * work, L.unsorted + out * L.share),
      left = L.unsorted + out * L.share - first,
      then = Math.min(rate * (hours - work), left);
    return { stock: s.stock - out, out, unsorted: left - then, ready: L.ready + first + then };
  }

  settle() {
    const s = this.staging,
      f = this.flow(this.t);
    s.stock = f.stock;
    this.lastMile.unsorted = f.unsorted;
    this.lastMile.ready = f.ready;
    if (this.t >= 0 && this.t < DAY) s.put += f.out;
    s.t = this.t;
    if (this.t >= 0) {
      s.peak = Math.max(s.peak, s.stock);
      const last = s.log[s.log.length - 1];
      if (!last || this.t - last[0] >= 10) s.log.push([this.t, s.stock]);
    }
  }

  stockAt(t) {
    return this.flow(t).stock;
  }

  wakeWhenCleared(pallets) {
    const s = this.staging,
      rate = this.putRate(this.t);
    if (!rate || s.stock < pallets) return; // the next shift or the next pallets will wake it
    const t = this.t + (pallets / rate) * 60 + 0.01;
    if (s.wake != null && s.wake > this.t && s.wake <= t) return;
    s.wake = t;
    this.at(t, () => {});
  }

  unloaded(u) {
    u.tl.unloaded = this.t;
    u.empty = true;
    if (u.trailer) u.of.tl.unloaded = this.t;
    this.note(u, `${u.id} unloaded at ${u.door.id} by ${u.by.id.toLowerCase()}, ${u.pallets} pallets`);
    if (this.sends(u)) {
      u.st = 'toLoad';
      return;
    }
    this.release(u);
  }

  release(u) {
    // the work at the door is done
    // waits for a yard tractor
    if (u.trailer) {
      u.st = 'pull';
      return;
    }
    if (u.driverless) {
      this.leave(u);
      return;
    }
    u.st = 'paperwork';
    this.after(PAPERWORK, () => this.leave(u));
  }

  // free time counts once for unloading and once for loading
  freeFor(u) {
    return this.cfg.free * (u.tl.load != null ? 2 : 1);
  }
  clearDoor(u) {
    const d = u.door;
    if (!d) return;
    d.visits[d.visits.length - 1].t1 = this.t;
    d.unit = null;
  }

  /* ---------- yard tractors ---------- */
  idleTractor() {
    return this.cfg.autoYard || this.onShift() ? this.tractors.find(T => !T.task) : null;
  }

  finishMove(T, u, to) {
    // set the trailer down and head home
    u.tow = null;
    T.towing = null;
    Object.assign(u, { x: to.x, y: to.y, h: to.h });
    T.jobs[T.jobs.length - 1][1] = this.t;
    T.st = 'home';
    this.drive(T, T.home, () => {
      T.task = null;
      T.st = null;
    });
  }

  tow(T, u, to, then) {
    // T fetches trailer u from where it stands and puts it in slot `to`
    T.task = u;
    T.st = 'fetch';
    T.jobs.push([this.t, null]);
    const from = u.door && u.st === 'pulling' ? u.door : u.stall;
    this.drive(T, from, () =>
      this.join(T, HOOK, () => {
        u.tow = T;
        T.towing = u;
        T.st = 'tow';
        if (from === u.stall) {
          u.stall.unit = null;
          u.stall = null;
        } else {
          this.clearDoor(u);
          u.door = null;
        }
        this.drive(T, to, () =>
          this.join(T, UNHOOK, () => {
            this.finishMove(T, u, to);
            then();
          }),
        );
      }),
    );
  }

  // stall → door
  fetch(T, u, d) {
    this.take(u, d);
    u.st = 'fetching';
    u.door = d;
    this.tow(T, u, d, () => this.arriveAtDoor(u, d));
  }
  pullEmpties() {
    // door → stall
    for (const d of this.doors) {
      const u = d.unit;
      if (!u || u.st !== 'pull') continue;
      const T = this.idleTractor(),
        s = T && (this.freeStall() ?? this.collectEmpty());
      if (!s) return;
      u.st = 'pulling';
      s.unit = u;
      this.tow(T, u, s, () => {
        u.stall = s;
        u.st = 'empty';
      });
    }
  }

  collectEmpty() {
    // the yard is full: a carrier picks up one of the empties already parked
    const s = this.readyStall(false);
    if (!s) return null;
    this.note(s.unit, `Yard full: the ${s.unit.full ? 'loaded' : 'empty'} trailer in ${s.id} was collected`, 'info');
    s.unit.st = 'gone';
    s.unit = null;
    return s;
  }

  /* ---------- way out ---------- */
  leave(u) {
    // stays put until a pad is free
    if (u.driverless && (this.cfg.launchMin > 0 || this.weather()?.hold)) {
      u.st = 'padQueue';
      this.padQueue.push(u);
      return;
    }
    this.exit(u);
  }

  launchChecks() {
    for (const pad of this.pads) {
      if (pad.unit || !this.padQueue.length) continue;
      const u = (pad.unit = this.padQueue.shift());
      u.st = 'toPad';
      this.clearDoor(u);
      u.door = null;
      const release = () => {
        if (this.weather()?.hold) {
          if (u.st !== 'held') this.note(u, `${u.id} is holding on ${pad.id} until the weather clears`, 'warn');
          u.st = 'held';
          this.at(this.storm.to, release);
          return;
        }
        pad.unit = null;
        this.note(u, `${u.id} passed its launch inspection`);
        this.exit(u);
      };
      this.drive(u, pad, () => {
        u.st = 'launchCheck';
        this.after(this.cfg.launchMin, release);
      });
    }
  }

  exit(u) {
    this.clearDoor(u);
    this.freeBay(u);
    u.door = null;
    u.st = 'leaving';
    const gate = { x: SITE.gateOut, y: SITE.gateY },
      start = u.at.road;
    this.drive(
      u,
      null,
      () => {
        u.st = 'gone';
      },
      [
        ...roads(start, { x: SITE.rx1, y: SITE.ry1 }),
        gate,
        { x: SITE.gateOut, y: SITE.roadOut },
        { x: SITE.far, y: SITE.roadOut },
      ],
    );
    u.tl.exitGate =
      u.move.t0 +
      Math.max(
        0,
        u.move.route.time -
          (SITE.gateOut - SITE.far + 50) /
            (380 * (this.weather()?.pace ?? 1) * (selfDriving(u, this.cfg) ? this.cfg.avPace / 100 : 1)),
      );
    this.at(u.tl.exitGate, () => {
      u.tl.out = this.t;
      if (u.stranger) u.tl.unloaded = this.t;
      const over = this.t - u.tl.arrive - this.freeFor(u);
      if (over > 0 && !u.stranger) this.note(u, `${u.id} left ${Math.round(over)} min past free time`, 'bad');
    });
  }

  dispatch() {
    this.settle();
    this.launchChecks();
    this.pullEmpties();
    this.assignDoors();
    this.holdWaiting();
    this.startJoining();
    this.startLoading();
    this.startUnloading();
    this.lastMile.dispatch();
  }

  /* ---------- results ---------- */
  // Where the time from the gate to an empty trailer goes: average minutes in each stage.
  stages() {
    const done = this.scored
      .filter(u => u.tl.unloaded != null)
      .map(u => ({ a: u.tl.arrive, ...(u.dropped ?? u).tl, gate: u.tl.gate }));
    const mean = f => (done.length ? done.reduce((n, t) => n + f(t), 0) / done.length : 0);
    return {
      gate: mean(t => t.gate - t.a),
      yard: mean(t => t.docked - t.gate),
      door: mean(t => t.start - t.docked),
      unload: mean(t => t.unloaded - t.start),
    };
  }

  // Today's numbers up to the current time. Utilization counts only today's 24 hours.
  kpis() {
    const c = this.cfg,
      now = this.t,
      end = Math.min(now, DAY),
      mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const here = this.scored.filter(u => u.tl.arrive != null),
      stay = u => (u.tl.out ?? now) - u.tl.arrive;
    const group = list => {
      const left = list.filter(u => u.tl.out != null),
        held = list.filter(u => stay(u) > this.freeFor(u) + 1e-6);
      return {
        n: list.length,
        left: left.length,
        turn: mean(left.map(stay)),
        held: held.length,
        heldPct: list.length ? (100 * held.length) / list.length : null,
        over: list.reduce((a, u) => a + Math.max(0, stay(u) - this.freeFor(u)), 0),
      };
    };
    const driver = group(here.filter(u => !u.driverless)),
      av = group(here.filter(u => u.driverless)),
      all = group(here);
    const emptied = here.filter(u => u.tl.unloaded != null),
      toEmpty = emptied.map(u => u.tl.unloaded - u.tl.arrive);

    let duty = 0,
      over = 0; // minutes on shift so far today; minutes crews and yard hands worked past the end of a shift
    for (const d of [-1, 0])
      duty += overlap(d * DAY + c.shiftStart * 60, d * DAY + (c.shiftStart + c.shiftHours) * 60, 0, end);
    const busy = list =>
      list.reduce((a, w) => a + w.jobs.reduce((b, [s, e]) => b + overlap(s, e ?? now, 0, end), 0), 0);
    const cold = here.filter(u => u.type === 'reefer'),
      waited = u => ((u.dropped ?? u).tl.start ?? now) - u.tl.arrive;
    const crews = this.unloaders.filter(w => !w.robot),
      robots = this.unloaders.filter(w => w.robot);
    // from when to when a crew is there, today and yesterday
    const own = (w, d) => d * DAY + (w.from ?? c.shiftStart * 60);
    const crewDuty = crews.reduce(
      (a, w) =>
        a + (w.from == null ? duty : [-1, 0].reduce((b, d) => b + overlap(own(w, d), own(w, d) + TEAM, 0, end), 0)),
      0,
    );
    if (c.shiftHours < 24 || crews.some(w => w.from != null))
      for (const w of [...crews, ...this.hands.filter(w => !w.always)])
        for (const [s, e] of w.jobs)
          for (const d of [-1, 0]) {
            if (w.from == null && c.shiftHours === 24) continue;
            const off = own(w, d) + (w.from == null ? c.shiftHours * 60 : TEAM);
            if (s < off && e > off) over += overlap(off, e, 0, end);
          }
    const share = (list, minutes, all = list.length * minutes) =>
      list.length && all > 0 ? (100 * busy(list)) / all : null;
    const yardDuty = c.autoYard ? end : duty;

    const rate = c.wage * (1 + c.benefits / 100),
      checks = here.filter(u => u.driverless && u.tl.out != null).length * c.launchMin;
    const hours = {
      crews: (crewDuty + over) / 60,
      yard: ((c.autoYard ? 0 : this.tractors.length) * duty + this.hands.length * (c.nightHands ? end : duty)) / 60,
      gate: c.autoGate ? 0 : (c.aroundClock ? end : duty) / 60,
      checks: checks / 60,
      putaway: (c.lifts * duty) / 60,
      sorting: (c.sorters * duty) / 60,
    };
    const laborHours = hours.crews + hours.yard + hours.gate + hours.checks + hours.putaway + hours.sorting,
      labor = laborHours * rate;
    const equipment =
      ((robots.length * c.robotDay +
        c.carts * c.cartDay +
        c.sortRobots * c.sortDay +
        this.tractors.length * (c.autoYard ? c.yardDay + (c.arm ? c.armDay : 0) : c.tractorDay) +
        (c.autoGate ? c.gateDay : 0)) *
        end) /
      DAY;
    const facility =
        ((this.doors.length * c.doorDay + this.stalls.length * c.stallDay + (c.lastMile ? c.vanBays * c.bayDay : 0)) *
          end) /
        DAY,
      detention = (all.over / 60) * c.detRate,
      cost = labor + equipment + facility + detention,
      loads = here.filter(u => (u.dropped ?? u).tl.loaded != null).length,
      pallets = emptied.reduce((a, u) => a + u.pallets, 0);
    return {
      onTime: here.length ? (100 * here.filter(u => Math.abs(u.tl.arrive - u.appt) <= 30).length) / here.length : null,
      doorWait: mean(
        here
          .map(u => ((u.dropped ?? u).tl.docked != null && u.mode === 'live' ? u.tl.docked - u.tl.gate : null))
          .filter(x => x != null),
      ),
      dwell: mean(here.filter(u => u.dropped?.tl.docked != null).map(u => u.dropped.tl.docked - u.tl.gate)),
      risk: here.filter(u => u.tl.out == null && stay(u) >= 0.75 * this.freeFor(u) && stay(u) <= this.freeFor(u))
        .length,
      onSite: this.trucks.filter(u => u.tl.arrive != null && u.tl.out == null).length,
      yardNow: this.stalls.filter(s => s.unit).length,
      doorsNow: this.doors.filter(d => d.unit).length,
      moves:
        yardDuty > 0
          ? this.tractors.reduce((a, T) => a + T.jobs.filter(([s, e]) => e != null && s >= 0 && s < DAY).length, 0) /
            this.tractors.length /
            (yardDuty / 480)
          : null, // per tractor per 8 hours
      total: this.scored.length,
      arrived: here.length,
      unloaded: emptied.length,
      pallets,
      driver,
      av,
      all,
      wait: mean(here.filter(u => u.tl.gate != null).map(u => u.tl.gate - u.tl.arrive)), // queue and check-in at the gate
      toEmpty: mean(toEmpty),
      toEmptyMax: toEmpty.length ? Math.max(...toEmpty) : null,
      night: here.filter(u => !this.onShift(u.tl.arrive)).length,
      turnedAway: here.filter(u => u.turnedAway).length,
      care: {
        ...this.care,
        perTruck: here.length ? (this.care.stopped + this.care.slower + this.care.room) / here.length : 0,
      },
      // trailers that somebody had to walk over to: how many, and the minutes each one waited for that
      joins: {
        n: this.joins.n,
        wait: this.joins.n ? this.joins.wait / this.joins.n : null,
        longest: this.joins.longest,
        now: this.toJoin.length,
        by: this.hands.length,
      },
      assists: here.filter(u => u.assist).length,
      noShows: this.noShows,
      link: { ...this.link, offline: this.offline() },
      // trailers loaded, and % of trucks that left with a load
      out: {
        loads,
        pct: all.left ? (100 * here.filter(u => u.tl.out != null && u.full).length) / all.left : null,
      },
      reefers: { n: cold.length, late: cold.filter(u => waited(u) > c.reeferMax).length },
      staging: { now: this.stockAt(now), peak: this.staging.peak, blocked: this.staging.blocked },
      stages: this.stages(),
      vans: this.lastMile.kpis(),
      crewUse: share(crews, duty, crewDuty),
      robotUse: share(robots, end),
      unloadUse: this.unloaders.length
        ? (100 * busy(this.unloaders)) / Math.max(1, crewDuty + robots.length * end)
        : null,
      yardUse: share(this.tractors, yardDuty),
      doorUse:
        end > 0
          ? (100 *
              this.doors.reduce(
                (a, d) => a + d.visits.reduce((b, v) => b + overlap(v.t0, v.t1 ?? now, 0, end), 0),
                0,
              )) /
            (this.doors.length * end)
          : null,
      hours,
      laborHours,
      labor,
      equipment,
      facility,
      detention,
      cost,
      costPerPallet: pallets ? cost / (pallets + loads * c.outPallets) : null,
      finished: this.done,
    };
  }
}
