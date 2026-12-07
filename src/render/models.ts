// GLB loading (Blender exports in public/models). Every model is cached; callers clone.
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF | null>>();
const base = import.meta.env.BASE_URL;

export function loadGLB(path: string): Promise<GLTF | null> {
  let p = cache.get(path);
  if (!p) {
    p = loader.loadAsync(base + 'models/' + path).then((g) => {
      // some exports start clips at frame 1 (t = 1/30 s); shift them to 0 so loops don't stall a frame
      for (const c of g.animations) {
        let t0 = Infinity;
        for (const tr of c.tracks) if (tr.times.length) t0 = Math.min(t0, tr.times[0]);
        if (t0 > 0 && t0 < 0.1) {
          for (const tr of c.tracks) tr.shift(-t0);
          c.resetDuration();
        }
      }
      return g;
    }).catch((e) => {
      console.warn('model missing', path, e?.message ?? e);
      return null;
    });
    cache.set(path, p);
  }
  return p;
}

export interface ModelInstance {
  root: THREE.Object3D;
  clips: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer | null;
}

export async function instance(path: string): Promise<ModelInstance | null> {
  const g = await loadGLB(path);
  if (!g) return null;
  const root = skeletonClone(g.scene);
  // own copies of materials so recolouring one instance leaves the rest alone
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
      m.frustumCulled = false;
    }
  });
  return { root, clips: g.animations, mixer: g.animations.length ? new THREE.AnimationMixer(root) : null };
}

/** Find a named mesh/object in a loaded GLB and return a clone of it. */
export async function piece(path: string, name: string): Promise<THREE.Object3D | null> {
  const g = await loadGLB(path);
  if (!g) return null;
  const o = g.scene.getObjectByName(name);
  return o ? o.clone(true) : null;
}

export function materialsByName(root: THREE.Object3D): Map<string, THREE.MeshStandardMaterial[]> {
  const out = new Map<string, THREE.MeshStandardMaterial[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const key = mat.name.replace(/\.\d+$/, '');
      if (!out.has(key)) out.set(key, []);
      out.get(key)!.push(mat as THREE.MeshStandardMaterial);
    }
  });
  return out;
}
