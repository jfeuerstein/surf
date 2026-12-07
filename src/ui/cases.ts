// Cases tab: the case on the showcase stage, open (key in, latches, lid, roulette, reveal), buy,
// make keys from Wax, and the odds (shown, with the pity rules).
import { CASES, ITEM, ItemDef, RARITIES, casePool, wearName } from '../meta/items';
import { PITY_HARD, PITY_START, PullResult, effectiveTopRate, rouletteStrip, tsunamiChance } from '../meta/gacha';
import { CASE_COIN_PRICE, buyCase, openCase, waxKey } from '../meta/progress';
import { KEY_WAX_COST } from '../meta/gacha';
import { OwnedItem } from '../meta/state';
import { Rng } from '../sim/rng';
import { sfx } from '../audio/sfx';
import type { App } from './app';
import { h, haptic, modal, toast } from './dom';
import { defCard, icon, itemArt, rarityBadge } from './widgets';

let selected = CASES[0].id;

export function casesScreen(app: App, body: HTMLElement) {
  const s = app.save;
  // pick a case the player owns, if any
  if (!(s.cases[selected] > 0)) selected = CASES.find((c) => (s.cases[c.id] ?? 0) > 0)?.id ?? selected;
  const def = CASES.find((c) => c.id === selected)!;
  const color = parseInt(def.color.slice(1), 16);
  app.view.showcase.lift = 0.5;
  app.view.showcase.setTint(0x1b2a5a, color);
  app.view.showcase.want('case:' + selected, () => app.view.showcase.showCase(color));

  const have = s.cases[selected] ?? 0;
  const canOpen = have > 0 && s.keys > 0;
  const pad = h('div', { class: 'showcase-pad', style: { height: '34vh' } });
  body.append(pad);

  const openBtn = h('button', { class: 'btn pink big wide', disabled: !canOpen, onclick: () => void doOpen(app, selected) }, have > 0 ? (s.keys > 0 ? 'Open' : 'Need a key') : 'No cases');
  body.append(
    h(
      'div',
      { class: 'card' },
      h('div', { class: 'row sp' }, h('div', null, h('div', { class: 'h1', style: { margin: '0' } }, def.name), h('div', { class: 'dim' }, `You have ${have} · ${s.keys} key${s.keys === 1 ? '' : 's'}`)), h('button', { class: 'btn small', onclick: () => odds(app) }, 'Odds')),
      h('div', { style: { height: '10px' } }),
      openBtn,
      h(
        'div',
        { class: 'row', style: { marginTop: '8px' } },
        h('button', {
          class: 'btn small grow',
          disabled: s.coins < CASE_COIN_PRICE,
          onclick: () => {
            if (buyCase(s, selected)) {
              sfx.reward();
              app.commit();
              app.refresh();
            }
          },
        }, icon('coin'), `Buy · ${CASE_COIN_PRICE}`),
        h('button', {
          class: 'btn small grow',
          disabled: s.wax < KEY_WAX_COST,
          onclick: () => {
            if (waxKey(s)) {
              sfx.reward();
              toast('Wax pressed into a key');
              app.commit();
              app.refresh();
            }
          },
        }, icon('wax'), `Key · ${s.wax}/${KEY_WAX_COST}`),
      ),
    ),
  );

  // case picker
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Your cases'),
      CASES.map((c) =>
        h(
          'button',
          {
            class: 'case-card',
            style: { width: '100%', textAlign: 'left', marginBottom: '8px', borderColor: c.id === selected ? c.color : '' },
            onclick: () => {
              selected = c.id;
              sfx.tap();
              app.refresh();
            },
          },
          h('div', { class: 'case-ic', style: { background: `linear-gradient(180deg, ${c.color}, ${c.color}aa)` } }, (s.cases[c.id] ?? 0) > 0 ? h('span', { class: 'n' }, String(s.cases[c.id])) : null),
          h('div', { class: 'grow' }, h('div', { style: { fontWeight: '800' } }, c.name), h('div', { class: 'dim', style: { fontSize: '12px' } }, `Drops on ${['Shallows', 'Undertow', 'Stormfront'][c.world]} maps`)),
        ),
      ),
    ),
  );

  // contents
  const pool = casePool(selected);
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Contents'),
      [3, 2, 1, 0].map((r) => (pool[r].length ? [h('div', { style: { margin: '10px 0 6px' } }, rarityBadge(r)), h('div', { class: 'grid' }, pool[r].map((d) => defCard(d)))] : null)),
      h('div', { style: { margin: '12px 0 6px' } }, rarityBadge(4), h('span', { class: 'dim', style: { fontSize: '12px', marginLeft: '6px' } }, 'Any holdable, any finish')),
      h('div', { class: 'grid' }, pool[4].filter((_, i) => i % 5 === 0).map((d) => defCard(d))),
    ),
  );
}

