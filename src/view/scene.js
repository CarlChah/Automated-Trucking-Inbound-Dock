// The live 3D dock. Everything on screen is worked out from the simulation and its clock, so the view can jump
// to any moment and always shows the same thing.
import * as THREE from 'three';
import { Traffic } from '../traffic.js';
import { makeHeat } from './heat.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SITE, queueSpot, roadLeft } from '../site.js';
import { groundShade, skyLight } from './ambient.js';
import { LAYER, Lidar } from './lidar.js';
import { buildLand, makeSky, onRoad, outOfSight } from './land.js';
import { LANE, SORT, buildGrounds, ground, laneWidth, nightLights } from './grounds.js';
import { WALK } from '../sim.js';
import { makeCoupling } from './coupling.js';
import {
  CAB_FRONT,
  COLORS,
  TRAILER,
  beam,
  guide,
  lampFront,
  botGeometry,
  lampRear,
  makeCart,
  makeLift,
  makeLoader,
  makeLoose,
  makeTractor,
  makeTrailer,
  makeVan,
  paint,
  palletGeometry,
  parcelGeometry,
  personGeometry,
  sensorGlow,
} from './models.js';
import { Picture } from './picture.js';
import { settled, snow as lying } from './snow.js';
import { X, Z } from './terrain.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
  mix = (a, b, t) => a + (b - a) * t,
  ease = t => t * t * (3 - 2 * t);
const smooth = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
const hash = n => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

// Camera places, in site units: what it looks at and where it stands.
export const VIEWS = {
  overview: { name: 'Overview', at: [190, 0, 96], from: [44, 178, 420] },
  doors: { name: 'Doors', at: [190, 2, 158], from: [150, 62, 268] },
  inside: { name: 'Inside', at: [186, 0, 122], from: [222, 74, 206] },
  yard: { name: 'Yard', at: [150, 0, 218], from: [40, 62, 320] },
  gate: { name: 'Gate', at: [358, 2, 236], from: [440, 46, 330] },
  vans: { name: 'Last mile', at: [128, 0, 2], from: [22, 66, -112] },
  sort: { name: 'Sorting', at: [186, 0, 40], from: [150, 46, -34] },
  plan: { name: 'Plan', at: [180, 0, 98], from: [180, 480, 99] },
};

// Sky, sun and ground light through the day: [hour, sky top, horizon, sun colour, sun strength, sky-light strength]
const SKY = [
  [0, '#070b16', '#111a2c', '#8fa8d8', 0.55, 0.4],
  [5, '#0b1224', '#22304a', '#8fa8d8', 0.55, 0.42],
  [6.3, '#3c5a86', '#e8a878', '#ffbd8c', 2.2, 0.5],
  [8, '#5f93cf', '#cfe0ee', '#ffdcb4', 3.7, 0.52],
  [12, '#4f8fd6', '#d7e6f2', '#fff0da', 4.1, 0.55],
  [17, '#5a8fcb', '#dfe2e2', '#ffd8ac', 3.7, 0.52],
  [19.2, '#35507f', '#ec9d68', '#ffb27e', 2.2, 0.5],
  [20.6, '#0f1930', '#2b3850', '#8fa8d8', 0.55, 0.42],
  [24, '#070b16', '#111a2c', '#8fa8d8', 0.55, 0.4],
].map(([h, top, low, sun, s, a]) => ({
  h,
  top: new THREE.Color(top),
  low: new THREE.Color(low),
  sun: new THREE.Color(sun),
  s,
  a,
}));

