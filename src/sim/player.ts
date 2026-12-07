// Source-style surf movement, one fixed tick at a time. Pure and deterministic.
import { ANG_MASK, atan2U, angDiff, cosU, sinU } from './fmath';
import { DT, Phys } from './phys';
import { Route } from './route';
import { Contact, World } from './world';
import { V3, v3 } from './vec';

/** One tick of input, as logged in replays. */
export interface TickInput {
  dyaw: number; // yaw change this tick, integer angle units (+ = turn left)
  side: number; // -1 strafe left, 0 none, +1 strafe right
  hard: boolean; // a hard steer: allowed to peel off a ramp (launch)
  hold: boolean; // thumb is down
}
export const NO_INPUT: TickInput = { dyaw: 0, side: 0, hard: false, hold: false };

export function packInput(i: TickInput): number {
  const dy = Math.max(-32767, Math.min(32767, i.dyaw | 0));
  return ((dy & 0xffff) << 4) | ((i.side + 1) << 2) | (i.hard ? 2 : 0) | (i.hold ? 1 : 0);
}
export function unpackInput(v: number, out: TickInput): TickInput {
  let dy = (v >>> 4) & 0xffff;
  if (dy & 0x8000) dy -= 0x10000;
  out.dyaw = dy;
  out.side = ((v >>> 2) & 3) - 1;
  out.hard = (v & 2) !== 0;
  out.hold = (v & 1) !== 0;
  return out;
}

export interface PlayerState {
  pos: V3; // hull centre
  vel: V3;
  yaw: number; // integer angle units
  onGround: boolean;
  surfing: boolean; // touched a surfable face this tick
  sn: V3; // last surf face normal
  side: number; // strafe actually applied this tick
  lastSide: number;
  airTicks: number;
  surfTicks: number;
  landed: number; // >0 on the tick a landing (air -> surf/ground) happened: impact speed
  routeHint: number;
}

export function newPlayer(pos: V3, yaw: number, vel: V3): PlayerState {
  return {
    pos: { ...pos }, vel: { ...vel }, yaw: yaw & ANG_MASK, onGround: false, surfing: false,
    sn: v3(0, 0, 1), side: 0, lastSide: 0, airTicks: 0, surfTicks: 0, landed: 0, routeHint: -1,
  };
}

export function clonePlayer(p: PlayerState): PlayerState {
  return { ...p, pos: { ...p.pos }, vel: { ...p.vel }, sn: { ...p.sn } };
}

const C: Contact = { nx: 0, ny: 0, nz: 0, pen: 0 };
const P0 = v3();
const P1 = v3();
const planes: number[] = [];
const RT = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };

