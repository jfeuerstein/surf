// Touch (and keyboard, for desktop testing) to one TickInput per sim tick.
//
// Thumb yaw: touch down anywhere in the thumb zone. Sideways offset from where the thumb landed
// sets the turn rate (rate mode) or sideways drag turns like a mouse (drag mode). The strafe key
// follows the turn direction; the sim turns a centred thumb into grip on a ramp. A hard steer
// (past `hardFrac` of full offset) is allowed to peel off a ramp. Lift the thumb to coast.
//
// Side hold: hold the left or right half to turn and strafe that way at a fixed rate.
import { ANG } from '../sim/fmath';
import { TickInput } from '../sim/player';
import { Tuning } from './tuning';

const DEG = ANG / 360;

export class TouchInput {
  private pid = -1;
  private anchorX = 0;
  private curX = 0;
  private lastX = 0;
  private vel = 0;
  private sideKeep = 0;
  private sideKeepT = 0;
  private holdSide = 0;
  private holdSince = 0;
  private carry = 0;
  private taps: number[] = [];
  private keys = new Set<string>();
  /** A thumb that went down in the zone while input was off (loading screen, run not live yet). */
  private early: { id: number; x: number; y: number } | null = null;
  enabled = true;
  onInspect: (() => void) | null = null;
  onTouchStart: (() => void) | null = null;
  /** Thumb position for the on-screen guide (null when up). */
  guide: { ax: number; x: number; y: number } | null = null;

  constructor(private el: HTMLElement, private tuning: () => Tuning) {
    el.addEventListener('pointerdown', this.down, { passive: false });
    el.addEventListener('pointermove', this.move, { passive: false });
    el.addEventListener('pointerup', this.up, { passive: false });
    el.addEventListener('pointercancel', this.up, { passive: false });
    el.addEventListener('lostpointercapture', this.up);
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.reset();
      this.early = null;
    });
  }

  /** Drop the hold (run restart, pause, finish). */
  reset() {
    this.pid = -1;
    this.guide = null;
    this.keys.clear();
    this.carry = 0;
  }

  get thumbDown(): boolean {
    return this.pid >= 0;
  }

  private down = (e: PointerEvent) => {
    const t = this.tuning();
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (e.clientY < h * t.touchTop) return; // upper area: HUD buttons, double-tap inspect
    if (e.clientX < t.edgeGuard || e.clientX > w - t.edgeGuard) return;
    if (!this.enabled) {
      // remember it: a thumb put down while the map loads should drop in as soon as the run is live
      // (touch only: a mouse released over a menu element never reports its pointerup here)
      if (e.pointerType !== 'mouse') this.early = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    e.preventDefault();
    const now = performance.now();
    this.taps = this.taps.filter((x) => now - x < 320);
    this.taps.push(now);
    if (this.taps.length >= 2) {
      this.taps.length = 0;
      this.onInspect?.();
    }
    if (this.pid >= 0) return;
    this.grab(e.pointerId, e.clientX, e.clientY);
    this.onTouchStart?.();
  };

  private grab(id: number, x: number, y: number) {
    this.pid = id;
    try {
      this.el.setPointerCapture(id);
    } catch {
      /* synthetic events in tests, or a pointer that is already gone */
    }
    this.anchorX = this.curX = this.lastX = x;
    this.vel = 0;
    this.holdSide = x < this.el.clientWidth / 2 ? -1 : 1;
    this.holdSince = performance.now();
    this.guide = { ax: x, x, y };
  }

  private move = (e: PointerEvent) => {
    if (this.early && e.pointerId === this.early.id) {
      this.early.x = e.clientX;
      this.early.y = e.clientY;
    }
    if (e.pointerId !== this.pid) return;
    e.preventDefault();
    this.curX = e.clientX;
    const t = this.tuning();
    if (t.scheme === 'thumb' && t.thumbMode === 'rate') {
      // let the anchor trail the thumb so it never runs out of screen
      const lim = t.fullOffset * 1.15;
      if (this.curX - this.anchorX > lim) this.anchorX = this.curX - lim;
      if (this.anchorX - this.curX > lim) this.anchorX = this.curX + lim;
    }
    if (t.scheme === 'side') {
      const side = e.clientX < this.el.clientWidth / 2 ? -1 : 1;
      if (side !== this.holdSide) {
        this.holdSide = side;
        this.holdSince = performance.now();
      }
    }
    if (this.guide) {
      this.guide.ax = this.anchorX;
      this.guide.x = this.curX;
      this.guide.y = e.clientY;
    }
  };

  private up = (e: PointerEvent) => {
    if (this.early && e.pointerId === this.early.id) this.early = null;
    if (e.pointerId !== this.pid) return;
    this.early = null;
    this.pid = -1;
    this.guide = null;
  };

  /** One sim tick of input. */
  sample(dt: number, out: TickInput): TickInput {
    const t = this.tuning();
    if (this.pid < 0 && this.early && this.enabled) this.grab(this.early.id, this.early.x, this.early.y);
    let deg = 0;
    let side = 0;
    let hard = false;
    let hold = this.pid >= 0;
    const inv = t.invert ? -1 : 1;
    if (hold) {
      if (t.scheme === 'side') {
        side = this.holdSide * inv;
        deg = -side * t.sideRate * dt;
        hard = performance.now() - this.holdSince >= t.sideHardMs;
      } else if (t.thumbMode === 'rate') {
        const dx = (this.curX - this.anchorX) * inv;
        const ad = Math.abs(dx);
        const o = Math.min(1, Math.max(0, (ad - t.deadzone) / Math.max(1, t.fullOffset - t.deadzone)));
        const rate = t.rateMax * Math.pow(o, t.curve);
        deg = -Math.sign(dx) * rate * dt;
        side = ad > t.deadzone ? Math.sign(dx) : 0;
        hard = o >= t.hardFrac;
      } else {
        const dx = (this.curX - this.lastX) * inv;
        this.lastX = this.curX;
        deg = -dx * t.dragSens;
        this.vel = this.vel * 0.7 + (dx / dt) * 0.3;
        if (Math.abs(this.vel) > 60) {
          this.sideKeep = Math.sign(this.vel);
          this.sideKeepT = 0.16;
        }
        this.sideKeepT -= dt;
        side = this.sideKeepT > 0 ? this.sideKeep : 0;
        hard = Math.abs(this.vel) > 1100;
      }
    }
    // keyboard: arrows/A-D turn and strafe, Space holds grip, Shift = hard
    const L = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const R = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    if (L || R || this.keys.has('Space')) {
      hold = true;
      side = L && !R ? -1 : R && !L ? 1 : 0;
      deg = -side * t.sideRate * 1.4 * dt;
      hard = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    }
    // integer yaw units with the remainder carried, so the log is exact
    const units = deg * DEG + this.carry;
    const dyaw = Math.trunc(units);
    this.carry = units - dyaw;
    out.dyaw = dyaw;
    out.side = side;
    out.hard = hard;
    out.hold = hold;
    return out;
  }
}
