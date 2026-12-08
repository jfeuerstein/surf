// Results: time, medal, PB, rewards, splits. Retry is the biggest button and sits under the thumb.
import { RunResult } from '../game/session';
import { coachNotes } from '../game/coach';
import { MapRecord } from '../meta/state';
import { RARITIES } from '../meta/items';
import { Rewards, xpForLevel } from '../meta/progress';
import { sfx } from '../audio/sfx';
import type { App } from './app';
import { fmtDelta, fmtTime, h } from './dom';
import { bar, icon, rarityBadge, svgIcon } from './widgets';

export function resultsScreen(app: App, r: RunResult, rw: Rewards, prev: MapRecord | null): HTMLElement {
  const s = app.save;
  const best = prev?.best;
  const delta = best !== undefined ? r.time - best : null;
  let i = 0;
  const rew = (content: (Node | string)[], cls = '') => h('span', { class: 'r ' + cls, style: { animationDelay: `${0.25 + i++ * 0.09}s` } }, ...content);
  const rewards: HTMLElement[] = [];
  rewards.push(rew([`+${rw.xp} XP`, rw.firstRunBonus ? h('span', { class: 'tag new' }, '×2') : '']));
  rewards.push(rew([icon('coin'), `+${rw.coins}`]));
  if (rw.keys) rewards.push(rew([icon('key'), `+${rw.keys}`]));
  for (const c of rw.cases) rewards.push(rew([icon('case'), app.caseName(c)]));
  for (const it of rw.items) rewards.push(rew([rarityBadge(it.def.rarity, false), it.def.name], `r${it.def.rarity}`));

  const xpNeed = xpForLevel(s.level);
  const xpBar = bar(0);
  setTimeout(() => {
    (xpBar.firstChild as HTMLElement).style.width = `${(s.xp / xpNeed) * 100}%`;
  }, 400);
  if (rw.levelUps.length) setTimeout(() => sfx.levelUp(), 700);
  if (rw.cases.length || rw.items.length || rw.keys) setTimeout(() => sfx.reward(), 450);

  const splits = h('div', { class: 'splits' });
  r.splits.forEach((t, k) => {
    const b = prev?.splits?.[k];
    const d = b !== undefined ? t - b : null;
    splits.append(h('span', { class: 'dim' }, k === r.splits.length - 1 ? 'Finish' : `Stage ${k + 1}`), h('span', null, fmtTime(t)), h('span', { class: `d ${d === null ? '' : d <= 0 ? 'ahead' : 'behind'}` }, d === null ? '' : fmtDelta(d)));
  });

  const next = app.nextMap(r.map.id);
  const canOpen = s.keys > 0 && Object.values(s.cases).some((n) => n > 0);
  const medalName = ['', 'Bronze', 'Silver', 'Gold'][rw.medal];
  const toNext = r.map.medals && rw.medal < 3 ? [r.map.medals.bronze, r.map.medals.silver, r.map.medals.gold][rw.medal] : null;

  return h(
    'div',
    { class: 'results' },
    h(
      'div',
      { class: 'scroll' },
      rw.medal ? h('div', { class: `medal m${rw.medal}`, html: svgIcon('star') }) : null,
      h('div', { class: 'eyebrow' }, `${r.map.name}${medalName ? ' · ' + medalName : ''}${rw.newStars ? ' · new' : ''}`),
      (() => {
        const t = fmtTime(r.time);
        const dot = t.lastIndexOf('.');
        return h('div', { class: 'time' }, t.slice(0, dot), h('span', { class: 'cs' }, t.slice(dot)));
      })(),
      h(
        'div',
        { class: 'pb' },
        rw.pb && delta !== null
          ? h('span', null, 'New best ', h('span', { style: { color: 'var(--ahead)' } }, fmtDelta(delta)))
          : best === undefined
            ? h('span', null, 'First finish on this map')
            : h('span', { class: 'dim' }, `Best ${fmtTime(best)} `, h('span', { style: { color: delta! <= 0 ? 'var(--ahead)' : 'var(--behind)' } }, fmtDelta(delta!))),
        r.assist ? h('span', { class: 'dim' }, `  ·  assist ${r.assist}%`) : null,
      ),
      toNext ? h('div', { class: 'center dim', style: { fontSize: '13px', marginTop: '6px' } }, `${['Bronze', 'Silver', 'Gold'][rw.medal]} at ${fmtTime(toNext)}  (${fmtDelta(r.time - toNext)})`) : null,
      app.custom ? h('div', { class: 'center' }, h('span', { class: 'tag' }, 'Custom physics: not recorded')) : null,
      h('div', { class: 'rew' }, rewards),
      h('div', { class: 'row', style: { gap: '10px', margin: '0 4px 8px' } }, h('b', { class: 'disp', style: { fontSize: '18px' } }, `Lv ${s.level}`), h('div', { class: 'grow' }, xpBar), h('span', { class: 'dim num', style: { fontSize: '12px' } }, `${s.xp}/${xpNeed}`)),
      [...rw.notes, ...rw.quests.map((q) => `Quest done: ${q}`), ...rw.feats.map((f) => `Feat: ${f}`)].map((n) => h('div', { class: 'center', style: { fontWeight: '700', fontSize: '14px', margin: '4px 0' } }, n)),
      rw.items.some((x) => x.def.rarity >= 3) ? h('div', { class: 'center disp', style: { color: RARITIES[4].color, fontSize: '20px' } }, 'A rare drop. Check your locker.') : null,
      s.settings.coach ? h('div', { class: 'coachnotes' }, h('div', { class: 'k' }, 'Coach'), coachNotes(r.coach, r.assist).map((n) => h('p', null, n))) : null,
      r.splits.length > 1 ? h('details', { style: { margin: '8px 4px' } }, h('summary', { class: 'dim', style: { fontWeight: '700' } }, 'Splits'), splits) : null,
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn', style: { flex: '0 0 56px' }, 'aria-label': 'Home', onclick: () => app.toMenuFromResults('ride'), }, icon('home')),
      canOpen
        ? h('button', { class: 'btn alt', onclick: () => app.toMenuFromResults('cases') }, 'Open case')
        : next
          ? h('button', { class: 'btn', onclick: () => app.playFromResults(next) }, 'Next map')
          : null,
      h('button', { class: 'btn primary big', style: { flex: '1.4' }, onclick: () => app.retry() }, 'Retry'),
    ),
  );
}
