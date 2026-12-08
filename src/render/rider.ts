// The rider on screen: Blender surfer + board, posed from the sim state, with clip blending,
// a cosmetic trail and the equipped holdable in the right hand.
import * as THREE from 'three';
import { instance, materialsByName, ModelInstance, loadGLB } from './models';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { PatternSpec, SuitSpec, applyDeckPattern, applySuit, FinishSpec, applyFinish, StickerSpec, stickerMaterial } from './skins';
import { S } from './units';
import { stylizeTree } from './look';
import { HoldAnim } from './holdanim';

export interface TrailSpec {
  c1: number;
  c2: number;
  style: number; // 0 ribbon, 1 dashes, 2 spectrum, 3 sparks, 4 helix, 5 lightning, 6 bubbles, 7 comet, 8 scallop crest, 9 ink brush
  width: number;
}
export interface Loadout {
  boardShape: 'classic' | 'pin' | 'fish';
  pattern: PatternSpec;
  suit: SuitSpec;
  trail: TrailSpec;
  holdable: { model: string; finish: FinishSpec } | null;
  sticker: StickerSpec | null;
}

export interface RiderPose {
  pos: THREE.Vector3; // hull centre, three coords (m)
  vel: THREE.Vector3; // three coords (u/s, unscaled)
  up: THREE.Vector3; // target up (surf normal or world up), three coords
  surfing: boolean;
  air: number; // seconds airborne
  turn: number; // yaw rate, deg/s (+ left)
  speed: number; // horizontal u/s
}

const TRAIL_N = 48;

/** A board mesh from boards.glb with its deck pattern applied (own material copies) and the
 *  equipped sticker projected onto the deck near the tail, so it follows the rocker and concave. */
export async function makeBoard(shape: Loadout['boardShape'], pattern: PatternSpec, sticker: StickerSpec | null = null): Promise<THREE.Object3D | null> {
  const g = await loadGLB('boards.glb');
  if (!g) return null;
  const src = g.scene.getObjectByName('board_' + shape) ?? g.scene.getObjectByName('board_classic');
  if (!src) return null;
  const b = src.clone(true);
  b.position.set(0, 0, 0);
  let deck: THREE.Mesh | null = null;
  b.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats)
        if (mat.name.startsWith('Deck')) {
          applyDeckPattern(mat as THREE.MeshStandardMaterial, pattern);
          deck = m;
        }
      m.frustumCulled = false;
    }
  });
  if (sticker && deck) addSticker(b, deck, sticker);
  return b;
}

function addSticker(board: THREE.Object3D, deck: THREE.Mesh, st: StickerSpec) {
  board.updateMatrixWorld(true);
  // board space: nose toward -Z, deck top at y = 0; project straight down onto the tail end
  const pos = board.localToWorld(new THREE.Vector3(0, 0.03, 0.44));
  const q = board.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
  const geo = new DecalGeometry(deck, pos, new THREE.Euler().setFromQuaternion(q), new THREE.Vector3(0.17, 0.17, 0.12));
  if (!geo.getAttribute('position') || geo.getAttribute('position').count === 0) return;
  geo.applyMatrix4(board.matrixWorld.clone().invert());
  const m = new THREE.Mesh(geo, stickerMaterial(st));
  m.name = 'sticker';
  m.frustumCulled = false;
  board.add(m);
}

/** Bones the inspect hand-raise owns; everything else keeps the riding clips. */
const UPPER = new Set(['spine', 'chest', 'neck', 'head', 'upperarm_R', 'forearm_R', 'hand_R']);
function upperBody(c: THREE.AnimationClip): THREE.AnimationClip {
  return new THREE.AnimationClip(c.name, c.duration, c.tracks.filter((t) => UPPER.has(t.name.split('.')[0])));
}

