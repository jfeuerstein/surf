// Cases tab: the case on the showcase stage, open (key in, latches, lid, roulette, reveal), buy,
// make keys from Wax, and the odds (shown, with the pity rules).
import { CASES, FINISHES, HOLDABLES, ITEM, ItemDef, RARITIES, TYPE_NAMES, casePool, itemTrait } from '../meta/items';
import { PITY_HARD, PITY_START, PullResult, effectiveTopRate, rouletteStrip, tsunamiChance } from '../meta/gacha';
import { CASE_COIN_PRICE, buyCase, openCase, waxKey } from '../meta/progress';
import { KEY_WAX_COST } from '../meta/gacha';
import { OwnedItem } from '../meta/state';
import { Rng } from '../sim/rng';
import { sfx } from '../audio/sfx';
import type { App } from './app';
import { h, haptic, modal, toast } from './dom';
import { defCard, fullName, icon, itemArt, mysteryCard, rarityBadge, traitTag, wearBar } from './widgets';
import { caseThumb } from '../render/thumbs';

let selected = CASES[0].id;

export function casesScreen(app: App, body: HTMLElement) {
  const s = app.save;
  // pick a case the player owns, if any
  if (!(s.cases[selected] > 0)) selected = CASES.find((c) => (s.cases[c.id] ?? 0) > 0)?.id ?? selected;
  const def = CASES.find((c) => c.id === selected)!;
  const color = parseInt(def.color.slice(1), 16);
  app.view.showcase.lift = 0.5;
  app.view.showcase.setTint(color, 0.4);
  app.view.showcase.want('case:' + selected, () => app.view.showcase.showCase(color));

  const have = s.cases[selected] ?? 0;
  const canOpen = have > 0 && s.keys > 0;
  const pad = h('div', { class: 'showcase-pad', style: { height: '34vh' } });
  body.append(pad);

  const openBtn = h('button', { class: 'btn primary big wide', disabled: !canOpen, onclick: () => void doOpen(app, selected) }, have > 0 ? (s.keys > 0 ? 'Open' : 'Need a key') : 'No cases');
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
      null,
      h('div', { class: 'world-h' }, h('b', null, 'Your cases')),
      CASES.map((c) =>
        h(
          'button',
          {
            class: `case-card${c.id === selected ? ' on' : ''}`,
            onclick: () => {
              selected = c.id;
              sfx.tap();
              app.refresh();
            },
          },
          caseIcon(c.color, s.cases[c.id] ?? 0),
          h('div', { class: 'grow' }, h('b', null, c.name), h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '2px' } }, `Drops on ${['Shallows', 'Undertow', 'Stormfront'][c.world]} maps`)),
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
      h('div', { style: { margin: '12px 0 6px' } }, rarityBadge(4), h('span', { class: 'dim', style: { fontSize: '12px', marginLeft: '6px' } }, `Any of ${HOLDABLES.length} holdables in ${FINISHES.length} finishes`)),
      h('div', { class: 'grid' }, HOLDABLES.map(([model], i) => {
        const [fin, seed] = GOLDEN_SHOWCASE[i % GOLDEN_SHOWCASE.length];
        const d = ITEM.get(`h_${model}_${fin}`);
        return d ? defCard(d, seed) : null;
      })),
      h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '8px' } }, 'The pattern number sets the rare looks: a Red Tide, Bluewater or Black Pearl on Tidal Glass, a 99% Sunset Fade, a Blue Gem on Salt Fired.'),
    ),
  );
}

/** The case's studio shot with the count tab. */
function caseIcon(color: string, n: number): HTMLElement {
  const img = h('img', { alt: '', draggable: 'false', style: { opacity: '0', transition: 'opacity 0.25s' } }) as HTMLImageElement;
  void caseThumb(parseInt(color.slice(1), 16)).then((u) => {
    if (!u) return;
    img.onload = () => (img.style.opacity = '1');
    img.src = u;
  });
  return h('div', { class: 'case-ic' }, img, n > 0 ? h('span', { class: 'n' }, String(n)) : null);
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
      h('div', { class: 'odds card', style: { margin: '6px 0' } }, RARITIES.map((r, i) => [h('i', { class: `rshape ${r.shape} r${i}` }), h('span', { class: `rname r${i}` }, r.name), h('span', { class: 'num' }, `${r.weight.toFixed(2)}%`)])),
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
  try {
    await app.view.showcase.openCase(() => {
      sfx.unlock();
      if (s.settings.haptics) haptic();
    });
  } finally {
    veil.remove(); // a veil left behind would block every touch, the thumb zone included
  }
  app.view.showcase.key = '';
  roulette(app, caseId, res.result, res.item, [...res.quests.map((q) => `Quest done: ${q}`), ...res.feats.map((f) => `Feat: ${f}`)]);
}

