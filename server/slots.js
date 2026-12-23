// Plans arrivals: which door a truck gets and when. A truck that would have to wait is asked to come later instead.
export class Slots {
  constructor({ doors = 6, minutes = 60, stretch = 75 } = {}) {
    this.minutes = minutes;
    this.stretch = stretch;
    this.doors = Array.from({ length: doors }, (_, i) => ({ id: `D${i + 1}`, busy: [] }));
  }

  release(load) {
    for (const d of this.doors) d.busy = d.busy.filter(b => b.load !== load);
  }

  // eta: seconds. → { door, at, moved } with `moved` in seconds, or null when nothing is free soon enough.
  plan(load, eta) {
    this.release(load);
    const length = this.minutes * 60;
    let best = null;
    for (const d of this.doors) {
      let at = eta;
      for (const b of d.busy.sort((a, c) => a.from - c.from)) if (at < b.to && at + length > b.from) at = b.to;
      if (!best || at < best.at) best = { door: d, at };
    }
    if (best.at - eta > this.stretch * 60) return null;
    best.door.busy.push({ load, from: best.at, to: best.at + length });
    return { door: best.door.id, at: best.at, moved: best.at - eta };
  }
}
