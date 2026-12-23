// The traffic map: how many minutes a vehicle spent on every spot of the site so far, where vehicles stopped for people,
// and where they waited because the way was not clear. It is measured from the drives the engine planned, not drawn by hand.
import { SITE } from './site.js';
import { DAY } from './config.js';

export const GRID = { x0: -80, y0: -112, cell: 2, w: 264, h: 208 }; // covers the site, its gate and both streets next to it
const STEP = 0.02,
  RADIUS = 6.5; // minutes between two looks at a moving vehicle; half the width it leaves on the map

export const PLACES = {
  gate: 'the gate',
  front: 'the road in front of the doors',
  doors: 'the doors',
  stalls: 'the parking stalls',
  bays: 'the holding bays',
  side: 'the road past the holding bays',
  west: 'the road on the far side',
  vans: 'the van lane',
};

export function placeOf(x, y) {
  if (y < SITE.by0) return 'vans';
  if (y > 214 && x > 320) return 'gate';
  if (y > 212) return 'stalls';
  if (y > 178) return x > 352 ? 'side' : 'front';
  if (x > 378) return 'bays';
  if (x > SITE.bx1 + 40) return 'side';
  if (x < SITE.bx0 - 20) return 'west';
  return 'doors';
}

export class Traffic {
  constructor(sim) {
    this.sim = sim;
    this.heat = new Float32Array(GRID.w * GRID.h);
    this.next = 0;
    this.open = [];
    this.moves = 0;
    this.stops = [];
    this.waits = [];
    this.places = Object.fromEntries(Object.keys(PLACES).map(k => [k, 0]));
    this.t = 0;
  }

  // Adds everything that happened up to time t. Going back in time needs a new map.
  upto(t) {
    const { trail } = this.sim;
    while (this.next < trail.length) {
      const m = trail[this.next++];
      if (m.to > 0) this.open.push({ m, at: Math.max(0, m.t0), told: false });
    }
    this.open = this.open.filter(o => {
      const { m } = o,
        end = Math.min(t, m.to, DAY * 2);
      if (!o.told && t >= m.t0 && m.t0 < DAY * 2) {
        o.told = true;
        if (m.route && m.t0 >= 0) {
          this.moves++;
          if (m.t0 - m.asked > 0.05) {
            const p = m.route.at(0);
            this.waits.push({ x: p.x, y: p.y, min: m.t0 - m.asked });
          }
        }
      }
      for (; o.at < end; o.at += STEP) {
        const p = m.route ? m.route.at(o.at - m.t0) : m.stand;
        this.stamp(p, Math.min(STEP, end - o.at), m.van);
      }
      if (m.route && !o.stopped) {
        const s =
          m.route.stopAt(t - m.t0) ??
          (t > m.to ? m.route.stops[0] && { t0: m.route.stops[0].t, min: m.route.stops[0].min } : null);
        if (s && m.t0 >= 0) {
          o.stopped = true;
          const p = m.route.at(m.route.stops[0].t + 0.03);
          this.stops.push({ x: p.cab?.x ?? p.x, y: p.cab?.y ?? p.y, min: s.min });
        }
      }
      return m.to > t;
    });
    this.t = t;
    return this;
  }

  stamp(p, min, van) {
    this.places[placeOf(p.x, p.y)] += min;
    const dx = Math.cos(p.h),
      dy = Math.sin(p.h);
    for (const k of van ? [-3, 3] : [-15, -9, -3, 3, 9, 15])
      this.dab(p.x + dx * k, p.y + dy * k, min * 0.6, van ? 4 : RADIUS);
  }

  dab(x, y, min, r) {
    const { x0, y0, cell, w, h } = GRID,
      cx = (x - x0) / cell,
      cy = (y - y0) / cell,
      n = r / cell;
    for (let j = Math.max(0, Math.ceil(cy - n)); j <= Math.min(h - 1, cy + n); j++)
      for (let i = Math.max(0, Math.ceil(cx - n)); i <= Math.min(w - 1, cx + n); i++) {
        const d = ((i - cx) ** 2 + (j - cy) ** 2) / (n * n);
        if (d < 1) this.heat[j * w + i] += min * (1 - d);
      }
  }

  // [place, minutes]
  get busiest() {
    return Object.entries(this.places)
      .filter(([k]) => k !== 'vans')
      .sort((a, b) => b[1] - a[1])[0];
  }
}
