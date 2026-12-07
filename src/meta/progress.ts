// The come-back layer and economy: XP and levels, medals and stars, run drops, keys, cases,
// quests, streak, feats, season pass, skill rank and collection rewards. Pure functions on the
// save; `now` is passed in so tests can run a scripted month on a fake clock.
import { Rng } from '../sim/rng';
import { CASES, ITEM, ITEMS, ItemDef, Rarity } from './items';
import { KEY_WAX_COST, PullResult, WAX_VALUE, pull, tradeUp, tradeUpCount } from './gacha';
import { MAP, MAPS, waveId } from './maps';
import { OwnedItem, Quest, SaveData, dayKey, daysBetween, grant, weekKey } from './state';

export const xpForLevel = (l: number) => 220 + 150 * (l - 1);
export const PASS_TIER_XP = 2400;
export const PASS_TIERS = 30;
export const FIRST_RUNS = 3;
export const DAILY_DROP_CAP = 12;
export const CASE_COIN_PRICE = 250;
export const FREEZE_COIN_PRICE = 150;

export interface Rewards {
  xp: number;
  coins: number;
  keys: number;
  cases: string[];
  items: PullResult[];
  levelUps: number[];
  newStars: number;
  medal: number; // 0 none, 1 bronze, 2 silver, 3 gold
  pb: boolean;
  prevBest?: number;
  firstRunBonus: boolean;
  quests: string[];
  feats: string[];
  notes: string[];
}

export interface FinishInfo {
  mapId: string;
  time: number;
  assist: number;
  maxSpeed: number;
  respawns: number;
  lands: number;
  distance: number; // u
  splits: number[];
  custom: boolean; // edited physics: no records or medals
  medals?: { gold: number; silver: number; bronze: number };
  beatGhost?: boolean;
}

function rngFor(s: SaveData): Rng {
  const r = new Rng(s.rng);
  return r;
}
function saveRng(s: SaveData, r: Rng) {
  s.rng = r.u32() || 1;
}

// ---------------------------------------------------------------- daily / weekly roll-over

const DAILY_POOL: Omit<Quest, 'prog'>[] = [
  { id: 'fin3', text: 'Finish 3 runs', goal: 3, coins: 60, xp: 120 },
  { id: 'fin5', text: 'Finish 5 runs', goal: 5, coins: 90, xp: 160 },
  { id: 'spd2k', text: 'Hit 2000 u/s', goal: 1, coins: 70, xp: 120 },
  { id: 'land30', text: 'Land 30 transfers', goal: 30, coins: 70, xp: 140 },
  { id: 'lowassist', text: 'Finish with assist at 25% or less', goal: 1, coins: 90, xp: 160 },
  { id: 'wave', text: 'Ride the Daily Wave', goal: 1, coins: 80, xp: 150 },
  { id: 'open1', text: 'Open a case', goal: 1, coins: 50, xp: 100 },
  { id: 'inspect3', text: 'Inspect your holdable 3 times', goal: 3, coins: 40, xp: 80 },
  { id: 'medal1', text: 'Earn a medal', goal: 1, coins: 70, xp: 140 },
  { id: 'tier2', text: 'Finish a Tier 2 or 3 map', goal: 1, coins: 80, xp: 150 },
  { id: 'clean', text: 'Finish without falling', goal: 1, coins: 60, xp: 120 },
];
const WEEKLY_POOL: Omit<Quest, 'prog'>[] = [
  { id: 'wfin25', text: 'Finish 25 runs', goal: 25, coins: 250, xp: 600 },
  { id: 'wmedal6', text: 'Earn 6 medals', goal: 6, coins: 250, xp: 600 },
  { id: 'wopen5', text: 'Open 5 cases', goal: 5, coins: 200, xp: 400 },
  { id: 'wdist', text: 'Ride 20 km', goal: 20000, coins: 220, xp: 500 },
  { id: 'wwave3', text: 'Ride the Daily Wave on 3 days', goal: 3, coins: 260, xp: 600 },
];