function odds(app: App) {
  const p = app.save.pity;
  const left = Math.max(0, PITY_HARD - p.sinceTsunami);
  modal(
    h(
      'div',
      { class: 'col' },
      h('div', { class: 'grab' }),
      h('div', { class: 'h1' }, 'Odds'),
      h('div', { class: 'dim' }, 'Every case has the same odds. Everything is cosmetic: nothing changes how you ride.'),
      h('div', { class: 'odds card', style: { margin: '6px 0' } }, RARITIES.map((r, i) => [h('i', { class: `rshape ${r.shape} r${i}` }), h('span', { class: `r${i}`, style: { color: 'var(--rc)', fontWeight: '800' } }, r.name), h('span', { class: 'num', style: { fontWeight: '800' } }, `${r.weight.toFixed(2)}%`)])),
      h('div', null, `Tsunami-or-better gets more likely from pull ${PITY_START} without one (+5% a pull) and is certain by pull ${PITY_HARD}. Counting that, about ${(effectiveTopRate() * 100).toFixed(1)}% of all pulls are Tsunami or Golden.`),
      h('div', { class: 'kv card' }, h('span', null, 'Pulls since a Tsunami or Golden'), h('span', null, String(p.sinceTsunami)), h('span', null, 'Chance on your next pull'), h('span', null, `${(tsunamiChance(p) * 100).toFixed(2)}%`), h('span', null, 'Guaranteed within'), h('span', null, `${left} pull${left === 1 ? '' : 's'}`)),
      h('div', { class: 'dim', style: { fontSize: '13px' } }, 'Your third pull ever is Barrel or better. Wear (Mint to Weathered) and pattern seed (0–999) are rolled per item. Keys come from playing: medals, levels, quests, streaks and the Daily Wave. There is nothing to buy with money.'),
    ),
  );
}

async function doOpen(app: App, caseId: string) {
  const s = app.save;
  const res = openCase(s, caseId, Date.now());
  if (!res) return;
  app.commit(); // the result is saved before the show, so quitting mid-roll changes nothing
  sfx.tap();
  // 3D: key, latches, lid
  const veil = h('div', { class: 'screen', style: { pointerEvents: 'auto' } });
  app.root.append(veil);
  await app.view.showcase.openCase(() => {
    sfx.unlock();
    if (s.settings.haptics) haptic();
  });
  veil.remove();
  app.view.showcase.key = '';
  roulette(app, caseId, res.result, res.item, [...res.quests.map((q) => `Quest done: ${q}`), ...res.feats.map((f) => `Feat: ${f}`)]);
}

