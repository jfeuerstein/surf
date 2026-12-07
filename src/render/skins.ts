// Procedural cosmetics: deck patterns (seeded, with wear) injected into the board's Deck material,
// suit recolours and holdable finishes.
import * as THREE from 'three';
import { ICON_DATA, IconName } from '../ui/icons';

export interface PatternSpec {
  kind: number; // 0 solid, 1 stripes, 2 chevron, 3 dots, 4 camo, 5 fade, 6 marble, 7 waves, 8 checker, 9 sunburst
  c1: number;
  c2: number;
  c3: number;
  seed: number; // 0..999
  wear: number; // 0 (mint) .. 1 (weathered)
  scale: number;
}

export const PATTERN_GLSL = /* glsl */ `
float rp_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rp_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rp_hash(i), rp_hash(i + vec2(1, 0)), u.x), mix(rp_hash(i + vec2(0, 1)), rp_hash(i + vec2(1, 1)), u.x), u.y);
}
float rp_fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * rp_noise(p); p *= 2.03; a *= 0.5; } return s; }
vec3 rp_pattern(vec2 uv, float kind, vec3 c1, vec3 c2, vec3 c3, float seed, float wear, float scl) {
  // uv.x nose->tail, uv.y rail->rail; correct to a ~3.6:1 deck so cells stay square
  vec2 p = vec2(uv.x * 3.6, uv.y) * scl;
  float sr = seed * 0.001;
  float ang = sr * 6.2831;
  vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * (p - 0.5);
  vec3 col = c1;
  float t;
  if (kind < 0.5) { col = c1; }
  else if (kind < 1.5) { t = step(0.5, fract(q.x * 3.0 + sr * 7.0)); col = mix(c1, c2, t); col = mix(col, c3, step(0.92, fract(q.x * 3.0 + sr * 7.0))); }
  else if (kind < 2.5) { t = step(0.5, fract(p.x * 1.5 + abs(p.y - 0.5) * 1.5 + sr * 5.0)); col = mix(c1, c2, t); }
  else if (kind < 3.5) { vec2 g = fract(q * 5.0) - 0.5; float r = 0.18 + 0.12 * rp_hash(floor(q * 5.0) + sr); col = mix(c1, c2, 1.0 - smoothstep(r, r + 0.03, length(g))); }
  else if (kind < 4.5) { float n = rp_fbm(p * 2.2 + sr * 31.0); col = n < 0.42 ? c1 : (n < 0.55 ? c2 : c3); }
  else if (kind < 5.5) { t = smoothstep(0.0, 1.0, uv.x + (rp_noise(p * 3.0 + sr * 9.0) - 0.5) * 0.25); col = mix(c1, c2, t); col = mix(col, c3, smoothstep(0.6, 1.0, t) * 0.5); }
  else if (kind < 6.5) { float n = rp_fbm(p * 1.6 + sr * 17.0); float v = abs(sin((p.x + n * 3.0) * 6.0)); col = mix(c1, c2, smoothstep(0.0, 0.25, v)); col = mix(col, c3, smoothstep(0.92, 1.0, v)); }
  else if (kind < 7.5) { float w = sin(q.x * 10.0 + sin(q.y * 6.0 + sr * 12.0) * 1.5); col = mix(c1, c2, smoothstep(-0.2, 0.2, w)); col = mix(col, c3, smoothstep(0.85, 1.0, w)); }
  else if (kind < 8.5) { vec2 g = floor(q * 4.0); t = mod(g.x + g.y, 2.0); col = mix(c1, c2, t); }
  else { vec2 d = p - vec2(1.8, 0.5) - vec2(sr - 0.5, 0.0); float a = atan(d.y, d.x); t = step(0.5, fract(a * 2.5 + sr * 3.0)); col = mix(c1, c2, t); col = mix(col, c3, 1.0 - smoothstep(0.1, 0.13, length(d) * 0.4)); }
  // wear: scuffs and dulling grow with the wear float
  float scuff = rp_fbm(uv * vec2(40.0, 12.0) + sr * 50.0);
  float scratch = smoothstep(0.97, 1.0, abs(sin(uv.x * 220.0 + rp_noise(uv * 30.0) * 8.0)));
  float m = smoothstep(1.0 - wear * 0.75, 1.0, scuff) + scratch * wear * 0.6;
  col = mix(col, vec3(0.82, 0.8, 0.76), clamp(m, 0.0, 1.0) * 0.8);
  col *= 1.0 - wear * 0.18;
  return col;
}`;

// sticker glyph index (save data) -> game-icons glyph (same table as the UI's STICKER_ICONS)
const STICKER_GLYPH_NAMES: IconName[] = ['g_wave', 'g_sun', 'g_bolt', 'g_eye', 'g_cloud', 'g_trident'];
export interface StickerSpec {
  glyph: number;
  color: number;
}

