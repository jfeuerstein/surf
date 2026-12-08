// Shared UI pieces: item art (3D studio shots for objects, SVG for effects), rarity badges, icons,
// names, the wear bar, and the loadout the renderer needs from the save.
import { finishTrait, FinishTrait, ITEM, ItemDef, itemTrait, RARITIES, WEAR_BANDS, wearName } from '../meta/items';
import { OwnedItem, SaveData } from '../meta/state';
import { Loadout } from '../render/rider';
import { FinishSpec, STICKER_GLYPHS, SUIT_DEFAULT, stickerPale } from '../render/skins';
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

/** Sticker glyph index (save data) to its game-icons glyph (shared with the 3D sticker). */
export const STICKER_ICONS: IconName[] = STICKER_GLYPHS;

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
  else if (d.sticker) wrap.appendChild(svgEl(stickerSvg(d.sticker.glyph, d.sticker.color, d.sticker.finish, d.sticker.cut)));
  void it;
  return wrap;
}

export function itemCard(it: OwnedItem, opts: { equipped?: boolean; selected?: boolean; onClick?: () => void; compact?: boolean; count?: number } = {}): HTMLElement {
  const d = ITEM.get(it.def)!;
  const starter = d.series === '';
  const tr = itemTrait(d, it.seed);
  const sub = starter ? 'Starter' : tr ? `${tr.label} · ${wearName(it.wear)}` : d.wears ? `${wearName(it.wear)} · #${it.seed}` : RARITIES[d.rarity].name;
  return h(
    'button',
    { class: `item r${d.rarity} ${tr?.gem ? 'gem' : ''} ${opts.equipped ? 'eq' : ''} ${opts.selected ? 'sel' : ''}`, onclick: opts.onClick },
    h('i', { class: `rshape rs ${RARITIES[d.rarity].shape}` }),
    itemArt(d, it),
    h('div', { class: 'nm' }, d.name),
    h('div', { class: 'sub' }, sub),
    it.fresh ? h('span', { class: 'badge tag new' }, 'New') : null,
    opts.equipped ? h('span', { class: 'eqm', html: svgIcon('check') }) : opts.count && opts.count > 1 ? h('span', { class: 'cnt' }, `×${opts.count}`) : null,
  );
}

/** A catalogue tile. With a seed, wear-and-pattern items show that pattern (and its trait). */
export function defCard(d: ItemDef, seed?: number): HTMLElement {
  const it = seed !== undefined ? ({ uid: '', def: d.id, seed, wear: 0.02 } as unknown as OwnedItem) : undefined;
  const tr = seed !== undefined ? itemTrait(d, seed) : null;
  return h('div', { class: `item r${d.rarity} ${tr?.gem ? 'gem' : ''}` }, h('i', { class: `rshape rs ${RARITIES[d.rarity].shape}` }), itemArt(d, it), h('div', { class: 'nm' }, d.name), h('div', { class: 'sub' }, tr ? tr.label : RARITIES[d.rarity].name));
}

