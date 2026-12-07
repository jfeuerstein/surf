// The 3D view of one map: renderer, scene, ramps, sky, kit props, rider, ghost, speed streaks,
// and the first-person viewmodel (glove + holdable) drawn in its own pass.
import * as THREE from 'three';
import { MapData } from '../sim/run';
import { World } from '../sim/world';
import { Tuning } from '../game/tuning';
import { CameraRig } from './camera';
import { loadGLB, instance, materialsByName, ModelInstance } from './models';
import { buildBoxes, buildRampGeometry, rampMaterial } from './ramps';
import { Rider, RiderPose, Loadout } from './rider';
import { applyFinish } from './skins';
import { makeSky } from './sky';
import { Ocean } from './ocean';
import { Spray, Streaks } from './fx';
import { setLook, stylize } from './look';
import { THEMES, Theme } from './themes';
import { S } from './units';
import { Showcase } from './showcase';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export class GameView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  rig: CameraRig;
  rider: Rider | null = null;
  ghost: Rider | null = null;
  theme: Theme = THEMES[0];
  private mapGroup = new THREE.Group();
  private rampMat: THREE.ShaderMaterial | null = null;
  private sky: THREE.Mesh | null = null;
  private ocean: Ocean | null = null;
  private pmrem: THREE.PMREMGenerator;
  private worldEnv: THREE.Texture | null = null;
  private seaY = -300; // metres; set per map below its lowest ramp
  private streaks = new Streaks();
  private spray = new Spray();
  private wasSurfing = true;
  private lastAir = 0;
  private vmScene = new THREE.Scene();
  private vmCam = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
  private vmGlove: THREE.Object3D | null = null;
  private vmHold: ModelInstance | null = null;
  private vmHoldActions = new Map<string, THREE.AnimationAction>();
  private vmInspect = 0;
  private vmBob = 0;
  private vmK = 0;
  dpr = 1;
  private resScale = 1;
  private frameTimes: number[] = [];
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  pip = false; // third-person inspect window
  /** Shift the game view up by this fraction of the screen (menus over the attract run). */
  viewShift = 0;
  private shiftNow = 0;
  /** 'game' draws the map; 'showcase' draws the menu stage. */
  mode: 'game' | 'showcase' = 'showcase';
  showcase = new Showcase();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral keeps the picked palette as picked and only compresses highlights (docs/ART.md)
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.autoClear = false;
    this.rig = new CameraRig(1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.1);
    this.scene.add(this.sun, this.hemi, this.mapGroup);
    // speed streaks: tapered quads around the camera, stretched by speed
    this.rig.cam.add(this.streaks.mesh);
    this.scene.add(this.spray.mesh);
    this.scene.add(this.rig.cam);
    // viewmodel lights
    this.vmScene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.6));
    const vl = new THREE.DirectionalLight(0xffffff, 2.5);
    vl.position.set(1, 2, 1);
    this.vmScene.add(vl);
    // image-based light so metal finishes (holdables, chrome suits) have something to reflect
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.35;
    this.vmScene.environment = env;
    this.vmScene.environmentIntensity = 0.8;
    this.showcase.scene.environment = env;
    this.showcase.scene.environmentIntensity = 0.7;
    this.resize();
  }

  setQuality(q: Tuning['quality']) {
    const cap = q === 'high' ? 2 : q === 'medium' ? 1.6 : q === 'low' ? 1.2 : 1.0;
    this.dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.dpr * this.resScale);
    this.renderer.setSize(w, h, false);
    this.rig.cam.aspect = w / h;
    this.rig.cam.updateProjectionMatrix();
    this.vmCam.aspect = w / h;
    this.vmCam.updateProjectionMatrix();
    this.showcase?.resize(w / h);
  }

  /** Dynamic resolution: drop render scale when frames run long, recover when there is headroom. */
  frameTime(ms: number) {
    this.frameTimes.push(ms);
    if (this.frameTimes.length < 45) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    const old = this.resScale;
    if (avg > 19 && this.resScale > 0.6) this.resScale = Math.max(0.6, this.resScale - 0.1);
    else if (avg < 14 && this.resScale < 1) this.resScale = Math.min(1, this.resScale + 0.05);
    if (old !== this.resScale) this.resize();
  }

  setTheme(i: number) {
    this.theme = THEMES[i % THEMES.length];
    const t = this.theme;
    // every material reads the shared look (fog, sun, rim, light bands) instead of three's fog
    this.scene.fog = null;
    setLook(t, this.seaY);
    this.sun.color.setHex(t.sunColor);
    this.sun.intensity = t.sunIntensity;
    this.sun.position.set(t.sunDir[0], t.sunDir[1], t.sunDir[2]).multiplyScalar(100);
    this.hemi.color.setHex(t.skyHorizon);
    this.hemi.groundColor.setHex(t.seaDeep);
    this.hemi.intensity = t.ambient * 2;
    if (this.sky) this.scene.remove(this.sky);
    this.sky = makeSky(t);
    this.scene.add(this.sky);
    // metals reflect this world's sky, not a grey studio
    const envSky = makeSky(t);
    envSky.scale.setScalar(0.01);
    const envScene = new THREE.Scene();
    envScene.add(envSky);
    this.worldEnv?.dispose();
    this.worldEnv = this.pmrem.fromScene(envScene, 0.03).texture;
    this.scene.environment = this.worldEnv;
    envSky.geometry.dispose();
    if (this.ocean) {
      this.scene.remove(this.ocean.mesh);
      this.ocean.dispose();
    }
    this.ocean = new Ocean({ deep: t.seaDeep, shallow: t.seaShallow, sky: t.seaSky, foam: t.foam, sparkle: t.stars > 0.3 ? 0.4 : 1 });
    this.scene.add(this.ocean.mesh);
    const shade = new THREE.Color(t.ridge).lerp(new THREE.Color(t.rampBottom), 0.4).getHex();
    this.spray.setColors(t.ridge, shade);
    this.spray.clear();
  }

  private mapGen = 0;
  async loadMap(map: MapData, world: World) {
    const gen = ++this.mapGen;
    this.clearMap();
    // the sea sits below the lowest point of the course: the run descends toward it
    let zmin = 0;
    for (const p of map.route) zmin = Math.min(zmin, p.z);
    this.seaY = (zmin - 2600) * S;
    this.setTheme(map.world);
    const geo = buildRampGeometry(world);
    this.rampMat = rampMaterial(this.theme);
    const ramps = new THREE.Mesh(geo, this.rampMat);
    ramps.frustumCulled = false;
    this.mapGroup.add(ramps);
    const boxes = buildBoxes(world, this.theme);
    if (boxes) this.mapGroup.add(boxes);
    await this.addProps(map, gen);
  }

  private clearMap() {
    for (const o of [...this.mapGroup.children]) {
      this.mapGroup.remove(o);
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }
  }

  /** Kit materials are recoloured by name from the world palette (docs/ASSETS.md, docs/ART.md). */
  private kitMaterial(src: THREE.Material): THREE.Material {
    const t = this.theme;
    const c = (src as THREE.MeshStandardMaterial).clone();
    const n = c.name.replace(/\.\d+$/, '');
    const set: Record<string, number> = {
      Rock: t.rock, RockDark: t.rockDark, Cap: t.cap, Foam: t.foam, Paint: t.paint, Trim: t.accent, Banner: t.accent,
      Wood: t.wood, Metal: t.metal, Frame: t.paint, Crystal: t.accent,
    };
    if (n in set) c.color.setHex(set[n]);
    if (n === 'Glow') {
      c.color.setHex(t.accent);
      c.emissive = new THREE.Color(t.accent);
      c.emissiveIntensity = 1.6;
    } else if (n === 'Foam' && t.lipGlow > 0) {
      c.emissive = new THREE.Color(t.foam);
      c.emissiveIntensity = t.lipGlow * 0.6;
    }
    stylize(c);
    return c;
  }

  private async addProps(map: MapData, gen: number) {
    const kit = await loadGLB('kit.glb');
    if (!kit || gen !== this.mapGen) return;
    const t = this.theme;
    type Place = { pos: THREE.Vector3; rotY: number; scale: THREE.Vector3 };
    const places = new Map<string, Place[]>();
    const add = (name: string, pl: Place) => {
      if (!places.has(name)) places.set(name, []);
      places.get(name)!.push(pl);
    };
    const has = (name: string) => !!kit.scene.getObjectByName(name);
    const toThree = (x: number, y: number, z: number) => new THREE.Vector3(x * S, z * S, -y * S);
    const hash = (n: number) => {
      const x = Math.sin(n * 127.1 + map.id.length * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    // course pieces where the generator put them
    for (const p of map.props) {
      if (p.kind.startsWith('prop_')) continue;
      const k = p.kind === 'gate_ring' ? 3.2 : p.kind === 'finish_arch' ? 1.6 : 1;
      add(p.kind, { pos: toThree(p.pos.x, p.pos.y, p.pos.z), rotY: p.rot - Math.PI / 2, scale: new THREE.Vector3(k, k, k) });
    }
    // scenery rising out of the sea at the generator's scatter points, kept clear of the line
    const pieces = t.scenery.filter(has);
    const route = map.route;
    const seaU = this.seaY / S;
    map.props.forEach((p, i) => {
      if (!p.kind.startsWith('prop_')) return;
      if (!pieces.length) {
        // older kit without scenery: keep the generator's floating props
        const k = p.scale * 4;
        add(p.kind, { pos: toThree(p.pos.x, p.pos.y, p.pos.z), rotY: p.rot - Math.PI / 2, scale: new THREE.Vector3(k, k, k) });
        return;
      }
      const name = pieces[Math.floor(hash(i) * pieces.length * 0.999)];
      // nearest route point horizontally: the piece must top out well below the course there
      let best = Infinity, bz = 0;
      for (let j = 0; j < route.length; j += 3) {
        const dx = route[j].x - p.pos.x, dy = route[j].y - p.pos.y;
        const d = dx * dx + dy * dy;
        if (d < best) {
          best = d;
          bz = route[j].z;
        }
      }
      const horiz = Math.sqrt(best) * S;
      const room = (bz - seaU) * S - 40; // metres from the sea to 40 m under the course
      let k = 1.2 + hash(i + 50) * 1.8;
      const tall = name === 'sea_stack_b' ? 55 : name === 'coral_spire' ? 50 : name === 'basalt_stack' ? 45 : name === 'lighthouse' ? 40 : 40;
      if (horiz < 140) k = Math.min(k, room / tall);
      if (k < 0.5) return;
      add(name, { pos: new THREE.Vector3(p.pos.x * S, this.seaY, -p.pos.y * S), rotY: hash(i + 9) * Math.PI * 2, scale: new THREE.Vector3(k, k * (0.9 + hash(i + 3) * 0.3), k) });
    });
    // headlands on the horizon: layered silhouettes that the haze swallows
    if (has('headland') && route.length) {
      let cx = 0, cy = 0;
      for (const r of route) {
        cx += r.x;
        cy += r.y;
      }
      cx /= route.length;
      cy /= route.length;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + hash(i + 70) * 0.6;
        const r = (1300 + hash(i + 80) * 900) / S;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        const k = 1.2 + hash(i + 90) * 1.3;
        add('headland', { pos: new THREE.Vector3(x * S, this.seaY, -y * S), rotY: -a + Math.PI / 2, scale: new THREE.Vector3(k, k * (0.7 + hash(i + 95) * 0.6), k) });
      }
    }
    // buoys bobbing in the sea around the finish
    const fin = map.props.find((p) => p.kind === 'finish_arch');
    if (fin && has('buoy')) {
      for (let i = 0; i < 5; i++) {
        const a = hash(i + 120) * Math.PI * 2, r = 60 + hash(i + 130) * 140;
        add('buoy', { pos: new THREE.Vector3(fin.pos.x * S + Math.cos(a) * r, this.seaY, -fin.pos.y * S + Math.sin(a) * r), rotY: a, scale: new THREE.Vector3(2.4, 2.4, 2.4) });
      }
    }
    for (const [kind, list] of places) {
      const src = kit.scene.getObjectByName(kind);
      if (!src) continue;
      const meshes: THREE.Mesh[] = [];
      src.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
      });
      for (const sm of meshes) {
        const mats = (Array.isArray(sm.material) ? sm.material : [sm.material]).map((m) => this.kitMaterial(m));
        const inst = new THREE.InstancedMesh(sm.geometry, mats.length === 1 ? mats[0] : mats, list.length);
        const m4 = new THREE.Matrix4();
        const local = new THREE.Matrix4();
        sm.updateWorldMatrix(true, false);
        // the mesh's own transform inside the kit file, minus where the piece sits in the file's layout
        src.updateWorldMatrix(true, false);
        const at = new THREE.Vector3().setFromMatrixPosition(src.matrixWorld);
        local.copy(sm.matrixWorld).premultiply(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z));
        list.forEach((pl, i) => {
          m4.compose(pl.pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pl.rotY), pl.scale);
          m4.multiply(local);
          inst.setMatrixAt(i, m4);
        });
        inst.frustumCulled = false;
        this.mapGroup.add(inst);
      }
    }
  }

  async setRider(lo: Loadout) {
    if (this.rider) {
      this.scene.remove(this.rider.root, this.rider.trailMesh);
    }
    this.rider = new Rider(lo);
    this.scene.add(this.rider.root, this.rider.trailMesh);
    await this.rider.ready;
    await this.setViewmodel(lo.holdable);
  }

  async setGhost(lo: Loadout | null) {
    if (this.ghost) this.scene.remove(this.ghost.root, this.ghost.trailMesh);
    this.ghost = null;
    if (!lo) return;
    this.ghost = new Rider({ ...lo, holdable: null }, { ghost: true });
    this.scene.add(this.ghost.root, this.ghost.trailMesh);
  }

  async setViewmodel(h: Loadout['holdable']) {
    if (this.vmGlove) this.vmScene.remove(this.vmGlove);
    if (this.vmHold) this.vmScene.remove(this.vmHold.root);
    this.vmHold = null;
    this.vmHoldActions.clear();
    const glove = await instance('glove.glb');
    const anchor = new THREE.Group();
    this.vmScene.add(anchor);
    this.vmGlove = anchor;
    if (glove) anchor.add(glove.root);
    if (!h) return;
    const hold = await instance(`holdables/${h.model}.glb`);
    if (!hold) return;
    applyFinish(materialsByName(hold.root), h.finish);
    const sock = glove?.root.getObjectByName('socket');
    (sock ?? anchor).add(hold.root);
    this.vmHold = hold;
    if (hold.mixer) {
      for (const c of hold.clips) {
        const a = hold.mixer.clipAction(c);
        if (c.name !== 'idle') a.setLoop(THREE.LoopOnce, 1);
        this.vmHoldActions.set(c.name, a);
      }
      this.vmHoldActions.get('draw')?.reset().play();
      this.vmHoldActions.get('idle')?.play();
    }
  }

  inspect(rare: boolean): number {
    const len3p = this.rider?.inspect(rare) ?? 0;
    const a = this.vmHoldActions.get(rare ? 'inspect_rare' : 'inspect') ?? this.vmHoldActions.get('inspect');
    if (a && this.vmInspect <= 0) {
      this.vmHoldActions.get('idle')?.stop();
      a.reset().play();
      this.vmInspect = a.getClip().duration;
    }
    return Math.max(len3p, this.vmInspect);
  }

  get inspecting(): boolean {
    return this.vmInspect > 0;
  }

  private flashT = 6;
  private flashK = 0;
  /** Stormfront: a distant double flash in the clouds every 6-15 s. Off with reduced motion. */
  private lightning(dt: number, t: Tuning, dir: THREE.Vector3): number {
    if (!this.theme.lightning || t.reducedMotion) return 0;
    this.flashT -= dt;
    if (this.flashT <= 0) {
      this.flashT = 6 + Math.random() * 9;
      this.flashK = 0.001;
      const a = Math.random() * Math.PI * 2;
      dir.set(Math.cos(a), 0.15 + Math.random() * 0.3, Math.sin(a)).normalize();
    }
    if (this.flashK <= 0) return 0;
    this.flashK += dt;
    const k = this.flashK;
    if (k > 0.6) {
      this.flashK = 0;
      return 0;
    }
    // two quick pulses, the second brighter
    const pulse = (c: number, w: number) => Math.max(0, 1 - Math.abs(k - c) / w);
    return Math.max(pulse(0.05, 0.05) * 0.6, pulse(0.22, 0.12));
  }

  private sprayDir = new THREE.Vector3();
  private sprayAt = new THREE.Vector3();
  /** Foam off the rail while carving, a burst on landing. Cosmetic only: reads the pose, never the sim. */
  private emitSpray(pose: RiderPose, dt: number, time: number, t: Tuning) {
    const r = this.rider;
    if (!r || t.reducedMotion) return;
    const landed = pose.surfing && !this.wasSurfing && this.lastAir > 0.25;
    this.wasSurfing = pose.surfing;
    this.lastAir = pose.air;
    if (!pose.surfing) return;
    const fp = !r.root.visible;
    const q = r.boardQ;
    const side = Math.sign(pose.turn || 1);
    // throw up off the face, out of the turn and back along the line, carried a little by the board
    this.sprayDir.set(side * 0.55, 1, 0.5).applyQuaternion(q).normalize();
    this.sprayAt.set(-side * 0.18, 0.03, 0.35).applyQuaternion(q).add(r.root.position);
    const k = Math.min(1, pose.speed / 1600);
    const carve = Math.min(1, Math.abs(pose.turn) / 120);
    let rate = (20 + 110 * carve) * k * (fp ? 0.3 : 1);
    if (landed) rate += 24 / Math.max(dt, 0.004); // a burst of ~24 droplets
    const carry = this.tmpV.copy(pose.vel).multiplyScalar(S * 0.35);
    this.sprayDir.multiplyScalar(2.5 + 3.5 * carve).add(carry);
    const sp = this.sprayDir.length();
    this.sprayDir.divideScalar(sp || 1);
    this.spray.emit(time, dt, rate * 1.6, this.sprayAt, this.sprayDir, sp, 2.4 + 1.5 * carve, 0.028 + 0.022 * k);
  }
  private tmpV = new THREE.Vector3();

  update(dt: number, time: number, pose: RiderPose | null, ghostPose: RiderPose | null, yaw: number, t: Tuning) {
    if (this.rampMat) this.rampMat.uniforms.uTime.value = time;
    if (this.sky) {
      const su = (this.sky.material as THREE.ShaderMaterial).uniforms;
      su.uTime.value = time;
      this.sky.position.copy(this.rig.cam.position);
      su.uFlash.value = this.lightning(dt, t, su.uFlashDir.value);
    }
    this.ocean?.update(this.rig.cam.position, this.seaY, time);
    this.spray.update(time);
    if (pose && this.rider) {
      this.rider.update(pose, dt, time);
      this.rider.root.visible = t.cam === 'chase';
      this.rig.update(pose.pos, yaw, pose.speed, pose.turn, dt, t, t.cam);
      // streaks
      const sp = Math.max(0, Math.min(1, (pose.speed - 1300) / 1600));
      this.streaks.update(t.reducedMotion ? 0 : sp, dt);
      this.emitSpray(pose, dt, time, t);
    }
    if (ghostPose && this.ghost) {
      this.ghost.update(ghostPose, dt, time);
      this.ghost.root.visible = true;
    } else if (this.ghost) this.ghost.root.visible = false;
    // viewmodel
    if (this.vmHold?.mixer) {
      this.vmHold.mixer.update(dt);
      if (this.vmInspect > 0) {
        this.vmInspect -= dt;
        if (this.vmInspect <= 0) this.vmHoldActions.get('idle')?.reset().play();
      }
    }
    if (this.vmGlove) {
      this.vmBob += dt * (pose ? 4 + pose.speed / 600 : 2);
      const insp = this.vmInspect > 0;
      const bob = t.reducedMotion ? 0 : 0.004;
      // place the hand inside the frustum, so a narrow portrait screen still shows it
      const depth = insp ? 0.46 : 0.6;
      const hh = depth * Math.tan((this.vmCam.fov * Math.PI) / 360);
      const hw = hh * this.vmCam.aspect;
      this.vmK += ((insp ? 1 : 0) - this.vmK) * Math.min(1, dt * 8);
      const k = this.vmK;
      this.vmGlove.position.set(hw * (0.6 - 0.45 * k), -hh * (0.86 - 0.36 * k) + Math.sin(this.vmBob) * bob, -depth);
      this.vmGlove.rotation.set(0.95 - 0.35 * k, 0.2 + 0.3 * k, 0.42 - 0.2 * k);
    }
  }

  render() {
    const r = this.renderer;
    r.setScissorTest(false);
    r.clear();
    if (this.mode === 'showcase') {
      r.render(this.showcase.scene, this.showcase.cam);
      return;
    }
    this.shiftNow += (this.viewShift - this.shiftNow) * 0.12;
    const cam = this.rig.cam;
    if (Math.abs(this.shiftNow) > 0.001) {
      const w = r.domElement.clientWidth, h = r.domElement.clientHeight;
      cam.setViewOffset(w, h, 0, this.shiftNow * h, w, h);
    } else if (cam.view) cam.clearViewOffset();
    r.render(this.scene, this.rig.cam);
    const fp = this.rider && !this.rider.root.visible;
    if (fp && this.vmGlove) {
      r.clearDepth();
      r.render(this.vmScene, this.vmCam);
    } else if (this.pip && this.vmGlove && this.vmInspect > 0) {
      // third-person inspect window, top right
      const w = r.domElement.clientWidth, h = r.domElement.clientHeight;
      const s = Math.min(w, h) * 0.42;
      const x = w - s - 10, y = h - s - 120;
      r.setScissorTest(true);
      r.setScissor(x, y, s, s);
      r.setViewport(x, y, s, s);
      const asp = this.vmCam.aspect;
      this.vmCam.aspect = 1;
      this.vmCam.updateProjectionMatrix();
      r.clearDepth();
      r.render(this.vmScene, this.vmCam);
      this.vmCam.aspect = asp;
      this.vmCam.updateProjectionMatrix();
      r.setScissorTest(false);
      r.setViewport(0, 0, w, h);
    }
  }
}
