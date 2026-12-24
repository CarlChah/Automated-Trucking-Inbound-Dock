// Vehicles, people and freight, built from simple shapes. One unit is about 1.5 ft, x is forward and y is up.
// Every model is merged into a few meshes that share materials, so a full yard stays cheap to draw.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const COLORS = {
  driver: '#2f78d4',
  av: '#17a673',
  yard: '#f0ae14',
  rubber: '#17181b',
  steel: '#8d9299',
  dark: '#26292e',
  white: '#eef0f2',
  wood: '#a0764c',
  carton: '#c79e6c',
  vest: '#d8f028',
  robot: '#12b5a5',
};

/* ---------- shared materials ---------- */
export const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.12 });
export const glass = new THREE.MeshStandardMaterial({ color: '#0d141c', roughness: 0.08, metalness: 0.7 });
export const lampFront = new THREE.MeshStandardMaterial({
  color: '#fff8e6',
  emissive: '#fff1cf',
  emissiveIntensity: 0.2,
});

export const lampRear = new THREE.MeshStandardMaterial({
  color: '#7d1512',
  emissive: '#ff2a1c',
  emissiveIntensity: 0.25,
});

export const sensorGlow = new THREE.MeshStandardMaterial({
  color: '#59ffc8',
  emissive: '#2fffb4',
  emissiveIntensity: 1.4,
});