/** The seed-set trait of a holdable as a tag ("Phase 3", "Fade 97%", "Blue Gem 74%"), or null. */
export function traitTag(d: ItemDef, seed: number): HTMLElement | null {
  const tr = itemTrait(d, seed);
  return tr ? h('span', { class: `trait-tag ${tr.gem ? 'gem' : ''}` }, tr.gem ? h('span', { html: svgIcon('star') }) : null, tr.label) : null;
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
  const L: number[][] = [], R: number[][] = [], pts: number[][] = [], nrm: number[][] = [], wid: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = at(t), q = at(Math.min(1, t + 0.01)), o = at(Math.max(0, t - 0.01));
    let dx = q[0] - o[0], dy = q[1] - o[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    let w = 7.5 * (1 - t) + 0.6;
    if (style === 9) w *= 0.7 + 0.45 * jit(i, 3); // ink: a ragged brush edge
    L.push([p[0] - dy * w, p[1] + dx * w]);
    R.push([p[0] + dy * w, p[1] - dx * w]);
    pts.push(p);
    nrm.push([-dy, dx]);
    wid.push(w);
  }
  const f1 = (v: number) => v.toFixed(1);
  const poly = (from: number, to: number) => {
    const a = L.slice(from, to + 1), b = R.slice(from, to + 1).reverse();
    return 'M' + [...a, ...b].map((p) => p.map(f1).join(' ')).join('L') + 'Z';
  };
  const line = (ps: number[][]) => 'M' + ps.map((p) => p.map(f1).join(' ')).join('L');
  const off = (i: number, k: number) => [pts[i][0] + nrm[i][0] * k, pts[i][1] + nrm[i][1] * k];
  const id = 'tg' + ((c1n * 31 + c2n * 7 + style) >>> 0).toString(36);
  const stops = style === 2 ? [['0', '#ff5a5a'], ['0.25', '#ffd35a'], ['0.5', '#5ae08a'], ['0.75', '#5ac8ff'], ['1', '#b05aff']] : [['0', c1], ['1', c2]];
  let defs = `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="74" y1="30" x2="8" y2="90">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  let ribbon = '';
  if (style === 1) for (let i = 0; i < N; i += 4) ribbon += `<path d="${poly(i, i + 2)}" fill="url(#${id})"/>`;
  else if (style === 3)
    for (let i = 2; i <= N; i += 3) {
      const p = pts[i];
      const r = 3.2 * (1 - i / N) + 0.8;
      ribbon += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${f1(r)}" fill="url(#${id})"/>`;
    }
  else if (style === 4) {
    // helix: two strands twisting round the line, the back one dimmer
    const A: number[][] = [], B: number[][] = [];
    for (let i = 0; i <= N; i++) {
      const s = Math.sin((i / N) * Math.PI * 4.5) * wid[i] * 0.85;
      A.push(off(i, s));
      B.push(off(i, -s));
    }
    ribbon = `<path d="${poly(0, N)}" fill="url(#${id})" opacity="0.18"/><path d="${line(B)}" fill="none" stroke="${c2}" stroke-width="2.6" stroke-linecap="round"/><path d="${line(A)}" fill="none" stroke="${c1}" stroke-width="3" stroke-linecap="round"/><path d="${line(A.slice(0, 10))}" fill="none" stroke="#fff" stroke-width="1" opacity="0.6" stroke-linecap="round"/>`;
  } else if (style === 5) {
    // lightning: a jagged bolt with a fork, glow under a white-hot core
    const Z: number[][] = [];
    for (let i = 0; i <= N; i += 2) Z.push(off(i, (i % 4 ? 1 : -1) * wid[i] * (0.4 + 0.6 * jit(i, 5))));
    const F: number[][] = [Z[5]];
    for (let j = 1; j <= 4; j++) F.push([Z[5][0] - j * 4.2 + jit(j, 7) * 3, Z[5][1] + j * 2.4 - (j % 2) * 3]);
    const bolt = line(Z), fork = line(F);
    ribbon = `<path d="${bolt}" fill="none" stroke="${c2}" stroke-width="7" opacity="0.35" stroke-linejoin="round" stroke-linecap="round"/><path d="${fork}" fill="none" stroke="${c2}" stroke-width="4.5" opacity="0.3" stroke-linejoin="round" stroke-linecap="round"/><path d="${bolt}" fill="none" stroke="${c1}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/><path d="${fork}" fill="none" stroke="${c1}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><path d="${bolt}" fill="none" stroke="#fff" stroke-width="1.1" stroke-linejoin="round"/>`;
  } else if (style === 6) {
    // bubbles: rings with a glint, bigger near the board
    for (let i = 1; i <= N; i += 2) {
      const p = off(i, (jit(i, 1) - 0.5) * 2 * wid[i]);
      const r = (3.6 * (1 - i / N) + 1) * (0.6 + 0.6 * jit(i, 2));
      ribbon += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${f1(r)}" fill="${c1}" fill-opacity="0.22" stroke="${i < N / 2 ? c1 : c2}" stroke-width="1.2"/><circle cx="${f1(p[0] - r * 0.35)}" cy="${f1(p[1] - r * 0.35)}" r="${f1(r * 0.28)}" fill="#fff" opacity="0.85"/>`;
    }
  } else if (style === 7) {
    // comet: a hot head at the board fading to a tail of four-point sparkles
    const fid = id + 'f';
    defs += `<linearGradient id="${fid}" gradientUnits="userSpaceOnUse" x1="74" y1="30" x2="8" y2="90"><stop offset="0" stop-color="${c1}"/><stop offset="0.55" stop-color="${c2}" stop-opacity="0.7"/><stop offset="1" stop-color="${c2}" stop-opacity="0"/></linearGradient>`;
    const core = L.slice(0, 15).map((_, i) => off(i, wid[i] * 0.35)).concat(L.slice(0, 15).map((_, i) => off(14 - i, -wid[14 - i] * 0.35)));
    ribbon = `<path d="${poly(0, N)}" fill="url(#${fid})"/><path d="M${core.map((p) => p.map(f1).join(' ')).join('L')}Z" fill="#fff" opacity="0.75"/>`;
    for (const i of [9, 14, 18, 22, 26]) {
      const p = off(i, (jit(i, 4) - 0.5) * 3 * wid[i] + 3);
      const r = 3.4 * (1 - i / N) + 1.4;
      ribbon += `<path d="${star4(p[0], p[1], r)}" fill="${i < 16 ? '#fff' : c1}"/>`;
    }
  } else if (style === 8) {
    // crest: a wave-coloured ribbon breaking into curling foam along its outer edge
    ribbon = `<path d="${poly(0, N)}" fill="url(#${id})"/>`;
    for (let i = 1; i < N - 4; i += 3) {
      const r = wid[i] * 0.55;
      const p = L[i];
      const q = off(i, wid[i] - r * 0.75);
      ribbon += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${f1(r)}" fill="#fbf8f0"/><circle cx="${f1((p[0] + q[0]) / 2)}" cy="${f1((p[1] + q[1]) / 2)}" r="${f1(r * 0.48)}" fill="${c1}"/>`;
    }
  } else if (style === 9) {
    // ink brush: a ragged stroke with dry-brush streaks
    ribbon = `<path d="${poly(0, N)}" fill="${c1}"/>`;
    for (const [k, dash] of [[0.5, '9 3 4 5'], [-0.3, '5 4 12 3'], [0.05, '14 6']] as [number, string][]) {
      const S = pts.map((_, i) => off(i, k * wid[i]));
      ribbon += `<path d="${line(S)}" fill="none" stroke="${c2}" stroke-width="1.1" stroke-dasharray="${dash}" opacity="0.9"/>`;
    }
    for (const i of [21, 24, 27]) {
      const p = off(i, (jit(i, 8) - 0.5) * 9);
      ribbon += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${f1(0.8 + jit(i, 9))}" fill="${c1}"/>`;
    }
  } else ribbon = `<path d="${poly(0, N)}" fill="url(#${id})"/><path d="${poly(0, 9)}" fill="#fff" opacity="0.35"/>`;
  const shadow = ribbon
    .replace(/fill="#fff" opacity="0\.35"/g, 'fill="none"')
    .replace(/(fill|stroke)="(?!none)[^"]*"/g, '$1="#000"');
  // the stock board: a cream longboard with an ink outline and stringer, nose to the upper right
  const board = `<g transform="translate(80 24) rotate(-38)"><path d="M-17 0C-17-4.6-9-5.6 0-5.6S17-3.6 19 0C17 3.6 9 5.6 0 5.6S-17 4.6-17 0Z" fill="#efe7d6" stroke="#0e141b" stroke-width="1.6"/><path d="M-16 0H18" stroke="#0e141b" stroke-width="1" opacity="0.5"/></g>`;
  return `<svg class="a-svg" viewBox="0 0 100 100"><defs>${defs}</defs><g transform="translate(1.5 2.5)" opacity="0.3">${shadow}</g>${ribbon}${board}</svg>`;
}

