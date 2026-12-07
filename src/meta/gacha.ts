// Pulls: CS-ratio rarities, an independent Golden roll, and visible pity toward Tsunami-or-better.
import { Rng } from '../sim/rng';
import { CASES, ITEM, ItemDef, RARITIES, Rarity, casePool } from './items';

export const PITY_START = 41; // from this pull the Tsunami chance climbs
export const PITY_STEP = 0.05;
export const PITY_HARD = 60; // guaranteed Tsunami-or-better on this pull
export const GOLDEN_P = RARITIES[4].weight / 100;
export const TSUNAMI_P = RARITIES[3].weight / 100;

export interface PityState {
  sinceTsunami: number; // pulls since the last Tsunami-or-better
  pulls: number; // total pulls
  barrels: number; // Barrel-or-better pulled ever (new-player guarantee)
}

export interface PullResult {
  def: ItemDef;
  rarity: Rarity;
  wear: number;
  seed: number;
  pity: boolean; // pity forced it
}

/** Chance that the next pull is Tsunami-or-better (excluding the independent Golden roll). */
export function tsunamiChance(p: PityState): number {
  const n = p.sinceTsunami + 1;
  if (n >= PITY_HARD) return 1;
  if (n >= PITY_START) return Math.min(1, TSUNAMI_P + PITY_STEP * (n - PITY_START + 1));
  return TSUNAMI_P;
}

/** Long-run share of pulls that are Tsunami-or-better (Golden included) once pity is counted. */
export function effectiveTopRate(): number {
  // renewal argument: 1 / expected pulls between hits
  let surv = 1;
  let e = 0;
  for (let n = 0; n < PITY_HARD; n++) {
    e += surv;
    const hit = GOLDEN_P + (1 - GOLDEN_P) * tsunamiChance({ sinceTsunami: n, pulls: 99, barrels: 9 });
    surv *= 1 - hit;
  }
  return 1 / e;
}

export function rollRarity(rng: Rng, p: PityState, opts: { minRarity?: Rarity } = {}): { rarity: Rarity; pity: boolean } {
  if (rng.next() < GOLDEN_P) return { rarity: 4, pity: false };
  const tc = tsunamiChance(p);
  if (rng.next() < tc) return { rarity: 3, pity: tc > TSUNAMI_P };
  // Foam / Reef / Barrel in their CS proportions
  const w0 = RARITIES[0].weight, w1 = RARITIES[1].weight, w2 = RARITIES[2].weight;
  let r = rng.next() * (w0 + w1 + w2);
  let rarity: Rarity = r < w0 ? 0 : (r -= w0) < w1 ? 1 : 2;
  if (opts.minRarity !== undefined && rarity < opts.minRarity) rarity = opts.minRarity;
  return { rarity, pity: false };
}

export function rollWear(rng: Rng): number {
  // skewed toward the middle bands, Mint is rare
  const a = rng.next(), b = rng.next();
  return Math.min(0.999, Math.max(0, (a * 0.6 + b * 0.4) * 0.85 + (rng.next() < 0.06 ? -0.3 : 0.02)));
}

export function pull(rng: Rng, caseId: string, p: PityState): PullResult {
  // new players: their third pull is a Barrel or better if they have none yet
  const minRarity: Rarity | undefined = p.barrels === 0 && p.pulls === 2 ? 2 : undefined;
  const { rarity, pity } = rollRarity(rng, p, { minRarity });
  const pool = casePool(caseId);
  let r = rarity;
  while (pool[r].length === 0 && r > 0) r = (r - 1) as Rarity;
  const def = pool[r][Math.floor(rng.next() * pool[r].length)];
  p.pulls++;
  if (r >= 3) p.sinceTsunami = 0;
  else p.sinceTsunami++;
  if (r >= 2) p.barrels++;
  return { def, rarity: r, wear: def.wears ? rollWear(rng) : 0, seed: Math.floor(rng.next() * 1000), pity: pity || minRarity !== undefined };
}

/** Roulette strip: true-odds filler around the result, which lands at `stop`. */
export function rouletteStrip(rng: Rng, caseId: string, result: ItemDef, len = 44, stop = 38): ItemDef[] {
  const pool = casePool(caseId);
  const strip: ItemDef[] = [];
  const blank: PityState = { sinceTsunami: 0, pulls: 99, barrels: 9 };
  for (let i = 0; i < len; i++) {
    if (i === stop) {
      strip.push(result);
      continue;
    }
    let r = rollRarity(rng, blank).rarity;
    while (pool[r].length === 0 && r > 0) r = (r - 1) as Rarity;
    strip.push(pool[r][Math.floor(rng.next() * pool[r].length)]);
  }
  return strip;
}

/** Trade-up: 10 of one rarity -> 1 of the next (5 Tsunami -> 1 Golden). */
export function tradeUpCount(r: Rarity): number {
  return r === 3 ? 5 : 10;
}
export function tradeUp(rng: Rng, inputs: { defId: string; wear: number }[]): PullResult {
  const defs = inputs.map((i) => ITEM.get(i.defId)!);
  const r = defs[0].rarity;
  const target = Math.min(4, r + 1) as Rarity;
  const seriesList = defs.map((d) => (d.series && d.series !== '*' ? d.series : CASES[0].id));
  const series = seriesList[Math.floor(rng.next() * seriesList.length)];
  const pool = casePool(series)[target];
  const def = pool[Math.floor(rng.next() * pool.length)];
  const wear = inputs.reduce((a, b) => a + b.wear, 0) / inputs.length;
  return { def, rarity: target, wear: def.wears ? wear : 0, seed: Math.floor(rng.next() * 1000), pity: false };
}

export const WAX_VALUE = [5, 20, 80, 400, 2000];
export const KEY_WAX_COST = 150;
