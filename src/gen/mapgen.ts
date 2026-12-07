// Seeded spline-ramp generator. One generator builds the named maps, the bonuses and the Daily Wave.
//
// It lays down the *ride line* first (where a rider's hull centre should travel: along a ramp face at
// ~45% of its height, then a ballistic arc across each gap) and then places every ramp so that its
// face passes under that line. The line keeps a rough speed estimate so gap drops match the speed a
// rider will actually carry. Deterministic: Rng + LUT trig + basic ops only.

import { ANG, atan2U, cosF, degToU, sinF } from '../sim/fmath';
import { BOT_DEFAULT, Bot, runBot } from '../sim/bot';
import { TickInput } from '../sim/player';
import { PHYS_DEFAULT } from '../sim/phys';
import { Rng } from '../sim/rng';
import { Gate, MapData, MapProp, Run, Spawn } from '../sim/run';
import { Route } from '../sim/route';
import { V3 } from '../sim/vec';
import { BoxDef, COL_DEBUG, RampDef, World } from '../sim/world';

export interface GenParams {
  stages: number;
  rampsPerStage: [number, number];
  rampLen: [number, number];
  height: [number, number];
  faceDeg: [number, number]; // face steepness from horizontal (> 45.57 to be surfable)
  slopeDeg: [number, number]; // ride line descent along the ramp
  turnDeg: [number, number]; // total heading change on one ramp (abs)
  gap: [number, number];
  insideBias: number; // chance the ridden face is on the inside of the ramp's turn
  hiddenChance: number;
  vStart: number;
}

export const TIER_PARAMS: Record<number, GenParams> = {
  1: { stages: 4, rampsPerStage: [3, 4], rampLen: [3200, 4600], height: [700, 900], faceDeg: [50, 54], slopeDeg: [7, 10], turnDeg: [0, 25], gap: [260, 520], insideBias: 0.9, hiddenChance: 0.12, vStart: 560 },
  2: { stages: 5, rampsPerStage: [3, 4], rampLen: [2800, 4400], height: [640, 860], faceDeg: [51, 56], slopeDeg: [6, 10], turnDeg: [10, 45], gap: [420, 800], insideBias: 0.7, hiddenChance: 0.15, vStart: 560 },
  3: { stages: 6, rampsPerStage: [3, 4], rampLen: [2400, 4200], height: [600, 840], faceDeg: [52, 58], slopeDeg: [5, 9], turnDeg: [15, 55], gap: [560, 1000], insideBias: 0.55, hiddenChance: 0.2, vStart: 560 },
};

export const GEN_DEBUG: string[] = [];
export const GEN_TRACE = { on: false, buf: [] as string[] };
export const RIDE_F = 0.45; // ride line sits this fraction of the face height below the ridge
const STEP = 64; // sample spacing along ramps
const LAND_MARGIN = 120; // the next ramp sits this far below the expected arrival, so riders come down onto it
const G = PHYS_DEFAULT.gravity;

export interface GenOptions {
  id?: string;
  name?: string;
  world?: number;
  params?: Partial<GenParams>;
}

interface Pose {
  x: number;
  y: number;
  z: number;
  hd: number; // heading, angle units
}

export function generateMap(seed: number, tier: number, opts: GenOptions = {}): MapData {
  for (let attempt = 0; attempt < 8; attempt++) {
    const m = buildMap(seed, tier, opts, attempt, false);
    if (m) return m;
  }
  return buildMap(seed, tier, opts, 0, true)!;
}

/** Map plus generator bookkeeping (attempts used) for tests. */
export function generateMapInfo(seed: number, tier: number, opts: GenOptions = {}): { map: MapData; attempts: number; validated: boolean } {
  for (let attempt = 0; attempt < 8; attempt++) {
    const m = buildMap(seed, tier, opts, attempt, false);
    if (m) return { map: m, attempts: attempt + 1, validated: true };
  }
  return { map: buildMap(seed, tier, opts, 0, true)!, attempts: 8, validated: false };
}

/**
 * Lay the course ramp by ramp while the bot rides it: each gap is sized from the speed, height and
 * heading the rider actually carries off the previous ramp, so the next ramp is where a rider lands.
 * Returns null if the bot falls (the caller retries with another attempt number).
 */
