// The place itself: roads, yard, building, gate and lamps. Rebuilt whenever a site setting changes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORN, paintWear } from './wear.js';
import { SITE, VAN, buildBays, buildDoors, buildPads, buildStalls, buildVanBays, buildVanSpots } from '../site.js';
import { edgeShade } from './ambient.js';
import { weathered } from './land.js';
import { COLORS, Kit, glass, guide, paint, personGeometry, sensorGlow } from './models.js';
import { snowed } from './snow.js';
import { X, Z } from './terrain.js';

const GATE = { booth: 227, armIn: 215, armOut: 238 };
export const LANE = { depth: 27, gap: 5 }; // staging lane behind a door
export const SORT = { y0: 36.5, y1: 47.5, x0: 102, x1: 270, up: 1.6 }; // the sorting deck, between the racks and the van bays
const WALL = 12;

/* ---------- painted textures ---------- */
function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

// wear: what traffic left on the ground. tracks: the tyre marks alone, half the size, for the snow
function wearTextures(places) {
  const blank = w =>
    Object.assign(document.createElement('canvas'), {
      width: w,
      height: Math.round((w * (WORN.y1 - WORN.y0)) / (WORN.x1 - WORN.x0)),
    });
  const canvas = blank(2048),
    small = blank(1024);
  small.getContext('2d').drawImage(paintWear(canvas, places), 0, 0, small.width, small.height);
  const wear = new THREE.CanvasTexture(canvas),
    tracks = new THREE.CanvasTexture(small);
  wear.colorSpace = THREE.SRGBColorSpace;
  wear.anisotropy = tracks.anisotropy = 8;
  return { wear, tracks };
}