export function rollover(s: SaveData, now: number) {
  const day = dayKey(now);
  if (s.daily.day !== day) {
    const r = new Rng((s.rng ^ hashDay(day)) >>> 0);
    const picks: Quest[] = [];
    const pool = DAILY_POOL.slice();
    while (picks.length < 3) {
      const q = pool.splice(Math.floor(r.next() * pool.length), 1)[0];
      if (q.id === 'fin5' && picks.some((p) => p.id === 'fin3')) continue;
      if (q.id === 'fin3' && picks.some((p) => p.id === 'fin5')) continue;
      picks.push({ ...q, prog: 0 });
    }
    s.daily = { day, firstRuns: 0, drops: 0, dry: s.daily.dry ?? 0, quests: picks };
  }
  const wk = weekKey(now);
  if (s.weekly.week !== wk) {
    const r = new Rng((s.rng ^ hashDay(wk)) >>> 0);
    const pool = WEEKLY_POOL.slice();
    const picks: Quest[] = [];
    while (picks.length < 3) picks.push({ ...pool.splice(Math.floor(r.next() * pool.length), 1)[0], prog: 0 });
    s.weekly = { week: wk, quests: picks, waveDays: [] };
  }
}
function hashDay(d: string): number {
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d.charCodeAt(i), 16777619);
  return h >>> 0;
}

function bump(s: SaveData, id: string, n: number, out?: string[]) {
  for (const q of [...s.daily.quests, ...s.weekly.quests]) {
    if (q.id !== id || q.done) continue;
    q.prog = Math.min(q.goal, q.prog + n);
    if (q.prog >= q.goal) {
      q.done = true;
      out?.push(q.text);
    }
  }
}
function setMax(s: SaveData, id: string, v: number, out?: string[]) {
  for (const q of [...s.daily.quests, ...s.weekly.quests]) {
    if (q.id !== id || q.done) continue;
    q.prog = Math.max(q.prog, v);
    if (q.prog >= q.goal) {
      q.done = true;
      out?.push(q.text);
    }
  }
}

export function claimQuest(s: SaveData, q: Quest): { coins: number; xp: number; keys: number; cases: string[] } {
  const out = { coins: 0, xp: 0, keys: 0, cases: [] as string[] };
  if (!q.done || q.claimed) return out;
  q.claimed = true;
  out.coins = q.coins;
  out.xp = q.xp;
  s.coins += q.coins;
  addXp(s, q.xp);
  if (!s.daily.allClaimed && s.daily.quests.every((x) => x.claimed)) {
    s.daily.allClaimed = true;
    s.keys += 1;
    out.keys += 1;
  }
  if (!s.weekly.allClaimed && s.weekly.quests.every((x) => x.claimed)) {
    s.weekly.allClaimed = true;
    s.keys += 2;
    out.keys += 2;
    const c = CASES[(s.level + s.stats.finishes) % CASES.length].id;
    s.cases[c] = (s.cases[c] ?? 0) + 1;
    out.cases.push(c);
  }
  return out;
}

// ---------------------------------------------------------------- XP, levels, pass

/** Adds XP (and pass XP), returns the levels gained. Each level gives a case; every third a key. */
export function addXp(s: SaveData, xp: number): number[] {
  s.xp += xp;
  s.pass.xp += xp;
  const ups: number[] = [];
  while (s.xp >= xpForLevel(s.level)) {
    s.xp -= xpForLevel(s.level);
    s.level++;
    ups.push(s.level);
    const c = CASES[Math.min(CASES.length - 1, Math.floor((s.level - 1) / 4))].id;
    s.cases[c] = (s.cases[c] ?? 0) + 1;
    if (s.level % 3 === 0) s.keys++;
  }
  return ups;
}

export function passTier(s: SaveData): number {
  return Math.min(PASS_TIERS, Math.floor(s.pass.xp / PASS_TIER_XP));
}
export interface PassReward {
  tier: number;
  kind: 'coins' | 'case' | 'key' | 'item';
  amount?: number;
  caseId?: string;
  itemId?: string;
}
export const SEASON_ITEMS = ['b_season1', 't_season1', 'ti_season1'];
export function passReward(tier: number): PassReward {
  if (tier === 10) return { tier, kind: 'item', itemId: SEASON_ITEMS[1] };
  if (tier === 20) return { tier, kind: 'item', itemId: SEASON_ITEMS[2] };
  if (tier === 30) return { tier, kind: 'item', itemId: SEASON_ITEMS[0] };
  if (tier % 5 === 0) return { tier, kind: 'key', amount: 1 };
  if (tier % 3 === 0) return { tier, kind: 'case', caseId: CASES[tier % 3].id };
  return { tier, kind: 'coins', amount: 60 + tier * 4 };
}
export function claimPass(s: SaveData, tier: number, now: number): PassReward | null {
  if (tier > passTier(s) || s.pass.claimed.includes(tier)) return null;
  const r = passReward(tier);
  s.pass.claimed.push(tier);
  if (r.kind === 'coins') s.coins += r.amount!;
  else if (r.kind === 'key') s.keys += r.amount!;
  else if (r.kind === 'case') s.cases[r.caseId!] = (s.cases[r.caseId!] ?? 0) + 1;
  else if (r.kind === 'item' && ITEM.has(r.itemId!)) grant(s, r.itemId!, 0.02, Math.floor(Math.random() * 1000), now);
  return r;
}

