// The coach watches a run one sim tick at a time and compares the rider with what a good rider does.
// What "good" means comes from measuring the bot against variants of itself (docs/DECISIONS.md, "Surf
// School"): grip when low and let go when high, keep the view on your path and turn with the ramp,
// steer in the air toward the next ramp, and put the thumb down as you land. It feeds three things:
// live tips and the height meter in the HUD, the skill score of a Surf School lesson, and the notes
// on the results screen. It only reads the run; it never changes it.
import { ANG, angDiff, atan2U } from '../sim/fmath';
import { TickInput } from '../sim/player';
import { Run } from '../sim/run';

const DEG = ANG / 360;
/** Height band around the ride line (u): below it, grip; above it, let go and drop. */
export const BAND_LO = -70;
export const BAND_HI = 100;
const VIEW_OK = 12; // deg between the view and the path that still counts as "on your path"
const STEER_TIP = 14; // deg off the ideal heading before the coach says turn
const LAND_GRACE = 25; // ticks after landing to get the thumb down

export interface CoachStats {
  ramp: number; // live ticks on a face
  rampHold: number; // ...with the thumb down
  band: number; // ...inside the height band
  low: number;
  high: number;
  viewOk: number; // ...with the view within VIEW_OK of the path
  air: number; // live ticks in the air
  airNeed: number; // air ticks where the next ramp is off to one side
  airGood: number; // ...while steering toward it
  airCentred: number; // air ticks holding a centred thumb (does nothing in the air)
  landings: number;
  landGrip: number; // landings with the thumb down within LAND_GRACE
  falls: { low: number; air: number; launch: number; other: number };
}

export type TipKind = 'slip' | 'grip' | 'lift' | 'turn' | 'air' | 'centred' | 'land';
export interface Tip {
  kind: TipKind;
  /** Which way to slide: -1 left, +1 right, 0 none (before the invert setting). */
  dir: -1 | 0 | 1;
}

const URGENT: Record<TipKind, number> = { slip: 3, grip: 2, land: 2, air: 1, centred: 1, turn: 1, lift: 0 };
const NEED: Record<TipKind, number> = { slip: 4, grip: 25, land: 10, air: 25, centred: 30, turn: 40, lift: 60 };

const RT = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };

export function emptyStats(): CoachStats {
  return { ramp: 0, rampHold: 0, band: 0, low: 0, high: 0, viewOk: 0, air: 0, airNeed: 0, airGood: 0, airCentred: 0, landings: 0, landGrip: 0, falls: { low: 0, air: 0, launch: 0, other: 0 } };
}

export class Coach {
  stats = emptyStats();
  /** Height above the ride line (u) and whether on a face, for the height meter. */
  dz = 0;
  surfing = false;
  tip: Tip | null = null;
  private hint = -1;
  private cand: Tip | null = null;
  private candT = 0;
  private shownT = 0;
  private quietT = 0;
  private landWatch = -1;
  private respawns = 0;
  // what happened just before leaving the last face, to say why a fall happened
  private offLow = false;
  private hardT = 1e9;
  private airT = 0;

