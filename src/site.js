// Site geometry (one unit is about 1.5 ft): a building inside a ring road, yard stalls and launch pads
// below it, and the gate on the right. Everything that moves follows the ring road.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const SITE = {
  W: 420, H: 284,
  bx0: 84, bx1: 288, by0: 50, by1: 150,     // building
  rx0: 40, rx1: 332, ry0: 6, ry1: 194,      // ring road
  parkY: 222, roadY: 270, gateY: 240, gateIn: 348, gateOut: 362,
};
export const stallX = k => 52 + k * 15;
export const padX = k => 300 + k * 14;

const { rx0, rx1, ry0, ry1 } = SITE;
const RW = rx1 - rx0, RH = ry1 - ry0, PERIMETER = 2 * (RW + RH);
const CORNERS = [[rx0, ry0, 0], [rx1, ry0, RW], [rx1, ry1, RW + RH], [rx0, ry1, 2 * RW + RH]];

/* ---------- doors ---------- */
// Door types: 'driver' takes live trucks with a driver, 'auto' takes driverless trucks and yard moves, 'both' takes any.
// Walls: S front (faces the yard), N back, W left end, E right end.
export const LAYOUTS = {
  shared:  { name: 'Shared', text: 'Every front door takes any truck.', walls: (d, a) => [['S', 'both', d + a]] },
  split:   { name: 'Split front', text: 'Drivers and driverless at opposite ends of the front wall.', walls: (d, a) => [['S', 'driver', d], ['S', 'auto', a]] },
  through: { name: 'Front and back', text: 'Drivers at the front, driverless and yard moves at the back.', walls: (d, a) => [['S', 'driver', d], ['N', 'auto', a]] },
  corner:  { name: 'Front and side', text: 'Drivers at the front, driverless and yard moves on the right side.', walls: (d, a) => [['S', 'driver', d], ['E', 'auto', a]] },
};

export function doorGroups(cfg) {
  const auto = clamp(cfg.autoDoors, 1, cfg.doors - 1);
  return LAYOUTS[cfg.layout].walls(cfg.doors - auto, auto);
}

export function buildDoors(cfg) {
  const byWall = { S: [], E: [], N: [], W: [] };
  for (const g of doorGroups(cfg)) byWall[g[0]].push(g);
  const doors = [];
  for (const [wall, groups] of Object.entries(byWall)) {
    if (!groups.length) continue;
    const flat = wall === 'S' || wall === 'N';
    const lo = (flat ? SITE.bx0 : SITE.by0) + 10, hi = (flat ? SITE.bx1 : SITE.by1) - 10;
    const slots = groups.reduce((n, g) => n + g[2], 0) + (groups.length - 1) * 1.2;
    const step = Math.min(15, (hi - lo) / Math.max(1, slots - 1));
    let pos = (lo + hi) / 2 - step * (slots - 1) / 2;
    for (const [, type, n] of groups) {
      for (let k = 0; k < n; k++, pos += step) {
        const nx = wall === 'E' ? 1 : wall === 'W' ? -1 : 0, ny = wall === 'S' ? 1 : wall === 'N' ? -1 : 0;
        const x = flat ? pos : nx > 0 ? SITE.bx1 : SITE.bx0, y = flat ? (ny > 0 ? SITE.by1 : SITE.by0) : pos;
        doors.push({
          id: `D${doors.length + 1}`, type, wall, x, y, nx, ny,
          road: { x: nx ? (nx > 0 ? rx1 : rx0) : x, y: ny ? (ny > 0 ? ry1 : ry0) : y },   // where the door meets the ring road
          unit: null, visits: [],
        });
      }
      pos += step * 1.2;
    }
  }
  return doors;
}
export const dockPos = (door, off = 22) => ({ x: door.x + door.nx * off, y: door.y + door.ny * off });

/* ---------- ring road ---------- */
export function snap(p) {   // nearest point on the ring
  const x = clamp(p.x, rx0, rx1), y = clamp(p.y, ry0, ry1);
  return [[Math.abs(y - ry0), { x, y: ry0 }], [Math.abs(x - rx1), { x: rx1, y }], [Math.abs(y - ry1), { x, y: ry1 }], [Math.abs(x - rx0), { x: rx0, y }]]
    .sort((a, b) => a[0] - b[0])[0][1];
}
function along(p) {   // distance round the ring from its top-left corner
  if (Math.abs(p.y - ry0) < 0.5) return p.x - rx0;
  if (Math.abs(p.x - rx1) < 0.5) return RW + (p.y - ry0);
  if (Math.abs(p.y - ry1) < 0.5) return RW + RH + (rx1 - p.x);
  return 2 * RW + RH + (ry1 - p.y);
}
export function ringPath(from, to) {   // corners to pass, then `to`, the shorter way round
  const mod = v => ((v % PERIMETER) + PERIMETER) % PERIMETER;
  const a = along(from), b = along(to), ahead = mod(b - a), clockwise = ahead <= PERIMETER - ahead;
  const length = clockwise ? ahead : PERIMETER - ahead;
  return CORNERS.map(([x, y, s]) => ({ x, y, d: clockwise ? mod(s - a) : mod(a - s) }))
    .filter(c => c.d > 0.01 && c.d < length - 0.01).sort((p, q) => p.d - q.d)
    .map(({ x, y }) => ({ x, y })).concat([{ x: to.x, y: to.y }]);
}
