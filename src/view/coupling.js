// What connects a trailer to its tractor: the air and power lines behind every cab, and the robot arm that handles them
// when nobody is in it. Everything is in units of the site, measured from the coupling: ahead, up, to the side.
import * as THREE from 'three';
import { CAB_BACK, COLORS, Kit, TRAILER, paint, sensorGlow } from './models.js';
import { X, Z } from './terrain.js';

const SEGMENTS = 6, // of each line
  MOST = 720,
  ARMS = 48,
  UPPER = 2.05,
  FORE = 1.95;
const SPOTS = {
  truck: { base: [CAB_BACK - 0.85, 2.3, 1.75], port: [CAB_BACK - 0.12, 4.7, -0.9] },
  yard: { base: [3.05, 2.3, 1.2], port: [4.0, 3.9, -0.9] },
};
const PANEL = [TRAILER.FRONT + 0.12, 3.65, -0.5]; // on the front wall of the trailer, measured from its middle

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
  ease = k => k * k * (3 - 2 * k),
  mix = (a, b, k) => a + (b - a) * k;

// Where the hand of the arm is at share k of the job: [share, where]. It takes the lines from the cab to the trailer, or puts them back.
const HOOK = [
    [0, 'rest'],
    [0.16, 'port'],
    [0.24, 'port'],
    [0.5, 'panel'],
    [0.72, 'panel'],
    [0.95, 'rest'],
  ],
  UNHOOK = [
    [0, 'rest'],
    [0.25, 'panel'],
    [0.45, 'panel'],
    [0.7, 'port'],
    [0.78, 'port'],
    [0.95, 'rest'],
  ];