  /** Call after each sim tick with the input that tick used. */
  observe(run: Run, inp: TickInput) {
    const ps = run.ps;
    if (run.respawns !== this.respawns) {
      this.respawns = run.respawns;
      const f = this.stats.falls;
      if (this.hardT < 80) f.launch++;
      else if (this.offLow) f.low++;
      else if (this.airT > 60) f.air++;
      else f.other++;
      this.hardT = 1e9;
      this.offLow = false;
      this.airT = 0;
      this.landWatch = -1;
      this.setTip(null, true);
      return;
    }
    if (!run.started || run.finished) {
      this.setTip(null, true);
      return;
    }
    const st = this.stats;
    const p = ps.pos, v = ps.vel;
    const hs = Math.sqrt(v.x * v.x + v.y * v.y);
    const nr = run.route.nearest(p.x, p.y, p.z, this.hint);
    this.hint = nr.i;
    run.route.at(nr.d, RT, nr.i);
    const lineX = RT.x, lineY = RT.y, lineZ = RT.z;
    run.route.at(nr.d + Math.max(250, hs * 0.3), RT, nr.i);
    const tx = RT.tx, ty = RT.ty;
    const lineYaw = atan2U(ty, tx);
    const velYaw = hs > 30 ? atan2U(v.y, v.x) : lineYaw;
    const lat = (lineX - p.x) * -ty + (lineY - p.y) * tx; // + = the line is to the left
    this.dz = p.z - lineZ;
    this.surfing = ps.surfing;
    if (inp.hard && ps.surfing) this.hardT = 0;
    else this.hardT++;

    if (ps.landed > 0) {
      st.landings++;
      this.landWatch = LAND_GRACE;
    }
    if (this.landWatch >= 0) {
      if (inp.hold) {
        st.landGrip++;
        this.landWatch = -1;
      } else this.landWatch--;
    }

    let want: Tip | null = null;
    if (ps.surfing) {
      this.airT = 0;
      this.offLow = this.dz < BAND_LO && !inp.hold;
      st.ramp++;
      if (inp.hold) st.rampHold++;
      if (this.dz < BAND_LO) st.low++;
      else if (this.dz > BAND_HI) st.high++;
      else st.band++;
      const view = Math.abs(angDiff(ps.yaw, velYaw)) / DEG;
      if (view <= VIEW_OK) st.viewOk++;
      // the heading a good rider holds: the path, bent a little toward where the course goes
      const ideal = velYaw + angDiff(velYaw, lineYaw) * 0.35;
      const steer = angDiff(ps.yaw, ideal) / DEG; // + = turn left
      if (this.dz < BAND_LO - 130 && !inp.hold) want = { kind: 'slip', dir: 0 };
      else if (this.dz < BAND_LO && !inp.hold) want = { kind: 'grip', dir: 0 };
      else if (Math.abs(steer) > STEER_TIP) want = { kind: 'turn', dir: steer > 0 ? -1 : 1 };
      else if (this.dz > BAND_HI && inp.hold) want = { kind: 'lift', dir: 0 };
    } else {
      this.airT++;
      st.air++;
      const need = lat > 60 ? -1 : lat < -60 ? 1 : 0;
      if (need !== 0) {
        st.airNeed++;
        if (inp.hold && inp.side === need) st.airGood++;
      }
      const centred = inp.hold && inp.side === 0;
      if (centred && ps.airTicks > 12) st.airCentred++;
      if (ps.airTicks > 12) {
        const landing = v.z < 0 && this.dz < 150 && ps.airTicks > 30;
        if (need !== 0 && inp.side !== need) want = { kind: 'air', dir: need };
        else if (landing && !inp.hold) want = { kind: 'land', dir: 0 };
        else if (centred && need === 0 && !landing) want = { kind: 'centred', dir: 0 };
      }
    }
    this.setTip(want, false);
  }

  /** Tips change slowly enough to read: a candidate must persist, a shown tip stays a while. */
  private setTip(want: Tip | null, now: boolean) {
    if (now) {
      this.tip = null;
      this.cand = null;
      this.candT = 0;
      return;
    }
    this.shownT++;
    if (!want) {
      this.cand = null;
      this.candT = 0;
      if (this.tip && ++this.quietT > 45 && this.shownT > 110) this.tip = null;
      return;
    }
    this.quietT = 0;
    if (this.tip && this.tip.kind === want.kind && this.tip.dir === want.dir) return;
    if (this.cand && this.cand.kind === want.kind && this.cand.dir === want.dir) this.candT++;
    else {
      this.cand = want;
      this.candT = 1;
    }
    const ready = this.candT >= NEED[want.kind];
    const canReplace = !this.tip || this.shownT > 110 || URGENT[want.kind] > URGENT[this.tip.kind];
    if (ready && canReplace) {
      this.tip = want;
      this.shownT = 0;
    }
  }
}

/** What the rider is doing, in thumb terms: the caption of the Watch mode. */
export function describe(run: Run, inp: TickInput, invert: boolean): string {
  const ps = run.ps;
  if (!run.started) return 'Thumb down to drop in';
  const dir = (inp.dyaw > 0 ? -1 : 1) * (invert ? -1 : 1) < 0 ? '◀ left' : 'right ▶';
  const turning = Math.abs(inp.dyaw) > 6;
  if (ps.surfing) {
    if (ps.surfTicks < 30 && inp.hold) return 'Thumb down as it lands';
    if (!inp.hold) return 'Thumb up: dropping down the face for speed';
    return turning ? `Small slide ${dir}: turning with the ramp` : 'Thumb down: gripping the face';
  }
  if (inp.hold && inp.side !== 0) return `Slide ${(inp.side < 0) !== invert ? '◀ left' : 'right ▶'}: steering in the air`;
  return 'Thumb up: coasting through the air';
}

/** Where a thumb would sit for this input, as an offset in px from where it landed (- = left). */
export function thumbOffset(inp: TickInput, t: { rateMax: number; curve: number; deadzone: number; fullOffset: number; invert: boolean }): number {
  const degS = (Math.abs(inp.dyaw) / DEG) * 100;
  let ad = degS > 0.5 ? t.deadzone + Math.min(1, Math.pow(degS / t.rateMax, 1 / t.curve)) * (t.fullOffset - t.deadzone) : 0;
  let sign = inp.dyaw > 0 ? -1 : 1;
  if (inp.side !== 0) {
    ad = Math.max(ad, t.deadzone + 14);
    sign = inp.side;
  }
  return ad * sign * (t.invert ? -1 : 1);
}

