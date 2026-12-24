// Light that comes from all around: the sky mirrored in paint and glass, and the soft dark under things that stand on the ground.
import * as THREE from 'three';
import { X, Z } from './terrain.js';

const EVERY = 12, // minutes of the day before the mirrored sky is drawn again
  REST = 1500, // ms between two drawings, for a day that runs fast
  FACE = 64; // pixels along each side of the mirrored sky

// three.js draws at least 256 pixels a side here and a new texture each time, which holds up the picture for longer than a whole
// frame. A sky is soft enough for a sixteenth of that, and one texture kept for good means no material has to be looked at again.
class SkyMirror extends THREE.PMREMGenerator {
  _setSize() {
    this._cubeSize = FACE;
  }
  _allocateTarget() {
    return (this.kept ??= super._allocateTarget());
  }
}

// The sky as every shiny surface sees it. It is drawn again when the light has changed enough to notice.
export function skyLight(renderer, sky) {
  const pmrem = new SkyMirror(renderer),
    dome = new THREE.Scene(),
    above = new THREE.Mesh(sky.geometry, sky.material),
    below = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false }),
    );
  above.frustumCulled = below.frustumCulled = false;
  dome.add(above, below);
  let drawn = { t: Infinity, dull: 0, at: -Infinity };
  return (scene, t, dull) => {
    const now = performance.now(),
      moved = Math.abs(t - drawn.t) > EVERY || Math.abs(dull - drawn.dull) > 0.12;
    if (!moved || now - drawn.at < REST) return;
    below.material.color.copy(sky.material.uniforms.low.value).multiplyScalar(0.42);
    scene.environment = pmrem.fromScene(dome, 0.02, 1, 4000).texture;
    drawn = { t, dull, at: now };
  };
}

// The soft dark under vehicles, one flat piece each.
export function groundShade(layer) {
  const W = 128,
    H = 64,
    data = new Uint8Array(W * H * 4),
    edge = (i, n, soft) => {
      const v = Math.min(1, Math.min(i + 0.5, n - i - 0.5) / soft);
      return v * v * (3 - 2 * v);
    };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) data[(y * W + x) * 4 + 3] = 255 * edge(x, W, 20) * edge(y, H, 24);
  const map = new THREE.DataTexture(data, W, H);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.62, depthWrite: false }),
      160,
    ),
    dummy = new THREE.Object3D();
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.layers.set(layer);
  mesh.count = 0;
  return {
    mesh,
    clear() {
      mesh.count = 0;
    },
    // from `back` to `front` along the heading of p, in site units
    under(p, back, front, wide) {
      if (mesh.count >= 160) return;
      const mid = (back + front) / 2;
      dummy.position.set(X(p.x + Math.cos(p.h) * mid), 0.1, Z(p.y + Math.sin(p.h) * mid));
      dummy.rotation.y = -p.h;
      dummy.scale.set(front - back + 5, 1, wide + 5);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++, dummy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// The soft dark along walls and under racks: [x0, y0, x1, y1, spread, strength] each, as one mesh.
export function edgeShade(list) {
  const at = [],
    tone = [],
    point = (x, y, a) => {
      at.push(X(x), 0, Z(y));
      tone.push(0, 0, 0, a);
    };
  const quad = (a, b, c, d) => [a, b, c, a, c, d].forEach(p => point(...p));
  for (const [x0, y0, x1, y1, w, k] of list) {
    const inner = [
        [x0, y0, k],
        [x0, y1, k],
        [x1, y1, k],
        [x1, y0, k],
      ],
      outer = [
        [x0 - w, y0 - w, 0],
        [x0 - w, y1 + w, 0],
        [x1 + w, y1 + w, 0],
        [x1 + w, y0 - w, 0],
      ];
    quad(...inner);
    for (let i = 0; i < 4; i++) quad(outer[i], outer[(i + 1) % 4], inner[(i + 1) % 4], inner[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tone, 4));
  return g;
}