// ---------------------------------------------------------------- streak

export function touchStreak(s: SaveData, now: number): string | null {
  const day = dayKey(now);
  const st = s.streak;
  if (st.last === day) return null;
  let note: string | null = null;
  if (!st.last) st.count = 1;
  else {
    const gap = daysBetween(st.last, day);
    if (gap === 1) st.count++;
    else if (gap > 1 && gap - 1 <= st.freezes) {
      st.freezes -= gap - 1;
      st.count++;
      note = `Streak saved by ${gap - 1} freeze${gap > 2 ? 's' : ''}`;
    } else if (gap > 1) {
      st.count = 1;
      st.claimed = [];
      note = 'New streak started';
    }
  }
  st.last = day;
  st.best = Math.max(st.best, st.count);
  if (st.count % 7 === 0 && st.freezes < 2) st.freezes++;
  return note;
}
export const STREAK_REWARDS: { day: number; keys: number; cases: number; coins: number }[] = [
  { day: 3, keys: 1, cases: 0, coins: 50 },
  { day: 7, keys: 1, cases: 1, coins: 100 },
  { day: 14, keys: 2, cases: 1, coins: 150 },
  { day: 30, keys: 3, cases: 2, coins: 300 },
];
export function claimStreak(s: SaveData, day: number): boolean {
  const r = STREAK_REWARDS.find((x) => x.day === day);
  if (!r || s.streak.count < day || s.streak.claimed.includes(day)) return false;
  s.streak.claimed.push(day);
  s.keys += r.keys;
  s.coins += r.coins;
  for (let i = 0; i < r.cases; i++) {
    const c = CASES[i % CASES.length].id;
    s.cases[c] = (s.cases[c] ?? 0) + 1;
  }
  return true;
}

// ---------------------------------------------------------------- feats

