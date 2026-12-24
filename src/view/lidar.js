// What a driverless vehicle senses: a spinning laser scanner on its roof, measured in the real 3D scene and drawn as points,
// with a box around every vehicle it tracks. The scan is a depth picture of one slice of the surroundings at a time.
import * as THREE from 'three';

export const LAYER = { seen: 0, sensed: 1, effects: 2 }; // seen: solid things a laser hits. sensed: only in the sensor view. effects: light and paint a laser ignores
const SLICES = 12,
  HALF = Math.PI / SLICES,
  SIZE = 160,
  UP = Math.tan(0.24),
  DOWN = -Math.tan(0.62) / Math.cos(HALF),
  RANGE = 230;
const COLUMNS = 84,
  RINGS = 48,
  HIGH = 30; // points around one slice, rings on the ground, rows above them

// One over the distance is linear across a flat surface, so it can be blended between pixels. The second value is how squarely
// the laser hits. A sliver of a surface has no direction, and dividing by zero there would light up the whole picture.
const depth = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader:
    '#include <common>\nvarying vec3 at; void main(){\n#include <begin_vertex>\n#include <project_vertex>\nat = mvPosition.xyz; }',
  fragmentShader:
    'varying vec3 at; void main(){ vec3 n = cross(dFdx(at), dFdy(at)); float size = length(n); gl_FragColor = vec4(1.0 / max(0.5, -at.z), size > 1e-9 ? abs(dot(n / size, normalize(at))) : 0.5, 0.0, 1.0); }',
});

