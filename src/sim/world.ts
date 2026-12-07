// Collision world: analytic surf ramps and axis-aligned boxes, tested against the player's
// 32x32x72 hull (Source style: the hull is folded into each solid as an exact Minkowski sum, then
// the hull centre is treated as a point).
//
// A ramp is a triangular cross-section swept along a dense ridge polyline. The local frame (t, u, w)
// is interpolated continuously along the ridge, so consecutive pieces never expose an internal cap:
// there is no seam for a "rampbug" to catch on. Only the real ends of a ramp are capped.

import { V3 } from './vec';

export interface RampDef {
  ridge: V3[]; // ridge samples, dense (<= ~96 u apart)
  h: number[]; // height ridge->base, per sample
  wl: number[]; // half-width to the left base (u > 0), per sample
  wr: number[]; // half-width to the right base, per sample
  kind?: 'main' | 'hidden' | 'bonus';
  style?: number;
}
export interface BoxDef {
  min: V3;
  max: V3;
  kind?: 'pad' | 'finish' | 'wall';
}

export const COL_DEBUG = { on: false, last: '' };

export interface Contact {
  nx: number;
  ny: number;
  nz: number;
  pen: number;
}

const EPS = 0.03125;
const CELL = 512;

interface RampCol {
  n: number;
  px: Float64Array; py: Float64Array; pz: Float64Array;
  tx: Float64Array; ty: Float64Array; tz: Float64Array;
  ux: Float64Array; uy: Float64Array; uz: Float64Array;
  wx: Float64Array; wy: Float64Array; wz: Float64Array;
  h: Float64Array; wl: Float64Array; wr: Float64Array;
  supStart: number; supEnd: number;
}

type Entry = { kind: 0; r: number; seg: number; zmin: number; zmax: number } | { kind: 1; b: number; zmin: number; zmax: number };

export class World {
  ramps: RampCol[] = [];
  boxes: BoxDef[] = [];
  defs: RampDef[] = [];
  private entries: Entry[] = [];
  private grid = new Map<number, number[]>();
  readonly hx: number; readonly hy: number; readonly hz: number;
  // scratch
  private bestC: Contact = { nx: 0, ny: 0, nz: 0, pen: 0 };
  private tmpC: Contact = { nx: 0, ny: 0, nz: 0, pen: 0 };
  private seen = new Int32Array(0);
  private stamp = 1;

  constructor(hull: [number, number, number]) {
    [this.hx, this.hy, this.hz] = hull;
  }

  sup(nx: number, ny: number, nz: number): number {
    return this.hx * (nx < 0 ? -nx : nx) + this.hy * (ny < 0 ? -ny : ny) + this.hz * (nz < 0 ? -nz : nz);
  }

