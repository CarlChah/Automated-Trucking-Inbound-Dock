// A simulated fleet for the demo. It makes real keys and real signed messages for the trucks on screen,
// so the checks shown in the page are the ones src/link/protocol.js performs. No real fleet is connected.
import { Dock, issueCredential, newKey, truckMessage } from './protocol.js';

export const SITE_ID = 'dock-demo-01',
  SOFTWARE = ['drive-8.4', 'drive-8.5'];
const DAY0 = 1893456000; // an arbitrary midnight, in seconds
const seconds = min => DAY0 + Math.round(min * 60);
const digits = (text, n) => {
  let h = 7;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return String(h % 10 ** n).padStart(n, '0');
};

export class DemoFleet {
  static async create() {
    const f = new DemoFleet();
    [f.fleet, f.rogue, f.dockKey] = await Promise.all([newKey(), newKey(), newKey()]).then(([a, b, c]) => [
      { id: 'demo-fleet', key: a },
      { id: 'demo-fleet', key: b },
      c,
    ]);
    f.trucks = new Map();
    f.results = new Map();
    return f;
  }

  truck(id, fleet = this.fleet) {
    // each truck has its own key
    const key = `${fleet === this.rogue ? 'x' : ''}${id}`;
    if (!this.trucks.has(key))
      this.trucks.set(
        key,
        newKey().then(async k => ({ id, key: k, credential: await issueCredential(fleet, id, k.jwk, seconds(-1440)) })),
      );
    return this.trucks.get(key);
  }

  // The arrival message of a truck in the simulation, and what the dock makes of it.
  check(u) {
    const id = `${u.key}|${u.threat ?? ''}|${Math.round(u.tl.arrive ?? u.arrive)}`;
    if (!this.results.has(id)) this.results.set(id, this.run(u));
    return this.results.get(id);
  }

  async run(u) {
    const name = `TRK-${digits(u.copy ?? u.id, 4)}`,
      now = seconds(u.tl.arrive ?? u.arrive),
      load = `LD-${digits(`${u.copy ?? u.id}load`, 6)}`,
      trailer = `TL-${digits(`${u.copy ?? u.id}box`, 5)}`;
    const dock = new Dock({
      site: SITE_ID,
      key: this.dockKey,
      fleets: { [this.fleet.id]: this.fleet.key.jwk },
      software: SOFTWARE,
    });
    dock.book({ load, truck: name, trailer, from: now - 3 * 3600, to: now + 3 * 3600 });
    const truck = await this.truck(name, u.threat === 'clone' ? this.rogue : this.fleet);
    const token = await truckMessage(
      truck,
      SITE_ID,
      'arrival',
      {
        load,
        trailer,
        slot: now,
        route: { offRoute: u.threat === 'detour' ? 6400 : 20 + (now % 60), toGate: 24 },
        seal: { id: `SL-${digits(`${u.id}seal`, 6)}`, closed: u.threat !== 'seal' },
        health: { software: SOFTWARE[now % 2], faults: u.threat === 'fault' ? ['front lidar'] : [] },
      },
      u.threat === 'replay' ? now - 1500 : now,
    );
    return { token, truck: name, ...(await dock.checkArrival(token, now)) };
  }
}
