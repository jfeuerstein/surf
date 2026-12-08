// Product-shot thumbnails of 3D items (boards, suits, holdables, cases): one studio rig, one small
// offscreen renderer with the same tone mapping as the game, results cached as blob URLs. Jobs are
// queued and run one per frame so a locker full of new items never stalls the UI for long.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { instance, materialsByName } from './models';
import { makeBoard, Loadout } from './rider';
import { applyFinish, applySuit, FinishSpec, PatternSpec, SuitSpec } from './skins';

export interface ThumbPose {
  /** Rotation applied to the object before framing (radians, XYZ order). */
  rot: [number, number, number];
  /** Fraction of the object's height to frame, from the top (1 = all of it). */
  focusTop?: number;
  /** Extra space around the subject (1 = tight). */
  margin?: number;
}

interface Job {
  key: string;
  build: () => Promise<THREE.Object3D | null>;
  pose: ThumbPose;
  resolve: (url: string | null) => void;
}

const OUT = 320; // px, square
const SS = 2; // supersampling factor

class ThumbRenderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(22, 1, 0.01, 100);
  private out = document.createElement('canvas');
  private cache = new Map<string, Promise<string | null>>();
  private queue: Job[] = [];
  private running = false;
  private holder = new THREE.Group();

  constructor() {
    this.out.width = this.out.height = OUT;
    // studio rig: warm key from upper left, cool rim from behind right, soft sky/ground fill
    const key = new THREE.DirectionalLight(0xfff4e6, 2.4);
    key.position.set(-2.5, 3.5, 4);
    const rim = new THREE.DirectionalLight(0xcfe6ff, 2.2);
    rim.position.set(3, 1.5, -3);
    const fill = new THREE.HemisphereLight(0xeef6ff, 0x3a3226, 0.9);
    this.scene.add(key, rim, fill, this.holder);
  }

  private ensure(): THREE.WebGLRenderer | null {
    if (this.renderer) return this.renderer;
    try {
      const c = document.createElement('canvas');
      c.width = c.height = OUT * SS;
      const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
      r.setPixelRatio(1);
      r.setSize(OUT * SS, OUT * SS, false);
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.NeutralToneMapping;
      r.toneMappingExposure = 1.0;
      r.setClearColor(0x000000, 0);
      const pm = new THREE.PMREMGenerator(r);
      this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.7;
      pm.dispose();
      this.renderer = r;
    } catch (e) {
      console.warn('thumbnail renderer unavailable', e);
      this.renderer = null;
    }
    return this.renderer;
  }

  get(key: string, build: () => Promise<THREE.Object3D | null>, pose: ThumbPose): Promise<string | null> {
    let p = this.cache.get(key);
    if (!p) {
      p = new Promise<string | null>((resolve) => this.queue.push({ key, build, pose, resolve }));
      this.cache.set(key, p);
      this.pump();
    }
    return p;
  }

  private pump() {
    if (this.running) return;
    this.running = true;
    const step = async () => {
      const job = this.queue.shift();
      if (!job) {
        this.running = false;
        this.scheduleRelease();
        return;
      }
      let url: string | null = null;
      try {
        url = await this.render(job);
      } catch (e) {
        console.warn('thumbnail failed', job.key, e);
      }
      job.resolve(url);
      requestAnimationFrame(() => void step());
    };
    requestAnimationFrame(() => void step());
  }

  private releaseT = 0;
  /** iOS allows only a few live WebGL contexts: give this one back once the queue has been idle. */
  private scheduleRelease() {
    clearTimeout(this.releaseT);
    this.releaseT = window.setTimeout(() => {
      if (this.running || !this.renderer) return;
      this.scene.environment?.dispose();
      this.scene.environment = null;
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }, 4000);
  }

  private async render(job: Job): Promise<string | null> {
    const r = this.ensure();
    if (!r) return null;
    const obj = await job.build();
    if (!obj) return null;
    const { pose } = job;
    const pivot = new THREE.Group();
    pivot.add(obj);
    pivot.rotation.set(pose.rot[0], pose.rot[1], pose.rot[2]);
    this.holder.add(pivot);
    pivot.updateMatrixWorld(true);
    // frame: centre the chosen part of the bounds and fit its sphere in the view
    const box = new THREE.Box3().setFromObject(pivot);
    const top = pose.focusTop ?? 1;
    if (top < 1) box.min.y = box.max.y - (box.max.y - box.min.y) * top;
    const c = box.getCenter(new THREE.Vector3());
    const sz = box.getSize(new THREE.Vector3());
    // a cropped shot frames the kept height (arms out would otherwise widen it)
    const rad = top < 1 ? sz.y * 0.62 : sz.length() / 2;
    pivot.position.sub(c);
    const fov = (this.cam.fov * Math.PI) / 180;
    const dist = (rad * (pose.margin ?? 1.08)) / Math.sin(fov / 2);
    this.cam.position.set(0, 0, dist);
    this.cam.near = dist / 50;
    this.cam.far = dist * 4;
    this.cam.lookAt(0, 0, 0);
    this.cam.updateProjectionMatrix();
    r.setRenderTarget(null);
    r.clear();
    r.render(this.scene, this.cam);
    const g = this.out.getContext('2d')!;
    g.clearRect(0, 0, OUT, OUT);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(r.domElement, 0, 0, OUT, OUT);
    this.holder.remove(pivot);
    pivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry && m.name === 'sticker') m.geometry.dispose();
    });
    const blob = await new Promise<Blob | null>((res) => this.out.toBlob(res, 'image/png'));
    return blob ? URL.createObjectURL(blob) : null;
  }
}

