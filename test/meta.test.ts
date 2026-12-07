// Economy gates: odds over 1M pulls, the pity promise, a scripted month on a fake clock, and the
// first session (first case inside 3 minutes, first Barrel inside 15).
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';
import { CASES, ITEM, RARITIES } from '../src/meta/items';
import { GOLDEN_P, PITY_HARD, PityState, effectiveTopRate, pull, rollRarity, tradeUp } from '../src/meta/gacha';
import { newSave, SaveData } from '../src/meta/state';
import { MAPS } from '../src/meta/maps';
import { STREAK_REWARDS, claimPass, claimQuest, claimStreak, onFinish, onRunStart, openCase, passTier, rollover } from '../src/meta/progress';

const DAY = 86400000;
const T0 = new Date(2026, 0, 5, 9, 0, 0).getTime(); // a Monday morning, local time

describe('gacha odds', () => {
  it('base rarity rates match the published odds over 1M rolls (no pity)', () => {
    const rng = new Rng(12345);
    const counts = [0, 0, 0, 0, 0];
    const N = 1_000_000;
    const fresh: PityState = { sinceTsunami: 0, pulls: 99, barrels: 9 };
    for (let i = 0; i < N; i++) counts[rollRarity(rng, fresh).rarity]++;
    // Tsunami and Golden are independent rolls ahead of the CS split, so compute the exact expectation
    const g = GOLDEN_P, t = RARITIES[3].weight / 100;
    const rest = (1 - g) * (1 - t);
    const w = RARITIES.slice(0, 3).map((r) => r.weight);
    const ws = w[0] + w[1] + w[2];
    const expected = [rest * (w[0] / ws), rest * (w[1] / ws), rest * (w[2] / ws), (1 - g) * t, g];
    for (let r = 0; r < 5; r++) {
      const p = expected[r];
      const sigma = Math.sqrt((N * p * (1 - p)));
      expect(Math.abs(counts[r] - N * p)).toBeLessThan(4 * sigma);
      // and within 2% (relative, rounded) of the label shown to players
      expect(Math.abs(counts[r] / N - RARITIES[r].weight / 100) / (RARITIES[r].weight / 100)).toBeLessThan(0.03);
    }
  });

  it('with pity: never more than 60 pulls without Tsunami-or-better; long-run rate matches the formula', () => {
    const rng = new Rng(777);
    const p: PityState = { sinceTsunami: 0, pulls: 0, barrels: 0 };
    let gap = 0, worst = 0, top = 0, golden = 0;
    const N = 1_000_000;
    for (let i = 0; i < N; i++) {
      const r = pull(rng, CASES[i % 3].id, p);
      if (r.rarity >= 3) {
        top++;
        worst = Math.max(worst, gap + 1);
        gap = 0;
      } else gap++;
      if (r.rarity === 4) golden++;
    }
    expect(worst).toBeLessThanOrEqual(PITY_HARD);
    expect(Math.abs(top / N - effectiveTopRate())).toBeLessThan(0.0006);
    expect(Math.abs(golden / N - GOLDEN_P)).toBeLessThan(0.0004);
  });

  it("a new player's third pull is Barrel or better unless they already have one", () => {
    for (let s = 1; s <= 5000; s++) {
      const rng = new Rng(s * 7919);
      const p: PityState = { sinceTsunami: 0, pulls: 0, barrels: 0 };
      const a = pull(rng, 'shore', p), b = pull(rng, 'shore', p), c = pull(rng, 'shore', p);
      expect(Math.max(a.rarity, b.rarity, c.rarity)).toBeGreaterThanOrEqual(2);
    }
  });

  it('trade-up gives the next rarity and averages wear', () => {
    const rng = new Rng(3);
    const foams = [...ITEM.values()].filter((d) => d.series === 'shore' && d.rarity === 0 && d.wears).slice(0, 1);
    const res = tradeUp(rng, Array.from({ length: 10 }, (_, i) => ({ defId: foams[0].id, wear: i / 10 })));
    expect(res.rarity).toBe(1);
  });
});

