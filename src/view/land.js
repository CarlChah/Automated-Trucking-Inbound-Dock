// The country around the site: fields, woods, hills, a freeway with traffic, neighbours and the sky. It never changes with the settings.
import * as THREE from 'three';
import { SITE, VAN } from '../site.js';
import { LAYER } from './lidar.js';
import { COLORS, Kit, glass, lampFront, lampRear, paint } from './models.js';
import { snowOnGround, snowed } from './snow.js';
import { NOISE, X, Z, clouds } from './terrain.js';

// each lane: where, direction, speed in units a second
const FREEWAY = {
  y0: -262,
  y1: -196,
  lanes: [
    [-205, -1, 30],
    [-216, -1, 37],
    [-242, 1, 39],
    [-253, 1, 31],
  ],
  from: -1500,
  to: 1900,
};
// Slow changes of tone over a large surface, so a repeated texture does not show.
// snow: the most snow that can lie on it. tracks: wheels keep their lanes open.
export function weathered(material, size, amount, { tint = [1, 1, 1], snow = 0.5, tracks = false } = {}) {
  const white = snowOnGround(snow, tracks);
  material.onBeforeCompile = shader => {
    white.use(shader);
    shader.uniforms.cloudMap = clouds;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 onLand;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nonLand = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 onLand;\n${white.head}\n${NOISE}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>\nfloat wear = cloud2(onLand / ${size.toFixed(1)}); diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(${tint.map(v => v.toFixed(2)).join()}), vec3(1.0), wear), 1.0) * (1.0 + (wear - 0.5) * ${amount.toFixed(2)});\n${white.body}`,
      );
  };
  material.customProgramCacheKey = () => `wear${size}${amount}${tint}${snow}${tracks}`;
  return material;
}

export function makeSky() {
  const u = {
    cloudMap: clouds,
    top: { value: new THREE.Color() },
    low: { value: new THREE.Color() },
    sun: { value: new THREE.Vector3(0, 1, 0) },
    glow: { value: new THREE.Color() },
    time: { value: 0 },
    cover: { value: 0.45 },
    night: { value: 0 },
  };
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: u,
      vertexShader:
        'varying vec3 dir; void main(){ dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top, low, sun, glow; uniform float time, cover, night; varying vec3 dir; ${NOISE}
      void main(){ vec3 d = normalize(dir); float h = max(d.y, 0.0), near = max(dot(d, normalize(sun)), 0.0); vec3 c = mix(low, top, smoothstep(0.0, 0.5, h));
        c += glow * (pow(near, 6.0) * 0.10 + pow(near, 60.0) * 0.22) * (1.0 - night); c = mix(c, vec3(1.0, 0.97, 0.9) * 1.6, smoothstep(0.9994, 0.9997, near) * (1.0 - night) * (1.0 - cover * 0.6));
        vec2 p = d.xz / (h + 0.16) * 1.5 + vec2(time * 0.004, 0.0); float v = smoothstep(1.0 - cover, 1.32 - cover, cloud2(p)) * smoothstep(0.015, 0.2, h); vec3 lit = mix(mix(low, vec3(1.0), 0.55), c * 1.5 + 0.02, night); c = mix(c, lit * (0.93 + 0.12 * cloud2(p * 1.7 + 4.0)), v * mix(0.8, 0.35, night));
        float s = hash2(floor(d.xz / (h + 0.3) * 240.0)); c += night * (1.0 - v) * step(0.9975, s) * smoothstep(0.03, 0.3, h) * fract(s * 7919.0) * 0.8;
        gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}`,
    }),
  );
  m.layers.set(LAYER.effects);
  m.frustumCulled = false;
  m.renderOrder = 2; // only where nothing else is
  return m;
}

/* ---------- trees ---------- */
function lumpy(geo, by, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      n = 1 + (by * (Math.sin(x * 5.1 + seed) * Math.sin(y * 4.3 + seed * 2) + Math.sin(z * 4.7 - seed))) / 2;
    p.setXYZ(i, x * n, y * n, z * n);
  }
  geo.computeVertexNormals();
  return rounder(geo, 0.72);
}

// Turns the surface away from the middle, so a crown of leaves looks soft and not cut from stone.
function rounder(geo, by) {
  const p = geo.attributes.position,
    n = geo.attributes.normal,
    out = new THREE.Vector3(),
    face = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    out.fromBufferAttribute(p, i).normalize();
    face.fromBufferAttribute(n, i).lerp(out, by).normalize();
    n.setXYZ(i, face.x, face.y, face.z);
  }
  return geo;
}