export function roulette(app: App, caseId: string, result: PullResult, item: OwnedItem, notes: string[] = []) {
  const s = app.save;
  const rng = new Rng((Date.now() ^ item.uid * 2654435761) >>> 0 || 7);
  const STOP = 38;
  const strip: ItemDef[] = rouletteStrip(rng, caseId, result.def, 44, STOP);
  const rare = result.def.rarity >= 2;
  // a vertical reel of real tiles; Golden shows as a mystery tile, like the case's own contents
  const PITCH = 130; // tile height 120 + gap 10
  const tiles = strip.map((d) => (d.rarity === 4 ? mysteryCard() : defCard(d)));
  const track = h('div', { class: 'reel-strip' }, tiles);
  const tease = h('div', { class: 'tease' });
  const reel = h('div', { class: 'reel' }, tease, track, h('div', { class: 'reel-mark' }));
  let skip = false;
  const ov = h(
    'div',
    { class: 'opening', onclick: () => (skip = true) },
    h('div', { class: 'cap' }, app.caseName(caseId)),
    reel,
    h('div', { class: 'cap', style: { marginTop: '16px', fontSize: '13px' } }, 'Tap to skip'),
  );
  app.root.append(ov);
  const wh = reel.clientHeight || 380;
  // land somewhere inside the winning tile, never exactly on its centre
  const jitter = (rng.next() - 0.5) * 70;
  const target = STOP * PITCH + 60 - wh / 2 + jitter;
  const over = 10; // overshoot, px
  const dur = rare ? 5600 : 3400;
  const settle = 260;
  const rc = RARITIES[result.def.rarity].color;
  const t0 = performance.now();
  let lastIdx = -1;
  const step = () => {
    const el = performance.now() - t0;
    const t = Math.min(1, el / dur);
    // quintic ease-out to just past the mark, then a short settle back onto it
    let y = (target + over) * (1 - Math.pow(1 - t, 5));
    if (el > dur) {
      const k = Math.min(1, (el - dur) / settle);
      y = target + over * (1 - (1 - Math.pow(1 - k, 3)));
    }
    if (skip) y = target;
    track.style.transform = `translate3d(0,${(-y).toFixed(1)}px,0)`;
    const idx = Math.floor((y + wh / 2) / PITCH);
    if (idx !== lastIdx && !skip) {
      lastIdx = idx;
      sfx.tick(1 + (1 - t) * 0.3);
      if (s.settings.haptics && t > 0.7) haptic();
    }
    // the light behind the window: white while it spins, the rarity colour only in the last
    // 300 ms and only for Barrel and up (docs/ART.md "Reveal beats")
    const left = dur - el;
    tease.style.opacity = String(Math.min(1, el / 400) * 0.9);
    if (rare && left < 300) {
      tease.style.setProperty('--tc', `${rc}cc`);
    }
    if (el < dur + settle && !skip) requestAnimationFrame(step);
    else {
      reel.classList.add('landed');
      tiles[STOP].classList.add('win');
      if (result.def.rarity === 4) tiles[STOP].replaceWith(defCard(result.def));
      setTimeout(() => {
        ov.remove();
        reveal(app, item, result, notes, caseId);
      }, skip ? 0 : rare ? 700 : 380);
    }
  };
  requestAnimationFrame(step);
}

/** Golden tiles in the contents list: one per model, each in a showcase finish and pattern
 *  (seeds picked for their traits: Red Tide, Fade 99%, Blue Gem, Bluewater). */
const GOLDEN_SHOWCASE: [string, number][] = [['glass', 9], ['fade', 145], ['salt', 330], ['storm', 41], ['gilt', 7], ['glass', 157], ['abyss', 12], ['pearl', 3], ['ember', 5]];

export function reveal(app: App, item: OwnedItem, result: PullResult, notes: string[] = [], caseId?: string) {
  const s = app.save;
  const d = ITEM.get(item.def)!;
  sfx.reveal(d.rarity);
  if (s.settings.haptics) haptic();
  if (itemTrait(d, item.seed)?.gem) setTimeout(() => sfx.reveal(4), 520); // a second sting for a rare pattern
  const canAgain = caseId && (s.cases[caseId] ?? 0) > 0 && s.keys > 0;
  let close = () => {};
  const equip = h('button', {
    class: 'btn primary wide big',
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
    { class: `reveal r${d.rarity} ${itemTrait(d, item.seed)?.gem ? 'gem' : ''}` },
    d.rarity >= 3 ? h('div', { class: 'rays' }) : null,
    h('div', { class: 'glow' }, h('div', { class: `item r${d.rarity}` }, h('i', { class: `rshape rs ${RARITIES[d.rarity].shape}` }), itemArt(d, item), h('div', { class: 'nm' }, d.name))),
    h('div', { class: 'rn' }, h('i', { class: `rshape ${RARITIES[d.rarity].shape}` }), RARITIES[d.rarity].name, result.pity ? ' · pity' : ''),
    h('div', { class: 'nm' }, fullName(d)),
    h('div', { class: 'fin' }, TYPE_NAMES[d.type].replace(/s$/, '').replace(/ & helmets$/, '')),
    d.wears ? wearBar(item.wear, item.seed) : null,
    traitTag(d, item.seed) ? h('div', { style: { marginTop: '8px' } }, traitTag(d, item.seed)) : null,
    itemTrait(d, item.seed)?.gem ? h('div', { class: 'gemnote' }, 'Rare pattern') : null,
    notes.map((n) => h('div', { style: { fontWeight: '700', fontSize: '14px', marginTop: '6px' } }, n)),
    h('div', { class: 'col', style: { marginTop: '18px', gap: '12px' } }, equip, h('div', { class: 'row' }, canAgain ? h('button', { class: 'btn alt grow', onclick: () => { close(); app.refresh(); setTimeout(() => void doOpen(app, caseId!), 50); } }, 'Open another') : null, h('button', { class: 'btn grow', onclick: () => { close(); app.refresh(); } }, 'Done'))),
  );
  close = modal(content, { cls: 'center', onClose: () => app.refresh() });
}
