// Where site points sit in the 3D scene, and the noise that keeps large surfaces from looking flat.
export const CX = 215,
  CY = 150; // site point at the centre of the scene
export const X = x => x - CX,
  Z = y => y - CY;

export const NOISE = `float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
  float cloud2(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise2(p); p = p * 2.03 + 17.0; a *= 0.5; } return v; }`;