// darker underneath
function shaded(geo, low, high) {
  const p = geo.attributes.position,
    c = geo.attributes.color;
  let a = Infinity,
    b = -Infinity;
  for (let i = 0; i < p.count; i++) {
    a = Math.min(a, p.getY(i));
    b = Math.max(b, p.getY(i));
  }
  for (let i = 0; i < p.count; i++) {
    const k = low + ((high - low) * (p.getY(i) - a)) / (b - a);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return geo;
}
const broad = () => {
  const k = new Kit();
  for (const [x, y, z, r, s] of [
    [0, 9, 0, 4.4, 1],
    [2.3, 12, 1, 3.2, 2],
    [-2.2, 11.3, -1.2, 3.3, 3],
    [0.4, 14.2, -0.6, 2.7, 4],
  ])
    k.add(lumpy(new THREE.IcosahedronGeometry(r, 1), 0.22, s), '#ffffff', x, y, z);
  return shaded(k.geometry(), 0.5, 1.12);
};

const fir = () => {
  const k = new Kit();
  for (const [y, r, h] of [
    [6, 4.3, 7],
    [10, 3.4, 6.4],
    [14, 2.4, 6],
  ])
    k.add(new THREE.ConeGeometry(r, h, 9), '#ffffff', 0, y, 0, { y });
  return shaded(k.geometry(), 0.45, 1.1);
};

export function buildLand(scene) {
  const root = new THREE.Group();
  let seed = 11;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    add = (geo, mat, shadow) => {
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      m.castShadow = !!shadow;
      root.add(m);
      return m;
    };
  const flat = (x0, y0, x1, y1, mat, h) => {
    const m = add(new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateX(-Math.PI / 2), mat);
    m.position.set(X((x0 + x1) / 2), h, Z((y0 + y1) / 2));
    m.renderOrder = 1 - h; // see `flat` in grounds.js
    return m;
  };

  /* the freeway */
  const tar = weathered(new THREE.MeshStandardMaterial({ color: '#5a5f66', roughness: 0.95 }), 60, 0.35, { snow: 0.2 }),
    white = new THREE.MeshStandardMaterial({ color: '#dfe1e4', roughness: 0.9 }),
    { y0, y1, from, to } = FREEWAY;
  flat(from, y0, to, -234 + 1, tar, 0.02);
  flat(from, -224, to, y1, tar, 0.02);
  const lines = new Kit(),
    line = (x, y, L, w = 0.6) =>
      lines.add(new THREE.PlaneGeometry(L, w).rotateX(-Math.PI / 2), '#fff', X(x), 0.08, Z(y));
  for (const y of [y0 + 3, -235, -223, y1 - 3]) line((from + to) / 2, y, to - from);
  for (let x = from; x < to; x += 26) for (const y of [-247.5, -210.5]) line(x, y, 10);
  add(lines.geometry(), white);
  const rail = new Kit();
  rail.box(to - from, 2.4, 0.9, '#b9bec4', X((from + to) / 2), 1.2, Z(-229));
  for (const y of [y0 - 1, y1 + 1]) {
    rail.box(to - from, 0.9, 0.3, '#aab0b7', X((from + to) / 2), 1.9, Z(y));
    for (let x = from; x < to; x += 16) rail.box(0.4, 2, 0.4, '#8d939a', X(x), 1, Z(y));
  }
  add(rail.geometry(), paint, true);

  /* neighbours: plain sheds like the one in the middle */
  const shed = new Kit(),
    lit = new Kit();
  for (const [x, y, w, d, h, trim, face] of [
    [-420, 70, 210, 120, 13, '#345a86', 1],
    [660, 40, 230, 130, 14, '#7a4a3a', 1],
    [900, 190, 150, 90, 12, '#44615a', -1],
    [-660, 150, 170, 100, 12, '#5c5f66', 1],
    [40, -370, 260, 120, 14, '#3d6b5f', 1],
    [420, -390, 220, 110, 13, '#6b5a86', 1],
    [-300, -380, 180, 100, 12, '#7d6a3a', 1],
    [820, -360, 240, 120, 14, '#4a5563', 1],
  ]) {
    shed.box(w, h, d, '#d5d9dd', X(x), h / 2, Z(y));
    shed.box(w + 1.5, 1, d + 1.5, trim, X(x), h, Z(y));
    shed.box(w, 0.4, 34, '#7d838b', X(x), 0, Z(y + face * (d / 2 + 17)));
    for (let i = 0; i < 4; i++)
      shed.box(8, 2.6, 6, '#a6acb3', X(x - w * 0.36 + i * w * 0.24), h + 1.6, Z(y + (i % 2 ? 14 : -18)));
    for (let i = 14; i < w - 10; i += 17) {
      shed.box(8, 8, 0.6, '#6c737b', X(x - w / 2 + i), 5, Z(y + face * (d / 2 + 0.2)));
      if (R() < 0.55) {
        shed.box(5.7, 6.4, 27, '#eceef0', X(x - w / 2 + i), 5.9, Z(y + face * (d / 2 + 15)));
        shed.box(5, 1.6, 20, '#25282d', X(x - w / 2 + i), 1.4, Z(y + face * (d / 2 + 17)));
      }
    }
    lit.box(20, 2.2, 0.4, '#fff', X(x + w * 0.3), h - 3.4, Z(y + face * (d / 2 + 0.5)));
  }
  add(shed.geometry(), snowed(paint.clone()), true);

  /* hills on the horizon */
  // the roads run through gaps
  const pass = z => {
    let k = 1;
    for (const [y, w] of [
      [288, 95],
      [-229, 110],
      [VAN.street, 80],
    ])
      k *= 1 - Math.exp(-(((z - Z(y)) / w) ** 4));
    return k;
  };
  const ridge = (radius, high, color, phase) => {
    const n = 240,
      p = [],
      idx = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2,
        r = radius * (1 + 0.06 * Math.sin(a * 5 + phase)),
        h =
          high * (0.45 + 0.3 * Math.sin(a * 7 + phase) + 0.18 * Math.sin(a * 17 + phase * 2) + 0.07 * Math.sin(a * 41));
      p.push(
        Math.cos(a) * r,
        -4,
        Math.sin(a) * r,
        Math.cos(a) * r * 1.1,
        -3 + (Math.max(6, h) + 3) * pass(Math.sin(a) * r * 1.1),
        Math.sin(a) * r * 1.1,
      );
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(
      g,
      snowed(new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide }), 0.6),
    );
    root.add(m);
  };
  ridge(1050, 78, '#5b7258', 0.6);
  ridge(1280, 150, '#5f7480', 2.3);

  /* woods, thicker away from the site */
  const clear = (x, y) =>
    (x > -120 && x < 460 && y > -128 && y < 206) ||
    (x > -30 && x < 460 && y > 200 && y < 275) ||
    (y > 262 && y < 322) ||
    (y > -124 && y < -66) ||
    (y > FREEWAY.y0 - 16 && y < FREEWAY.y1 + 14) ||
    (Math.abs(x + 420) < 130 && Math.abs(y - 80) < 110) ||
    (Math.abs(x - 660) < 140 && Math.abs(y - 50) < 120) ||
    (Math.abs(x - 900) < 95 && Math.abs(y - 175) < 90) ||
    (Math.abs(x + 660) < 105 && Math.abs(y - 160) < 95) ||
    (y < -290 &&
      y > -470 &&
      ((x > -400 && x < -200) || (x > -100 && x < 180) || (x > 300 && x < 540) || (x > 690 && x < 950)));
  const wood = (x, y) => Math.sin(x * 0.011 + 2) + Math.sin(y * 0.013 - 1) + Math.sin((x + y) * 0.007),
    trees = [[], []];
  for (let i = 0; i < 9000 && trees[0].length + trees[1].length < 760; i++) {
    const x = -850 + R() * 2150,
      y = -620 + R() * 1300,
      w = wood(x, y);
    if (clear(x, y) || R() > (w > 0.5 ? 1 : 0.07)) continue;
    trees[R() < 0.42 + w * 0.12 ? 1 : 0].push([x, y, 0.85 + R() * 0.75, R()]);
  }
  const trunk = new THREE.CylinderGeometry(0.45, 0.75, 8, 6).translate(0, 3.6, 0),
    leaves = snowed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0.8),
    bark = new THREE.MeshStandardMaterial({ color: '#5a4938', roughness: 1 }),
    M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0),
    c = new THREE.Color(),
    all = [...trees[0], ...trees[1]],
    stems = new THREE.InstancedMesh(trunk, bark, all.length);
  [broad(), fir()].forEach((geo, k) => {
    const m = new THREE.InstancedMesh(geo, leaves, trees[k].length);
    trees[k].forEach(([x, y, s, r], i) => {
      m.setMatrixAt(
        i,
        M.compose(
          new THREE.Vector3(X(x), 0, Z(y)),
          Q.setFromAxisAngle(up, r * 6.3),
          new THREE.Vector3(s, s * (0.9 + r * 0.25), s),
        ),
      );
      m.setColorAt(
        i,
        k
          ? c.setHSL(0.36 - r * 0.05, 0.3, 0.24 + r * 0.06)
          : c.setHSL(0.21 + r * 0.09, 0.34 + r * 0.1, 0.33 + r * 0.09),
      );
    });
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  });
  all.forEach(([x, y, s], i) => stems.setMatrixAt(i, M.makeScale(s, s, s).setPosition(X(x), 0, Z(y))));
  stems.castShadow = true;
  root.add(stems);
  root.traverse(o => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });

  /* traffic on the freeway */
  const car = new Kit(),
    carGlass = new Kit(),
    front = new Kit(),
    rear = new Kit();
  car.soft(9.8, 1.8, 4.1, 0.6, '#fff', 0, 1.6, 0);
  car.soft(5, 1.4, 3.6, 0.6, '#fff', -0.5, 3, 0);
  for (const x of [-3, 3]) for (const z of [-1.75, 1.75]) car.wheel(x, z, 0.75, 0.5);
  carGlass.soft(5.3, 0.85, 3.7, 0.3, '#000', -0.5, 2.95, 0);
  for (const z of [-1.5, 1.5]) {
    front.box(0.2, 0.4, 0.8, '#fff', 4.9, 1.8, z);
    rear.box(0.2, 0.4, 0.8, '#f00', -4.9, 1.9, z);
  }
  const rig = new Kit(),
    rigFront = new Kit(),
    rigRear = new Kit();
  rig.box(33, 6.6, 5.7, '#fff', -7, 6.1, 0);
  rig.box(33, 0.5, 2, COLORS.dark, -7, 2.2, 0);
  rig.profile(
    [
      [13.2, 1.4],
      [20, 1.4],
      [20, 4.2],
      [16.6, 5.3],
      [15.2, 8.3],
      [11, 8.8],
      [11, 1.8],
    ],
    5.4,
    '#c8ccd1',
  );
  for (const z of [-2.2, 2.2]) for (const x of [-20, -17.3, 9.6, 12, 18]) rig.wheel(x, z, 1.05, 1.1);
  rigFront.box(0.2, 0.6, 4.6, '#fff', 20.05, 2.6, 0);
  rigRear.box(0.2, 0.4, 4.6, '#f00', -23.6, 2.4, 0);
  const sets = [
    [
      car,
      carGlass,
      front,
      rear,
      40,
      ['#b9bfc6', '#4b5561', '#8c2f2b', '#2d4f78', '#e4e6e8', '#2a2f36', '#6c7a5e', '#c9a13b'],
    ],
    [rig, null, rigFront, rigRear, 16, ['#f1f3f5', '#dfe6ee', '#cbd8e6', '#e6dccb', '#b8c9bd']],
  ].map(([body, win, f, r, n, tones]) => {
    const mats = [
      [body, paint],
      [win, glass],
      [f, lampFront],
      [r, lampRear],
    ]
      .filter(q => q[0])
      .map(([k, mat]) => {
        const m = new THREE.InstancedMesh(k.geometry(), mat, n);
        m.frustumCulled = false;
        if (mat === paint) m.castShadow = true;
        root.add(m);
        return m;
      });
    for (let i = 0; i < n; i++) mats[0].setColorAt(i, c.set(tones[Math.floor(R() * tones.length)]));
    return mats;
  });
  const lanes = FREEWAY.lanes.map(([y, way, v], k) => {
    const rigs = k === 0 || k === 3 ? 8 : 0,
      cars = rigs ? 7 : 13,
      order = [...Array(rigs).fill(1), ...Array(cars).fill(0)].sort(() => R() - 0.5),
      gap = (to - from) / order.length;
    return { y, way, v, list: order.map((kind, i) => ({ kind, at: (i + (R() - 0.5) * 0.45) * gap })) };
  });
  scene.add(root);
  const turn = new THREE.Matrix4();
  return {
    move(seconds) {
      const n = [0, 0],
        span = to - from;
      for (const l of lanes)
        for (const v of l.list) {
          const s = (v.at + l.v * seconds) % span,
            x = l.way > 0 ? from + s : to - s;
          turn.makeRotationY(l.way > 0 ? 0 : Math.PI).setPosition(X(x), 0, Z(l.y));
          for (const m of sets[v.kind]) m.setMatrixAt(n[v.kind], turn);
          n[v.kind]++;
        }
      sets.forEach((g, k) =>
        g.forEach(m => {
          m.count = n[k];
          m.instanceMatrix.needsUpdate = true;
        }),
      );
    },
  };
}

// The public roads are driven faster than the yard. This stretches the way a truck or van covers there; on site it changes nothing.
const stretch = d => (d <= 0 ? 0 : d < 320 ? (d * d) / 90 : 1138 + (d - 320) * 7.1); // up to about 55 mph
export const outOfSight = p => Math.abs(X(p.x)) > 930; // behind the hills
export function onRoad(u, p) {
  const by = !u.van
    ? u.st === 'leaving' && p.y > SITE.roadOut - 4
      ? Math.sign(p.x - SITE.gateOut) * stretch(Math.abs(p.x - SITE.gateOut) - 40)
      : 0
    : p.y > VAN.street + 4
      ? 0
      : p.x > VAN.outX
        ? stretch(p.x - VAN.outX - 20)
        : -stretch(VAN.inX - p.x - 20);
  return by ? { ...p, x: p.x + by, cab: p.cab && { ...p.cab, x: p.cab.x + by }, fast: true } : p;
}