// Light lines on a dock that runs itself, and the door frames that show what each door is doing.
export const guide = new THREE.MeshStandardMaterial({ color: '#8dffdc', emissive: '#22e6a4', emissiveIntensity: 0.9 });
const beamTexture = (() => {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d'),
    img = g.createImageData(128, 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++) {
      const u = x / 127,
        spread = 0.12 + u * 0.88,
        v = Math.abs(y - 31.5) / 31.5 / spread,
        a = Math.max(0, 1 - v * v) * (1 - u) ** 1.6 * Math.min(1, u * 14);
      img.data.set([255, 240, 205, 255 * a], (y * 128 + x) * 4);
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
export const beam = new THREE.MeshBasicMaterial({
  map: beamTexture,
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

/* ---------- a small modelling kit ---------- */
export class Kit {
  constructor() {
    this.parts = [];
    this.ahead = 0; // everything added from now on moves this far forward
  }

  add(geo, color, x = 0, y = 0, z = 0, turn = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x + this.ahead, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(turn.x ?? 0, turn.y ?? 0, turn.z ?? 0)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    const c = new THREE.Color(color),
      n = g.attributes.position.count,
      a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.parts.push(g);
    return this;
  }

  box(w, h, d, color, x, y, z, turn) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, turn);
  }

  soft(w, h, d, r, color, x, y, z, turn) {
    return this.add(new RoundedBoxGeometry(w, h, d, 2, r), color, x, y, z, turn);
  }

  tube(r, len, color, x, y, z, turn, sides = 16) {
    return this.add(new THREE.CylinderGeometry(r, r, len, sides), color, x, y, z, turn);
  }

  wheel(x, z, r = 1.05, w = 0.95) {
    this.tube(r, w, COLORS.rubber, x, r, z, { x: Math.PI / 2 }, 18);
    return this.tube(r * 0.55, w + 0.06, '#a9adb3', x, r, z, { x: Math.PI / 2 }, 10);
  }

  // a side view, extruded across the width
  profile(points, width, color, bevel = 0.28) {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, {
      depth: width - 2 * bevel,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 3,
      curveSegments: 4,
    });
    return this.add(g, color, 0, 0, -width / 2 + bevel);
  }

  geometry() {
    const g = mergeGeometries(this.parts);
    g.computeBoundingSphere();
    return g;
  }
}

const mesh = (geo, material, shadow = true) => {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  return m;
};

const once = make => {
  let v;
  return () => (v ??= make());
};

const cache = new Map(),
  keep = (key, make) => cache.get(key) ?? cache.set(key, make()).get(key);

/* ---------- tractors: the origin is the coupling ---------- */
const beamGeo = once(() => new THREE.PlaneGeometry(46, 26).rotateX(-Math.PI / 2).translate(23, 0.12, 0));
function lights(front, rear, ahead = 0) {
  const f = new Kit(),
    r = new Kit();
  f.ahead = ahead;
  for (const [x, y, z, w = 0.9] of front) f.box(0.16, 0.5, w, '#fff', x, y, z);
  for (const [x, y, z] of rear) r.box(0.12, 0.35, 0.7, '#f00', x, y, z);
  return [f.geometry(), r.geometry()];
}

// The cab stands this far ahead of the coupling, which leaves room for the air lines and for the front of a cooled trailer.
const AHEAD = 2.2;
export const CAB_BACK = 0.7 + AHEAD,
  CAB_FRONT = 10 + AHEAD;
function chassis(k) {
  k.box(13 + AHEAD, 0.5, 1.9, COLORS.dark, 2.6 + AHEAD / 2, 1.6, 0);
  for (const z of [-2.35, 2.35]) {
    k.wheel(-2.1, z, 1.05, 1.2);
    k.wheel(0.4, z, 1.05, 1.2);
    k.wheel(7.4 + AHEAD, z);
  }
  k.tube(1.05, 0.3, '#4a4e55', -0.6, 2.05, 0);
  k.box(1.7, 0.12, 4.4, '#7d838b', CAB_BACK - 0.95, 2.0, 0); // the deck behind the cab
  k.ahead = AHEAD;
  for (const z of [-2.2, 2.2]) k.tube(0.62, 2.6, '#b7bcc2', 3.6, 1.45, z, { z: Math.PI / 2 });
  return k;
}

const driverTractor = color =>
  keep('driver' + color, () => {
    const k = chassis(new Kit());
    k.profile(
      [
        [9.7, 1.5],
        [9.7, 3.9],
        [9.2, 4.4],
        [6.2, 5.0],
        [4.7, 7.5],
        [3.9, 8.2],
        [0.9, 8.6],
        [0.7, 1.9],
        [6.2, 1.9],
        [6.4, 2.3],
        [8.4, 2.3],
        [8.6, 1.5],
      ],
      5.3,
      color,
    );
    k.soft(0.7, 1.0, 5.5, 0.2, '#c9ced4', 9.95, 1.45, 0);
    k.box(0.12, 1.9, 2.5, '#c3c8ce', 10.0, 3.15, 0);
    for (let i = 0; i < 4; i++) k.box(0.14, 0.12, 2.4, '#565b62', 10.03, 2.5 + i * 0.42, 0);
    for (const z of [-2.5, 2.5]) {
      k.tube(0.24, 6.4, '#cfd4d9', 0.6, 5.6, z * 0.98, {}, 10);
      k.box(0.3, 1.3, 0.55, '#1b1d20', 5.4, 5.6, z * 1.27);
    }
    const [front, rear] = lights(
      [
        [10.03, 2.7, -2.05],
        [10.03, 2.7, 2.05],
      ],
      [
        [-3.85, 1.7, -0.9],
        [-3.85, 1.7, 0.9],
      ],
      AHEAD,
    );
    const win = new Kit();
    win.ahead = AHEAD;
    win.add(new THREE.BoxGeometry(0.12, 2.35, 4.5), '#000', 5.74, 6.42, 0, { z: 0.54 });
    for (const z of [-2.67, 2.67]) win.box(1.9, 1.5, 0.1, '#000', 3.6, 6.1, z);
    return { body: k.geometry(), win: win.geometry(), front, rear };
  });
const avTractor = color =>
  keep('av' + color, () => {
    const k = chassis(new Kit());
    k.profile(
      [
        [9.9, 1.3],
        [10.1, 2.8],
        [9.5, 4.2],
        [7.4, 5.4],
        [5.4, 7.2],
        [3.4, 8.5],
        [0.9, 8.9],
        [0.7, 1.5],
        [6.2, 1.5],
        [6.4, 2.3],
        [8.4, 2.3],
        [8.6, 1.3],
      ],
      5.4,
      '#f1f4f5',
      0.5,
    );
    k.box(6.6, 0.75, 5.5, color, 3.9, 3.05, 0);
    k.box(4.4, 0.4, 5.48, color, 2.9, 8.05, 0); // livery
    k.soft(1.1, 0.6, 5.0, 0.18, '#15181b', 4.3, 8.75, 0);
    for (const z of [-2.2, 2.2]) k.tube(0.45, 0.75, '#15181b', 4.3, 9.3, z, {}, 12);
    for (const z of [-2.95, 2.95]) k.soft(0.9, 1.7, 0.55, 0.18, '#15181b', 6.1, 5.0, z); // side sensor pods
    k.soft(0.5, 0.7, 2.4, 0.15, '#15181b', 10.2, 1.9, 0);
    const [front, rear] = lights(
      [
        [10.12, 3.0, -1.9, 1.2],
        [10.12, 3.0, 1.9, 1.2],
      ],
      [
        [-3.85, 1.7, -0.9],
        [-3.85, 1.7, 0.9],
      ],
      AHEAD,
    );
    const win = new Kit();
    win.ahead = AHEAD;
    win.add(new THREE.BoxGeometry(0.14, 2.7, 4.3), '#000', 6.78, 6.72, 0, { z: 0.84 });
    const glow = new Kit();
    glow.ahead = AHEAD;
    glow.box(0.1, 0.12, 4.6, '#fff', 10.2, 3.75, 0);
    for (const z of [-2.2, 2.2]) glow.tube(0.47, 0.14, '#fff', 4.3, 9.35, z, {}, 12);
    for (const z of [-2.76, 2.76]) glow.box(6.4, 0.1, 0.06, '#fff', 3.9, 2.55, z);
    return { body: k.geometry(), win: win.geometry(), front, rear, glow: glow.geometry() };
  });
const yardTractor = robot =>
  keep('yard' + robot, () => {
    const k = new Kit(),
      c = COLORS.yard;
    k.box(11, 0.6, 2.2, COLORS.dark, 1.8, 1.6, 0);
    for (const z of [-2.2, 2.2]) {
      k.wheel(-1.2, z, 1.05, 1.3);
      k.wheel(5.6, z);
    }
    k.tube(1.05, 0.3, '#4a4e55', -0.6, 2.05, 0);
    k.soft(3.4, 1.1, 5.0, 0.2, c, 5.8, 2.6, 0);
    if (robot) {
      k.soft(2.9, 2.0, 4.6, 0.35, '#f6f7f8', 5.6, 4.0, 0);
      k.soft(2.4, 0.5, 4.2, 0.2, c, 5.6, 5.2, 0);
      for (const [x, z] of [
        [4.6, -2],
        [4.6, 2],
        [6.7, -2],
        [6.7, 2],
      ])
        k.tube(0.34, 0.7, '#15181b', x, 5.75, z, {}, 12);
    } else {
      k.soft(2.6, 4.1, 2.9, 0.25, c, 5.4, 5.1, -0.9);
      k.box(2.8, 0.25, 3.1, '#fff', 5.4, 7.3, -0.9);
      k.tube(0.2, 0.6, '#ff8a1c', 5.4, 7.7, -0.9, {}, 10);
    }
    const [front, rear] = lights(
        [
          [7.55, 2.7, -1.8],
          [7.55, 2.7, 1.8],
        ],
        [
          [-3.7, 1.7, -0.9],
          [-3.7, 1.7, 0.9],
        ],
      ),
      win = new Kit();
    if (!robot) {
      win.box(0.1, 1.9, 2.4, '#000', 6.75, 5.7, -0.9);
      for (const z of [-2.38, 0.58]) win.box(1.8, 1.9, 0.1, '#000', 5.4, 5.7, z);
    } else win.box(0.1, 0.6, 3.6, '#000', 7.1, 4.4, 0);
    const glow = new Kit();
    if (robot)
      for (const [x, z] of [
        [4.6, -2],
        [4.6, 2],
        [6.7, -2],
        [6.7, 2],
      ])
        glow.tube(0.36, 0.13, '#fff', x, 5.8, z, {}, 12);
    return { body: k.geometry(), win: win.geometry(), front, rear, glow: robot ? glow.geometry() : null };
  });
export function makeTractor(kind, color) {
  const p =
      kind === 'driver' ? driverTractor(color) : kind === 'av' ? avTractor(color) : yardTractor(kind === 'yardRobot'),
    g = new THREE.Group();
  g.add(mesh(p.body, paint), mesh(p.win, glass, false), mesh(p.front, lampFront, false), mesh(p.rear, lampRear, false));
  if (p.glow) g.add(mesh(p.glow, sensorGlow, false));
  const b = new THREE.Mesh(beamGeo(), beam);
  b.position.x = kind.startsWith('yard') ? 7 : CAB_FRONT - 1;
  b.renderOrder = 3;
  b.layers.set(2);
  g.add(b);
  return g;
}

/* ---------- trailers: the origin is the middle, 29 long, doors at the back ---------- */
const BACK = -19,
  FRONT = 10,
  LEN = FRONT - BACK,
  MID = (FRONT + BACK) / 2,
  FLOOR = 2.7,
  TOP = 9.1,
  WIDE = 5.7;
const running = k => {
  k.box(LEN, 0.35, 2, COLORS.dark, MID, FLOOR - 0.45, 0);
  for (const z of [-2.2, 2.2]) {
    k.wheel(-15.6, z, 1.05, 1.2);
    k.wheel(-12.9, z, 1.05, 1.2);
    k.box(0.45, 2.1, 0.45, '#777c83', 3.2, 1.2, z * 0.75);
  }
  for (const z of [-2.7, 2.7]) {
    k.box(9, 0.9, 0.08, '#d5d8dc', -5.5, 1.75, z);
    // red and white reflecting tape along the side
    for (let i = 0; i < 13; i++)
      k.box(1.1, 0.2, 0.05, i % 2 ? '#e9ecef' : '#c4211d', BACK + 1.2 + i * 2.2, FLOOR - 0.02, z * 1.077);
  }
  // the bar that keeps a car from sliding under, and the flaps behind the wheels
  k.box(0.3, 0.35, 4.8, '#c9cdd2', BACK + 0.3, 1.25, 0);
  for (const z of [-1.5, 1.5]) k.box(0.25, 1.1, 0.25, '#8d9299', BACK + 0.35, 1.85, z);
  for (let i = 0; i < 6; i++) k.box(0.06, 0.22, 0.75, i % 2 ? '#e9ecef' : '#c4211d', BACK + 0.12, 1.25, -2 + i * 0.8);
  for (const z of [-2.2, 2.2]) k.box(0.08, 1.7, 1.25, '#1c1e21', -17.3, 1.35, z);
  return k;
};

const shell = type =>
  keep('shell' + type, () => {
    const k = running(new Kit()),
      base = type === 'floor' ? '#c9603a' : '#f0f2f4',
      rib = type === 'floor' ? '#ad4f2e' : '#dcdfe3',
      h = TOP - FLOOR,
      y = (TOP + FLOOR) / 2;
    k.box(LEN, 0.25, WIDE, '#7a6a55', MID, FLOOR, 0);
    k.box(0.2, h, WIDE, base, FRONT - 0.1, y, 0);
    k.box(0.14, 0.7, 1.5, '#3b4046', FRONT + 0.05, 3.65, -0.5); // where the air and power lines go in
    for (const s of [-1, 1]) {
      const z = s * (WIDE / 2 - 0.08);
      k.box(LEN, h, 0.16, base, MID, y, z);
      const n = type === 'floor' ? 24 : 11;
      for (let i = 0; i <= n; i++)
        k.box(type === 'floor' ? 0.5 : 0.14, h, 0.1, rib, BACK + 0.4 + (i * (LEN - 0.8)) / n, y, z + s * 0.1);
      k.box(LEN, 0.3, 0.3, type === 'floor' ? '#8f4227' : '#b9bec4', MID, TOP, z);
      k.box(LEN, 0.3, 0.3, type === 'floor' ? '#8f4227' : '#b9bec4', MID, FLOOR, z);
    }
    if (type === 'reefer') {
      k.soft(1.2, 4.2, 4.2, 0.3, '#e3e7ea', FRONT + 0.5, 6.4, 0);
      k.box(0.1, 1.7, 3.2, '#3b4046', FRONT + 1.08, 6.7, 0);
      k.tube(0.8, 0.12, '#1d2024', FRONT + 1.1, 6.7, 0, { z: Math.PI / 2 }, 20);
    }
    return k.geometry();
  });
const roof = type =>
  keep('roof' + type, () =>
    new Kit().box(LEN, 0.2, WIDE, type === 'floor' ? '#b9562f' : '#e6e9ec', MID, TOP + 0.06, 0).geometry(),
  );
const rearDoors = type =>
  keep('doors' + type, () =>
    new Kit()
      .box(0.16, TOP - FLOOR, WIDE, type === 'floor' ? '#b9562f' : '#e2e5e8', BACK, (TOP + FLOOR) / 2, 0)
      .box(0.1, TOP - FLOOR, 0.12, '#8b9097', BACK - 0.1, (TOP + FLOOR) / 2, 0)
      .geometry(),
  );
// Both long sides, with a picture each that reads from left to right.
const sideGeo = once(() => {
  const w = LEN - 1.4,
    h = 5.3,
    side = turn =>
      new THREE.PlaneGeometry(w, h).rotateY(turn).translate(MID, 5.95, (turn ? -1 : 1) * (WIDE / 2 + 0.17));
  return mergeGeometries([side(0), side(Math.PI)]);
});

const tail = once(() =>
  new Kit()
    .box(0.1, 0.3, 0.9, '#f00', BACK - 0.12, FLOOR - 0.5, -2.2)
    .box(0.1, 0.3, 0.9, '#f00', BACK - 0.12, FLOOR - 0.5, 2.2)
    .geometry(),
);
const BANDS = ['#2f6db3', '#7a4fa3', '#c2562f', '#1f8577', '#b98a1e', '#4a5563', '#a83a5c', '#3f8a3a'],
  NAMES = 40; // carriers that get their own lettering; a file with more than that keeps the plain stripes
let lettered = 0;
// What a carrier paints on its trailers: its name and a stripe, in one of four styles.
function sidePaint(name, dark) {
  let n = 0;
  for (const c of name) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const color = dark ? '#f4e9e2' : BANDS[n % BANDS.length],
    style = dark ? 0 : (n >> 4) % 4,
    known = keep(`letters${name}`, () => ++lettered) <= NAMES;
  return keep(`side${known ? name : ''}${color}${style}`, () => {
    const W = 1656,
      H = 318,
      c = Object.assign(document.createElement('canvas'), { width: W, height: H }),
      g = c.getContext('2d'),
      text = known ? name.toUpperCase().slice(0, 28) : '',
      write = (x, y, size, fill, most) => {
        g.font = `italic 700 ${size}px "Barlow Condensed","Arial Narrow",Arial,sans-serif`;
        g.fillStyle = fill;
        g.textBaseline = 'middle';
        g.fillText(text, x, y, most);
      };
    g.fillStyle = color;
    if (style === 0) {
      write(70, 130, 190, color, 1100);
      if (!dark) g.fillRect(0, 262, W, 26);
    } else if (style === 1) {
      g.fillRect(0, 96, W, 132);
      write(80, 166, 126, '#fff', 1100);
    } else if (style === 2) {
      g.beginPath();
      g.moveTo(1130, 0);
      g.lineTo(W, 0);
      g.lineTo(W, H);
      g.lineTo(950, H);
      g.fill();
      write(70, 165, 170, color, 850);
    } else {
      for (let i = 0; i < 3; i++) {
        g.globalAlpha = 1 - i * 0.28;
        g.beginPath();
        const x = 40 + i * 74;
        g.moveTo(x + 60, 50);
        g.lineTo(x + 112, 50);
        g.lineTo(x + 52, 268);
        g.lineTo(x, 268);
        g.fill();
      }
      g.globalAlpha = 1;
      write(350, 165, 176, color, 1200);
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, depthWrite: false });
  });
}

export function makeTrailer(type, carrier) {
  const g = new THREE.Group(),
    body = mesh(shell(type), paint),
    top = mesh(roof(type), paint),
    back = mesh(rearDoors(type), paint);
  g.add(body, top, back, mesh(tail(), lampRear, false));
  g.add(mesh(sideGeo(), sidePaint(String(carrier), type === 'floor'), false));
  g.userData.open = on => {
    top.visible = !on;
    back.visible = !on;
  };
  return g;
}

export const TRAILER = { BACK, FRONT, FLOOR, WIDE };

/* ---------- delivery vans: the origin is the middle, 15 long ---------- */
const vanBeam = once(() => new THREE.PlaneGeometry(26, 16).rotateX(-Math.PI / 2).translate(13, 0.12, 0));
const van = (kind, color) =>
  keep(`van${kind}${color}`, () => {
    const k = new Kit(),
      win = new Kit(),
      glow = new Kit(),
      auto = kind === 'auto',
      box = kind === 'box',
      white = '#f3f5f6',
      w = box ? 5.2 : 4.9;
    for (const z of [-2.05, 2.05]) for (const x of [-4.7, 4.8]) k.wheel(x, z, 0.85, 0.75);
    k.box(13.6, 0.5, 3.2, COLORS.dark, 0, 1.1, 0);
    if (box) {
      k.soft(10.6, 6.2, w, 0.12, white, -2.3, 4.6, 0);
      k.box(10.4, 1.1, w + 0.06, color, -2.3, 3.2, 0);
      k.profile(
        [
          [3.2, 1.1],
          [3.2, 6.1],
          [4.5, 6.1],
          [5.7, 4.1],
          [7.4, 3.6],
          [7.6, 1.2],
        ],
        4.7,
        color,
        0.25,
      );
      win.add(new THREE.BoxGeometry(0.1, 2.1, 4), '#000', 5.2, 5.1, 0, { z: 0.54 });
      for (const z of [-2.36, 2.36]) win.box(1.3, 1.4, 0.1, '#000', 4.2, 5.1, z);
    } else {
      k.profile(
        [
          [-7.4, 0.95],
          [-7.5, 5.9],
          [-6.9, 6.5],
          [auto ? 5.4 : 3.6, 6.5],
          [auto ? 6.8 : 5.2, auto ? 5.6 : 5.7],
          [auto ? 7.4 : 6.7, 3.7],
          [7.6, 3.1],
          [7.5, 0.95],
        ],
        w,
        white,
        0.45,
      );
      k.box(11, 0.7, w + 0.05, color, -1.6, 2.1, 0);
      k.box(9.5, 0.2, 3.9, color, -2, 6.5, 0);
      if (auto) {
        win.box(0.3, 1.5, 4.1, '#000', 7.12, 4.5, 0, { z: 0.22 });
        k.soft(0.9, 0.5, 3.8, 0.15, '#15181b', 5, 6.75, 0);
        for (const z of [-1.7, 1.7]) {
          k.tube(0.36, 0.6, '#15181b', 5, 7.2, z, {}, 12);
          glow.tube(0.38, 0.12, '#fff', 5, 7.25, z, {}, 12);
        }
        glow.box(0.08, 0.1, 3.9, '#fff', 7.62, 2.9, 0);
        for (const z of [-1, 1]) glow.box(11, 0.09, 0.05, '#fff', -1.6, 2.55, z * (w / 2 + 0.03));
      } else {
        win.add(new THREE.BoxGeometry(0.12, 2.3, 4.2), '#000', 6.06, 4.75, 0, { z: 0.63 });
        for (const z of [-1, 1]) win.box(1.9, 1.5, 0.08, '#000', 3.9, 4.75, z * (w / 2 + 0.01));
      }
    }
    const [front, rear] = lights(
      [
        [7.62, 2.3, -1.75],
        [7.62, 2.3, 1.75],
      ],
      [
        [-7.6, 2.4, -2.1],
        [-7.6, 2.4, 2.1],
      ],
    );
    return { body: k.geometry(), win: win.geometry(), front, rear, glow: auto ? glow.geometry() : null };
  });
export function makeVan(kind, color) {
  const p = van(kind, color),
    g = new THREE.Group();
  g.add(mesh(p.body, paint), mesh(p.win, glass, false), mesh(p.front, lampFront, false), mesh(p.rear, lampRear, false));
  if (p.glow) g.add(mesh(p.glow, sensorGlow, false));
  const b = new THREE.Mesh(vanBeam(), beam);
  b.position.x = 7;
  b.renderOrder = 3;
  b.layers.set(2);
  g.add(b);
  return g;
}

/* ---------- inside the building ---------- */
function person(k, x, z, vest = COLORS.vest, y = 0) {
  k.add(new THREE.CapsuleGeometry(0.42, 1.0, 3, 8), '#2a3442', x, y + 0.9, z);
  k.add(new THREE.CapsuleGeometry(0.52, 0.8, 3, 8), vest, x, y + 2.35, z);
  k.add(new THREE.SphereGeometry(0.4, 10, 8), '#c99b78', x, y + 3.55, z);
  return k.add(new THREE.SphereGeometry(0.46, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#f4f5f6', x, y + 3.62, z);
}

const lift = kind =>
  keep('lift' + kind, () => {
    const k = new Kit(),
      robot = kind === 'robot',
      c = robot ? COLORS.robot : '#d98c0a';
    k.soft(3.6, 1.6, 2.5, 0.3, c, -1.2, 1.4, 0);
    k.soft(1.2, 1.5, 2.3, 0.25, COLORS.dark, -2.6, 2.2, 0);
    for (const [x, z] of [
      [0.2, -1.2],
      [0.2, 1.2],
      [-2.3, -1.1],
      [-2.3, 1.1],
    ])
      k.wheel(x, z, 0.55, 0.5);
    for (const z of [-0.75, 0.75]) {
      k.box(0.25, 5.4, 0.25, '#3c4148', 0.9, 3, z);
      k.box(3, 0.14, 0.35, '#b7bcc2', 2.5, 0.45, z);
    }
    if (robot) {
      k.box(0.5, 1.5, 0.5, '#15181b', -1.6, 3.3, 0);
      k.tube(0.42, 0.4, '#15181b', -1.6, 4.2, 0, {}, 12);
    } else {
      for (const [x, z] of [
        [-2.4, -1],
        [-2.4, 1],
        [0.3, -1],
        [0.3, 1],
      ])
        k.box(0.15, 3, 0.15, '#2c3036', x, 3.6, z);
      k.box(3, 0.16, 2.3, '#2c3036', -1.05, 5.1, 0);
      person(k, -1.2, 0, COLORS.vest, 1.2);
    }
    return k.geometry();
  });
const liftGlow = once(() => new Kit().tube(0.44, 0.15, '#fff', -1.6, 4.25, 0, {}, 12).geometry());
export function makeLift(robot) {
  const g = new THREE.Group();
  g.add(mesh(lift(robot ? 'robot' : 'driver'), paint));
  if (robot) g.add(mesh(liftGlow(), sensorGlow, false));
  const load = mesh(palletGeo(), paint);
  load.position.set(2.7, 0.55, 0);
  g.add(load);
  g.userData.load = load;
  return g;
}

const cartGeo = once(() =>
  new Kit().soft(3.3, 0.8, 2.7, 0.25, '#dfe3e7', 0, 0.75, 0).box(3.34, 0.2, 2.74, COLORS.robot, 0, 0.62, 0).geometry(),
);
export function makeCart() {
  const g = new THREE.Group();
  g.add(mesh(cartGeo(), paint));
  const load = mesh(palletGeo(), paint);
  load.position.set(0, 1.15, 0);
  g.add(load);
  g.userData.load = load;
  return g;
}

const palletGeo = once(() =>
  new Kit()
    .box(2.7, 0.35, 2.4, COLORS.wood, 0, 0.18, 0)
    .box(2.45, 2.3, 2.2, COLORS.carton, 0, 1.5, 0)
    .box(2.47, 0.08, 2.22, '#a98253', 0, 1.1, 0)
    .box(2.47, 0.08, 2.22, '#a98253', 0, 1.9, 0)
    .geometry(),
);
export const palletGeometry = palletGeo;
// Loose freight: a belt from the trailer with two people, or a robot arm on a wheeled base.
const belt = k => {
  k.box(15, 0.35, 1.9, '#33383f', 3, 1.9, 0);
  for (const x of [-3, 3, 9]) for (const z of [-0.7, 0.7]) k.box(0.25, 1.8, 0.25, '#7d838b', x, 0.95, z);
  for (let i = 0; i < 6; i++)
    k.box(1.2, 1, 1.2, i % 2 ? '#bd9260' : COLORS.carton, -3.4 + i * 2.5, 2.6, ((i % 3) - 1) * 0.2);
  return k;
};

const looseTeam = once(() => {
  const k = belt(new Kit());
  person(k, -5.6, 1.4);
  person(k, 9, 2.4, '#ff9b2e');
  return k.geometry();
});

const looseRobot = once(() => {
  const k = belt(new Kit());
  k.soft(3.6, 1.5, 3.2, 0.3, '#f4f6f7', -7, 1.1, 0);
  k.tube(0.55, 4.4, COLORS.robot, -7.4, 3.6, 0, {}, 14);
  k.soft(4.6, 0.9, 0.9, 0.25, '#f4f6f7', -9, 5.6, 0);
  k.tube(0.5, 1.5, COLORS.robot, -11, 5.1, 0, {}, 12);
  k.soft(0.4, 1.7, 1.7, 0.12, COLORS.dark, -11.4, 4.4, 0);
  return k.geometry();
});

export function makeLoose(robot) {
  const g = new THREE.Group();
  g.add(mesh(robot ? looseRobot() : looseTeam(), paint));
  return g;
}

// Sorting and van loading.
const bot = once(() =>
  new Kit().soft(1.7, 0.55, 1.7, 0.2, '#f1f4f5', 0, 0.45, 0).box(1.72, 0.14, 1.72, COLORS.robot, 0, 0.36, 0).geometry(),
);
export const botGeometry = bot;
export const parcelGeometry = once(() => new Kit().box(1.15, 0.95, 1.15, '#fff', 0, 0.48, 0).geometry());
const worker = once(() => {
  const k = person(new Kit(), 0, 0, '#ff9b2e');
  k.box(1.9, 0.2, 1.4, '#7d838b', 1.9, 0.5, 0);
  k.box(0.12, 2, 1.3, '#7d838b', 0.95, 1.4, 0);
  return k.box(1.5, 1.5, 1.2, COLORS.carton, 1.9, 1.35, 0).geometry();
});

const mule = once(() =>
  new Kit()
    .soft(2.4, 0.7, 1.9, 0.2, '#dfe3e7', 0, 0.65, 0)
    .box(2.44, 0.18, 1.94, COLORS.robot, 0, 0.5, 0)
    .box(2, 1.6, 1.6, COLORS.carton, 0, 1.8, 0)
    .geometry(),
);
export function makeLoader(robot) {
  const g = new THREE.Group();
  g.add(mesh(robot ? mule() : worker(), paint));
  return g;
}

export const personGeometry = vest => person(new Kit(), 0, 0, vest).geometry();