/** Words for a tip. Slide directions follow the control scheme and the invert setting. */
export function tipText(t: Tip, scheme: 'thumb' | 'side', invert: boolean): { head: string; sub: string } {
  const d = (invert ? -t.dir : t.dir) < 0 ? 'left' : 'right';
  const arrow = d === 'left' ? '◀ ' : '';
  const arrowR = d === 'right' ? ' ▶' : '';
  const slide = scheme === 'side' ? `${arrow}Hold ${d}${arrowR}` : `${arrow}Slide ${d}${arrowR}`;
  switch (t.kind) {
    case 'slip':
      return { head: 'Thumb down!', sub: 'You are sliding off the bottom of the face' };
    case 'grip':
      return { head: 'Low: thumb down', sub: 'Grip to climb back up the face' };
    case 'lift':
      return { head: 'High: lift a moment', sub: 'Let go to drop down the face. Dropping is speed' };
    case 'turn':
      return { head: slide, sub: 'Turn with the ramp. Keep your view on your path' };
    case 'air':
      return { head: slide, sub: 'Steer in the air toward the next ramp' };
    case 'centred':
      return { head: 'Slide or lift', sub: 'A centred thumb does nothing in the air' };
    case 'land':
      return { head: 'Thumb down to land', sub: 'Grip the next face as you touch it' };
  }
}

const pct = (a: number, b: number) => (b > 0 ? a / b : 1);

/** Share of ramp time inside the height band, with the view on the path, etc. 0..1 each. */
export function skillShares(s: CoachStats) {
  return {
    grip: pct(s.rampHold, s.ramp),
    up: 1 - pct(s.low, s.ramp), // not low on the face (not slipping toward the bottom)
    band: pct(s.band, s.ramp),
    view: pct(s.viewOk, s.ramp),
    land: s.landings > 0 ? s.landGrip / s.landings : 1,
    air: s.airNeed >= 20 ? s.airGood / s.airNeed : 1,
  };
}

/** Up to two notes for the results screen, most useful first. */
export function coachNotes(s: CoachStats, assist: number): string[] {
  const k = skillShares(s);
  const notes: { w: number; t: string }[] = [];
  const f = s.falls;
  const falls = f.low + f.air + f.launch + f.other;
  if (f.low >= 1) notes.push({ w: 5 + f.low, t: `You slid off the bottom of a face ${f.low === 1 ? 'once' : `${f.low} times`}. When you sink low, put your thumb down sooner.` });
  if (f.air >= 1) notes.push({ w: 4 + f.air, t: `You missed the next ramp in the air ${f.air === 1 ? 'once' : `${f.air} times`}. Slide toward it while you fly.` });
  if (f.launch >= 1) notes.push({ w: 4 + f.launch, t: 'A hard slide away from the face launches you off it. Keep your slides gentle on a ramp.' });
  if (s.ramp > 200 && k.grip > 0.93 && s.high / s.ramp > 0.25) notes.push({ w: 4, t: `You gripped ${Math.round(k.grip * 100)}% of the time and rode high. Lift for a moment when you are high: dropping down the face is where speed comes from.` });
  if (s.ramp > 200 && s.low / s.ramp > 0.25) notes.push({ w: 3.5, t: `You were low on the face ${Math.round((s.low / s.ramp) * 100)}% of the time. Grip a little sooner to stay in the middle.` });
  if (s.ramp > 200 && k.view < 0.8) notes.push({ w: 3, t: `Your view was off your path ${Math.round((1 - k.view) * 100)}% of the time on ramps. Slide gently to turn with the ramp.` });
  if (s.airNeed >= 40 && k.air < 0.45) notes.push({ w: 3, t: 'When the next ramp was off to one side you mostly coasted. Slide toward it in the air: that steers and keeps your speed.' });
  if (s.airCentred > 150) notes.push({ w: 2, t: `You held a centred thumb in the air for ${(s.airCentred / 100).toFixed(1)} s. It does nothing there: slide toward the next ramp, or lift.` });
  if (s.landings >= 1 && k.land < 0.7) notes.push({ w: 2, t: 'Put your thumb down as you land, so you grip the next face straight away.' });
  if (falls === 0 && notes.length === 0 && assist >= 30) notes.push({ w: 1, t: `Clean run. Assist is at ${assist}%: it keeps you on the ramp but costs speed. Lower it in the sheet before a ride when you feel ready.` });
  if (notes.length === 0) notes.push({ w: 0, t: 'Clean and smooth. Race the gold ghost to find where it gains on you.' });
  return notes.sort((a, b) => b.w - a.w).slice(0, 2).map((n) => n.t);
}
