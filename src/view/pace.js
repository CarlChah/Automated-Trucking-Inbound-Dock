// Keeps the picture smooth. Every computer starts with the full picture, and most stay there. Only where pictures really come
// too slowly does this time one, and give up as much detail as it takes. It comes back as soon as there is room again.

// scale: share of the pixels per side. glow: lamps that glow. shadows: a new shadow picture every so many frames.
// samples: looks at each pixel for smooth edges. cost: work for one picture next to the full one, as measured.
export const LEVELS = [
  { scale: 1, glow: true, shadows: 1, samples: 4, cost: 1 },
  { scale: 0.85, glow: true, shadows: 2, samples: 4, cost: 0.78 },
  { scale: 0.7, glow: true, shadows: 2, samples: 4, cost: 0.6 },
  { scale: 0.6, glow: true, shadows: 3, samples: 2, cost: 0.45 },
  { scale: 0.48, glow: true, shadows: 4, samples: 2, cost: 0.33 },
  { scale: 0.4, glow: false, shadows: 6, samples: 0, cost: 0.2 },
];
const SLOW = 24, // ms between two pictures on average: fewer than about 42 a second
  ROOM = 13, // ms one picture may take to come 60 times a second with some to spare
  LOOK = 700, // ms of pictures in one look
  CALM = 4, // good looks in a row before it asks if there is room for more
  FAST = 9.5, // ms: a screen that shows more than 100 pictures a second
  MOST = 3.6e6; // pixels: a big 4K screen is not drawn at its full size

// How many canvas pixels go into one pixel of the page.
export const density = (w, h, dpr = 1) => Math.min(dpr || 1, 1.75, Math.sqrt(MOST / Math.max(1, w * h)));

export class Pace {
  // time: draws one picture, waits until it is finished and says how many ms that took
  constructor(time, level = 0) {
    this.time = time;
    this.level = Math.min(LEVELS.length - 1, Math.max(0, Math.round(level) || 0));
    this.held = null; // a level the visitor chose
    this.half = false; // every second picture of a very fast screen, evenly, instead of all of them unevenly
    this.usual = 0; // ms between pictures that less detail did not change: the browser or the screen holds it there
    this.tick = 0;
    this.rate = 0;
    this.restart();
  }

  restart() {
    this.times = [];
    this.sum = 0;
    this.calm = 0;
  }

  get now() {
    return LEVELS[this.held ?? this.level];
  }

  hold(level) {
    this.held = level;
    this.restart();
  }

  // the first level from `from` on that is quick enough, when a picture takes `ms` now
  fit(ms, from) {
    for (let i = from; i < LEVELS.length; i++) if ((ms * LEVELS[i].cost) / this.now.cost <= ROOM) return i;
    return LEVELS.length - 1;
  }

  // once, when the page has just loaded. → true when the level changed
  begin() {
    if (this.held != null) return false;
    const ms = Math.min(this.time(), this.time());
    if (ms < 32) return false;
    const next = this.fit(ms, this.level);
    if (next === this.level) return false;
    this.level = next;
    return true;
  }

  // Called for every tick of the screen. → false when this one is left out
  due() {
    this.tick++;
    return !this.half || this.tick % 2 === 0;
  }

  // ms: how long after the last picture this one came. → true when the level changed
  frame(ms) {
    if (ms > 900) return false; // the page was hidden or busy with something else
    this.times.push(ms);
    this.sum += ms;
    if (this.sum < LOOK || this.times.length < 10) return false;
    const sorted = this.times.sort((a, b) => a - b),
      most = sorted.slice(0, Math.ceil(sorted.length * 0.95)), // a single hold-up is not a slow computer
      middle = most.reduce((a, b) => a + b, 0) / most.length,
      quickest = sorted[Math.floor(sorted.length * 0.1)];
    this.times = [];
    this.sum = 0;
    this.rate = 1000 / middle;
    if (this.held != null) return false;
    if (!this.half && quickest < FAST && middle > FAST + 1.5 && middle < SLOW) {
      this.half = true;
      return false;
    }

    if (this.before) {
      // the last look was before a step down that a slow picture did not explain
      const { level, ms: was } = this.before;
      this.before = null;
      if (middle > was * 0.88) {
        this.usual = Math.max(this.usual, was);
        this.level = level;
        return true;
      }
    }
    if (middle > Math.max(SLOW, this.usual * 1.15)) {
      this.calm = 0;
      if (this.level === LEVELS.length - 1) return false;
      const cost = this.time();
      if (cost <= ROOM) this.before = { level: this.level, ms: middle };
      this.level = this.fit(cost, this.level + 1);
      return true;
    }
    if (++this.calm < CALM) return false;
    this.calm = 0;
    if (this.half && this.time() < 5) this.half = false;
    if (!this.level) return false;
    const up = LEVELS[this.level - 1];
    if ((this.time() * up.cost) / this.now.cost > ROOM) return false;
    this.level--;
    return true;
  }
}