export function makeCoupling(scene) {
  const AHEAD = new THREE.Vector3(1, 0, 0),
    UP = new THREE.Vector3(0, 1, 0),
    [a, b, c, d, e] = Array.from({ length: 5 }, () => new THREE.Vector3()),
    turn = new THREE.Quaternion(),
    size = new THREE.Vector3(1, 1, 1),
    m = new THREE.Matrix4(),
    tint = new THREE.Color();
  const many = (geo, material, count, shadow) => {
    const x = new THREE.InstancedMesh(geo, material, count);
    x.castShadow = shadow;
    x.frustumCulled = false;
    x.count = 0;
    scene.add(x);
    return x;
  };
  const along = new THREE.CylinderGeometry(0.075, 0.075, 1, 6, 1, true).rotateZ(-Math.PI / 2).translate(0.5, 0, 0),
    lines = many(along, new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.6 }), MOST, false);
  lines.setColorAt(0, tint.set('#fff'));
  const link = (len, r) =>
    new Kit()
      .tube(r, len, '#eef1f3', len / 2, 0, 0, { z: Math.PI / 2 }, 12)
      .tube(r * 1.5, r * 3.1, COLORS.dark, 0, 0, 0, { x: Math.PI / 2 }, 14)
      .geometry();
  const parts = {
    foot: many(
      new Kit()
        .tube(0.42, 0.5, COLORS.dark, 0, -0.2, 0, {}, 16)
        .tube(0.32, 0.5, '#eef1f3', 0, 0.1, 0, {}, 16)
        .geometry(),
      paint,
      ARMS,
      true,
    ),
    upper: many(link(UPPER, 0.2), paint, ARMS, true),
    fore: many(link(FORE, 0.16), paint, ARMS, true),
    hand: many(
      new Kit()
        .box(0.34, 0.34, 0.8, COLORS.dark, 0.05, 0, 0)
        .box(0.3, 0.12, 0.14, '#c9cdd2', 0.3, 0, -0.3)
        .box(0.3, 0.12, 0.14, '#c9cdd2', 0.3, 0, 0.3)
        .geometry(),
      paint,
      ARMS,
      true,
    ),
    light: many(new THREE.TorusGeometry(0.25, 0.07, 8, 18).rotateY(Math.PI / 2), sensorGlow, ARMS, false),
  };
  let n = 0,
    arms = 0;

  const world = (out, p, [x, y, z]) => {
    const cos = Math.cos(p.h),
      sin = Math.sin(p.h);
    return out.set(X(p.x + cos * x - sin * z), y, Z(p.y + sin * x + cos * z));
  };
  const set = (mesh, i, at, dir, len = 1) => {
    turn.setFromUnitVectors(AHEAD, dir);
    mesh.setMatrixAt(i, m.compose(at, turn, size.set(len, 1, 1)));
  };

  // two lines from the cab to `end`, hanging a little
  function hang(from, end, dir) {
    for (const [color, side] of [
      ['#d2362b', -0.24],
      ['#2f7df6', 0.24],
    ]) {
      if (n + SEGMENTS > MOST) return;
      tint.set(color);
      let px, py, pz;
      for (let i = 0; i <= SEGMENTS; i++) {
        const k = i / SEGMENTS,
          x = mix(from.x, end.x, k) + dir.x * side,
          y = mix(from.y, end.y, k) - Math.sin(Math.PI * k) * 0.75,
          z = mix(from.z, end.z, k) + dir.z * side;
        if (i) {
          c.set(px, py, pz);
          d.set(x - px, y - py, z - pz);
          const len = d.length() || 1e-3;
          set(lines, n, c, d.divideScalar(len), len);
          lines.setColorAt(n++, tint);
        }
        [px, py, pz] = [x, y, z];
      }
    }
  }

  const where = (out, name, cab, box, spot) =>
    name === 'panel'
      ? world(out, box, PANEL)
      : world(out, cab, name === 'port' ? spot.port : [spot.base[0] - 0.1, 3.0, spot.base[2] - 1.75]);
  const hand = new THREE.Vector3(),
    shoulder = new THREE.Vector3(),
    side = new THREE.Vector3(),
    port = new THREE.Vector3();

  return {
    start() {
      n = arms = 0;
    },

    // cab and box: where they stand. joined: are they connected? job: { t0, t1, by, on } while somebody or something works on it.
    add(kind, cab, box, { joined, job, arm }, t) {
      const spot = SPOTS[kind],
        k = job?.t1 != null ? clamp((t - job.t0) / (job.t1 - job.t0), 0, 1) : 0,
        plan = job?.on ? HOOK : UNHOOK,
        works = !!job && job.by === 'arm';
      side.set(-Math.sin(cab.h), 0, Math.cos(cab.h));
      world(port, cab, spot.port);
      if (arm && arms < ARMS) {
        // the hand first, then the two links that reach it
        let i = 0;
        while (works && i < plan.length - 2 && k >= plan[i + 1][0]) i++;
        const [k0, from] = plan[i],
          [k1, to] = plan[i + 1];
        if (works) {
          where(a, from, cab, box, spot);
          where(b, to, cab, box, spot);
          const f = ease(clamp((k - k0) / (k1 - k0), 0, 1));
          hand.lerpVectors(a, b, f);
          if (from !== to) hand.y += Math.sin(Math.PI * f) * 0.35;
        } else where(hand, 'rest', cab, box, spot);
        world(shoulder, cab, spot.base);
        d.subVectors(hand, shoulder);
        const far = clamp(d.length(), 0.5, UPPER + FORE - 0.02);
        d.normalize();
        e.copy(UP).addScaledVector(d, -UP.dot(d)).normalize();
        const bend = Math.acos(clamp((UPPER ** 2 + far ** 2 - FORE ** 2) / (2 * UPPER * far), -1, 1));
        a.copy(d).multiplyScalar(Math.cos(bend)).addScaledVector(e, Math.sin(bend)); // along the upper link
        b.copy(shoulder).addScaledVector(a, UPPER); // the elbow
        e.copy(shoulder).addScaledVector(d, far).sub(b).normalize(); // along the lower one
        parts.foot.setMatrixAt(arms, m.makeTranslation(shoulder.x, shoulder.y, shoulder.z));
        set(parts.upper, arms, shoulder, a);
        set(parts.fore, arms, b, e);
        c.copy(b).addScaledVector(e, FORE);
        set(parts.hand, arms, c, e);
        c.addScaledVector(e, -0.3);
        set(parts.light, arms, c, e);
        arms++;
      }
      // the lines: on the trailer, or in the hand of the arm on their way
      if (!box) return;
      const [grab, let_] = job?.on ? [0.24, 0.6] : [0.42, 0.72];
      if (works && k >= grab && k < let_) hang(port, hand, side);
      else if (job ? (job.on ? k >= let_ : k < grab) : joined) hang(port, world(a, box, PANEL), side);
    },

    finish() {
      lines.count = n;
      lines.instanceMatrix.needsUpdate = true;
      lines.instanceColor.needsUpdate = true;
      for (const x of Object.values(parts)) {
        x.count = arms;
        x.instanceMatrix.needsUpdate = true;
      }
    },

    meshes: [lines, ...Object.values(parts)],
  };
}
