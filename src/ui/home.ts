// Ride tab: Daily Wave, continue, today's quests and the map list, over the attract run.
import { MAPS, MapEntry, WORLD_NAMES, MAP } from '../meta/maps';
import { claimQuest } from '../meta/progress';
import { LESSONS, nextLesson } from '../meta/school';
import { Quest } from '../meta/state';
import { THEMES } from '../render/themes';
import { sfx } from '../audio/sfx';
import { loadMap } from '../gen/client';
import type { App } from './app';
import { fmtTime, h, modal, toast } from './dom';
import { bar, hex, icon, starsEl } from './widgets';
import { lessonSheet, openSchool } from './school';

function untilReset(): string {
  const now = new Date();
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  const m = Math.max(0, Math.round((next.getTime() - now.getTime()) / 60000));
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function questRow(app: App, q: Quest): HTMLElement {
  const s = app.save;
  return h(
    'div',
    { class: 'quest' },
    h('div', { class: 'q' }, h('div', { class: 'qt' }, q.text), bar(q.prog / q.goal, q.done ? 'gold' : '')),
    q.claimed
      ? h('span', { class: 'tag' }, 'Done')
      : q.done
        ? h('button', {
            class: 'btn gold small',
            onclick: () => {
              const r = claimQuest(s, q);
              sfx.reward();
              toast(`+${r.coins} coins · +${r.xp} XP${r.keys ? ` · +${r.keys} key${r.keys > 1 ? 's' : ''}` : ''}${r.cases.length ? ' · +1 case' : ''}`);
              app.commit();
              app.refresh();
            },
          }, 'Claim')
        : h('span', { class: 'dim num' }, `${q.prog}/${q.goal}`),
  );
}

/** A tiny poster of the world: its sky bands, sun, a wave-prism ramp with a foam lip, the sea. */
export function swatch(world: number): HTMLElement {
  const t = THEMES[world % THEMES.length];
  const c = (n: number) => hex(n);
  const svg = `<svg viewBox="0 0 56 56" preserveAspectRatio="xMidYMid slice"><rect width="56" height="56" fill="${c(t.skyHorizon)}"/><rect width="56" height="12" fill="${c(t.skyTop)}"/><rect y="12" width="56" height="9" fill="${c(t.skyMid)}"/><circle cx="40" cy="24" r="7" fill="${c(t.sunColor)}"/><rect y="40" width="56" height="16" fill="${c(t.seaDeep)}"/><path d="M0 40h56" stroke="${c(t.seaSky)}" stroke-width="1.2" opacity="0.6"/><path d="M-4 46L30 18L44 52Z" fill="${c(t.rampBottom)}"/><path d="M30 18L44 52L52 52Z" fill="${c(t.rampSide)}"/><path d="M-4 46L30 18L26 26L2 46Z" fill="${c(t.rampTop)}"/><path d="M-4 46L30 18L29 21L-1 45Z" fill="${c(t.ridge)}"/></svg>`;
  return h('div', { class: 'sw', html: svg });
}

const WORLD_ICONS = ['g_palm', 'g_jelly', 'g_storm', 'g_sunrise'] as const;

function mapCard(app: App, m: MapEntry): HTMLElement {
  const rec = app.save.maps[m.id];
  const locked = m.unlockLevel > app.save.level;
  return h(
    'button',
    {
      class: `mapcard ${locked ? 'locked' : ''}`,
      onclick: () => {
        if (locked) {
          sfx.back();
          toast(`Reach level ${m.unlockLevel} to ride ${m.name}`);
          return;
        }
        sfx.tap();
        preRun(app, m.id);
      },
    },
    swatch(m.world),
    h('div', { class: 'grow' }, h('div', { class: 'nm' }, m.name, m.bonus ? h('span', { class: 'tag gold', style: { marginLeft: '8px', verticalAlign: '3px' } }, 'Bonus') : null), h('div', { class: 'meta' }, `Tier ${m.tier} · ${m.blurb}`)),
    h('div', { class: 'tm' }, locked ? h('span', { class: 'dim', style: { display: 'inline-flex', gap: '4px', alignItems: 'center' } }, icon('lock'), `Lv ${m.unlockLevel}`) : [starsEl(rec?.stars ?? 0), h('div', { class: rec?.best ? '' : 'dim' }, rec?.best ? fmtTime(rec.best) : 'New')]),
  );
}

export function preRun(app: App, id: string) {
  const s = app.save;
  const e = MAP.get(id);
  const isWave = id.startsWith('wave-');
  const rec = s.maps[id];
  const name = e?.name ?? `Daily Wave`;
  const medalRow = h('div', { class: 'kv' }, h('span', null, 'Loading medals…'), h('span'));
  const assistV = h('span', { class: 'v' }, `${s.settings.assist}%`);
  const assist = h('input', { type: 'range', min: 0, max: 100, step: 5, value: s.settings.assist }) as HTMLInputElement;
  assist.oninput = () => {
    s.settings.assist = Number(assist.value);
    assistV.textContent = `${s.settings.assist}%`;
  };
  assist.onchange = () => app.commit();
  const ghostSeg = h(
    'div',
    { class: 'seg' },
    ([['best', 'My best'], ['author', 'Gold'], ['none', 'Off']] as const).map(([k, l]) =>
      h('button', {
        class: (s.ghostPref === 'rival' ? 'author' : s.ghostPref) === k ? 'on' : '',
        onclick: (ev: Event) => {
          s.ghostPref = k;
          app.commit();
          (ev.currentTarget as HTMLElement).parentElement!.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
          (ev.currentTarget as HTMLElement).classList.add('on');
        },
      }, l),
    ),
  );
  const camSeg = h(
    'div',
    { class: 'seg' },
    (['chase', 'first'] as const).map((c) =>
      h('button', {
        class: s.settings.cam === c ? 'on' : '',
        onclick: (ev: Event) => {
          s.settings.cam = c;
          app.commit();
          (ev.currentTarget as HTMLElement).parentElement!.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
          (ev.currentTarget as HTMLElement).classList.add('on');
        },
      }, c === 'chase' ? 'Chase' : 'First person'),
    ),
  );
  let close = () => {};
  const content = h(
    'div',
    { class: 'col' },
    h('div', { class: 'grab' }),
    h('div', { class: 'row sp' }, h('div', null, h('div', { class: 'h1' }, name), h('div', { class: 'dim' }, isWave ? `Today's generated map · ${WORLD_NAMES[3]}` : `${WORLD_NAMES[e!.world]} · Tier ${e!.tier}`)), starsEl(rec?.stars ?? 0)),
    e ? h('div', { class: 'dim' }, e.blurb) : h('div', { class: 'dim' }, 'A new map every day. First finish today gives a key.'),
    h('div', { class: 'card', style: { marginBottom: '0' } }, h('h3', null, 'Medals'), medalRow, rec?.best ? [h('div', { class: 'sep' }), h('div', { class: 'kv' }, h('span', null, 'Your best'), h('span', null, `${fmtTime(rec.best)}${rec.bestAssist !== undefined ? ` · assist ${rec.bestAssist}%` : ''}`))] : null),
    h('div', { class: 'set' }, h('div', { class: 'l' }, 'Ghost', h('small', null, 'Race your best run or the gold-time ghost')), ghostSeg),
    h('div', { class: 'slider' }, h('div', { class: 'row sp' }, h('span', null, 'Assist', h('small', { class: 'dim', style: { display: 'block', fontSize: '12px' } }, 'Shown next to your time. 0% is pure Source movement.')), assistV), assist),
    h('div', { class: 'set' }, h('div', { class: 'l' }, 'Camera'), camSeg),
    app.custom ? h('div', { class: 'tag', style: { alignSelf: 'flex-start' } }, 'Custom physics: no medals or records') : null,
    h('button', { class: 'btn primary big wide', onclick: () => { close(); void app.play(id); } }, 'Ride'),
  );
  close = modal(content);
  // medals need the generated map (cached in the worker client)
  void loadMap(id).then((m) => {
      const md = m.medals;
      medalRow.replaceChildren();
      if (!md) return;
      const names = ['Bronze', 'Silver', 'Gold'];
      [md.bronze, md.silver, md.gold].forEach((t, i) => {
        const got = (rec?.stars ?? 0) > i;
        medalRow.append(h('span', null, h('span', { class: 'stars' }, h('i', { class: `star ${got ? 'on m' + (i + 1) : ''}`, style: { background: got ? '' : ['#c9804966', '#8d9aa666', '#f4b63f66'][i] } })), ' ', names[i]), h('span', null, fmtTime(t)));
      });
  });
}

export function rideScreen(app: App, body: HTMLElement) {
  const s = app.save;
  const wave = app.todayWave();
  const newPlayer = s.stats.finishes === 0;
  body.append(h('div', { class: 'spacer', style: { height: '24vh' } }));

  // hero: first run, or the Daily Wave
  if (newPlayer) {
    body.append(
      h(
        'div',
        { class: 'hero card' },
        h('div', { class: 'k' }, 'Welcome to Rampline'),
        h('div', { class: 't' }, 'Learn to surf'),
        h('div', { class: 'dim', style: { marginBottom: '12px' } }, 'Thumb down grips the ramp, a small slide turns, lifting lets you fly. Surf School teaches the rest in six short lessons. Your first finish on a map opens a case.'),
        h('button', { class: 'btn primary big wide', onclick: () => { sfx.tap(); lessonSheet(app, nextLesson(s.school)); } }, (s.school['school-1'] ?? 0) > 0 ? `Surf School: lesson ${nextLesson(s.school).n}` : 'Start Surf School'),
        h('button', { class: 'btn wide', style: { marginTop: '10px' }, onclick: () => void app.play('glasswater') }, 'Skip it: ride Glasswater'),
      ),
    );
  } else {
    const lastE = MAP.get(s.lastMap);
    body.append(
      h(
        'div',
        { class: 'hero card' },
        h('div', { class: 'row sp' }, h('div', { class: 'k' }, 'Daily Wave'), h('span', { class: 'dim num', style: { fontSize: '12px', position: 'relative', zIndex: '1' } }, `New wave in ${untilReset()}`)),
        h('div', { class: 't' }, `Wave ${wave.slice(10)}`),
        h('div', { class: 'dim', style: { marginBottom: '12px' } }, s.daily.waveFinished ? `Ridden today · best ${fmtTime(s.daily.waveBest)}` : 'Everyone gets the same map today. First finish: +1 key.'),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn primary big grow', onclick: () => preRun(app, wave) }, s.daily.waveFinished ? 'Ride again' : 'Ride the wave'),
          lastE ? h('button', { class: 'btn big', style: { flex: '0 0 auto', fontSize: '19px' }, onclick: () => void app.play(lastE.id) }, icon('restart'), lastE.name) : null,
        ),
      ),
    );
  }

  // quests
  const qs = s.daily.quests;
  if (qs.length) {
    body.append(
      h(
        'div',
        { class: 'card' },
        h('h3', null, "Today's quests", h('span', { class: 'grow' }), s.streak.count > 0 ? h('span', { class: 'streak' }, icon('flame'), String(s.streak.count)) : null),
        h('div', { class: 'list' }, qs.map((q) => questRow(app, q))),
        s.daily.allClaimed ? null : h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '6px' } }, 'Claim all three for a bonus key.'),
      ),
    );
  }

  // Surf School, until every lesson has three stars (then it lives on the Me tab)
  const schoolDone = LESSONS.filter((l) => (s.school[l.id] ?? 0) >= 3).length;
  if (!newPlayer && schoolDone < LESSONS.length) {
    const nl = nextLesson(s.school);
    body.append(
      h(
        'button',
        { class: 'mapcard schoolcard', onclick: () => { sfx.tap(); openSchool(app); } },
        h('div', { class: 'sw' }, icon('g_surfer')),
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, 'Surf School'), h('div', { class: 'meta' }, `Next: ${nl.n}. ${nl.title}`)),
        h('div', { class: 'tm' }, `${schoolDone}/${LESSONS.length}`, h('div', { class: 'dim', style: { fontSize: '12px' } }, 'lessons')),
      ),
    );
  }

  // maps by world
  for (let w = 0; w < 3; w++) {
    const list = MAPS.filter((m) => m.world === w);
    const golds = list.filter((m) => (s.maps[m.id]?.stars ?? 0) >= 3).length;
    body.append(h('div', { class: 'world-h' }, icon(WORLD_ICONS[w]), h('b', null, WORLD_NAMES[w]), h('span', { class: 'grow' }), h('span', { class: 'dim' }, `${golds}/${list.length} gold`)));
    for (const m of list) body.append(mapCard(app, m));
  }
}
