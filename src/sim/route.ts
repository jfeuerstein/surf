// A dense polyline along the intended line through a map: used by the assist layer (auto-align),
// progress, the bot and the camera. Deterministic (basic ops only).
import { V3 } from './vec';

export class Route {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly z: Float64Array;
  readonly cum: Float64Array;
  readonly n: number;
  readonly length: number;
  constructor(pts: V3[]) {
    const n = (this.n = pts.length);
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.z = new Float64Array(n);
    this.cum = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.x[i] = pts[i].x;
      this.y[i] = pts[i].y;
      this.z[i] = pts[i].z;
      if (i > 0) {
        const dx = this.x[i] - this.x[i - 1], dy = this.y[i] - this.y[i - 1], dz = this.z[i] - this.z[i - 1];
        this.cum[i] = this.cum[i - 1] + Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
    }
    this.length = this.cum[n - 1];
  }

  /** Distance along the route of the point nearest to (px,py,pz), searching near `hint` (index). */
  nearest(px: number, py: number, pz: number, hint = -1): { i: number; d: number; dist2: number } {
    let lo = 0, hi = this.n - 2;
    if (hint >= 0) {
      lo = Math.max(0, hint - 40);
      hi = Math.min(this.n - 2, hint + 80);
    }
    let bi = lo, bt = 0, bd = Infinity;
    for (let i = lo; i <= hi; i++) {
      const ax = this.x[i], ay = this.y[i], az = this.z[i];
      const bx = this.x[i + 1] - ax, by = this.y[i + 1] - ay, bz = this.z[i + 1] - az;
      const l2 = bx * bx + by * by + bz * bz;
      let t = l2 > 0 ? ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / l2 : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const dx = ax + bx * t - px, dy = ay + by * t - py, dz = az + bz * t - pz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; bi = i; bt = t; }
    }
    return { i: bi, d: this.cum[bi] + (this.cum[bi + 1] - this.cum[bi]) * bt, dist2: bd };
  }

  /** Point and unit tangent at distance d along the route (clamped). */
  at(d: number, out: { x: number; y: number; z: number; tx: number; ty: number; tz: number }, hint = 0) {
    if (d <= 0) d = 0;
    if (d >= this.length) d = this.length;
    let i = hint > 0 && hint < this.n - 1 && this.cum[hint] <= d ? hint : 0;
    while (i < this.n - 2 && this.cum[i + 1] < d) i++;
    const seg = this.cum[i + 1] - this.cum[i];
    const t = seg > 0 ? (d - this.cum[i]) / seg : 0;
    const bx = this.x[i + 1] - this.x[i], by = this.y[i + 1] - this.y[i], bz = this.z[i + 1] - this.z[i];
    out.x = this.x[i] + bx * t;
    out.y = this.y[i] + by * t;
    out.z = this.z[i] + bz * t;
    const l = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
    out.tx = bx / l;
    out.ty = by / l;
    out.tz = bz / l;
    return i;
  }
}
