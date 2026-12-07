// A run on one map: timer, stages, gates, respawns and the input log. Deterministic.
import { atan2U } from './fmath';
import { DT, Phys, PHYS_DEFAULT } from './phys';
import { NO_INPUT, PlayerState, TickInput, clonePlayer, newPlayer, packInput, stepPlayer, unpackInput } from './player';
import { Route } from './route';
import { BoxDef, RampDef, World } from './world';
import { V3 } from './vec';

export interface Spawn {
  pos: V3;
  yaw: number; // angle units
  speed: number; // along dir
  dir: V3; // unit
}
export interface Gate {
  pos: V3;
  dir: V3; // unit, horizontal: crossing direction
  radius: number;
  spawn: Spawn; // respawn point for the stage after this gate
  killZ: number; // kill height for the stage after this gate
  finish?: boolean;
}
export interface MapProp {
  kind: string;
  pos: V3;
  rot: number; // radians about up
  scale: number;
}
export interface MapData {
  id: string;
  name: string;
  seed: number;
  tier: number; // 1..3
  world: number; // theme index
  ramps: RampDef[];
  boxes: BoxDef[];
  route: V3[];
  spawn: Spawn;
  killZ: number;
  gates: Gate[]; // stage boundaries in order; the last is the finish
  props: MapProp[];
  medals?: { gold: number; silver: number; bronze: number }; // seconds
  author?: { log: number[]; time: number }; // the validating bot's run (assist 0, default physics): the gold ghost
}

export const MAX_RUN_TICKS = 10 * 60 * 100;

export type RunEvent =
  | { t: 'gate'; stage: number; tick: number }
  | { t: 'finish'; tick: number }
  | { t: 'respawn'; stage: number }
  | { t: 'land'; speed: number }
  | { t: 'start' };

export function buildWorld(map: MapData, phys: Phys): World {
  const w = new World(phys.hullHalf);
  for (const r of map.ramps) w.addRamp(r);
  for (const b of map.boxes) w.addBox(b);
  return w;
}

export class Run {
  readonly world: World;
  route: Route;
  ps: PlayerState;
  prev: PlayerState; // state at the previous tick, for render interpolation
  started = false;
  finished = false;
  failed = false;
  tick = 0;
  stage = 0;
  splits: number[] = [];
  log: number[] = [];
  respawns = 0;
  maxSpeed = 0;
  surfTicksTotal = 0;
  events: RunEvent[] = [];

  constructor(readonly map: MapData, readonly phys: Phys = PHYS_DEFAULT, readonly assistPct = 0, world?: World, route?: Route) {
    this.world = world ?? buildWorld(map, phys);
    this.route = route ?? new Route(map.route);
    this.ps = this.spawnPlayer(map.spawn);
    this.prev = clonePlayer(this.ps);
  }

  private spawnPlayer(sp: Spawn): PlayerState {
    return newPlayer(sp.pos, sp.yaw, { x: sp.dir.x * sp.speed, y: sp.dir.y * sp.speed, z: sp.dir.z * sp.speed });
  }

  get time(): number {
    return this.tick * DT;
  }
  get assist(): number {
    return this.assistPct / 100;
  }
  currentSpawn(): Spawn {
    return this.stage === 0 ? this.map.spawn : this.map.gates[this.stage - 1].spawn;
  }
  currentKillZ(): number {
    return this.stage === 0 ? this.map.killZ : this.map.gates[this.stage - 1].killZ;
  }

  /** Advance one tick. Before the first held input the player waits at the spawn. */
  step(inp: TickInput) {
    this.prev = clonePlayer(this.ps);
    if (this.finished || this.failed) return;
    if (!this.started) {
      if (!inp.hold) return;
      this.started = true;
      this.events.push({ t: 'start' });
    }
    this.log.push(packInput(inp));
    this.tick++;
    const ps = this.ps;
    const ox = ps.pos.x, oy = ps.pos.y;
    stepPlayer(ps, inp, this.world, this.phys, this.assist, this.route);
    const hs = Math.sqrt(ps.vel.x * ps.vel.x + ps.vel.y * ps.vel.y);
    if (hs > this.maxSpeed) this.maxSpeed = hs;
    if (ps.surfing) this.surfTicksTotal++;
    if (ps.landed > 0) this.events.push({ t: 'land', speed: ps.landed });

    // gate crossing
    const g = this.map.gates[this.stage];
    if (g) {
      const s0 = (ox - g.pos.x) * g.dir.x + (oy - g.pos.y) * g.dir.y;
      const s1 = (ps.pos.x - g.pos.x) * g.dir.x + (ps.pos.y - g.pos.y) * g.dir.y;
      if (s0 < 0 && s1 >= 0) {
        const lx = ps.pos.x - g.pos.x - g.dir.x * s1;
        const ly = ps.pos.y - g.pos.y - g.dir.y * s1;
        const lz = ps.pos.z - g.pos.z;
        if (lx * lx + ly * ly + lz * lz < g.radius * g.radius) {
          this.splits.push(this.tick);
          this.stage++;
          if (g.finish) {
            this.finished = true;
            this.events.push({ t: 'finish', tick: this.tick });
            return;
          }
          this.events.push({ t: 'gate', stage: this.stage, tick: this.tick });
        }
      }
    }
    // falling out
    if (ps.pos.z < this.currentKillZ()) this.respawn();
    if (this.tick >= MAX_RUN_TICKS) this.failed = true;
  }

  respawn() {
    const sp = this.currentSpawn();
    const hint = this.ps.routeHint;
    this.ps = this.spawnPlayer(sp);
    this.ps.routeHint = hint;
    this.prev = clonePlayer(this.ps);
    this.respawns++;
    this.events.push({ t: 'respawn', stage: this.stage });
  }

  /** Progress 0..1 along the route (for the HUD bar and the bot). */
  progress(): number {
    const nr = this.route.nearest(this.ps.pos.x, this.ps.pos.y, this.ps.pos.z, this.ps.routeHint);
    return nr.d / this.route.length;
  }
}

/** Re-simulate a run from its input log; returns the run (finished or not). */
export function replay(map: MapData, log: ArrayLike<number>, phys: Phys = PHYS_DEFAULT, assistPct = 0, world?: World, route?: Route): Run {
  const run = new Run(map, phys, assistPct, world, route);
  const inp: TickInput = { ...NO_INPUT };
  for (let i = 0; i < log.length && !run.finished && !run.failed; i++) {
    unpackInput(log[i], inp);
    if (!run.started) inp.hold = true; // the first logged tick is the one that started the run
    run.step(inp);
  }
  return run;
}

export const yawFromDir = (x: number, y: number) => Math.round(atan2U(y, x));
