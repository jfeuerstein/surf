// The named maps: every one generates, validates (the bot finishes without falling) and lands in
// its tier's time band. Bonus maps use custom parameters, so they are checked here too.
import { describe, expect, it } from 'vitest';
import { generateMapInfo } from '../src/gen/mapgen';
import { MAPS } from '../src/meta/maps';
import { PHYS_DEFAULT } from '../src/sim/phys';
import { replay } from '../src/sim/run';

const BAND: Record<number, [number, number]> = { 1: [18, 40], 2: [24, 50], 3: [30, 65] };

describe('named maps', () => {
  it('12 named maps, 4 per tier, plus 3 bonus maps', () => {
    const named = MAPS.filter((m) => !m.bonus);
    expect(named.length).toBe(12);
    for (const t of [1, 2, 3]) expect(named.filter((m) => m.tier === t).length).toBe(4);
    expect(MAPS.filter((m) => m.bonus).length).toBe(3);
    expect(new Set(MAPS.map((m) => m.id)).size).toBe(MAPS.length);
  });
  for (const m of MAPS) {
    it(`${m.name} validates and its gold ghost replays`, () => {
      const { map, validated } = generateMapInfo(m.seed, m.tier, { id: m.id, name: m.name, world: m.world, params: m.params });
      expect(validated).toBe(true);
      const t = map.author!.time;
      if (!m.bonus) {
        expect(t).toBeGreaterThanOrEqual(BAND[m.tier][0]);
        expect(t).toBeLessThanOrEqual(BAND[m.tier][1]);
      }
      // the stored author log is the gold ghost: it must replay to the same finish
      const r = replay(map, map.author!.log, PHYS_DEFAULT, 0);
      expect(r.finished).toBe(true);
      expect(Math.abs(r.time - t)).toBeLessThan(1e-9);

    });
  }
});
