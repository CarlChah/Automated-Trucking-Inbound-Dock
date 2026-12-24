// Keeps the picture smooth on any computer. It times real frames, gives up a little quality when they come too slowly,
// and tries for more again once there is room.

// scale: share of the pixels per side. glow: lamps that glow. shadows: a new shadow picture every so many frames.
export const LEVELS = [
  { scale: 1, glow: true, shadows: 1 },
  { scale: 0.85, glow: true, shadows: 2 },
  { scale: 0.7, glow: true, shadows: 2 },
  { scale: 0.7, glow: false, shadows: 2 },
  { scale: 0.55, glow: false, shadows: 3 },
];
const SLOW = 30, // ms a frame may take: about 33 pictures a second
  QUICK = 18, // ms: as fast as an ordinary screen can show
  SAMPLE = 45, // frames in one look
  CALM = 8, // quick looks in a row before it tries for more
  MOST = 3.6e6; // pixels: a big 4K screen is not drawn at its full size

// How many canvas pixels go into one pixel of the page.
export const density = (w, h, dpr = 1) => Math.min(dpr || 1, 1.75, Math.sqrt(MOST / Math.max(1, w * h)));

export class Pace {
  constructor() {
    this.level = 0;
    this.best = 0; // a level that proved too slow is not tried twice
    this.tried = false;
    this.restart();
  }

  restart() {
    this.times = [];
    this.calm = 0;
  }

  get now() {
    return LEVELS[this.level];
  }

  // ms: how long the last frame took. → true when the level changed
  frame(ms) {
    if (ms > 400) return false; // the page was hidden or busy with something else
    this.times.push(ms);
    if (this.times.length < SAMPLE) return false;
    const middle = this.times.sort((a, b) => a - b)[SAMPLE >> 1],
      late = this.times[Math.floor(SAMPLE * 0.9)];
    this.times = [];
    if (middle > SLOW) {
      if (this.level === LEVELS.length - 1) return false;
      if (this.tried) this.best = this.level + 1;
      this.tried = false;
      this.calm = 0;
      // far too slow: skip a step
      this.level = Math.min(LEVELS.length - 1, this.level + (middle > SLOW * 2 ? 2 : 1));
      return true;
    }
    this.calm = middle < QUICK && late < QUICK * 1.4 ? this.calm + 1 : 0;
    if (this.calm < CALM) return false;
    this.calm = 0;
    this.tried = false; // the last step up held
    if (this.level <= this.best) return false;
    this.level--;
    this.tried = true;
    return true;
  }
}
