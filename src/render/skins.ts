// Procedural cosmetics: deck patterns (seeded, with wear and an optional effect) injected into the
// board's Deck material, suit recolours and prints, stickers, and holdable finishes.
import * as THREE from 'three';
import { ICON_DATA, IconName } from '../ui/icons';

/** One clock for every animated cosmetic (foil drift, glow pulses, sparkles); the view and the
 *  showcase set it each frame, thumbnails render at whatever it holds. */
export const FX_TIME = { value: 0 };

export interface PatternSpec {
  /** 0 solid, 1 stripes, 2 chevron, 3 dots, 4 camo, 5 fade, 6 marble, 7 waves, 8 checker, 9 sunburst,
   *  10 aloha, 11 redwood, 12 halftone, 13 flames, 14 contour, 15 wave scales, 16 tie-dye,
   *  17 tiger, 18 resin, 19 lightning, 20 plankton */
  kind: number;
  c1: number;
  c2: number;
  c3: number;
  seed: number; // 0..999
  wear: number; // 0 (mint) .. 1 (weathered)
  scale: number;
  /** Effect on the pattern's accent ink: 0 none, 1 holo foil, 2 glow, 3 metal leaf. */
  fx?: number;
}
export const PATTERN_KINDS = 21;

// rp_base(uv) returns the pattern colour and, in .a, how much of the accent ink is there (the part
// an effect acts on). uv.x runs nose to tail, uv.y rail to rail; the deck is about 3.6:1.
export const PATTERN_GLSL = /* glsl */ `
float rp_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rp_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rp_hash(i), rp_hash(i + vec2(1, 0)), u.x), mix(rp_hash(i + vec2(0, 1)), rp_hash(i + vec2(1, 1)), u.x), u.y);
}
float rp_fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * rp_noise(p); p *= 2.03; a *= 0.5; } return s; }
float rp_aa(float d, float w) { return 1.0 - smoothstep(-w, w, d); } // 1 inside (d < 0), soft edge
vec4 rp_base(vec2 uv, float kind, vec3 c1, vec3 c2, vec3 c3, float seed, float scl) {
  vec2 p = vec2(uv.x * 3.6, uv.y) * scl;
  float sr = seed * 0.001;
  float ang = sr * 6.2831;
  vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * (p - 0.5);
  vec3 col = c1;
  float m = 0.0;
  float t;
  if (kind < 0.5) { col = c1; }
  else if (kind < 1.5) { t = step(0.5, fract(q.x * 3.0 + sr * 7.0)); col = mix(c1, c2, t); m = step(0.92, fract(q.x * 3.0 + sr * 7.0)); col = mix(col, c3, m); }
  else if (kind < 2.5) { t = step(0.5, fract(p.x * 1.5 + abs(p.y - 0.5) * 1.5 + sr * 5.0)); col = mix(c1, c2, t); m = t; }
  else if (kind < 3.5) { vec2 g = fract(q * 5.0) - 0.5; float r = 0.18 + 0.12 * rp_hash(floor(q * 5.0) + sr); m = 1.0 - smoothstep(r, r + 0.03, length(g)); col = mix(c1, c2, m); }
  else if (kind < 4.5) { float n = rp_fbm(p * 2.2 + sr * 31.0); col = n < 0.42 ? c1 : (n < 0.55 ? c2 : c3); m = step(0.55, n); }
  else if (kind < 5.5) { t = smoothstep(0.0, 1.0, uv.x + (rp_noise(p * 3.0 + sr * 9.0) - 0.5) * 0.25); col = mix(c1, c2, t); m = smoothstep(0.6, 1.0, t); col = mix(col, c3, m * 0.5); }
  else if (kind < 6.5) { float n = rp_fbm(p * 1.6 + sr * 17.0); float v = abs(sin((p.x + n * 3.0) * 6.0)); col = mix(c1, c2, smoothstep(0.0, 0.25, v)); m = smoothstep(0.92, 1.0, v); col = mix(col, c3, m); }
  else if (kind < 7.5) { float w = sin(q.x * 10.0 + sin(q.y * 6.0 + sr * 12.0) * 1.5); col = mix(c1, c2, smoothstep(-0.2, 0.2, w)); m = smoothstep(0.85, 1.0, w); col = mix(col, c3, m); }
  else if (kind < 8.5) { vec2 g = floor(q * 4.0); t = mod(g.x + g.y, 2.0); col = mix(c1, c2, t); m = t; }
  else if (kind < 9.5) { vec2 d = p - vec2(1.8, 0.5) - vec2(sr - 0.5, 0.0); float a = atan(d.y, d.x); t = step(0.5, fract(a * 2.5 + sr * 3.0)); col = mix(c1, c2, t); m = 1.0 - smoothstep(0.1, 0.13, length(d) * 0.4); col = mix(col, c3, m); }
  else if (kind < 10.5) {
    // aloha: hibiscus blooms over leaves on a jittered grid, a screenprint key line round each petal
    vec2 g = q * 2.6 + sr * 13.0, id = floor(g), f = fract(g) - 0.5;
    vec2 o = (vec2(rp_hash(id), rp_hash(id + 7.3)) - 0.5) * 0.3;
    vec2 d = f - o;
    float rot = rp_hash(id + 3.1) * 6.2831;
    vec2 lc = d - 0.2 * vec2(cos(rot + 2.2), sin(rot + 2.2));
    vec2 lr = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * lc;
    float leaf = rp_aa(length(lr * vec2(1.0, 2.4)) - 0.2, 0.012);
    float vein = leaf * rp_aa(abs(lr.y) - 0.008, 0.006) * step(lr.x, 0.15);
    float a = atan(d.y, d.x) + rot, r = length(d);
    float edge = 0.17 + 0.055 * cos(a * 5.0) + 0.012 * cos(a * 15.0);
    float bloom = rp_aa(r - edge, 0.01);
    float key = rp_aa(abs(r - edge) - 0.008, 0.006);
    col = mix(c1, mix(c1, c3, 0.85), leaf);
    col = mix(col, c1 * 0.6, vein);
    col = mix(col, mix(c2 * 0.62, c2, smoothstep(0.02, 0.12, r)), bloom);
    col = mix(col, vec3(0.97, 0.95, 0.9), key * 0.85);
    float stamen = rp_aa(r - 0.03, 0.008);
    col = mix(col, vec3(1.0, 0.86, 0.35), stamen);
    m = bloom;
  }
  else if (kind < 11.5) {
    // redwood: balsa planks with a redwood stringer and rails, grain running nose to tail
    float y = uv.y;
    float grain = rp_fbm(vec2(uv.x * 3.0 + sr * 5.0, y * 70.0 + rp_noise(vec2(uv.x * 6.0, y * 9.0)) * 3.0));
    col = mix(c1, c1 * 0.82, smoothstep(0.45, 0.75, grain));
    float str = rp_aa(abs(y - 0.5) - 0.022, 0.003);
    float side = rp_aa(abs(abs(y - 0.5) - 0.22) - 0.007, 0.003);
    float rail = 1.0 - smoothstep(0.43, 0.437, abs(y - 0.5));
    m = clamp(str + side, 0.0, 1.0);
    vec3 red = mix(c2, c2 * 0.75, smoothstep(0.4, 0.8, grain));
    col = mix(col, red, max(m, 1.0 - rail));
    col = mix(col, c3, rp_aa(abs(abs(y - 0.5) - 0.022) - 0.0025, 0.002) * 0.8);
  }
  else if (kind < 12.5) {
    // halftone: a screenprint dot screen fading nose to tail, a solid sun disc in the accent ink
    float tt = clamp(uv.x * 1.15 - 0.05 + (rp_noise(p * 2.0 + sr * 7.0) - 0.5) * 0.2, 0.0, 1.0);
    vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p * 9.0;
    float r = sqrt(1.0 - tt) * 0.62;
    float dotm = rp_aa(length(fract(g) - 0.5) - r * 0.5, 0.04);
    col = mix(c1, c2, dotm);
    vec2 sd = p - vec2(1.15 + sr * 1.2, 0.5);
    m = rp_aa(length(sd) - 0.26, 0.008);
    float ring = rp_aa(abs(length(sd) - 0.33) - 0.018, 0.006);
    col = mix(col, c3, max(m, ring));
  }
  else if (kind < 13.5) {
    // flames: hot-rod flames licking back from the nose, a yellow core and a pinstripe key line
    float yy = uv.y - 0.5;
    float s = abs(sin((yy * 3.2 + sr) * 3.14159 + uv.x * 5.0));
    float L = 0.2 + 0.36 * pow(s, 0.55) + 0.04 * sin(yy * 21.0 + sr * 9.0);
    float d = uv.x - L;
    float flame = rp_aa(d, 0.004);
    float core = rp_aa(uv.x - L * 0.66, 0.006);
    float pin = rp_aa(abs(d + 0.012) - 0.0035, 0.002);
    col = mix(c1, c2, flame);
    col = mix(col, c3, core * flame);
    col = mix(col, vec3(0.98, 0.96, 0.9), pin);
    m = flame;
  }
  else if (kind < 14.5) {
    // contour: a bathymetry chart, depth tint and anti-aliased contour lines every tenth
    float n = rp_fbm(p * 1.25 + sr * 13.0);
    col = mix(c1, c2, smoothstep(0.32, 0.68, n));
    float v = n * 11.0;
    float l = abs(fract(v) - 0.5) / max(fwidth(v), 1e-4);
    float major = step(4.5, mod(floor(v + 0.5), 5.0));
    m = 1.0 - smoothstep(0.0, 1.0 + major, l);
    col = mix(col, c3, m * 0.9);
  }
  else if (kind < 15.5) {
    // wave scales (seigaiha): rows of concentric arcs, the lower row overlapping the one above
    vec2 s = q * 3.2 + vec2(sr * 4.0, 0.0);
    float best = 9.0;
    float j0 = floor((s.y - 1.0) * 2.0);
    for (int k = 0; k < 5; k++) {
      float j = j0 + float(k);
      float cy = j * 0.5;
      float off = mod(j, 2.0) * 1.0;
      float cx = floor((s.x - off) * 0.5 + 0.5) * 2.0 + off;
      for (int e = -1; e <= 1; e++) {
        vec2 c = vec2(cx + float(e) * 2.0, cy);
        float d = length(s - c);
        if (d < 1.0 && best > 8.0) best = d;
      }
    }
    float rings = fract(best * 4.0);
    col = mix(c1, c2, step(0.5, rings));
    m = rp_aa(1.0 - best - 0.07, 0.01);
    col = mix(col, c3, m);
  }
  else if (kind < 16.5) {
    // tie-dye: a spiral bleeding outward from an off-centre knot
    vec2 d = (p - vec2(1.6 + sr, 0.5)) * vec2(1.0, 1.4);
    float a = atan(d.y, d.x), r = length(d);
    float n = rp_fbm(p * 2.0 + sr * 11.0);
    float v = sin(a * 3.0 + r * 9.0 + n * 4.0);
    col = mix(c1, c2, smoothstep(-0.35, 0.35, v));
    m = smoothstep(0.55, 0.95, sin(a * 3.0 + r * 9.0 + n * 4.0 + 1.9));
    col = mix(col, c3, m);
    col = mix(col, vec3(1.0), 0.12 * (1.0 - smoothstep(0.0, 0.15, r)));
  }
  else if (kind < 17.5) {
    // tiger: tapered organic stripes across the deck
    float wob = rp_fbm(vec2(p.x * 1.4, p.y * 3.0) + sr * 21.0);
    float s = p.x * 3.4 + wob * 2.6;
    float taper = 0.18 + 0.2 * (1.0 - abs(uv.y - 0.5) * 2.0) * rp_noise(vec2(floor(s), sr * 50.0));
    float d = abs(fract(s) - 0.5) - taper;
    m = rp_aa(d, 0.025);
    col = mix(c1, c2, m);
    col = mix(col, c3, rp_aa(abs(d + 0.05) - 0.012, 0.01) * 0.6);
  }
  else if (kind < 18.5) {
    // resin: an acid-splash resin tint, cells of colour with dark lap lines between them
    vec2 g = q * 3.0 + sr * 9.0, gi = floor(g), gf = fract(g);
    float f1 = 9.0, f2 = 9.0; vec2 id = gi;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 pt = o + vec2(rp_hash(gi + o), rp_hash(gi + o + 19.0)) * 0.85 + 0.075;
      float dd = length(pt - gf);
      if (dd < f1) { f2 = f1; f1 = dd; id = gi + o; } else if (dd < f2) f2 = dd;
    }
    float h = rp_hash(id + 5.0);
    col = h < 0.45 ? c1 : (h < 0.8 ? c2 : c3);
    m = step(0.8, h);
    col *= 0.88 + 0.22 * rp_noise(gf * 3.0 + id);
    col = mix(col, col * 0.35, 1.0 - smoothstep(0.02, 0.06, f2 - f1));
  }
  else if (kind < 19.5) {
    // lightning: a forked bolt down the deck over storm cloud
    float n = rp_fbm(p * 1.6 + sr * 7.0);
    col = mix(c1, c2, smoothstep(0.35, 0.75, n) * 0.55);
    float x = uv.x * 14.0;
    float j0 = rp_hash(vec2(floor(x), sr * 91.0)) - 0.5, j1 = rp_hash(vec2(floor(x) + 1.0, sr * 91.0)) - 0.5;
    float by = 0.5 + mix(j0, j1, fract(x)) * 0.34;
    float fx2 = uv.x * 22.0;
    float k0 = rp_hash(vec2(floor(fx2), sr * 37.0 + 3.0)) - 0.5, k1 = rp_hash(vec2(floor(fx2) + 1.0, sr * 37.0 + 3.0)) - 0.5;
    float fy = by + (uv.x - 0.35) * 0.9 + mix(k0, k1, fract(fx2)) * 0.12;
    float fork = step(0.35, uv.x) * step(uv.x, 0.75);
    float d = min(abs(uv.y - by), mix(9.0, abs(uv.y - fy), fork));
    float core = rp_aa(d - 0.006, 0.004);
    float glow = exp(-d * 28.0);
    col = mix(col, c3, glow * 0.6);
    col = mix(col, vec3(1.0), core);
    m = clamp(core + glow * 0.8, 0.0, 1.0);
  }
  else {
    // plankton: bioluminescent veins and drifting points of light on dark water
    float n1 = rp_noise(p * 2.4 + sr * 17.0), n2 = rp_noise(p * 5.1 + 7.0 + sr * 3.0);
    float v = abs(n1 - 0.5) + abs(n2 - 0.5) * 0.45;
    float vein = 1.0 - smoothstep(0.015, 0.06, v);
    vec2 g = p * 11.0, gi = floor(g);
    vec2 o = vec2(rp_hash(gi), rp_hash(gi + 9.1)) * 0.7 + 0.15;
    float dots = rp_aa(length(fract(g) - o) - 0.08 * rp_hash(gi + 2.0), 0.03) * step(0.6, rp_hash(gi + 4.4));
    col = mix(c1, c2, vein);
    col = mix(col, c3, dots);
    col = mix(col, c1 * 1.6, (1.0 - vein) * smoothstep(0.4, 0.7, rp_fbm(p + sr)) * 0.3);
    m = clamp(vein + dots, 0.0, 1.0);
  }
  return vec4(col, m);
}
// wear: scuffs and dulling grow with the wear float; returns how much was scuffed away
float rp_wear(inout vec3 col, vec2 uv, float seed, float wear) {
  float sr = seed * 0.001;
  float scuff = rp_fbm(uv * vec2(40.0, 12.0) + sr * 50.0);
  float scratch = smoothstep(0.97, 1.0, abs(sin(uv.x * 220.0 + rp_noise(uv * 30.0) * 8.0)));
  float m = smoothstep(1.0 - wear * 0.75 - 0.001, 1.0, scuff) + scratch * wear * 0.6;
  m = clamp(m, 0.0, 1.0);
  col = mix(col, vec3(0.82, 0.8, 0.76), m * 0.8);
  col *= 1.0 - wear * 0.18;
  return m;
}
// thin-film colours (holo foil, pearl): f is 1 at grazing angles
vec3 rp_film(float f, float shift) { return 0.55 + 0.45 * cos(6.2831 * (f * 1.4 + shift + vec3(0.0, 0.33, 0.67))); }`;

