// Turns a list of waypoints into a route a truck can drive: rounded corners, and a pull-past-and-reverse into every slot.
// A position on a route is the middle of the trailer, or of the van. Lengths are site units, times are minutes.
// v, rev: forward and reverse speed. turn: turning radius. past: how far past the turn it pulls before reversing.
export const TRUCK = { v: 380, rev: 230, turn: 20, past: 20 },
  VAN = { v: 330, rev: 150, turn: 9, past: 8, rigid: true };
const RAMP = 0.06; // min to reach full speed, or to stop

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
  far = (x, y) => Math.sqrt(x * x + y * y),
  len = v => far(v.x, v.y); // several times faster than Math.hypot, and this runs millions of times
const unit = v => {
  const l = len(v) || 1;
  return { x: v.x / l, y: v.y / l };
};

const step = (p, d, s) => ({ x: p.x + d.x * s, y: p.y + d.y * s });

function rounded(pts, radius) {
  // polyline with its corners replaced by arcs
  const clean = pts.filter((p, i) => !i || len(sub(p, pts[i - 1])) > 1e-6),
    out = [clean[0]];
  for (let i = 1; i < clean.length - 1; i++) {
    const a = clean[i - 1],
      p = clean[i],
      b = clean[i + 1],
      u = unit(sub(p, a)),
      v = unit(sub(b, p));
    const turn = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
    if (turn < 0.02) continue;
    const share = (q, last) => len(sub(p, q)) * (last ? 1 : 0.5); // two corners share the leg between them
    const cut = Math.min(
        radius * Math.tan(Math.min(turn, 2.6) / 2),
        share(a, i === 1),
        share(b, i === clean.length - 2),
      ),
      p0 = step(p, u, -cut),
      p1 = step(p, v, cut),
      n = Math.ceil(turn / 0.12);
    for (let k = 0; k <= n; k++) {
      // a quadratic through the corner is close enough to an arc at these angles
      const t = k / n,
        s = 1 - t;
      out.push({ x: s * s * p0.x + 2 * s * t * p.x + t * t * p1.x, y: s * s * p0.y + 2 * s * t * p.y + t * t * p1.y });
    }
  }
  if (clean.length > 1) out.push(clean[clean.length - 1]);
  return out;
}

class Leg {
  // one stretch in one gear
  constructor(pts, gear, speed) {
    this.gear = gear;
    this.pts = [pts[0]];
    this.s = [0];
    for (const p of pts.slice(1)) {
      const d = len(sub(p, this.pts[this.pts.length - 1]));
      if (d > 1e-6) {
        this.s.push(this.s[this.s.length - 1] + d);
        this.pts.push(p);
      }
    }
    this.length = this.s[this.s.length - 1];
    this.v = speed;
    const reach = this.v * RAMP;
    this.time = this.length >= reach ? this.length / this.v + RAMP : 2 * Math.sqrt((this.length * RAMP) / this.v);
  }

  at(s) {
    // a point on the line, carried straight on past either end
    const { pts, s: cum } = this,
      n = pts.length;
    if (n < 2) return pts[0];
    let lo = 0,
      hi = n - 2;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (cum[m] <= s) lo = m;
      else hi = m - 1;
    }
    const a = pts[lo],
      b = pts[lo + 1],
      k = (s - cum[lo]) / (cum[lo + 1] - cum[lo]);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }

  travelled(t) {
    const { length: L, v, time: T } = this,
      a = v / RAMP;
    if (t <= 0) return 0;
    if (t >= T) return L;
    if (L < v * RAMP) return t < T / 2 ? (a * t * t) / 2 : L - (a * (T - t) ** 2) / 2;
    return t < RAMP ? (a * t * t) / 2 : t > T - RAMP ? L - (a * (T - t) ** 2) / 2 : v * (t - RAMP / 2);
  }
}

// Where each part of a truck is when the middle of its trailer is `s` along a leg. `fore` is measured towards the cab.
function pose(leg, s) {
  const on = fore => leg.at(s + leg.gear * fore),
    axle = on(-9),
    hitch = on(9),
    nose = on(16);
  const h = Math.atan2(hitch.y - axle.y, hitch.x - axle.x);
  return { ...on(0), h, cab: { x: hitch.x, y: hitch.y, h: Math.atan2(nose.y - hitch.y, nose.x - hitch.x) } };
}

