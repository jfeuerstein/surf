// Clip player for a holdable (docs/ASSETS.md: draw, idle, inspect, inspect_rare). One action is
// in charge at a time and every change is a short crossfade, so a holdable never blends two clips at
// full weight (draw used to play at half strength under idle) and never drops to its bind pose for a
// frame when a one-shot ends (three restores the bind pose when a binding's last action stops).
import * as THREE from 'three';

const FADE_IN = 0.12; // s, idle -> inspect
const FADE_BACK = 0.2; // s, one-shot -> idle, overlapping the one-shot's last frames

export class HoldAnim {
  private acts = new Map<string, THREE.AnimationAction>();
  private cur: THREE.AnimationAction | null = null;
  private left = 0; // seconds until the current one-shot ends (0 while idling)
  private oneShot = '';

  constructor(
    readonly mixer: THREE.AnimationMixer,
    clips: THREE.AnimationClip[],
    draw = true,
  ) {
    for (const c of clips) {
      const a = mixer.clipAction(c);
      if (c.name !== 'idle') {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true; // hold the last frame while fading back to idle
      }
      this.acts.set(c.name, a);
    }
    if (draw && this.acts.has('draw')) this.start('draw', 0);
    else this.start('idle', 0);
  }

  private start(name: string, fade: number): number {
    const a = this.acts.get(name);
    if (!a) return 0;
    const prev = this.cur;
    a.reset();
    a.setEffectiveTimeScale(1);
    a.setEffectiveWeight(1);
    a.play();
    if (prev && prev !== a) {
      if (fade > 0) prev.crossFadeTo(a, fade, false);
      else prev.stop();
    }
    this.cur = a;
    this.oneShot = name === 'idle' ? '' : name;
    this.left = name === 'idle' ? 0 : a.getClip().duration;
    return this.left;
  }

  /** Start an inspect unless one is playing. Returns its length (s), or 0. */
  inspect(rare: boolean): number {
    if (this.oneShot.startsWith('inspect')) return 0;
    const name = rare && this.acts.has('inspect_rare') ? 'inspect_rare' : 'inspect';
    if (!this.acts.has(name)) return 0;
    return this.start(name, FADE_IN);
  }

  /** The running inspect clip's name ('inspect' or 'inspect_rare'), or '' when idle or drawing. */
  get inspectName(): string {
    return this.oneShot.startsWith('inspect') ? this.oneShot : '';
  }

  /** Seconds left of a running inspect (0 when idle or drawing). */
  get inspectLeft(): number {
    return this.oneShot.startsWith('inspect') ? Math.max(0, this.left) : 0;
  }

  update(dt: number) {
    if (this.oneShot) {
      this.left -= dt;
      // hand back to idle so the fade ends as the one-shot does
      if (this.left <= FADE_BACK) this.start('idle', Math.max(0.05, this.left));
    }
    this.mixer.update(dt);
  }

  /** Pose the first frame of idle without playing anything else (thumbnails). */
  static restPose(mixer: THREE.AnimationMixer, clips: THREE.AnimationClip[]) {
    const idle = clips.find((c) => c.name === 'idle');
    if (!idle) return;
    mixer.clipAction(idle).play();
    mixer.update(0);
  }
}
