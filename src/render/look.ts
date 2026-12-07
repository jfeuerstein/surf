// The shared look of a world: one set of uniforms (fog, sun, rim, light bands) and one GLSL chunk
// used by the custom shaders (ramps, sea, trail) and patched into every MeshStandardMaterial in the
// game by stylize(). One place decides how light and distance read, so nothing looks pasted in.
// See docs/ART.md "Rendering recipe".
import * as THREE from 'three';
import { Theme } from './themes';

/** Uniform objects shared by reference: changing a value here changes every material at once. */
export const LOOK = {
  uFogCol: { value: new THREE.Color() },
  uFogNear: { value: 200 },
  uFogFar: { value: 1400 },
  uFogBase: { value: -300 }, // sea level (m): haze thickens toward it
  uFogFall: { value: 0.006 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() },
  uRimCol: { value: new THREE.Color() },
  uRim: { value: 0.22 },
  uBands: { value: 3 },
};

/** Declarations and helpers for fragment shaders. Expects `cameraPosition` (three provides it). */
export const LOOK_GLSL = /* glsl */ `
uniform vec3 uFogCol, uSunDir, uSunCol, uRimCol;
uniform float uFogNear, uFogFar, uFogBase, uFogFall, uRim, uBands;
float lookHash(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float lookNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(lookHash(i), lookHash(i + vec2(1, 0)), u.x), mix(lookHash(i + vec2(0, 1)), lookHash(i + vec2(1, 1)), u.x), u.y);
}
// distance haze, thicker low down toward the sea, warmed toward the sun (aerial perspective)
float lookFogAmount(vec3 w) {
  float L = length(w - cameraPosition);
  float f = smoothstep(uFogNear, uFogFar, L);
  float low = exp(-max(w.y - uFogBase, 0.0) * uFogFall);
  return clamp(f + (1.0 - f) * low * smoothstep(uFogNear * 0.25, uFogFar, L) * 0.7, 0.0, 1.0);
}
vec3 lookFog(vec3 col, vec3 w) {
  vec3 d = normalize(w - cameraPosition);
  float s = pow(max(dot(d, uSunDir), 0.0), 8.0);
  return mix(col, mix(uFogCol, uSunCol, s * 0.35), lookFogAmount(w));
}
// half-Lambert squared (Valve), quantised into soft bands: the screenprint light
float lookLight(vec3 n, vec3 l) {
  float hl = dot(n, l) * 0.5 + 0.5;
  hl *= hl;
  float b = hl * uBands;
  float aa = fwidth(b) + 0.08;
  return (floor(b) + smoothstep(0.5 - aa, 0.5 + aa, fract(b))) / uBands;
}
`;

const DIRECT_LINE = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
const BANDED_PARS = THREE.ShaderChunk.lights_physical_pars_fragment.replace(DIRECT_LINE, 'float dotNL = lookLight( geometryNormal, directLight.direction );');
if (BANDED_PARS === THREE.ShaderChunk.lights_physical_pars_fragment) console.warn('stylize: lighting line not found (three changed)');

/**
 * Give a MeshStandardMaterial the world look: banded half-Lambert direct light, a rim in the sky
 * colour, and the shared haze instead of three's fog. Metals keep their reflections. Safe to call
 * twice; keeps any onBeforeCompile the material already had (deck patterns).
 */
export function stylize(m: THREE.Material, opts: { clipSea?: boolean } = {}) {
  const sm = m as THREE.MeshStandardMaterial;
  if (!sm.isMeshStandardMaterial || sm.userData.stylized) return;
  sm.userData.stylized = true;
  // scenery standing in the sea: drop everything under the surface per pixel, so the waterline is
  // exact at any distance instead of a depth test against the sea plane (which flickers far away)
  const clip = opts.clipSea ? 'if (vLookW.y < uFogBase) discard;\n' : '';
  const prev = sm.onBeforeCompile.bind(sm);
  const prevKey = sm.customProgramCacheKey.bind(sm);
  sm.onBeforeCompile = (s, r) => {
    prev(s, r);
    Object.assign(s.uniforms, LOOK);
    s.vertexShader = s.vertexShader
      .replace('#include <fog_pars_vertex>', '#include <fog_pars_vertex>\nvarying vec3 vLookW;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvLookW = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz + cameraPosition;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLookW;\n${LOOK_GLSL}`)
      .replace('#include <clipping_planes_fragment>', `${clip}#include <clipping_planes_fragment>`)
      .replace('#include <lights_physical_pars_fragment>', BANDED_PARS)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float lookFr = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += uRimCol * pow(lookFr, 3.0) * uRim;`,
      )
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = lookFog(gl_FragColor.rgb, vLookW);');
  };
  sm.customProgramCacheKey = () => prevKey() + (opts.clipSea ? '|look|sea' : '|look');
  sm.needsUpdate = true;
}

export function stylizeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => stylize(m));
  });
}

/** Point the shared uniforms at a world. seaY is the sea level in metres. */
export function setLook(t: Theme, seaY: number) {
  LOOK.uFogCol.value.setHex(t.fog);
  LOOK.uFogNear.value = t.fogNear;
  LOOK.uFogFar.value = t.fogFar;
  LOOK.uFogBase.value = seaY;
  LOOK.uSunDir.value.set(...t.sunDir).normalize();
  LOOK.uSunCol.value.setHex(t.sunColor);
  LOOK.uRimCol.value.setHex(t.skyHorizon);
  LOOK.uRim.value = t.rim;
  LOOK.uBands.value = t.bands;
}