function buildMap(seed: number, tier: number, opts: GenOptions, attempt: number, force: boolean): MapData | null {
  const P: GenParams = { ...TIER_PARAMS[tier], ...(opts.params ?? {}) };
  const rng = new Rng((seed * 2654435761 + tier * 40503 + attempt * 977) >>> 0);
  const map: MapData = {
    id: opts.id ?? `gen-${tier}-${seed}`,
    name: opts.name ?? `Seed ${seed}`,
    seed, tier, world: opts.world ?? tier - 1,
    ramps: [], boxes: [], route: [], gates: [], props: [],
    spawn: null as unknown as Spawn, killZ: -1e9,
  };
  const { ramps, route, gates, props } = map;
  const world = new World(PHYS_DEFAULT.hullHalf);
  const pose: Pose = { x: 0, y: 0, z: 0, hd: 0 };
  const rampsPerStage: number[] = [];
  for (let s = 0; s < P.stages; s++) rampsPerStage.push(rng.int(P.rampsPerStage[0], P.rampsPerStage[1]));
  let lastSide = rng.chance(0.5) ? 1 : -1;
  const placed: { x0: number; y0: number; x1: number; y1: number; z0: number; z1: number }[] = [];
  let run: Run | null = null;
  const bot = new Bot();
  const inp: TickInput = { dyaw: 0, side: 0, hard: false, hold: true };
  let stageMinZ = Infinity;
  let pendingSpawnGate: Gate | null = null;

  const total = rampsPerStage.reduce((a, b) => a + b, 0);
  let idx = 0;
  for (let st = 0; st < P.stages; st++) {
    stageMinZ = Infinity;
    for (let k = 0; k < rampsPerStage[st]; k++, idx++) {
      const lastRamp = idx === total - 1;
      const stageEnd = k === rampsPerStage[st] - 1;
      const len = rng.range(P.rampLen[0], P.rampLen[1]);
      const h = rng.range(P.height[0], P.height[1]);
      const face = rng.range(P.faceDeg[0], P.faceDeg[1]);
      const w = h / tanDeg(face);
      const slope = rng.range(P.slopeDeg[0], P.slopeDeg[1]);
      let turn = rng.range(P.turnDeg[0], P.turnDeg[1]) * (rng.chance(0.5) ? 1 : -1);
      const hdDeg = (wrapHd(pose.hd) * 360) / ANG;
      const hdN = hdDeg > 180 ? hdDeg - 360 : hdDeg;
      if (hdN + turn > 70) turn = -Math.abs(turn);
      if (hdN + turn < -70) turn = Math.abs(turn);
      const inside = turn > 0 ? 1 : -1;
      let side: number;
      if (Math.abs(turn) < 6) side = rng.chance(0.6) ? -lastSide : lastSide;
      else side = rng.chance(P.insideBias) ? inside : -inside;
      lastSide = side;
      const r = layRamp(pose, len, h, w, slope, turn, side);
      ramps.push(r.ramp);
      placed.push(r.bounds);
      world.addRamp(r.ramp);
      for (const p of r.line) route.push(p);
      stageMinZ = Math.min(stageMinZ, r.bounds.z0);
      if (!run) {
        const i = Math.min(4, r.line.length - 1);
        map.spawn = { pos: { ...r.line[i] }, yaw: r.yaws[i], speed: P.vStart, dir: dirOf(r.yaws[i], slope) };
        map.killZ = r.bounds.z0 - 2500;
        run = new Run(map, PHYS_DEFAULT, 0, world, new Route(route));
        run.step(inp);
      } else {
        run.route = new Route(route);
      }
      if (pendingSpawnGate) {
        const i = Math.min(4, r.line.length - 1);
        pendingSpawnGate.spawn = { pos: { ...r.line[i] }, yaw: r.yaws[i], speed: pendingSpawnGate.spawn.speed, dir: dirOf(r.yaws[i], slope) };
        pendingSpawnGate = null;
      }
      // provisional kill height while the stage is still being laid
      if (st === 0) map.killZ = stageMinZ - 900;
      else gates[st - 1].killZ = stageMinZ - 900;

      // ride the ramp to its end
      const e = r.line[r.line.length - 1];
      const ey = r.yaws[r.yaws.length - 1];
      const ex = cosF(ey), eyy = sinF(ey);
      let ok = false;
      for (let t = 0; t < 4000; t++) {
        bot.input(run, inp);
        if (GEN_TRACE.on) { const q = run.ps; GEN_TRACE.buf.push(`${t} surf=${q.surfing ? 1 : 0} hs=${Math.hypot(q.vel.x, q.vel.y).toFixed(0)} vz=${q.vel.z.toFixed(0)} z=${q.pos.z.toFixed(0)} in=${inp.hold ? 'H' : '-'}${inp.side} dy=${inp.dyaw} sn=${q.sn.x.toFixed(2)},${q.sn.y.toFixed(2)},${q.sn.z.toFixed(2)}`); if (GEN_TRACE.buf.length > 1400) GEN_TRACE.buf.shift(); }
        if (GEN_TRACE.on) { COL_DEBUG.on = true; COL_DEBUG.last = ''; }
        const hs0 = Math.hypot(run.ps.vel.x, run.ps.vel.y);
        const v0 = `${run.ps.vel.x.toFixed(0)},${run.ps.vel.y.toFixed(0)},${run.ps.vel.z.toFixed(0)} surf=${run.ps.surfing} air=${run.ps.airTicks} in=${inp.hold ? 'H' : '-'}${inp.side} dy=${inp.dyaw} yaw=${run.ps.yaw}`;
        run.step(inp);
        if (GEN_TRACE.on && hs0 - Math.hypot(run.ps.vel.x, run.ps.vel.y) > 300) GEN_DEBUG.push(`DROP idx ${idx} t ${t} ${hs0.toFixed(0)} v0=${v0} v1=${run.ps.vel.x.toFixed(0)},${run.ps.vel.y.toFixed(0)},${run.ps.vel.z.toFixed(0)}: ${COL_DEBUG.last}`);
        if (run.respawns > 0 && !force) { if (GEN_TRACE.on) GEN_DEBUG.push(GEN_TRACE.buf.join('\n')); GEN_DEBUG.push(`ramp ${idx} side ${side} turn ${turn.toFixed(0)} face ${face.toFixed(0)} t ${t}`); return null; }
        const ps = run.ps;
        if ((ps.pos.x - e.x) * ex + (ps.pos.y - e.y) * eyy > 0) { ok = true; break; }
      }
      if (!ok && !force) return null;
      const ps = run.ps;
      const V = Math.max(300, Math.sqrt(ps.vel.x * ps.vel.x + ps.vel.y * ps.vel.y));
      const hd = Math.round(atan2U(ps.vel.y, ps.vel.x));
      const c = ps.vel.x / V, s = ps.vel.y / V;
      const vz0 = ps.vel.z;
      const x0 = ps.pos.x, y0 = ps.pos.y, z0 = ps.pos.z;
      const gap = lastRamp ? 700 : rng.range(P.gap[0], P.gap[1]);
      const t = gap / V;
      const gdrop = -vz0 * t + 0.5 * G * t * t;
      const margin = LAND_MARGIN + 0.15 * Math.max(0, gdrop);
      const nArc = Math.max(2, Math.ceil(gap / STEP));
      for (let i = 1; i <= nArc; i++) {
        const d = (gap * i) / nArc;
        const tt = d / V;
        const f = i / nArc;
        route.push({ x: x0 + c * d, y: y0 + s * d, z: z0 + vz0 * tt - 0.5 * G * tt * tt - margin * f * f });
      }
      run.route = new Route(route);
      if (stageEnd) {
        const mid = gap / 2, tm = mid / V;
        const gpos = { x: x0 + c * mid, y: y0 + s * mid, z: z0 + vz0 * tm - 0.5 * G * tm * tm };
        const gate: Gate = {
          pos: gpos, dir: { x: c, y: s, z: 0 }, radius: 2400,
          spawn: { pos: gpos, yaw: hd, speed: Math.max(P.vStart, V * 0.92), dir: { x: c, y: s, z: 0 } },
          killZ: z0 - 2500, finish: lastRamp,
        };
        gates.push(gate);
        if (!lastRamp) pendingSpawnGate = gate;
      }
      pose.x = x0 + c * gap;
      pose.y = y0 + s * gap;
      pose.z = z0 + vz0 * t - 0.5 * G * t * t - margin;
      pose.hd = hd;
      if (lastRamp) {
        const fz = pose.z - 500;
        const fx = pose.x + c * 1400, fy = pose.y + s * 1400;
        const fb: BoxDef = { min: { x: fx - 1800, y: fy - 1800, z: fz - 240 }, max: { x: fx + 1800, y: fy + 1800, z: fz }, kind: 'finish' };
        map.boxes.push(fb);
        world.addBox(fb);
        gates[gates.length - 1].killZ = fz - 900;
        props.push({ kind: 'finish_arch', pos: { x: pose.x + c * 200, y: pose.y + s * 200, z: fz }, rot: Math.atan2(s, c), scale: 1 });
        // fly to the finish
        for (let t2 = 0; t2 < 1500 && !run.finished; t2++) {
          bot.input(run, inp);
          run.step(inp);
          if (run.respawns > 0 && !force) return null;
        }
        if (!run.finished && !force) return null;
      }
    }
  }

  // hidden lines: a steeper bonus ramp beside a main ramp, reached by a hard launch
  const mainCount = ramps.length;
  for (let i = 1; i < mainCount - 1; i++) {
    if (!rng.chance(P.hiddenChance)) continue;
    const hr = hiddenRamp(ramps[i], rng);
    // it sits beside its own ramp by design, so test against every other placed ramp
    if (hr && !overlaps(hr.bounds, placed.filter((_, k) => k !== i))) {
      ramps.push(hr.ramp);
      placed.push(hr.bounds);
    }
  }

  const sp = map.spawn;
  props.push({ kind: 'start_pad', pos: { x: sp.pos.x - sp.dir.x * 520, y: sp.pos.y - sp.dir.y * 520, z: sp.pos.z - 80 }, rot: Math.atan2(sp.dir.y, sp.dir.x), scale: 1 });
  for (let gi = 0; gi < gates.length - 1; gi++) {
    const g = gates[gi];
    props.push({ kind: 'gate_ring', pos: { ...g.pos }, rot: Math.atan2(g.dir.y, g.dir.x), scale: 1 });
  }
  scatterProps(rng, route, props);

  // validate the finished map with a fresh run, and set medal times from the bot's time
  const check = runBot(new Run(map, PHYS_DEFAULT, 0), BOT_DEFAULT, 30000);
  if ((!check.finished || check.respawns > 0) && !force) return null;
  const T = check.time;
  map.medals = { gold: round1(T * 1.0), silver: round1(T * 1.12), bronze: round1(T * 1.3) };
  map.author = { log: check.log, time: T };
  return map;
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const wrapHd = (h: number) => ((h % ANG) + ANG) % ANG;

function tanDeg(d: number): number {
  const a = degToU(d);
  return sinF(a) / cosF(a);
}

function dirOf(hd: number, slopeDeg: number): V3 {
  const a = degToU(slopeDeg);
  const ca = cosF(a), sa = sinF(a);
  return { x: cosF(hd) * ca, y: sinF(hd) * ca, z: -sa };
}

/**
 * Lay one ramp along the pose: the ride line advances `len` with a constant turn rate and descent,
 * and the ramp ridge is offset so that the chosen face passes under the line.
 */
function layRamp(pose: Pose, len: number, h: number, w: number, slopeDeg: number, turnDeg: number, side: number) {
  const n = Math.max(3, Math.ceil(len / STEP) + 1);
  const ds = len / (n - 1);
  const dHd = degToU(turnDeg) / (n - 1);
  const ta = tanDeg(slopeDeg);
  const ridge: V3[] = [];
  const line: V3[] = [];
  const yaws: number[] = [];
  const l = Math.sqrt(h * h + w * w);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const mid = pose.hd + dHd * 0.5;
      pose.x += cosF(mid) * ds;
      pose.y += sinF(mid) * ds;
      pose.z -= ds * ta;
      pose.hd += dHd;
    }
    const c = cosF(pose.hd), s = sinF(pose.hd);
    // frame: t (with descent), u horizontal left, wv = t x u
    const tl = Math.sqrt(1 + ta * ta);
    const tx = c / tl, ty = s / tl, tz = -ta / tl;
    const ux = -s, uy = c;
    const wx = -tz * uy, wy = tz * ux, wz = tx * uy - ty * ux;
    // face surface point under the line: ridge - side*u*(f*w) ... solve for ridge from the line
    // face normal n = (side*h*u + w*wv)/l ; hull support along n
    const nx = (side * h * ux + w * wx) / l, ny = (side * h * uy + w * wy) / l, nz = (w * wz) / l;
    const sup = 16 * Math.abs(nx) + 16 * Math.abs(ny) + 36 * Math.abs(nz) + 1;
    // the line point is the hull centre: face point + n*sup
    const fx = pose.x - nx * sup, fy = pose.y - ny * sup, fz = pose.z - nz * sup;
    const rx = fx - side * ux * RIDE_F * w + wx * RIDE_F * h;
    const ry = fy - side * uy * RIDE_F * w + wy * RIDE_F * h;
    const rz = fz + wz * RIDE_F * h;
    ridge.push({ x: rx, y: ry, z: rz });
    line.push({ x: pose.x, y: pose.y, z: pose.z });
    yaws.push(Math.round(pose.hd) & (ANG - 1));
    for (const [px, py, pz] of [[rx, ry, rz], [rx + ux * w - wx * h, ry + uy * w - wy * h, rz - wz * h], [rx - ux * w - wx * h, ry - uy * w - wy * h, rz - wz * h]]) {
      if (px < x0) x0 = px; if (py < y0) y0 = py; if (pz < z0) z0 = pz;
      if (px > x1) x1 = px; if (py > y1) y1 = py; if (pz > z1) z1 = pz;
    }
  }
  const ramp: RampDef = { ridge, h: ridge.map(() => h), wl: ridge.map(() => w), wr: ridge.map(() => w), kind: 'main', style: side };
  return { ramp, line, yaws, bounds: { x0, y0, z0, x1, y1, z1 } };
}

