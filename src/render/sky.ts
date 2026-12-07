// Sky dome: zenith-mid-horizon gradient (banded for some worlds), a haze band that equals the fog colour (so far ramps, the
// sea and the sky melt together), a sun disc with halo, stylised two-tone clouds with crisp edges,
// and optional stars. One draw call, follows the camera.
import * as THREE from 'three';
import { Theme } from './themes';

export function makeSky(theme: Theme): THREE.Mesh {
  const g = new THREE.SphereGeometry(3000, 48, 24);
  const c = (h: number) => new THREE.Color(h);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uZen: { value: c(theme.skyTop) },
      uMid: { value: c(theme.skyMid) },
      uHor: { value: c(theme.skyHorizon) },
      uBands: { value: theme.skyBands },
      uHaze: { value: c(theme.fog) },
      uBelow: { value: c(theme.skyBottom) },
      uSun: { value: new THREE.Vector3(...theme.sunDir).normalize() },
      uSunCol: { value: c(theme.sunColor) },
      uSunSize: { value: theme.sunSize },
      uCloud: { value: c(theme.cloud) },
      uCloudShade: { value: c(theme.cloudShade) },
      uCover: { value: theme.cloudCover },
      uStars: { value: theme.stars },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uFlashDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZen, uMid, uHor, uHaze, uBelow, uSun, uSunCol, uCloud, uCloudShade;
      uniform float uSunSize, uCover, uStars, uTime, uBands, uFlash;
      uniform vec3 uFlashDir;
      varying vec3 vDir;
      float h21(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        float up = max(y, 0.0);
        float t = pow(up, 0.5);
        if (uBands > 0.0) {
          // screenprint sky: flat bands with soft edges (Daybreak)
          float b = t * uBands;
          t = (floor(b) + smoothstep(0.46, 0.54, fract(b))) / uBands;
        }
        vec3 col = t < 0.5 ? mix(uHor, uMid, t * 2.0) : mix(uMid, uZen, t * 2.0 - 1.0);
        // haze hugs the horizon; below it the sky fades to the low colour (mostly hidden by the sea)
        col = mix(col, uHaze, exp(-up * 9.0));
        if (y < 0.0) col = mix(uHaze, uBelow, smoothstep(0.0, 0.3, -y));
        // sun: hard-edged disc, tight halo, wide warm glow
        float s = max(dot(d, uSun), 0.0);
        float disc = smoothstep(cos(uSunSize * 1.04), cos(uSunSize), s);
        col = mix(col, uSunCol * 1.6, disc);
        col += uSunCol * (pow(s, 64.0) * 0.45 + pow(s, 6.0) * 0.18);
        // clouds on a virtual plane: crisp edges, lit side toward the sun, fade near the horizon
        if (y > 0.0 && uCover > 0.0) {
          vec2 uv = d.xz / (y + 0.18) * 0.9 + vec2(uTime * 0.006, uTime * 0.002);
          float n = fbm(uv);
          float edge = 1.0 - uCover;
          float a = smoothstep(edge, edge + 0.06, n);
          float lit = fbm(uv - uSun.xz * 0.08) - n;
          vec3 cc = mix(uCloudShade, uCloud, smoothstep(-0.05, 0.05, -lit));
          cc += uSunCol * pow(s, 5.0) * 0.35;
          a *= smoothstep(0.0, 0.22, y) * (1.0 - disc);
          col = mix(col, cc, a);
        }
        // lightning: the cloud deck lights from inside around one direction, then the whole sky a little
        if (uFlash > 0.0) {
          float near = pow(max(dot(d, uFlashDir), 0.0), 6.0);
          col = mix(col, vec3(0.93, 0.96, 1.0), uFlash * (0.18 + 0.6 * near) * smoothstep(-0.05, 0.25, y));
        }
        if (uStars > 0.0 && y > 0.05) {
          vec3 q = floor(d * 260.0);
          float h = h21(q.xy + q.z * 17.0);
          float tw = 0.6 + 0.4 * sin(uTime * 2.0 + h * 40.0);
          col += vec3(step(0.9975, h) * uStars * tw * smoothstep(0.05, 0.4, y));
        }
        // dither so a smooth gradient never shows 8-bit steps
        col += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
