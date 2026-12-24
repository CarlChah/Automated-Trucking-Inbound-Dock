// Turns the scene into the picture on the canvas: drawn once with smooth edges in light values above white, then the glow of
// lamps, then the tones of a camera. The glow is added in the last step, so the large picture is only touched once more.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const STEPS = 6, // sizes of the glow, each half of the one before
  WIDE = 1.15, // over 1 the glow reaches further around a lamp
  VERTEX = 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const pass = (uniforms, fragmentShader, more) =>
  new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: `uniform sampler2D from; uniform vec2 dot1; varying vec2 at;\n${fragmentShader}`,
      depthTest: false,
      depthWrite: false,
      ...more,
    }),
  );

export class Picture {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera });
    this.glow = true;
    this.strength = 0.3;
    this.threshold = 1;
    this.full = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.steps = Array.from(
      { length: STEPS },
      () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }),
    );
    const base = () => ({ from: { value: null }, dot1: { value: new THREE.Vector2() } });
    // what is brighter than white, at half the size
    this.bright = pass(
      { ...base(), threshold: { value: 1 } },
      `uniform float threshold;
      void main(){ vec3 c = min(texture2D(from, at).rgb, vec3(24.0)); float v = dot(c, vec3(0.299, 0.587, 0.114));
        gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.01, v), 1.0); }`,
    );
    this.down = pass(
      base(),
      `void main(){ vec3 c = texture2D(from, at).rgb * 0.5;
        c += (texture2D(from, at + dot1 * vec2(-1.0, -1.0)).rgb + texture2D(from, at + dot1 * vec2(1.0, -1.0)).rgb + texture2D(from, at + dot1 * vec2(-1.0, 1.0)).rgb + texture2D(from, at + dot1).rgb) * 0.125;
        gl_FragColor = vec4(c, 1.0); }`,
    );
    // back up: every size softened and added to the next larger one
    this.up = pass(
      base(),
      `void main(){ vec3 c = texture2D(from, at + dot1 * vec2(-1.0, 0.0)).rgb + texture2D(from, at + dot1 * vec2(1.0, 0.0)).rgb + texture2D(from, at + dot1 * vec2(0.0, -1.0)).rgb + texture2D(from, at + dot1 * vec2(0.0, 1.0)).rgb;
        c += 2.0 * (texture2D(from, at + dot1 * vec2(-0.5, -0.5)).rgb + texture2D(from, at + dot1 * vec2(0.5, -0.5)).rgb + texture2D(from, at + dot1 * vec2(-0.5, 0.5)).rgb + texture2D(from, at + dot1 * 0.5).rgb);
        gl_FragColor = vec4(c / 12.0 * ${WIDE.toFixed(2)}, 1.0); }`,
      { blending: THREE.AdditiveBlending, transparent: true },
    );
    this.last = pass(
      { ...base(), halo: { value: null }, strength: { value: 0 } },
      `uniform sampler2D halo; uniform float strength;
      void main(){ vec3 c = texture2D(from, at).rgb; if (strength > 0.0) c += texture2D(halo, at).rgb * strength; gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    );
  }

  resize(w, h, dpr) {
    [this.w, this.h] = [Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr))];
    this.full.setSize(this.w, this.h);
    this.steps.forEach((s, i) =>
      s.setSize(Math.max(1, Math.round(this.w / 2 ** (i + 1))), Math.max(1, Math.round(this.h / 2 ** (i + 1)))),
    );
  }

  // how smooth edges are: 0, 2 or 4 looks at every pixel
  smooth(samples) {
    if (this.full.samples === samples) return;
    this.full.samples = samples;
    this.full.dispose();
  }

  // part: [from, to] of the width, when only that part shows
  render(part) {
    const { renderer, full, steps } = this,
      auto = renderer.autoClear;
    full.scissorTest = !!part;
    if (part) full.scissor.set(Math.floor(part[0] * this.w), 0, Math.ceil((part[1] - part[0]) * this.w), this.h);
    renderer.setRenderTarget(full);
    renderer.render(this.scene, this.camera);
    if (this.glow) {
      this.bright.material.uniforms.threshold.value = this.threshold;
      this.step(this.bright, full, steps[0]);
      for (let i = 1; i < STEPS; i++) this.step(this.down, steps[i - 1], steps[i]);
      renderer.autoClear = false;
      for (let i = STEPS - 1; i > 0; i--) this.step(this.up, steps[i], steps[i - 1]);
      renderer.autoClear = auto;
    }
    const u = this.last.material.uniforms;
    u.halo.value = steps[0].texture;
    u.strength.value = this.glow ? this.strength : 0;
    this.step(this.last, full, null);
  }

  step(quad, from, to) {
    const u = quad.material.uniforms;
    u.from.value = from.texture;
    u.dot1.value.set(1 / from.width, 1 / from.height);
    this.renderer.setRenderTarget(to);
    quad.render(this.renderer);
  }
}
