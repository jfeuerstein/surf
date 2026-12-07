// Cheap speed effects (docs/ART.md, world rule 9): streaks around the camera that stretch with
// speed, and foam spray thrown off the board's rail. Both are one instanced draw each, animated in
// the vertex shader, so the CPU only writes a few numbers per frame.
import * as THREE from 'three';
import { LOOK, LOOK_GLSL } from './look';

/** Tapered quads in camera space that rush past; length and opacity scale with speed. */
export class Streaks {
  mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private travel = 0;

  constructor(n = 70) {
    const g = new THREE.InstancedBufferGeometry();
    // unit quad: x across (-1..1), y along (0..1)
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    const off = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.8 + Math.pow(Math.random(), 0.7) * 6;
      off.set([Math.cos(a) * r, Math.sin(a) * r * 0.85, Math.random() * 34, Math.random()], i * 4);
    }
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    g.instanceCount = n;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTravel: { value: 0 }, uLen: { value: 1 }, uAlpha: { value: 0 }, uCol: { value: new THREE.Color(0xffffff) } },
      vertexShader: /* glsl */ `
        attribute vec4 aOff;
        uniform float uTravel, uLen;
        varying float vA, vX;
        void main() {
          // each streak loops through a 34 m tunnel in front of the camera
          float z = -mod(aOff.z + uTravel * (0.8 + 0.4 * aOff.w), 34.0) - 0.5;
          vec2 rad = aOff.xy;
          vec2 tang = normalize(vec2(-rad.y, rad.x));
          float w = 0.018 * (0.6 + aOff.w);
          vec3 p = vec3(rad + tang * position.x * w, z + position.y * uLen * (0.6 + aOff.w));
          vA = position.y * smoothstep(-34.0, -24.0, z) * smoothstep(0.0, -3.0, z);
          vX = position.x;
          gl_Position = projectionMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha; uniform vec3 uCol;
        varying float vA, vX;
        void main() {
          float a = vA * (1.0 - vX * vX) * uAlpha;
          gl_FragColor = vec4(uCol, a);
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  /** k: 0..1 how fast (0 hides them). */
  update(k: number, dt: number) {
    this.travel += dt * (6 + k * 70);
    this.mat.uniforms.uTravel.value = this.travel;
    this.mat.uniforms.uLen.value = 0.6 + k * 4.5;
    this.mat.uniforms.uAlpha.value = k * 0.5;
    this.mesh.visible = k > 0.01;
  }
}

/**
 * Foam spray: a ring buffer of billboard droplets launched from the board's rail. Position over
 * time is solved in the vertex shader (start + v t + g t² / 2), so emitting is the only CPU work.
 */
export class Spray {
  mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private n: number;
  private head = 0;
  private start: THREE.InstancedBufferAttribute;
  private vel: THREE.InstancedBufferAttribute;
  private acc = 0;

  constructor(n = 320) {
    this.n = n;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    // start xyz + birth time; velocity xyz + size
    this.start = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-1e6), 4);
    this.vel = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.start.setUsage(THREE.DynamicDrawUsage);
    this.vel.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aStart', this.start);
    g.setAttribute('aVel', this.vel);
    g.instanceCount = n;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...LOOK, uTime: { value: 0 }, uLife: { value: 0.75 }, uFoam: { value: new THREE.Color(0xffffff) }, uShade: { value: new THREE.Color(0xbfe6ea) } },
      vertexShader: /* glsl */ `
        attribute vec4 aStart, aVel;
        uniform float uTime, uLife;
        varying vec2 vQ;
        varying float vAge;
        varying vec3 vW;
        void main() {
          float t = uTime - aStart.w;
          vAge = t / uLife;
          vec3 w = aStart.xyz + aVel.xyz * t + vec3(0.0, -9.0, 0.0) * t * t * 0.5;
          vW = w;
          float size = aVel.w * (0.6 + vAge * 0.8) * step(0.0, t) * step(vAge, 1.0);
          vec4 mv = viewMatrix * vec4(w, 1.0);
          mv.xy += position.xy * size;
          vQ = position.xy;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${LOOK_GLSL}
        uniform vec3 uFoam, uShade;
        varying vec2 vQ;
        varying float vAge;
        varying vec3 vW;
        void main() {
          float r = length(vQ);
          if (r > 1.0) discard;
          // a printed droplet: flat foam disc with a shaded lower crescent, no soft glow
          float edge = 1.0 - smoothstep(0.85, 1.0, r);
          float shade = smoothstep(0.1, 0.6, -vQ.y + 0.3 * vQ.x) * 0.8;
          vec3 c = mix(uFoam, uShade, shade);
          float a = edge * (1.0 - smoothstep(0.55, 1.0, vAge));
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          gl_FragColor.rgb = lookFog(gl_FragColor.rgb, vW);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  setColors(foam: number, shade: number) {
    this.mat.uniforms.uFoam.value.setHex(foam);
    this.mat.uniforms.uShade.value.setHex(shade);
  }

  /**
   * Emit for this frame. rate = droplets per second; at = rail point (m); dir = throw direction
   * (unit, m/s scale applied here); spread = random cone; size in metres.
   */
  emit(time: number, dt: number, rate: number, at: THREE.Vector3, dir: THREE.Vector3, speed: number, spread: number, size: number) {
    this.acc += rate * dt;
    while (this.acc >= 1) {
      this.acc -= 1;
      const i = this.head;
      this.head = (this.head + 1) % this.n;
      const j = Math.random() * 0.6;
      this.start.setXYZW(i, at.x + (Math.random() - 0.5) * 0.3, at.y, at.z + (Math.random() - 0.5) * 0.3, time - j * dt);
      const s = speed * (0.6 + Math.random() * 0.6);
      this.vel.setXYZW(
        i,
        dir.x * s + (Math.random() - 0.5) * spread,
        dir.y * s + Math.random() * spread * 0.8,
        dir.z * s + (Math.random() - 0.5) * spread,
        size * (0.6 + Math.random() * 0.8),
      );
    }
    this.start.needsUpdate = true;
    this.vel.needsUpdate = true;
  }

  update(time: number) {
    this.mat.uniforms.uTime.value = time;
  }

  clear() {
    this.start.array.fill(-1e6);
    this.start.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