export class Lidar {
  constructor(scene) {
    this.scene = scene;
    this.on = false;
    this.turn = 0;
    this.target = new THREE.WebGLRenderTarget(SIZE * SLICES, SIZE, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, RANGE);
    this.camera.layers.set(LAYER.seen);
    const n = 0.5,
      w = Math.tan(HALF) * n;
    this.camera.projectionMatrix.makePerspective(-w, w, UP * n, DOWN * n, n, RANGE, this.camera.coordinateSystem);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    const rays = [],
      height = 9.8;
    for (let s = 0; s < SLICES; s++)
      for (let r = 0; r < RINGS + HIGH; r++)
        for (let c = 0; c < COLUMNS; c++) {
          const el =
            r < RINGS
              ? -Math.atan(height / (15 * (RANGE / 15) ** (r / RINGS)))
              : -0.042 + ((r - RINGS + 1) / HIGH) * 0.27;
          rays.push(-HALF + ((c + 0.5 + (r % 2) * 0.5 - 0.25) / COLUMNS) * 2 * HALF, el, s);
        }
    this.origin = Array.from({ length: SLICES }, () => new THREE.Vector3());
    this.age = new Float32Array(SLICES).fill(9);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rays), 3));
    this.points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        uniforms: {
          map: { value: this.target.texture },
          origin: { value: this.origin },
          age: { value: this.age },
          scale: { value: 1 },
        },
        vertexShader: `uniform sampler2D map; uniform vec3 origin[${SLICES}]; uniform float age[${SLICES}]; uniform float scale; varying vec4 tone;
        void main() {
          int s = int(position.z + 0.5); float a = position.x, y = tan(position.y) / cos(a), u = clamp(tan(a) / ${Math.tan(HALF).toFixed(6)} * 0.5 + 0.5, 0.004, 0.996), v = (y - (${DOWN.toFixed(6)})) / ${(UP - DOWN).toFixed(6)};
          vec2 uv = vec2((float(s) + u) / ${SLICES}.0, v); vec4 near = texelFetch(map, ivec2(uv * vec2(${SIZE * SLICES}.0, ${SIZE}.0)), 0), soft = texture2D(map, uv);
          float inv = abs(soft.r - near.r) < 0.02 * near.r ? soft.r : near.r, d = inv > ${(1 / RANGE).toFixed(6)} ? 1.0 / inv : 0.0, yaw = float(s) * ${(2 * HALF).toFixed(6)} + a, r = d / cos(a);
          vec3 p = origin[s] + vec3(cos(yaw) * r, d * y, sin(yaw) * r); float h = p.y, far = r / ${RANGE}.0;
          vec3 low = vec3(0.07, 0.30, 0.52), body = mix(vec3(0.10, 0.78, 1.0), vec3(0.48, 0.55, 1.0), smoothstep(2.0, 9.0, h)); body = mix(body, vec3(0.95, 0.42, 0.85), smoothstep(9.0, 22.0, h));
          tone = vec4(mix(low, body, smoothstep(0.35, 0.9, h)) * (0.55 + 0.6 * near.g + 1.1 * exp(-age[s] * 9.0)), mix(1.0, 0.35, far)); if (h < 0.35) tone.a *= 0.8;
          gl_Position = d > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = clamp(scale * (h > 0.6 ? 150.0 : 110.0) / max(1.0, gl_Position.w), scale * 1.1, scale * 4.2);
        }`,
        fragmentShader:
          'varying vec4 tone; void main(){ vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = tone;\n#include <colorspace_fragment>\n}',
      }),
    );
    this.points.frustumCulled = false;
    this.points.layers.set(LAYER.sensed);
    this.points.visible = false;
    scene.add(this.points);
    this.boxes = [];
    this.tracks = [];
    this.frame = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    this.solid = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.colors = new Map();
  }

  start() {
    this.fresh = true;
    this.on = this.points.visible = true;
  }

  stop() {
    this.on = this.points.visible = false;
    for (const b of this.boxes) b.visible = false;
    this.tracks = [];
  }

  // x, y, z: where the scanner is now. One slice is measured per call, or all of them after a start.
  scan(renderer, x, y, z, dt, scale) {
    const { scene, camera, target } = this,
      old = { t: renderer.getRenderTarget(), m: scene.overrideMaterial, s: renderer.shadowMap.autoUpdate };
    for (let i = 0; i < SLICES; i++) this.age[i] += dt;
    this.points.material.uniforms.scale.value = scale;
    scene.overrideMaterial = depth;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor('#000', 0);
    target.scissorTest = true;
    for (let k = this.fresh ? SLICES : Math.max(1, Math.min(4, Math.round(dt * 60))); k > 0; k--) {
      const s = (this.turn = (this.turn + 1) % SLICES),
        yaw = s * 2 * HALF;
      this.origin[s].set(x, y, z);
      this.age[s] = 0;
      camera.position.set(x, y, z);
      camera.lookAt(x + Math.cos(yaw), y, z + Math.sin(yaw));
      camera.updateMatrixWorld();
      target.viewport.set(s * SIZE, 0, SIZE, SIZE);
      target.scissor.set(s * SIZE, 0, SIZE, SIZE);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    }
    this.fresh = false;
    renderer.setRenderTarget(old.t);
    scene.overrideMaterial = old.m;
    renderer.shadowMap.autoUpdate = old.s;
  }

  // list: [{ x, z, h, back, front, high, wide, color, name }] in scene units, `back` and `front` along its heading
  track(list) {
    this.tracks = list;
    for (let i = 0; i < Math.max(list.length, this.boxes.length); i++) {
      let b = this.boxes[i];
      const o = list[i];
      if (!o) {
        b.visible = false;
        continue;
      }
      if (!b) {
        b = this.boxes[i] = new THREE.Group();
        b.add(new THREE.LineSegments(this.frame), new THREE.Mesh(this.solid));
        b.children.forEach(c => {
          c.layers.set(LAYER.sensed);
          c.frustumCulled = false;
        });
        this.scene.add(b);
      }
      const m =
        this.colors.get(o.color) ??
        this.colors
          .set(o.color, [
            new THREE.LineBasicMaterial({ color: o.color, transparent: true, opacity: 0.95 }),
            new THREE.MeshBasicMaterial({
              color: o.color,
              transparent: true,
              opacity: 0.09,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          ])
          .get(o.color);
      b.children.forEach((c, j) => {
        c.material = m[j];
      });
      const mid = (o.front + o.back) / 2;
      b.visible = true;
      b.position.set(o.x + Math.cos(o.h) * mid, 0.1, o.z + Math.sin(o.h) * mid);
      b.rotation.y = -o.h;
      b.scale.set(o.front - o.back, o.high, o.wide);
    }
  }
}
