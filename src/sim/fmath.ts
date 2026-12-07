// Deterministic maths for the simulation.
// Only + - * / and Math.sqrt (IEEE-754 correctly rounded on every engine) are used, so a replay
// produces the same bits on every device. Trig comes from a table built here with a Taylor series.

export const ANG = 65536; // angle units per full turn
export const ANG_MASK = ANG - 1;
export const QUARTER = ANG / 4;
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

const SIN = new Float64Array(ANG);
(function build() {
  // first quadrant by Taylor series (x <= pi/2, error < 1e-13), others by symmetry
  for (let i = 0; i <= QUARTER; i++) {
    const x = (i * TAU) / ANG;
    const x2 = x * x;
    let term = x;
    let sum = x;
    for (let k = 1; k <= 11; k++) {
      term = (-term * x2) / ((2 * k) * (2 * k + 1));
      sum += term;
    }
    SIN[i] = sum;
  }
  for (let i = 1; i < QUARTER; i++) SIN[2 * QUARTER - i] = SIN[i];
  for (let i = 0; i < 2 * QUARTER; i++) SIN[2 * QUARTER + i] = -SIN[i];
  SIN[0] = 0;
  SIN[QUARTER] = 1;
  SIN[2 * QUARTER] = 0;
  SIN[3 * QUARTER] = -1;
})();

/** sin of an angle in units (any integer, wraps). */
export function sinU(a: number): number {
  return SIN[a & ANG_MASK];
}
export function cosU(a: number): number {
  return SIN[(a + QUARTER) & ANG_MASK];
}
/** sin/cos for a fractional unit angle by linear interpolation between table entries. */
export function sinF(a: number): number {
  const i = Math.floor(a);
  const f = a - i;
  return SIN[i & ANG_MASK] * (1 - f) + SIN[(i + 1) & ANG_MASK] * f;
}
export function cosF(a: number): number {
  return sinF(a + QUARTER);
}

/** atan2 in angle units [0, ANG). Polynomial (basic ops only); max error ~0.0015 rad. */
export function atan2U(y: number, x: number): number {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  const mn = ax < ay ? ax : ay;
  const mx = ax < ay ? ay : ax;
  const a = mn / mx;
  const s = a * a;
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a; // radians in [0, pi/4]
  if (ay > ax) r = 1.5707963267948966 - r;
  if (x < 0) r = PI - r;
  if (y < 0) r = -r;
  let u = (r * ANG) / TAU;
  if (u < 0) u += ANG;
  return u;
}

/** Shortest signed difference b - a in units, in (-ANG/2, ANG/2]. */
export function angDiff(a: number, b: number): number {
  let d = (b - a) % ANG;
  if (d > ANG / 2) d -= ANG;
  if (d <= -ANG / 2) d += ANG;
  return d;
}

export function wrapU(a: number): number {
  return ((a % ANG) + ANG) % ANG;
}

export const radToU = (r: number) => (r * ANG) / TAU;
export const uToRad = (u: number) => (u * TAU) / ANG;
export const degToU = (d: number) => (d * ANG) / 360;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