// The lamps indoors are off all day and reach no further than the building. Without this, three.js works out their light everywhere.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'RE_Direct( directLight', // the first of them belongs to lamps like these
  'if ( directLight.visible ) RE_Direct( directLight',
);

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.info.autoReset = false; // counted for a whole frame, not for its last step
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(36, 2, 2, 3200),
    controls = new OrbitControls(camera, canvas);
  Object.assign(controls, {
    enableDamping: true,
    dampingFactor: 0.08,
    maxPolarAngle: 1.5,
    minDistance: 25,
    maxDistance: 720,
    zoomSpeed: 0.8,
    zoomToCursor: true,
  });
  scene.fog = new THREE.Fog('#cfe0ee', 500, 1500);
  const sky = makeSky(),
    land = buildLand(scene),
    mirrorSky = skyLight(renderer, sky),
    shade = groundShade(LAYER.effects);
  const sun = new THREE.DirectionalLight('#fff', 3),
    hemi = new THREE.HemisphereLight('#dbe8ff', '#5b5a4c', 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 50, far: 950 });
  sun.shadow.bias = -0.0006;
  scene.add(sky, sun, sun.target, hemi, shade.mesh);
  camera.layers.enable(LAYER.effects);
  for (const l of [sun, hemi]) l.layers.enableAll();
  const indoor = [-60, 0, 60].map(x => {
    const l = new THREE.PointLight('#ffd9a0', 0, 120, 1.4);
    l.position.set(x - 29, 34, Z(98));
    scene.add(l);
    return l;
  });

  // Lamps and light lines glow. A slow graphics card draws the plain picture instead.
  const picture = new Picture(renderer, scene, camera);
  const one = new Uint8Array(4);
  let every = 1;
  renderer.shadowMap.autoUpdate = false;
  let site = null,
    cfg = null,
    colors = { av: COLORS.av, driver: COLORS.driver },
    showRoutes = true,
    frame = 0,
    roofOn = false;
  const units = new Map(); // key → { group, kind, used }
  const heat = makeHeat(scene, LAYER.effects);
  let traffic = null,
    cut = null; // the traffic map, when it is shown
  const lidar = new Lidar(scene);
  let own = null; // own: the vehicle whose sensors are shown
  const ribbons = [],
    rings = {},
    dummy = new THREE.Object3D(),
    tint = new THREE.Color();
  const pallets = new THREE.InstancedMesh(
    palletGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    900,
  );
  pallets.castShadow = pallets.receiveShadow = true;
  pallets.frustumCulled = false;
  scene.add(pallets);
  pallets.setColorAt(0, tint.set('#fff'));
  const bots = new THREE.InstancedMesh(botGeometry(), paint, 90),
    parcels = new THREE.InstancedMesh(
      parcelGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      900,
    ),
    PARCEL = ['#c79e6c', '#b98c58', '#d8b98d', '#e9ecef', '#a77b4a', '#8fb3cf'];
  for (const m of [bots, parcels]) {
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
  }
  parcels.setColorAt(0, tint.set('#fff'));
  const ringMesh = (color, r, w) => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(r - w, r, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    m.visible = false;
    m.renderOrder = 4;
    m.layers.set(LAYER.effects);
    scene.add(m);
    return m;
  };
  rings.selected = ringMesh('#ffffff', 21, 1.1);
  rings.hover = ringMesh('#ffffff', 21, 0.6);
  rings.hover.material.opacity = 0.45;

  /* ---------- weather ---------- */
  function flake() {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d'),
      r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, '#fff');
    r.addColorStop(0.5, 'rgba(255,255,255,.7)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }
  const DROPS = 2600,
    seeds = new Float32Array(DROPS * 3).map((_, i) => hash(i + 1));
  const rain = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3)),
    new THREE.LineBasicMaterial({ color: '#c6d6e6', transparent: true, opacity: 0.35 }),
  );
  const snow = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3)),
    new THREE.PointsMaterial({
      color: '#ffffff',
      size: 1.4,
      map: flake(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  for (const w of [rain, snow]) {
    w.layers.set(LAYER.effects);
    w.frustumCulled = false;
    w.visible = false;
    scene.add(w);
  }
  let bad = { rain: 0, snow: 0, fog: 0 };
  function weather(kind, now, dt) {
    for (const k of Object.keys(bad)) bad[k] = clamp(bad[k] + (kind === k ? dt : -dt) / 1.6, 0, 1);
    rain.visible = bad.rain > 0.02;
    snow.visible = bad.snow > 0.02;
    rain.material.opacity = bad.rain * 0.4;
    snow.material.opacity = bad.snow * 0.9;
    const box = [430, 130, 330],
      [cx, cz] = [controls.target.x, controls.target.z],
      s = now / 1000;
    if (rain.visible) {
      const p = rain.geometry.attributes.position;
      for (let i = 0; i < DROPS; i++) {
        const x = cx + (seeds[i * 3] - 0.5) * box[0],
          z = cz + (seeds[i * 3 + 2] - 0.5) * box[2],
          y = box[1] * (1 - ((seeds[i * 3 + 1] + s * 1.5) % 1));
        p.setXYZ(i * 2, x, y, z);
        p.setXYZ(i * 2 + 1, x + 0.4, y + 4.5, z);
      }
      p.needsUpdate = true;
    }
    if (snow.visible) {
      const p = snow.geometry.attributes.position;
      for (let i = 0; i < DROPS; i++) {
        const f = seeds[i * 3 + 1] + s * 0.16;
        p.setXYZ(
          i,
          cx + (seeds[i * 3] - 0.5) * box[0] + Math.sin(s + i) * 3,
          box[1] * (1 - (f % 1)),
          cz + (((seeds[i * 3 + 2] + s * 0.02) % 1) - 0.5) * box[2],
        );
      }
      p.needsUpdate = true;
    }
  }

  /* ---------- shadows ---------- */
  // Close up, the shadow map covers only what is near, so shadows get sharp. It moves in whole steps of its own grid, or edges would crawl.
  const AIM = new THREE.Vector3(-20, 0, -36),
    axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    ORIGIN = new THREE.Vector3(),
    toSun = new THREE.Vector3(),
    turnTo = new THREE.Matrix4();
  let covers = 0;
  function aimShadow(from) {
    const far = camera.position.distanceTo(controls.target),
      half = clamp(Math.round((far * 0.95) / 15) * 15, 120, 285),
      k = clamp((half - 120) / 165, 0, 1),
      at = controls.target.clone().setY(0).lerp(AIM, k);
    if (half !== covers) {
      covers = half;
      Object.assign(sun.shadow.camera, { left: -half, right: half, top: half * 0.85, bottom: -half * 0.85 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.normalBias = 0.2 + half / 900;
    }
    turnTo.lookAt(from, ORIGIN, THREE.Object3D.DEFAULT_UP).extractBasis(...axes);
    const step = (2 * half) / sun.shadow.mapSize.x;
    sun.target.position.set(0, 0, 0);
    axes.forEach((a, i) => {
      const v = at.dot(a);
      sun.target.position.addScaledVector(a, i < 2 ? Math.round(v / step) * step : v);
    });
    sun.position.copy(sun.target.position).add(from);
  }

  /* ---------- day and night ---------- */
  function light(t) {
    const h = (((t / 60) % 24) + 24) % 24;
    let i = 0;
    while (SKY[i + 1].h < h) i++;
    const a = SKY[i],
      b = SKY[i + 1],
      u = (h - a.h) / (b.h - a.h),
      dull = Math.max(bad.rain * 0.55, bad.snow * 0.5, bad.fog * 0.65),
      night = 1 - smooth(5.6, 7, h) + smooth(18.8, 20.2, h),
      grey = tint
        .set('#9aa3ad')
        .multiplyScalar(1 - night * 0.85)
        .clone();
    sky.material.uniforms.top.value.lerpColors(a.top, b.top, u).lerp(grey, dull);
    const low = sky.material.uniforms.low.value.lerpColors(a.low, b.low, u).lerp(grey, dull);
    scene.fog.color.copy(low);
    // Fog is as thick as it can be while whatever the camera looks at can still be made out, from close by and from far away.
    const off = clamp(camera.position.distanceTo(controls.target), 60, 620),
      damp = Math.max(bad.rain, bad.snow);
    scene.fog.near = mix(mix(520, 330, damp), off * 0.4, bad.fog);
    scene.fog.far = mix(mix(1500, 1050, damp), off * 1.8 + 110, bad.fog);
    const up = clamp((h - 5.2) / 15.2, 0, 1),
      day = h > 5.2 && h < 20.4,
      el = day ? 0.22 + Math.sin(up * Math.PI) * 0.85 : 0.95,
      az = day ? mix(-2.5, -0.55, up) : -1.9;
    toSun.set(Math.cos(az) * Math.cos(el) * -430, Math.sin(el) * 430, -Math.sin(az) * Math.cos(el) * 430 * 0.75);
    aimShadow(toSun);
    sun.color.lerpColors(a.sun, b.sun, u);
    sun.intensity = mix(a.s, b.s, u) * (1 - dull * 0.75);
    if (lidar.on) sun.intensity = Math.min(sun.intensity, 1.3); // full sun on a white roof would outshine the laser
    hemi.intensity = mix(a.a, b.a, u) * (1 + dull * 0.5);
    hemi.color.copy(sky.material.uniforms.top.value).lerp(tint.set('#ffffff'), 0.55);
    scene.environmentIntensity = mix(0.4, 0.6, night);
    const glow = Math.max(night, dull * 0.7);
    lampFront.emissiveIntensity = mix(0.15, 5, glow);
    lampRear.emissiveIntensity = mix(0.3, 2.4, glow);
    sensorGlow.emissiveIntensity = mix(1.1, 2.6, night);
    guide.emissiveIntensity = mix(0.55, 2.4, glow);
    beam.opacity = glow * 0.32;
    nightLights.lampHead.emissiveIntensity = glow * 4;
    nightLights.pool.opacity = night * 0.17;
    nightLights.wash.opacity = night * 0.55;
    nightLights.inside.opacity = night * 0.08;
    for (const l of indoor) l.intensity = night * 420;
    const wet = bad.rain;
    for (const m of [ground.asphalt, ground.road, ground.apron]) {
      m.roughness = mix(0.95, 0.35, wet);
      m.color.setScalar(mix(1, 0.62, wet));
    }
    renderer.toneMappingExposure = mix(1.02, 1.25, night);
    const w = sky.material.uniforms;
    w.sun.value.copy(toSun).normalize();
    w.glow.value.copy(sun.color);
    w.night.value = night;
    w.time.value = performance.now() / 1000;
    w.cover.value = mix(0.46, 0.95, Math.max(bad.rain, bad.snow, bad.fog));
    mirrorSky(scene, t, dull);
    land.move(performance.now() / 1000);
    picture.threshold = mix(1.5, 1, glow);
    picture.strength = lidar.on ? 0.55 : mix(0.12, 0.36, glow);
  }

  /* ---------- vehicles ---------- */
  function unit(key, kind, make) {
    let u = units.get(key);
    if (u && u.kind !== kind) {
      u.group.removeFromParent();
      u = null;
    }
    if (!u) {
      u = { kind, group: make() };
      u.group.userData.key = key;
      units.set(key, u);
      scene.add(u.group);
    }
    u.used = frame;
    return u.group;
  }

  const place = (g, x, y, h, up = 0) => {
    g.position.set(X(x), up, Z(y));
    g.rotation.y = -h;
  };
  const waiting = new Map(); // trucks in line at the gate glide forward instead of jumping
  function truckPose(sim, u, t, dt) {
    if (u.st === 'approach') {
      const s = queueSpot(sim.gate.queue.length),
        left = Math.max(0, u.arrive - t);
      return line(s.x + roadLeft(left), s.y);
    }
    if (u.st === 'gateQueue') {
      let x = waiting.get(u.key) ?? u.x + 6;
      x = Math.abs(x - u.x) > 90 ? u.x : x + (u.x - x) * Math.min(1, dt * 3);
      waiting.set(u.key, x);
      return line(x, u.y);
    }
    return onRoad(u, sim.posAt(u, t));
  }

  const truckOrVan = (sim, u, t) =>
    u.van
      ? onRoad(u, sim.lastMile.posAt(u, t))
      : u.st === 'approach'
        ? line(queueSpot(0).x + roadLeft(Math.max(0, u.arrive - t)), 0)
        : u.home
          ? sim.posAt(u, t)
          : onRoad(u, sim.posAt(u, t)); // for reading speeds
  const line = (x, y) => ({ x, y, h: Math.PI, cab: { x: x - 9, y, h: Math.PI } });
  const spots = new Map(); // key → where a vehicle is now, for labels, picking and the follow camera
  const OPEN = ['docked', 'unloading', 'toLoad', 'loading'],
    opened = u => OPEN.includes(u.st); // the trailer doors are open to the building
  const coupling = makeCoupling(scene);
  function vehicles(sim, t, dt) {
    // which vehicles carry a robot arm
    const { arm, avMode, autoYard } = sim.cfg,
      arms = { truck: arm && avMode === 'drop', yard: arm && autoYard };
    spots.clear();
    shade.clear();
    coupling.start();
    const trailers = new Set();
    for (const s of sim.stalls) if (s.unit?.trailer) trailers.add(s.unit);
    for (const d of sim.doors) if (d.unit?.trailer) trailers.add(d.unit);
    for (const T of sim.tractors) if (T.towing) trailers.add(T.towing);
    const tractor = (key, kind, color, p) => {
      place(
        unit(`${key}/cab`, kind + color, () => makeTractor(kind, color)),
        p.cab.x,
        p.cab.y,
        p.cab.h,
      );
      shade.under(p.cab, ...(kind.startsWith('yard') ? [-3.5, 7.6] : [-3.8, CAB_FRONT]), 5.4);
    };
    const box = (key, u, p, open) => {
      const g = unit(`${key}/box`, `box${u.type}${u.carrier}`, () => makeTrailer(u.type, u.carrier));
      place(g, p.x, p.y, p.h);
      shade.under(p, TRAILER.BACK, TRAILER.FRONT, TRAILER.WIDE);
      g.userData.open(open);
    };
    for (const u of sim.trucks) {
      if (u.st === 'scheduled' || u.st === 'gone') continue;
      const p = truckPose(sim, u, t, dt);
      if (u.st !== 'gateQueue' && (u.st === 'approach' ? u.arrive - t > 0.6 : outOfSight(p))) continue;
      tractor(u.key, u.driverless ? 'av' : 'driver', u.driverless ? colors.av : colors.driver, p);
      if (!u.bare) box(u.key, u.hauls ?? u, p, opened(u));
      // backing under a trailer in the yard, it is already in place while the lines go on
      const job = u.join && { ...u.join, on: u.st === 'hooking' };
      coupling.add(
        'truck',
        p.cab,
        !u.bare || job ? p : null,
        { joined: !u.bare, job, arm: arms.truck && u.driverless },
        t,
      );
      spots.set(u.key, { ...p, unit: u });
    }
    for (const u of trailers) {
      const p = sim.posAt(u, t),
        key = `${u.key}|t`;
      box(key, u, p, opened(u));
      if (!u.tow) spots.set(key, { ...p, unit: u, trailer: true });
    }
    for (const T of sim.tractors) {
      const p = sim.posAt(T, t);
      tractor(T.id, cfg.autoYard ? 'yardRobot' : 'yard', '', p);
      const job = T.join && { ...T.join, on: !T.towing };
      coupling.add('yard', p.cab, T.towing || job ? p : null, { joined: !!T.towing, job, arm: arms.yard }, t);
      spots.set(T.id, { ...p, unit: T, yard: true });
    }
    coupling.finish();
  }

  /* ---------- the floor: pallets, forklifts, robots ---------- */
  const lane = (d, across, deep) => ({
    x: d.wx - d.nx * (LANE.gap + deep) + (d.ny ? across : 0),
    y: d.wy - d.ny * (LANE.gap + deep) + (d.nx ? across : 0),
  });

  function walk(points, u) {
    // position and heading at share u of a polyline
    let total = 0;
    const part = points.slice(1).map((p, i) => {
      const L = Math.hypot(p.x - points[i].x, p.y - points[i].y);
      total += L;
      return L;
    });
    let s = u * total;
    for (let i = 0; i < part.length; i++) {
      if (s <= part[i] || i === part.length - 1) {
        const a = points[i],
          b = points[i + 1],
          k = part[i] ? Math.min(1, s / part[i]) : 0;
        return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), h: Math.atan2(b.y - a.y, b.x - a.x) };
      }
      s -= part[i];
    }
  }

  function floor(sim, t, speed) {
    let n = 0;
    const put = (x, y, up, turn, cold) => {
      if (n >= 900) return;
      dummy.position.set(X(x), up, Z(y));
      dummy.rotation.set(0, -turn, 0);
      dummy.updateMatrix();
      pallets.setMatrixAt(n, dummy.matrix);
      pallets.setColorAt(
        n++,
        tint.set(cold === 'reefer' ? '#cfe6f7' : cold === 'floor' ? '#f3d9b0' : cold === 'out' ? '#b9f0d6' : '#ffffff'),
      );
    };
    const visits = [],
      now = Math.max(t, sim.t);
    for (const d of sim.doors)
      for (const v of d.visits.slice(-6))
        if (v.start != null) {
          const p = clamp((t - v.start) / v.u.tl.need, 0, 1);
          visits.push({ d, v, p, done: p * v.u.pallets, last: Math.min(t, v.start + v.u.tl.need) });
        }
    let left = sim.stockAt(now);
    for (const q of visits) if (q.p < 1) left += Math.max(0, q.done - (Math.floor(q.p * 4) / 4) * q.v.u.pallets);
    visits.sort((a, b) => b.last - a.last);
    const onLane = new Map(); // the freight unloaded last is still on the floor
    for (const q of visits) {
      const k = Math.min(q.done, left);
      left -= k;
      if (k > 0) onLane.set(q.d, [...(onLane.get(q.d) ?? []), [Math.round(k), q.v.u.type]]);
    }
    for (const [d, piles] of onLane) {
      const w = laneWidth(sim.doors, d),
        cols = Math.max(1, Math.floor(w / 3.1)),
        rows = Math.floor((LANE.depth - 1) / 3.3);
      let i = 0;
      for (const [k, type] of piles)
        for (let j = 0; j < k; j++, i++) {
          const level = Math.floor(i / (cols * rows)),
            s = i % (cols * rows),
            row = rows - 1 - Math.floor(s / cols),
            c = s % cols;
          if (level > 2) break;
          const p = lane(d, (c - (cols - 1) / 2) * 3.1, 2 + row * 3.3);
          put(p.x, p.y, 0.36 + level * 2.7, d.ny ? Math.PI / 2 : 0, type);
        }
    }
    for (const d of sim.doors) {
      // freight still in the trailers, seen through the open top, and the people or robots emptying or filling them
      const u = d.unit;
      if (!u || !opened(u) || u.st === 'toLoad') continue;
      const p = sim.posAt(u, t),
        fill = u.st === 'loading',
        share = fill
          ? clamp(1 - (t - u.tl.load) / u.tl.loadNeed, 0, 1)
          : u.st === 'unloading'
            ? clamp((t - u.tl.start) / u.tl.need, 0, 1)
            : 0,
        n0 = fill ? cfg.outPallets : u.pallets,
        rest = fill ? Math.floor(n0 * (1 - share)) : Math.ceil(n0 * (1 - share)),
        c = Math.cos(p.h),
        s = Math.sin(p.h);
      for (let j = 0; j < rest; j++) {
        const a = TRAILER.FRONT - 1.9 - Math.floor(j / 2) * 1.83,
          b = (j % 2 ? 1 : -1) * 1.25;
        put(p.x + c * a - s * b, p.y + s * a + c * b, TRAILER.FLOOR + 0.1, p.h, fill ? 'out' : u.type);
      }
      if (u.st === 'docked') continue;
      const into = Math.atan2(-d.ny, -d.nx),
        v = d.visits[d.visits.length - 1];
      if (u.type === 'floor' && !fill) {
        const q = lane(d, 0, 1.5);
        place(
          unit(`${d.id}/loose${u.by.robot}`, 'loose', () => makeLoose(u.by.robot)),
          q.x,
          q.y,
          into,
          0.3,
        );
        continue;
      }
      const trip = Math.max((fill ? u.tl.loadNeed : u.tl.need) / n0, speed * 0.028),
        k = (t - (fill ? u.tl.load : v.start)) / trip,
        f = k % 1,
        w = laneWidth(sim.doors, d),
        deep = 6 + hash(Math.floor(k) + d.wx) * 16;
      const inside = { x: d.wx + d.nx * (3 + share * 19), y: d.wy + d.ny * (3 + share * 19) },
        spot = lane(d, (hash(Math.floor(k) * 3 + d.wy) - 0.5) * (w - 4), deep),
        out = f < 0.5,
        q = walk([inside, lane(d, 0, 1), spot], out ? f * 2 : 2 - f * 2);
      const g = unit(`${d.id}/lift`, u.by.robot ? 'liftR' : 'lift', () => makeLift(u.by.robot)),
        up = 0.3 + 2.4 * (1 - smooth(-2, 6, (d.wx - q.x) * d.nx + (d.wy - q.y) * d.ny));
      place(g, q.x, q.y, out ? q.h + Math.PI : q.h + Math.PI, up);
      g.userData.load.visible = out !== fill;
    }
    const busy = [...onLane.keys()],
      shift = sim.onShift(t),
      movers = [
        ...(shift ? Array.from({ length: cfg.lifts }, (_, i) => [i, false]) : []),
        ...Array.from({ length: cfg.carts }, (_, i) => [i, true]),
      ],
      F = site.free,
      rows = site.rows.length ? site.rows : [(F.y0 + F.y1) / 2];
    for (const [i, cart] of movers) {
      // from a staging lane to a rack and back
      const key = `${cart ? 'cart' : 'put'}${i}`,
        trip = Math.max(60 / (cart ? cfg.cartRate : cfg.liftRate), speed * 0.05),
        g = unit(key, cart ? 'cart' : 'lift', () => (cart ? makeCart() : makeLift(false))),
        k = t / trip + i * 0.37,
        f = k % 1,
        id = Math.floor(k) * 7 + i * 31 + (cart ? 500 : 0);
      if (!busy.length) {
        place(g, SITE.bx0 + 6 + i * 5, F.y1 + (cart ? 3 : 8), -Math.PI / 2, 0.3);
        g.userData.load.visible = false;
        continue;
      }
      const d = sim.doors[Math.floor(hash(id) * sim.doors.length)],
        from = busy.includes(d) ? d : busy[Math.floor(hash(id) * busy.length)],
        a = lane(from, (hash(id + 2) - 0.5) * 6, LANE.depth - 3),
        b = lane(from, 0, LANE.depth + 5),
        row = rows[Math.floor(hash(id + 1) * rows.length)] + 6,
        rx = mix(F.x0 + 8, F.x1 - 8, hash(id + 3)),
        side = from.wall === 'E' ? F.x1 + 3 : hash(id + 4) < 0.5 ? F.x0 - 1 : F.x1 + 1,
        sorting = hash(id + 6) < sim.lastMile.share,
        to = sorting ? SORT.y1 + (cfg.sorters && cfg.sortRobots ? 5.5 : 2.5) : row;
      const path =
          from.wall === 'E'
            ? [a, { x: side, y: b.y }, { x: side, y: to }, { x: rx, y: to }]
            : [a, b, { x: side, y: b.y }, { x: side, y: to }, { x: rx, y: to }],
        go = f < 0.5,
        q = walk(path, ease(go ? f * 2 : 2 - f * 2));
      place(g, q.x, q.y, go ? q.h : q.h + Math.PI, 0.3);
      g.userData.load.visible = go;
    }
    pallets.count = n;
    pallets.instanceMatrix.needsUpdate = true;
    if (pallets.instanceColor) pallets.instanceColor.needsUpdate = true;
  }

  /* ---------- the last-mile side ---------- */
  function lastMile(sim, t, speed) {
    const L = sim.lastMile;
    let nb = 0,
      np = 0;
    const Y = SITE.by0,
      on = L.share > 0,
      f = sim.flow(Math.max(t, sim.t));
    const bot = (x, y, up, turn) => {
        if (nb >= 90) return;
        dummy.position.set(X(x), up, Z(y));
        dummy.rotation.set(0, -turn, 0);
        dummy.updateMatrix();
        bots.setMatrixAt(nb++, dummy.matrix);
      },
      box = (x, y, up, n, s = 1) => {
        if (np >= 900) return;
        dummy.position.set(X(x), up, Z(y));
        dummy.rotation.set(0, hash(n) * 0.5 - 0.25, 0);
        dummy.scale.setScalar(s * (0.85 + hash(n + 5) * 0.4));
        dummy.updateMatrix();
        dummy.scale.setScalar(1);
        parcels.setMatrixAt(np, dummy.matrix);
        parcels.setColorAt(np++, tint.set(PARCEL[Math.floor(hash(n + 9) * PARCEL.length)]));
      };
    if (on) {
      for (const v of L.vans) {
        if (v.st === 'booked' || v.st === 'coming' || v.st === 'gone') continue;
        const p = onRoad(v, L.posAt(v, t));
        if (outOfSight(p)) continue;
        place(
          unit(`${v.key}/van`, `van${cfg.fleet}${colors.av}`, () => makeVan(cfg.fleet, colors.av)),
          p.x,
          p.y,
          p.h,
        );
        shade.under(p, -7.6, 7.6, 4.9);
        spots.set(v.key, { ...p, unit: v });
      }
      const work = f.unsorted > 0.05 || f.stock > 0.5,
        shift = sim.onShift(t),
        bays = L.bays;
      if (cfg.sortRobots)
        for (let i = 0; i < Math.min(80, cfg.sortRobots * 12); i++) {
          // each robot takes a parcel from the edge by the racks to the chute of its bay
          if (!work) {
            bot(SORT.x0 + 4 + (i % 40) * 4, SORT.y1 - 1.3 - Math.floor(i / 40) * 2.4, SORT.up + 0.2, 0);
            continue;
          }
          const trip = Math.max(0.7, speed * 0.05),
            k = t / trip + hash(i),
            g = k % 1,
            id = Math.floor(k) * 13 + i * 7,
            b = bays[Math.floor(hash(id) * bays.length)],
            x0 = mix(SORT.x0 + 4, SORT.x1 - 4, hash(i + 3)),
            y0 = SORT.y1 - 1.4,
            y1 = SORT.y0 + 1.3,
            my = SORT.y0 + 2.4 + (i % 4) * 2.2,
            go = g < 0.55,
            q = walk(
              [
                { x: x0, y: y0 },
                { x: x0, y: my },
                { x: b.x, y: my },
                { x: b.x, y: y1 },
              ],
              ease(go ? g / 0.55 : (1 - g) / 0.45),
            );
          bot(q.x, q.y, SORT.up + 0.2, q.h);
          if (go) box(q.x, q.y, SORT.up + 0.9, id);
        }
      if (cfg.sorters) {
        const y = cfg.sortRobots ? SORT.y1 + 3 : (SORT.y0 + SORT.y1) / 2,
          len = SORT.x1 - SORT.x0;
        if (shift)
          for (let i = 0; i < cfg.sorters; i++)
            place(
              unit(`sorter${i}`, 'sorter', () => {
                const g = new THREE.Group(),
                  m = new THREE.Mesh(personGeometry('#ff9b2e'), paint);
                m.castShadow = true;
                g.add(m);
                return g;
              }),
              SORT.x0 + ((i + 0.5) / cfg.sorters) * len,
              y - 2.6,
              Math.PI / 2,
              0.3,
            );
        if (work && shift)
          for (let i = 0; i < 34; i++)
            box(SORT.x0 + ((i / 34 + t * Math.min(0.1, 3 / speed)) % 1) * len, y + (hash(i) - 0.5), 2.2, i);
      }
      let left = f.ready;
      for (let row = 0; left > 0 && row < 12; row++)
        for (let i = 0; i < bays.length && left > 0; i++) {
          const b = bays[i],
            n = Math.min(4, Math.ceil(left * 4));
          for (let j = 0; j < n; j++)
            box(
              b.x + (j % 2 ? 1.35 : -1.35),
              Y + 6 + (row % 4) * 2.2 + (j > 1 ? 0.9 : 0) * 0,
              0.55 + Math.floor(row / 4) * 1.1 + (j > 1 ? 1.1 : 0),
              i * 31 + row * 7 + j,
              1.35,
            );
          left -= 0.5;
        }
      for (const b of bays) {
        const v = b.unit;
        if (!v || v.st !== 'loading') continue;
        const done = clamp((t - v.tl.start) / v.tl.need, 0, 1),
          trip = Math.max(1, speed * 0.045),
          k = (t / trip + hash(b.x)) % 1,
          go = k < 0.5,
          q = walk(
            [
              { x: b.x, y: Y + 13 },
              { x: b.x, y: Y - 3 },
            ],
            go ? k * 2 : 2 - k * 2,
          );
        place(
          unit(`${b.id}/load`, `loader${cfg.fleet === 'auto'}`, () => makeLoader(cfg.fleet === 'auto')),
          q.x,
          q.y,
          go ? -Math.PI / 2 : Math.PI / 2,
          0.6,
        );
        for (let j = 0; j < Math.floor((1 - done) * 12); j++)
          box(
            b.x + (j % 2 ? 1.35 : -1.35),
            Y + 5.5 + Math.floor(j / 4) * 2.6,
            0.55 + (j % 4 > 1 ? 1.3 : 0),
            j + b.x,
            1.5,
          );
      }
      site.vanLamps.forEach((m, i) => {
        const v = bays.find(b => b.id === site.vanBays[i].id)?.unit;
        m.material.emissive.set(!v ? '#35e08a' : v.st === 'loading' ? '#ffb020' : '#5aa9ff');
        m.material.emissiveIntensity = 2;
      });
    }
    bots.count = nb;
    bots.instanceMatrix.needsUpdate = true;
    parcels.count = np;
    parcels.instanceMatrix.needsUpdate = true;
    if (parcels.instanceColor) parcels.instanceColor.needsUpdate = true;
  }

  /* ---------- planned routes ---------- */
  function routes(sim, t, chosen) {
    let i = 0;
    const movers = showRoutes
      ? [
          ...sim.trucks.filter(u => u.move && (u.driverless || u.key === chosen)),
          ...sim.tractors.filter(T => T.move && (cfg.autoYard || T.id === chosen)),
          ...sim.lastMile.vans.filter(
            v => v.move && t < v.move.t0 + v.move.route.time && (cfg.fleet === 'auto' || v.key === chosen),
          ),
        ]
      : [];
    for (const u of movers) {
      if (spots.get(u.key ?? u.id)?.fast) continue;
      const pts = u.move.route
        .ahead(t - u.move.t0)
        .filter((p, k, a) => !k || Math.hypot(p.x - a[k - 1].x, p.y - a[k - 1].y) > 0.3);
      if (pts.length < 2) continue;
      let r = ribbons[i++];
      if (!r) {
        r = new THREE.Mesh(
          new THREE.BufferGeometry(),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
        );
        r.frustumCulled = false;
        r.layers.set(LAYER.effects);
        r.layers.enable(LAYER.sensed);
        r.renderOrder = 2;
        r.position.y = 0.22;
        scene.add(r);
        ribbons.push(r);
      }
      const at = new Float32Array(pts.length * 6),
        idx = [];
      pts.forEach((p, k) => {
        const a = pts[Math.max(0, k - 1)],
          b = pts[Math.min(pts.length - 1, k + 1)],
          L = Math.hypot(b.x - a.x, b.y - a.y) || 1,
          nx = (-(b.y - a.y) / L) * 1.1,
          ny = ((b.x - a.x) / L) * 1.1;
        at.set([X(p.x + nx), 0, Z(p.y + ny), X(p.x - nx), 0, Z(p.y - ny)], k * 6);
        if (k) idx.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2 - 1, k * 2 + 1, k * 2);
      });
      r.geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
      r.geometry.setIndex(idx);
      r.material.color.set(
        u.van ? '#7ad7ff' : u.bare && !u.driverless && !u.appt ? COLORS.yard : u.driverless ? '#2ff0b0' : '#6fb1ff',
      );
      r.visible = true;
    }
    for (; i < ribbons.length; i++) ribbons[i].visible = false;
  }

  /* ---------- doors and gate ---------- */
  function equipment(sim, t) {
    site.doors.forEach((d, i) => {
      const live = sim.doors[i],
        u = live.unit,
        down = t < (live.down ?? -Infinity),
        here = u && (opened(u) || u.st === 'paperwork' || u.st === 'pull' || (u.st === 'padQueue' && !u.move)),
        panel = site.panels[i],
        target = here && !(down && !u) ? 0.1 : 1;
      panel.userData.k = mix(panel.userData.k ?? 1, target, 0.12);
      panel.scale.y = panel.userData.k;
      panel.position.y = 9 - 3.4 * panel.userData.k;
      panel.updateMatrix();
      site.lamps[i].material.emissive.set(
        down ? '#ff3b30' : !u ? '#35e08a' : u.st === 'unloading' || u.st === 'loading' ? '#ffb020' : '#5aa9ff',
      );
      site.lamps[i].material.emissiveIntensity = down && Math.floor(performance.now() / 400) % 2 ? 0.2 : 2;
    });
    if (site.sheet) {
      const g = sim.gate.busy;
      site.sheet.visible = g?.st === 'gate';
      site.sheet.position.z = Z(238 + Math.sin(performance.now() / 260) * 18);
    }
    const near = u => {
        const p = spots.get(u.key);
        return p && p.y > 205 && p.y < 262 && Math.abs(p.x - SITE.gateOut) < 6;
      },
      open = [t - sim.gate.openAt < 0.22 && t >= sim.gate.openAt, sim.trucks.some(u => u.st === 'leaving' && near(u))];
    site.arms.forEach((a, i) => {
      a.k = mix(a.k ?? 0, open[i] ? 1 : 0, 0.18);
      a.arm.rotation.z = a.s * a.k * 1.35;
    });
  }

  /* ---------- people on foot ---------- */
  // From one point to check to the next, around the whole truck, standing still at each.
  function inspector(u, p, t) {
    const back = u.bare ? -6 : TRAILER.BACK - 4,
      front = u.bare ? 13 : 23,
      spots = [
        [front, -5.4],
        [front - 12, -5.4],
        [back + 8, -5.4],
        [back, -3],
        [back, 3],
        [back + 8, 5.4],
        [front - 12, 5.4],
        [front, 5.4],
      ],
      k = t / 1.6,
      [a, b] = [spots[Math.floor(k) % 8], spots[(Math.floor(k) + 1) % 8]],
      f = ease(clamp((k % 1) * 3, 0, 1)),
      along = mix(a[0], b[0], f),
      side = mix(a[1], b[1], f),
      c = Math.cos(p.h),
      s = Math.sin(p.h),
      still = f >= 1;
    return {
      x: p.x + c * along - s * side,
      y: p.y + s * along + c * side,
      h: still ? p.h - (Math.sign(side) * Math.PI) / 2 : p.h + Math.atan2(b[1] - a[1], b[0] - a[0]),
      k: still ? 0 : f,
      by: u.key,
    };
  }

  // A yard hand walks up along the trailer, works between the trailer and the cab, and walks off again.
  function yardHand(w, t) {
    const { x, y, h, t0, t1 } = w.spot,
      c = Math.cos(h),
      s = Math.sin(h),
      at = (along, side, turn, k) => ({
        x: x + c * along - s * side,
        y: y + s * along + c * side,
        h: h + turn,
        k,
        by: w.id,
      });
    const near = [10.9, 3.7],
      far = [40, 9];
    if (t < t0 + WALK) {
      const k = clamp((t - t0) / WALK, 0, 1);
      return at(mix(far[0], near[0], k), mix(far[1], near[1], k), Math.PI, k);
    }
    if (t <= t1) return at(near[0], 3.7 - 0.25 * Math.abs(Math.sin(t * 5)), -Math.PI / 2, 0);
    const k = (t - t1) / WALK;
    return k < 1 ? at(mix(near[0], far[0], k), mix(near[1], far[1], k), 0, k) : null;
  }

  const walkers = [];
  let afoot = []; // somebody crosses wherever a vehicle stops for them, and an inspector walks around each truck on a pad
  function people(sim, t) {
    afoot = [];
    for (const u of sim.trucks)
      if (u.st === 'launchCheck' && u.driverless) afoot.push(inspector(u, sim.posAt(u, t), t));
    for (const w of sim.hands) {
      const at = w.spot && yardHand(w, t);
      if (at) afoot.push(at);
    }
    const all = [
      ...sim.trucks.filter(u => u.move && u.st !== 'gone').map(u => [u, u.key]),
      ...sim.tractors.filter(T => T.move).map(T => [T, T.id]),
    ];
    for (const [u, key] of all) {
      const { route, t0 } = u.move,
        s = route.stopAt(t - t0) ?? route.stopAt(t - t0 + 0.08);
      if (!s) continue;
      const p = route.at(s.t0 + 0.07),
        c = p.cab ?? p,
        k = clamp((t - t0 - s.t0 + 0.08) / (s.t1 - s.t0 + 0.02), 0, 1),
        side = (k - 0.5) * 26 * (hash(u.key ? u.key.length + u.arrive : t0) > 0.5 ? 1 : -1),
        dx = Math.cos(c.h),
        dy = Math.sin(c.h);
      afoot.push({
        x: c.x + dx * 26 - dy * side,
        y: c.y + dy * 26 + dx * side,
        h: c.h + (Math.PI / 2) * Math.sign(side || 1),
        k,
        by: key,
      });
    }
    afoot.forEach((w, i) => {
      const g = (walkers[i] ??= (() => {
        const m = new THREE.Mesh(personGeometry('#ff9b2e'), paint);
        m.castShadow = true;
        scene.add(m);
        return m;
      })());
      g.visible = true;
      g.position.set(X(w.x), Math.abs(Math.sin(w.k * 40)) * 0.15, Z(w.y));
      g.rotation.y = -w.h;
    });
    for (let i = afoot.length; i < walkers.length; i++) walkers[i].visible = false;
  }

  /* ---------- camera ---------- */
  let now = 0,
    flight = null,
    follow = null,
    spin = 0,
    ride = null,
    reel = null, // a film camera: called for every picture
    wasAt = null,
    back = 0; // ride: a camera that stays with the vehicle, instead of one the visitor turns
  const eye = new THREE.Vector3(),
    look = new THREE.Vector3();
  // What its own camera sees: from the front of the cab, or from the back of the trailer while it reverses.
  function cabStep(p) {
    const c = p.cab ?? p,
      van = p.unit.van,
      bare = p.unit.bare || (p.yard && !p.unit.towing),
      m = p.unit.move,
      rear = !!m && now > m.t0 && m.route.backing(now - m.t0),
      h = rear ? p.h + Math.PI : c.h,
      off = rear ? (van ? 8 : bare ? 5 : 19.6) : van ? 8 : p.yard ? 8.2 : CAB_FRONT + 0.6,
      from = rear && !bare ? p : c;
    const ex = from.x + Math.cos(h) * off,
      ey = from.y + Math.sin(h) * off,
      up = rear ? 9.2 : 8.4;
    eye.set(X(ex), up, Z(ey));
    look.set(X(ex + Math.cos(h) * 60), rear ? -14 : 1.5, Z(ey + Math.sin(h) * 60));
    camera.position.copy(eye);
    controls.target.copy(look);
    ride.rear = rear;
    ride.fresh = false;
  }

  function rideStep(p, dt) {
    const c = p.cab ?? p,
      bare = p.unit.bare || (p.yard && !p.unit.towing),
      small = p.unit.van || p.trailer,
      dx = Math.cos(c.h),
      dy = Math.sin(c.h),
      gone = wasAt ? (c.x - wasAt.x) * dx + (c.y - wasAt.y) * dy : 0;
    if (Math.abs(gone) > 0.004 && Math.abs(gone) < 30) back = clamp(back + (gone < 0 ? dt : -dt) * 1.4, 0, 1);
    wasAt = { x: c.x, y: c.y };
    const k = ease(back),
      tail = small ? 32 : bare ? 36 : 66,
      bx = Math.cos(p.h),
      by = Math.sin(p.h),
      up = mix(small || bare ? 17 : 25, 26, k); // driving: behind it, looking ahead. reversing: in front of it, looking at the slot
    const e0 = [c.x - bx * tail - by * 7, c.y - by * tail + bx * 7],
      e1 = [c.x + dx * 42 - dy * 18, c.y + dy * 42 + dx * 18],
      a0 = [c.x + dx * 22, c.y + dy * 22],
      a1 = [p.x - bx * 10, p.y - by * 10];
    eye.set(X(mix(e0[0], e1[0], k)), up, Z(mix(e0[1], e1[1], k)));
    look.set(X(mix(a0[0], a1[0], k)), 1, Z(mix(a0[1], a1[1], k)));
    const near = ride.fresh || camera.position.distanceTo(eye) > 700 ? 1 : Math.min(1, dt * 2.6);
    ride.fresh = false;
    camera.position.lerp(eye, near);
    controls.target.lerp(look, (ride.k = Math.min(1, near * 1.7)));
  }

  const pointOf = v => new THREE.Vector3(X(v[0]), v[1], Z(v[2]));
  function fly(at, from, ms = 1100) {
    if (ms <= 0) {
      controls.target.copy(at);
      camera.position.copy(from);
      flight = null;
    } else
      flight = {
        t0: performance.now(),
        ms,
        a0: controls.target.clone(),
        p0: camera.position.clone(),
        a1: at,
        p1: from,
      };
  }

  function view(name, instant, ms) {
    const v = VIEWS[name],
      at = pointOf(v.at),
      from = pointOf(v.from),
      narrow = clamp(1.75 / camera.aspect, 0.86, 2.3);
    from
      .sub(at)
      .multiplyScalar(name === 'inside' || name === 'doors' || name === 'gate' ? Math.min(narrow, 1.5) : narrow)
      .add(at);
    leave();
    if (instant) {
      flight = null;
      controls.target.copy(at);
      camera.position.copy(from);
      controls.update();
    } else fly(at, from, ms);
  }

  const leave = () => {
    reel = null;
    follow = null;
    ride = null;
    if (lidar.on) sense(false);
    lens(false);
  };

  // the wide lens of a vehicle's own camera
  function lens(on) {
    const fov = on ? 64 : 36;
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    if (on) camera.layers.enable(LAYER.sensed);
    else if (!lidar.on) camera.layers.disable(LAYER.sensed);
    if (!on && !lidar.on) lidar.track([]);
  }
  function sense(on) {
    if (on) lidar.start();
    else lidar.stop();
    if (on) camera.layers.set(LAYER.sensed);
    else {
      camera.layers.set(LAYER.seen);
      camera.layers.enable(LAYER.effects);
    }
    if (!on) wear(null);
  }

  function wear(key) {
    // the vehicle that carries the scanner is not hit by its own laser
    const parts = k => [`${k}/cab`, `${k}/box`, `${k}/van`].map(n => units.get(n)?.group).filter(Boolean),
      set = (k, layer) =>
        parts(k).forEach(g =>
          g.traverse(o => {
            if (o.material !== beam) o.layers.set(layer);
          }),
        );
    if (own && own !== key) set(own, LAYER.seen);
    own = key;
    if (key) set(key, LAYER.sensed);
  }
  const SIZES = {
    person: [-1.2, 1.2, 4.6, 2.4],
    cab: [-4, CAB_FRONT + 0.2, 9.3, 5.8],
    box: [-19, 11, 9.4, 6],
    van: [-7.6, 7.7, 7, 5],
  };

  function perceive(dt) {
    const me = spots.get(follow);
    if (!me) return;
    if (lidar.on) wear(follow);
    const c = me.cab ?? me,
      x = X(c.x + Math.cos(c.h) * (me.unit.van ? 5 : 4.3)),
      z = Z(c.y + Math.sin(c.h) * (me.unit.van ? 5 : 4.3)),
      list = [];
    const add = (kind, p, color, name) => {
      const [back, front, high, wide] = SIZES[kind],
        bx = X(p.x),
        bz = Z(p.y),
        far = Math.hypot(bx - x, bz - z);
      if (far < 200) list.push({ x: bx, z: bz, h: p.h, back, front, high, wide, color, name, far });
    };
    for (const w of afoot) add('person', w, '#ff5d73', 'Person');
    for (const [key, p] of spots) {
      if (key === follow) continue;
      const u = p.unit;
      if (u.van) {
        add('van', p, '#b8a5ff', `Van ${u.id}`);
        continue;
      }
      if (p.trailer) {
        add('box', p, '#8fa0b5', `Trailer ${u.id}`);
        continue;
      }
      if (p.cab)
        add(
          'cab',
          p.cab,
          p.yard ? '#ffc53d' : u.driverless ? '#2ff0b0' : '#6fb1ff',
          p.yard ? `Yard tractor ${u.id.slice(1)}` : `Truck ${u.id}`,
        );
      if (p.yard ? u.towing && u.towing.key !== follow : !u.bare)
        add('box', p, p.yard ? '#ffc53d' : u.driverless ? '#2ff0b0' : '#6fb1ff', null);
    }
    if (lidar.on) lidar.scan(renderer, x, me.unit.van ? 8.6 : 9.8, z, dt, renderer.getPixelRatio());
    lidar.track(list);
  }

  // look at one place, in site units
  function gaze(at, from, ms) {
    leave();
    fly(pointOf(at), pointOf(from), ms);
  }
  function cameraStep(dt) {
    const shot = reel?.();
    if (shot) {
      camera.position.copy(pointOf(shot.from));
      controls.target.copy(pointOf(shot.at));
      if (camera.fov !== shot.fov) {
        camera.fov = shot.fov;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(controls.target);
      return;
    }
    if (flight) {
      const k = ease(clamp((performance.now() - flight.t0) / flight.ms, 0, 1));
      controls.target.lerpVectors(flight.a0, flight.a1, k);
      camera.position.lerpVectors(flight.p0, flight.p1, k);
      if (k >= 1) flight = null;
    } else if (ride && spots.has(follow)) (ride.own ? cabStep : rideStep)(spots.get(follow), dt);
    else if (follow && spots.has(follow)) {
      const p = spots.get(follow),
        to = new THREE.Vector3(X(p.cab?.x ?? p.x), 3, Z(p.cab?.y ?? p.y)),
        move = to.sub(controls.target).multiplyScalar(Math.min(1, dt * 4));
      controls.target.add(move);
      camera.position.add(move);
    }
    controls.autoRotate = spin > 0 && !flight && !follow;
    controls.autoRotateSpeed = spin;
    controls.update(dt);
  }
  controls.addEventListener('start', () => {
    flight = null;
    spin = 0;
    ride = null;
  });

  const ray = new THREE.Raycaster(),
    mouse = new THREE.Vector2();
  function pick(x, y) {
    // the vehicle nearest to a point on the canvas, in CSS pixels
    const r = canvas.getBoundingClientRect();
    mouse.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
    ray.setFromCamera(mouse, camera);
    const hits = ray
      .intersectObjects(
        [...units.values()].map(u => u.group).filter(g => /\/(cab|box|van)$/.test(g.userData.key) && g.visible),
        true,
      )
      .filter(h => h.object.material !== beam);
    if (!hits.length) return null;
    let g = hits[0].object;
    while (!g.userData.key) g = g.parent;
    return g.userData.key.replace(/\/(cab|box|van)$/, '');
  }

  const mark = (ring, key) => {
    const p = key && spots.get(key);
    ring.visible = !!p;
    if (p) {
      const back = p.unit.van ? 0 : p.yard && !p.unit.towing ? 13 : p.unit.bare ? 13 : 0;
      ring.position.set(X(p.x + Math.cos(p.h) * back), 0.3, Z(p.y + Math.sin(p.h) * back));
      ring.scale.setScalar(back || p.unit.van ? 0.5 : 1);
    }
  };

  view('overview', true);
  return {
    views: VIEWS,
    canvas,
    build(next) {
      cfg = next;
      site?.dispose();
      site = buildGrounds(cfg);
      site.roof.visible = roofOn;
      scene.add(site.root);
    },
    colors(next) {
      colors = { ...colors, ...next };
    },
    traffic(on, sim) {
      traffic = on ? new Traffic(sim) : null;
      heat.show(on);
    },
    get flow() {
      return traffic;
    },
    routes(on) {
      showRoutes = on;
    },
    roof(on) {
      roofOn = on;
      if (site) site.roof.visible = on;
    },
    // mode: 'follow' leaves the camera to the visitor, 'ride' drives along, 'sensors' drives along and shows what the vehicle's scanner sees
    view,
    look: gaze,
    follow(key, mode = 'follow') {
      reel = null;
      follow = key;
      ride = key && mode !== 'follow' ? { fresh: false, own: mode === 'camera' } : null;
      wasAt = null;
      if (!key || (mode === 'sensors') !== lidar.on) sense(!!key && mode === 'sensors');
      lens(!!key && mode === 'camera');
      if (!key || ride) {
        flight = null;
        return;
      }
      const p = spots.get(key);
      if (p) {
        const at = new THREE.Vector3(X(p.x), 3, Z(p.y));
        fly(at, at.clone().add(new THREE.Vector3(-Math.cos(p.h) * 58 + 22, 34, -Math.sin(p.h) * 58 + 26)), 800);
      }
    },
    get following() {
      return follow;
    },
    get riding() {
      return !follow ? null : lidar.on ? 'sensors' : ride ? (ride.own ? 'camera' : 'ride') : 'follow';
    },
    get rear() {
      return !!ride?.rear;
    },
    near: () => lidar.tracks.filter(o => o.name).sort((a, b) => a.far - b.far),
    tracks: () => {
      const r = renderer.getSize(new THREE.Vector2()),
        v = new THREE.Vector3();
      return lidar.tracks
        .filter(o => o.name)
        .map(o => {
          v.set(o.x, o.high + 1, o.z).project(camera);
          return {
            ...o,
            sx: ((v.x + 1) / 2) * r.x,
            sy: ((1 - v.y) / 2) * r.y,
            on: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1,
          };
        })
        .filter(o => o.on)
        .sort((a, b) => a.far - b.far)
        .slice(0, 7);
    },
    orbit(speed) {
      spin = speed;
    },
    pick,
    resize(w, h, dpr = Math.min(devicePixelRatio, 1.75)) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      picture.resize(w, h, dpr);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    pose: (sim, u, t) => truckOrVan(sim, u, t),
    // where a vehicle is on the canvas, for a label: { x, y } in CSS pixels, or null when it is out of view
    screen(key, up = 13) {
      const p = spots.get(key);
      if (!p) return null;
      const v = new THREE.Vector3(X(p.x), up, Z(p.y)).project(camera),
        r = renderer.getSize(new THREE.Vector2());
      return v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1
        ? null
        : { x: ((v.x + 1) / 2) * r.x, y: ((1 - v.y) / 2) * r.y };
    },
    // moves the middle of the picture, as a share of the canvas, so a panel does not cover what matters
    shift(x, y) {
      const r = renderer.getSize(new THREE.Vector2());
      if (x || y) camera.setViewOffset(r.x, r.y, -x * r.x, y * r.y, r.x, r.y);
      else camera.clearViewOffset();
    },
    has: key => spots.has(key),
    // where a vehicle stands now, in site units
    spot: key => spots.get(key),
    // make: gives { at, from, fov } for every picture, or null to leave the camera where it is
    film(make) {
      leave();
      flight = null;
      reel = make;
    },
    clip(range) {
      cut = range;
      if (!range) renderer.setScissorTest(false);
    },
    get camera() {
      return camera;
    },
    get target() {
      return controls.target;
    },
    // clip: draw only this part of the width, for two sites in one picture
    // like: another scene whose camera this one copies
    render(sim, t, { dt = 0.016, speed = 30, selected = null, hover = null, sky: kind, like = null } = {}) {
      frame++;
      now = t;
      renderer.info.reset();
      vehicles(sim, t, dt);
      floor(sim, t, speed);
      lastMile(sim, t, speed);
      equipment(sim, t);
      people(sim, t);
      routes(sim, t, selected);
      if (traffic) {
        if (traffic.sim !== sim || t < traffic.t) traffic = new Traffic(sim);
        heat.draw(traffic.upto(t), performance.now());
      }
      for (const [key, u] of units)
        if (u.used !== frame) {
          u.group.visible = false;
          if (frame - u.used > 600) {
            u.group.removeFromParent();
            units.delete(key);
          }
        } else u.group.visible = true;
      weather(kind, performance.now(), dt);
      lying.cover.value = settled(sim.storm, t);
      lying.tracks.value = site.tracks;
      site.film.opacity = 1 - lying.cover.value * 0.6;
      light(t);
      mark(rings.selected, selected);
      mark(rings.hover, hover === selected ? null : hover);
      if (ride?.own) rings.selected.visible = false;
      if (like) {
        camera.copy(like.camera, false);
        camera.updateMatrixWorld();
        controls.target.copy(like.target);
      } else cameraStep(dt);
      if (follow && !spots.has(follow)) leave();
      if (lidar.on || ride?.own) perceive(dt);
      if (cut) {
        const r = renderer.getSize(new THREE.Vector2());
        renderer.setScissorTest(true);
        renderer.setScissor(cut[0] * r.x, 0, (cut[1] - cut[0]) * r.x, r.y);
      }
      renderer.shadowMap.needsUpdate = frame % every === 0 || !dt;
      renderer.setClearColor('#010102', 1);
      picture.render(cut);
    },
    // glow: lamps that glow. shadows: draw them again every so many frames
    // samples: looks at each pixel for smooth edges
    effort(glow, shadows = 1, samples = 4) {
      picture.glow = glow;
      picture.smooth(samples);
      every = shadows;
    },
    // waits until the graphics card has drawn everything it was given, so a picture can be timed
    finish() {
      const gl = renderer.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    },
    info: () => ({ ...renderer.info.render, ...renderer.info.memory }),
  };
}
