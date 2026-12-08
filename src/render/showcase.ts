// The menu stage: one item at a time under studio light, drawn into the main canvas while a menu
// is up. Drag to turn it. Holdables play their inspect clips here too (the fidget), and the case
// plays its unlock and open clips before the roulette.
import * as THREE from 'three';
import { instance, materialsByName, ModelInstance } from './models';
import { applyFinish, FinishSpec, FX_TIME, PatternSpec, StickerSpec } from './skins';
import { Loadout, Rider, RiderPose, makeBoard } from './rider';
import { HoldAnim } from './holdanim';

export type ShowKind = 'rider' | 'board' | 'holdable' | 'case' | 'none';

/** Stage tweaks per holdable: its tilt on the turntable (a yo-yo hangs straight, a tossed coin goes
 *  straight up), and the frame each inspect clip needs when its trick leaves the rest-pose frame (the
 *  yo-yo drops 45 cm and goes round the world, the coin is tossed 24 cm): the camera eases back to
 *  `dist` and over to height `y` while that clip plays. */
type StageFrame = { dist: number; y: number };
const HOLD_STAGE: Record<string, { tilt?: number; inspect?: StageFrame; inspect_rare?: StageFrame }> = {
  tide_yo: { tilt: 0, inspect: { dist: 2.0, y: -0.18 }, inspect_rare: { dist: 3.3, y: 0.05 } },
  doubloon: { tilt: 0, inspect_rare: { dist: 1.25, y: 0.11 } },
};