/** A stable 0..1 jitter for art (not the sim). */
function jit(i: number, k: number): number {
  return (((i * 9301 + k * 49297 + 233) % 233280) + 233280) % 233280 / 233280;
}
function star4(x: number, y: number, r: number): string {
  const f = (v: number) => v.toFixed(1);
  return `M${f(x)} ${f(y - r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + r)}Q${f(x)} ${f(y)} ${f(x - r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - r)}Z`;
}
function mixHex(a: number, b: number, k: number): string {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) * (1 - k) + ch(b, s) * k);
  return hex((m(16) << 16) | (m(8) << 8) | m(0));
}

/** A vinyl sticker as it sits on the deck. Disc stickers: white border, coloured disc, a glyph.
 *  Die-cut stickers: the glyph itself on a thick white border. Holo foil shimmers through a
 *  rainbow tinted to the sticker's colour; gold foil is a burnished gradient with an embossed glyph. */
export function stickerSvg(glyph: number, color: number, finish = 0, cut = false): string {
  const name = STICKER_ICONS[glyph] ?? 'g_wave';
  const [w, body] = ICON_DATA[name];
  const id = `st${glyph}_${finish}_${(color >>> 0).toString(36)}${cut ? 'c' : ''}`;
  let defs = '';
  let ink = hex(color);
  if (finish === 1) {
    const rainbow = [0xff8fd0, 0x8fe6ff, 0xc8ff8f, 0xffe68f, 0xc48fff, 0xff8fd0];
    defs = `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1" spreadMethod="reflect">${rainbow.map((c, i) => `<stop offset="${(i / 5).toFixed(2)}" stop-color="${mixHex(color, c, 0.55)}"/>`).join('')}<animateTransform attributeName="gradientTransform" type="translate" values="-0.6 0;0.6 0;-0.6 0" dur="5s" repeatCount="indefinite"/></linearGradient>`;
    ink = `url(#${id})`;
  } else if (finish === 2) {
    defs = `<linearGradient id="${id}" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#fff4c8"/><stop offset="0.3" stop-color="#e7c35a"/><stop offset="0.55" stop-color="#9c6a1a"/><stop offset="0.75" stop-color="#f3d77e"/><stop offset="1" stop-color="#7d5212"/></linearGradient>`;
    ink = `url(#${id})`;
  }
  const svg = (inner: string) => `<svg class="a-svg" viewBox="0 0 100 100"><defs>${defs}</defs>${inner}</svg>`;
  if (cut) {
    const k = 72 / w, sw = (9 / k).toFixed(0);
    const g = (x: number, y: number, attrs: string) => `<g transform="translate(${x} ${y}) scale(${k.toFixed(4)})" ${attrs}>${body}</g>`;
    const glint = finish ? g(14, 14, `fill="#fff" opacity="0.25" style="mix-blend-mode:screen"`) : '';
    return svg(
      g(16.5, 17.5, `fill="#000" stroke="#000" stroke-width="${sw}" stroke-linejoin="round" opacity="0.3"`) +
        g(14, 14, `fill="#fbf8f0" stroke="#fbf8f0" stroke-width="${sw}" stroke-linejoin="round"`) +
        g(14, 14, `fill="${ink}"`) +
        (!finish && stickerPale(color) ? g(14, 14, `fill="none" stroke="#0e141b" stroke-opacity="0.55" stroke-width="${(1.4 / k).toFixed(0)}"`) : '') +
        (finish === 2 ? g(14, 14.8, `fill="none" stroke="#5a3a0a" stroke-width="${(1.2 / k).toFixed(0)}" opacity="0.5"`) : glint),
    );
  }
  const k = 50 / w;
  const pale = !finish && stickerPale(color);
  const glyphFill = finish === 2 ? '#5a3a0a' : pale ? '#0e141b' : '#fbf8f0';
  return svg(
    `<circle cx="52" cy="54" r="40" fill="#000" opacity="0.3"/><circle cx="50" cy="50" r="40" fill="#fbf8f0"/><circle cx="50" cy="50" r="34" fill="${ink}"/>` +
      (finish === 2 ? `<circle cx="50" cy="50" r="30.5" fill="none" stroke="#fff4c8" stroke-width="1.2" opacity="0.7"/>` : '') +
      `<g transform="translate(26.5 26.5) scale(${k})" fill="${pale ? '#fff' : '#0e141b'}" opacity="${finish === 2 ? 0 : pale ? 0.5 : 0.28}">${body}</g>` +
      (finish === 2 ? `<g transform="translate(25 25.8) scale(${k})" fill="#fff4c8" opacity="0.8">${body}</g>` : '') +
      `<g transform="translate(25 25) scale(${k})" fill="${glyphFill}">${body}</g>`,
  );
}