function speckle(g, w, h, base, spread, n, size = 1) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  let s = 7;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const v = R() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${R() * spread})`;
    g.fillRect(R() * w, R() * h, size + R() * size, size + R() * size);
  }
}

const surfaces = {
  asphalt: () =>
    new THREE.MeshStandardMaterial({
      map: canvasTexture(256, 256, (g, w, h) => speckle(g, w, h, '#5f6266', 0.08, 5000), [14, 10]),
      roughness: 0.95,
    }),
  road: () =>
    new THREE.MeshStandardMaterial({
      map: canvasTexture(256, 256, (g, w, h) => speckle(g, w, h, '#4c525a', 0.08, 5000), [60, 1]),
      roughness: 0.95,
    }),
  concrete: () =>
    new THREE.MeshStandardMaterial({
      map: canvasTexture(
        256,
        256,
        (g, w, h) => {
          speckle(g, w, h, '#a9afb6', 0.05, 4000);
          g.strokeStyle = 'rgba(0,0,0,.16)';
          g.lineWidth = 2;
          g.strokeRect(0, 0, w, h);
        },
        [12, 6],
      ),
      roughness: 0.9,
    }),
  apron: () =>
    new THREE.MeshStandardMaterial({
      map: canvasTexture(
        256,
        256,
        (g, w, h) => {
          speckle(g, w, h, '#7d8084', 0.07, 4000);
          g.strokeStyle = 'rgba(0,0,0,.18)';
          g.lineWidth = 2;
          g.strokeRect(0, 0, w, h);
        },
        [12, 2],
      ),
      roughness: 0.95,
    }),
  grass: () =>
    new THREE.MeshStandardMaterial({
      map: canvasTexture(256, 256, (g, w, h) => speckle(g, w, h, '#64805a', 0.1, 9000, 1.5), [50, 40]),
      roughness: 1,
    }),
};

export const ground = Object.fromEntries(Object.entries(surfaces).map(([k, make]) => [k, make()]));
weathered(ground.asphalt, 34, 0.42, { snow: 0.44, tracks: true });
weathered(ground.road, 50, 0.4, { snow: 0.24 });
weathered(ground.apron, 26, 0.3, { snow: 0.4, tracks: true });
weathered(ground.grass, 90, 0.75, { tint: [0.95, 0.9, 0.62], snow: 0.95 });
const white = new THREE.MeshStandardMaterial({ color: '#e9eaec', roughness: 0.9 }),
  yellow = new THREE.MeshStandardMaterial({ color: '#e8b21c', roughness: 0.9 }),
  green = new THREE.MeshStandardMaterial({ color: '#2fc48d', roughness: 0.9 });
const outdoors = snowed(paint.clone()); // for painted things that stand outside all day
const lampHead = new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#ffedc4', emissiveIntensity: 0 });
const pool = new THREE.MeshBasicMaterial({
  map: canvasTexture(128, 128, g => {
    const r = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,226,170,.85)');
    r.addColorStop(0.45, 'rgba(255,214,150,.34)');
    r.addColorStop(1, 'rgba(255,210,140,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  }),
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

// what the lamp over a door throws down the wall
const wash = new THREE.MeshBasicMaterial({
  map: canvasTexture(128, 128, g => {
    const img = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const down = y / 127,
          v = Math.abs(x - 63.5) / 63.5 / (0.25 + down * 0.75),
          a = Math.max(0, 1 - v * v) ** 1.5 * (1 - down) ** 1.3 * Math.min(1, y / 5);
        img.data.set([255, 222, 170, 255 * a], (y * 128 + x) * 4);
      }
    g.putImageData(img, 0, 0);
  }),
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
export const nightLights = { lampHead, pool, wash };

export function label(text, { size = 5, color = '#fff', back = null, weight = 700, pad = 0.3 } = {}) {
  // a flat sign, `size` units high
  const px = 96,
    font = `${weight} ${px}px "Barlow Condensed","Arial Narrow",Arial,sans-serif`,
    probe = document.createElement('canvas').getContext('2d');
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width + px * pad * 2),
    h = Math.ceil(px * 1.2);
  const map = canvasTexture(w, h, g => {
    if (back) {
      g.fillStyle = back;
      g.beginPath();
      g.roundRect(0, 0, w, h, 14);
      g.fill();
    }
    g.font = font;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h * 0.54);
  });
  return new THREE.Mesh(
    new THREE.PlaneGeometry((size * w) / h, size),
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
}

/* ---------- building the site ---------- */
export function buildGrounds(cfg) {
  const root = new THREE.Group(),
    own = []; // own: geometry and materials to free when the site is rebuilt
  const add = (geo, mat, x, y, z, shadow) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    if (shadow) m.castShadow = true;
    root.add(m);
    own.push(geo);
    return m;
  };

  const flat = (x0, y0, x1, y1, mat, h = 0) => {
    const at = [X((x0 + x1) / 2), h, Z((y0 + y1) / 2)],
      m = add(new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateX(-Math.PI / 2), mat, ...at);
    // The ground comes after everything that stands on it, the lowest layer last, so what is covered is never worked out.
    if (!mat.transparent) m.renderOrder = 1 - h;
    return m;
  };
  const paintLines = (list, mat, h = 0.06) => {
    // [x0, y0, x1, y1, width]
    const k = new Kit();
    for (const [x0, y0, x1, y1, w = 0.55] of list) {
      const L = Math.hypot(x1 - x0, y1 - y0);
      k.add(new THREE.PlaneGeometry(L, w).rotateX(-Math.PI / 2), '#fff', X((x0 + x1) / 2), h, Z((y0 + y1) / 2), {
        y: -Math.atan2(y1 - y0, x1 - x0),
      });
    }
    if (list.length) add(k.geometry(), mat, 0, 0, 0);
  };

  const sign = (text, x, y, h, options, turn = {}) => {
    const s = label(text, options);
    s.position.set(X(x), h, Z(y));
    s.rotation.set(turn.x ?? 0, turn.y ?? 0, turn.z ?? 0);
    root.add(s);
    own.push(s.geometry, s.material, s.material.map);
    return s;
  };

  const onGround = (text, x, y, size, color = '#e9eaec', turn = 0) => {
    const s = sign(text, x, y, 0.09, { size, color }, { x: -Math.PI / 2, z: turn });
    s.material.opacity = 0.85;
    return s;
  };
  const doors = buildDoors(cfg),
    stalls = buildStalls(cfg.stalls),
    pads = buildPads(cfg.pads),
    bays = buildBays(),
    vanBays = cfg.lastMile ? buildVanBays(cfg.vanBays) : [];
  const { bx0, bx1, by0, by1, rx0, rx1, ry1 } = SITE;

  /* land and roads */
  flat(-2200, -1500, 2600, 1800, ground.grass, -0.12);
  flat(-2200, 280, 2600, 304, ground.road, 0);
  flat(-8, 22, 420, 250, ground.asphalt, 0.01);
  flat(331, -45, 420, 22, ground.asphalt, 0.01);
  flat(-78, -78, 331, 22, ground.asphalt, 0.012);
  for (const x of [VAN.inX, VAN.outX]) flat(x - 7, -88, x + 7, -78, ground.asphalt, 0.012);
  flat(-2200, -106, 2600, -84, ground.road, 0);
  flat(334, 249, 375, 281, ground.asphalt, 0.015);
  flat(bx0 - 2, by1, bx1 + 2, by1 + 31, ground.apron, 0.03);
  flat(bx0 - 2, by0 - 20, bx1 + 2, by0, ground.apron, 0.03);
  if (doors.some(d => d.wall === 'E')) flat(bx1, by0 - 2, bx1 + 31, by1 + 2, ground.apron, 0.03);
  const dashes = [];
  for (let x = -880; x < 1280; x += 14) dashes.push([x, 292, x + 7, 292, 0.5]);
  for (let x = -880; x < 1280; x += 14) dashes.push([x, -95, x + 7, -95, 0.45]);
  paintLines(dashes, white);
  paintLines(
    [
      [-900, 281.2, 334, 281.2],
      [375, 281.2, 1300, 281.2],
      [-900, 302.8, 1300, 302.8],
      [-900, -105, 1300, -105],
      [-900, -85, VAN.inX - 7, -85],
      [VAN.inX + 7, -85, VAN.outX - 7, -85],
      [VAN.outX + 7, -85, 1300, -85],
    ],
    white,
  );
  const ring = [];
  const dash = (x0, y0, x1, y1) => {
    const L = Math.hypot(x1 - x0, y1 - y0),
      n = Math.floor(L / 10);
    for (let i = 0; i < n; i++) {
      const a = i / n,
        b = (i + 0.45) / n;
      ring.push([x0 + (x1 - x0) * a, y0 + (y1 - y0) * a, x0 + (x1 - x0) * b, y0 + (y1 - y0) * b, 0.35]);
    }
  };
  if (!(cfg.autoYard && cfg.autoGate)) {
    dash(rx0 - 9, 60, rx0 - 9, ry1 + 8);
    dash(rx1 + 9, 0, rx1 + 9, ry1 - 14);
    paintLines(ring, yellow, 0.05);
  }

  const arrow = (x, y, turn) => {
    const s = new THREE.Shape(
      [
        [-3, -0.5],
        [0.6, -0.5],
        [0.6, -1.5],
        [3, 0],
        [0.6, 1.5],
        [0.6, 0.5],
        [-3, 0.5],
      ].map(p => new THREE.Vector2(...p)),
    );
    const m = add(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), white, X(x), 0.06, Z(y));
    m.rotation.y = -turn;
  };
  arrow(364, 262, -Math.PI / 2);
  arrow(344, 262, Math.PI / 2);

  /* stalls, pads and holding bays */
  const lines = [];
  for (let i = 0; i <= stalls.length; i++) lines.push([44.5 + i * 15, 211, 44.5 + i * 15, 245]);
  lines.push([44.5, 245, 44.5 + stalls.length * 15, 245]);
  for (let i = 0; i <= bays.length; i++) lines.push([381, 179.5 - i * 15, 414, 179.5 - i * 15]);
  paintLines(lines, white);
  stalls.forEach(s => onGround(s.id.slice(1), s.x, 207.5, 4.2));
  bays.forEach(b => onGround(b.id, 378, b.y, 3, '#b9bcc0', -Math.PI / 2));
  const padLines = [];
  pads.forEach(p => {
    padLines.push(
      [p.x - 7, 211, p.x - 7, 246, 0.8],
      [p.x + 7, 211, p.x + 7, 246, 0.8],
      [p.x - 7, 246, p.x + 7, 246, 0.8],
    );
    onGround(p.id, p.x, 207.5, 4.2, '#3fd6a0');
  });
  paintLines(padLines, green, 0.07);
  for (const p of pads)
    for (const r of [3, 5.4])
      add(new THREE.RingGeometry(r - 0.5, r, 40).rotateX(-Math.PI / 2), green, X(p.x), 0.08, Z(228));
  const spots = vanBays.length ? buildVanSpots() : [],
    vanLines = [];
  for (let i = 0; i <= spots.length && spots.length; i++)
    vanLines.push([spots[0].x - 4.5 + i * 9, VAN.spotY - 9, spots[0].x - 4.5 + i * 9, VAN.spotY + 8, 0.35]);
  vanBays.forEach(b => {
    onGround(b.id.slice(1), b.x, b.y - 11.5, 3, '#e9eaec', 0);
    for (const s of [-1, 1]) vanLines.push([b.x + s * 4.4, by0 - 1, b.x + s * 4.4, by0 - 17, 0.3]);
  });
  paintLines(vanLines, white, 0.07);
  if (spots.length) {
    const posts = new Kit(),
      tips = new Kit();
    for (let i = 0; i <= spots.length; i++) {
      const x = X(spots[0].x - 4.5 + i * 9),
        z = Z(VAN.spotY - 7);
      posts.soft(0.9, 4.4, 0.9, 0.2, '#e6e9ec', x, 2.2, z);
      tips.box(0.95, 0.35, 0.95, '#fff', x, 3.7, z);
    }
    add(posts.geometry(), paint, 0, 0, 0, true);
    add(tips.geometry(), sensorGlow, 0, 0, 0);
    arrow(VAN.inX, -70, Math.PI / 2);
    arrow(VAN.outX, -44, -Math.PI / 2);
    arrow(76, VAN.lane, 0);
  }
  const homes = [];
  for (let i = 0; i <= cfg.yardTractors; i++) homes.push([0, 167.5 - i * 15, 24, 167.5 - i * 15, 0.5]);
  paintLines(homes, yellow);

  /* what the traffic left on the ground */
  const { wear, tracks } = wearTextures({ doors, stalls, pads, vanBays }),
    { x0, y0, x1, y1 } = WORN;
  const film = flat(
    x0,
    y0,
    x1,
    y1,
    new THREE.MeshBasicMaterial({ map: wear, transparent: true, depthWrite: false }),
    0.064,
  );
  film.receiveShadow = false;
  film.layers.set(2);
  film.renderOrder = 1;
  own.push(wear, tracks, film.material);

  /* building: a floor, cutaway walls and a roof that can come off */
  const auto = cfg.autoYard && cfg.autoGate,
    W = bx1 - bx0,
    H = by1 - by0,
    midX = X((bx0 + bx1) / 2),
    midZ = Z((by0 + by1) / 2);
  add(new THREE.BoxGeometry(W, 0.5, H), ground.concrete, midX, 0.05, midZ);
  const k = new Kit(),
    wallColor = auto ? '#eef1f4' : '#dfe2e6',
    trim = auto ? '#1d232b' : '#2c5f9e';
  const wall = (along, at, lo, hi, holes, h, hole = 7.4, foot = 1.6, top = 9.6) => {
    // a wall with door openings
    const piece = (a, b, y0, y1) => {
      if (b - a < 0.05) return;
      const mid = (a + b) / 2,
        L = b - a,
        y = (y0 + y1) / 2;
      along ? k.box(L, y1 - y0, 1.2, wallColor, X(mid), y, Z(at)) : k.box(1.2, y1 - y0, L, wallColor, X(at), y, Z(mid));
    };
    let p = lo;
    for (const c of [...holes].sort((a, b) => a - b)) {
      piece(p, c - hole / 2, 0, h);
      piece(c - hole / 2, c + hole / 2, 0, foot);
      if (h > 10) piece(c - hole / 2, c + hole / 2, top, h);
      p = c + hole / 2;
    }
    piece(p, hi, 0, h);
    const L = hi - lo,
      m = (lo + hi) / 2;
    along ? k.box(L + 1.2, 0.7, 1.7, trim, X(m), h + 0.2, Z(at)) : k.box(1.7, 0.7, L + 1.2, trim, X(at), h + 0.2, Z(m));
  };

  const at = w => doors.filter(d => d.wall === w).map(d => (w === 'E' ? d.wy : d.wx));
  wall(true, by1, bx0, bx1, at('S'), WALL);
  wall(
    true,
    by0,
    bx0,
    bx1,
    vanBays.map(b => b.x),
    WALL,
    5.2,
    0.6,
    7,
  );
  wall(false, bx1, by0, by1, at('E'), WALL);
  wall(false, bx0, by0, by1, [], WALL);
  add(k.geometry(), paint, 0, 0, 0, true);
  if (auto) {
    // light lines: along the walls and the lanes the trucks steer by
    const e = new Kit();
    for (const [x, y, w, d] of [
      [midX, Z(by1) + 0.95, W + 2, 0.2],
      [midX, Z(by0) - 0.95, W + 2, 0.2],
    ])
      e.box(w, 0.45, d, '#fff', x, WALL + 0.2, y);
    for (const x of [bx0 - 0.95, bx1 + 0.95]) e.box(0.2, 0.45, H + 2, '#fff', X(x), WALL + 0.2, midZ);
    for (const [x0, y0, x1, y1] of [
      [rx1, doors.some(d => d.wall === 'E') ? 0 : 110, rx1, ry1],
      [rx0, ry1, 364, ry1],
      [rx0, 70, rx0, ry1],
      [364, 45, 364, 280],
      [344, ry1, 344, 280],
      ...(vanBays.length
        ? [
            [VAN.inX, -84, VAN.inX, VAN.back],
            [VAN.inX, VAN.back, 65, VAN.back],
            [-52, VAN.lane, VAN.outX, VAN.lane],
            [VAN.outX, -84, VAN.outX, VAN.lane],
          ]
        : []),
    ]) {
      const L = Math.hypot(x1 - x0, y1 - y0);
      e.box(x1 === x0 ? 0.45 : L, 0.1, x1 === x0 ? L : 0.45, '#fff', X((x0 + x1) / 2), 0.08, Z((y0 + y1) / 2));
    }
    add(e.geometry(), guide, 0, 0, 0);
  }
  const roof = new THREE.Group(),
    slab = new THREE.Mesh(
      new THREE.BoxGeometry(W + 2, 1, H + 2),
      snowed(new THREE.MeshStandardMaterial({ color: '#c9ced3', roughness: 0.8 })),
    );
  slab.position.set(midX, WALL + 0.9, midZ);
  slab.castShadow = slab.receiveShadow = true;
  roof.add(slab);
  const units = new Kit();
  for (let i = 0; i < 6; i++)
    units.soft(9, 3.2, 6, 0.4, '#aab0b7', X(bx0 + 24 + i * 32), WALL + 3, Z(by0 + (i % 2 ? 30 : 98)));
  for (let i = 0; i < 5; i++) units.box(22, 0.5, 5, '#5f7f9c', X(bx0 + 32 + i * 36), WALL + 1.6, Z(by0 + 60));
  const u = new THREE.Mesh(units.geometry(), outdoors);
  u.castShadow = true;
  roof.add(u);
  roof.visible = false;
  root.add(roof);
  own.push(slab.geometry, slab.material, u.geometry);

  /* doors: seals, bumpers, numbers, levelers and a staging lane each */
  const seal = new Kit(),
    tape = [],
    lamps = [],
    panels = [],
    shut = new THREE.BoxGeometry(6.6, 6.8, 0.35);
  for (const d of doors) {
    const turn = d.wall === 'S' ? 0 : Math.PI / 2,
      side = p => ({ x: X(d.wx) + (d.ny ? p : 0) + d.nx * 1, z: Z(d.wy) + (d.nx ? p : 0) + d.ny * 1 });
    for (const p of [-3.6, 3.6]) {
      const q = side(p);
      seal.box(d.ny ? 0.9 : 1.6, 7.6, d.ny ? 1.6 : 0.9, '#1c1e22', q.x, 5.6, q.z);
    }
    {
      const q = side(0);
      seal.box(d.ny ? 8.1 : 1.6, 0.9, d.ny ? 1.6 : 8.1, '#1c1e22', q.x, 9.7, q.z);
    }
    const color = d.type === 'auto' ? '#17a673' : d.type === 'driver' ? '#2f78d4' : '#30353c',
      out = 1.05;
    sign(
      d.id.slice(1),
      d.wx + d.nx * (out + 1),
      d.wy + d.ny * (out + 1),
      11.7,
      { size: 3, back: color, pad: 0.35 },
      { y: turn },
    );
    const panel = new THREE.Mesh(shut, new THREE.MeshStandardMaterial({ color: '#f3f4f5', roughness: 0.6 }));
    panel.rotation.y = turn;
    panel.position.set(X(d.wx), 5.6, Z(d.wy));
    panel.castShadow = true;
    root.add(panel);
    own.push(panel.material);
    panels.push(panel);
    const ring = new Kit();
    for (const p of [-4.35, 4.35]) ring.box(0.42, 8.8, 0.5, '#fff', p, 5.9, 0);
    ring.box(9.1, 0.42, 0.5, '#fff', 0, 10.4, 0);
    const lamp = new THREE.Mesh(
        ring.geometry(),
        new THREE.MeshStandardMaterial({ color: '#30353b', emissive: '#35e08a', emissiveIntensity: 1.6 }),
      ),
      q = side(0);
    lamp.position.set(q.x, 0, q.z);
    lamp.rotation.y = turn;
    root.add(lamp);
    own.push(lamp.geometry, lamp.material);
    lamps.push(lamp);
    const w = laneWidth(doors, d) / 2,
      a = LANE.gap,
      b = LANE.gap + LANE.depth;
    for (const s of [-w, w])
      tape.push(
        d.ny
          ? [d.wx + s, d.wy - d.ny * a, d.wx + s, d.wy - d.ny * b, 0.35]
          : [d.wx - a, d.wy + s, d.wx - b, d.wy + s, 0.35],
      );
  }
  const washes = [],
    glow = (x, y, turn, w) => {
      // turn: which way the wall looks. 0 is towards the trucks
      const at = [X(x) + Math.sin(turn) * 0.75, WALL * 0.5 + 0.3, Z(y) + Math.cos(turn) * 0.75];
      washes.push(new THREE.PlaneGeometry(w * 1.7, WALL - 0.6).rotateY(turn).translate(...at));
      const spot = add(new THREE.PlaneGeometry(w * 3, w * 3).rotateX(-Math.PI / 2), pool, 0, 0.17, 0);
      spot.position.set(X(x) + Math.sin(turn) * w * 0.8, 0.17, Z(y) + Math.cos(turn) * w * 0.8);
      spot.receiveShadow = false;
      spot.renderOrder = 2;
      spot.layers.set(2);
    };
  for (const d of doors) glow(d.wx, d.wy, d.wall === 'S' ? 0 : Math.PI / 2, 11);
  for (const b of vanBays) glow(b.x, by0, Math.PI, 8);
  const lit = add(mergeGeometries(washes), wash, 0, 0, 0);
  lit.receiveShadow = false;
  lit.renderOrder = 2;
  lit.layers.set(2);

  const vanSeal = new Kit(),
    vanLamps = vanBays.map(b => {
      for (const s of [-2.75, 2.75]) vanSeal.box(0.5, 6.4, 1.3, '#1c1e22', X(b.x) + s, 3.8, Z(by0) - 0.7);
      vanSeal.box(6, 0.6, 1.3, '#1c1e22', X(b.x), 7.2, Z(by0) - 0.7);
      const k = new Kit();
      for (const s of [-3.25, 3.25]) k.box(0.3, 6.8, 0.4, '#fff', s, 3.9, 0);
      k.box(6.8, 0.3, 0.4, '#fff', 0, 7.7, 0);
      const lamp = new THREE.Mesh(
        k.geometry(),
        new THREE.MeshStandardMaterial({ color: '#30353b', emissive: '#35e08a', emissiveIntensity: 1.6 }),
      );
      lamp.position.set(X(b.x), 0, Z(by0) - 1);
      root.add(lamp);
      own.push(lamp.geometry, lamp.material);
      sign(b.id.slice(1), b.x, by0 - 1.4, 9.4, { size: 2.2, back: '#30353c', pad: 0.35 }, { y: Math.PI });
      return lamp;
    });
  if (vanBays.length) {
    // the sorting deck: robots on a raised grid, or people along a belt
    add(vanSeal.geometry(), paint, 0, 0, 0, true);
    const L = SORT.x1 - SORT.x0,
      D = SORT.y1 - SORT.y0,
      mx = X((SORT.x0 + SORT.x1) / 2),
      mz = Z((SORT.y0 + SORT.y1) / 2),
      d = new Kit();
    if (cfg.sortRobots) {
      d.box(L, 0.4, D, '#2a3038', mx, SORT.up, mz);
      for (let x = SORT.x0; x <= SORT.x1; x += 14)
        for (const y of [SORT.y0, SORT.y1]) d.box(0.4, SORT.up, 0.4, '#8d9299', X(x), SORT.up / 2, Z(y));
      const grid = [];
      for (let x = SORT.x0 + 4; x < SORT.x1; x += 4) grid.push([x, SORT.y0, x, SORT.y1, 0.12]);
      for (let y = SORT.y0 + 2.2; y < SORT.y1; y += 2.2) grid.push([SORT.x0, y, SORT.x1, y, 0.12]);
      paintLines(grid, tapeGrey, SORT.up + 0.22);
      const edge = new Kit();
      for (const y of [SORT.y0, SORT.y1]) edge.box(L, 0.18, 0.18, '#fff', mx, SORT.up + 0.2, Z(y));
      add(edge.geometry(), guide, 0, 0, 0);
    }
    if (cfg.sorters) {
      const y = cfg.sortRobots ? SORT.y1 + 3 : (SORT.y0 + SORT.y1) / 2;
      d.box(L, 0.4, 2.4, '#333940', mx, 2, Z(y));
      for (const s of [-1.3, 1.3]) d.box(L, 0.5, 0.2, '#8d9299', mx, 2.2, Z(y) + s);
      for (let x = SORT.x0; x <= SORT.x1; x += 12) d.box(0.4, 2, 2.2, '#8d9299', X(x), 1, Z(y));
    }
    for (const b of vanBays)
      for (const s of [-1.35, 1.35]) d.box(1.2, 0.3, 9, '#6d737b', X(b.x) + s, 0.4, Z(by0 + 9.5));
    add(d.geometry(), paint, 0, 0, 0, true);
    for (const b of vanBays)
      tape.push([b.x - 3.6, by0 + 4, b.x - 3.6, by0 + 14.5, 0.3], [b.x + 3.6, by0 + 4, b.x + 3.6, by0 + 14.5, 0.3]);
  }
  own.push(shut);
  add(seal.geometry(), paint, 0, 0, 0, true);
  paintLines(tape, yellow, 0.36);

  /* racks in the space the staging lanes leave free */
  const free = rackSpace(doors, vanBays.length),
    frames = new Kit(),
    boxes = [],
    rows = [];
  for (let y = free.y0 + 3; y <= free.y1 - 3; y += 13) rows.push(y);
  let seed = 3;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const y of rows)
    for (let x = free.x0 + 4; x + 9 <= free.x1; x += 9) {
      for (const z of [-1.4, 1.4]) frames.box(0.3, 9.6, 0.3, '#2b5fa3', X(x), 4.9, Z(y) + z);
      for (const h of [3.2, 6.4])
        for (const z of [-1.4, 1.4]) frames.box(9, 0.35, 0.25, '#e07b1f', X(x + 4.5), h, Z(y) + z);
      for (const h of [0.3, 3.4, 6.6])
        for (const dx of [1.7, 4.5, 7.3]) if (R() < 0.8) boxes.push([X(x + dx), h, Z(y), R()]);
    }
  if (rows.length) add(frames.geometry(), paint, 0, 0, 0, true);
  if (boxes.length) {
    const geo = new THREE.BoxGeometry(2.3, 2.3, 2.4).translate(0, 1.2, 0),
      inst = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), boxes.length),
      m = new THREE.Matrix4(),
      c = new THREE.Color(),
      tones = ['#c79e6c', '#b98c58', '#d6b384', '#dfe4e8', '#a9c1d6'];
    boxes.forEach(([x, y, z, r], i) => {
      inst.setMatrixAt(i, m.makeTranslation(x, y, z));
      inst.setColorAt(i, c.set(tones[Math.floor(r * 977) % tones.length]));
    });
    inst.castShadow = inst.receiveShadow = true;
    root.add(inst);
    own.push(geo, inst.material, inst);
  }

  /* the soft dark at the foot of walls, racks and the office */
  const foot = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    dim = (list, h) => {
      const m = add(edgeShade(list), foot, 0, h, 0);
      m.receiveShadow = false;
      m.renderOrder = 1;
      m.layers.set(2);
    };
  own.push(foot);
  dim(
    [
      [bx0, by0, bx1, by1, 9, 0.5],
      [58, 67, 82, 125, 7, 0.5],
    ],
    0.075,
  );
  dim(
    rows.map(y => [free.x0 + 5, y - 1.2, free.x1 - 3, y + 1.2, 2.6, 0.42]),
    0.345,
  );

  /* office and staff car park */
  const office = new Kit(),
    panes = new Kit();
  office.soft(24, 17, 58, 0.5, '#cfd4da', X(70), 8.5, Z(96));
  office.box(26, 0.8, 60, trim, X(70), 17.2, Z(96));
  office.soft(8, 3, 14, 0.4, '#aab0b7', X(72), 19, Z(84));
  office.box(5, 0.5, 10, trim, X(56), 6.6, Z(96));
  for (const h of [4.6, 11.8]) {
    panes.box(24.3, 3.8, 52, '#000', X(70), h, Z(96));
    panes.box(19, 3.8, 58.3, '#000', X(70), h, Z(96));
  }
  add(office.geometry(), outdoors, 0, 0, 0, true);
  add(panes.geometry(), glass, 0, 0, 0);
  if (!doors.some(d => d.wall === 'E'))
    sign(
      'HANDOFF',
      bx1 + 0.75,
      (by0 + by1) / 2 + 8,
      WALL * 0.55,
      { size: 6.4, color: auto ? '#12805a' : '#2c5f9e' },
      { y: Math.PI / 2 },
    );
  sign('HANDOFF', 70, 125.4, 14.9, { size: 1.9, color: '#fff' });
  flat(-86, 40, -14, 190, ground.asphalt, 0.012);
  const bayLines = [];
  for (let y = 48; y <= 184; y += 6.8) bayLines.push([-84, y, -72, y, 0.3], [-32, y, -20, y, 0.3]);
  paintLines(bayLines, white);
  const cars = new Kit(),
    carGlass = new Kit(),
    tones = ['#b9bfc6', '#4b5561', '#8c2f2b', '#2d4f78', '#e4e6e8', '#1f2328', '#6c7a5e'];
  let pickCar = 5;
  const C = () => (pickCar = (pickCar * 16807) % 2147483647) / 2147483647;
  for (const x of [-78, -26])
    for (let y = 51.4; y < 184; y += 6.8)
      if (C() < 0.62) {
        const c = tones[Math.floor(C() * tones.length)];
        cars.soft(9.6, 1.7, 4, 0.5, c, X(x), 1.5, Z(y));
        cars.soft(4.8, 1.3, 3.5, 0.5, c, X(x) - 0.4, 2.9, Z(y));
        carGlass.soft(5.1, 0.8, 3.6, 0.3, '#000', X(x) - 0.4, 2.8, Z(y));
        for (const dx of [-2.9, 2.9]) for (const dz of [-1.75, 1.75]) cars.wheel(X(x) + dx, Z(y) + dz, 0.7, 0.5);
      }
  add(cars.geometry(), outdoors, 0, 0, 0, true);
  add(carGlass.geometry(), glass, 0, 0, 0);

  /* gate */
  const g = new Kit(),
    scan = cfg.autoGate,
    gx = X(354),
    gz = Z(GATE.booth);
  let arms = [];
  if (scan) {
    for (const x of [334.5, 373.5]) g.soft(2, 13, 2, 0.3, '#f2f4f5', X(x), 6.5, gz);
    g.soft(41, 2.2, 2.4, 0.3, '#f2f4f5', gx, 13.4, gz);
    g.soft(41.2, 0.7, 2.5, 0.2, COLORS.av, gx, 12.2, gz);
    for (const x of [339, 349, 359, 369]) g.soft(1.4, 1, 1.6, 0.2, '#15181b', X(x), 11.6, gz + 0.8);
    const glow = new Kit();
    for (const x of [358, 370]) glow.box(0.5, 0.5, 26, '#fff', X(x), 0.15, gz - 6);
    add(glow.geometry(), sensorGlow, 0, 0, 0);
  } else {
    g.soft(6.4, 7.6, 9, 0.4, '#e8eaec', gx, 3.9, gz);
    g.box(8.4, 0.7, 11.5, trim, gx, 8, gz);
    const win = new Kit();
    win.box(6.6, 2.6, 6.8, '#000', gx, 5, gz);
    win.box(4.4, 2.6, 9.2, '#000', gx, 5, gz);
    add(win.geometry(), glass, 0, 0, 0);
    add(personGeometry('#ff9b2e'), paint, X(358.6), 0, gz + 6.4, true);
  }
  add(g.geometry(), paint, 0, 0, 0, true);
  sign(scan ? 'AUTOMATED GATE' : 'RECEIVING', 354, GATE.booth + (scan ? 1.4 : 5.9), scan ? 13.4 : 9.7, {
    size: scan ? 2 : 2.2,
    back: scan ? null : trim,
    color: scan ? '#12805a' : '#fff',
  });
  const sheet = scan ? add(new THREE.PlaneGeometry(10, 12), beamSheet, X(SITE.gateIn), 6, gz) : null;
  if (sheet) {
    sheet.visible = false;
    sheet.renderOrder = 5;
    sheet.layers.set(2);
  }
  for (const [x, s, y] of [
    [357.6, 1, GATE.armIn],
    [350.4, -1, GATE.armOut],
  ]) {
    const arm = new THREE.Group(),
      kk = new Kit();
    for (let i = 0; i < 6; i++) kk.box(2.2, 0.45, 0.35, i % 2 ? '#fff' : '#d8322b', s * (1.2 + i * 2.2), 0, 0);
    const am = new THREE.Mesh(kk.geometry(), paint);
    am.castShadow = true;
    arm.add(am);
    arm.position.set(X(x), 3.2, Z(y));
    root.add(arm);
    own.push(am.geometry);
    arms.push({ arm, s });
    add(new THREE.BoxGeometry(1, 3.4, 1), white, X(x), 1.7, arm.position.z, true);
  }

  /* fence and lamps */
  const f = new Kit(),
    fence = (x0, y0, x1, y1) => {
      const L = Math.hypot(x1 - x0, y1 - y0),
        n = Math.max(1, Math.round(L / 12)),
        t = -Math.atan2(y1 - y0, x1 - x0);
      for (let i = 0; i <= n; i++)
        f.box(0.35, 5, 0.35, '#7c828a', X(x0 + ((x1 - x0) * i) / n), 2.5, Z(y0 + ((y1 - y0) * i) / n));
      for (const h of [1.4, 3.1, 4.8]) f.box(L, 0.12, 0.12, '#9aa0a7', X((x0 + x1) / 2), h, Z((y0 + y1) / 2), { y: t });
    };
  fence(-8, 22, -8, 250);
  fence(420, -45, 420, 250);
  fence(331, -45, 420, -45);
  fence(331, -78, 331, 22);
  fence(288, 22, 331, 22);
  fence(-78, 22, 84, 22);
  fence(-78, -78, -78, 22);
  fence(-78, -78, VAN.inX - 7, -78);
  fence(VAN.inX + 7, -78, VAN.outX - 7, -78);
  fence(VAN.outX + 7, -78, 331, -78);
  fence(-8, 250, 334, 250);
  fence(376, 250, 420, 250);
  add(f.geometry(), paint, 0, 0, 0);
  const poles = new Kit(),
    heads = new Kit(),
    masts = [
      [60, 253],
      [130, 253],
      [200, 253],
      [270, 253],
      [325, 262],
      [412, 262],
      [-10, 100],
      [-10, 190],
      [422, 60],
      [422, 150],
      [30, -80],
      [120, -80],
      [210, -80],
      [290, -80],
      [-60, 24],
      [375, -47],
    ];
  for (const [x, y] of masts) {
    const dx = x < 0 ? 1 : x > 420 ? -1 : 0,
      dy = y > 240 || y === 24 ? -1 : y < 0 ? 1 : 0;
    poles.tube(0.35, 26, '#6d737b', X(x), 13, Z(y), {}, 8);
    poles.box(dx ? 6 : 0.4, 0.4, dy ? 6 : 0.4, '#6d737b', X(x) + dx * 3, 25.8, Z(y) + dy * 3);
    heads.box(dx ? 3.4 : 1.6, 0.35, dy ? 3.4 : 1.6, '#fff', X(x) + dx * 6, 25.5, Z(y) + dy * 6);
    const p = add(new THREE.PlaneGeometry(95, 95).rotateX(-Math.PI / 2), pool, X(x) + dx * 14, 0.16, Z(y) + dy * 14);
    p.receiveShadow = false;
    p.renderOrder = 2;
    p.layers.set(2);
  }
  add(poles.geometry(), paint, 0, 0, 0, true);
  add(heads.geometry(), lampHead, 0, 0, 0);
  const inside = add(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), nightInside, midX, 0.42, midZ);
  inside.receiveShadow = false;
  inside.layers.set(2);

  root.traverse(o => {
    o.matrixAutoUpdate = o === sheet || arms.some(a => a.arm === o);
    o.updateMatrix();
  });
  return {
    root,
    roof,
    tracks,
    film: film.material,
    sheet,
    doors,
    lamps,
    panels,
    arms,
    free,
    rows,
    vanBays,
    vanLamps,
    dispose() {
      root.removeFromParent();
      own.forEach(o => o.dispose());
    },
  };
}

const tapeGrey = new THREE.MeshStandardMaterial({ color: '#56606c', roughness: 0.9 });
// the gate's scanner
const beamSheet = new THREE.MeshBasicMaterial({
  color: '#2ff0b0',
  transparent: true,
  opacity: 0.28,
  side: THREE.DoubleSide,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const nightInside = new THREE.MeshBasicMaterial({
  color: '#ffe2ae',
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
nightLights.inside = nightInside;

export const laneWidth = (doors, d) => {
  const same = doors.filter(o => o.wall === d.wall && o !== d),
    near = Math.min(20, ...same.map(o => Math.hypot(o.wx - d.wx, o.wy - d.wy)));
  return Math.min(14, near - 1.6);
};

function rackSpace(doors, vans) {
  const has = w => doors.some(d => d.wall === w),
    back = LANE.gap + LANE.depth + 12;
  return {
    x0: SITE.bx0 + 8,
    x1: SITE.bx1 - (has('E') ? back : 8),
    y0: vans ? SORT.y1 + 6 : SITE.by0 + 5,
    y1: SITE.by1 - (has('S') ? back : 6),
  };
}
