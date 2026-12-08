// Me tab: profile, rank and stats; settings; the on-phone tuning sheet; save export/import; the
// Add to Home Screen guide.
import { TUNING_DEFAULT, TUNING_RANGES, PHYS_RANGES, Tuning } from '../game/tuning';
import { PHYS_DEFAULT, Phys } from '../sim/phys';
import { RANKS, skillRank } from '../meta/progress';
import { exportCode, importCode, writeSave } from '../save/store';
import { sfx } from '../audio/sfx';
import type { App } from './app';
import { h, modal, toast } from './dom';
import { bannerBg, bannerOf, loadoutOf, titleOf } from './widgets';
import { openSchool } from './school';
import { LESSONS } from '../meta/school';

const LABELS: Record<string, string> = {
  rateMax: 'Turn rate (deg/s)', curve: 'Turn curve', deadzone: 'Grip zone (px)', fullOffset: 'Full turn offset (px)', hardFrac: 'Launch at (fraction)',
  dragSens: 'Drag sensitivity', sideRate: 'Side-hold turn rate', sideHardMs: 'Side-hold launch (ms)', edgeGuard: 'Edge guard (px)', touchTop: 'Thumb zone top',
  chaseDist: 'Chase distance (m)', chaseHeight: 'Chase height (m)', chaseLook: 'Look ahead (m)', chasePitch: 'Chase pitch (deg)', chaseLag: 'Camera lag (s)',
  fovBase: 'FOV', fovMax: 'FOV at speed', fovSpeedLo: 'FOV widen from (u/s)', fovSpeedHi: 'FOV max at (u/s)', fpPitch: 'First-person pitch', fpRoll: 'First-person roll', assist: 'Assist (%)',
  gravity: 'Gravity', airAccelerate: 'Air accelerate', airWishCap: 'Air wish cap', maxSpeed: 'Max ground speed', launchSpeed: 'Launch speed',
  assistMagnet: 'Assist: face magnet', assistAlignRate: 'Assist: auto-align', assistSpeedFloor: 'Assist: speed floor', assistStrafe: 'Assist: ideal strafe',
};

function seg<T extends string>(cur: T, opts: [T, string][], on: (v: T) => void): HTMLElement {
  const el = h('div', { class: 'seg' });
  for (const [v, l] of opts)
    el.append(
      h('button', {
        class: cur === v ? 'on' : '',
        onclick: (e: Event) => {
          el.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
          (e.currentTarget as HTMLElement).classList.add('on');
          sfx.tap();
          on(v);
        },
      }, l),
    );
  return el;
}
function tog(cur: boolean, on: (v: boolean) => void): HTMLElement {
  const b = h('button', { class: `tog ${cur ? 'on' : ''}`, role: 'switch', 'aria-checked': String(cur) });
  b.onclick = () => {
    cur = !cur;
    b.classList.toggle('on', cur);
    b.setAttribute('aria-checked', String(cur));
    sfx.tap();
    on(cur);
  };
  return b;
}
function slider(label: string, v: number, [min, max, step]: [number, number, number], on: (v: number) => void, fmt = (x: number) => String(Math.round(x * 100) / 100)): HTMLElement {
  const val = h('span', { class: 'v' }, fmt(v));
  const inp = h('input', { type: 'range', min, max, step, value: v }) as HTMLInputElement;
  inp.oninput = () => {
    val.textContent = fmt(Number(inp.value));
    on(Number(inp.value));
  };
  return h('div', { class: 'slider' }, h('div', { class: 'row sp' }, h('span', null, label), val), inp);
}
function set(label: string, sub: string | null, ctl: HTMLElement): HTMLElement {
  return h('div', { class: 'set' }, h('div', { class: 'l' }, label, sub ? h('small', null, sub) : null), ctl);
}

