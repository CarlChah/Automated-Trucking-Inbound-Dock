// Snow that settles on the land, the trees and the roofs during a storm, and melts after it. Trucks keep their lanes open.
import * as THREE from 'three';
import { WEATHER } from '../config.js';
import { X, Z } from './terrain.js';
import { WORN } from './wear.js';

const FILL = 75, // minutes of storm until the ground is covered
  MELT = 200; // minutes until it is gone again

// Shared by every material below. cover: 0 to 1. tracks: where wheels go on this site.
export const snow = { cover: { value: 0 }, tracks: { value: new THREE.Texture() } };

// How much lies on the ground at a minute of the day, from 0 to 1.
export function settled(storm, t) {
  if (storm?.kind !== WEATHER.snow || t <= storm.from) return 0;
  const peak = Math.min(1, (Math.min(t, storm.to) - storm.from) / FILL);
  return Math.max(0, peak - Math.max(0, t - storm.to) / MELT);
}

const [ox, oz, w, d] = [X(WORN.x0), Z(WORN.y0), WORN.x1 - WORN.x0, WORN.y1 - WORN.y0].map(v => v.toFixed(1));
const TRACKS = `vec2 onSite = (onLand - vec2(${ox}, ${oz})) / vec2(${w}, ${d});
  float wheels = texture2D(snowTracks, vec2(onSite.x, 1.0 - onSite.y)).a;
  vec2 within = step(vec2(0.0), onSite) * step(onSite, vec2(1.0));
  lies *= 1.0 - 0.9 * smoothstep(0.04, 0.5, wheels) * within.x * within.y;`;

// GLSL for a material that already has `onLand`. most: the most that can lie there. tracks: wheels clear it.
export const snowOnGround = (most, tracks) => ({
  head: 'uniform float snowCover;\nuniform sampler2D snowTracks;',
  body: `if (snowCover > 0.0) {
    float patchy = 0.2 + 0.6 * cloud2(onLand / 23.0);
    float lies = smoothstep(patchy - 0.22, patchy + 0.22, snowCover * 1.1) * ${most.toFixed(2)};
    ${tracks ? TRACKS : ''}
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.83, 0.9), lies);
  }`,
  use: shader => Object.assign(shader.uniforms, { snowCover: snow.cover, snowTracks: snow.tracks }),
});

// For things that stand up: snow stays on the faces that look at the sky.
export function snowed(material, most = 0.9) {
  material.onBeforeCompile = shader => {
    shader.uniforms.snowCover = snow.cover;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float skyward;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nskyward = abs(objectNormal.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float skyward;\nuniform float snowCover;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.83, 0.9), snowCover * ${most.toFixed(2)} * smoothstep(0.3, 0.75, skyward));`,
      );
  };
  material.customProgramCacheKey = () => `snowed${most}`;
  return material;
}
