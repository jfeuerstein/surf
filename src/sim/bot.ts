// A scripted rider that plays a map through the same TickInput interface a thumb produces.
// It proves generated maps are finishable and sets the author time that medals derive from.
import { ANG, atan2U, angDiff } from './fmath';
import { TickInput } from './player';
import { Run } from './run';

const RT = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };

export interface BotOpts {
  look: number; // lookahead seconds
  maxRate: number; // yaw units per tick
  band: number; // height hysteresis (u)
}
export const BOT_DEFAULT: BotOpts = { look: 0.3, maxRate: 300, band: 24 };

export class Bot {
  private gripping = true;
  private hint = -1;
  constructor(readonly o: BotOpts = BOT_DEFAULT) {}

  input(run: Run, out: TickInput): TickInput {
    const ps = run.ps;
    const p = ps.pos, v = ps.vel;
    const hs = Math.sqrt(v.x * v.x + v.y * v.y);
    const nr = run.route.nearest(p.x, p.y, p.z, this.hint);
    this.hint = nr.i;
    const ahead = Math.max(250, hs * this.o.look);
    run.route.at(nr.d + ahead, RT, nr.i);
    const tx = RT.tx, ty = RT.ty;
    const lineZ = (() => {
      run.route.at(nr.d, RT, nr.i);
      return RT.z;
    })();
    const lineX = RT.x, lineY = RT.y;

    // keep the view on the velocity, bent toward the line ahead
    const velYaw = hs > 30 ? atan2U(v.y, v.x) : atan2U(ty, tx);
    const lineYaw = atan2U(ty, tx);
    // lateral error to the line (positive = line is to the left)
    const lx = -ty, ly = tx;
    const lat = (lineX - p.x) * lx + (lineY - p.y) * ly;
    let want = lineYaw + Math.max(-2500, Math.min(2500, lat * 3));
    if (ps.surfing) want = velYaw + angDiff(velYaw, lineYaw) * 0.35;
    const d = angDiff(ps.yaw, want);
    let dyaw = Math.round(Math.max(-this.o.maxRate, Math.min(this.o.maxRate, d * 0.25)));

    out.hold = true;
    out.hard = false;
    if (ps.surfing) {
      // height control: grip climbs, release sinks
      const dz = p.z - lineZ;
      // on a face that curves away (outside of the turn) letting go peels off, so only let go when high
      run.route.at(nr.d + 600, RT, nr.i);
      const turnZ = tx * RT.ty - ty * RT.tx; // + = route turns left
      const faceLeft = ps.sn.x * lx + ps.sn.y * ly; // + = face normal points left
      const outside = turnZ * faceLeft < -0.002;
      const hi = outside ? this.o.band * 3 : this.o.band;
      if (dz < -this.o.band) this.gripping = true;
      else if (dz > hi) this.gripping = false;
      out.hold = this.gripping;
      out.side = 0;
      if (Math.abs(dyaw) < 8) dyaw = 0;
    } else {
      // air: strafe toward the line with a matching turn (air strafing)
      const s = lat > 40 ? -1 : lat < -40 ? 1 : 0;
      out.side = s;
      if (s === 0) {
        out.hold = false;
      } else {
        // turn in the strafe direction so the wish direction stays square to the velocity
        const turn = s < 0 ? 1 : -1;
        dyaw = turn * Math.min(this.o.maxRate, Math.max(40, Math.abs(dyaw)));
        const dv = angDiff(velYaw, ps.yaw);
        if (Math.abs(dv) > ANG / 12) dyaw = Math.round(-dv * 0.3); // never get far off the velocity
      }
      this.gripping = true;
    }
    out.dyaw = dyaw;
    return out;
  }
}

export interface BotResult {
  finished: boolean;
  time: number;
  respawns: number;
  ticks: number;
  log: number[];
  maxSpeed: number;
  progress: number;
}

export function runBot(run: Run, o: BotOpts = BOT_DEFAULT, maxTicks = 60000): BotResult {
  const bot = new Bot(o);
  const inp: TickInput = { dyaw: 0, side: 0, hard: false, hold: true };
  run.step({ dyaw: 0, side: 0, hard: false, hold: true });
  for (let i = 0; i < maxTicks && !run.finished && !run.failed; i++) {
    bot.input(run, inp);
    if (!run.started) inp.hold = true;
    run.step(inp);
  }
  return {
    finished: run.finished, time: run.time, respawns: run.respawns, ticks: run.tick, log: run.log.slice(),
    maxSpeed: run.maxSpeed, progress: run.progress(),
  };
}
