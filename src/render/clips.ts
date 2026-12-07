// Clip fix-ups applied once when a GLB loads (no DOM, so tests can run it).
import * as THREE from 'three';

/**
 * Blender exports start clips at frame 1 (t = 1/30 s); shift each such clip to start at 0 so loops
 * don't stall a frame. GLTFLoader shares one times array between every track keyed on the same
 * frames (and between clips), so each track gets its own shifted copy: shifting in place moved a
 * shared array once per track, which truncated clips and broke their loops.
 */
export function startClipsAtZero(clips: THREE.AnimationClip[]) {
  for (const c of clips) {
    let t0 = Infinity;
    for (const tr of c.tracks) if (tr.times.length) t0 = Math.min(t0, tr.times[0]);
    if (t0 > 0 && t0 < 0.1) {
      for (const tr of c.tracks) tr.times = Float32Array.from(tr.times, (t) => Math.max(0, t - t0));
      c.resetDuration();
    }
  }
}
