// Shared UI pieces: item art (CSS/SVG, instant, no GPU), rarity badges, currency icons, the
// loadout the renderer needs from the save.
import { ITEM, ItemDef, RARITIES, wearName } from '../meta/items';
import { OwnedItem, SaveData } from '../meta/state';
import { Loadout } from '../render/rider';
import { SUIT_DEFAULT, STICKER_GLYPHS } from '../render/skins';
import { h } from './dom';

export const hex = (n: number) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);

export const ICONS = {
  coin: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#ffc933"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#c98a00" stroke-width="1.6"/><path d="M10 9h4M10 15h4M12 7v10" stroke="#8a5c00" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  key: `<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="4.2" fill="none" stroke="#2fd3c6" stroke-width="2.4"/><path d="M12 12h9M18 12v3M21 12v2" stroke="#2fd3c6" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  wax: `<svg viewBox="0 0 24 24"><path d="M5 9c0-2 2-4 7-4s7 2 7 4v6c0 2-2 4-7 4s-7-2-7-4z" fill="#ff9bd6"/><ellipse cx="12" cy="9" rx="7" ry="3.2" fill="#ffc6e8"/></svg>`,
  case: `<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="3" fill="#ff4fd8"/><rect x="3" y="7" width="18" height="5" rx="2" fill="#ff8be6"/><rect x="10.5" y="10" width="3" height="4" rx="1" fill="#fff"/><path d="M9 7V5h6v2" stroke="#ff8be6" stroke-width="2" fill="none"/></svg>`,
  ride: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17c4-1 6-4 8-8s5-5 10-5"/><path d="M3 21c5 0 9-2 12-6"/><path d="M14 4l3 3"/></svg>`,
  cases: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M3 12h18M10 12v3h4v-3M9 7V4h6v3"/></svg>`,
  locker: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3c-1 6-1 12 1 18M16 3c1 6 1 12-1 18"/><path d="M8 3c2.6-1 5.4-1 8 0M9 21c2 .8 4 .8 6 0"/></svg>`,
  season: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg>`,
  me: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="#fff"><rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/></svg>`,
  restart: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/></svg>`,
  cam: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`,
  hand: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11V5.5a1.5 1.5 0 0 1 3 0V11M10 10V4a1.5 1.5 0 0 1 3 0v6M13 10V5a1.5 1.5 0 0 1 3 0v7M16 11V8a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-2.5-4.5a1.5 1.5 0 0 1 2.5-1.6L7 14"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>`,
  flame: `<svg viewBox="0 0 24 24"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z" fill="#ff9b4a"/><path d="M12 12c1 2 3 3 3 5a3 3 0 0 1-6 0c0-1 .6-2 1.2-2.6.2 1 .8 1.4 1.3 1.4 0-1.6-.3-2.6.5-3.8z" fill="#ffd36b"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`,
  ghost: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 21V10a7 7 0 0 1 14 0v11l-2.5-2-2.3 2-2.2-2-2.2 2-2.3-2z"/><circle cx="9.5" cy="10" r="1" fill="currentColor"/><circle cx="14.5" cy="10" r="1" fill="currentColor"/></svg>`,
};

export function icon(name: keyof typeof ICONS, cls = 'ic'): HTMLElement {
  return h('span', { class: cls, html: ICONS[name] });
}

export function rarityBadge(r: number, label = true): HTMLElement {
  const R = RARITIES[r];
  return h('span', { class: `rname r${r}` }, h('i', { class: `rshape ${R.shape}` }), label ? R.name : null);
}


const HOLD_SVG: Record<string, (a: string, b: string) => string> = {
  flip_comb: (a, b) => `<svg viewBox="0 0 64 64" class="a-hold"><g transform="rotate(-35 32 32)"><rect x="27" y="30" width="10" height="28" rx="4" fill="${a}"/><circle cx="32" cy="34" r="2" fill="#0006"/><path d="M28 30 L28 8 Q32 2 36 8 L36 30z" fill="${b}"/><path d="M29 12h6M29 16h6M29 20h6M29 24h6" stroke="#0004" stroke-width="1.4"/></g></svg>`,
  hook_key: (a, b) => `<svg viewBox="0 0 64 64" class="a-hold"><g transform="rotate(-30 32 32)"><circle cx="32" cy="46" r="10" fill="none" stroke="${a}" stroke-width="6"/><path d="M32 36 V12 Q32 6 38 8 L40 12 L35 14 V36z" fill="${b}"/></g></svg>`,
  fin_folder: (a, b) => `<svg viewBox="0 0 64 64" class="a-hold"><g transform="rotate(-35 32 32)"><rect x="26" y="32" width="12" height="26" rx="5" fill="${a}"/><path d="M27 32 C 24 18 30 8 40 4 C 36 14 37 24 37 32z" fill="${b}"/></g></svg>`,
};

