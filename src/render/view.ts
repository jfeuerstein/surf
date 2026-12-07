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
  private streaks: THREE.LineSegments;
  private streakMat: THREE.LineBasicMaterial;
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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.autoClear = false;
    this.rig = new CameraRig(1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.1);
    this.scene.add(this.sun, this.hemi, this.mapGroup);
    // speed streaks: short lines around the camera, stretched by speed
    const sg = new THREE.BufferGeometry();
    const N = 90;
    const p = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 5;
      const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8, z = -Math.random() * 30;
      p.set([x, y, z, x, y, z - 1], i * 6);
    }
    sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.streakMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    this.streaks = new THREE.LineSegments(sg, this.streakMat);
    this.streaks.frustumCulled = false;
    this.rig.cam.add(this.streaks);
    this.scene.add(this.rig.cam);
    // viewmodel lights
    this.vmScene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.6));
    const vl = new THREE.DirectionalLight(0xffffff, 2.5);
    vl.position.set(1, 2, 1);
    this.vmScene.add(vl);
    // image-based light so metal finishes (holdables, chrome suits) have something to reflect
    const pm = new THREE.PMREMGenerator(this.renderer);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.45;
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
    this.scene.fog = null;
    this.sun.color.setHex(t.sunColor);
    this.sun.position.set(t.sunDir[0], t.sunDir[1], t.sunDir[2]).multiplyScalar(100);
    this.hemi.color.setHex(t.skyHorizon);
    this.hemi.groundColor.setHex(t.rampSide);
    this.hemi.intensity = 0.6 + t.ambient;
    if (this.sky) this.scene.remove(this.sky);
    this.sky = makeSky(t);
    this.scene.add(this.sky);
  }

  private mapGen = 0;
  async loadMap(map: MapData, world: World) {
    const gen = ++this.mapGen;
    this.clearMap();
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

  private async addProps(map: MapData, gen: number) {
    const kit = await loadGLB('kit.glb');
    if (!kit || gen !== this.mapGen) return;
    const byKind = new Map<string, typeof map.props>();
    for (const p of map.props) {
      if (!byKind.has(p.kind)) byKind.set(p.kind, []);
      byKind.get(p.kind)!.push(p);
    }
    const t = this.theme;
    for (const [kind, list] of byKind) {
      const src = kit.scene.getObjectByName(kind) as THREE.Mesh | undefined;
      if (!src) continue;
      const meshes: THREE.Mesh[] = [];
      src.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
      });
      for (const sm of meshes) {
        const mats = (Array.isArray(sm.material) ? sm.material : [sm.material]).map((m) => {
          const c = (m as THREE.MeshStandardMaterial).clone();
          const n = c.name.replace(/\.\d+$/, '');
          if (n === 'Glow') {
            c.emissive = new THREE.Color(t.glow);
            c.emissiveIntensity = 2.2;
            c.color.setHex(t.glow);
          } else if (n === 'Rock') c.color.setHex(t.rock);
          else if (n === 'Crystal') {
            c.color.setHex(t.crystal);
            c.emissive = new THREE.Color(t.crystal);
            c.emissiveIntensity = 0.35;
          } else if (n === 'Frame') c.color.setHex(t.rampTop);
          else if (n === 'Trim') c.color.setHex(t.rampBottom);
          c.fog = false;
          return c;
        });
        const inst = new THREE.InstancedMesh(sm.geometry, mats.length === 1 ? mats[0] : mats, list.length);
        const m4 = new THREE.Matrix4();
        const local = new THREE.Matrix4();
        sm.updateWorldMatrix(true, false);
        local.copy(sm.matrixWorld);
        list.forEach((p, i) => {
          const scale = kind === 'gate_ring' ? 3.2 : kind === 'finish_arch' ? 1.6 : p.scale * (kind.startsWith('prop_') ? 4 : 1);
          m4.compose(
            new THREE.Vector3(p.pos.x * S, p.pos.z * S, -p.pos.y * S),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot - Math.PI / 2),
            new THREE.Vector3(scale, scale, scale),
          );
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

  update(dt: number, time: number, pose: RiderPose | null, ghostPose: RiderPose | null, yaw: number, t: Tuning) {
    if (this.rampMat) this.rampMat.uniforms.uTime.value = time;
    if (this.sky) {
      (this.sky.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
      this.sky.position.copy(this.rig.cam.position);
    }
    if (pose && this.rider) {
      this.rider.update(pose, dt, time);
      this.rider.root.visible = t.cam === 'chase';
      this.rig.update(pose.pos, yaw, pose.speed, pose.turn, dt, t, t.cam);
      // streaks
      const sp = Math.max(0, Math.min(1, (pose.speed - 1300) / 1600));
      this.streakMat.opacity = t.reducedMotion ? 0 : sp * 0.45;
      this.streaks.scale.set(1, 1, 1 + sp * 5);
      const pa = this.streaks.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pa.count; i += 2) {
        let z = pa.getZ(i) + dt * (8 + sp * 60);
        if (z > 1) z -= 31;
        pa.setZ(i, z);
        pa.setZ(i + 1, z - 1);
      }
      pa.needsUpdate = true;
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