/** Advance the player one tick. `assist` is 0..1. `route` is used only by assist auto-align. */
export function stepPlayer(ps: PlayerState, inp: TickInput, world: World, ph: Phys, assist: number, route: Route | null) {
  const wasAir = !ps.surfing && !ps.onGround;
  const preVel = ps.vel.z;
  ps.yaw = (ps.yaw + inp.dyaw) & ANG_MASK;
  const c = cosU(ps.yaw), s = sinU(ps.yaw);
  // right vector (Source): forward rotated -90 degrees
  const rx = s, ry = -c;

  // ---- which way to strafe -------------------------------------------------------------
  let side = 0;
  let wx = 0, wy = 0;
  if (inp.hold) {
    side = inp.side;
    if (ps.surfing) {
      const intoDot = -(rx * ps.sn.x + ry * ps.sn.y);
      const into = intoDot >= 0 ? 1 : -1;
      // grip: centred thumb or a gentle turn away keeps pressing into the face; a hard steer launches
      if (side === 0 || side === into || !inp.hard) side = into;
    } else if (side === 0) side = 0;
    if (side !== 0) {
      wx = rx * side;
      wy = ry * side;
    }
    if (assist > 0) {
      if (ps.surfing && !(inp.hard && side !== 0 && -(wx * ps.sn.x + wy * ps.sn.y) < 0)) {
        // magnet: pull the wish direction into the face
        let ix = -ps.sn.x, iy = -ps.sn.y;
        const il = Math.sqrt(ix * ix + iy * iy);
        if (il > 1e-6) {
          ix /= il; iy /= il;
          const k = assist * ph.assistMagnet;
          wx = wx * (1 - k) + ix * k;
          wy = wy * (1 - k) + iy * k;
        }
      } else if (!ps.surfing && !ps.onGround && side !== 0 && inp.dyaw !== 0) {
        // ideal air strafe: perpendicular to horizontal velocity, toward the turn
        const vx = ps.vel.x, vy = ps.vel.y;
        const vl = Math.sqrt(vx * vx + vy * vy);
        if (vl > 50) {
          // perpendicular on the strafe side: right of velocity is (vy, -vx)
          const px = (vy / vl) * side, py = (-vx / vl) * side;
          const k = assist * ph.assistStrafe;
          wx = wx * (1 - k) + px * k;
          wy = wy * (1 - k) + py * k;
        }
      }
    }
    const wl = Math.sqrt(wx * wx + wy * wy);
    if (wl > 1e-6) { wx /= wl; wy /= wl; } else { wx = 0; wy = 0; }
  }
  ps.side = side;
  if (side !== 0) ps.lastSide = side;
  const wishspeed = wx !== 0 || wy !== 0 ? ph.maxSpeed : 0;

  // ---- velocity ---------------------------------------------------------------------------
  const v = ps.vel;
  v.z -= ph.gravity * 0.5 * DT;
  if (ps.onGround) {
    v.z = 0;
    // friction
    const sp = Math.sqrt(v.x * v.x + v.y * v.y);
    if (sp > 0.1) {
      const control = sp < ph.stopSpeed ? ph.stopSpeed : sp;
      let ns = sp - control * ph.friction * DT;
      if (ns < 0) ns = 0;
      v.x *= ns / sp; v.y *= ns / sp;
    }
    if (wishspeed > 0) {
      const cur = v.x * wx + v.y * wy;
      const add = wishspeed - cur;
      if (add > 0) {
        let acc = ph.accelerate * DT * wishspeed;
        if (acc > add) acc = add;
        v.x += acc * wx; v.y += acc * wy;
      }
    }
  } else if (wishspeed > 0) {
    let wsp = wishspeed;
    if (wsp > ph.airWishCap) wsp = ph.airWishCap;
    const cur = v.x * wx + v.y * wy;
    const add = wsp - cur;
    if (add > 0) {
      let acc = ph.airAccelerate * wishspeed * DT;
      if (acc > add) acc = add;
      v.x += acc * wx; v.y += acc * wy;
    }
  }
  const mv = ph.maxVelocity;
  if (v.x > mv) v.x = mv; else if (v.x < -mv) v.x = -mv;
  if (v.y > mv) v.y = mv; else if (v.y < -mv) v.y = -mv;
  if (v.z > mv) v.z = mv; else if (v.z < -mv) v.z = -mv;

  // ---- move with collision -------------------------------------------------------------------
  ps.surfing = false;
  planes.length = 0;
  const speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  const nsub = Math.max(1, Math.ceil((speed * DT) / 16));
  const sdt = DT / nsub;
  const p = ps.pos;
  for (let k = 0; k < nsub; k++) {
    P0.x = p.x; P0.y = p.y; P0.z = p.z;
    P1.x = p.x + v.x * sdt; P1.y = p.y + v.y * sdt; P1.z = p.z + v.z * sdt;
    for (let it = 0; it < 4; it++) {
      if (!world.collide(P0, P1, C)) break;
      P1.x += C.nx * C.pen; P1.y += C.ny * C.pen; P1.z += C.nz * C.pen;
      clipAgainst(v, C.nx, C.ny, C.nz);
      if (C.nz > 0 && C.nz < ph.surfNormalZ) {
        ps.surfing = true;
        ps.sn.x = C.nx; ps.sn.y = C.ny; ps.sn.z = C.nz;
      }
    }
    p.x = P1.x; p.y = P1.y; p.z = P1.z;
  }

  v.z -= ph.gravity * 0.5 * DT;

  // ---- ground check ----------------------------------------------------------------------------
  ps.onGround = false;
  if (v.z <= 140) {
    P1.x = p.x; P1.y = p.y; P1.z = p.z - 2;
    if (world.collide(p, P1, C) && C.nz >= ph.surfNormalZ) {
      ps.onGround = true;
      p.x = P1.x + C.nx * C.pen; p.y = P1.y + C.ny * C.pen; p.z = P1.z + C.nz * C.pen;
      v.z = 0;
    }
  }
  if (!ps.surfing && !ps.onGround && v.z <= 0) {
    // keep surf state alive while pressed against the face (the contact test above can miss a tick)
    P1.x = p.x - ps.sn.x * 1.5; P1.y = p.y - ps.sn.y * 1.5; P1.z = p.z - ps.sn.z * 1.5;
    if (ps.surfTicks > 0 && world.collide(p, P1, C) && C.nz > 0 && C.nz < ph.surfNormalZ) ps.surfing = true;
  }

  // ---- landing / counters -------------------------------------------------------------------------
  ps.landed = 0;
  if (ps.surfing || ps.onGround) {
    if (wasAir && ps.airTicks > 8) ps.landed = Math.max(1, -preVel);
    ps.airTicks = 0;
    ps.surfTicks++;
  } else {
    ps.airTicks++;
    ps.surfTicks = 0;
  }

  // ---- assist: speed floor and hands-off alignment ----------------------------------------------
  if (assist > 0 && !ps.onGround) {
    const floor = assist * ph.assistSpeedFloor;
    const hs = Math.sqrt(v.x * v.x + v.y * v.y);
    if (hs < floor && ps.surfing) {
      if (hs > 1) {
        v.x *= floor / hs; v.y *= floor / hs;
      }
    }
    if (route && !ps.surfing && ps.airTicks > 15 && (!inp.hold || inp.side === 0)) {
      const nr = route.nearest(p.x, p.y, p.z, ps.routeHint);
      ps.routeHint = nr.i;
      route.at(nr.d + 900, RT, nr.i);
      const target = atan2U(RT.ty, RT.tx);
      const d = angDiff(ps.yaw, target);
      const lim = assist * ph.assistAlignRate;
      const stepU = d > lim ? lim : d < -lim ? -lim : d;
      ps.yaw = (ps.yaw + Math.round(stepU)) & ANG_MASK;
    }
  }
}