export function meScreen(app: App, body: HTMLElement) {
  const s = app.save;
  const t = s.settings;
  const sc = app.view.showcase;
  sc.lift = 0.55;
  const lo = loadoutOf(s);
  sc.want('rider' + JSON.stringify(lo), () => sc.showRider(lo));
  const changed = () => app.settingsChanged();

  // profile
  const rank = skillRank(s);
  const bn = bannerOf(s);
  const nameIn = h('input', { class: 'text', value: s.name, maxlength: 18, 'aria-label': 'Rider name' }) as HTMLInputElement;
  nameIn.onchange = () => {
    s.name = nameIn.value.trim().slice(0, 18) || 'Rider';
    app.commit();
    app.refresh();
  };
  body.append(h('div', { class: 'showcase-pad', style: { height: '26vh' } }));
  body.append(
    h(
      'div',
      { class: `profile ${bn.anim ? 'banim' : ''}`, style: { background: bannerBg(bn) } },
      nameIn,
      h(
        'div',
        { class: 'row sp', style: { marginTop: '10px', alignItems: 'flex-end' } },
        h('div', null, h('div', { class: 'disp', style: { fontSize: '24px' } }, rank.name), titleOf(s) ? h('span', { class: 'tag' }, titleOf(s)) : h('div', { style: { fontSize: '12px', opacity: '0.8' } }, 'Equip a title in the locker')),
        h('div', { style: { textAlign: 'right' } }, h('div', { class: 'disp', style: { fontSize: '24px' } }, `Lv ${s.level}`), h('div', { style: { fontSize: '12px', opacity: '0.85' } }, rank.next !== null ? `${rank.points}/${rank.next} to ${RANKS[rank.idx + 1]}` : `${rank.points} rank points`)),
      ),
    ),
  );
  const st = s.stats;
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Stats'),
      h('div', { class: 'kv' },
        h('span', null, 'Runs finished'), h('span', null, `${st.finishes} of ${st.runs}`),
        h('span', null, 'Medals'), h('span', null, `${st.medals} (${st.golds} gold)`),
        h('span', null, 'Top speed'), h('span', null, `${Math.round(st.topSpeed)} u/s`),
        h('span', null, 'Distance'), h('span', null, `${(st.distance * 0.0000254).toFixed(1)} km`),
        h('span', null, 'Transfers landed'), h('span', null, String(st.lands)),
        h('span', null, 'Cases opened'), h('span', null, String(st.opened)),
        h('span', null, 'Inspects'), h('span', null, String(st.inspects)),
        h('span', null, 'Time riding'), h('span', null, `${Math.floor(st.playSeconds / 3600)}h ${Math.floor((st.playSeconds % 3600) / 60)}m`),
      ),
    ),
  );

  // how to play
  const lessonsDone = LESSONS.filter((l) => (s.school[l.id] ?? 0) >= 3).length;
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'How to play', h('span', { class: 'grow' }), h('span', { class: 'num', style: { fontSize: '13px' } }, `${lessonsDone}/${LESSONS.length} lessons`)),
      h('div', { class: 'kv howto' },
        h('span', null, 'Thumb down'), h('span', null, 'Grip the face'),
        h('span', null, 'Lift'), h('span', null, 'Slide down for speed'),
        h('span', null, 'Small slide'), h('span', null, 'Turn with the ramp'),
        h('span', null, 'Slide in the air'), h('span', null, 'Steer to the next ramp'),
        h('span', null, 'Land'), h('span', null, 'Thumb down as you touch'),
      ),
      h('button', { class: 'btn wide', style: { marginTop: '10px' }, onclick: () => { sfx.tap(); openSchool(app); } }, 'Surf School'),
    ),
  );

  // settings
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Settings'),
      set('Camera', 'First person shows your holdable in hand', seg(t.cam, [['chase', 'Chase'], ['first', 'First person']], (v) => { t.cam = v; changed(); })),
      set('Controls', t.scheme === 'thumb' ? 'Thumb down grips · slide to turn · lift to fly' : 'Hold a side to turn and strafe that way', seg(t.scheme, [['thumb', 'Thumb'], ['side', 'Sides']], (v) => { t.scheme = v; changed(); app.refresh(); })),
      t.scheme === 'thumb' ? set('Thumb steering', t.thumbMode === 'rate' ? 'Offset from where you touched sets the turn rate' : 'Sideways drag turns like a mouse', seg(t.thumbMode, [['rate', 'Rate'], ['drag', 'Drag']], (v) => { t.thumbMode = v; changed(); app.refresh(); })) : null,
      slider('Assist (shown with your times)', t.assist, [0, 100, 5], (v) => { t.assist = v; changed(); }, (x) => `${x}%`),
      set('Graphics', 'Lower settings save battery', seg(t.quality, [['high', 'High'], ['medium', 'Med'], ['low', 'Low'], ['battery', 'Saver']], (v) => { t.quality = v; changed(); })),
      slider('Sound', t.sfx, [0, 1, 0.05], (v) => { t.sfx = v; changed(); }, (x) => `${Math.round(x * 100)}%`),
      set('Coach tips in runs', 'Short tips and a height meter while you ride', tog(t.coach, (v) => { t.coach = v; changed(); })),
      set('Haptics', 'Gates, landings, reveals (iOS 18+)', tog(t.haptics, (v) => { t.haptics = v; changed(); })),
      set('Reduce motion', 'No camera shake, FOV kick or speed lines', tog(t.reducedMotion, (v) => { t.reducedMotion = v; changed(); })),
      set('Invert steering', null, tog(t.invert, (v) => { t.invert = v; changed(); })),
      set('Left-hand layout', 'Mirrors the run buttons so the camera and inspect buttons sit under your left thumb', tog(t.leftHand, (v) => { t.leftHand = v; changed(); })),
      set('Show frame rate', null, tog(t.showFps, (v) => { t.showFps = v; changed(); })),
      h('button', { class: 'btn wide', style: { marginTop: '8px' }, onclick: () => tuningSheet(app) }, 'Tune feel and physics…'),
    ),
  );

  // save
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Your save'),
      h('div', { class: 'dim', style: { fontSize: '13px', marginBottom: '10px' } }, 'Saved on this device only. Safari and the Home Screen app keep separate storage, so use a save code to move your progress between them or to a new phone.'),
      h('div', { class: 'row' }, h('button', { class: 'btn grow', onclick: () => void showExport(app) }, 'Export code'), h('button', { class: 'btn grow', onclick: () => showImport() }, 'Import code')),
    ),
  );
  if (!standalone)
    body.append(
      h(
        'div',
        { class: 'card' },
        h('h3', null, 'Install on your Home Screen'),
        h('ol', { style: { margin: '0', paddingLeft: '20px', lineHeight: '1.7' } }, h('li', null, 'Tap the Share button in Safari.'), h('li', null, 'Choose “Add to Home Screen”.'), h('li', null, 'Open Rampline from the new icon: full screen, works offline.')),
        h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '6px' } }, 'Export a save code first if you have progress here, then import it in the installed app.'),
      ),
    );
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Credits'),
      h(
        'div',
        { class: 'credit' },
        'Type: Barlow and Barlow Condensed by Jeremy Tribby (SIL Open Font License). ',
        'Interface icons: Phosphor Icons (MIT). ',
        'Sticker, feat and world glyphs from game-icons.net by Lorc, Delapouite and contributors, used under CC BY 3.0. ',
        'Models built in Blender. Rendering by three.js.',
      ),
    ),
  );
  body.append(h('div', { class: 'center dim', style: { fontSize: '12px', margin: '8px 0 20px' } }, `Rampline · no ads, nothing to buy · everything you unlock is cosmetic`));
}