// a van has no hinge
function rigid(leg, s) {
  const a = leg.at(s - 4.5 * leg.gear),
    b = leg.at(s + 4.5 * leg.gear);
  return { ...leg.at(s), h: Math.atan2(b.y - a.y, b.x - a.x) };
}
export const parked = (x, y, h) => ({ x, y, h, cab: { x: x + Math.cos(h) * 9, y: y + Math.sin(h) * 9, h } });

// The same few hundred ways are driven day after day, so their shape is kept. A route adds its own stops to it.
const KEEP = 5000,
  shapes = new Map(),
  same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function shaped(from, pts, slot, pace, type) {
  const id = [type.v, pace, from.x, from.y, from.h];
  for (const p of pts) id.push(p.x, p.y);
  if (slot) id.push(slot.x, slot.y, slot.road.x, slot.road.y);
  let sum = 0;
  for (const v of id) sum = sum * 1.37 + v;
  const held = shapes.get(sum);
  if (held && same(held.id, id)) return held;
  if (shapes.size > KEEP) shapes.clear();
  const shape = new Shape(from, pts, slot, pace, type);
  shape.id = id;
  shapes.set(sum, shape);
  return shape;
}

class Shape {
  // from: { x, y, h }. pts: waypoints on the road. slot (optional): { x, y, road } to reverse into at the end. pace: 1 on a dry road. type: TRUCK or VAN
  constructor(from, pts, slot, pace, type) {
    const forward = [from, ...pts],
      { v, rev, turn, past } = type;
    this.legs = [];
    this.from = from;
    this.pose = type.rigid ? rigid : pose;
    if (slot) {
      // Reach the slot's road point, pull past it, then swing the trailer in.
      let last = forward[forward.length - 1];
      if (len(sub(last, slot.road)) > 1e-6) forward.push((last = slot.road));
      const before = [...forward].reverse().find(p => len(sub(p, last)) > 1),
        into = unit(sub(slot, slot.road));
      let dir = before ? unit(sub(last, before)) : { x: 1, y: 0 };
      if (Math.abs(dir.x * into.x + dir.y * into.y) > 0.5)
        dir = into.x ? { x: 0, y: 1 } : { x: slot.x > 240 ? -1 : 1, y: 0 }; // coming straight out of the slot opposite
      const stop = step(slot.road, dir, turn + past);
      forward.push(stop);
      this.legs.push(
        new Leg(rounded(forward, turn), 1, v * pace),
        new Leg(rounded([stop, slot.road, slot], turn), -1, rev * pace),
      );
    } else this.legs.push(new Leg(rounded(forward, turn), 1, v * pace));
    this.legs = this.legs.filter(l => l.length > 0);
    this.time = this.legs.reduce((a, l) => a + l.time, 0);
    const end = this.at(this.time);
    this.end = { x: end.x, y: end.y, h: slot ? Math.atan2(slot.road.y - slot.y, slot.road.x - slot.x) : end.h };
  }

  // where it is after t minutes of driving without a stop
  at(t) {
    const { legs } = this,
      last = legs.length - 1;
    if (last < 0) return parked(this.from.x, this.from.y, this.from.h);
    let i = 0;
    while (i < last && t > legs[i].time) t -= legs[i++].time;
    return this.pose(legs[i], legs[i].travelled(t));
  }

  // only the point in the middle of the trailer, which is all it takes to see that two trucks are far apart
  middle(t) {
    const { legs } = this,
      last = legs.length - 1;
    if (last < 0) return this.from;
    let i = 0;
    while (i < last && t > legs[i].time) t -= legs[i++].time;
    return legs[i].at(legs[i].travelled(t));
  }
}

export class Route {
  constructor(from, pts, slot, pace = 1, type = TRUCK) {
    this.shape = shaped(from, pts, slot, pace, type);
    ({ legs: this.legs, time: this.time, end: this.end } = this.shape);
    this.stops = [];
  }

  // Stand still for `min` minutes after `t` minutes of driving. It brakes before that point and pulls away again after it.
  stop(t, min) {
    this.stops.push({ t, min });
    this.stops.sort((a, b) => a.t - b.t);
    this.time += min + RAMP;
  }