export class Showcase {
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
  private turn = new THREE.Group(); // turntable
  private yaw = 0.6;
  private yawV = 0;
  private pitch = 0.12;
  private dragX: number | null = null;
  private lastX = 0;
  private idleT = 0;
  private mixers: THREE.AnimationMixer[] = [];
  private actions = new Map<string, THREE.AnimationAction>();
  private rider: Rider | null = null;
  private pose: RiderPose = { pos: new THREE.Vector3(0, 0.92, 0), vel: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0), surfing: true, air: 0, turn: 0, speed: 0 };
  private dist = 3;
  private center = new THREE.Vector3();
  private bg: THREE.Mesh;
  private floor: THREE.Mesh;
  private keyObj: ModelInstance | null = null;
  private gen = 0;
  kind: ShowKind = 'none';
  /** What is on stage, so a menu redraw does not reload the same thing. */
  key = '';
  /** Vertical framing: where the item sits on screen (0 = centre, + = higher). */
  lift = 0.18;
  private hold: HoldAnim | null = null;
  private inspFrame: { inspect?: StageFrame; inspect_rare?: StageFrame; restDist: number } | null = null;
  private inspCur: StageFrame = { dist: 0, y: 0 };
  private inspK = 0; // 0 rest frame .. 1 inspect frame

  constructor() {
    this.scene.add(this.turn);
    const key = new THREE.DirectionalLight(0xfff1dc, 3);
    key.position.set(2, 3, 2.5);
    const rim = new THREE.DirectionalLight(0xbfe0ff, 2.2);
    rim.position.set(-2.5, 1.5, -2);
    const fill = new THREE.HemisphereLight(0xefe7d6, 0x1a222c, 1.1);
    this.scene.add(key, rim, fill);
    // backdrop: a slate studio with one big flat disc behind the subject, its lower half cut by
    // print stripes (the surf-poster sun). The disc takes the context colour: a case's world, an
    // item's rarity. Hard edges, no glow (docs/ART.md "Interface").
    this.bg = new THREE.Mesh(
      new THREE.SphereGeometry(20, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uA: { value: new THREE.Color(0x26323f) },
          uB: { value: new THREE.Color(0x0e141b) },
          uC: { value: new THREE.Color(0xefe7d6) },
          uK: { value: 0.22 },
          uDir: { value: new THREE.Vector3(0, 0, -1) },
          uR: { value: 0.2 },
        },
        vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uA, uB, uC, uDir; uniform float uK, uR; varying vec3 vP;
          float h21(vec2 p){ p = fract(p*vec2(233.34,851.73)); p += dot(p,p+23.45); return fract(p.x*p.y); }
          void main(){
            float t = clamp(vP.y*0.5+0.5,0.0,1.0);
            vec3 c = mix(uB, uA, smoothstep(0.3,0.72,t));
            vec3 d = normalize(uDir + vec3(0.0, 0.03, 0.0));
            float ang = acos(clamp(dot(vP, d), -1.0, 1.0));
            float R = uR;
            float aa = fwidth(ang) * 1.2;
            float disc = 1.0 - smoothstep(R - aa, R + aa, ang);
            // stripes: distance below the disc centre, measured on the sphere
            float dy = (vP.y - d.y) / R;
            float s = clamp(-dy, 0.0, 1.0);
            float k = fract(s * 5.0 + 0.5);
            float gap = 1.0 - smoothstep(0.0, 0.05, abs(k - 0.5) - (0.5 - s * 0.42));
            disc *= mix(1.0, gap, step(0.08, s));
            c = mix(c, mix(c, uC, uK * 1.0), disc);
            c += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
            gl_FragColor = vec4(c,1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.scene.add(this.bg);
    // floor: a flat ink shadow under the subject, hard-edged like a print
    this.floor = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 48),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uC: { value: new THREE.Color(0x0e141b) } },
        vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uC; varying vec2 vU; void main(){ float d = length(vU-0.5)*2.0; float a = (1.0 - smoothstep(0.94, 1.0, d)) * 0.55; gl_FragColor = vec4(uC, a);
          #include <colorspace_fragment>
          }`,
      }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.scene.add(this.floor);
  }

  /** Colour of the backdrop disc and how strongly it shows (0..1). Sand at 0.22 is the default. */
  setTint(accent: number, strength = 0.5) {
    const m = this.bg.material as THREE.ShaderMaterial;
    m.uniforms.uC.value.setHex(accent);
    m.uniforms.uK.value = strength;
  }

  private clear() {
    this.gen++;
    for (const c of [...this.turn.children]) this.turn.remove(c);
    this.mixers = [];
    this.actions.clear();
    this.hold = null;
    this.rider = null;
    this.keyObj = null;
    this.kind = 'none';
    this.inspFrame = null;
    this.inspCur = { dist: 0, y: 0 };
    this.inspK = 0;
  }

  hide() {
    this.clear();
    this.key = '';
    this.setTint(0xefe7d6, 0.22);
  }

  /** Show something unless it is already on stage. */
  want(key: string, show: () => Promise<void>) {
    if (key === this.key) return;
    this.key = key;
    void show();
  }

  async showRider(lo: Loadout) {
    this.clear();
    const g = this.gen;
    const r = new Rider({ ...lo });
    await r.ready;
    if (g !== this.gen) return;
    this.rider = r;
    this.turn.add(r.root);
    this.kind = 'rider';
    this.frame(new THREE.Vector3(0, 0.85, 0), 6.4, 0.05);
    this.floor.visible = true;
  }

  async showBoard(shape: Loadout['boardShape'], pattern: PatternSpec, sticker: StickerSpec | null = null) {
    this.clear();
    const g = this.gen;
    const b = await makeBoard(shape, pattern, sticker);
    if (!b || g !== this.gen) return;
    // stand it up on its tail, deck to camera
    const holder = new THREE.Group();
    b.rotation.set(Math.PI / 2, 0, 0);
    holder.add(b);
    holder.position.y = 0.95;
    holder.rotation.x = -0.18;
    this.turn.add(holder);
    this.kind = 'board';
    this.frame(new THREE.Vector3(0, 0.95, 0), 5.2, 0.02);
    this.floor.visible = true;
  }

  async showHoldable(model: string, finish: FinishSpec) {
    this.clear();
    const g = this.gen;
    const inst = await instance(`holdables/${model}.glb`);
    if (!inst || g !== this.gen) return;
    applyFinish(materialsByName(inst.root), finish);
    const holder = new THREE.Group();
    holder.add(inst.root);
    // centre on its bounds
    const box = new THREE.Box3().setFromObject(inst.root);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    inst.root.position.sub(c);
    const stage = HOLD_STAGE[model];
    holder.rotation.set(0, 0, stage?.tilt ?? -0.5);
    this.turn.add(holder);
    if (inst.mixer) this.hold = new HoldAnim(inst.mixer, inst.clips);
    this.kind = 'holdable';
    const dist = Math.max(0.6, size * 3.8);
    this.frame(new THREE.Vector3(0, 0, 0), dist, 0);
    if (stage?.inspect || stage?.inspect_rare) this.inspFrame = { inspect: stage.inspect, inspect_rare: stage.inspect_rare, restDist: dist };
    this.floor.visible = false;
  }

  /** Play an inspect clip on the shown holdable. Returns its length in seconds. */
  inspect(rare: boolean): number {
    if (this.kind !== 'holdable' && this.kind !== 'rider') return 0;
    if (this.rider) return this.rider.inspect(rare);
    return this.hold?.inspect(rare) ?? 0;
  }

  async showCase(color: number) {
    this.clear();
    const g = this.gen;
    const [inst, key] = await Promise.all([instance('case.glb'), instance('key.glb')]);
    if (!inst || g !== this.gen) return;
    for (const m of materialsByName(inst.root).get('Shell') ?? []) m.color.setHex(color);
    for (const m of materialsByName(inst.root).get('Glow') ?? []) {
      m.emissive = new THREE.Color(color);
      m.emissiveIntensity = 2;
    }
    this.turn.add(inst.root);
    if (inst.mixer) {
      this.mixers.push(inst.mixer);
      for (const clip of inst.clips) {
        const a = inst.mixer.clipAction(clip);
        if (clip.name !== 'idle') {
          a.setLoop(THREE.LoopOnce, 1);
          a.clampWhenFinished = true;
        }
        this.actions.set('case_' + clip.name, a);
      }
      this.actions.get('case_idle')?.play();
    }
    if (key) {
      // key waits in front of the keyhole (three: 0, 0.146, -0.153 is the slot; front is -Z)
      const holder = new THREE.Group();
      holder.add(key.root);
      holder.position.set(0, 0.146, -0.153 - 0.12);
      holder.rotation.y = Math.PI; // blade (key -Z) points into the slot (+Z from the case front)
      holder.visible = false;
      this.turn.add(holder);
      this.keyObj = { ...key, root: holder };
      if (key.mixer) {
        this.mixers.push(key.mixer);
        for (const clip of key.clips) {
          const a = key.mixer.clipAction(clip);
          a.setLoop(THREE.LoopOnce, 1);
          a.clampWhenFinished = true;
          this.actions.set('key_' + clip.name, a);
        }
      }
    }
    this.kind = 'case';
    this.yaw = Math.PI; // front (-Z) toward the camera
    this.frame(new THREE.Vector3(0, 0.09, 0), 2.1, 0.32);
    this.floor.visible = true;
  }

  /** Key in, turn, latches, lid. Resolves when the lid is open (about 1.6 s). */
  async openCase(onUnlock?: () => void): Promise<void> {
    if (this.kind !== 'case') return;
    const g = this.gen;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    this.yawV = 0;
    this.yaw = Math.PI;
    if (this.keyObj) {
      const k = this.keyObj.root;
      k.visible = true;
      const from = k.position.z, to = -0.153 + 0.005;
      const t0 = performance.now();
      while (performance.now() - t0 < 260) {
        const a = (performance.now() - t0) / 260;
        k.position.z = from + (to - from) * (1 - (1 - a) * (1 - a));
        await wait(16);
        if (g !== this.gen) return;
      }
      k.position.z = to;
      this.actions.get('key_turn')?.reset().play();
      await wait(380);
    }
    if (g !== this.gen) return;
    onUnlock?.();
    // each clip takes over fully with a short crossfade: two clips at full weight average out (the
    // lid used to open half way under the clamped unlock) and a hard stop pops the idle bob
    const hand = (from: string, to: string, fade: number) => {
      const a = this.actions.get(to);
      if (!a) return;
      a.reset().setEffectiveWeight(1).play();
      this.actions.get(from)?.crossFadeTo(a, fade, false);
    };
    hand('case_idle', 'case_unlock', 0.12);
    await wait(650);
    if (g !== this.gen) return;
    if (this.keyObj) this.keyObj.root.visible = false;
    hand('case_unlock', 'case_open', 0.08);
    await wait(700);
  }

  private frame(center: THREE.Vector3, dist: number, pitch: number) {
    this.center.copy(center);
    this.dist = dist;
    this.pitch = 0.12 + pitch;
    // the rider faces +X in its own frame: turn them to face the camera, three-quarter on
    if (this.kind === 'rider') this.yaw = -Math.PI / 2 + 0.55;
    else if (this.kind !== 'case') this.yaw = 0.6;
  }

  // drag to turn
  pointerDown(x: number) {
    this.dragX = x;
    this.lastX = x;
    this.yawV = 0;
  }
  pointerMove(x: number) {
    if (this.dragX === null) return;
    const dx = x - this.lastX;
    this.lastX = x;
    this.yaw += dx * 0.012;
    this.yawV = dx * 0.012 * 60;
    this.idleT = 0;
  }
  pointerUp() {
    this.dragX = null;
  }

  update(dt: number, time: number) {
    FX_TIME.value = time;
    for (const m of this.mixers) m.update(dt);
    this.hold?.update(dt);
    if (this.inspFrame && this.hold) {
      const f = this.inspFrame;
      const name = this.hold.inspectName as 'inspect' | 'inspect_rare' | '';
      const target = name ? f[name] : undefined;
      if (target) this.inspCur = target; // keep the last frame while easing back
      const want = target && this.hold.inspectLeft > 0.4 ? 1 : 0;
      this.inspK += (want - this.inspK) * (1 - Math.exp(-dt * 5));
      const k = this.inspK * this.inspK * (3 - 2 * this.inspK);
      if (this.inspCur.dist > 0) {
        this.dist = f.restDist + (this.inspCur.dist - f.restDist) * k;
        this.center.y = this.inspCur.y * k;
      }
    }
    if (this.rider) {
      // a slow rock from toe edge to heel edge, as if trimming down a wave; still while inspecting
      this.pose.turn = this.rider.inspecting > 0 ? 0 : Math.sin(time * 0.55) * 38;
      this.rider.update(this.pose, dt, time);
    }
    if (this.dragX === null) {
      this.yaw += this.yawV * dt;
      this.yawV *= Math.exp(-dt * 3);
      this.idleT += dt;
      if (this.idleT > 2 && this.kind !== 'case' && Math.abs(this.yawV) < 0.3) this.yaw += dt * 0.35;
    }
    this.turn.rotation.y = this.yaw;
    const c = this.cam;
    c.position.set(this.center.x, this.center.y + Math.sin(this.pitch) * this.dist, this.center.z + Math.cos(this.pitch) * this.dist);
    c.lookAt(this.center);
    // shift the subject up on screen so the sheet below doesn't cover it
    c.position.y -= this.lift * this.dist * Math.tan((c.fov * Math.PI) / 360) * 1.0;
    this.bg.position.copy(c.position);
    const bu = (this.bg.material as THREE.ShaderMaterial).uniforms;
    bu.uDir.value.copy(this.center).sub(c.position).normalize();
    // the disc fills about a third of the screen height whatever the lens
    bu.uR.value = ((c.fov * Math.PI) / 180) * 0.16;
  }

  resize(aspect: number) {
    this.cam.aspect = aspect;
    // keep the subject the same width on a narrow phone
    this.cam.fov = aspect < 1 ? 2 * Math.atan(Math.tan((32 * Math.PI) / 360) / aspect) * (180 / Math.PI) * 0.7 : 32;
    this.cam.updateProjectionMatrix();
  }
}