function tuningSheet(app: App) {
  const s = app.save;
  const t = s.settings;
  const tk = Object.keys(TUNING_RANGES) as (keyof Tuning)[];
  const pk = Object.keys(PHYS_RANGES) as (keyof Phys)[];
  const content = h(
    'div',
    { class: 'col' },
    h('div', { class: 'grab' }),
    h('div', { class: 'row sp' }, h('div', { class: 'h1' }, 'Tuning'), h('button', { class: 'btn small', onclick: () => { Object.assign(t, { ...TUNING_DEFAULT, cam: t.cam, quality: t.quality, sfx: t.sfx, haptics: t.haptics }); s.physOver = {}; app.settingsChanged(); close(); tuningSheet(app); toast('Back to defaults'); } }, 'Reset all')),
    h('div', { class: 'dim', style: { fontSize: '13px' } }, 'Controls and camera. Changes apply on your next run.'),
    tk.map((k) => slider(LABELS[k] ?? k, t[k] as number, TUNING_RANGES[k]!, (v) => { (t as unknown as Record<string, number>)[k] = v; app.settingsChanged(); })),
    h('div', { class: 'sep' }),
    h('div', { style: { fontWeight: '800' } }, 'Physics'),
    h('div', { class: 'dim', style: { fontSize: '13px' } }, 'Any change here marks runs as custom: no medals, records or ghosts until you reset.'),
    pk.map((k) => slider(LABELS[k] ?? k, (s.physOver[k] as number | undefined) ?? (PHYS_DEFAULT[k] as number), PHYS_RANGES[k]!, (v) => {
      if (v === PHYS_DEFAULT[k]) delete s.physOver[k];
      else (s.physOver as Record<string, number>)[k] = v;
      app.settingsChanged();
    })),
  );
  const close = modal(content);
}

async function showExport(app: App) {
  const code = await exportCode(app.save);
  const ta = h('textarea', { class: 'code', readonly: true }) as HTMLTextAreaElement;
  ta.value = code;
  modal(
    h(
      'div',
      { class: 'col' },
      h('div', { class: 'grab' }),
      h('div', { class: 'h1' }, 'Save code'),
      h('div', { class: 'dim' }, `${code.length} characters. Paste it into Import on the other copy of Rampline.`),
      ta,
      h('button', {
        class: 'btn primary wide',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(code);
            toast('Copied');
          } catch {
            ta.select();
            toast('Select and copy the code');
          }
        },
      }, 'Copy'),
    ),
  );
}

function showImport() {
  const ta = h('textarea', { class: 'code', placeholder: 'RL1.…' }) as HTMLTextAreaElement;
  const err = h('div', { style: { color: 'var(--behind)', fontSize: '13px' } });
  modal(
    h(
      'div',
      { class: 'col' },
      h('div', { class: 'grab' }),
      h('div', { class: 'h1' }, 'Import a save'),
      h('div', { class: 'dim' }, 'This replaces the progress on this device.'),
      ta,
      err,
      h('button', {
        class: 'btn primary wide',
        onclick: async () => {
          try {
            const s = await importCode(ta.value);
            await writeSave(s);
            toast('Save imported');
            setTimeout(() => location.reload(), 400);
          } catch (e) {
            err.textContent = (e as Error).message;
          }
        },
      }, 'Replace my save'),
    ),
  );
}
