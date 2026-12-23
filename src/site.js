// Site geometry (one unit is about 1.5 ft): a building inside a ring road, yard stalls and launch pads in front of it,
// holding bays and the gate on the right. Every place a truck can park is a slot: { x, y, road }, where `road` is the
// point on the road it reverses in from.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const SITE = {
  W: 440, H: 310,
  bx0: 84, bx1: 288, by0: 50, by1: 150,     // building
  rx0: 40, rx1: 344, ry0: 3, ry1: 197,      // ring road
  parkY: 224, roadIn: 288, roadOut: 288, gateY: 238, gateIn: 364, gateOut: 344, far: -420,
};
const { rx0, rx1, ry0, ry1 } = SITE;
export const TRUCK = 38;   // length

const slot = (id, x, y, road) => ({ id, x, y, road, h: Math.atan2(road.y - y, road.x - x), unit: null });
const row = (n, make) => Array.from({ length: n }, (_, k) => make(k));
export const buildStalls = n => row(n, k => slot(`Y${k + 1}`, 52 + k * 15, SITE.parkY, { x: 52 + k * 15, y: ry1 }));
export const buildPads = n => row(n, k => slot(`L${k + 1}`, 300 + k * 16, SITE.parkY, { x: 300 + k * 16, y: ry1 }));
export const buildBays = () => row(10, k => slot(`H${k + 1}`, 394, 172 - k * 15, { x: SITE.gateIn, y: 172 - k * 15 }));   // where a truck waits for a door
export const buildHomes = n => row(n, k => slot(`P${k + 1}`, 12, 160 - k * 15, { x: rx0, y: 160 - k * 15 }));               // where yard tractors rest

/* ---------- doors ---------- */
// Door types: 'driver' takes live trucks with a driver, 'auto' takes driverless trucks and yard moves, 'both' takes any.
// Walls: S front (faces the yard), N back, E right end.
export const LAYOUTS = {
  shared:  { name: 'Shared', text: 'Every front door takes any truck.', walls: (d, a) => [['S', 'both', d + a]] },
  split:   { name: 'Split front', text: 'Drivers and driverless at opposite ends of the front wall.', walls: (d, a) => [['S', 'driver', d], ['S', 'auto', a]] },
  through: { name: 'Front and back', text: 'Drivers at the front, driverless and yard moves at the back.', walls: (d, a) => [['S', 'driver', d], ['N', 'auto', a]] },
  corner:  { name: 'Front and side', text: 'Drivers at the front, driverless and yard moves on the right side.', walls: (d, a) => [['S', 'driver', d], ['E', 'auto', a]] },
};
const DOCK_OFF = 20;   // from the wall to the middle of a docked trailer

export function doorGroups(cfg) {
  const auto = clamp(cfg.autoDoors, 1, cfg.doors - 1);
  return LAYOUTS[cfg.layout].walls(cfg.doors - auto, auto);
}
export function buildDoors(cfg) {
  const byWall = { S: [], E: [], N: [] };
  for (const g of doorGroups(cfg)) byWall[g[0]].push(g);
  const doors = [];
  for (const [wall, groups] of Object.entries(byWall)) {
    if (!groups.length) continue;
    const flat = wall !== 'E', lo = (flat ? SITE.bx0 : SITE.by0) + 8, hi = (flat ? SITE.bx1 : SITE.by1) - 8;
    const slots = groups.reduce((n, g) => n + g[2], 0) + (groups.length - 1) * 1.2, step = Math.min(17, (hi - lo) / Math.max(1, slots - 1));
    let pos = (lo + hi) / 2 - step * (slots - 1) / 2;
    for (const [, type, n] of groups) {
      for (let k = 0; k < n; k++, pos += step) {
        const nx = wall === 'E' ? 1 : 0, ny = wall === 'S' ? 1 : wall === 'N' ? -1 : 0;
        const wx = flat ? pos : SITE.bx1, wy = flat ? (ny > 0 ? SITE.by1 : SITE.by0) : pos;
        doors.push({
          ...slot(`D${doors.length + 1}`, wx + nx * DOCK_OFF, wy + ny * DOCK_OFF, { x: nx ? rx1 : wx, y: ny ? (ny > 0 ? ry1 : ry0) : wy }),
          type, wall, wx, wy, nx, ny, visits: [],
        });
      }
      pos += step * 1.2;
    }
  }
  return doors;
}

/* ---------- roads ---------- */
const RW = rx1 - rx0, RH = ry1 - ry0, PERIMETER = 2 * (RW + RH);
const CORNERS = [[rx0, ry0, 0], [rx1, ry0, RW], [rx1, ry1, RW + RH], [rx0, ry1, 2 * RW + RH]];
function along(p) {   // distance round the ring from its top-left corner
  if (Math.abs(p.y - ry0) < 0.5) return p.x - rx0;
  if (Math.abs(p.x - rx1) < 0.5) return RW + (p.y - ry0);
  if (Math.abs(p.y - ry1) < 0.5) return RW + RH + (rx1 - p.x);
  return 2 * RW + RH + (ry1 - p.y);
}
export function ringPath(from, to) {   // corners to pass, then `to`, the shorter way round
  const mod = v => ((v % PERIMETER) + PERIMETER) % PERIMETER;
  const a = along(from), b = along(to), ahead = mod(b - a), clockwise = ahead <= PERIMETER - ahead, length = clockwise ? ahead : PERIMETER - ahead;
  return CORNERS.map(([x, y, s]) => ({ x, y, d: clockwise ? mod(s - a) : mod(a - s) }))
    .filter(c => c.d > 0.01 && c.d < length - 0.01).sort((p, q) => p.d - q.d)
    .map(({ x, y }) => ({ x, y })).concat([{ x: to.x, y: to.y }]);
}
const JOIN = { x: rx1, y: ry1 }, onRing = p => p.x <= rx1 + 0.5;
// Waypoints between two road points. The entry lane and holding bays meet the ring at its bottom-right corner.
export function roads(from, to) {
  if (onRing(from) && onRing(to)) return [from, ...ringPath(from, to)];
  if (!onRing(from) && !onRing(to)) return [from, to];
  const lane = { x: SITE.gateIn, y: ry1 };
  return onRing(from) ? [from, ...ringPath(from, JOIN), lane, to] : [from, lane, JOIN, ...ringPath(JOIN, to)];
}
export const queueSpot = i => ({ x: SITE.gateIn + 30 + i * (TRUCK + 5), y: SITE.roadIn });   // trucks waiting on the public road
