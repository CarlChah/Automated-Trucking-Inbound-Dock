// "Present": the site as a film that runs by itself, full screen. It follows one real load of the day through the simulation,
// with a camera for each moment, then plays the rest of the day in a few seconds and ends on the numbers.

import { button, h, icon, put } from './dom.js';

const ease = k => k * k * (3 - 2 * k),
  mix = (a, b, k) => a + (b - a) * k,
  between = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

// A camera is a function of k (0 to 1 through the shot) that gives { at, from, fov } in site units: [x, height, y].
const glide =
  (at0, from0, at1, from1, fov = 36) =>
  k => ({ at: between(at0, at1, ease(k)), from: between(from0, from1, ease(k)), fov });
// beside a moving vehicle, looking at a point `ahead` of its coupling and `up` from the ground. The camera's own place is measured the same way: ahead, to the side, up
const beside =
  (spot, [a0, s0, h0], [a1, s1, h1], fov = 34, [ahead, up] = [-5, 4.5]) =>
  k => {
    const p = spot(),
      c = p?.cab ?? p;
    if (!c) return null;
    const e = ease(k),
      a = mix(a0, a1, e),
      s = mix(s0, s1, e),
      [x, y] = [Math.cos(c.h), Math.sin(c.h)];
    return {
      at: [c.x + x * ahead, up, c.y + y * ahead],
      from: [c.x + x * a - y * s, mix(h0, h1, e), c.y + y * a + x * s],
      fov,
    };
  };
// from one place, turning after it
const watch =
  (spot, from0, from1, fov = 34) =>
  k => {
    const p = spot(),
      c = p?.cab ?? p;
    return c && { at: [c.x, 4, c.y], from: between(from0, from1, ease(k)), fov };
  };

// The shots for each step of a load, as [share of the step, camera]. 'laser' hands over to the vehicle's own scanner.
function cameras(step, spot) {
  const c = step.cam,
    key = c.ride ?? c.sensors ?? c.close,
    it = () => spot(key),
    x = c.sort ?? c.bay,
    d = c.door;
  switch (step.id) {
    case 'road':
      return [[1, beside(it, [34, -20, 5], [24, -26, 9])]];
    case 'gate':
      return [
        [0.55, glide([364, 6, 236], [392, 4.5, 266], [364, 6, 234], [385, 6.5, 270], 38)],
        [0.45, glide([362, 3, 232], [318, 46, 286], [362, 3, 226], [312, 40, 268])],
      ];
    case 'park':
    case 'dock':
      return c.sensors
        ? [
            [0.4, beside(it, [40, 26, 12], [30, 34, 18], 38)],
            [0.6, 'laser'],
          ]
        : [[1, beside(it, [40, 26, 12], [30, 34, 18], 38)]];
    case 'hook':
      return [[1, beside(it, [36, 30, 16], [44, 16, 9], 38)]];
    case 'leave':
      return [[1, watch(it, [312, 5, 262], [318, 7, 266], 40)]];
    case 'couple':
      return [[1, beside(it, [12, 11.5, 15], [6.5, 9.5, 10], 38, [2.2, 3.2])]];
    case 'yard':
      return [[1, beside(it, [32, 30, 9], [40, 18, 15], 38)]];
    case 'unload':
      return [
        [
          1,
          glide(
            [d.x, 4, d.y],
            [d.x - d.nx * 40 + d.ny * 22, 15, d.y - d.ny * 40 + d.nx * 22],
            [d.x + d.nx * 6, 4, d.y + d.ny * 6],
            [d.x - d.nx * 27 - d.ny * 12, 9, d.y - d.ny * 27 - d.nx * 12],
            42,
          ),
        ],
      ];
    case 'sort':
      return [[1, glide([x - 22, 2, 38], [x - 40, 24, 64], [x + 6, 2, 36], [x + 14, 19, 62], 40)]];
    case 'van':
      return [[1, glide([x + 2, 3, 6], [x + 46, 20, -56], [x + 1, 3, 10], [x + 22, 7, -40], 38)]];
    default:
      return [[1, beside(it, [-34, 12, 13], [-70, 20, 34], 40)]];
  }
}

const OPENING = 9, // seconds
  REST = 20;

// tour: from planTour, or null when no truck fits. from, end: minutes of the day.
export function plan({ tour, name, trucks, spot, from, end }) {
  const steps = tour?.steps ?? [],
    first = steps[0]?.t0 ?? Math.max(from, 6.5 * 60),
    last = steps[steps.length - 1]?.t1 ?? first;
  const shots = [
    {
      kind: 'title',
      title: 'Handoff',
      text: `${name}, ${trucks} ${trucks === 1 ? 'truck' : 'trucks'} a day. One load from the highway to a delivery van.`,
      t0: Math.max(0, first - 2.5),
      t1: first,
      secs: OPENING,
      cuts: [[1, glide([250, 6, 170], [520, 74, 470], [262, 4, 190], [424, 24, 330], 34)]],
    },
    ...steps.map(s => ({ ...s, secs: s.secs * 1.1, cuts: cameras(s, spot) })),
  ];
  if (end - last > 60)
    shots.push({
      kind: 'rest',
      title: 'The rest of the day',
      text: 'Colour on the ground shows where trucks and vans drove. Posts mark where one stopped for a person or waited.',
      t0: last,
      t1: end,
      secs: REST,
      cuts: [
        [
          1,
          k => {
            const a = mix(2.3, 0.85, k),
              r = mix(330, 400, k);
            return {
              at: [186, 0, 100],
              from: [186 + Math.cos(a) * r, mix(150, 215, k), 100 + Math.sin(a) * r],
              fov: 34,
            };
          },
        ],
      ],
    });
  shots.push({ kind: 'end', t0: end, t1: end, secs: Infinity, cuts: [[1, null]] });
  return shots;
}

