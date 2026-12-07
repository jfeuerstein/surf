import * as THREE from 'three';
import { V3 } from '../sim/vec';

/** Source units to metres. Sim is Z-up; three.js is Y-up: (x, y, z)sim -> (x, z, -y)three. */
export const S = 0.0254;
export function toThree(v: V3, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(v.x * S, v.z * S, -v.y * S);
}
export function toThreeXYZ(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x * S, z * S, -y * S);
}
/** Direction (no scale). */
export function dirToThree(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, z, -y);
}
/** three.js rotation.y that points an object's -Z forward along sim yaw (radians). */
export function yawToRotY(yawRad: number): number {
  return yawRad - Math.PI / 2;
}