export type BannerSpec = { a: string; b: string; style: number; anim?: boolean };
const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
/** Seigaiha: rows of overlapping fan scales, in the banner's colour. */
function seigaiha(a: string): string {
  const scale = (x: number, y: number) => `<g transform="translate(${x} ${y})"><circle r="19.5" fill="${a}" stroke="#fff" stroke-opacity="0.45" stroke-width="1.4"/><circle r="14.5" fill="none" stroke="#fff" stroke-opacity="0.4" stroke-width="1.4"/><circle r="9.5" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="1.4"/><circle r="4.5" fill="none" stroke="#fff" stroke-opacity="0.3" stroke-width="1.4"/></g>`;
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20">${scale(20, 0)}${scale(0, 10)}${scale(40, 10)}${scale(20, 20)}${scale(0, 30)}${scale(40, 30)}</svg>`);
}
/** A retro sun: a disc cut by widening bands, scaled to the banner's height. */
function retroSun(top: string, bottom: string, cutCol: string): string {
  const bands = [0, 1, 2, 3, 4].map((i) => `<rect x="0" y="${62 + i * 8}" width="100" height="${1.6 + i * 0.9}" fill="${cutCol}"/>`).join('');
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><circle cx="50" cy="66" r="34" fill="url(#s)"/>${bands}</svg>`);
}
/** Weather-chart isobars round a low, as wobbly closed lines. */
function isobars(): string {
  let paths = '';
  for (let k = 1; k <= 7; k++) {
    const r = k * 15;
    let d = '';
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI * 2;
      const rr = r * (1 + 0.13 * Math.sin(3 * t + k * 0.7) + 0.07 * Math.sin(5 * t - k));
      d += `${i ? 'L' : 'M'}${(140 + Math.cos(t) * rr * 1.5).toFixed(1)} ${(50 + Math.sin(t) * rr).toFixed(1)}`;
    }
    paths += `<path d="${d}Z" fill="none" stroke="#fff" stroke-opacity="${(0.42 - k * 0.03).toFixed(2)}" stroke-width="${k % 3 === 0 ? 1.6 : 0.9}"/>`;
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice">${paths}<text x="134" y="56" font-family="Arial Black,Arial" font-weight="900" font-size="16" fill="#fff" fill-opacity="0.55">L</text></svg>`);
}
function palm(flip: boolean, col: string): string {
  const [w, body] = ICON_DATA.g_palm;
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${w}"><g fill="${col}"${flip ? ` transform="translate(${w} 0) scale(-1 1)"` : ''}>${body}</g></svg>`);
}
function plankton(): string {
  let dots = '';
  for (let i = 0; i < 34; i++) {
    const x = jit(i, 11) * 120, y = jit(i, 12) * 60, r = 0.5 + jit(i, 13) * 1.7;
    dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(r * 2.6).toFixed(1)}" fill="#46e6ff" opacity="0.12"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="#c8fdff" opacity="${(0.45 + jit(i, 14) * 0.5).toFixed(2)}"/>`;
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60">${dots}</svg>`);
}
function zigzag(): string {
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><path d="M-2 8L10 3L18 12L30 6L40 14L52 7L66 12" fill="none" stroke="#fff36b" stroke-opacity="0.5" stroke-width="1.3" stroke-linejoin="bevel"/><path d="M-2 24L8 21L20 28L28 20L42 27L50 22L66 26" fill="none" stroke="#9fd8ff" stroke-opacity="0.35" stroke-width="1" stroke-linejoin="bevel"/></svg>`);
}
function bigBolt(): string {
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 100"><path d="M36 0L12 52H28L18 100L50 38H32L44 0Z" fill="#fff36b"/><path d="M36 0L12 52H28L18 100" fill="none" stroke="#fff" stroke-width="2" opacity="0.7"/></svg>`);
}
const BANNER_PATS: ((b: BannerSpec) => string)[] = [
  () => '',
  () => `repeating-linear-gradient(90deg, #fff1 0 6px, transparent 6px 12px),`,
  () => `radial-gradient(circle at 80% 30%, #fff4, transparent 40%),`,
  () => `repeating-linear-gradient(0deg, #fff2 0 1px, transparent 1px 8px), repeating-linear-gradient(90deg, #fff2 0 1px, transparent 1px 8px),`,
  () => `radial-gradient(circle at 50% 110%, #ffd35a 0 20%, transparent 21%),`,
  () => `radial-gradient(ellipse at 30% 80%, #fff3, transparent 50%),`,
  () => `linear-gradient(115deg, transparent 45%, #fff8 46% 50%, transparent 51%),`,
  // 7 seigaiha
  (b) => `linear-gradient(165deg, transparent 25%, ${b.b}d0 95%), ${seigaiha(b.a)} 0 0/40px 20px,`,
  // 8 halftone sunset
  (b) => `radial-gradient(circle, ${b.b}66 0.9px, transparent 1.4px) 0 0/5px 5px, ${retroSun('#fff6d6', '#ffd35a', b.b)} right 6% bottom -30% / auto 120% no-repeat,`,
  // 9 isobars
  () => `${isobars()} center/cover no-repeat,`,
  // 10 night palms: two silhouettes before a banded sun
  (b) => `${palm(false, '#12061f')} left -4% bottom -14% / auto 112% no-repeat, ${palm(true, '#12061f')} right -8% bottom -10% / auto 80% no-repeat, ${retroSun('#ffe27a', '#ff5fa8', b.b)} left 58% bottom -24% / auto 110% no-repeat,`,
  // 11 plankton
  () => `${plankton()} 0 0/120px 60px, radial-gradient(ellipse at 20% 120%, #46e6ff40, transparent 60%),`,
  // 12 static front: crackling lines and one bolt
  () => `${bigBolt()} 78% 40% / auto 120% no-repeat, ${zigzag()} 0 0/64px 32px,`,
];
export function bannerBg(b: BannerSpec): string {
  return `${BANNER_PATS[b.style]?.(b) ?? ''} linear-gradient(135deg, ${b.a}, ${b.b})`;
}
/** A banner as a miniature profile header: the banner behind an avatar and two name lines. */
function bannerMini(b: BannerSpec): HTMLElement {
  return h('div', { class: `a-banner ${b.anim ? 'banim' : ''}`, style: { background: bannerBg(b) } }, h('i', { class: 'av' }), h('span', { class: 'l1' }), h('span', { class: 'l2' }));
}

