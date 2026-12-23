// Draws the traffic map on the ground, with a post where a vehicle stopped for a person or waited for a clear path.
import * as THREE from 'three';
import { GRID } from '../traffic.js';
import { X, Z } from './terrain.js';

// green, yellow, orange, red
const RAMP = [
  [0, 47, 240, 176, 0],
  [0.12, 47, 240, 176, 120],
  [0.4, 255, 214, 64, 190],
  [0.7, 255, 128, 40, 215],
  [1, 255, 52, 72, 235],
];
export const RED = 18; // minutes on one spot that count as full red
const color = v => {
  let i = 1;
  while (i < RAMP.length - 1 && RAMP[i][0] < v) i++;
  const a = RAMP[i - 1],
    b = RAMP[i],
    k = Math.min(1, (v - a[0]) / (b[0] - a[0]));
  return [1, 2, 3, 4].map(n => a[n] + (b[n] - a[n]) * k);
};

const TABLE = Uint8Array.from(Array.from({ length: 256 }, (_, i) => color(i / 255)).flat());

export function makeHeat(scene, layer) {
  const data = new Uint8Array(GRID.w * GRID.h * 4),
    map = new THREE.DataTexture(data, GRID.w, GRID.h);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  const W = GRID.w * GRID.cell,
    H = GRID.h * GRID.cell,
    sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }),
    );
  sheet.rotation.x = Math.PI / 2;
  sheet.material.side = THREE.DoubleSide;
  sheet.position.set(X(GRID.x0 + W / 2 - 1), 0.28, Z(GRID.y0 + H / 2 - 1));
  sheet.renderOrder = 3;
  sheet.layers.set(layer);
  const post = c => {
      const m = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.9, 0.9, 1, 12).translate(0, 0.5, 0),
        new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85 }),
        240,
      );
      m.frustumCulled = false;
      m.layers.set(layer);
      m.count = 0;
      return m;
    },
    stops = post('#ff5a6a'),
    waits = post('#ffc93c'),
    all = [sheet, stops, waits];
  for (const m of all) {
    m.visible = false;
    scene.add(m);
  }
  const o = new THREE.Object3D(),
    stand = (mesh, list, high) => {
      mesh.count = Math.min(240, list.length);
      list.slice(-240).forEach((p, i) => {
        o.position.set(X(p.x), 0.3, Z(p.y));
        o.scale.set(1, high(p), 1);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
  let drawn = -1e9;
  return {
    show(on) {
      for (const m of all) m.visible = on;
      drawn = -1e9;
    },
    draw(traffic, now) {
      if (now - drawn < 200) return;
      drawn = now;
      const { heat } = traffic;
      for (let i = 0; i < heat.length; i++) {
        const k = Math.min(255, Math.round((heat[i] / RED) * 255)) * 4;
        data[i * 4] = TABLE[k];
        data[i * 4 + 1] = TABLE[k + 1];
        data[i * 4 + 2] = TABLE[k + 2];
        data[i * 4 + 3] = TABLE[k + 3];
      }
      map.needsUpdate = true;
      stand(stops, traffic.stops, p => 4 + p.min * 16);
      stand(waits, traffic.waits, p => 1.5 + p.min * 5);
    },
  };
}
