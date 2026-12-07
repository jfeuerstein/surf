// Ramp meshes built from the exact same swept cross-sections the physics uses, merged into one
// geometry per map (one draw call), with the wave-face shader (docs/ART.md): foam lip, face gradient,
// stripes along the line, banded light and the shared haze.
import * as THREE from 'three';
import { World } from '../sim/world';
import { S } from './units';
import { Theme } from './themes';
import { LOOK, LOOK_GLSL, stylize } from './look';

export function buildRampGeometry(world: World): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const kind: number[] = [];
  const idx: number[] = [];
  let vbase = 0;
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, k: number) => {
    // sim -> three
    pos.push(x * S, z * S, -y * S);
    nor.push(nx, nz, -ny);
    uv.push(u, v);
    kind.push(k);
  };
  for (let ri = 0; ri < world.ramps.length; ri++) {
    const r = world.ramps[ri];
    const def = world.defs[ri];
    const hidden = def.kind === 'hidden' ? 1 : 0;
    const n = r.n;
    // arc length along the ridge (metres)
    const along = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const dx = r.px[i] - r.px[i - 1], dy = r.py[i] - r.py[i - 1], dz = r.pz[i] - r.pz[i - 1];
      along[i] = along[i - 1] + Math.sqrt(dx * dx + dy * dy + dz * dz) * S;
    }
    const verts = [] as [number, number, number][][];
    for (let i = 0; i < n; i++) verts.push(world.crossVerts(r, i));
    // two sloped faces (k: 0 = left face, 1 = right face) and the base (2)
    for (let face = 0; face < 3; face++) {
      const start = vbase;
      for (let i = 0; i < n; i++) {
        const [R, L, B] = verts[i];
        const h = r.h[i], wl = r.wl[i], wr = r.wr[i];
        let a: [number, number, number], b: [number, number, number];
        let nx: number, ny: number, nz: number;
        if (face === 0) {
          const l = Math.sqrt(h * h + wl * wl);
          const mu = h / l, mw = wl / l;
          nx = mu * r.ux[i] + mw * r.wx[i]; ny = mu * r.uy[i] + mw * r.wy[i]; nz = mw * r.wz[i];
          a = R; b = L;
        } else if (face === 1) {
          const l = Math.sqrt(h * h + wr * wr);
          const mu = -h / l, mw = wr / l;
          nx = mu * r.ux[i] + mw * r.wx[i]; ny = mu * r.uy[i] + mw * r.wy[i]; nz = mw * r.wz[i];
          a = B; b = R;
        } else {
          nx = -r.wx[i]; ny = -r.wy[i]; nz = -r.wz[i];
          a = L; b = B;
        }
        const k = face + hidden * 4;
        push(a[0], a[1], a[2], nx, ny, nz, along[i], face === 1 ? 1 : 0, k);
        push(b[0], b[1], b[2], nx, ny, nz, along[i], face === 1 ? 0 : 1, k);
        vbase += 2;
      }
      for (let i = 0; i < n - 1; i++) {
        const p = start + i * 2;
        idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
      }
    }
    // end caps
    for (const end of [0, n - 1]) {
      const [R, L, B] = verts[end];
      const sgn = end === 0 ? -1 : 1;
      const nx = r.tx[end] * sgn, ny = r.ty[end] * sgn, nz = r.tz[end] * sgn;
      const k = 3 + hidden * 4;
      push(R[0], R[1], R[2], nx, ny, nz, along[end], 0, k);
      push(L[0], L[1], L[2], nx, ny, nz, along[end], 1, k);
      push(B[0], B[1], B[2], nx, ny, nz, along[end], 1, k);
      if (end === 0) idx.push(vbase, vbase + 1, vbase + 2);
      else idx.push(vbase, vbase + 2, vbase + 1);
      vbase += 3;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function rampMaterial(theme: Theme): THREE.ShaderMaterial {
  const c = (h: number) => new THREE.Color(h);
  return new THREE.ShaderMaterial({
    uniforms: {
      ...LOOK,
      uTop: { value: c(theme.rampTop) },
      uBottom: { value: c(theme.rampBottom) },
      uSide: { value: c(theme.rampSide) },
      uRidge: { value: c(theme.ridge) },
      uStripe: { value: c(theme.stripe) },
      uHidden: { value: c(theme.hidden) },
      uAmb: { value: theme.ambient },
      uLipGlow: { value: theme.lipGlow },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aKind;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vW;
      varying float vKind;
      void main() {
        vUv = uv;
        vN = normal;
        vKind = aKind;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${LOOK_GLSL}
      uniform vec3 uTop, uBottom, uSide, uRidge, uStripe, uHidden;
      uniform float uAmb, uLipGlow, uTime;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vW;
      varying float vKind;
      void main() {
        float k = mod(vKind, 4.0);
        float hidden = step(3.5, vKind);
        vec3 n = normalize(vN);
        vec3 V = normalize(cameraPosition - vW);
        float dist = length(cameraPosition - vW);
        float near = 1.0 - smoothstep(60.0, 260.0, dist);
        bool face = k < 1.5;
        // end caps a step lighter than the base so the front of a ramp reads as a shape, not a hole
        vec3 col = k > 2.5 ? mix(uSide, uBottom, 0.3) : uSide;
        float lip = 0.0;
        if (face) {
          float v = vUv.y; // 0 at the ridge, 1 at the base
          // a wave face: lit near the lip, the world's wave colour down the face, darker in the trough
          // (the lit shoulder is narrow so most of the face you ride reads as water, not paper)
          col = mix(uTop, uBottom, smoothstep(0.07, 0.42, v));
          col *= mix(1.0, 0.72, smoothstep(0.62, 1.0, v));
          // foam lip: a white band whose lower edge breaks up along the ramp, plus flecks under it
          float edge = 0.05 + 0.03 * lookNoise(vec2(vUv.x * 0.7, 1.0)) + 0.014 * lookNoise(vec2(vUv.x * 3.1, 7.0));
          float fv = fwidth(v) * 1.2;
          lip = 1.0 - smoothstep(edge - fv, edge + fv, v);
          float fleck = step(0.8, lookNoise(vec2(vUv.x * 1.3, v * 46.0))) * (1.0 - smoothstep(edge, edge + 0.07, v)) * near;
          // stripes along the line every 4 m that drop out before they would shimmer
          float s = vUv.x / 4.0;
          float f = fwidth(s);
          float ds = 0.5 - abs(fract(s) - 0.5); // distance to the nearest stripe, in stripes
          float line = (1.0 - smoothstep(0.015, 0.015 + f * 1.5, ds)) * (1.0 - smoothstep(0.25, 0.5, f));
          col = mix(col, uStripe, line * 0.35 * smoothstep(0.12, 0.3, v));
          if (hidden > 0.5) {
            float sh = 0.5 + 0.5 * sin(vUv.x * 0.8 - uTime * 6.0);
            col = mix(col, uHidden, 0.3 + 0.25 * sh);
          }
          col = mix(col, uRidge, max(lip, fleck * 0.6));
        }
        // screenprint light: banded half-Lambert from the sun, sky fill by facing
        float d = lookLight(n, uSunDir);
        float hemi = 0.5 + 0.5 * n.y;
        vec3 lit = col * (uAmb * mix(0.72, 1.0, hemi) + d * uSunCol * (1.0 - uAmb) * 1.15);
        lit += uRidge * lip * uLipGlow;
        float g = 1.0 - abs(dot(n, V));
        if (face) lit += uSunCol * pow(g, 4.0) * 0.1;
        lit += uRimCol * pow(g, 3.0) * uRim * 0.5;
        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        gl_FragColor.rgb = lookFog(gl_FragColor.rgb, vW);
        #include <colorspace_fragment>
      }`,
    side: THREE.FrontSide,
  });
}

export function buildBoxes(world: World, theme: Theme): THREE.Mesh | null {
  if (!world.boxes.length) return null;
  const geos: THREE.BufferGeometry[] = [];
  for (const b of world.boxes) {
    const g = new THREE.BoxGeometry((b.max.x - b.min.x) * S, (b.max.z - b.min.z) * S, (b.max.y - b.min.y) * S);
    g.translate(((b.max.x + b.min.x) / 2) * S, ((b.max.z + b.min.z) / 2) * S, (-(b.max.y + b.min.y) / 2) * S);
    geos.push(g);
  }
  const g = geos.length === 1 ? geos[0] : mergeSimple(geos);
  const m = new THREE.MeshStandardMaterial({ color: theme.rampTop, roughness: 0.8 });
  stylize(m);
  return new THREE.Mesh(g, m);
}

function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  let base = 0;
  for (const g of geos) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.getIndex()!;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
    base += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}
