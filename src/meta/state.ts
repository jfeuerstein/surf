// The save: one JSON document (IndexedDB) plus ghost logs stored separately. All time-dependent
// logic takes `now` so a fake clock can drive a scripted month in tests.
import { Phys } from '../sim/phys';
import { Tuning, TUNING_DEFAULT } from '../game/tuning';
import { PityState } from './gacha';
import { ITEM, ItemType, STARTER_IDS } from './items';

export interface OwnedItem {
  uid: number;
  def: string;
  wear: number;
  seed: number;
  got: number;
  fresh?: boolean;
  odo?: { runs: number; best: number; dist: number; topSpeed: number };
}
export interface MapRecord {
  best?: number;
  bestAssist?: number;
  splits?: number[];
  stars: number; // 0..3 (bronze, silver, gold)
  runs: number;
  finishes: number;
}
export interface Quest {
  id: string;
  text: string;
  goal: number;
  prog: number;
  coins: number;
  xp: number;
  done?: boolean;
  claimed?: boolean;
}
export interface SaveData {
  v: 1;
  created: number;
  name: string;
  level: number;
  xp: number;
  coins: number;
  keys: number;
  wax: number;
  cases: Record<string, number>;
  items: OwnedItem[];
  nextUid: number;
  equipped: Record<ItemType, number | null>;
  pity: PityState;
  maps: Record<string, MapRecord>;
  daily: { day: string; firstRuns: number; drops: number; dry: number; quests: Quest[]; allClaimed?: boolean; waveFinished?: boolean; waveBest?: number };
  weekly: { week: string; quests: Quest[]; allClaimed?: boolean; waveDays: string[] };
  streak: { count: number; last: string; freezes: number; best: number; claimed: number[] };
  feats: Record<string, number>;
  pass: { season: number; xp: number; claimed: number[] };
  collection: Record<string, boolean>;
  stats: { runs: number; finishes: number; distance: number; topSpeed: number; respawns: number; inspects: number; opened: number; playSeconds: number; lands: number; golds: number; medals: number };
  settings: Tuning;
  physOver: Partial<Phys>;
  tutorial: number; // 0 new .. 3 done
  school: Record<string, number>; // Surf School: best stars per lesson
  rng: number;
  lastMap: string;
  ghostPref: 'best' | 'author' | 'rival' | 'none';
}

export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function weekKey(now: number): string {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
  return 'W' + dayKey(mon.getTime());
}
export function daysBetween(a: string, b: string): number {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  const ta = Date.UTC(pa[0], pa[1] - 1, pa[2]), tb = Date.UTC(pb[0], pb[1] - 1, pb[2]);
  return Math.round((tb - ta) / 86400000);
}

export function newSave(now: number): SaveData {
  const s: SaveData = {
    v: 1, created: now, name: 'Rider', level: 1, xp: 0, coins: 0, keys: 0, wax: 0, cases: {}, items: [], nextUid: 1,
    equipped: { board: null, trail: null, suit: null, title: null, banner: null, speedo: null, sticker: null, holdable: null },
    pity: { sinceTsunami: 0, pulls: 0, barrels: 0 },
    maps: {},
    daily: { day: '', firstRuns: 0, drops: 0, dry: 0, quests: [] },
    weekly: { week: '', quests: [], waveDays: [] },
    streak: { count: 0, last: '', freezes: 1, best: 0, claimed: [] },
    feats: {}, pass: { season: 1, xp: 0, claimed: [] }, collection: {},
    stats: { runs: 0, finishes: 0, distance: 0, topSpeed: 0, respawns: 0, inspects: 0, opened: 0, playSeconds: 0, lands: 0, golds: 0, medals: 0 },
    settings: { ...TUNING_DEFAULT }, physOver: {}, tutorial: 0, school: {}, rng: (now % 2147483647) >>> 0 || 12345, lastMap: '', ghostPref: 'best',
  };
  for (const id of STARTER_IDS) {
    const it = grant(s, id, 0.05, 1, now);
    it.fresh = false;
    const t = ITEM.get(id)!.type;
    s.equipped[t] = it.uid;
  }
  return s;
}

export function grant(s: SaveData, def: string, wear: number, seed: number, now: number): OwnedItem {
  const it: OwnedItem = { uid: s.nextUid++, def, wear, seed, got: now, fresh: true };
  if (ITEM.get(def)?.type === 'board') it.odo = { runs: 0, best: 0, dist: 0, topSpeed: 0 };
  s.items.push(it);
  s.collection[def] = true;
  return it;
}

export function equippedDef(s: SaveData, t: ItemType) {
  const uid = s.equipped[t];
  const it = s.items.find((i) => i.uid === uid);
  return it ? { item: it, def: ITEM.get(it.def)! } : null;
}

/** Fill in fields added after a save was made. */
export function migrate(s: SaveData): SaveData {
  const d = newSave(s.created || Date.now());
  const out = { ...d, ...s, settings: { ...TUNING_DEFAULT, ...(s.settings ?? {}) }, stats: { ...d.stats, ...(s.stats ?? {}) } };
  out.equipped = { ...d.equipped, ...(s.equipped ?? {}) };
  return out;
}
