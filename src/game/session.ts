// One play session on a map: fixed 100 Hz sim with render interpolation, ghost in lockstep,
// instant restart, and events out to HUD/audio/effects.
import * as THREE from 'three';
import { DT } from '../sim/phys';
import { NO_INPUT, PlayerState, TickInput, unpackInput } from '../sim/player';
import { MapData, Run, RunEvent } from '../sim/run';
import { Route } from '../sim/route';
import { World } from '../sim/world';
import { Phys } from '../sim/phys';
import { angDiff, ANG } from '../sim/fmath';
import { GameView } from '../render/view';
import { RiderPose } from '../render/rider';
import { TouchInput } from './input';
import { Tuning } from './tuning';
import { Coach, CoachStats } from './coach';

export interface RunResult {
  map: MapData;
  time: number;
  ticks: number;
  splits: number[];
  log: number[];
  assist: number;
  maxSpeed: number;
  respawns: number;
  physHash: number;
  coach: CoachStats;
}

const tmpA = new THREE.Vector3();

function pose(prev: PlayerState, cur: PlayerState, a: number, out: RiderPose, turnDegS: number) {
  const S = 0.0254;
  const px = prev.pos.x + (cur.pos.x - prev.pos.x) * a;
  const py = prev.pos.y + (cur.pos.y - prev.pos.y) * a;
  const pz = prev.pos.z + (cur.pos.z - prev.pos.z) * a;
  out.pos.set(px * S, pz * S, -py * S);
  out.vel.set(cur.vel.x, cur.vel.z, -cur.vel.y);
  if (cur.surfing) out.up.set(cur.sn.x, cur.sn.z, -cur.sn.y);
  else out.up.set(0, 1, 0);
  out.surfing = cur.surfing;
  out.air = cur.airTicks * DT;
  out.speed = Math.hypot(cur.vel.x, cur.vel.y);
  out.turn = turnDegS;
}