// app: { stage, scene, sim, jump, laser, traffic, numbers, done }
export class Film {
  constructor(app, shots) {
    this.app = app;
    this.shots = shots;
    this.playing = true;
    this.spent = 0; // seconds in this shot
    this.cut = -1;
    this.box = h('section.film', { 'aria-live': 'polite' });
    this.bar = h('div.film-bar');
    app.stage.append(this.box, this.bar);
    document.body.classList.add('presenting');
    this.wake = () => {
      document.body.classList.add('awake');
      clearTimeout(this.sleep);
      this.sleep = setTimeout(() => document.body.classList.remove('awake'), 2200);
    };
    this.keys = e => {
      if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') this.show(this.i + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') this.show(this.i - 1);
      else if (e.key === ' ') this.pause();
      else return;
      e.preventDefault();
      e.stopPropagation();
      this.wake();
    };
    this.screen = () => {
      if (!document.fullscreenElement && this.full) this.close();
      this.full = !!document.fullscreenElement;
    };
    addEventListener('keydown', this.keys, true);
    addEventListener('pointermove', this.wake);
    addEventListener('pointerdown', this.wake);
    document.addEventListener('fullscreenchange', this.screen);
    // some pages that hold this one do not allow a full screen: then it fills the window
    document.documentElement.requestFullscreen?.().catch(() => {});
    this.wake();
    this.show(0);
  }

  get shot() {
    return this.shots[this.i];
  }

  get speed() {
    const s = this.shot;
    return s.t1 > s.t0 ? ((s.t1 - s.t0) * 60) / s.secs : 3;
  }

  show(i) {
    this.i = Math.min(this.shots.length - 1, Math.max(0, i));
    this.spent = 0;
    this.cut = -1;
    this.playing = true;
    const s = this.shot;
    this.app.jump(s.t0);
    this.app.traffic(s.kind === 'rest' || s.kind === 'end');
    this.aim();
    this.draw();
  }

  pause() {
    this.playing = !this.playing;
    this.draw();
  }

  // Picks the camera for this moment and hands it to the scene.
  aim() {
    const s = this.shot,
      share = Math.min(1, this.spent / s.secs);
    let from = 0,
      i = 0;
    while (i < s.cuts.length - 1 && share >= from + s.cuts[i][0]) from += s.cuts[i++][0];
    if (i === this.cut) return;
    this.cut = i;
    const [part, cam] = s.cuts[i];
    if (cam === 'laser') this.app.laser(s.cam.sensors);
    else if (s.kind === 'end') {
      const start = performance.now();
      this.app.film(() => {
        const a = 0.85 - (performance.now() - start) / 60000;
        return { at: [186, 0, 100], from: [186 + Math.cos(a) * 400, 190, 100 + Math.sin(a) * 400], fov: 34 };
      });
    } else this.app.film(() => cam(Math.min(1, Math.max(0, (this.spent / s.secs - from) / part))));
  }

  // → the new time of day
  step(t, dt) {
    if (!this.playing) return t;
    this.spent += dt;
    const s = this.shot;
    if (this.spent >= s.secs && this.i < this.shots.length - 1) {
      this.show(this.i + 1);
      return this.shot.t0;
    }
    this.aim();
    this.line?.style.setProperty('--k', Math.min(1, this.spent / s.secs));
    return s.secs === Infinity ? t : Math.min(s.t1, s.t0 + ((s.t1 - s.t0) * this.spent) / s.secs);
  }

  draw() {
    const s = this.shot;
    this.box.className = `film ${s.kind ?? 'step'}`;
    put(
      this.box,
      h(
        'div.words',
        s.kind ? null : h('small', `${this.i} / ${this.shots.filter(x => !x.kind).length}`),
        h('h2', s.kind === 'end' ? 'One day on this site' : s.title),
        s.kind === 'end' ? this.app.numbers() : h('p', s.text),
        s.checks
          ? h(
              'ul.ticks',
              s.checks.map((name, k) => h('li', { style: { '--d': `${0.8 + k * 0.5}s` } }, icon('check', 14), name)),
            )
          : null,
        s.kind === 'end'
          ? h(
              'div.row',
              button('Play again', () => this.show(0), { cls: 'primary', ico: 'play' }),
              button('Try it yourself', () => this.close()),
            )
          : null,
      ),
    );
    this.line = h(
      'div.film-line',
      this.shots.slice(0, -1).map((x, i) => h(`i${i < this.i ? '.done' : i === this.i ? '.on' : ''}`)),
    );
    this.line.style.setProperty('--k', 0);
    const go = (n, ico, title) => button('', () => this.show(this.i + n), { ico, title, cls: 'round' });
    put(
      this.bar,
      this.line,
      h(
        'div',
        go(-1, 'back', 'Back'),
        button('', () => this.pause(), {
          ico: this.playing ? 'pause' : 'play',
          title: this.playing ? 'Pause' : 'Play',
          cls: 'round',
        }),
        go(1, 'next', 'Next'),
        button('Close', () => this.close(), { cls: 'small' }),
      ),
    );
  }

  close() {
    removeEventListener('keydown', this.keys, true);
    removeEventListener('pointermove', this.wake);
    removeEventListener('pointerdown', this.wake);
    document.removeEventListener('fullscreenchange', this.screen);
    clearTimeout(this.sleep);
    document.body.classList.remove('presenting', 'awake');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    this.box.remove();
    this.bar.remove();
    this.app.done();
  }
}