export function roulette(app: App, caseId: string, result: PullResult, item: OwnedItem, notes: string[] = []) {
  const s = app.save;
  const rng = new Rng((Date.now() ^ item.uid * 2654435761) >>> 0 || 7);
  const strip: ItemDef[] = rouletteStrip(rng, caseId, result.def);
  const stop = strip.indexOf(result.def, 30) >= 0 ? strip.lastIndexOf(result.def) : 38;
  const W = 118;
  const track = h('div', { class: 'strip' }, strip.map((d) => h('div', { class: `item r${d.rarity}` }, itemArt(d), h('div', { class: 'nm' }, d.name), h('div', { class: 'sub' }, RARITIES[d.rarity].name))));
  const wrap = h('div', { class: 'strip-wrap' }, track, h('div', { class: 'strip-mark' }));
  let skip = false;
  const skipBtn = h('button', { class: 'btn ghost', onclick: () => (skip = true) }, 'Skip');
  const ov = h('div', { class: 'opening' }, h('div', { class: 'center', style: { fontWeight: '900', letterSpacing: '2px', textTransform: 'uppercase', color: 'var(--dim)', marginBottom: '14px' } }, app.caseName(caseId)), wrap, h('div', { class: 'center', style: { marginTop: '18px' } }, skipBtn));
  app.root.append(ov);
  const ww = wrap.clientWidth || window.innerWidth;
  const jitter = (rng.next() - 0.5) * (W - 30);
  const target = stop * W + 55 - ww / 2 + jitter;
  const dur = 5200;
  const t0 = performance.now();
  let lastIdx = -1;
  const step = () => {
    const t = Math.min(1, (performance.now() - t0) / dur);
    const e = skip ? 1 : 1 - Math.pow(1 - t, 4);
    const x = target * e;
    track.style.transform = `translate3d(${-x}px,0,0)`;
    const idx = Math.floor((x + ww / 2) / W);
    if (idx !== lastIdx) {
      lastIdx = idx;
      sfx.tick(1 + (1 - t) * 0.3);
      if (s.settings.haptics && t > 0.7) haptic();
    }
    if (t < 1 && !skip) requestAnimationFrame(step);
    else setTimeout(() => {
      ov.remove();
      reveal(app, item, result, notes, caseId);
    }, skip ? 0 : 450);
  };
  requestAnimationFrame(step);
}

export function reveal(app: App, item: OwnedItem, result: PullResult, notes: string[] = [], caseId?: string) {
  const s = app.save;
  const d = ITEM.get(item.def)!;
  sfx.reveal(d.rarity);
  if (s.settings.haptics) haptic();
  const canAgain = caseId && (s.cases[caseId] ?? 0) > 0 && s.keys > 0;
  let close = () => {};
  const equip = h('button', {
    class: 'btn primary wide',
    onclick: () => {
      s.equipped[d.type] = item.uid;
      item.fresh = false;
      app.commit();
      sfx.tap();
      toast(`Equipped ${d.name}`);
      close();
      app.refresh();
    },
  }, 'Equip');
  const content = h(
    'div',
    { class: `reveal r${d.rarity}` },
    d.rarity >= 3 ? h('div', { class: 'rays' }) : null,
    h('div', { class: 'glow' }, h('div', { class: `item r${d.rarity}` }, itemArt(d, item), h('div', { class: 'nm' }, d.name))),
    h('div', { class: 'rn' }, RARITIES[d.rarity].name, result.pity ? ' · pity' : ''),
    h('div', { class: 'nm' }, d.name),
    d.wears ? h('div', { class: 'dim num' }, `${wearName(item.wear)} · wear ${item.wear.toFixed(4)} · pattern #${item.seed}`) : null,
    notes.map((n) => h('div', { style: { fontWeight: '700', fontSize: '14px', marginTop: '4px' } }, n)),
    h('div', { class: 'col', style: { marginTop: '16px' } }, equip, h('div', { class: 'row' }, canAgain ? h('button', { class: 'btn pink grow', onclick: () => { close(); app.refresh(); setTimeout(() => void doOpen(app, caseId!), 50); } }, 'Open another') : null, h('button', { class: 'btn grow', onclick: () => { close(); app.refresh(); } }, 'Done'))),
  );
  close = modal(content, { cls: 'center', onClose: () => app.refresh() });
}
