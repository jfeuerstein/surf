// Sky dome: three-stop gradient, a soft sun, optional stars. One draw call, follows the camera.
import * as THREE from 'three';
import { Theme } from './themes';

export function makeSky(theme: Theme): THREE.Mesh {
  const g = new THREE.SphereGeometry(3000, 32, 16);
  const c = (h: number) => new THREE.Color(h);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: c(theme.skyTop) },
      uHor: { value: c(theme.skyHorizon) },
      uBot: { value: c(theme.skyBottom) },
      uSun: { value: new THREE.Vector3(...theme.sunDir).normalize() },
      uSunCol: { value: c(theme.sunColor) },
      uStars: { value: theme.stars },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHor, uBot, uSun, uSunCol;
      uniform float uStars, uTime;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = y > 0.0 ? mix(uHor, uTop, pow(y, 0.55)) : mix(uHor, uBot, pow(-y, 0.4));
        float s = max(dot(d, uSun), 0.0);
        col += uSunCol * (pow(s, 900.0) * 3.0 + pow(s, 24.0) * 0.25);
        if (uStars > 0.0 && y > 0.05) {
          vec3 q = floor(d * 260.0);
          float h = hash(q);
          float tw = 0.6 + 0.4 * sin(uTime * 2.0 + h * 40.0);
          col += vec3(step(0.9975, h) * uStars * tw * smoothstep(0.05, 0.4, y));
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