function clipAgainst(v: V3, nx: number, ny: number, nz: number) {
  const d = v.x * nx + v.y * ny + v.z * nz;
  if (d < 0) {
    v.x -= nx * d; v.y -= ny * d; v.z -= nz * d;
  }
  // crease handling: stay out of every plane touched this tick
  for (let i = 0; i < planes.length; i += 3) {
    const ax = planes[i], ay = planes[i + 1], az = planes[i + 2];
    const same = ax * nx + ay * ny + az * nz;
    if (same > 0.995) continue; // (nearly) the same plane: no crease
    const into = v.x * ax + v.y * ay + v.z * az;
    if (into < -0.01) {
      if (same > 0.9) {
        // shallow crease between two faces of a smooth surface: just clip again
        v.x -= ax * into; v.y -= ay * into; v.z -= az * into;
        continue;
      }
      // move along the crease
      let cx = ay * nz - az * ny, cy = az * nx - ax * nz, cz = ax * ny - ay * nx;
      const cl = Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (cl < 1e-6) { v.x = v.y = v.z = 0; break; }
      cx /= cl; cy /= cl; cz /= cl;
      const dd = v.x * cx + v.y * cy + v.z * cz;
      v.x = cx * dd; v.y = cy * dd; v.z = cz * dd;
    }
  }
  if (planes.length < 15) planes.push(nx, ny, nz);
}