export interface FeatDef {
  id: string;
  name: string;
  text: string;
  keys: number;
  coins: number;
  test: (s: SaveData, f?: FinishInfo) => boolean;
}
export const FEATS: FeatDef[] = [
  { id: 'first', name: 'Paddle Out', text: 'Finish your first run', keys: 1, coins: 50, test: (s) => s.stats.finishes >= 1 },
  { id: 'gold1', name: 'Gold Leaf', text: 'Earn a gold medal', keys: 1, coins: 100, test: (s) => s.stats.golds >= 1 },
  { id: 'spd2', name: 'Two Grand', text: 'Hit 2000 u/s', keys: 1, coins: 60, test: (s) => s.stats.topSpeed >= 2000 },
  { id: 'spd3', name: 'Redline', text: 'Hit 3000 u/s', keys: 2, coins: 120, test: (s) => s.stats.topSpeed >= 3000 },
  { id: 'raw', name: 'No Floaties', text: 'Finish with assist at 0%', keys: 2, coins: 100, test: (_s, f) => !!f && f.assist === 0 },
  { id: 'clean3', name: 'Storm Proof', text: 'Finish a Tier 3 map without falling', keys: 2, coins: 150, test: (_s, f) => !!f && (MAP.get(f.mapId)?.tier ?? 0) >= 3 && f.respawns === 0 },
  { id: 'world0', name: 'Shallows Master', text: 'Gold on every Shallows map', keys: 2, coins: 200, test: (s) => worldGolds(s, 0) },
  { id: 'world1', name: 'Undertow Master', text: 'Gold on every Undertow map', keys: 3, coins: 250, test: (s) => worldGolds(s, 1) },
  { id: 'world2', name: 'Stormfront Master', text: 'Gold on every Stormfront map', keys: 4, coins: 300, test: (s) => worldGolds(s, 2) },
  { id: 'open10', name: 'Collector', text: 'Open 10 cases', keys: 1, coins: 100, test: (s) => s.stats.opened >= 10 },
  { id: 'open50', name: 'Hoarder', text: 'Open 50 cases', keys: 3, coins: 300, test: (s) => s.stats.opened >= 50 },
  { id: 'tsunami', name: 'Big One', text: 'Pull a Tsunami item', keys: 1, coins: 100, test: (s) => s.items.some((i) => (ITEM.get(i.def)?.rarity ?? 0) >= 3) },
  { id: 'golden', name: 'Pocket Gold', text: 'Pull a holdable', keys: 2, coins: 200, test: (s) => s.items.some((i) => ITEM.get(i.def)?.type === 'holdable' && ITEM.get(i.def)?.rarity === 4) },
  { id: 'streak7', name: 'Regular', text: 'Play 7 days in a row', keys: 2, coins: 150, test: (s) => s.streak.best >= 7 },
  { id: 'runs100', name: 'Lifer', text: 'Finish 100 runs', keys: 3, coins: 300, test: (s) => s.stats.finishes >= 100 },
];
function worldGolds(s: SaveData, w: number): boolean {
  return MAPS.filter((m) => m.world === w && !m.bonus).every((m) => (s.maps[m.id]?.stars ?? 0) >= 3);
}
export function checkFeats(s: SaveData, now: number, f?: FinishInfo): string[] {
  const out: string[] = [];
  for (const ft of FEATS) {
    if (s.feats[ft.id]) continue;
    if (ft.test(s, f)) {
      s.feats[ft.id] = now;
      s.keys += ft.keys;
      s.coins += ft.coins;
      out.push(ft.name);
    }
  }
  return out;
}

// ---------------------------------------------------------------- skill rank

export const RANKS = ['Grom', 'Paddler', 'Rider', 'Carver', 'Charger', 'Legend'];
const RANK_AT = [0, 6, 14, 24, 34, 44];
export function skillPoints(s: SaveData): number {
  let p = 0;
  for (const m of MAPS) {
    const st = s.maps[m.id]?.stars ?? 0;
    p += st * (m.tier === 3 ? 1.5 : m.tier === 2 ? 1.2 : 1);
  }
  return Math.round(p * 10) / 10;
}
export function skillRank(s: SaveData): { name: string; idx: number; points: number; next: number | null } {
  const pts = skillPoints(s);
  let idx = 0;
  for (let i = 0; i < RANK_AT.length; i++) if (pts >= RANK_AT[i]) idx = i;
  return { name: RANKS[idx], idx, points: pts, next: idx < RANK_AT.length - 1 ? RANK_AT[idx + 1] : null };
}

// ---------------------------------------------------------------- finishing a run

export function medalFor(time: number, m?: { gold: number; silver: number; bronze: number }): number {
  if (!m) return 0;
  return time <= m.gold ? 3 : time <= m.silver ? 2 : time <= m.bronze ? 1 : 0;
}