  addRamp(d: RampDef): number {
    const n = d.ridge.length;
    if (n < 2) throw new Error('ramp needs 2+ samples');
    const F = () => new Float64Array(n);
    const r: RampCol = {
      n, px: F(), py: F(), pz: F(), tx: F(), ty: F(), tz: F(), ux: F(), uy: F(), uz: F(),
      wx: F(), wy: F(), wz: F(), h: F(), wl: F(), wr: F(), supStart: 0, supEnd: 0,
    };
    for (let i = 0; i < n; i++) {
      r.px[i] = d.ridge[i].x; r.py[i] = d.ridge[i].y; r.pz[i] = d.ridge[i].z;
      r.h[i] = d.h[i]; r.wl[i] = d.wl[i]; r.wr[i] = d.wr[i];
    }
    for (let i = 0; i < n; i++) {
      const a = i > 0 ? i - 1 : 0;
      const b = i < n - 1 ? i + 1 : n - 1;
      let tx = r.px[b] - r.px[a], ty = r.py[b] - r.py[a], tz = r.pz[b] - r.pz[a];
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
      tx /= tl; ty /= tl; tz /= tl;
      // u = normalize(Z x t) (horizontal, to the left), w = t x u
      let ux = -ty, uy = tx;
      const ul = Math.sqrt(ux * ux + uy * uy);
      ux /= ul; uy /= ul;
      const wx = ty * 0 - tz * uy;
      const wy = tz * ux - tx * 0;
      const wz = tx * uy - ty * ux;
      r.tx[i] = tx; r.ty[i] = ty; r.tz[i] = tz;
      r.ux[i] = ux; r.uy[i] = uy; r.uz[i] = 0;
      r.wx[i] = wx; r.wy[i] = wy; r.wz[i] = wz;
    }
    r.supStart = this.sup(r.tx[0], r.ty[0], r.tz[0]);
    r.supEnd = this.sup(r.tx[n - 1], r.ty[n - 1], r.tz[n - 1]);
    const ri = this.ramps.length;
    this.ramps.push(r);
    this.defs.push(d);
    // broadphase: one entry per segment
    for (let s = 0; s < n - 1; s++) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (const i of [s, s + 1]) {
        const pts = this.crossVerts(r, i);
        for (let k = 0; k < 3; k++) {
          const [x, y, z] = pts[k];
          if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z;
          if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z;
        }
      }
      const m = 8 + (s === 0 || s === n - 2 ? 48 : 0);
      this.insert({ kind: 0, r: ri, seg: s, zmin: z0 - this.hz - m, zmax: z1 + this.hz + m },
        x0 - this.hx - m, y0 - this.hy - m, x1 + this.hx + m, y1 + this.hy + m);
    }
    return ri;
  }

  addBox(b: BoxDef): number {
    const bi = this.boxes.length;
    this.boxes.push(b);
    const m = 8;
    this.insert({ kind: 1, b: bi, zmin: b.min.z - this.hz - m, zmax: b.max.z + this.hz + m },
      b.min.x - this.hx - m, b.min.y - this.hy - m, b.max.x + this.hx + m, b.max.y + this.hy + m);
    return bi;
  }

  /** World-space corners of the cross-section at sample i: ridge, left base, right base. */
  crossVerts(r: RampCol, i: number): [number, number, number][] {
    const px = r.px[i], py = r.py[i], pz = r.pz[i];
    const h = r.h[i];
    const L: [number, number, number] = [
      px + r.ux[i] * r.wl[i] - r.wx[i] * h, py + r.uy[i] * r.wl[i] - r.wy[i] * h, pz - r.wz[i] * h,
    ];
    const R: [number, number, number] = [
      px - r.ux[i] * r.wr[i] - r.wx[i] * h, py - r.uy[i] * r.wr[i] - r.wy[i] * h, pz - r.wz[i] * h,
    ];
    return [[px, py, pz], L, R];
  }

  private insert(e: Entry, x0: number, y0: number, x1: number, y1: number) {
    const id = this.entries.length;
    this.entries.push(e);
    const ix0 = Math.floor(x0 / CELL), ix1 = Math.floor(x1 / CELL);
    const iy0 = Math.floor(y0 / CELL), iy1 = Math.floor(y1 / CELL);
    for (let ix = ix0; ix <= ix1; ix++)
      for (let iy = iy0; iy <= iy1; iy++) {
        const k = (ix + 32768) * 65536 + (iy + 32768);
        let l = this.grid.get(k);
        if (!l) this.grid.set(k, (l = []));
        l.push(id);
      }
    if (this.seen.length < this.entries.length) {
      const s = new Int32Array(Math.max(64, this.entries.length * 2));
      s.set(this.seen);
      this.seen = s;
    }
  }

  /**
   * Find the contact for a hull centre moving p0 -> p1 (a short step). Returns the deepest
   * penetration (with the entry plane as normal) or null. Contact is written to `out`.
   */
  collide(p0: V3, p1: V3, out: Contact): boolean {
    const k = (Math.floor(p1.x / CELL) + 32768) * 65536 + (Math.floor(p1.y / CELL) + 32768);
    const list = this.grid.get(k);
    if (!list) return false;
    const st = ++this.stamp;
    let found = false;
    const best = this.bestC;
    best.pen = -1;
    for (let j = 0; j < list.length; j++) {
      const id = list[j];
      if (this.seen[id] === st) continue;
      this.seen[id] = st;
      const e = this.entries[id];
      if (p1.z < e.zmin || p1.z > e.zmax) continue;
      const ok = e.kind === 0 ? this.rampSeg(e.r, e.seg, p0, p1, this.tmpC) : this.boxC(e.b, p0, p1, this.tmpC);
      if (ok && COL_DEBUG.on) COL_DEBUG.last += `[${e.kind === 0 ? `r${e.r}s${e.seg}/${this.ramps[e.r].n}` : `b${e.b}`} n=${this.tmpC.nx.toFixed(2)},${this.tmpC.ny.toFixed(2)},${this.tmpC.nz.toFixed(2)} pen=${this.tmpC.pen.toFixed(1)} k=${this.dbgK}] `;
      if (ok && this.tmpC.pen > best.pen) {
        best.nx = this.tmpC.nx; best.ny = this.tmpC.ny; best.nz = this.tmpC.nz; best.pen = this.tmpC.pen;
        found = true;
      }
    }
    if (found) {
      out.nx = best.nx; out.ny = best.ny; out.nz = best.nz; out.pen = best.pen + EPS;
    }
    return found;
  }

  private boxC(bi: number, p0: V3, p1: V3, out: Contact): boolean {
    const b = this.boxes[bi];
    const hx = this.hx, hy = this.hy, hz = this.hz;
    // signed distances outside each of the 6 expanded planes
    const d1 = [p1.x - (b.max.x + hx), b.min.x - hx - p1.x, p1.y - (b.max.y + hy), b.min.y - hy - p1.y, p1.z - (b.max.z + hz), b.min.z - hz - p1.z];
    for (let i = 0; i < 6; i++) if (d1[i] >= 0) return false;
    const d0 = [p0.x - (b.max.x + hx), b.min.x - hx - p0.x, p0.y - (b.max.y + hy), b.min.y - hy - p0.y, p0.z - (b.max.z + hz), b.min.z - hz - p0.z];
    let bi2 = -1, bf = -1;
    for (let i = 0; i < 6; i++)
      if (d0[i] >= 0) {
        const f = d0[i] / (d0[i] - d1[i]);
        if (f > bf) { bf = f; bi2 = i; }
      }
    if (bi2 < 0) {
      let m = -Infinity;
      for (let i = 0; i < 6; i++) if (d1[i] > m) { m = d1[i]; bi2 = i; }
    }
    out.nx = bi2 === 0 ? 1 : bi2 === 1 ? -1 : 0;
    out.ny = bi2 === 2 ? 1 : bi2 === 3 ? -1 : 0;
    out.nz = bi2 === 4 ? 1 : bi2 === 5 ? -1 : 0;
    out.pen = -d1[bi2];
    return true;
  }

  // candidate normals in (u,w), reused
  private dbgK = 0;
  private cu = new Float64Array(12);
  private cw = new Float64Array(12);

  private rampSeg(ri: number, s: number, p0: V3, p1: V3, out: Contact): boolean {
    const r = this.ramps[ri];
    const n = r.n;
    const a = s, b = s + 1;
    const da = (p1.x - r.px[a]) * r.tx[a] + (p1.y - r.py[a]) * r.ty[a] + (p1.z - r.pz[a]) * r.tz[a];
    const db = (p1.x - r.px[b]) * r.tx[b] + (p1.y - r.py[b]) * r.ty[b] + (p1.z - r.pz[b]) * r.tz[b];
    const first = s === 0, last = s === n - 2;
    if (!(da >= 0 || (first && da >= -r.supStart))) return false;
    if (!(db < 0 || (last && db < r.supEnd))) return false;
    let f = da - db > 1e-9 ? da / (da - db) : 0;
    if (f < 0) f = 0; else if (f > 1) f = 1;
    const g = 1 - f;
    let ux = r.ux[a] * g + r.ux[b] * f, uy = r.uy[a] * g + r.uy[b] * f;
    const ul = Math.sqrt(ux * ux + uy * uy);
    ux /= ul; uy /= ul;
    let wx = r.wx[a] * g + r.wx[b] * f, wy = r.wy[a] * g + r.wy[b] * f, wz = r.wz[a] * g + r.wz[b] * f;
    const wlen = Math.sqrt(wx * wx + wy * wy + wz * wz);
    wx /= wlen; wy /= wlen; wz /= wlen;
    const Rx = r.px[a] * g + r.px[b] * f, Ry = r.py[a] * g + r.py[b] * f, Rz = r.pz[a] * g + r.pz[b] * f;
    const h = r.h[a] * g + r.h[b] * f, wl = r.wl[a] * g + r.wl[b] * f, wr = r.wr[a] * g + r.wr[b] * f;
    const q1u = (p1.x - Rx) * ux + (p1.y - Ry) * uy;
    const q1w = (p1.x - Rx) * wx + (p1.y - Ry) * wy + (p1.z - Rz) * wz;
    const q0u = (p0.x - Rx) * ux + (p0.y - Ry) * uy;
    const q0w = (p0.x - Rx) * wx + (p0.y - Ry) * wy + (p0.z - Rz) * wz;

    // candidate edge normals in (u, w)
    const cu = this.cu, cw = this.cw;
    let nc = 0;
    let l = Math.sqrt(h * h + wl * wl);
    cu[nc] = h / l; cw[nc++] = wl / l; // left face
    l = Math.sqrt(h * h + wr * wr);
    cu[nc] = -h / l; cw[nc++] = wr / l; // right face
    cu[nc] = 0; cw[nc++] = -1; // base
    cu[nc] = 1; cw[nc++] = 0;
    cu[nc] = -1; cw[nc++] = 0;
    cu[nc] = 0; cw[nc++] = 1;
    // perpendiculars of the projected world X and Y axes (hull box edges)
    let ex = -wx, ey = ux; // perp of (u.x, w.x)
    l = Math.sqrt(ex * ex + ey * ey);
    if (l > 1e-6) { cu[nc] = ex / l; cw[nc++] = ey / l; cu[nc] = -ex / l; cw[nc++] = -ey / l; }
    ex = -wy; ey = uy;
    l = Math.sqrt(ex * ex + ey * ey);
    if (l > 1e-6) { cu[nc] = ex / l; cw[nc++] = ey / l; cu[nc] = -ex / l; cw[nc++] = -ey / l; }

    let bestK = -1, bestF = -1, maxD1 = -Infinity, maxK = -1;
    let bnx = 0, bny = 0, bnz = 0, bd1 = 0;
    let mnx = 0, mny = 0, mnz = 0;
    for (let k = 0; k < nc; k++) {
      const mu = cu[k], mw = cw[k];
      const nx = mu * ux + mw * wx, ny = mu * uy + mw * wy, nz = mw * wz;
      // triangle support: verts (0,0), (wl,-h), (-wr,-h)
      let ts = 0;
      const sL = mu * wl - mw * h; if (sL > ts) ts = sL;
      const sR = -mu * wr - mw * h; if (sR > ts) ts = sR;
      const off = ts + this.sup(nx, ny, nz);
      const d1 = mu * q1u + mw * q1w - off;
      if (d1 >= 0) return false;
      const d0 = mu * q0u + mw * q0w - off;
      if (d0 >= 0) {
        const fr = d0 / (d0 - d1);
        if (fr > bestF) { bestF = fr; bestK = k; bnx = nx; bny = ny; bnz = nz; bd1 = d1; }
      }
      if (d1 > maxD1) { maxD1 = d1; maxK = k; mnx = nx; mny = ny; mnz = nz; }
    }
    // end caps
    if (first) {
      const tx = r.tx[0], ty = r.ty[0], tz = r.tz[0];
      const d1 = -da - r.supStart;
      if (d1 >= 0) return false;
      const d0 = -((p0.x - r.px[0]) * tx + (p0.y - r.py[0]) * ty + (p0.z - r.pz[0]) * tz) - r.supStart;
      if (d0 >= 0) {
        const fr = d0 / (d0 - d1);
        if (fr > bestF) { bestF = fr; bestK = 99; bnx = -tx; bny = -ty; bnz = -tz; bd1 = d1; }
      }
      if (d1 > maxD1) { maxD1 = d1; maxK = 99; mnx = -tx; mny = -ty; mnz = -tz; }
    }
    if (last) {
      const e = n - 1;
      const tx = r.tx[e], ty = r.ty[e], tz = r.tz[e];
      const d1 = db - r.supEnd;
      if (d1 >= 0) return false;
      const d0 = (p0.x - r.px[e]) * tx + (p0.y - r.py[e]) * ty + (p0.z - r.pz[e]) * tz - r.supEnd;
      if (d0 >= 0) {
        const fr = d0 / (d0 - d1);
        if (fr > bestF) { bestF = fr; bestK = 98; bnx = tx; bny = ty; bnz = tz; bd1 = d1; }
      }
      if (d1 > maxD1) { maxD1 = d1; maxK = 98; mnx = tx; mny = ty; mnz = tz; }
    }
    this.dbgK = bestK >= 0 ? bestK : 100 + maxK;
    if (bestK >= 0) {
      out.nx = bnx; out.ny = bny; out.nz = bnz; out.pen = -bd1;
    } else {
      if (maxK < 0) return false;
      out.nx = mnx; out.ny = mny; out.nz = mnz; out.pen = -maxD1;
    }
    return true;
  }
}