export function itemArt(d: ItemDef, it?: OwnedItem): HTMLElement {
  const wrap = h('div', { class: 'art' });
  if (d.board) {
    const p = d.board.pattern;
    const c1 = hex(p.c1), c2 = hex(p.c2), c3 = hex(p.c3);
    let bg = c1;
    switch (p.kind) {
      case 1: bg = `repeating-linear-gradient(0deg, ${c1} 0 8px, ${c2} 8px 14px, ${c3} 14px 16px)`; break;
      case 2: bg = `repeating-linear-gradient(135deg, ${c1} 0 7px, ${c2} 7px 12px), ${c1}`; break;
      case 3: bg = `radial-gradient(circle, ${c2} 2.5px, transparent 3px) 0 0/9px 9px, ${c1}`; break;
      case 4: bg = `radial-gradient(circle at 30% 30%, ${c2} 0 6px, transparent 7px) 0 0/16px 18px, radial-gradient(circle at 70% 60%, ${c3} 0 5px, transparent 6px) 0 0/14px 15px, ${c1}`; break;
      case 5: bg = `linear-gradient(180deg, ${c1}, ${c2} 60%, ${c3})`; break;
      case 6: bg = `radial-gradient(ellipse at 30% 20%, ${c2}, transparent 50%), radial-gradient(ellipse at 70% 70%, ${c3}, transparent 45%), ${c1}`; break;
      case 7: bg = `radial-gradient(circle at 50% 0, transparent 6px, ${c2} 7px, ${c2} 9px, transparent 10px) 0 0/14px 10px, ${c1}`; break;
      case 8: bg = `conic-gradient(${c1} 25%, ${c2} 0 50%, ${c1} 0 75%, ${c2} 0) 0 0/12px 12px`; break;
      case 9: bg = `repeating-conic-gradient(from 0deg at 50% 70%, ${c1} 0 10deg, ${c2} 10deg 20deg), ${c3}`; break;
    }
    wrap.appendChild(h('div', { class: `a-board ${d.board.shape}`, style: { background: bg } }));
  } else if (d.trail) {
    const c1 = hex(d.trail.c1), c2 = hex(d.trail.c2);
    const bg = d.trail.style === 2 ? 'linear-gradient(90deg, transparent, #ff5a5a, #ffd35a, #5aff8a, #5ac8ff, #b05aff)' : d.trail.style === 1 ? `repeating-linear-gradient(90deg, transparent 0 4px, ${c1} 4px 12px), linear-gradient(90deg, transparent, ${c2}55)` : `linear-gradient(90deg, transparent, ${c2}, ${c1})`;
    wrap.appendChild(h('div', { class: 'a-trail', style: { background: bg, '--tc': c1 } as Record<string, string> }));
  } else if (d.suit) {
    const s = d.suit;
    const el = h('div', { class: 'a-suit', style: { background: `linear-gradient(180deg, ${hex(s.helmet)} 0 62%, ${hex(s.suit)} 62%)` } });
    el.style.setProperty('--visor', hex(s.visor));
    el.style.setProperty('--accent', hex(s.accent));
    wrap.appendChild(el);
  } else if (d.title) {
    wrap.appendChild(h('div', { class: 'a-title' }, `“${d.title}”`));
  } else if (d.banner) {
    const b = d.banner;
    const pat = ['', `repeating-linear-gradient(90deg, #fff1 0 6px, transparent 6px 12px),`, `radial-gradient(circle at 80% 30%, #fff4, transparent 40%),`, `repeating-linear-gradient(0deg, #fff2 0 1px, transparent 1px 8px), repeating-linear-gradient(90deg, #fff2 0 1px, transparent 1px 8px),`, `radial-gradient(circle at 50% 110%, #ffd35a 0 20%, transparent 21%),`, `radial-gradient(ellipse at 30% 80%, #fff3, transparent 50%),`, `linear-gradient(115deg, transparent 45%, #fff8 46% 50%, transparent 51%),`][b.style] ?? '';
    wrap.appendChild(h('div', { class: 'a-banner', style: { background: `${pat} linear-gradient(135deg, ${b.a}, ${b.b})` } }));
  } else if (d.speedo) {
    const el = h('div', { class: 'a-speedo', style: { color: d.speedo.color, textShadow: d.speedo.style === 'neon' || d.speedo.style === 'nixie' ? `0 0 10px ${d.speedo.color}` : 'none', fontFamily: d.speedo.style === 'lcd' ? 'ui-monospace, monospace' : '' } }, '1840');
    wrap.appendChild(el);
  } else if (d.sticker) {
    wrap.appendChild(h('div', { class: 'a-sticker', style: { filter: `drop-shadow(0 0 6px ${hex(d.sticker.color)})` } }, STICKER_GLYPHS[d.sticker.glyph] ?? '★'));
  } else if (d.holdable) {
    const f = d.holdable.finish;
    const svg = (HOLD_SVG[d.holdable.model] ?? HOLD_SVG.flip_comb)(hex(f.handle), hex(f.blade));
    wrap.innerHTML = svg;
  }
  void it;
  return wrap;
}

