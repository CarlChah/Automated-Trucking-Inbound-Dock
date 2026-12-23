// Site geometry (one unit is about 1.5 ft). South: the truck side, with yard stalls and launch pads in front of the building and
// holding bays and the gate on the right. North: the last-mile side, with its own street, waiting spots and van bays, so vans and trucks never meet. Every place a truck can park is a slot: { x, y, road }, where `road` is the
// point on the road it reverses in from.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const SITE = {
  W: 440,
  H: 310,
  bx0: 84,
  bx1: 288,
  by0: 20,
  by1: 150, // building
  rx0: 40,
  rx1: 344,
  ry1: 197, // truck road: up the west side, along the front, up the east side
  parkY: 224,
  roadIn: 288,
  roadOut: 288,
  gateY: 238,
  gateIn: 364,
  gateOut: 344,
  far: -420,
};

const { rx0, rx1, ry1 } = SITE;
export const TRUCK = 38; // length
// How far a truck still has to drive on the highway, `left` minutes before it is at the gate. It slows down on the way.
export const roadLeft = left => 380 * left + 1500 * left * left;

// Last-mile side: vans come in at `inX`, wait nose-out in a spot, pull along the lane, back into a bay and leave at `outX`. One way, all right turns.
export const VAN = {
  lane: -8,
  spotY: -38,
  back: -62,
  street: -92,
  inX: -66,
  outX: 318,
  from: -430,
  to: 800,
  length: 15,
};

const slot = (id, x, y, road) => ({ id, x, y, road, h: Math.atan2(road.y - y, road.x - x), unit: null });
const row = (n, make) => Array.from({ length: n }, (_, k) => make(k));
export const buildStalls = n => row(n, k => slot(`Y${k + 1}`, 52 + k * 15, SITE.parkY, { x: 52 + k * 15, y: ry1 }));
export const buildPads = n => row(n, k => slot(`L${k + 1}`, 300 + k * 16, SITE.parkY, { x: 300 + k * 16, y: ry1 }));
export const buildBays = () => row(10, k => slot(`H${k + 1}`, 394, 172 - k * 15, { x: SITE.gateIn, y: 172 - k * 15 })); // where a truck waits for a door
export const buildHomes = n => row(n, k => slot(`P${k + 1}`, 12, 160 - k * 15, { x: rx0, y: 160 - k * 15 })); // where yard tractors rest

export const buildVanBays = n => {
  const step = Math.min(13, 176 / Math.max(1, n - 1));
  return row(n, k =>
    slot(`B${k + 1}`, 186 + (k - (n - 1) / 2) * step, SITE.by0 - 8.6, {
      x: 186 + (k - (n - 1) / 2) * step,
      y: VAN.lane,
    }),
  );
};

export const buildVanSpots = () =>
  row(14, k => ({ id: `W${k + 1}`, x: -52 + k * 9, y: VAN.spotY, h: Math.PI / 2, unit: null }));

/* ---------- doors ---------- */
// Door types: 'driver' takes live trucks with a driver, 'auto' takes driverless trucks and yard moves, 'both' takes any.
// Walls: S front (faces the yard), E right end. The back wall belongs to the vans.
export const LAYOUTS = {
  shared: { name: 'Shared', text: 'Every front door takes any truck.', walls: (d, a) => [['S', 'both', d + a]] },
  split: {
    name: 'Split front',
    text: 'Drivers and driverless at opposite ends of the front wall.',
    walls: (d, a) => [
      ['S', 'driver', d],
      ['S', 'auto', a],
    ],
  },
  corner: {
    name: 'Front and side',
    text: 'Drivers at the front, driverless and yard moves on the right side.',
    walls: (d, a) => [
      ['S', 'driver', d],
      ['E', 'auto', a],
    ],
  },
};

const DOCK_OFF = 20; // from the wall to the middle of a docked trailer

export function doorGroups(cfg) {
  const auto = clamp(cfg.autoDoors, 1, cfg.doors - 1);
  return LAYOUTS[cfg.layout].walls(cfg.doors - auto, auto);
}

export function buildDoors(cfg) {
  const byWall = { S: [], E: [] };
  for (const g of doorGroups(cfg)) byWall[g[0]].push(g);
  const doors = [];
  for (const [wall, groups] of Object.entries(byWall)) {
    if (!groups.length) continue;
    const flat = wall !== 'E',
      lo = (flat ? SITE.bx0 : SITE.by0) + 8,
      hi = (flat ? SITE.bx1 : SITE.by1) - 8;
    const slots = groups.reduce((n, g) => n + g[2], 0) + (groups.length - 1) * 1.2,
      step = Math.min(17, (hi - lo) / Math.max(1, slots - 1));
    let pos = (lo + hi) / 2 - (step * (slots - 1)) / 2;
    for (const [, type, n] of groups) {
      for (let k = 0; k < n; k++, pos += step) {
        const nx = flat ? 0 : 1,
          ny = flat ? 1 : 0,
          wx = flat ? pos : SITE.bx1,
          wy = flat ? SITE.by1 : pos;
        doors.push({
          ...slot(`D${doors.length + 1}`, wx + nx * DOCK_OFF, wy + ny * DOCK_OFF, {
            x: nx ? rx1 : wx,
            y: ny ? ry1 : wy,
          }),
          type,
          wall,
          wx,
          wy,
          nx,
          ny,
          visits: [],
        });
      }
      pos += step * 1.2;
    }
  }
  return doors;
}

/* ---------- roads ---------- */
// Trucks drive on a U round the front of the building, measured from its bottom-left corner.
const RW = rx1 - rx0,
  along = p => (Math.abs(p.y - ry1) < 0.5 ? p.x - rx0 : p.x < rx0 + 1 ? p.y - ry1 : RW + ry1 - p.y);
export function ringPath(from, to) {
  // the corners in between, then `to`
  const a = along(from),
    b = along(to),
    lo = Math.min(a, b),
    hi = Math.max(a, b),
    corners = [
      [rx0, 0],
      [rx1, RW],
    ]
      .filter(([, s]) => s > lo + 0.01 && s < hi - 0.01)
      .map(([x]) => ({ x, y: ry1 }));
  return [...(a > b ? corners.reverse() : corners), { x: to.x, y: to.y }];
}

const JOIN = { x: rx1, y: ry1 },
  onRing = p => p.x <= rx1 + 0.5;
// Waypoints between two road points. The entry lane and holding bays meet the road at its bottom-right corner.
export function roads(from, to) {
  if (onRing(from) && onRing(to)) return [from, ...ringPath(from, to)];
  if (!onRing(from) && !onRing(to)) return [from, to];
  const lane = { x: SITE.gateIn, y: ry1 };
  return onRing(from) ? [from, ...ringPath(from, JOIN), lane, to] : [from, lane, JOIN, ...ringPath(JOIN, to)];
}

export const queueSpot = i => ({ x: SITE.gateIn + 30 + i * (TRUCK + 5), y: SITE.roadIn }); // trucks waiting on the public road
