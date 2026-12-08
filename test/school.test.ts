import { describe, expect, it } from 'vitest';
import { getMap, SCHOOL_MAPS } from '../src/meta/maps';
import { generateMapInfo } from '../src/gen/mapgen';
import { LESSONS, scoreLesson, LessonScore } from '../src/meta/school';
import { Coach, coachNotes } from '../src/game/coach';
import { Run } from '../src/sim/run';
import { Bot } from '../src/sim/bot';
import { TickInput } from '../src/sim/player';
import { PHYS_DEFAULT } from '../src/sim/phys';

type Mod = (run: Run, out: TickInput, c: Coach, st: { t: number; landT: number }) => void;

function ride(id: string, mod: Mod | null, assist = 0) {
  const map = getMap(id);
  const run = new Run(map, PHYS_DEFAULT, assist);
  const bot = new Bot();
  const coach = new Coach();
  const inp: TickInput = { dyaw: 0, side: 0, hard: false, hold: true };
  const st = { t: 0, landT: 1e9 };
  for (let i = 0; i < 40000 && !run.finished && !run.failed; i++) {
    bot.input(run, inp);
    if (mod) mod(run, inp, coach, st);
    if (!run.started) inp.hold = true;
    run.step(inp);
    if (run.ps.landed > 0) st.landT = 0; else st.landT++;
    coach.observe(run, inp);
    st.t++;
  }
  const l = LESSONS.find((x) => x.id === id)!;
  const score: LessonScore = scoreLesson(l, coach.stats, run.time, map.medals?.gold, run.respawns);
  return { run, coach, score, map };
}

const D = 65536 / 360;
const MODS: Record<string, [string, Mod][]> = {
  'school-1': [['lift too much', (r, o, c) => { if (r.ps.surfing) o.hold = c.dz < -150; }]],
  'school-2': [['always grip', (r, o) => { if (r.ps.surfing) o.hold = true; }]],
  'school-3': [['no turning on ramps', (r, o) => { if (r.ps.surfing) o.dyaw = 0; }]],
  'school-4': [['grip late after landing', (_r, o, _c, st) => { if (st.landT < 40) o.hold = false; }]],
  // leave each ramp a little off the line, then coast (fails) or steer in the air (the bot's air logic)
  'school-5': [['off the line, coast', (r, o, _c, st) => { if (r.ps.surfing && st.t % 200 === 0) o.dyaw += 8 * D; if (!r.ps.surfing) { o.hold = false; o.side = 0; } }]],
  'school-6': [],
};

describe('Surf School', () => {
  it('lesson courses exist for every lesson and validate', () => {
    expect(LESSONS.map((l) => l.id)).toEqual(SCHOOL_MAPS.map((m) => m.id));
    for (const m of SCHOOL_MAPS) expect(generateMapInfo(m.seed, m.tier, { params: m.params }).validated, m.id).toBe(true);
  });
  for (const l of LESSONS) {
    it(`${l.id}: the bot earns three stars at 0% and 50% assist, bad technique does not`, () => {
      expect(ride(l.id, null).score.stars).toBe(3);
      expect(ride(l.id, null, 50).score.stars).toBe(3);
      for (const [name, m] of MODS[l.id]) expect(ride(l.id, m).score.stars, name).toBeLessThan(3);
    }, 120000);
  }
  it('coach notes name the habit that cost time', () => {
    const always = ride('school-2', MODS['school-2'][0][1]);
    expect(coachNotes(always.coach.stats, 0)[0]).toMatch(/Lift for a moment/);
    const coast = ride('school-5', MODS['school-5'][0][1]);
    expect(coachNotes(coast.coach.stats, 0).join(' ')).toMatch(/Slide toward it/);
    const late = ride('school-4', MODS['school-4'][0][1]);
    expect(coachNotes(late.coach.stats, 0).join(' ')).toMatch(/thumb down as you land/);
  });
});
