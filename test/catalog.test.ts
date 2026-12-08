// The loot catalogue: every item points at art that exists (pattern kinds, trail styles, sticker
// glyphs, banner styles, speedometer styles, holdable models), every case spans the rarities, and
// the seed traits on holdable finishes come out at the rates the UI promises.
import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { CASES, FINISHES, HOLDABLES, ITEMS, ITEM, casePool, finishTrait, traitRoll } from '../src/meta/items';
import { PATTERN_KINDS, STICKER_GLYPHS } from '../src/render/skins';
import { ICON_DATA } from '../src/ui/icons';

const TRAIL_STYLES = 10;
const BANNER_STYLES = 13;
const SPEEDOS = ['plain', 'lcd', 'neon', 'nixie', 'needle', 'radar', 'chrome', 'flap', 'tide'];

describe('catalogue', () => {
  it('has unique ids', () => {
    expect(ITEM.size).toBe(ITEMS.length);
  });

  it('every case has a deep pool across Foam, Reef, Barrel and Tsunami', () => {
    for (const c of CASES) {
      const pool = casePool(c.id);
      const counts = pool.slice(0, 4).map((p) => p.length);
      expect(counts.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(40);
      expect(counts[0]).toBeGreaterThanOrEqual(12);
      expect(counts[1]).toBeGreaterThanOrEqual(10);
      expect(counts[2]).toBeGreaterThanOrEqual(6);
      expect(counts[3]).toBeGreaterThanOrEqual(5);
      expect(pool[4].length).toBe(HOLDABLES.length * FINISHES.length);
    }
  });

  it('every item points at art that exists', () => {
    for (const d of ITEMS) {
      if (d.board) expect(d.board.pattern.kind, d.id).toBeLessThan(PATTERN_KINDS);
      if (d.suit?.print) expect(d.suit.print.kind, d.id).toBeLessThan(PATTERN_KINDS);
      if (d.trail) expect(Number.isInteger(d.trail.style) && d.trail.style >= 0 && d.trail.style < TRAIL_STYLES, d.id).toBe(true);
      if (d.sticker) expect(d.sticker.glyph, d.id).toBeLessThan(STICKER_GLYPHS.length);
      if (d.banner) expect(d.banner.style, d.id).toBeLessThan(BANNER_STYLES);
      if (d.speedo) expect(SPEEDOS, d.id).toContain(d.speedo.style);
    }
    for (const g of STICKER_GLYPHS) expect(ICON_DATA[g], g).toBeTruthy();
  });

  it('every holdable model has its GLB, inside the 600 kB budget', () => {
    for (const [model] of HOLDABLES) {
      const p = `public/models/holdables/${model}.glb`;
      expect(existsSync(p), p).toBe(true);
      expect(statSync(p).size, p).toBeLessThan(600 * 1024);
    }
  });

  it('the top rarities carry the effect finishes', () => {
    // each case's Tsunami boards include an animated deck (holo, glow or metal leaf)
    for (const c of CASES) {
      const fx = casePool(c.id)[3].filter((d) => d.board?.pattern.fx);
      expect(fx.length, c.id).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('holdable traits', () => {
  const seeds = Array.from({ length: 1000 }, (_, i) => i);

  it('the trait roll is a bijection on 0..999, so rates are exact per thousand', () => {
    expect(new Set(seeds.map(traitRoll)).size).toBe(1000);
  });

  it('Tidal Glass: 1% Red Tide, 1.2% Bluewater, 0.8% Black Pearl, phases share the rest', () => {
    const n: Record<string, number> = {};
    for (const s of seeds) {
      const t = finishTrait(6, s)!;
      n[t.label] = (n[t.label] ?? 0) + 1;
      expect(t.blade).toBeDefined();
      expect(t.blade2).toBeDefined();
    }
    expect(n['Red Tide']).toBe(10);
    expect(n['Bluewater']).toBe(12);
    expect(n['Black Pearl']).toBe(8);
    for (const p of [1, 2, 3, 4]) expect(n[`Phase ${p}`]).toBeGreaterThan(220);
  });

  it('Sunset Fade runs 80 to 100%, full fades (99%+) are under 2%', () => {
    const v = seeds.map((s) => finishTrait(7, s)!);
    const amts = v.map((t) => t.amt!);
    expect(Math.min(...amts)).toBeGreaterThanOrEqual(0.8);
    expect(Math.max(...amts)).toBeLessThanOrEqual(1);
    const gems = v.filter((t) => t.gem).length;
    expect(gems).toBeGreaterThan(5);
    expect(gems).toBeLessThan(20);
    for (const t of v) expect(t.label).toMatch(/^Fade \d+%$/);
  });

  it('Salt Fired blue share runs 12 to 80%, Blue Gems (70%+) are rare, and more blue means a higher threshold', () => {
    const v = seeds.map((s) => ({ s, t: finishTrait(8, s)! }));
    const gems = v.filter((x) => x.t.gem).length;
    expect(gems).toBeGreaterThan(10);
    expect(gems).toBeLessThan(60);
    const pct = (l: string) => Number(/(\d+)%/.exec(l)![1]);
    const sorted = [...v].sort((a, b) => a.t.amt! - b.t.amt!);
    for (let i = 1; i < sorted.length; i++) expect(pct(sorted[i].t.label)).toBeGreaterThanOrEqual(pct(sorted[i - 1].t.label));
    expect(pct(sorted[0].t.label)).toBe(12);
    expect(pct(sorted[sorted.length - 1].t.label)).toBe(80);
  });

  it('other finishes have no trait', () => {
    for (const k of [1, 2, 3, 4, 5, 9]) expect(finishTrait(k, 123)).toBeNull();
  });
});
