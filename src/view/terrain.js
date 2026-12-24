import * as THREE from 'three';

// Where site points sit in the 3D scene, and the noise that keeps large surfaces from looking flat.
export const CX = 215,
  CY = 150; // site point at the center of the scene
export const X = x => x - CX,
  Z = y => y - CY;

// The same soft noise is needed at almost every pixel of ground and sky, so it is worked out once and kept as a picture that repeats.
const ACROSS = 16, // cells of the coarsest layer
  PIXELS = 1024;
function paintClouds() {
  const sum = new Float32Array(PIXELS * PIXELS),
    hash = (x, y) => {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
  for (let layer = 0, cells = ACROSS, a = 0.5; layer < 5; layer++, cells *= 2, a /= 2) {
    const grid = Float32Array.from({ length: cells * cells }, (_, i) =>
        hash((i % cells) + layer * 17, Math.floor(i / cells) + layer * 31),
      ),
      cell = PIXELS / cells,
      soft = Float32Array.from({ length: cell }, (_, i) => (i / cell) ** 2 * (3 - (2 * i) / cell));
    for (let y = 0; y < PIXELS; y++) {
      const v = soft[y % cell],
        up = Math.floor(y / cell) * cells,
        low = ((Math.floor(y / cell) + 1) % cells) * cells;
      for (let c = 0; c < cells; c++) {
        const next = (c + 1) % cells,
          left = grid[up + c] * (1 - v) + grid[low + c] * v,
          right = grid[up + next] * (1 - v) + grid[low + next] * v;
        for (let k = 0, i = y * PIXELS + c * cell; k < cell; k++, i++) sum[i] += a * (left + (right - left) * soft[k]);
      }
    }
  }
  const tones = new Uint8Array(sum.length);
  for (let i = 0; i < tones.length; i++) tones[i] = sum[i] * 255 + 0.5;
  const map = new THREE.DataTexture(tones, PIXELS, PIXELS, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  map.anisotropy = 4;
  return map;
}
export const clouds = { value: paintClouds() };

// GLSL. A shader that uses it needs `cloudMap: clouds` among its uniforms.
export const NOISE = `uniform sampler2D cloudMap;
  float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float cloud2(vec2 p){ return texture2D(cloudMap, p / ${ACROSS.toFixed(1)}).r; }`;
