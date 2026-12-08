// Surf School screens: the lesson list, a lesson's sheet (how to do it, an animated thumb, the goal),
// lesson results with coach notes, and the "your turn" screen after watching the bot.
import { RunResult } from '../game/session';
import { coachNotes } from '../game/coach';
import { LESSONS, Lesson, LessonScore, nextLesson } from '../meta/school';
import { sfx } from '../audio/sfx';
import type { App } from './app';
import { fmtTime, h, modal } from './dom';
import { icon, starsEl } from './widgets';

/** The skill value as the player reads it: a percentage, a count of landings, or a time ratio. */
function fmtValue(l: Lesson, v: number): string {
  if (l.metric === 'time') return `${v.toFixed(2)}×`;
  return `${Math.round(v * 100)}%`;
}
function fmtTarget(l: Lesson): string {
  if (l.metric === 'time') return `${l.min.toFixed(1)}× the gold time or faster`;
  if (l.metric === 'land') return 'every landing';
  return `${Math.round(l.min * 100)}% or more`;
}

/** The three stars of a lesson, spelled out. */
function goalList(l: Lesson, got?: LessonScore): HTMLElement {
  const row = (ok: boolean | null, text: string) => h('div', { class: `goal ${ok === null ? '' : ok ? 'ok' : 'no'}` }, h('i', null, ok === null ? '' : ok ? '✓' : '✕'), h('span', null, text));
  return h(
    'div',
    { class: 'goals' },
    row(got ? true : null, 'Finish the course'),
    row(got ? got.falls === 0 : null, 'No falls'),
    row(got ? got.pass : null, `${l.metricLabel}: ${fmtTarget(l)}`),
  );
}

// ------------------------------------------------------------------ the thumb diagram
// A phone screen with the thumb zone, the spot where the thumb landed and the thumb itself, played
// as a loop of steps with a caption each. Lessons that use the height meter show it too.
interface Step {
  d: number; // seconds
  down: boolean;
  x?: number; // slide from the anchor, -1..1 of the full offset
  hard?: boolean;
  cap: string;
}
const ANIMS: Record<string, Step[]> = {
  hold: [
    { d: 0.9, down: false, cap: 'Thumb in the lower half…' },
    { d: 2.6, down: true, cap: 'Down and keep it there: grip' },
    { d: 1.2, down: false, cap: 'Lift: you slide down the face' },
  ],
  pulse: [
    { d: 1.7, down: true, cap: 'Low: thumb down to climb' },
    { d: 0.8, down: false, cap: 'High: lift a moment to drop' },
  ],
  sway: [
    { d: 1.0, down: true, x: 0, cap: 'Thumb down' },
    { d: 1.4, down: true, x: -0.35, cap: 'Small slide: turn with the bend' },
    { d: 0.9, down: true, x: 0, cap: 'Back where it landed: straight' },
    { d: 1.4, down: true, x: 0.3, cap: 'Small slide the other way' },
    { d: 1.1, down: true, x: 0.95, hard: true, cap: 'Too far away from the face launches you' },
  ],
  land: [
    { d: 1.5, down: true, cap: 'Ride to the end of the ramp' },
    { d: 1.5, down: false, cap: 'Fly off: lift and coast' },
    { d: 1.8, down: true, cap: 'Thumb down as you land' },
  ],
  strafe: [
    { d: 1.1, down: true, x: 0, cap: 'Fly off the end' },
    { d: 1.8, down: true, x: -0.6, cap: 'Slide toward the next ramp' },
    { d: 0.9, down: false, cap: 'Lined up: lift and coast' },
    { d: 1.4, down: true, x: 0, cap: 'Thumb down as you land' },
  ],
  combo: [
    { d: 1.4, down: true, cap: 'Grip when low' },
    { d: 0.7, down: false, cap: 'Let go when high' },
    { d: 1.3, down: true, x: -0.3, cap: 'Small slides to turn' },
    { d: 1.5, down: true, x: 0.55, cap: 'In the air: slide toward the ramp' },
    { d: 1.4, down: true, x: 0, cap: 'Thumb down as you land' },
  ],
};
const METER_ANIMS = new Set(['pulse', 'combo']);

