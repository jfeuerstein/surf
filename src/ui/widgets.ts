// Shared UI pieces: item art (3D studio shots for objects, SVG for effects), rarity badges, icons,
// names, the wear bar, and the loadout the renderer needs from the save.
import { ITEM, ItemDef, RARITIES, WEAR_BANDS, wearName } from '../meta/items';
import { OwnedItem, SaveData } from '../meta/state';
import { Loadout } from '../render/rider';
import { SUIT_DEFAULT } from '../render/skins';
import { boardThumb, holdableThumb, suitThumb } from '../render/thumbs';
import { h } from './dom';
import { ICON_DATA, IconName } from './icons';

export const hex = (n: number) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);

/** Inline SVG markup for an icon (Phosphor fill or game-icons; see scripts/ui-icons.mjs). */
export function svgIcon(name: IconName, extra = ''): string {
  const [w, body] = ICON_DATA[name];
  return `<svg viewBox="0 0 ${w} ${w}" fill="currentColor" aria-hidden="true"${extra}>${body}</svg>`;
}

/** Name-indexed markup, for places that build buttons from strings. */
export const ICONS = new Proxy({} as Record<IconName, string>, { get: (_t, k: string) => svgIcon(k as IconName) });

export function icon(name: IconName, cls = 'ic'): HTMLElement {
  return h('span', { class: `${cls} i-${name}`, html: svgIcon(name) });
}

/** Sticker glyph index (save data) to its game-icons glyph. */
export const STICKER_ICONS: IconName[] = ['g_wave', 'g_sun', 'g_bolt', 'g_eye', 'g_cloud', 'g_trident'];

const SHAPE_NAMES: Record<string, string> = { classic: 'Longboard', pin: 'Pin', fish: 'Fish' };
/** CS-style full name: `Pin | Kelp Forest (Mint)`, `★ Flip Comb | Tidepool (Clean)`. */
export function fullName(d: ItemDef, it?: OwnedItem): string {
  let n = d.name;
  if (d.board) n = `${SHAPE_NAMES[d.board.shape] ?? d.board.shape} | ${d.name}`;
  if (d.holdable && d.rarity === 4) n = `★ ${d.name}`;
  if (d.wears && it) n += ` (${wearName(it.wear)})`;
  return n;
}

/** Five wear bands with a marker at the exact float, and the pattern seed. */
export function wearBar(wear: number, seed: number): HTMLElement {
  const idx = WEAR_BANDS.findIndex((b) => wear < b.max);
  const bands = h('div', { class: 'bands' }, WEAR_BANDS.map((_, i) => h('i', { class: i === idx ? 'on' : '' })));
  bands.append(h('span', { class: 'mk', style: { left: `${Math.min(100, wear * 100)}%` } }));
  return h('div', { class: 'wear' }, bands, h('div', { class: 'lbl' }, h('span', null, `${WEAR_BANDS[idx].name} · ${wear.toFixed(4)}`), h('span', null, `Pattern #${seed}`)));
}

export function rarityBadge(r: number, label = true): HTMLElement {
  const R = RARITIES[r];
  return h('span', { class: `rname r${r}` }, h('i', { class: `rshape ${R.shape}` }), label ? R.name : null);
}


/** A 3D product shot that fades in when the thumbnail renderer has it. */
function shot(wrap: HTMLElement, p: Promise<string | null>, cls: string) {
  const img = h('img', { class: `a-3d ${cls}`, alt: '', draggable: 'false' }) as HTMLImageElement;
  wrap.classList.add('loading');
  wrap.appendChild(img);
  void p.then((url) => {
    if (!url) return;
    img.onload = () => wrap.classList.remove('loading');
    img.src = url;
  });
}

export function itemArt(d: ItemDef, it?: OwnedItem): HTMLElement {
  const wrap = h('div', { class: 'art' });
  if (d.board) {
    shot(wrap, boardThumb(d.board.shape, { ...d.board.pattern, seed: it?.seed ?? 0, wear: it?.wear ?? 0.04 }), 'board');
    return wrap;
  }
  if (d.holdable) {
    shot(wrap, holdableThumb(d.holdable.model, it ? seedShift(d.holdable.finish, it.seed, it.wear) : d.holdable.finish), 'hold');
    return wrap;
  }
  if (d.suit) {
    shot(wrap, suitThumb(d.suit), 'suit');
    return wrap;
  }
  if (d.trail) wrap.appendChild(svgEl(trailSvg(d.trail.c1, d.trail.c2, d.trail.style)));
  else if (d.title) wrap.appendChild(h('div', { class: 'a-title' }, h('span', { class: 'who' }, 'Rider'), h('span', { class: 'plate' }, d.title)));
  else if (d.banner) wrap.appendChild(bannerMini(d.banner));
  else if (d.speedo) wrap.appendChild(speedoMini(d.speedo));
  else if (d.sticker) wrap.appendChild(svgEl(stickerSvg(d.sticker.glyph, d.sticker.color)));
  void it;
  return wrap;
}