const stickerTex = new Map<string, THREE.CanvasTexture>();
/** A die-cut vinyl sticker: white border, coloured disc, a game-icons glyph. Cached per look. */
export function stickerTexture(st: StickerSpec): THREE.CanvasTexture {
  const k = `${st.glyph}:${st.color}`;
  let t = stickerTex.get(k);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(128, 128, 122, 0, Math.PI * 2);
  g.fillStyle = '#fbf8f0';
  g.fill();
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI * 2);
  g.fillStyle = '#' + st.color.toString(16).padStart(6, '0');
  g.fill();
  const [w, body] = ICON_DATA[STICKER_GLYPH_NAMES[st.glyph] ?? 'g_wave'];
  const paths = [...body.matchAll(/ d="([^"]+)"/g)].map((m) => new Path2D(m[1]));
  const sc = 150 / w;
  for (const [dx, col] of [[5, 'rgba(14,20,27,0.28)'], [0, '#fbf8f0']] as const) {
    g.save();
    g.translate(53 + dx, 53 + dx);
    g.scale(sc, sc);
    g.fillStyle = col;
    for (const p of paths) g.fill(p);
    g.restore();
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  stickerTex.set(k, t);
  return t;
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
  };
  mat.defines = { ...(mat.defines ?? {}), USE_UV: '' };
  mat.roughness = 0.45 + spec.wear * 0.35;
  mat.metalness = 0.05;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uKind, uSeed, uWear, uScale;\nuniform vec3 uC1, uC2, uC3;\n${PATTERN_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n diffuseColor.rgb = rp_pattern(vUv, uKind, uC1, uC2, uC3, uSeed, uWear, uScale);`);
  };
  mat.customProgramCacheKey = () => 'deckpattern';
  mat.userData.patternUniforms = u;
  mat.needsUpdate = true;
}

export interface SuitSpec {
  suit: number;
  accent: number;
  helmet: number;
  visor: number;
  glove: number;
  boot: number;
  metal?: number; // 0..1 sheen on helmet
}

export const SUIT_DEFAULT: SuitSpec = { suit: 0x1d2b3a, accent: 0x29d3c4, helmet: 0xf2f2ee, visor: 0x101418, glove: 0x23272c, boot: 0x2b2f35 };

export function applySuit(byName: Map<string, THREE.MeshStandardMaterial[]>, s: SuitSpec) {
  const set = (k: string, c: number, rough?: number, metal?: number) => {
    for (const m of byName.get(k) ?? []) {
      m.color.setHex(c);
      if (rough !== undefined) m.roughness = rough;
      if (metal !== undefined) m.metalness = metal;
    }
  };
  set('Suit', s.suit, 0.55);
  set('Accent', s.accent, 0.4);
  set('Helmet', s.helmet, 0.25, s.metal ?? 0.1);
  set('Visor', s.visor, 0.05, 0.6);
  set('Glove', s.glove, 0.7);
  set('Boot', s.boot, 0.6);
}

export interface FinishSpec {
  handle: number;
  blade: number;
  metal: number;
  rough: number;
  glow?: number;
  /** Blade pattern: 0 brushed, 1 tide (damascus waves), 2 ember (heat tint), 3 pearl (thin film),
   *  4 abyss (glowing veins), 5 gilt (hammered). */
  kind?: number;
  seed?: number; // pattern seed 0..999: moves the pattern on the blade
  wear?: number; // 0..1: scratches and dull patches
}

const FIN_PARS = /* glsl */ `
uniform float uFinKind, uFinSeed, uFinWear;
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
    float f = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    vec3 film = 0.55 + 0.45 * cos(6.2831 * (f * 1.3 + q.y * 0.06 + fin_noise(q * 0.35) * 0.6 + vec3(0.0, 0.33, 0.67)));
    diffuseColor.rgb = mix(base, film, 0.6);
  } else if (uFinKind < 4.5) {
    // abyss: near-black steel with veins that glow in the finish colour
    float v = abs(fin_noise(q * 0.55) - 0.5) + abs(fin_noise(q * 1.5 + 7.0) - 0.5) * 0.45;
    float vein = 1.0 - smoothstep(0.02, 0.09, v);
    diffuseColor.rgb = mix(base * 0.12, base, vein);
    finGlow = vein;
  } else {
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
  }
  // wear: thin scratches and dull patches grow with the float
  float sc = smoothstep(0.97, 1.0, abs(sin(q.x * 1.7 + q.y * 0.45 + fin_noise(q * 0.5) * 6.0)));
  sc *= step(1.0 - uFinWear, fin_noise(q * 0.3 + 11.0));
  float dull = smoothstep(1.0 - uFinWear * 0.9, 1.0, fin_noise(q * 0.35 + 3.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.72, 0.7), clamp(sc * 0.8 + dull * 0.55, 0.0, 1.0));
  finGlow *= 1.0 - dull;
  finRough += dull * 0.35 + uFinWear * 0.15;
}`;

/** Patch a blade material once with the procedural finish; later calls only update the values. */
function patchBlade(m: THREE.MeshStandardMaterial, f: FinishSpec) {
  const u = m.userData.fin as { uFinKind: { value: number }; uFinSeed: { value: number }; uFinWear: { value: number } } | undefined;
  if (u) {
    u.uFinKind.value = f.kind ?? 0;
    u.uFinSeed.value = f.seed ?? 0;
    u.uFinWear.value = f.wear ?? 0;
    return;
  }
  const uni = { uFinKind: { value: f.kind ?? 0 }, uFinSeed: { value: f.seed ?? 0 }, uFinWear: { value: f.wear ?? 0 } };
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
  m.customProgramCacheKey = () => prevKey() + '|fin';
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