let shared: ThumbRenderer | null = null;
const thumbs = () => (shared ??= new ThumbRenderer());

export function boardThumb(shape: Loadout['boardShape'], pattern: PatternSpec): Promise<string | null> {
  const key = `board:${shape}:${JSON.stringify(pattern)}`;
  // deck to camera, nose up and to the right, a little yaw so the rail shows
  return thumbs().get(key, () => makeBoard(shape, pattern), { rot: [Math.PI / 2, 0.35, -0.62], margin: 1.0 });
}

export function holdableThumb(model: string, finish: FinishSpec): Promise<string | null> {
  const key = `hold:${model}:${JSON.stringify(finish)}`;
  return thumbs().get(
    key,
    async () => {
      const inst = await instance(`holdables/${model}.glb`);
      if (!inst) return null;
      applyFinish(materialsByName(inst.root), finish);
      // pose the first frame of idle so blades sit where the inspect view shows them
      const idle = inst.clips.find((c) => c.name === 'idle');
      if (inst.mixer && idle) {
        inst.mixer.clipAction(idle).play();
        inst.mixer.update(0);
      }
      return inst.root;
    },
    { rot: HOLD_THUMB_ROT[model] ?? [0.15, 0.45, -0.75], margin: 1.02 },
  );
}
/** Holdables that read better posed another way: the yo-yo hangs straight from its string. */
const HOLD_THUMB_ROT: Record<string, [number, number, number]> = { tide_yo: [0.12, 0.62, 0], doubloon: [0.1, 0.55, -0.12] };

export function suitThumb(suit: SuitSpec): Promise<string | null> {
  const key = `suit:${JSON.stringify(suit)}`;
  return thumbs().get(
    key,
    async () => {
      const inst = await instance('surfer.glb');
      if (!inst) return null;
      applySuit(materialsByName(inst.root), suit);
      return inst.root;
    },
    // rider faces +X: turn three-quarters to camera, frame head and chest
    { rot: [0.08, -Math.PI / 2 + 0.55, 0], focusTop: 0.46, margin: 1.0 },
  );
}

export function caseThumb(color: number): Promise<string | null> {
  const key = `case:${color}`;
  return thumbs().get(
    key,
    async () => {
      const inst = await instance('case.glb');
      if (!inst) return null;
      const by = materialsByName(inst.root);
      for (const m of by.get('Shell') ?? []) m.color.setHex(color);
      for (const m of by.get('Glow') ?? []) {
        m.emissive = new THREE.Color(color);
        m.emissiveIntensity = 1.6;
      }
      return inst.root;
    },
    { rot: [0.5, -0.6, 0], margin: 1.0 },
  );
}