export function itemCard(it: OwnedItem, opts: { equipped?: boolean; selected?: boolean; onClick?: () => void; compact?: boolean; count?: number } = {}): HTMLElement {
  const d = ITEM.get(it.def)!;
  const starter = d.series === '';
  const sub = starter ? 'Starter' : d.wears ? `${wearName(it.wear)} · #${it.seed}` : RARITIES[d.rarity].name;
  return h(
    'button',
    { class: `item r${d.rarity} ${opts.equipped ? 'eq' : ''} ${opts.selected ? 'sel' : ''}`, onclick: opts.onClick },
    h('i', { class: `rshape rs ${RARITIES[d.rarity].shape}` }),
    itemArt(d, it),
    h('div', { class: 'nm' }, d.name),
    h('div', { class: 'sub' }, sub),
    it.fresh ? h('span', { class: 'badge tag new' }, 'New') : null,
    opts.equipped ? h('span', { class: 'eqm', html: svgIcon('check') }) : opts.count && opts.count > 1 ? h('span', { class: 'cnt' }, `×${opts.count}`) : null,
  );
}

export function defCard(d: ItemDef): HTMLElement {
  return h('div', { class: `item r${d.rarity}` }, h('i', { class: `rshape rs ${RARITIES[d.rarity].shape}` }), itemArt(d), h('div', { class: 'nm' }, d.name), h('div', { class: 'sub' }, RARITIES[d.rarity].name));
}

/** The Golden mystery tile the reel shows instead of a real holdable. */
export function mysteryCard(): HTMLElement {
  return h('div', { class: 'item r4 mystery' }, h('i', { class: 'rshape rs star' }), h('div', { class: 'art' }, '★ ?'), h('div', { class: 'nm' }, 'Rare special'), h('div', { class: 'sub' }, 'Golden'));
}

function svgEl(markup: string): Element {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild!;
}