function hiddenRamp(main: RampDef, rng: Rng) {
  const side = main.style ?? 1;
  const n = main.ridge.length;
  if (n < 20) return null;
  const a = Math.floor(n * 0.1), b = Math.floor(n * 0.75);
  const h0 = main.h[0], w0 = main.wl[0];
  const off = (w0 * 2 + 700) * -side; // beside the ridden face, out past it
  const lift = rng.range(250, 450);
  const ridge: V3[] = [];
  for (let i = a; i <= b; i++) {
    const p = main.ridge[i];
    const q = main.ridge[Math.min(n - 1, i + 1)], o = main.ridge[Math.max(0, i - 1)];
    const tx = q.x - o.x, ty = q.y - o.y;
    const tl = Math.sqrt(tx * tx + ty * ty) || 1;
    const ux = -ty / tl, uy = tx / tl;
    const f = (i - a) / (b - a);
    // converge toward the main ramp at the end, and descend faster (a speed line)
    const lat = off * (1 - 0.55 * f);
    ridge.push({ x: p.x + ux * lat, y: p.y + uy * lat, z: p.z + lift * (1 - f) + 60 });
  }
  const h = h0 * 0.8, w = w0 * 0.85;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const p of ridge) {
    x0 = Math.min(x0, p.x - w - 200); x1 = Math.max(x1, p.x + w + 200);
    y0 = Math.min(y0, p.y - w - 200); y1 = Math.max(y1, p.y + w + 200);
    z0 = Math.min(z0, p.z - h - 100); z1 = Math.max(z1, p.z + 100);
  }
  const ramp: RampDef = { ridge, h: ridge.map(() => h), wl: ridge.map(() => w), wr: ridge.map(() => w), kind: 'hidden', style: -side };
  return { ramp, bounds: { x0, y0, z0, x1, y1, z1 } };
}