export function onFinish(s: SaveData, f: FinishInfo, now: number): Rewards {
  rollover(s, now);
  const rw: Rewards = { xp: 0, coins: 0, keys: 0, cases: [], items: [], levelUps: [], newStars: 0, medal: 0, pb: false, firstRunBonus: false, quests: [], feats: [], notes: [] };
  const rec = (s.maps[f.mapId] ??= { stars: 0, runs: 0, finishes: 0 });
  rec.finishes++;
  s.stats.finishes++;
  s.stats.distance += f.distance;
  s.stats.topSpeed = Math.max(s.stats.topSpeed, f.maxSpeed);
  s.stats.respawns += f.respawns;
  s.stats.lands += f.lands;
  const entry = MAP.get(f.mapId);
  const isWave = f.mapId.startsWith('wave-');

  // medals and records
  const medal = f.custom ? 0 : medalFor(f.time, f.medals);
  rw.medal = medal;
  if (!f.custom && (rec.best === undefined || f.time < rec.best)) {
    rw.pb = rec.best !== undefined;
    rw.prevBest = rec.best;
    rec.best = f.time;
    rec.bestAssist = f.assist;
    rec.splits = f.splits;
  }
  if (medal > rec.stars) {
    rw.newStars = medal - rec.stars;
    rec.stars = medal;
    s.keys += rw.newStars;
    rw.keys += rw.newStars;
    s.stats.medals += rw.newStars;
    if (medal === 3) s.stats.golds++;
  }
  // medal quests count any medal finish, so they stay possible once every star is won
  if (medal > 0) {
    bump(s, 'medal1', 1, rw.quests);
    bump(s, 'wmedal6', 1, rw.quests);
  }

  // XP and coins (first runs of the day count double)
  let xp = 60 + (entry ? entry.tier * 20 : 50) + medal * 25 + (rw.pb ? 40 : 0);
  let coins = 20 + medal * 10 + (rw.pb ? 15 : 0);
  if (s.daily.firstRuns < FIRST_RUNS) {
    s.daily.firstRuns++;
    xp *= 2;
    coins *= 2;
    rw.firstRunBonus = true;
  }
  rw.xp = xp;
  rw.coins = coins;
  s.coins += coins;
  rw.levelUps = addXp(s, xp);
  if (rw.levelUps.length) rw.notes.push(`Level ${s.level}! A case was added to your stash.`);

  // run drops: cases and direct pulls, with a dry-spell guarantee and a soft daily cap
  const r = rngFor(s);
  const series = CASES[Math.min(2, entry?.world ?? 1)].id;
  const cap = s.daily.drops >= DAILY_DROP_CAP ? 0.5 : 1;
  const first = s.stats.finishes === 1;
  let dropped = false;
  if (first || s.daily.dry >= 3 || r.next() < 0.3 * cap) {
    s.cases[series] = (s.cases[series] ?? 0) + 1;
    rw.cases.push(series);
    dropped = true;
  }
  if (first) {
    s.keys++;
    rw.keys++;
    rw.notes.push('First finish: a case and a key to open it.');
  }
  if (!first && r.next() < 0.14 * cap) {
    const p = pull(r, series, s.pity);
    const it = grant(s, p.def.id, p.wear, p.seed, now);
    void it;
    rw.items.push(p);
    dropped = true;
  }
  s.daily.dry = dropped ? 0 : s.daily.dry + 1;
  if (dropped) s.daily.drops++;
  saveRng(s, r);

  // Daily Wave: first finish each day gives a key
  if (isWave) {
    if (!s.daily.waveFinished) {
      s.daily.waveFinished = true;
      s.keys++;
      rw.keys++;
      rw.notes.push('Daily Wave ridden: +1 key');
      const d = dayKey(now);
      if (!s.weekly.waveDays.includes(d)) s.weekly.waveDays.push(d);
      setMax(s, 'wwave3', s.weekly.waveDays.length, rw.quests);
    }
    s.daily.waveBest = Math.min(s.daily.waveBest ?? Infinity, f.time);
    bump(s, 'wave', 1, rw.quests);
  }

  // quests
  bump(s, 'fin3', 1, rw.quests);
  bump(s, 'fin5', 1, rw.quests);
  bump(s, 'wfin25', 1, rw.quests);
  bump(s, 'land30', f.lands, rw.quests);
  bump(s, 'wdist', Math.round(f.distance * 0.0254), rw.quests);
  if (f.maxSpeed >= 2000) bump(s, 'spd2k', 1, rw.quests);
  if (f.assist <= 25) bump(s, 'lowassist', 1, rw.quests);
  if ((entry?.tier ?? 2) >= 2) bump(s, 'tier2', 1, rw.quests);
  if (f.respawns === 0) bump(s, 'clean', 1, rw.quests);

  // streak and feats
  const sn = touchStreak(s, now);
  if (sn) rw.notes.push(sn);
  rw.feats = checkFeats(s, now, f);
  // odometer on the equipped board
  const b = s.items.find((i) => i.uid === s.equipped.board);
  if (b?.odo) {
    b.odo.runs++;
    b.odo.dist += f.distance;
    b.odo.topSpeed = Math.max(b.odo.topSpeed, f.maxSpeed);
    if (!b.odo.best || f.time < b.odo.best) b.odo.best = f.time;
  }
  return rw;
}

export function onRunStart(s: SaveData, mapId: string, now: number) {
  rollover(s, now);
  s.stats.runs++;
  (s.maps[mapId] ??= { stars: 0, runs: 0, finishes: 0 }).runs++;
  s.lastMap = mapId;
}