export function itemCard(it: OwnedItem, opts: { equipped?: boolean; selected?: boolean; onClick?: () => void; compact?: boolean } = {}): HTMLElement {
  const d = ITEM.get(it.def)!;
  const starter = d.series === '';
  const el = h(
    'button',
    { class: `item r${d.rarity} ${opts.equipped ? 'eq' : ''} ${opts.selected ? 'sel' : ''}`, onclick: opts.onClick },
    itemArt(d, it),
    h('div', { class: 'nm' }, d.name),
    h('div', { class: 'sub' }, starter ? 'Starter' : d.wears ? `${wearName(it.wear)} · #${it.seed}` : RARITIES[d.rarity].name),
    it.fresh ? h('span', { class: 'badge tag new' }, 'NEW') : null,
    opts.equipped ? h('span', { class: 'eqm' }, '✓') : null,
  );
  return el;
}

export function defCard(d: ItemDef): HTMLElement {
  return h('div', { class: `item r${d.rarity}` }, itemArt(d), h('div', { class: 'nm' }, d.name), h('div', { class: 'sub' }, RARITIES[d.rarity].name));
}

export function bar(frac: number, cls = ''): HTMLElement {
  return h('div', { class: 'bar ' + cls }, h('i', { style: { width: `${Math.max(0, Math.min(1, frac)) * 100}%` } }));
}

export function starsEl(n: number): HTMLElement {
  return h('span', { class: 'stars' }, [1, 2, 3].map((i) => h('i', { class: `star ${i <= n ? 'on m' + n : ''}` })));
}

/** What the renderer needs from the save's equipped items. */
export function loadoutOf(s: SaveData): Loadout {
  const get = (t: keyof SaveData['equipped']) => {
    const it = s.items.find((i) => i.uid === s.equipped[t]);
    return it ? { it, d: ITEM.get(it.def)! } : null;
  };
  const b = get('board');
  const tr = get('trail');
  const su = get('suit');
  const ho = get('holdable');
  const st = get('sticker');
  return {
    boardShape: b?.d.board?.shape ?? 'classic',
    pattern: b?.d.board ? { ...b.d.board.pattern, seed: b.it.seed, wear: b.it.wear } : { kind: 0, c1: 0xe9dcc3, c2: 0xe9dcc3, c3: 0xe9dcc3, scale: 1, seed: 0, wear: 0 },
    suit: su?.d.suit ?? SUIT_DEFAULT,
    trail: tr?.d.trail ?? { c1: 0xffffff, c2: 0x9fe8ff, style: 0, width: 0.3 },
    holdable: ho?.d.holdable ? { model: ho.d.holdable.model, finish: seedShift(ho.d.holdable.finish, ho.it.seed) } : null,
    sticker: st?.d.sticker ?? null,
  };
}

/** Pattern seed nudges a holdable finish's hue a little, so two of the same are rarely identical. */
export function seedShift<T extends { handle: number; blade: number }>(f: T, seed: number): T {
  const shift = (c: number, k: number) => {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    const t = ((seed * 9301 + 49297 * k) % 233280) / 233280 - 0.5;
    const m = 1 + t * 0.16;
    const cl = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
    return (cl(r * m) << 16) | (cl(g * (2 - m)) << 8) | cl(b * m);
  };
  return { ...f, handle: shift(f.handle, 1), blade: shift(f.blade, 2) };
}

export function speedoOf(s: SaveData): { style: string; color: string } {
  const it = s.items.find((i) => i.uid === s.equipped.speedo);
  return (it && ITEM.get(it.def)?.speedo) || { style: 'plain', color: '#ffffff' };
}
export function titleOf(s: SaveData): string {
  const it = s.items.find((i) => i.uid === s.equipped.title);
  return (it && ITEM.get(it.def)?.title) || '';
}
export function bannerOf(s: SaveData): { a: string; b: string; style: number } {
  const it = s.items.find((i) => i.uid === s.equipped.banner);
  return (it && ITEM.get(it.def)?.banner) || { a: '#16324a', b: '#0b1a2a', style: 0 };
}
