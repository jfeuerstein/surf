// Clip loading: the frame-1 shift must not compound on key-time arrays GLTFLoader shares.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { startClipsAtZero } from '../src/render/clips';

describe('startClipsAtZero', () => {
  it('shifts shared time arrays once per track, not once per sharer', () => {
    const f = 1 / 30;
    // 61 keys from frame 1 to frame 61, shared by three tracks in one clip and a track in another
    const times = Float32Array.from({ length: 61 }, (_, i) => f + i * f);
    const q = new Float32Array(61 * 4).fill(0).map((_, i) => (i % 4 === 3 ? 1 : 0));
    const v = new Float32Array(61 * 3);
    const ride = new THREE.AnimationClip('ride', -1, [
      new THREE.QuaternionKeyframeTrack('hips.quaternion', times, q),
      new THREE.QuaternionKeyframeTrack('chest.quaternion', times, q),
      new THREE.VectorKeyframeTrack('hips.position', times, v),
    ]);
    const other = new THREE.AnimationClip('other', -1, [new THREE.QuaternionKeyframeTrack('head.quaternion', times, q)]);
    startClipsAtZero([ride, other]);
    for (const c of [ride, other]) {
      expect(c.duration).toBeCloseTo(2, 5);
      for (const t of c.tracks) {
        expect(t.times[0]).toBe(0);
        expect(t.times[t.times.length - 1]).toBeCloseTo(2, 5);
      }
    }
  });

  it('leaves clips that already start at zero alone', () => {
    const times = new Float32Array([0, 0.5, 1]);
    const c = new THREE.AnimationClip('idle', -1, [new THREE.NumberKeyframeTrack('x.morphTargetInfluences', times, new Float32Array([0, 1, 0]))]);
    startClipsAtZero([c]);
    expect(Array.from(c.tracks[0].times)).toEqual([0, 0.5, 1]);
    expect(c.duration).toBe(1);
  });
});