  driven(t) {
    // minutes of driving done at time t, with the stops taken out
    let lost = 0;
    for (const s of this.stops) {
      const u = t - (s.t - RAMP / 2 + lost);
      if (u <= 0) break;
      if (u < RAMP) return s.t - RAMP / 2 + u - (u * u) / (2 * RAMP);
      if (u < RAMP + s.min) return s.t;
      if (u < 2 * RAMP + s.min) return s.t + (u - RAMP - s.min) ** 2 / (2 * RAMP);
      lost += s.min + RAMP;
    }
    return t - lost;
  }

  // in reverse, or just parked in reverse
  backing(t) {
    let d = this.stops.length ? this.driven(t) : t;
    for (const l of this.legs) {
      if (d <= l.time) return l.gear < 0;
      d -= l.time;
    }
    return !!this.legs.length && this.legs[this.legs.length - 1].gear < 0;
  }
  // The stop it is making at time t: { t0, t1 } in route minutes, or null.
  stopAt(t) {
    let lost = 0;
    for (const s of this.stops) {
      const t0 = s.t - RAMP / 2 + lost,
        t1 = t0 + 2 * RAMP + s.min;
      if (t >= t0 && t < t1) return { t0, t1, min: s.min };
      lost += s.min + RAMP;
    }
    return null;
  }

  at(t) {
    return this.shape.at(this.stops.length ? this.driven(t) : t);
  }
  middle(t) {
    return this.shape.middle(this.stops.length ? this.driven(t) : t);
  }

  // What is still ahead at time t, for drawing the planned route.
  ahead(t) {
    const out = [];
    if (this.stops.length) t = this.driven(t);
    for (const l of this.legs) {
      if (t < l.time) {
        const s = l.travelled(Math.max(0, t));
        out.push(l.at(s), ...l.pts.filter((_, i) => l.s[i] > s));
      }
      t -= l.time;
    }
    return out;
  }
}

// The room left between two moving trucks: the smallest distance between three circles along each body, less the width they need.
const NOSE = 6.8,
  TAIL = 14,
  WIDTH = 11,
  A = new Float64Array(6),
  B = new Float64Array(6); // the front circle sits on the cab, past the hinge
function circles(u, out) {
  out[0] = u.cab.x + Math.cos(u.cab.h) * NOSE;
  out[1] = u.cab.y + Math.sin(u.cab.h) * NOSE;
  out[2] = u.x;
  out[3] = u.y;
  out[4] = u.x - Math.cos(u.h) * TAIL;
  out[5] = u.y - Math.sin(u.h) * TAIL;
  return out;
}

// The room between two trucks on their routes, t and u minutes after they set off.
export function between(a, t, b, u) {
  const p = a.middle(t),
    q = b.middle(u),
    apart = far(p.x - q.x, p.y - q.y);
  return apart > 60 ? apart - 34 - WIDTH : gap(a.at(t), b.at(u));
}

export function gap(a, b) {
  // below 0: they touch
  const apart = far(a.x - b.x, a.y - b.y);
  if (apart > 60) return apart - 34 - WIDTH; // no circle is more than 17 from the middle
  const P = circles(a, A),
    Q = circles(b, B);
  let best = Infinity;
  for (let i = 0; i < 6; i += 2)
    for (let j = 0; j < 6; j += 2) {
      const x = P[i] - Q[j],
        y = P[i + 1] - Q[j + 1];
      best = Math.min(best, x * x + y * y);
    }
  return Math.sqrt(best) - WIDTH;
}

export function vanGap(a, b) {
  // the same for two vans
  const apart = far(a.x - b.x, a.y - b.y);
  if (apart > 24) return apart - 9 - 6.4;
  let best = Infinity;
  for (const i of [-4.5, 4.5])
    for (const j of [-4.5, 4.5])
      best = Math.min(
        best,
        far(a.x + Math.cos(a.h) * i - b.x - Math.cos(b.h) * j, a.y + Math.sin(a.h) * i - b.y - Math.sin(b.h) * j),
      );
  return best - 6.4;
}

export const CLOSING = 2 * TRUCK.v; // the fastest two trucks can approach each other
