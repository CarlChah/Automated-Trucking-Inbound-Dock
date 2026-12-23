// Two sites in one picture: the same trucks on the same clock, with a line to drag between them.
import { SETUPS } from '../config.js';
import { buildDay } from '../score.js';
import { DockSim } from '../sim.js';
import { createScene } from '../view/scene.js';
import { h, minutes, money, percent, put } from './dom.js';

const ROWS = [
  ['Truck time on site', k => k.all.turn, minutes, -1],
  ['Held past free time', k => k.all.heldPct, percent, -1],
  ['Trucks unloaded', k => k.unloaded, String, 1],
  ['From truck to van', k => k.vans.handoff, minutes, -1],
  ['Cost so far', k => k.cost, money, -1],
];

export class Versus {
  constructor(app) {
    this.app = app;
    this.at = 0.5;
    this.key = null;
    this.drawn = 0;
  }

  get on() {
    return !!this.key;
  }

  open(key) {
    // key: which ready-made site to put next to yours
    const { stage, scene } = this.app;
    if (!this.canvas) {
      this.canvas = h('canvas.other', { 'aria-hidden': 'true' });
      this.grip = h(
        'div.divide',
        {
          role: 'slider',
          tabindex: '0',
          'aria-label': 'Drag to see more of either site',
          'aria-valuemin': 5,
          'aria-valuemax': 95,
        },
        h('i'),
      );
      this.left = h('section.half.left');
      this.right = h('section.half.right');
      stage.prepend(this.canvas);
      stage.append(this.grip, this.left, this.right);
      this.scene = createScene(this.canvas);
      stage.prepend(document.getElementById('scene'));
      const drag = e => {
        const r = stage.getBoundingClientRect();
        this.move((e.clientX - r.left) / r.width);
      };
      this.grip.addEventListener('pointerdown', e => {
        this.grip.setPointerCapture(e.pointerId);
        this.grip.addEventListener('pointermove', drag);
        e.preventDefault();
      });
      for (const t of ['pointerup', 'pointercancel'])
        this.grip.addEventListener(t, () => this.grip.removeEventListener('pointermove', drag));
      this.grip.addEventListener('keydown', e => {
        const d = { ArrowLeft: -0.04, ArrowRight: 0.04 }[e.key];
        if (d) {
          this.move(this.at + d);
          e.preventDefault();
          e.stopPropagation();
        }
      });
    }
    if (!this.on) {
      this.fancy = scene().fancy;
      scene().plain();
      this.scene.plain();
    }
    this.key = key;
    for (const el of [this.canvas, this.grip, this.left, this.right]) el.hidden = false;
    stage.classList.add('comparing');
    this.reset();
    this.move(this.at);
    this.app.resize();
  }

  close() {
    if (!this.on) return;
    this.key = null;
    for (const el of [this.canvas, this.grip, this.left, this.right]) el.hidden = true;
    this.app.stage.classList.remove('comparing');
    const s = this.app.scene();
    s.clip(null);
    s.plain(!this.fancy);
    this.sim = null;
  }

  reset() {
    if (!this.on) return;
    const { base, cfg, seed, livery } = this.app.day(),
      c = (this.cfg = { ...cfg, ...SETUPS[this.key].set });
    this.plan = buildDay(base, c, seed);
    this.sim = new DockSim(this.plan, c);
    this.scene.build(c);
    this.scene.colors({ av: livery });
    this.drawn = 0;
  }

  move(x) {
    this.at = Math.min(0.95, Math.max(0.05, x));
    this.grip.style.left = `${this.at * 100}%`;
    this.grip.setAttribute('aria-valuenow', Math.round(this.at * 100));
    this.canvas.style.clipPath = `inset(0 ${(1 - this.at) * 100}% 0 0)`;
    this.scene.clip([0, this.at]);
    this.app.scene().clip([this.at, 1]);
    this.app.draw();
  }

  resize(w, height, quality) {
    if (this.on) this.scene.resize(w, height, quality);
  }

  draw(t, options) {
    if (!this.on) return;
    if (t < this.sim.t) this.sim = new DockSim(this.plan, this.cfg);
    this.sim.advance(t);
    this.scene.render(this.sim, t, { ...options, selected: null, hover: null, like: this.app.scene() });
    if (Math.abs(performance.now() - this.drawn) > 300) {
      this.drawn = performance.now();
      this.numbers(this.sim.kpis(), this.app.numbers());
    }
  }

  numbers(a, b) {
    const card = (el, title, k, other) =>
      put(
        el,
        title,
        h(
          'dl',
          ROWS.filter(([, f]) => f(a) != null || f(b) != null).flatMap(([name, f, show, up]) => {
            const v = f(k),
              o = f(other),
              won = v != null && o != null && show(v) !== show(o) && (v - o) * up > 0;
            return [h('dt', name), h(`dd${won ? '.won' : ''}`, v == null ? '–' : show(v))];
          }),
        ),
      );
    if (!this.left.contains(document.activeElement))
      card(
        this.left,
        h(
          'label.whom',
          h(
            'select',
            { 'aria-label': 'Which site to compare with', onchange: e => this.open(e.target.value) },
            Object.entries(SETUPS).map(([k, s]) => h('option', { value: k, selected: k === this.key }, s.name)),
          ),
        ),
        a,
        b,
      );
    card(
      this.right,
      h(
        'h3',
        this.app.name() === SETUPS[this.key].name
          ? `Your site, the same as the ${this.app.name().toLowerCase()}`
          : `Yours: ${this.app.name().toLowerCase()}`,
      ),
      b,
      a,
    );
  }
}