export class Rider {
  root = new THREE.Group();
  private body = new THREE.Group(); // oriented: -Z forward along travel, +Y up from the board
  private board: THREE.Object3D | null = null;
  private surfer: ModelInstance | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private holdable: ModelInstance | null = null;
  private holdAnim: HoldAnim | null = null;
  private upS = new THREE.Vector3(0, 1, 0);
  private qS = new THREE.Quaternion();
  private lean = 0;
  private landT = 1;
  private inspW = 0;
  private wCarve = 0;
  private wTuck = 0;
  private wAir = 0;
  private trail: THREE.Mesh;
  private trailPts: THREE.Vector3[] = [];
  private trailMat: THREE.ShaderMaterial;
  private placeholder: THREE.Mesh;
  ready: Promise<void>;
  readonly ghost: boolean;

  constructor(public loadout: Loadout, opts: { ghost?: boolean } = {}) {
    this.ghost = !!opts.ghost;
    this.root.add(this.body);
    this.placeholder = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.1, 4, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    this.placeholder.position.y = 0.8;
    this.body.add(this.placeholder);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2 * 3), 3));
    tg.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2), 1));
    tg.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2), 1));
    const idx: number[] = [];
    for (let i = 0; i < TRAIL_N - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    tg.setIndex(idx);
    const at = tg.getAttribute('aT') as THREE.BufferAttribute;
    const as = tg.getAttribute('aS') as THREE.BufferAttribute;
    for (let i = 0; i < TRAIL_N; i++) {
      at.setX(i * 2, i / (TRAIL_N - 1));
      at.setX(i * 2 + 1, i / (TRAIL_N - 1));
      as.setX(i * 2, 0);
      as.setX(i * 2 + 1, 1);
    }
    this.trailMat = new THREE.ShaderMaterial({
      uniforms: { uC1: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uStyle: { value: 0 }, uTime: { value: 0 }, uAlpha: { value: this.ghost ? 0.35 : 1 } },
      // a foam ribbon: soft edges across, a white core near the board, breaking up as it fades
      vertexShader: `attribute float aT; attribute float aS; varying float vT; varying float vS;
        void main(){ vT = aT; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uC1, uC2; uniform float uStyle, uTime, uAlpha; varying float vT; varying float vS;
        vec3 hsv(float h){ return clamp(abs(mod(h*6.0+vec3(0,4,2),6.0)-3.0)-1.0,0.0,1.0); }
        float h1(float x){ return fract(sin(x * 91.7) * 437.5); }
        void main(){
          float across = 1.0 - pow(abs(vS * 2.0 - 1.0), 2.2);
          float a = pow(1.0 - vT, 1.5) * across;
          vec3 c = mix(uC1, uC2, smoothstep(0.0, 1.0, vT));
          c = mix(c, vec3(1.0), smoothstep(0.6, 0.95, across) * 0.35 * (1.0 - vT));
          float brk = h1(floor(vT * 36.0) + floor(vS * 4.0) * 13.0 + floor(uTime * 10.0));
          a *= mix(1.0, step(0.25, brk), smoothstep(0.35, 0.9, vT));
          float fade = pow(1.0 - vT, 1.3);
          if (uStyle > 0.5 && uStyle < 1.5) a *= step(0.45, fract(vT * 14.0 - uTime * 3.0));
          else if (uStyle > 1.5 && uStyle < 2.5) c = hsv(fract(vT * 1.5 - uTime * 0.4));
          else if (uStyle > 2.5 && uStyle < 3.5) a *= step(0.7, brk);
          else if (uStyle > 3.5 && uStyle < 4.5) {
            // helix: two strands twisting round each other, the near one brighter
            float ph = vT * 26.0 - uTime * 7.0;
            float s1 = 0.5 + 0.36 * sin(ph), s2 = 0.5 - 0.36 * sin(ph);
            float k1 = 1.0 - smoothstep(0.035, 0.075, abs(vS - s1));
            float k2 = 1.0 - smoothstep(0.035, 0.075, abs(vS - s2));
            float front = step(0.0, cos(ph));
            c = k1 * front >= k2 * (1.0 - front) ? uC1 : uC2;
            c = mix(c, vec3(1.0), 0.25 * max(k1 * front, k2 * (1.0 - front)));
            a = max(k1 * mix(0.55, 1.0, front), k2 * mix(1.0, 0.55, front)) * fade * 1.15;
          } else if (uStyle > 4.5 && uStyle < 5.5) {
            // lightning: a jagged white core that re-strikes, a glow in the trail colour round it
            float x = vT * 16.0, tt = floor(uTime * 11.0);
            float j0 = h1(floor(x) + tt * 7.3) - 0.5, j1 = h1(floor(x) + 1.0 + tt * 7.3) - 0.5;
            float y = 0.5 + mix(j0, j1, fract(x)) * (0.25 + 0.5 * vT);
            float d = abs(vS - y);
            float core = 1.0 - smoothstep(0.02, 0.06, d);
            float glow = 1.0 - smoothstep(0.0, 0.32, d);
            c = mix(mix(uC2, uC1, glow), vec3(1.0), core);
            a = (core + glow * 0.5) * fade * (0.75 + 0.25 * h1(tt));
          } else if (uStyle > 5.5 && uStyle < 6.5) {
            // bubbles: rings with a pale fill drifting in the wake
            vec2 cell = vec2(vT * 110.0 - uTime * 2.0, vS * 2.0);
            vec2 id = floor(cell), f = fract(cell) - 0.5;
            float r = 0.18 + 0.2 * h1(id.x * 3.1 + id.y * 17.0);
            float d = length(f + (vec2(h1(id.x + 4.0), h1(id.y + id.x * 2.0)) - 0.5) * 0.25);
            float ring = smoothstep(r - 0.1, r - 0.03, d) * (1.0 - smoothstep(r - 0.03, r, d));
            float fill = 1.0 - smoothstep(r - 0.05, r, d);
            float on = step(0.3, h1(id.x * 1.7 + id.y * 9.0));
            c = mix(uC1, vec3(1.0), ring * 0.6 + 0.2);
            a = (ring + fill * 0.22) * on * fade * 1.3 + across * 0.12 * fade;
          } else if (uStyle > 6.5 && uStyle < 7.5) {
            // comet: a white-hot head off the tail of the board, a long tail with glitter in it
            float head = exp(-vT * 8.0);
            float star = step(0.94, h1(floor(vT * 150.0) * 3.0 + floor(vS * 6.0) * 31.0 + floor(uTime * 9.0)));
            c = mix(uC2, uC1, head);
            c = mix(c, vec3(1.0), head * 0.65 + star * 0.85);
            a = across * (head * 1.3 + 0.4 * pow(1.0 - vT, 2.2)) + star * (1.0 - vT) * 0.9;
          } else if (uStyle > 7.5 && uStyle < 8.5) {
            // scallop crest: a foam band whose outer edge breaks into rolling scallops
            float x = vT * 70.0 - uTime * 5.0;
            float f = fract(x) - 0.5;
            float edge = 0.62 + 0.3 * sqrt(max(0.0, 0.25 - f * f));
            float body = 1.0 - smoothstep(edge - 0.035, edge, vS);
            float lip = smoothstep(edge - 0.16, edge - 0.04, vS) * body;
            c = mix(uC1, uC2, smoothstep(0.0, 0.7, vS));
            c = mix(c, vec3(1.0), lip * 0.85);
            a = body * fade * mix(1.0, step(0.25, brk), smoothstep(0.5, 0.95, vT)) * 1.1;
          } else if (uStyle > 8.5) {
            // ink brush: dry-brush streaks, each bristle running out at its own length
            float br = h1(floor(vS * 22.0) * 7.0 + 3.0);
            float dry = smoothstep(0.0, 0.08, (0.35 + br * 0.75) - vT);
            float edge = 1.0 - pow(abs(vS * 2.0 - 1.0), 6.0);
            c = mix(uC1, uC2, vT * 1.4);
            a = dry * edge * (0.75 + 0.25 * br) * 1.1;
          }
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0) * 0.85 * uAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.trail = new THREE.Mesh(tg, this.trailMat);
    this.trail.frustumCulled = false;
    this.ready = this.load();
  }

  /** The board's smoothed orientation (body basis: +X right, +Y up, +Z back). */
  get boardQ(): THREE.Quaternion {
    return this.qS;
  }

  get trailMesh(): THREE.Mesh {
    return this.trail;
  }

  private async load() {
    const [surf, boards] = await Promise.all([instance('surfer.glb'), loadGLB('boards.glb')]);
    if (boards) this.setBoard(this.loadout.boardShape, this.loadout.pattern, this.loadout.sticker);
    if (surf) {
      this.surfer = surf;
      this.body.remove(this.placeholder);
      this.body.add(surf.root);
      applySuit(materialsByName(surf.root), this.loadout.suit);
      stylizeTree(surf.root);
      if (surf.mixer) {
        for (const src of surf.clips) {
          // the hand-raise drives the upper body only, so the legs keep riding underneath it
          const c = src.name === 'inspect_hold' ? upperBody(src) : src;
          const a = surf.mixer.clipAction(c);
          a.play();
          a.setEffectiveWeight(c.name === 'ride' ? 1 : 0);
          // land and the inspect hand-raise play once per event and hold their last frame
          if (c.name === 'land' || c.name === 'inspect_hold') {
            a.setLoop(THREE.LoopOnce, 1);
            a.clampWhenFinished = true;
          }
          this.actions.set(c.name, a);
        }
      }
    }
    this.setTrail(this.loadout.trail);
    await this.setHoldable(this.loadout.holdable);
    if (this.ghost) this.makeGhostly(this.root);
  }

  private makeGhostly(o: THREE.Object3D) {
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      if (m.isMesh && m !== this.trail) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          mat.transparent = true;
          mat.opacity = 0.38;
          mat.depthWrite = false;
        }
      }
    });
  }

  async setBoard(shape: Loadout['boardShape'], pattern: PatternSpec, sticker: StickerSpec | null = null) {
    const b = await makeBoard(shape, pattern, sticker);
    if (!b) return;
    if (this.board) this.body.remove(this.board);
    stylizeTree(b);
    this.board = b;
    this.body.add(b);
    this.loadout.boardShape = shape;
    this.loadout.pattern = pattern;
    this.loadout.sticker = sticker;
    if (this.ghost) this.makeGhostly(b);
  }

  setSuit(s: SuitSpec) {
    this.loadout.suit = s;
    if (this.surfer) applySuit(materialsByName(this.surfer.root), s);
  }

  setTrail(t: TrailSpec) {
    this.loadout.trail = t;
    this.trailMat.uniforms.uC1.value.setHex(t.c1);
    this.trailMat.uniforms.uC2.value.setHex(t.c2);
    this.trailMat.uniforms.uStyle.value = t.style;
  }

  async setHoldable(h: Loadout['holdable']) {
    this.loadout.holdable = h;
    if (this.holdable) this.holdable.root.removeFromParent();
    this.holdable = null;
    this.holdAnim = null;
    if (!h) return;
    const inst = await instance(`holdables/${h.model}.glb`);
    if (!inst) return;
    applyFinish(materialsByName(inst.root), h.finish);
    this.holdable = inst;
    const socket = this.surfer?.root.getObjectByName('socket_R');
    if (socket) socket.add(inst.root);
    else {
      inst.root.position.set(0.35, 1.0, 0.1);
      this.body.add(inst.root);
    }
    if (inst.mixer) this.holdAnim = new HoldAnim(inst.mixer, inst.clips, false);
  }

  /** Start an inspect (rare variant with probability or when asked). Returns its length (s). */
  inspect(rare: boolean): number {
    if (!this.holdable || !this.holdAnim || this.inspecting > 0) return 0;
    const len = this.holdAnim.inspect(rare);
    if (len > 0) this.actions.get('inspect_hold')?.reset().play();
    return len;
  }

  /** Seconds left of the holdable's inspect (0 when idle). */
  get inspecting(): number {
    return this.holdAnim?.inspectLeft ?? 0;
  }

  land(impact: number) {
    if (impact < 250) return;
    this.landT = 0;
    const a = this.actions.get('land');
    if (a) a.reset().play();
  }

  update(p: RiderPose, dt: number, time: number) {
    // smooth the up vector toward the surface normal (or world up in the air)
    const k = 1 - Math.exp(-dt * (p.surfing ? 16 : 5));
    this.upS.lerp(p.up, k).normalize();
    // forward: horizontal velocity, projected onto the board plane
    const fwd = new THREE.Vector3(p.vel.x, 0, p.vel.z);
    if (fwd.lengthSq() < 1) fwd.set(0, 0, -1);
    fwd.normalize();
    fwd.addScaledVector(this.upS, -fwd.dot(this.upS)).normalize();
    const z = fwd.clone().negate();
    const x = new THREE.Vector3().crossVectors(this.upS, z).normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    const m = new THREE.Matrix4().makeBasis(x, y, z);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    // bank into turns while airborne
    this.lean += (Math.max(-1, Math.min(1, p.turn / 160)) - this.lean) * Math.min(1, dt * 6);
    if (!p.surfing) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.lean * 0.35));
    this.qS.slerp(q, 1 - Math.exp(-dt * 14));
    this.body.quaternion.copy(this.qS);
    // board sits on the surface under the hull: centre minus up * support distance
    const sup = (16 * Math.hypot(this.upS.x, this.upS.z) + 36 * Math.abs(this.upS.y)) * S;
    this.root.position.copy(p.pos).addScaledVector(this.upS, -(sup - 0.02));

    // clip weights
    if (this.actions.size) {
      // targets from the sim, eased so a thumb flick leans the body instead of snapping it
      const ease = (cur: number, to: number, rate: number) => cur + (to - cur) * (1 - Math.exp(-dt * rate));
      this.wCarve = ease(this.wCarve, p.surfing ? Math.max(-1, Math.min(1, p.turn / 90)) : 0, 9);
      this.wTuck = ease(this.wTuck, Math.max(0, Math.min(1, (p.speed - 1500) / 1200)) * (p.surfing ? 1 : 0.5), 4);
      this.wAir = ease(this.wAir, p.surfing ? 0 : Math.min(1, Math.max(0, (p.air - 0.15) * 3)), 10);
      const carve = this.wCarve, tuck = this.wTuck, air = this.wAir;
      // ease the hand-raise's share of the blend in and out (0.25 s): three averages by weight, so a
      // share f needs weight f / (1 - f) against ride's 1, and fading the weight itself would snap
      this.inspW = Math.max(0, Math.min(1, this.inspW + (this.inspecting > 0 ? dt : -dt) / 0.25));
      const sh = 0.9 * this.inspW * this.inspW * (3 - 2 * this.inspW);
      const insp = sh / (1 - sh);
      this.landT = Math.min(1, this.landT + dt / 0.4);
      const w = (n: string, v: number) => this.actions.get(n)?.setEffectiveWeight(v);
      const toe = Math.max(0, -carve), heel = Math.max(0, carve);
      const others = Math.min(1, toe + heel + tuck + air);
      w('carve_toe', toe * (1 - air));
      w('carve_heel', heel * (1 - air));
      w('tuck', tuck * (1 - air));
      w('air', air);
      // one-shots that must read get a dominant weight: the landing squash is ~70% at impact
      w('land', this.landT < 1 ? 2.5 * (1 - this.landT) : 0);
      w('inspect_hold', insp);
      w('ride', Math.max(0.1, 1 - others));
      this.surfer!.mixer?.update(dt);
    }
    this.holdAnim?.update(dt);

    // trail from the board tail
    const tail = new THREE.Vector3(0, 0.05, 0.72).applyQuaternion(this.qS).add(this.root.position);
    this.trailPts.unshift(tail);
    if (this.trailPts.length > TRAIL_N) this.trailPts.length = TRAIL_N;
    const pa = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.qS).multiplyScalar(this.loadout.trail.width * 0.5);
    for (let i = 0; i < TRAIL_N; i++) {
      const pt = this.trailPts[Math.min(i, this.trailPts.length - 1)];
      const wv = 1 - i / TRAIL_N;
      pa.setXYZ(i * 2, pt.x - side.x * wv, pt.y - side.y * wv, pt.z - side.z * wv);
      pa.setXYZ(i * 2 + 1, pt.x + side.x * wv, pt.y + side.y * wv, pt.z + side.z * wv);
    }
    pa.needsUpdate = true;
    this.trailMat.uniforms.uTime.value = time;
  }

  resetTrail() {
    this.trailPts.length = 0;
  }
}
