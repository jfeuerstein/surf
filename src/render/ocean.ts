// The sea far below the course. One big plane that follows the camera, shaded in a single pass:
// depth colour, a sky reflection by fresnel, wind ripples, printed foam lines, a sun glint broken
// into sparkles, and the shared haze so it melts into the horizon.
import * as THREE from 'three';
import { LOOK, LOOK_GLSL } from './look';

export interface OceanLook {
  deep: number;
  shallow: number;
  sky: number; // what the water reflects at grazing angles
  foam: number;
  sparkle: number; // 0..1 glint strength
}

export class Ocean {
  mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor(look: OceanLook) {
    const g = new THREE.PlaneGeometry(14000, 14000, 1, 1);
    g.rotateX(-Math.PI / 2);
    const c = (h: number) => new THREE.Color(h);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        ...LOOK,
        uDeep: { value: c(look.deep) },
        uShallow: { value: c(look.shallow) },
        uSky: { value: c(look.sky) },
        uFoam: { value: c(look.foam) },
        uSparkle: { value: look.sparkle },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${LOOK_GLSL}
        uniform vec3 uDeep, uShallow, uSky, uFoam;
        uniform float uSparkle, uTime;
        varying vec3 vW;
        // slope of one travelling wave: direction d, wavelength l, speed s, amplitude a
        vec2 wave(vec2 p, vec2 d, float l, float s, float a) {
          float k = 6.2831 / l;
          float ph = dot(d, p) * k - uTime * s * k;
          return d * (a * k * cos(ph));
        }
        void main() {
          vec3 toCam = cameraPosition - vW;
          float dist = length(toCam);
          vec3 V = toCam / dist;
          vec2 p = vW.xz;
          // ripples fade with distance so the far sea stays calm instead of shimmering
          float detail = 1.0 - smoothstep(150.0, 1000.0, dist);
          vec2 g = wave(p, vec2(0.8, 0.6), 38.0, 4.0, 0.9) + wave(p, vec2(-0.3, 0.95), 21.0, 3.0, 0.7)
                 + (wave(p, vec2(0.95, -0.3), 9.0, 2.0, 0.45) + wave(p, vec2(-0.7, -0.7), 5.3, 1.6, 0.3)) * detail;
          vec3 n = normalize(vec3(-g.x * 0.35, 1.0, -g.y * 0.35));
          float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
          vec3 col = mix(uDeep, uShallow, clamp(0.35 + g.x * 0.12, 0.0, 1.0));
          col = mix(col, uSky, clamp(fres * 0.9 + 0.06, 0.0, 1.0));
          // foam contour lines drifting on the swell, printed flat
          float fl = lookNoise(p * 0.012 + vec2(uTime * 0.01, 0.0)) * 6.0 + lookNoise(p * 0.05) * 0.8;
          float fw = fwidth(fl);
          float dl = 0.5 - abs(fract(fl) - 0.5);
          float foam = (1.0 - smoothstep(0.03, 0.03 + fw * 1.5, dl)) * (1.0 - smoothstep(0.3, 0.6, fw));
          col = mix(col, uFoam, foam * 0.5 * detail);
          // sun glint: a soft path plus sparkles where a ripple lines up exactly
          vec3 R = reflect(-V, n);
          float sd = max(dot(R, uSunDir), 0.0);
          col += uSunCol * pow(sd, 60.0) * 0.35;
          float sp = step(0.86, lookHash(floor(p * 0.6))) * pow(sd, 400.0);
          col += uSunCol * sp * 3.0 * uSparkle * detail;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          gl_FragColor.rgb = lookFog(gl_FragColor.rgb, vW);
          #include <colorspace_fragment>
        }`,
    });
    // drawn right after the sky and writing no depth: everything above the water simply covers it,
    // and scenery clips itself at the surface (stylize clipSea), so nothing z-fights the sea
    this.mat.depthWrite = false;
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -5;
  }

  /** Keep the plane under the camera (snapped so ripples don't swim) at the sea level y (m). */
  update(camPos: THREE.Vector3, seaY: number, time: number) {
    this.mesh.position.set(Math.round(camPos.x / 50) * 50, seaY, Math.round(camPos.z / 50) * 50);
    this.mat.uniforms.uTime.value = time;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