export class PlaySession {
  run!: Run;
  ghost: Run | null = null;
  ghostLog: number[] | null = null;
  ghostAssist = 0;
  private acc = 0;
  private inp: TickInput = { ...NO_INPUT };
  private gin: TickInput = { ...NO_INPUT };
  private pose: RiderPose = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), surfing: false, air: 0, turn: 0, speed: 0 };
  private gpose: RiderPose = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), surfing: false, air: 0, turn: 0, speed: 0 };
  private turnS = 0;
  private time = 0;
  private ticks = 0; // sim ticks stepped in total, for the diagnostics line
  paused = false;
  /** Watches the run for tips, lesson scores and the results notes. */
  coach = new Coach();
  onEvent: ((e: RunEvent, s: PlaySession) => void) | null = null;
  onFinish: ((r: RunResult) => void) | null = null;
  /** When set, drives the rider instead of the thumb (attract mode on the home screen). */
  driver: ((run: Run, out: TickInput) => void) | null = null;
  map!: MapData;
  world!: World;
  route!: Route;
  phys!: Phys;
  assist = 0;
  physHash = 0;

  constructor(public view: GameView, public input: TouchInput, private tuning: () => Tuning) {}

  start(map: MapData, world: World, route: Route, phys: Phys, physHash: number, assist: number, ghost: { log: number[]; assist: number } | null) {
    this.map = map;
    this.world = world;
    this.route = route;
    this.phys = phys;
    this.physHash = physHash;
    this.assist = assist;
    this.ghostLog = ghost?.log ?? null;
    this.ghostAssist = ghost?.assist ?? 0;
    this.restart();
  }

  restart() {
    this.run = new Run(this.map, this.phys, this.assist, this.world, this.route);
    // a ghost replays with the assist it was recorded with, or it would not follow its own inputs
    this.ghost = this.ghostLog ? new Run(this.map, this.phys, this.ghostAssist, this.world, this.route) : null;
    this.acc = 0;
    this.coach = new Coach();
    this.input.reset();
    this.view.rig.snap();
    this.view.rider?.resetTrail();
    this.view.ghost?.resetTrail();
    this.paused = false;
  }

  get started(): boolean {
    return this.run.started;
  }

  frame(dtReal: number) {
    // a negative or NaN frame time would leave the accumulator below one tick for good (no ticks, so
    // no drop in, while the HUD and thumb guide keep drawing): never let one in
    const dt = dtReal > 0 ? Math.min(0.1, dtReal) : 0;
    if (!(this.acc >= 0)) this.acc = 0;
    this.time += dt;
    try {
      if (!this.paused) {
        this.acc += dt;
        let steps = 0;
        while (this.acc >= DT && steps < 12) {
          this.acc -= DT;
          steps++;
          this.ticks++;
          this.tick();
        }
        if (steps === 12) this.acc = 0;
      }
    } finally {
      this.draw(dt);
    }
  }

  /** Diagnostics for the frame-rate line (Me -> Show frame rate). */
  debug(): string {
    const r = this.run;
    return `${r.started ? 'live' : 'waiting'} · thumb ${this.input.thumbDown ? 'down' : 'up'} · tick ${this.ticks}${this.paused ? ' · paused' : ''}${this.driver ? ' · bot' : ''}`;
  }

  private draw(dt: number) {
    const a = this.paused ? 1 : this.acc / DT;
    const r = this.run;
    const prevYaw = r.prev.yaw, curYaw = r.ps.yaw;
    const yaw = ((prevYaw + angDiff(prevYaw, curYaw) * a) / ANG) * Math.PI * 2;
    pose(r.prev, r.ps, a, this.pose, this.turnS);
    let gp: RiderPose | null = null;
    if (this.ghost && this.ghost.started && !this.ghost.finished) {
      pose(this.ghost.prev, this.ghost.ps, a, this.gpose, 0);
      gp = this.gpose;
    }
    this.view.update(dt, this.time, this.pose, gp, yaw, this.tuning());
  }

  /** The input the last sim tick used (the Watch mode draws the bot's thumb from it). */
  get lastInput(): Readonly<TickInput> {
    return this.inp;
  }

  private tick() {
    const r = this.run;
    if (r.finished || r.failed) return;
    if (this.driver) {
      this.driver(r, this.inp);
      if (!r.started) this.inp.hold = true; // drop in
    } else this.input.sample(DT, this.inp);
    const before = r.ps.yaw;
    r.step(this.inp);
    this.coach.observe(r, this.inp);
    const d = (angDiff(before, r.ps.yaw) / ANG) * 360 / DT;
    this.turnS += (d - this.turnS) * 0.15;
    if (this.ghost && r.started && this.ghostLog) {
      const gi = this.ghost.tick;
      if (gi < this.ghostLog.length && !this.ghost.finished) {
        unpackInput(this.ghostLog[gi], this.gin);
        if (!this.ghost.started) this.gin.hold = true;
        this.ghost.step(this.gin);
      }
    }
    if (r.events.length) {
      const evs = r.events.splice(0);
      for (const e of evs) {
        if (e.t === 'land') this.view.rider?.land(e.speed);
        if (e.t === 'respawn') {
          this.view.rider?.resetTrail();
          this.view.rig.snap();
        }
        this.onEvent?.(e, this);
        if (e.t === 'finish') {
          this.onFinish?.({
            map: this.map, time: r.time, ticks: r.tick, splits: r.splits.slice(), log: r.log.slice(), assist: this.assist,
            maxSpeed: r.maxSpeed, respawns: r.respawns, physHash: this.physHash, coach: this.coach.stats,
          });
        }
      }
    }
  }

  get speed(): number {
    return Math.hypot(this.run.ps.vel.x, this.run.ps.vel.y);
  }

  /** Ghost lead in seconds at the player's current progress (+ = ghost ahead). */
  ghostDelta(): number | null {
    if (!this.ghost || !this.run.started) return null;
    const p = this.run.ps.pos, g = this.ghost.ps.pos;
    const a = this.route.nearest(p.x, p.y, p.z, this.run.ps.routeHint).d;
    const b = this.route.nearest(g.x, g.y, g.z, -1).d;
    const sp = Math.max(300, this.speed);
    tmpA.set(0, 0, 0);
    return (b - a) / sp;
  }
}