function overlaps(b: { x0: number; y0: number; x1: number; y1: number; z0: number; z1: number }, list: typeof b[]): boolean {
  // coarse: compare against every placed ramp's box shrunk a little (boxes of curved ramps are loose)
  for (const o of list) {
    if (b.x0 < o.x1 - 300 && b.x1 > o.x0 + 300 && b.y0 < o.y1 - 300 && b.y1 > o.y0 + 300 && b.z0 < o.z1 && b.z1 > o.z0) return true;
  }
  return false;
}

function scatterProps(rng: Rng, route: V3[], props: MapProp[]) {
  // scenery only (no collision): sea stacks and beacons well clear of the whole course, rising from below
  const kinds = ['prop_rock', 'prop_rock', 'prop_spire', 'prop_beacon'];
  const n = Math.min(60, Math.floor(route.length / 6));
  const sparse = route.filter((_, i) => i % 6 === 0);
  const CLEAR = 4200;
  let tries = 0;
  for (let i = 0; i < n && tries < n * 6; tries++) {
    const p = route[rng.int(0, route.length - 1)];
    const ang = rng.range(0, Math.PI * 2);
    const d = rng.range(5000, 15000);
    const x = p.x + Math.cos(ang) * d, y = p.y + Math.sin(ang) * d;
    let ok = true;
    for (const q of sparse) {
      const dx = q.x - x, dy = q.y - y;
      if (dx * dx + dy * dy < CLEAR * CLEAR) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    i++;
    props.push({
      kind: rng.pick(kinds),
      pos: { x, y, z: p.z + rng.range(-4200, -900) },
      rot: rng.range(0, Math.PI * 2),
      scale: rng.range(0.8, 2.2),
    });
  }
}