/** A trail drawn as itself: its ribbon curving off a stock board, in the trail's colours and style. */
export function trailSvg(c1n: number, c2n: number, style: number): string {
  const c1 = hex(c1n), c2 = hex(c2n);
  // centreline: a cubic from the board's tail (upper right) sweeping down and left
  const P = [[74, 30], [52, 40], [44, 70], [8, 90]];
  const at = (t: number) => {
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1].map((j) => k[0] * P[0][j] + k[1] * P[1][j] + k[2] * P[2][j] + k[3] * P[3][j]);
  };
  const N = 28;
  const L: number[][] = [], R: number[][] = [], pts: number[][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = at(t), q = at(Math.min(1, t + 0.01)), o = at(Math.max(0, t - 0.01));
    let dx = q[0] - o[0], dy = q[1] - o[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const w = 7.5 * (1 - t) + 0.6;
    L.push([p[0] - dy * w, p[1] + dx * w]);
    R.push([p[0] + dy * w, p[1] - dx * w]);
    pts.push(p);
  }
  const poly = (from: number, to: number) => {
    const a = L.slice(from, to + 1), b = R.slice(from, to + 1).reverse();
    return 'M' + [...a, ...b].map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z';
  };
  const id = 'tg' + ((c1n * 31 + c2n * 7 + style) >>> 0).toString(36);
  const stops = style === 2 ? [['0', '#ff5a5a'], ['0.25', '#ffd35a'], ['0.5', '#5ae08a'], ['0.75', '#5ac8ff'], ['1', '#b05aff']] : [['0', c1], ['1', c2]];
  const grad = `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="74" y1="30" x2="8" y2="90">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  let ribbon = '';
  if (style === 1) for (let i = 0; i < N; i += 4) ribbon += `<path d="${poly(i, i + 2)}" fill="url(#${id})"/>`;
  else if (style === 3)
    for (let i = 2; i <= N; i += 3) {
      const p = pts[i];
      const r = 3.2 * (1 - i / N) + 0.8;
      ribbon += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${r.toFixed(1)}" fill="url(#${id})"/>`;
    }
  else ribbon = `<path d="${poly(0, N)}" fill="url(#${id})"/><path d="${poly(0, 9)}" fill="#fff" opacity="0.35"/>`;
  const shadow = ribbon.replace(/url\(#\w+\)/g, '#000').replace(/fill="#fff" opacity="0.35"/g, 'fill="none"');
  // the stock board: a cream longboard with an ink outline and stringer, nose to the upper right
  const board = `<g transform="translate(80 24) rotate(-38)"><path d="M-17 0C-17-4.6-9-5.6 0-5.6S17-3.6 19 0C17 3.6 9 5.6 0 5.6S-17 4.6-17 0Z" fill="#efe7d6" stroke="#0e141b" stroke-width="1.6"/><path d="M-16 0H18" stroke="#0e141b" stroke-width="1" opacity="0.5"/></g>`;
  return `<svg class="a-svg" viewBox="0 0 100 100"><defs>${grad}</defs><g transform="translate(1.5 2.5)" opacity="0.3">${shadow}</g>${ribbon}${board}</svg>`;
}

/** A die-cut vinyl sticker: white border, coloured disc, a game-icons glyph, a hard shadow. */
export function stickerSvg(glyph: number, color: number): string {
  const name = STICKER_ICONS[glyph] ?? 'g_wave';
  const [w, body] = ICON_DATA[name];
  const k = 50 / w;
  return `<svg class="a-svg" viewBox="0 0 100 100"><circle cx="52" cy="54" r="40" fill="#000" opacity="0.3"/><circle cx="50" cy="50" r="40" fill="#fbf8f0"/><circle cx="50" cy="50" r="34" fill="${hex(color)}"/><g transform="translate(26.5 26.5) scale(${k})" fill="#0e141b" opacity="0.28">${body}</g><g transform="translate(25 25) scale(${k})" fill="#fbf8f0">${body}</g></svg>`;
}

const BANNER_PATS = ['', `repeating-linear-gradient(90deg, #fff1 0 6px, transparent 6px 12px),`, `radial-gradient(circle at 80% 30%, #fff4, transparent 40%),`, `repeating-linear-gradient(0deg, #fff2 0 1px, transparent 1px 8px), repeating-linear-gradient(90deg, #fff2 0 1px, transparent 1px 8px),`, `radial-gradient(circle at 50% 110%, #ffd35a 0 20%, transparent 21%),`, `radial-gradient(ellipse at 30% 80%, #fff3, transparent 50%),`, `linear-gradient(115deg, transparent 45%, #fff8 46% 50%, transparent 51%),`];
export function bannerBg(b: { a: string; b: string; style: number }): string {
  return `${BANNER_PATS[b.style] ?? ''} linear-gradient(135deg, ${b.a}, ${b.b})`;
}
/** A banner as a miniature profile header: the banner behind an avatar and two name lines. */
function bannerMini(b: { a: string; b: string; style: number }): HTMLElement {
  return h('div', { class: 'a-banner', style: { background: bannerBg(b) } }, h('i', { class: 'av' }), h('span', { class: 'l1' }), h('span', { class: 'l2' }));
}

/** A speedometer as the real HUD widget, frozen at a number. */
function speedoMini(sp: { style: string; color: string }): HTMLElement {
  const el = h('div', { class: `speed mini ${sp.style}` });
  el.style.setProperty('--sc', sp.color);
  if (sp.style === 'needle' || sp.style === 'radar') el.insertAdjacentHTML('beforeend', dialSvg(sp.color, 1840 / 3500));
  el.append(h('b', null, '1840'), h('small', null, 'u/s'));
  return el;
}

/** Half-dial for needle and radar speedometers; k is 0..1 of full scale. */
export function dialSvg(color: string, k = 0): string {
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const a = Math.PI * (1 - i / 10);
    const r1 = 50, r2 = i % 5 === 0 ? 41 : 45;
    return `<line x1="${(65 + Math.cos(a) * r1).toFixed(1)}" y1="${(64 - Math.sin(a) * r1).toFixed(1)}" x2="${(65 + Math.cos(a) * r2).toFixed(1)}" y2="${(64 - Math.sin(a) * r2).toFixed(1)}"/>`;
  }).join('');
  return `<svg class="dial" viewBox="0 0 130 70"><path d="M8 64A57 57 0 0 1 122 64Z" fill="rgba(14,20,27,0.72)"/><g stroke="#fff" stroke-width="2.4" opacity="0.8">${ticks}</g><path d="M15 64A50 50 0 0 1 115 64" fill="none" stroke="${color}" stroke-width="5" stroke-dasharray="157" stroke-dashoffset="${(157 * (1 - k)).toFixed(1)}" class="arc"/><line x1="65" y1="64" x2="65" y2="20" stroke="${color}" stroke-width="3.5" stroke-linecap="round" class="ndl" style="transform-origin:65px 64px;transform:rotate(${(-90 + k * 180).toFixed(1)}deg)"/><circle cx="65" cy="64" r="5" fill="#0e141b" stroke="${color}" stroke-width="2"/></svg>`;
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
    holdable: ho?.d.holdable ? { model: ho.d.holdable.model, finish: seedShift(ho.d.holdable.finish, ho.it.seed, ho.it.wear) } : null,
    sticker: st?.d.sticker ?? null,
  };
}

/** Pattern seed nudges a holdable finish's hue a little, so two of the same are rarely identical. */
export function seedShift<T extends { handle: number; blade: number }>(f: T, seed: number, wear?: number): T {
  const shift = (c: number, k: number) => {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    const t = ((seed * 9301 + 49297 * k) % 233280) / 233280 - 0.5;
    const m = 1 + t * 0.16;
    const cl = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
    return (cl(r * m) << 16) | (cl(g * (2 - m)) << 8) | cl(b * m);
  };
  return { ...f, handle: shift(f.handle, 1), blade: shift(f.blade, 2), seed, ...(wear !== undefined ? { wear } : {}) };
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
  return (it && ITEM.get(it.def)?.banner) || { a: '#1f3b52', b: '#0e141b', style: 0 };
}
