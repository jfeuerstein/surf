// Minimal mutable 3-vector for the sim (Z up, Source units).
export interface V3 {
  x: number;
  y: number;
  z: number;
}
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const vcopy = (o: V3, a: V3): V3 => ((o.x = a.x), (o.y = a.y), (o.z = a.z), o);
export const vclone = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const vset = (o: V3, x: number, y: number, z: number): V3 => ((o.x = x), (o.y = y), (o.z = z), o);
export const vdot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const vlen = (a: V3) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const vlen2 = (a: V3) => Math.sqrt(a.x * a.x + a.y * a.y);
export function vnorm(o: V3, a: V3): V3 {
  const l = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
  if (l > 1e-12) {
    o.x = a.x / l;
    o.y = a.y / l;
    o.z = a.z / l;
  } else vset(o, 0, 0, 0);
  return o;
}
export const vadd = (o: V3, a: V3, b: V3): V3 => ((o.x = a.x + b.x), (o.y = a.y + b.y), (o.z = a.z + b.z), o);
export const vsub = (o: V3, a: V3, b: V3): V3 => ((o.x = a.x - b.x), (o.y = a.y - b.y), (o.z = a.z - b.z), o);
export const vscale = (o: V3, a: V3, s: number): V3 => ((o.x = a.x * s), (o.y = a.y * s), (o.z = a.z * s), o);
export const vmad = (o: V3, a: V3, b: V3, s: number): V3 => (
  (o.x = a.x + b.x * s), (o.y = a.y + b.y * s), (o.z = a.z + b.z * s), o
);
export function vcross(o: V3, a: V3, b: V3): V3 {
  const x = a.y * b.z - a.z * b.y;
  const y = a.z * b.x - a.x * b.z;
  const z = a.x * b.y - a.y * b.x;
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
}
export function vlerp(o: V3, a: V3, b: V3, t: number): V3 {
  o.x = a.x + (b.x - a.x) * t;
  o.y = a.y + (b.y - a.y) * t;
  o.z = a.z + (b.z - a.z) * t;
  return o;
}