// ---------------------------------------------------------------- cases, wax, trade-ups

export function openCase(s: SaveData, caseId: string, now: number): { result: PullResult; item: OwnedItem; quests: string[]; feats: string[] } | null {
  if ((s.cases[caseId] ?? 0) < 1 || s.keys < 1) return null;
  s.cases[caseId]--;
  s.keys--;
  const r = rngFor(s);
  const result = pull(r, caseId, s.pity);
  saveRng(s, r);
  const item = grant(s, result.def.id, result.wear, result.seed, now);
  s.stats.opened++;
  const quests: string[] = [];
  rollover(s, now);
  bump(s, 'open1', 1, quests);
  bump(s, 'wopen5', 1, quests);
  const feats = checkFeats(s, now);
  return { result, item, quests, feats };
}

export function buyCase(s: SaveData, caseId: string): boolean {
  if (s.coins < CASE_COIN_PRICE) return false;
  s.coins -= CASE_COIN_PRICE;
  s.cases[caseId] = (s.cases[caseId] ?? 0) + 1;
  return true;
}
export function buyFreeze(s: SaveData): boolean {
  if (s.coins < FREEZE_COIN_PRICE || s.streak.freezes >= 2) return false;
  s.coins -= FREEZE_COIN_PRICE;
  s.streak.freezes++;
  return true;
}
export function waxKey(s: SaveData): boolean {
  if (s.wax < KEY_WAX_COST) return false;
  s.wax -= KEY_WAX_COST;
  s.keys++;
  return true;
}

export function melt(s: SaveData, uid: number): number {
  const i = s.items.findIndex((x) => x.uid === uid);
  if (i < 0) return 0;
  if (Object.values(s.equipped).includes(uid)) return 0;
  const def = ITEM.get(s.items[i].def)!;
  if (def.series === '') return 0; // starter kit stays
  s.items.splice(i, 1);
  const v = WAX_VALUE[def.rarity];
  s.wax += v;
  return v;
}

export function doTradeUp(s: SaveData, uids: number[], now: number): { result: PullResult; item: OwnedItem } | null {
  const its = uids.map((u) => s.items.find((x) => x.uid === u)).filter((x): x is OwnedItem => !!x);
  if (its.length !== uids.length || its.length === 0) return null;
  const r0 = ITEM.get(its[0].def)!.rarity;
  if (r0 >= 4 || its.length !== tradeUpCount(r0)) return null;
  if (!its.every((i) => ITEM.get(i.def)!.rarity === r0 && ITEM.get(i.def)!.series !== '')) return null;
  if (its.some((i) => Object.values(s.equipped).includes(i.uid))) return null;
  const r = rngFor(s);
  const result = tradeUp(r, its.map((i) => ({ defId: i.def, wear: i.wear })));
  saveRng(s, r);
  s.items = s.items.filter((x) => !uids.includes(x.uid));
  const item = grant(s, result.def.id, result.wear, result.seed, now);
  return { result, item };
}

// ---------------------------------------------------------------- collection book

export function collectionProgress(s: SaveData, series: string): { owned: number; total: number; byRarity: [number, number][] } {
  const defs = ITEMS.filter((d) => d.series === series);
  const byRarity: [number, number][] = [0, 1, 2, 3, 4].map(() => [0, 0]);
  let owned = 0;
  for (const d of defs) {
    byRarity[d.rarity][1]++;
    if (s.collection[d.id]) {
      owned++;
      byRarity[d.rarity][0]++;
    }
  }
  return { owned, total: defs.length, byRarity };
}
export function claimCollection(s: SaveData, series: string, rarity: Rarity): boolean {
  const key = `col:${series}:${rarity}`;
  if (s.feats[key]) return false;
  const p = collectionProgress(s, series).byRarity[rarity];
  if (p[1] === 0 || p[0] < p[1]) return false;
  s.feats[key] = 1;
  s.keys += 1 + rarity;
  s.coins += 100 * (rarity + 1);
  return true;
}

export function onInspect(s: SaveData, now: number) {
  rollover(s, now);
  s.stats.inspects++;
  bump(s, 'inspect3', 1);
}

export function itemName(d: ItemDef): string {
  return d.name;
}
export { waveId };
