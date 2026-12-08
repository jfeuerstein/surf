// Surf School: six short lessons, one skill each, on courses built for that skill (SCHOOL_MAPS in
// maps.ts). The coach (src/game/coach.ts) scores the skill; stars are kept in save.school.
// Lessons give no rewards and set no records: they are practice.
import { CoachStats, skillShares } from '../game/coach';

export type SkillKey = 'up' | 'band' | 'view' | 'land' | 'air' | 'time';

export interface Lesson {
  id: string; // also the map id
  n: number;
  title: string;
  skill: string; // one line for the list
  how: string[]; // the lesson sheet
  objective: string; // shown in the run
  metric: SkillKey;
  min: number; // share needed for the third star (time: multiple of the gold time)
  metricLabel: string;
  /** Show the height meter (from the height lesson on). */
  meter: boolean;
  /** CSS animation of the thumb diagram. */
  anim: string;
}

export const LESSONS: Lesson[] = [
  {
    id: 'school-1', n: 1, title: 'Drop in and grip', skill: 'Thumb down sticks you to the ramp',
    how: [
      'Put your thumb down anywhere in the lower half of the screen and keep it there. That grips: you stick to the face of the ramp.',
      'Lift it and you start sliding down the face. Lift for too long and you fall off the bottom.',
      'Ride this long ramp to the end with your thumb down.',
    ],
    objective: 'Keep your thumb down to the end', metric: 'up', min: 0.85, metricLabel: 'Off the bottom of the face', meter: false, anim: 'hold',
  },
  {
    id: 'school-2', n: 2, title: 'Ride the height', skill: 'Grip when low, let go when high',
    how: [
      'The fast line runs through the middle of the face. The meter on the left shows where you are on it.',
      'Below the green: thumb down to climb. Above the green: lift for a moment to drop back down.',
      'Dropping down the face is where speed comes from, so gripping the whole time is slow. Find the rhythm.',
    ],
    objective: 'Keep the marker in the green', metric: 'band', min: 0.6, metricLabel: 'In the green', meter: true, anim: 'pulse',
  },
  {
    id: 'school-3', n: 3, title: 'Turn with the ramp', skill: 'Small slides follow the bend',
    how: [
      'Slide your thumb a little left or right of where it landed to turn. The further you slide, the faster you turn. Back to where it landed stops the turn.',
      'Keep the screen pointing where you are actually going, and follow the ramp as it bends.',
      'Keep slides small. A hard slide away from the face launches you off it.',
    ],
    objective: 'Follow the bend, view on your path', metric: 'view', min: 0.88, metricLabel: 'View on your path', meter: true, anim: 'sway',
  },
  {
    id: 'school-4', n: 4, title: 'Fly the gap', skill: 'Fly off the end, grip as you land',
    how: [
      'At the end of a ramp you fly off by yourself. Leave from the middle of the face with your view on the next ramp.',
      'In the air you can lift your thumb and coast.',
      'Put your thumb down as you touch the next ramp, so you grip it straight away.',
    ],
    objective: 'Thumb down as you land', metric: 'land', min: 1, metricLabel: 'Landings gripped', meter: true, anim: 'land',
  },
  {
    id: 'school-5', n: 5, title: 'Steer in the air', skill: 'Slide toward the next ramp while you fly',
    how: [
      'When the next ramp is off to one side, keep your thumb down and slide toward it while you fly. That turns you and strafes at the same time: air strafing. It steers you without losing speed.',
      'A centred thumb does nothing in the air. Slide, or lift and coast once you are lined up.',
      'Then thumb down as you land.',
    ],
    objective: 'Slide toward the next ramp in the air', metric: 'air', min: 0.5, metricLabel: 'Steering toward the ramp', meter: true, anim: 'strafe',
  },
  {
    id: 'school-6', n: 6, title: 'Put it together', skill: 'A full course against the gold ghost',
    how: [
      'Grip when low, let go when high. Turn with the ramp. Steer in the air. Thumb down as you land.',
      'The gold ghost is the line to copy. Stay close to it.',
      'Three stars for a clean run inside the bronze time.',
    ],
    objective: 'Race the gold ghost', metric: 'time', min: 1.3, metricLabel: 'Time against gold', meter: true, anim: 'combo',
  },
];
export const LESSON = new Map(LESSONS.map((l) => [l.id, l]));

export interface LessonScore {
  stars: number;
  value: number; // the skill share 0..1, or the time / gold for the last lesson
  pass: boolean; // the skill part of the third star
  falls: number;
}

/** One star for finishing, two with no falls, three with no falls and the skill on target. */
export function scoreLesson(l: Lesson, stats: CoachStats, time: number, gold: number | undefined, respawns: number): LessonScore {
  const k = skillShares(stats);
  const value = l.metric === 'time' ? (gold ? time / gold : 1) : k[l.metric];
  const pass = l.metric === 'time' ? value <= l.min : value >= l.min - 1e-9;
  const stars = respawns > 0 ? 1 : pass ? 3 : 2;
  return { stars, value, pass, falls: respawns };
}

/** The first lesson without three stars (or the last one). */
export function nextLesson(school: Record<string, number>): Lesson {
  return LESSONS.find((l) => (school[l.id] ?? 0) < 3) ?? LESSONS[LESSONS.length - 1];
}
