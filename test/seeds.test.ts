// Seed picker for the named maps (run on demand: PICK_SEEDS=1 npx vitest run test/seeds.test.ts).
// Scores candidate seeds per tier on bot time, hidden lines and how much the course turns, then
// prints a spread of picks. The chosen seeds live in src/meta/maps.ts.
import { describe, it } from 'vitest';
import { generateMapInfo } from '../src/gen/mapgen';

const ON = !!process.env.PICK_SEEDS;

function turning(route: { x: number; y: number }[]): number {
  let sum = 0;
  let prev: number | null = null;
  for (let i = 8; i < route.length; i += 8) {
    const a = Math.atan2(route[i].y - route[i - 8].y, route[i].x - route[i - 8].x);
    if (prev !== null) {
      let d = a - prev;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      sum += Math.abs(d);
    }
    prev = a;
  }
  return (sum * 180) / Math.PI;
}

describe.skipIf(!ON)('pick seeds', () => {
  for (const tier of [1, 2, 3]) {
    it(`tier ${tier}`, () => {
      const rows: { seed: number; time: number; hidden: number; turn: number; attempts: number; ramps: number }[] = [];
      for (let seed = 1; seed <= Number(process.env.SEEDS ?? 60); seed++) {
        const { map, attempts, validated } = generateMapInfo(seed, tier);
        if (!validated) continue;
        rows.push({ seed, time: map.author!.time, hidden: map.ramps.filter((r) => r.kind === 'hidden').length, turn: Math.round(turning(map.route)), attempts, ramps: map.ramps.filter((r) => r.kind !== 'hidden').length });
      }
      rows.sort((a, b) => a.time - b.time);
      console.log(`tier ${tier}: ${rows.length} seeds\n` + rows.map((r) => `  seed ${String(r.seed).padStart(3)}  ${r.time.toFixed(1).padStart(5)} s  ramps ${r.ramps}  hidden ${r.hidden}  turn ${String(r.turn).padStart(4)}°  attempts ${r.attempts}`).join('\n'));
    }, 600000);
  }
});