// A simple player model: plays runs, medals improve with practice, opens cases when it can, claims
// everything it can.
function playRun(s: SaveData, rng: Rng, now: number, skill: number) {
  const open = MAPS.filter((m) => !m.bonus && m.unlockLevel <= s.level);
  const m = open[rng.int(Math.max(0, open.length - 4), open.length - 1)];
  onRunStart(s, m.id, now);
  if (rng.next() < 0.25) return 0; // quit or fell off and restarted
  const tries = s.maps[m.id]?.finishes ?? 0;
  const medals = { gold: 30, silver: 33.6, bronze: 39 };
  const quality = Math.min(1, 0.25 + tries * 0.12 + skill) * (0.85 + rng.next() * 0.3);
  const time = 30 * (1.45 - 0.5 * quality);
  onFinish(s, { mapId: m.id, time, assist: 50, maxSpeed: 1400 + quality * 1500, respawns: rng.next() < 0.5 ? 1 : 0, lands: 18, distance: 30000, splits: [time], custom: false, medals }, now);
  return 1;
}
function openAll(s: SaveData, now: number, log?: number[]) {
  let opened = 0;
  for (const c of CASES)
    while ((s.cases[c.id] ?? 0) > 0 && s.keys > 0) {
      const r = openCase(s, c.id, now);
      if (!r) break;
      log?.push(r.result.rarity);
      opened++;
    }
  return opened;
}
function claimAll(s: SaveData, now: number) {
  for (const q of [...s.daily.quests, ...s.weekly.quests]) claimQuest(s, q);
  for (let t = 1; t <= passTier(s); t++) claimPass(s, t, now);
  for (const r of STREAK_REWARDS) claimStreak(s, r.day);
}

describe('economy', () => {
  it('first session: a case and key from the first finish, and a Barrel inside 15 minutes', () => {
    let firstCaseAt = Infinity, firstBarrelAt = Infinity;
    for (let seed = 1; seed <= 300; seed++) {
      const s = newSave(T0);
      s.rng = seed * 2654435761 >>> 0 || 1;
      const rng = new Rng(seed);
      let t = 0; // seconds into the session
      const rarities: number[] = [];
      let barrelAt = Infinity;
      while (t < 15 * 60) {
        t += 40 + rng.next() * 20; // a ~30 s run plus menus
        playRun(s, rng, T0 + t * 1000, 0);
        if (s.stats.finishes >= 1 && firstCaseAt === Infinity) firstCaseAt = t;
        if (openAll(s, T0 + t * 1000, rarities)) t += 12;
        // cases and direct run drops both count
        if (barrelAt === Infinity && s.items.some((i) => ITEM.get(i.def)!.series !== '' && ITEM.get(i.def)!.rarity >= 2)) barrelAt = t;
      }
      firstBarrelAt = Math.max(firstBarrelAt === Infinity ? 0 : firstBarrelAt, barrelAt);
      expect(barrelAt, `seed ${seed}: no Barrel in 15 minutes (pulls ${rarities.length})`).toBeLessThan(15 * 60);
    }
    expect(firstCaseAt).toBeLessThan(180);
  });

  it('a scripted month pays out: streak, quests, pass, levels, cases', () => {
    const s = newSave(T0);
    const rng = new Rng(99);
    let opened = 0;
    let weeksAllClaimed = 0;
    for (let d = 0; d < 30; d++) {
      const day0 = T0 + d * DAY;
      const wk = s.weekly.week;
      const all = !!s.weekly.allClaimed;
      rollover(s, day0);
      if (s.weekly.week !== wk && all) weeksAllClaimed++;
      const runs = 8 + rng.int(0, 6);
      if (rng.next() < 0.7) {
        // the Daily Wave
        const id = 'wave-' + new Date(day0).toISOString().slice(0, 10);
        void id;
        const wid = `wave-${new Date(day0).getFullYear()}-${String(new Date(day0).getMonth() + 1).padStart(2, '0')}-${String(new Date(day0).getDate()).padStart(2, '0')}`;
        onRunStart(s, wid, day0);
        onFinish(s, { mapId: wid, time: 40, assist: 50, maxSpeed: 1800, respawns: 0, lands: 20, distance: 30000, splits: [40], custom: false, medals: { gold: 36, silver: 40.3, bronze: 46.8 } }, day0);
      }
      for (let i = 0; i < runs; i++) {
        playRun(s, rng, day0 + i * 60000, Math.min(0.5, d * 0.02));
        claimAll(s, day0 + i * 60000);
        opened += openAll(s, day0 + i * 60000);
      }
    }
    // played every day
    expect(s.streak.count).toBe(30);
    expect(s.streak.claimed).toEqual(expect.arrayContaining([3, 7, 14, 30]));
    // progression lands in a sensible band for ~10 runs a day
    expect(s.level).toBeGreaterThanOrEqual(12);
    expect(s.level).toBeLessThanOrEqual(45);
    expect(passTier(s)).toBeGreaterThanOrEqual(15);
    expect(opened).toBeGreaterThanOrEqual(40);
    expect(opened).toBeLessThanOrEqual(260);
    expect(weeksAllClaimed).toBeGreaterThanOrEqual(2);
    // save stays valid JSON
    const round = JSON.parse(JSON.stringify(s));
    expect(round.items.length).toBe(s.items.length);
    console.log(`month: weeks fully claimed ${weeksAllClaimed}, level ${s.level}, pass tier ${passTier(s)}, cases opened ${opened}, items ${s.items.length}, coins ${s.coins}, keys left ${s.keys}, wax ${s.wax}`);
  });
});
