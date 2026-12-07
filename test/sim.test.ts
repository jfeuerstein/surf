import { describe, expect, it } from 'vitest';
import { ANG, atan2U, cosU, sinU, TAU } from '../src/sim/fmath';
import { PHYS_DEFAULT } from '../src/sim/phys';
import { TickInput, packInput, unpackInput } from '../src/sim/player';
import { MapData, Run, replay } from '../src/sim/run';
import { rampAlong, straightRampMap } from './helpers';

const hold = (side = 0, dyaw = 0, hard = false): TickInput => ({ dyaw, side, hard, hold: true });

describe('fmath', () => {
  it('sin table matches Math.sin', () => {
    let worst = 0;
    for (let i = 0; i < ANG; i += 7) worst = Math.max(worst, Math.abs(sinU(i) - Math.sin((i * TAU) / ANG)));
    expect(worst).toBeLessThan(1e-12);
    expect(cosU(0)).toBe(1);
  });
  it('atan2U is close to atan2', () => {
    for (let a = 0; a < 360; a += 3.7) {
      const r = (a * Math.PI) / 180;
      const u = atan2U(Math.sin(r) * 50, Math.cos(r) * 50);
      let d = Math.abs(u - (((a % 360) * ANG) / 360));
      if (d > ANG / 2) d = ANG - d;
      expect(d).toBeLessThan(20); // ~0.11 degrees
    }
  });
  it('input packing round-trips', () => {
    const o: TickInput = { dyaw: 0, side: 0, hard: false, hold: false };
    for (const i of [hold(1, -900, true), hold(-1, 32000), { dyaw: -32767, side: 0, hard: false, hold: false }]) {
      expect(unpackInput(packInput(i), o)).toEqual(i);
    }
  });
});

describe('surf movement', () => {
  it('grip keeps the rider on a descending ramp and speed builds', () => {
    const run = new Run(straightRampMap(), PHYS_DEFAULT, 0);
    let surfTicks = 0;
    for (let i = 0; i < 300; i++) {
      run.step(hold());
      if (run.ps.surfing) surfTicks++;
    }
    expect(run.respawns).toBe(0);
    expect(surfTicks).toBeGreaterThan(280);
    const hs = Math.hypot(run.ps.vel.x, run.ps.vel.y);
    expect(hs).toBeGreaterThan(600); // started at 400 u/s
    expect(run.ps.pos.x).toBeGreaterThan(1600);
  });

  it('lifting the thumb lets gravity pull the rider down the face', () => {
    const a = new Run(straightRampMap(), PHYS_DEFAULT, 0);
    const b = new Run(straightRampMap(), PHYS_DEFAULT, 0);
    a.step(hold());
    b.step(hold());
    for (let i = 0; i < 100; i++) {
      a.step(hold());
      b.step({ dyaw: 0, side: 0, hard: false, hold: false });
    }
    expect(b.ps.pos.z).toBeLessThan(a.ps.pos.z - 40);
  });

  it('a hard steer away from the face launches off it', () => {
    const run = new Run(straightRampMap(), PHYS_DEFAULT, 0);
    for (let i = 0; i < 50; i++) run.step(hold());
    expect(run.ps.surfing).toBe(true);
    // the face is on the rider's left (+y), so a hard right steer peels off
    for (let i = 0; i < 40; i++) run.step(hold(1, -120, true));
    expect(run.ps.surfing).toBe(false);
  });

  it('curved ramp has no rampbugs (speed never collapses between ticks)', () => {
    const R = 3000;
    const len = 4000;
    const ramp = rampAlong((s) => ({ x: R * Math.sin(s / R), y: R - R * Math.cos(s / R), z: -0.12 * s }), len, 600, 450, 48);
    const base = straightRampMap();
    // spawn on the outer (right) face near the start
    const map: MapData = { ...base, ramps: [ramp], gates: [] };
    map.spawn = { ...base.spawn, pos: { x: 400, y: base.spawn.pos.y + 30, z: base.spawn.pos.z - 40 } };
    const run = new Run(map, PHYS_DEFAULT, 100);
    let prev = 0, worst = 0;
    for (let i = 0; i < 350; i++) {
      // follow the curve: turn left at the curve's angular rate
      run.step(hold(0, 0));
      run.ps.yaw = Math.round(((Math.atan2(run.ps.vel.y, run.ps.vel.x) * ANG) / TAU + ANG) % ANG);
      const sp = Math.hypot(run.ps.vel.x, run.ps.vel.y, run.ps.vel.z);
      if (i > 5 && run.ps.surfing) worst = Math.max(worst, prev - sp);
      prev = sp;
    }
    expect(run.respawns).toBe(0);
    expect(worst).toBeLessThan(15);
  });

  it('runs are deterministic and replay bit-exact from the input log', () => {
    const map = straightRampMap();
    const script = (t: number): TickInput => hold(t % 90 < 40 ? -1 : 1, t % 90 < 40 ? 37 : -21, t % 200 > 180);
    const a = new Run(map, PHYS_DEFAULT, 35);
    for (let t = 0; t < 400; t++) a.step(script(t));
    const b = replay(map, a.log, PHYS_DEFAULT, 35);
    expect(b.tick).toBe(a.tick);
    expect(b.ps.pos).toEqual(a.ps.pos);
    expect(b.ps.vel).toEqual(a.ps.vel);
    expect(b.ps.yaw).toBe(a.ps.yaw);
  });

  it('standing on a box: ground state and friction', () => {
    const map = straightRampMap();
    map.ramps = [];
    map.boxes = [{ min: { x: -500, y: -500, z: -100 }, max: { x: 500, y: 500, z: 0 } }];
    map.spawn = { pos: { x: 0, y: 0, z: 100 }, yaw: 0, speed: 300, dir: { x: 1, y: 0, z: 0 } };
    const run = new Run(map, PHYS_DEFAULT, 0);
    for (let i = 0; i < 200; i++) run.step({ dyaw: 0, side: 0, hard: false, hold: i === 0 });
    expect(run.ps.onGround).toBe(true);
    expect(run.ps.pos.z).toBeCloseTo(36, 0);
    expect(Math.hypot(run.ps.vel.x, run.ps.vel.y)).toBeLessThan(1);
  });
});