// sticker glyph index (save data) -> game-icons glyph; the UI draws the same table
export const STICKER_GLYPHS: IconName[] = ['g_wave', 'g_sun', 'g_bolt', 'g_eye', 'g_cloud', 'g_trident', 'g_palm', 'g_turtle', 'g_shell', 'g_jelly', 'g_octo', 'g_star', 'g_gull', 'g_lighthouse', 'g_skull', 'g_crab', 'g_fin', 'g_van', 'g_crest', 'g_board'];
export interface StickerSpec {
  glyph: number;
  color: number;
  /** 0 vinyl, 1 holo, 2 gold foil */
  finish?: number;
  /** Die-cut round the glyph instead of a disc. */
  cut?: boolean;
}

const stickerTex = new Map<string, THREE.CanvasTexture>();
/** Light sticker colours take a dark glyph (a cream glyph on a pale disc vanishes). */
export function stickerPale(color: number): boolean {
  const r = (color >> 16) & 255, gg = (color >> 8) & 255, b = color & 255;
  return 0.299 * r + 0.587 * gg + 0.114 * b > 200;
}
/** A die-cut vinyl sticker: white border, a coloured disc (or the glyph itself, die-cut), a game-icons
 *  glyph. Cached per look. */
export function stickerTexture(st: StickerSpec): THREE.CanvasTexture {
  const k = `${st.glyph}:${st.color}:${st.finish ?? 0}:${st.cut ? 1 : 0}`;
  let t = stickerTex.get(k);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const hexc = '#' + st.color.toString(16).padStart(6, '0');
  const ink = st.finish === 2 ? '#e7c35a' : hexc;
  const pale = !st.finish && stickerPale(st.color);
  const [w, body] = ICON_DATA[STICKER_GLYPHS[st.glyph] ?? 'g_wave'];
  const paths = [...body.matchAll(/ d="([^"]+)"/g)].map((m) => new Path2D(m[1]));
  if (st.cut) {
    // the glyph cut out with a thick white margin, the glyph in the sticker colour
    const sc = 196 / w;
    g.save();
    g.translate(30, 30);
    g.scale(sc, sc);
    g.lineJoin = 'round';
    g.lineWidth = 26 / sc;
    g.strokeStyle = '#fbf8f0';
    g.fillStyle = '#fbf8f0';
    for (const p of paths) {
      g.stroke(p);
      g.fill(p);
    }
    g.fillStyle = 'rgba(14,20,27,0.25)';
    g.translate(4 / sc, 4 / sc);
    for (const p of paths) g.fill(p);
    g.translate(-4 / sc, -4 / sc);
    g.fillStyle = ink;
    for (const p of paths) g.fill(p);
    if (pale) {
      // a pale glyph on the white margin needs a line to read
      g.lineWidth = 7 / sc;
      g.strokeStyle = 'rgba(14,20,27,0.55)';
      for (const p of paths) g.stroke(p);
    }
    g.restore();
  } else {
    g.beginPath();
    g.arc(128, 128, 122, 0, Math.PI * 2);
    g.fillStyle = '#fbf8f0';
    g.fill();
    g.beginPath();
    g.arc(128, 128, 104, 0, Math.PI * 2);
    g.fillStyle = ink;
    g.fill();
    const sc = 150 / w;
    for (const [dx, col] of [[5, pale ? 'rgba(255,255,255,0.5)' : 'rgba(14,20,27,0.28)'], [0, pale ? '#0e141b' : '#fbf8f0']] as const) {
      g.save();
      g.translate(53 + dx, 53 + dx);
      g.scale(sc, sc);
      g.fillStyle = col;
      for (const p of paths) g.fill(p);
      g.restore();
    }
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  stickerTex.set(k, t);
  return t;
}

/** The decal material for a sticker: vinyl, holographic (thin film that shifts with the angle) or
 *  gold foil (metal). */
export function stickerMaterial(st: StickerSpec): THREE.MeshStandardMaterial {
  const base = { map: stickerTexture(st), transparent: true, alphaTest: 0.02, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false };
  let m: THREE.MeshStandardMaterial;
  if (st.finish === 1) m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.22, metalness: 0.55, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [180, 620] });
  else if (st.finish === 2) m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.24, metalness: 0.9 });
  else m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.38, metalness: 0 });
  m.name = 'Sticker';
  return m;
}

