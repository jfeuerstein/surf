// Locker: everything you own on the showcase stage. Drag to turn it; holdables play their inspect
// clips here (tap Inspect, or double-tap the stage). Equip, melt to Wax, trade up.
import { ITEM, ItemType, RARITIES, Rarity, TYPE_NAMES, wearName } from '../meta/items';
import { tradeUpCount, WAX_VALUE } from '../meta/gacha';
import { doTradeUp, melt } from '../meta/progress';
import { OwnedItem } from '../meta/state';
import { sfx } from '../audio/sfx';
import type { App } from './app';
import { fmtTime, h, toast } from './dom';
import { reveal } from './cases';
import { icon, itemArt, itemCard, loadoutOf, rarityBadge, seedShift } from './widgets';

const FILTERS: (ItemType | 'all')[] = ['all', 'holdable', 'board', 'suit', 'trail', 'speedo', 'title', 'banner', 'sticker'];
let filter: ItemType | 'all' = 'all';
let selUid: number | null = null;
let trade: number[] | null = null;

export function lockerScreen(app: App, body: HTMLElement) {
  const s = app.save;
  const sc = app.view.showcase;
  sc.lift = 0.42;
  sc.setTint(0x1d2450, 0x2fd3c6);
  const sel = selUid !== null ? s.items.find((i) => i.uid === selUid) ?? null : null;
  const d = sel ? ITEM.get(sel.def)! : null;
  const lo = loadoutOf(s);

  // stage
  let canInspect = false;
  const key = (d ? `item:${sel!.uid}` : 'rider') + JSON.stringify(lo);
  if (!d || (!d.board && !d.holdable && !d.suit && !d.sticker)) sc.want(key, () => sc.showRider(lo));
  else if (d.board) sc.want(key, () => sc.showBoard(d.board!.shape, { ...d.board!.pattern, seed: sel!.seed, wear: sel!.wear }, lo.sticker));
  else if (d.sticker) sc.want(key, () => sc.showBoard(lo.boardShape, lo.pattern, d.sticker!));
  else if (d.holdable) {
    sc.want(key, () => sc.showHoldable(d.holdable!.model, seedShift(d.holdable!.finish, sel!.seed)));
    canInspect = true;
  } else if (d.suit) sc.want(key, () => sc.showRider({ ...lo, suit: d.suit! }));
  if (!d && lo.holdable) canInspect = true;

  const doInspect = (rare: boolean) => {
    if (sc.inspect(rare) > 0) sfx.inspect();
  };
  const pad = h('div', { class: 'showcase-pad', ondblclick: () => doInspect(Math.random() < 0.15) });
  if (canInspect)
    pad.append(h('div', { class: 'acts' }, h('button', { class: 'btn small', onclick: () => doInspect(false) }, icon('hand'), 'Inspect'), h('button', { class: 'btn small gold', onclick: () => doInspect(true) }, 'Rare')));
  body.append(pad);

  // selected item
  if (sel && d) {
    sel.fresh = false;
    app.commit();
    const eq = s.equipped[d.type] === sel.uid;
    const starter = d.series === '';
    const lockedOut = eq || starter;
    body.append(
      h(
        'div',
        { class: 'card' },
        h('div', { class: 'row sp' }, h('div', { class: 'grow' }, rarityBadge(d.rarity), h('div', { class: 'h1', style: { margin: '2px 0' } }, d.name), h('div', { class: 'dim' }, TYPE_NAMES[d.type].replace(/s$/, ''), starter ? ' · starter kit' : '')), h('button', { class: 'btn small ghost', onclick: () => { selUid = null; app.refresh(); }, html: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>' })),
        !d.board && !d.holdable && !d.suit ? h('div', { class: `item r${d.rarity}`, style: { width: '140px', margin: '10px auto', aspectRatio: '1' } }, itemArt(d, sel)) : null,
        d.wears ? h('div', { class: 'kv', style: { marginTop: '10px' } }, h('span', null, 'Wear'), h('span', null, `${wearName(sel.wear)} · ${sel.wear.toFixed(4)}`), h('span', null, 'Pattern'), h('span', null, `#${sel.seed}`)) : null,
        sel.odo ? h('div', { class: 'kv', style: { marginTop: '6px' } }, h('span', null, 'Runs on this board'), h('span', null, String(sel.odo.runs)), h('span', null, 'Distance'), h('span', null, `${(sel.odo.dist * 0.0000254).toFixed(1)} km`), h('span', null, 'Top speed'), h('span', null, `${Math.round(sel.odo.topSpeed)} u/s`), sel.odo.best ? [h('span', null, 'Fastest finish'), h('span', null, fmtTime(sel.odo.best))] : null) : null,
        d.type === 'trail' ? h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '6px' } }, 'Trails show behind your board while you ride.') : null,
        h(
          'div',
          { class: 'row', style: { marginTop: '12px' } },
          eq
            ? h('button', { class: 'btn grow', disabled: true }, 'Equipped')
            : h('button', {
                class: 'btn primary grow',
                onclick: () => {
                  s.equipped[d.type] = sel.uid;
                  app.commit();
                  sfx.tap();
                  toast(`Equipped ${d.name}`);
                  app.refresh();
                },
              }, 'Equip'),
          lockedOut
            ? null
            : h('button', {
                class: 'btn',
                onclick: (ev: Event) => {
                  const b = ev.currentTarget as HTMLButtonElement;
                  if (b.dataset.armed !== '1') {
                    b.dataset.armed = '1';
                    b.textContent = `Melt? +${WAX_VALUE[d.rarity]}`;
                    b.classList.add('pink');
                    return;
                  }
                  const v = melt(s, sel.uid);
                  if (v) {
                    sfx.reward();
                    toast(`Melted into ${v} Wax`);
                    selUid = null;
                    app.commit();
                    app.refresh();
                  }
                },
              }, icon('wax'), `Melt`),
        ),
      ),
    );
  }

  // filters and trade-up
  const counts = new Map<string, number>();
  for (const it of s.items) {
    const t = ITEM.get(it.def)!.type;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  body.append(
    h(
      'div',
      { class: 'row sp', style: { margin: '4px 2px 8px' } },
      h('div', null, h('b', null, `${s.items.length} items`), h('span', { class: 'dim', style: { marginLeft: '8px' } }, icon('wax'), ` ${s.wax} Wax`)),
      h('button', { class: `btn small ${trade ? 'gold' : ''}`, onclick: () => { trade = trade ? null : []; sfx.tap(); app.refresh(); } }, trade ? 'Cancel trade-up' : 'Trade up'),
    ),
    h(
      'div',
      { class: 'chips' },
      FILTERS.filter((f) => f === 'all' || counts.get(f)).map((f) =>
        h('button', { class: `chip ${filter === f ? 'on' : ''}`, onclick: () => { filter = f; app.refresh(); } }, f === 'all' ? 'All' : TYPE_NAMES[f]),
      ),
    ),
  );

  if (trade) {
    const r0 = trade.length ? (ITEM.get(s.items.find((i) => i.uid === trade![0])!.def)!.rarity as Rarity) : null;
    const need = r0 !== null ? tradeUpCount(r0) : 10;
    body.append(
      h(
        'div',
        { class: 'card', style: { borderColor: 'var(--gold)' } },
        h('div', { class: 'row sp' }, h('div', null, h('b', null, r0 === null ? 'Pick items of one rarity' : `${trade.length}/${need} ${RARITIES[r0].name}`), h('div', { class: 'dim', style: { fontSize: '12px' } }, r0 === null ? '10 of a rarity (5 Tsunami) become one of the next rarity up.' : `→ one ${RARITIES[r0 + 1].name} item`)),
          h('button', {
            class: 'btn gold small',
            disabled: r0 === null || trade.length !== need,
            onclick: () => {
              const res = doTradeUp(s, trade!, Date.now());
              if (!res) return;
              trade = null;
              app.commit();
              reveal(app, res.item, res.result, ['Trade-up complete']);
            },
          }, 'Trade up')),
      ),
    );
  }

  // grid
  const eqSet = new Set(Object.values(s.equipped).filter((x): x is number => x !== null));
  const list = s.items
    .filter((it) => filter === 'all' || ITEM.get(it.def)!.type === filter)
    .sort((a, b) => {
      const da = ITEM.get(a.def)!, db = ITEM.get(b.def)!;
      return Number(eqSet.has(b.uid)) - Number(eqSet.has(a.uid)) || db.rarity - da.rarity || b.got - a.got;
    });
  const tradeR = trade && trade.length ? ITEM.get(s.items.find((i) => i.uid === trade![0])!.def)!.rarity : null;
  body.append(
    h(
      'div',
      { class: 'grid' },
      list.map((it: OwnedItem) => {
        const dd = ITEM.get(it.def)!;
        const tradeable = !eqSet.has(it.uid) && dd.series !== '' && dd.rarity < 4 && (tradeR === null || dd.rarity === tradeR);
        const card = itemCard(it, {
          equipped: eqSet.has(it.uid),
          selected: trade ? trade.includes(it.uid) : it.uid === selUid,
          onClick: () => {
            sfx.tap();
            if (trade) {
              if (!tradeable && !trade.includes(it.uid)) {
                toast(eqSet.has(it.uid) ? 'Unequip it first' : dd.series === '' ? 'Starter items stay with you' : dd.rarity === 4 ? 'Golden is the top' : 'Pick items of the same rarity');
                return;
              }
              const i = trade.indexOf(it.uid);
              if (i >= 0) trade.splice(i, 1);
              else if (trade.length < tradeUpCount(dd.rarity as Rarity)) trade.push(it.uid);
              app.refresh();
              return;
            }
            selUid = it.uid;
            app.refresh();
            const b = app.root.querySelector('.body');
            if (b) b.scrollTop = 0;
          },
        });
        if (trade && !tradeable && !trade.includes(it.uid)) card.style.opacity = '0.35';
        return card;
      }),
    ),
  );
}
