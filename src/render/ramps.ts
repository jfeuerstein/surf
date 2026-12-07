// Ramp meshes built from the exact same swept cross-sections the physics uses, merged into one
// geometry per map (one draw call), with a stylised shader: height gradient, speed stripes along
// the ramp, a bright ridge line and fog.
import * as THREE from 'three';
import { World } from '../sim/world';
import { S } from './units';
import { Theme } from './themes';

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
      uTop: { value: c(theme.rampTop) },
      uBottom: { value: c(theme.rampBottom) },
      uSide: { value: c(theme.rampSide) },
      uRidge: { value: c(theme.ridge) },
      uStripe: { value: c(theme.stripe) },
      uHidden: { value: c(theme.hidden) },
      uSun: { value: new THREE.Vector3(...theme.sunDir).normalize() },
      uSunCol: { value: c(theme.sunColor) },
      uAmb: { value: theme.ambient },
      uFog: { value: c(theme.fog) },
      uFogNear: { value: theme.fogNear },
      uFogFar: { value: theme.fogFar },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aKind;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vW;
      varying float vKind;
      varying float vDist;
      void main() {
        vUv = uv;
        vN = normal;
        vKind = aKind;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uBottom, uSide, uRidge, uStripe, uHidden, uSun, uSunCol, uFog;
      uniform float uAmb, uFogNear, uFogFar, uTime;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vW;
      varying float vKind;
      varying float vDist;
      void main() {
        float k = mod(vKind, 4.0);
        float hidden = step(3.5, vKind);
        vec3 n = normalize(vN);
        float v = vUv.y;
        vec3 col;
        if (k < 1.5) {
          col = mix(uTop, uBottom, smoothstep(0.0, 1.0, v));
          // speed stripes every 4 m along the ramp, anti-aliased
          float s = vUv.x / 4.0;
          float f = fwidth(s);
          float line = 1.0 - smoothstep(0.0, f * 1.5, abs(fract(s) - 0.5) - 0.47);
          col = mix(col, uStripe, line * 0.35 * (1.0 - v * 0.5));
          // ridge and base edge lines
          float fv = fwidth(v);
          col = mix(col, uRidge, 1.0 - smoothstep(0.0, fv * 2.0 + 0.004, v - 0.01));
          col = mix(col, uSide, smoothstep(0.96, 1.0, v) * 0.6);
          if (hidden > 0.5) {
            float sh = 0.5 + 0.5 * sin(vUv.x * 0.8 - uTime * 6.0);
            col = mix(col, uHidden, 0.35 + 0.25 * sh);
          }
        } else {
          col = uSide;
        }
        float diff = max(dot(n, uSun), 0.0);
        float hemi = 0.5 + 0.5 * n.y;
        vec3 lit = col * (uAmb * (0.6 + 0.4 * hemi) + diff * uSunCol * (1.0 - uAmb) * 1.1);
        // rim to separate faces from the sky
        lit += uRidge * pow(1.0 - abs(n.y), 6.0) * 0.04;
        float fog = smoothstep(uFogNear, uFogFar, vDist);
        gl_FragColor = vec4(mix(lit, uFog, fog), 1.0);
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
  const m = new THREE.MeshLambertMaterial({ color: theme.rampTop, emissive: new THREE.Color(theme.glow).multiplyScalar(0.06) });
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