/** Split-flap cells for the `flap` speedometer: four digit tiles, blanks for leading zeros. */
export function flapCells(n: number): string {
  return String(Math.max(0, Math.min(9999, n))).padStart(4, ' ').split('').map((c) => `<i>${c === ' ' ? '&nbsp;' : c}</i>`).join('');
}
/** A speedometer as the real HUD widget, frozen at a number. */
function speedoMini(sp: { style: string; color: string }): HTMLElement {
  const el = h('div', { class: `speed mini ${sp.style}` });
  el.style.setProperty('--sc', sp.color);
  el.style.setProperty('--k', String(1840 / 3500));
  if (sp.style === 'needle' || sp.style === 'radar') el.insertAdjacentHTML('beforeend', dialSvg(sp.color, 1840 / 3500));
  el.append(sp.style === 'flap' ? h('b', { html: flapCells(1840) }) : h('b', null, '1840'), h('small', null, 'u/s'));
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

/** Pattern seed nudges a holdable finish's hue a little, so two of the same are rarely identical.
 *  On the trait finishes the seed instead sets the trait (phase colours, fade share, blue share),
 *  whose colours are exact: a Red Tide is always the same red. */
export function seedShift(f: FinishSpec, seed: number, wear?: number): FinishSpec {
  const shift = (c: number, k: number) => {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    const t = ((seed * 9301 + 49297 * k) % 233280) / 233280 - 0.5;
    const m = 1 + t * 0.16;
    const cl = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
    return (cl(r * m) << 16) | (cl(g * (2 - m)) << 8) | cl(b * m);
  };
  const tr: FinishTrait | null = finishTrait(f.kind, seed);
  const out: FinishSpec = { ...f, handle: shift(f.handle, 1), blade: tr ? f.blade : shift(f.blade, 2), seed, ...(wear !== undefined ? { wear } : {}) };
  if (tr?.blade !== undefined) out.blade = tr.blade;
  if (tr?.blade2 !== undefined) out.blade2 = tr.blade2;
  if (tr?.amt !== undefined) out.amt = tr.amt;
  return out;
}

export function speedoOf(s: SaveData): { style: string; color: string } {
  const it = s.items.find((i) => i.uid === s.equipped.speedo);
  return (it && ITEM.get(it.def)?.speedo) || { style: 'plain', color: '#ffffff' };
}
export function titleOf(s: SaveData): string {
  const it = s.items.find((i) => i.uid === s.equipped.title);
  return (it && ITEM.get(it.def)?.title) || '';
}
export function bannerOf(s: SaveData): BannerSpec {
  const it = s.items.find((i) => i.uid === s.equipped.banner);
  return (it && ITEM.get(it.def)?.banner) || { a: '#1f3b52', b: '#0e141b', style: 0 };
}