export function applyDeckPattern(mat: THREE.MeshStandardMaterial, spec: PatternSpec): void {
  const u = {
    uKind: { value: spec.kind },
    uC1: { value: new THREE.Color(spec.c1) },
    uC2: { value: new THREE.Color(spec.c2) },
    uC3: { value: new THREE.Color(spec.c3) },
    uSeed: { value: spec.seed },
    uWear: { value: spec.wear },
    uScale: { value: spec.scale },
    uFx: { value: spec.fx ?? 0 },
    uTime: FX_TIME,
  };
  mat.defines = { ...(mat.defines ?? {}), USE_UV: '' };
  mat.roughness = 0.45 + spec.wear * 0.35;
  mat.metalness = 0.05;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uKind, uSeed, uWear, uScale, uFx, uTime;\nuniform vec3 uC1, uC2, uC3;\n${PATTERN_GLSL}\nfloat rpMask = 0.0;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec4 rpc = rp_base(vUv, uKind, uC1, uC2, uC3, uSeed, uScale);
          vec3 col = rpc.rgb;
          rpMask = rpc.a;
          if (uFx > 0.5 && uFx < 1.5) {
            // holo foil: thin-film colour on the accent ink, drifting slowly and turning with the view
            float fr = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
            vec3 film = rp_film(fr, vUv.x * 2.0 + vUv.y * 0.6 - uTime * 0.05);
            col = mix(col, film * mix(vec3(1.0), col * 1.6, 0.25), rpMask * 0.85);
          }
          float scuff = rp_wear(col, vUv, uSeed, uWear);
          rpMask *= 1.0 - scuff;
          diffuseColor.rgb = col;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (uFx > 0.5 && uFx < 1.5) roughnessFactor = mix(roughnessFactor, 0.2, rpMask);
        if (uFx > 2.5) roughnessFactor = mix(roughnessFactor, 0.16 + 0.1 * rp_noise(vUv * 90.0), rpMask);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        if (uFx > 0.5 && uFx < 1.5) metalnessFactor = mix(metalnessFactor, 0.55, rpMask);
        if (uFx > 2.5) metalnessFactor = mix(metalnessFactor, 1.0, rpMask);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uFx > 1.5 && uFx < 2.5) totalEmissiveRadiance += uC3 * rpMask * (0.85 + 0.35 * sin(uTime * 2.2 - vUv.x * 9.0));`,
      );
  };
  mat.customProgramCacheKey = () => 'deckpattern2';
  mat.userData.patternUniforms = u;
  mat.needsUpdate = true;
}

export interface SuitPrint {
  kind: number; // a tiling pattern kind (stripes, dots, camo, waves, aloha, wave scales, tiger, lightning, plankton...)
  c1: number;
  c2: number;
  c3: number;
  scale?: number;
}
export interface SuitSpec {
  suit: number;
  accent: number;
  helmet: number;
  visor: number;
  glove: number;
  boot: number;
  metal?: number; // 0..1 sheen on helmet
  /** A printed wetsuit: the pattern replaces the Suit colour (projected in the body's own space, so it
   *  moves with the rider). */
  print?: SuitPrint;
  /** 1 holo foil sheen on the suit, 2 glowing accent panels that pulse, 3 chrome helmet and accents. */
  fx?: number;
}

export const SUIT_DEFAULT: SuitSpec = { suit: 0x1d2b3a, accent: 0x29d3c4, helmet: 0xf2f2ee, visor: 0x101418, glove: 0x23272c, boot: 0x2b2f35 };

type PrintUniforms = {
  uPrOn: { value: number };
  uPrKind: { value: number };
  uPrC1: { value: THREE.Color };
  uPrC2: { value: THREE.Color };
  uPrC3: { value: THREE.Color };
  uPrScale: { value: number };
  uPrFx: { value: number };
  uPrGlow: { value: number };
  uTime: { value: number };
};

const PRINT_COLOR = /* glsl */ `
{
  float prMask = 0.0;
  if (uPrOn > 0.5) {
    // triplanar in the bind pose: three projections blended by the normal
    vec3 w = pow(abs(normalize(vPrNrm)), vec3(4.0));
    w /= (w.x + w.y + w.z);
    vec3 P = vPrPos * uPrScale;
    vec4 a = rp_base(vec2(P.z / 3.6, P.y), uPrKind, uPrC1, uPrC2, uPrC3, 0.0, 1.0);
    vec4 b = rp_base(vec2(P.x / 3.6, P.y), uPrKind, uPrC1, uPrC2, uPrC3, 0.0, 1.0);
    vec4 c = rp_base(vec2(P.x / 3.6, P.z), uPrKind, uPrC1, uPrC2, uPrC3, 0.0, 1.0);
    vec4 pr = a * w.x + b * w.z + c * w.y;
    diffuseColor.rgb = pr.rgb;
    prMask = pr.a;
  }
  if (uPrFx > 0.5 && uPrFx < 1.5) {
    float fr = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    diffuseColor.rgb = mix(diffuseColor.rgb, rp_film(fr, vPrPos.y * 1.5 - uTime * 0.05) * (0.6 + 0.6 * diffuseColor.rgb), 0.35 + 0.4 * prMask);
  }
  prGlow = uPrGlow * (0.75 + 0.45 * sin(uTime * 3.0 - vPrPos.y * 7.0));
}`;

/** Patch a suit material once (print, foil, glow); later calls only change the values. */
function patchPrint(m: THREE.MeshStandardMaterial): PrintUniforms {
  const have = m.userData.print as PrintUniforms | undefined;
  if (have) return have;
  const u: PrintUniforms = {
    uPrOn: { value: 0 },
    uPrKind: { value: 0 },
    uPrC1: { value: new THREE.Color() },
    uPrC2: { value: new THREE.Color() },
    uPrC3: { value: new THREE.Color() },
    uPrScale: { value: 2 },
    uPrFx: { value: 0 },
    uPrGlow: { value: 0 },
    uTime: FX_TIME,
  };
  m.userData.print = u;
  const prev = m.onBeforeCompile.bind(m);
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    prev(s, r);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPrPos;\nvarying vec3 vPrNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPrPos = position;\nvPrNrm = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uPrOn, uPrKind, uPrScale, uPrFx, uPrGlow, uTime;\nuniform vec3 uPrC1, uPrC2, uPrC3;\nvarying vec3 vPrPos;\nvarying vec3 vPrNrm;\n${PATTERN_GLSL}\nfloat prGlow = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PRINT_COLOR}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * prGlow;');
  };
  m.customProgramCacheKey = () => prevKey() + '|print';
  m.needsUpdate = true;
  return u;
}

export function applySuit(byName: Map<string, THREE.MeshStandardMaterial[]>, s: SuitSpec) {
  const set = (k: string, c: number, rough?: number, metal?: number) => {
    for (const m of byName.get(k) ?? []) {
      m.color.setHex(c);
      if (rough !== undefined) m.roughness = rough;
      if (metal !== undefined) m.metalness = metal;
    }
  };
  const chrome = s.fx === 3;
  set('Suit', s.suit, 0.55, 0);
  set('Accent', s.accent, chrome ? 0.14 : 0.4, chrome ? 0.95 : 0);
  set('Helmet', s.helmet, chrome ? 0.1 : 0.25, chrome ? 1 : s.metal ?? 0.1);
  set('Visor', s.visor, 0.05, 0.6);
  set('Glove', s.glove, 0.7);
  set('Boot', s.boot, 0.6);
  for (const m of byName.get('Suit') ?? []) {
    const u = patchPrint(m);
    u.uPrOn.value = s.print ? 1 : 0;
    if (s.print) {
      u.uPrKind.value = s.print.kind;
      u.uPrC1.value.setHex(s.print.c1);
      u.uPrC2.value.setHex(s.print.c2);
      u.uPrC3.value.setHex(s.print.c3);
      u.uPrScale.value = 2 * (s.print.scale ?? 1);
    }
    u.uPrFx.value = s.fx === 1 ? 1 : 0;
    u.uPrGlow.value = 0;
    if (s.fx === 1) m.metalness = 0.35;
  }
  for (const m of byName.get('Accent') ?? []) {
    const u = patchPrint(m);
    u.uPrOn.value = 0;
    u.uPrFx.value = 0;
    u.uPrGlow.value = s.fx === 2 ? 1.6 : 0;
  }
}

export interface FinishSpec {
  handle: number;
  blade: number;
  metal: number;
  rough: number;
  glow?: number;
  /** Blade pattern: 0 brushed, 1 tide (damascus waves), 2 ember (heat tint), 3 pearl (thin film),
   *  4 abyss (glowing veins), 5 gilt (hammered), 6 tidal glass (candy swirl; phase by seed),
   *  7 sunset fade (fade % by seed), 8 salt fired (blue share by seed), 9 stormglass (glowing crackle). */
  kind?: number;
  seed?: number; // pattern seed 0..999: moves the pattern on the blade
  wear?: number; // 0..1: scratches and dull patches
  blade2?: number; // second blade colour (tidal glass)
  amt?: number; // a seed-set amount: fade share, blue threshold, pearl sheen
}

const FIN_PARS = /* glsl */ `
uniform float uFinKind, uFinSeed, uFinWear, uFinAmt, uTime;
uniform vec3 uFinC2;
varying vec3 vFinPos;
float fin_hash(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float fin_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fin_hash(i), fin_hash(i + vec2(1, 0)), u.x), mix(fin_hash(i + vec2(0, 1)), fin_hash(i + vec2(1, 1)), u.x), u.y);
}`;

const FIN_COLOR = /* glsl */ `
float finGlow = 0.0;
float finRough = 0.0;
{
  // q is in centimetres of the blade (models are in metres); the seed slides the pattern window
  vec2 q = vFinPos.xy * 100.0 + vec2(fract(uFinSeed * 0.0731), fract(uFinSeed * 0.0317)) * 40.0;
  vec3 base = diffuseColor.rgb;
  float fr = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  if (uFinKind < 0.5) {
    // brushed steel: fine streaks along the blade
    diffuseColor.rgb *= 0.88 + 0.18 * fin_noise(vec2(q.x * 9.0, q.y * 0.25));
  } else if (uFinKind < 1.5) {
    // tide: damascus lines folded through the steel, about one per centimetre
    float w = sin((q.y * 0.8 + sin(q.x * 1.3 + q.y * 0.35) * 1.1 + fin_noise(q * 0.7) * 1.4) * 6.2831);
    float l = smoothstep(0.1, 0.6, w);
    diffuseColor.rgb = mix(base, base * vec3(0.32, 0.42, 0.46), l);
    finRough = 0.12 * l;
  } else if (uFinKind < 2.5) {
    // ember: temper colours, straw to plum to blue, in bands along the blade
    float h = abs(fract(q.y * 0.11 + q.x * 0.06 + fin_noise(q * 0.4) * 0.35) - 0.5) * 2.0;
    vec3 heat = h < 0.5 ? mix(vec3(0.98, 0.74, 0.3), vec3(0.78, 0.24, 0.36), h * 2.0) : mix(vec3(0.78, 0.24, 0.36), vec3(0.18, 0.3, 0.9), h * 2.0 - 1.0);
    diffuseColor.rgb = mix(base, heat, 0.85);
  } else if (uFinKind < 3.5) {
    // pearl: thin-film colours that move with the viewing angle
    vec3 film = 0.55 + 0.45 * cos(6.2831 * (fr * 1.3 + q.y * 0.06 + fin_noise(q * 0.35) * 0.6 + vec3(0.0, 0.33, 0.67)));
    diffuseColor.rgb = mix(base, film, 0.6);
  } else if (uFinKind < 4.5) {
    // abyss: near-black steel with veins that glow in the finish colour
    float v = abs(fin_noise(q * 0.55) - 0.5) + abs(fin_noise(q * 1.5 + 7.0) - 0.5) * 0.45;
    float vein = 1.0 - smoothstep(0.02, 0.09, v);
    diffuseColor.rgb = mix(base * 0.12, base, vein);
    finGlow = vein;
  } else if (uFinKind < 5.5) {
    // gilt: hammered facets (nearest of a jittered grid), each catching the light on its own
    vec2 g = q * 1.8, gi = floor(g), gf = fract(g);
    float best = 9.0; vec2 id = gi;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 pt = o + vec2(fin_hash(gi + o), fin_hash(gi + o + 17.0)) * 0.8 + 0.1;
      float d = dot(pt - gf, pt - gf);
      if (d < best) { best = d; id = gi + o; }
    }
    diffuseColor.rgb *= 0.72 + 0.45 * fin_hash(id);
    finRough = 0.14 * (fin_hash(id + 3.0) - 0.5);
  } else if (uFinKind < 6.5) {
    // tidal glass: two candy colours swirled through clear lacquer, glitter caught in it
    vec2 w = q * 0.2;
    float n = fin_noise(w * 2.0 + fin_noise(w * 3.0 + 4.0) * 1.8);
    float m2 = fin_noise(w * 5.0 + n * 2.5);
    float band = smoothstep(0.32, 0.68, n + (m2 - 0.5) * 0.5);
    vec3 c = mix(base, uFinC2, band);
    c = mix(c, c * 1.45 + 0.04, fr * 0.6);
    if (uFinAmt > 0.5) c = mix(c, 0.5 + 0.5 * cos(6.2831 * (fr * 1.2 + n * 0.8 + vec3(0.0, 0.33, 0.67))) * 0.5, 0.35 * fr + 0.15);
    vec2 cell = floor(q * 5.0);
    float sp = step(0.975, fin_hash(cell)) * (0.55 + 0.45 * sin(uTime * 3.0 + fin_hash(cell + 2.0) * 40.0));
    diffuseColor.rgb = c + sp * 0.7;
    finRough = -0.1;
  } else if (uFinKind < 7.5) {
    // sunset fade: straw yellow to coral pink to violet up the blade; the seed sets how far it runs
    vec2 cm = vFinPos.xy * 100.0;
    float t = clamp((cm.y * 0.9 + cm.x * 0.3 - 0.5) / 8.5, 0.0, 1.0) * uFinAmt;
    vec3 a = vec3(1.0, 0.84, 0.32), b = vec3(1.0, 0.38, 0.6), v = vec3(0.45, 0.3, 1.0);
    vec3 fade = t < 0.5 ? mix(a, b, smoothstep(0.0, 0.5, t)) : mix(b, v, smoothstep(0.5, 1.0, t));
    diffuseColor.rgb = fade * (0.9 + 0.14 * fin_noise(vec2(q.x * 9.0, q.y * 0.25)));
    finRough = -0.06;
  } else if (uFinKind < 8.5) {
    // salt fired: case-hardened mottling, blue / plum / gold; the seed sets the blue threshold
    vec2 w = q * 0.22;
    float w2 = fin_noise(w * 1.7 + 9.0) * 1.2;
    float n = fin_noise(w + w2) * 0.65 + fin_noise(w * 3.1 + 2.0) * 0.35;
    float bl = 1.0 - smoothstep(uFinAmt - 0.012, uFinAmt + 0.012, n);
    float pl = 1.0 - smoothstep(uFinAmt + 0.05, uFinAmt + 0.11, n);
    vec3 c = mix(vec3(0.86, 0.64, 0.24), vec3(0.5, 0.22, 0.42), pl);
    c = mix(c, vec3(0.1, 0.24, 0.86) * (0.8 + 0.4 * n), bl);
    diffuseColor.rgb = mix(base, c, 0.9) * (0.86 + 0.2 * fin_noise(q * 2.0));
  } else {
    // stormglass: smoky glass with a crackle that flickers with lightning in the finish colour
    vec2 g = q * 0.85, gi = floor(g), gf = fract(g);
    float f1 = 9.0, f2 = 9.0; vec2 id = gi;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 pt = o + vec2(fin_hash(gi + o), fin_hash(gi + o + 5.0)) * 0.8 + 0.1;
      float d = length(pt - gf);
      if (d < f1) { f2 = f1; f1 = d; id = gi + o; } else if (d < f2) f2 = d;
    }
    float crack = 1.0 - smoothstep(0.015, 0.06, f2 - f1);
    vec3 glass = base * 0.1 + vec3(0.03, 0.035, 0.05) * (0.6 + fin_noise(q * 0.4));
    diffuseColor.rgb = mix(glass + base * 0.25 * fr, base, crack);
    float strike = step(0.82, fin_noise(vec2(uTime * 3.0, id.x * 0.37 + id.y * 0.71)));
    finGlow = crack * (0.35 + 0.9 * strike);
    finRough = -0.12;
  }
  // wear: thin scratches and dull patches grow with the float
  float sc = smoothstep(0.97, 1.0, abs(sin(q.x * 1.7 + q.y * 0.45 + fin_noise(q * 0.5) * 6.0)));
  sc *= step(1.0 - uFinWear, fin_noise(q * 0.3 + 11.0));
  float dull = smoothstep(1.0 - uFinWear * 0.9 - 0.001, 1.0, fin_noise(q * 0.35 + 3.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.72, 0.7), clamp(sc * 0.8 + dull * 0.55, 0.0, 1.0));
  finGlow *= 1.0 - dull;
  finRough += dull * 0.35 + uFinWear * 0.15;
}`;

type FinUniforms = { uFinKind: { value: number }; uFinSeed: { value: number }; uFinWear: { value: number }; uFinAmt: { value: number }; uFinC2: { value: THREE.Color }; uTime: { value: number } };

/** Patch a blade material once with the procedural finish; later calls only update the values. */
function patchBlade(m: THREE.MeshStandardMaterial, f: FinishSpec) {
  const set = (u: FinUniforms) => {
    u.uFinKind.value = f.kind ?? 0;
    u.uFinSeed.value = f.seed ?? 0;
    u.uFinWear.value = f.wear ?? 0;
    u.uFinAmt.value = f.amt ?? 0;
    u.uFinC2.value.setHex(f.blade2 ?? f.blade);
  };
  const have = m.userData.fin as FinUniforms | undefined;
  if (have) {
    set(have);
    return;
  }
  const uni: FinUniforms = { uFinKind: { value: 0 }, uFinSeed: { value: 0 }, uFinWear: { value: 0 }, uFinAmt: { value: 0 }, uFinC2: { value: new THREE.Color() }, uTime: FX_TIME };
  set(uni);
  m.userData.fin = uni;
  const prev = m.onBeforeCompile.bind(m);
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    prev(s, r);
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFinPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinPos = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FIN_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FIN_COLOR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + finRough, 0.04, 1.0);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * finGlow * 2.2;');
  };
  m.customProgramCacheKey = () => prevKey() + '|fin2';
  m.needsUpdate = true;
}

export function applyFinish(byName: Map<string, THREE.MeshStandardMaterial[]>, f: FinishSpec) {
  for (const m of byName.get('Handle') ?? []) {
    m.color.setHex(f.handle);
    m.metalness = f.metal;
    m.roughness = f.rough;
    if (f.glow) {
      m.emissive.setHex(f.handle);
      m.emissiveIntensity = f.glow;
    }
  }
  for (const m of byName.get('Blade') ?? []) {
    m.color.setHex(f.blade);
    m.metalness = Math.min(1, f.metal + 0.2);
    m.roughness = Math.max(0.08, f.rough - 0.15);
    patchBlade(m, f);
  }
}