export function thumbDiagram(anim: string): HTMLElement {
  const steps = ANIMS[anim] ?? ANIMS.hold;
  const total = steps.reduce((a, s) => a + s.d, 0);
  const th = h('div', { class: 'th' });
  const anc = h('div', { class: 'anc' });
  const mark = h('b');
  const meter = METER_ANIMS.has(anim) ? h('div', { class: 'mm' }, h('div', { class: 'band' }), mark) : null;
  const cap = h('div', { class: 'cap' });
  const el = h('div', { class: 'tdia', 'aria-hidden': 'true' }, h('div', { class: 'scr' }, h('div', { class: 'zone' }), meter, anc, th), cap);
  let t0 = 0;
  let last = 0;
  let seen = false;
  let height = 0.3;
  let shown = -1;
  const tick = (now: number) => {
    if (!el.isConnected) {
      if (seen) return; // closed
    } else seen = true;
    if (!t0) t0 = last = now;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    let t = ((now - t0) / 1000) % total;
    let i = 0;
    while (i < steps.length - 1 && t >= steps[i].d) t -= steps[i++].d;
    const s = steps[i];
    if (i !== shown) {
      shown = i;
      cap.textContent = s.cap;
      th.classList.toggle('down', s.down);
      th.classList.toggle('hard', !!s.hard);
      anc.classList.toggle('on', s.down);
      th.style.left = `${50 + (s.x ?? 0) * 38}%`;
    }
    if (meter) {
      height = Math.max(0.04, Math.min(0.96, height + (s.down ? 0.3 : -0.62) * dt));
      mark.style.bottom = `${height * 100}%`;
      mark.className = height < 0.32 ? 'low' : height > 0.72 ? 'high' : 'ok';
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return el;
}

// ------------------------------------------------------------------ sheets

/** The Surf School list: six lessons with their stars. */
export function openSchool(app: App) {
  const s = app.save;
  const next = nextLesson(s.school);
  const done = LESSONS.filter((l) => (s.school[l.id] ?? 0) >= 3).length;
  let close = () => {};
  const content = h(
    'div',
    { class: 'col' },
    h('div', { class: 'grab' }),
    h('div', { class: 'row sp' }, h('div', { class: 'h1' }, 'Surf School'), h('span', { class: 'dim num' }, `${done}/${LESSONS.length} ★★★`)),
    h('div', { class: 'dim', style: { fontSize: '14px' } }, 'Six short lessons on courses built for one skill each. Watch the coach ride it with its thumb on screen, then try it yourself. Practice only: no rewards, no records.'),
    s.settings.scheme === 'side' ? h('div', { class: 'tag', style: { alignSelf: 'flex-start' } }, 'Lessons are written for Thumb controls (Me → Settings)') : null,
    h(
      'div',
      { class: 'list lessons' },
      LESSONS.map((l) =>
        h(
          'button',
          {
            class: `lessonrow ${l === next ? 'next' : ''}`,
            onclick: () => {
              sfx.tap();
              close();
              lessonSheet(app, l);
            },
          },
          h('span', { class: 'n' }, String(l.n)),
          h('div', { class: 'grow' }, h('div', { class: 'nm' }, l.title), h('div', { class: 'meta' }, l.skill)),
          starsEl(s.school[l.id] ?? 0),
        ),
      ),
    ),
    h('button', { class: 'btn primary big wide', onclick: () => { close(); lessonSheet(app, next); } }, (s.school[next.id] ?? 0) > 0 || next.n > 1 ? `Lesson ${next.n}: ${next.title}` : 'Start lesson 1'),
  );
  close = modal(content, { cls: 'school' });
}

/** One lesson: what to do, the thumb diagram, the stars, Watch and Try. */
export function lessonSheet(app: App, l: Lesson) {
  const got = app.save.school[l.id] ?? 0;
  let close = () => {};
  const content = h(
    'div',
    { class: 'col' },
    h('div', { class: 'grab' }),
    h('div', { class: 'row sp' }, h('div', null, h('div', { class: 'dim', style: { fontWeight: '800', letterSpacing: '0.08em', textTransform: 'uppercase', fontSize: '12px' } }, `Surf School · Lesson ${l.n} of ${LESSONS.length}`), h('div', { class: 'h1' }, l.title)), starsEl(got)),
    thumbDiagram(l.anim),
    h('div', { class: 'how' }, l.how.map((p) => h('p', null, p))),
    h('div', { class: 'card', style: { margin: '0' } }, h('h3', null, 'Stars'), goalList(l)),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn big', style: { flex: '1' }, onclick: () => { close(); void app.playLesson(l.id, true); } }, icon('eye'), 'Watch'),
      h('button', { class: 'btn primary big', style: { flex: '1.5' }, onclick: () => { close(); void app.playLesson(l.id, false); } }, 'Try it'),
    ),
    h('button', { class: 'btn small', style: { alignSelf: 'center' }, onclick: () => { close(); openSchool(app); } }, 'All lessons'),
  );
  close = modal(content, { cls: 'school' });
}

/** Results of a lesson: stars, the skill number, what the coach saw. */
export function lessonResults(app: App, l: Lesson, sc: LessonScore, r: RunResult, prev: number): HTMLElement {
  const last = l.n === LESSONS.length;
  const nextL = LESSONS[l.n] as Lesson | undefined;
  const head = sc.stars === 3 ? (last ? 'You can surf' : 'Nailed it') : sc.falls > 0 ? 'Finished' : 'Almost';
  const notes = coachNotes(r.coach, r.assist);
  const ok = sc.pass;
  const frac = l.metric === 'time' ? Math.max(0, Math.min(1, l.min / Math.max(sc.value, 0.01))) : Math.max(0, Math.min(1, sc.value));
  const goalFrac = l.metric === 'time' ? 1 : l.min;
  return h(
    'div',
    { class: 'results lessonres' },
    h(
      'div',
      { class: 'scroll' },
      h('div', { class: 'bigstars' }, [1, 2, 3].map((i) => h('i', { class: `star ${i <= sc.stars ? 'on' : ''}`, style: { animationDelay: `${0.15 + i * 0.12}s` } }))),
      h('div', { class: 'eyebrow' }, `Lesson ${l.n} · ${l.title}${sc.stars > prev && !app.custom ? ' · new best' : ''}`),
      h('div', { class: 'head' }, head),
      h(
        'div',
        { class: 'skill' },
        h('div', { class: 'row sp' }, h('span', null, l.metricLabel), h('b', { class: ok ? 'ok' : '' }, fmtValue(l, sc.value))),
        h('div', { class: 'meterbar' }, h('i', { style: { width: `${frac * 100}%` }, class: ok ? 'ok' : '' }), h('u', { style: { left: `${goalFrac * 100}%` } })),
        h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '4px' } }, `Goal: ${fmtTarget(l)}${l.metric === 'time' && r.map.medals ? ` (${fmtTime(r.map.medals.gold * l.min)})` : ''} · your time ${fmtTime(r.time)}${r.assist ? ` · assist ${r.assist}%` : ''}`),
      ),
      goalList(l, sc),
      notes.length ? h('div', { class: 'coachnotes' }, h('div', { class: 'k' }, 'Coach'), notes.map((n) => h('p', null, n))) : null,
      app.custom ? h('div', { class: 'center' }, h('span', { class: 'tag' }, 'Custom physics: stars not saved')) : null,
      sc.stars === 3 && last ? h('div', { class: 'center', style: { fontWeight: '700', margin: '8px 0' } }, 'Surf School done. Take it to Glasswater and chase the gold ghost.') : null,
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn', style: { flex: '0 0 56px' }, 'aria-label': 'All lessons', onclick: () => app.schoolFromResults() }, icon('back')),
      sc.stars === 3
        ? nextL
          ? h('button', { class: 'btn alt', onclick: () => { app.schoolFromResults(); lessonSheetFromSchool(app, nextL); } }, `Lesson ${nextL.n}`)
          : h('button', { class: 'btn alt', onclick: () => app.toMenuFromResults('ride') }, 'Ride maps')
        : h('button', { class: 'btn alt', onclick: () => void app.playLesson(l.id, true) }, icon('eye'), 'Watch'),
      h('button', { class: 'btn primary big', style: { flex: '1.4' }, onclick: () => app.retry() }, 'Retry'),
    ),
  );
}

/** Close the school list the results opened and show a lesson's sheet instead. */
function lessonSheetFromSchool(app: App, l: Lesson) {
  document.querySelectorAll('#ui > .modal-back.school').forEach((e) => e.remove());
  lessonSheet(app, l);
}

/** After watching the coach ride a lesson: your turn. */
export function lessonDemoDone(app: App, l: Lesson): HTMLElement {
  return h(
    'div',
    { class: 'results lessonres' },
    h(
      'div',
      { class: 'scroll' },
      h('div', { class: 'eyebrow' }, `Lesson ${l.n} · ${l.title}`),
      h('div', { class: 'head' }, 'Your turn'),
      h('div', { class: 'center', style: { fontWeight: '700', margin: '6px 0 10px' } }, l.objective),
      thumbDiagram(l.anim),
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn', style: { flex: '0 0 56px' }, 'aria-label': 'All lessons', onclick: () => app.schoolFromResults() }, icon('back')),
      h('button', { class: 'btn alt', onclick: () => void app.playLesson(l.id, true) }, icon('eye'), 'Watch'),
      h('button', { class: 'btn primary big', style: { flex: '1.4' }, onclick: () => void app.playLesson(l.id, false) }, 'Try it'),
    ),
  );
}
