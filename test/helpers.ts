import { MapData } from '../src/sim/run';
import { RampDef } from '../src/sim/world';
import { V3 } from '../src/sim/vec';

/** A ramp whose ridge follows f(s) for s in [0,len], sampled every `step` units. */
export function rampAlong(f: (s: number) => V3, len: number, h = 600, w = 450, step = 64): RampDef {
  const n = Math.max(2, Math.ceil(len / step) + 1);
  const ridge: V3[] = [];
  for (let i = 0; i < n; i++) ridge.push(f((i / (n - 1)) * len));
  return { ridge, h: ridge.map(() => h), wl: ridge.map(() => w), wr: ridge.map(() => w) };
}

/** One straight descending ramp along +x, spawn on its right face (the -y side). */
export function straightRampMap(opts: { len?: number; drop?: number; h?: number; w?: number } = {}): MapData {
  const len = opts.len ?? 6000, drop = opts.drop ?? 600, h = opts.h ?? 600, w = opts.w ?? 450;
  const ramp = rampAlong((s) => ({ x: s, y: 0, z: -(drop * s) / len }), len, h, w);
  // a point on the right face at 40% height, pushed out along the face normal
  const l = Math.sqrt(h * h + w * w);
  const nY = -h / l, nZ = w / l;
  const fy = -w * 0.4, fz = -h * 0.4 - (drop * 400) / len;
  const sup = 16 * Math.abs(nY) + 36 * nZ + 1;
  const spawn = { pos: { x: 400, y: fy + nY * sup, z: fz + nZ * sup }, yaw: 0, speed: 400, dir: { x: 1, y: 0, z: 0 } };
  return {
    id: 'test', name: 'Test', seed: 0, tier: 1, world: 0, ramps: [ramp], boxes: [],
    route: [{ x: 0, y: -w / 2, z: -h / 2 }, { x: len, y: -w / 2, z: -h / 2 - drop }],
    spawn, killZ: -4000, gates: [{ pos: { x: len - 200, y: 0, z: -drop }, dir: { x: 1, y: 0, z: 0 }, radius: 3000, spawn, killZ: -4000, finish: true }],
    props: [],
  };
}
