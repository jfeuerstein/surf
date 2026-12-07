import { describe, expect, it } from 'vitest';
import { generateMapInfo } from '../src/gen/mapgen';
import { Run, replay } from '../src/sim/run';
import { runBot } from '../src/sim/bot';

// M2 gate: the bot finishes every generated seed. `npm run bot` runs 200 per tier (BOT_SEEDS=200).
const N = Number(process.env.BOT_SEEDS ?? 25);

describe('generated maps are finishable', () => {
  for (const tier of [1, 2, 3]) {
    it(`tier ${tier}: bot finishes ${N}/${N} seeds`, () => {
      let fin = 0, attempts = 0;
      const times: number[] = [];
      for (let seed = 1; seed <= N; seed++) {
        const g = generateMapInfo(seed, tier);
        attempts += g.attempts;
        const r = runBot(new Run(g.map), undefined, 30000);
        if (r.finished && g.validated) {
          fin++;
          times.push(r.time);
        }
      }
      times.sort((a, b) => a - b);
      console.log(`tier ${tier}: ${fin}/${N} finished; generator attempts ${attempts}; time median ${times[times.length >> 1]?.toFixed(1)} s`);
      expect(fin).toBe(N);
    });
  }
  it('a bot run replays frame-exact from its input log', () => {
    const map = generateMapInfo(7, 2).map;
    const a = runBot(new Run(map));
    const b = replay(map, a.log);
    expect(b.finished).toBe(true);
    expect(b.tick).toBe(a.ticks);
  });
});
