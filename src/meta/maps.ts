// Named maps (curated seeds from the generator), world bonuses and the Daily Wave.
import { generateMap, GenParams } from '../gen/mapgen';
import { hashStr } from '../sim/rng';
import { MapData } from '../sim/run';
import { dayKey } from './state';

export interface MapEntry {
  id: string;
  name: string;
  tier: number;
  world: number;
  seed: number;
  unlockLevel: number;
  bonus?: boolean;
  params?: Partial<GenParams>;
  blurb: string;
}

export const WORLD_NAMES = ['Shallows', 'Undertow', 'Stormfront', 'Daybreak'];

// Seeds picked with test/seeds.test.ts (bot time, hidden lines, how much the course turns); see docs/DECISIONS.md.
export const MAPS: MapEntry[] = [
  { id: 'glasswater', name: 'Glasswater', tier: 1, world: 0, seed: 27, unlockLevel: 1, blurb: 'Wide, gentle faces. Learn to grip.' },
  { id: 'saltbreak', name: 'Saltbreak', tier: 1, world: 0, seed: 11, unlockLevel: 1, blurb: 'Alternating faces, short gaps.' },
  { id: 'kelprun', name: 'Kelp Run', tier: 1, world: 0, seed: 44, unlockLevel: 2, blurb: 'Long ramps that bend.' },
  { id: 'lowtide', name: 'Low Tide', tier: 1, world: 0, seed: 5, unlockLevel: 3, blurb: 'A hidden line for the brave.' },
  { id: 'neonreef', name: 'Neon Reef', tier: 2, world: 1, seed: 5, unlockLevel: 4, blurb: 'Wider gaps, real turns.' },
  { id: 'riptide', name: 'Riptide', tier: 2, world: 1, seed: 22, unlockLevel: 5, blurb: 'Faces that curve away from you.' },
  { id: 'afterglow', name: 'Afterglow', tier: 2, world: 1, seed: 53, unlockLevel: 6, blurb: 'Five stages of flow.' },
  { id: 'sirenline', name: 'Siren Line', tier: 2, world: 1, seed: 49, unlockLevel: 7, blurb: 'Speed or swim.' },
  { id: 'thunderhead', name: 'Thunderhead', tier: 3, world: 2, seed: 5, unlockLevel: 8, blurb: 'Steep faces, long transfers.' },
  { id: 'squall', name: 'Squall', tier: 3, world: 2, seed: 56, unlockLevel: 9, blurb: 'No two ramps alike.' },
  { id: 'whitecap', name: 'Whitecap', tier: 3, world: 2, seed: 40, unlockLevel: 10, blurb: 'Outside turns at speed.' },
  { id: 'maelstrom', name: 'Maelstrom', tier: 3, world: 2, seed: 9, unlockLevel: 12, blurb: 'The long one.' },
  { id: 'b_sandbar', name: 'Sandbar', tier: 1, world: 0, seed: 101, unlockLevel: 3, bonus: true, params: { stages: 1, rampsPerStage: [6, 6], gap: [500, 760] }, blurb: 'Bonus: one long stage of big transfers.' },
  { id: 'b_deepwater', name: 'Deepwater', tier: 2, world: 1, seed: 202, unlockLevel: 6, bonus: true, params: { stages: 1, rampsPerStage: [6, 6], turnDeg: [35, 60] }, blurb: 'Bonus: carve the bends.' },
  { id: 'b_eye', name: 'Eye of the Storm', tier: 3, world: 2, seed: 303, unlockLevel: 10, bonus: true, params: { stages: 2, rampsPerStage: [4, 4], gap: [900, 1200] }, blurb: 'Bonus: the biggest gaps in the game.' },
];
export const MAP = new Map(MAPS.map((m) => [m.id, m]));

/**
 * Surf School courses (src/meta/school.ts): short generated courses, each built to practise one skill.
 * Same generator and physics as every map, only the parameters differ, so what you learn transfers.
 * Seeds picked with test/school.test.ts.
 */
export interface SchoolMap {
  id: string;
  seed: number;
  tier: number;
  params: Partial<GenParams>;
}
export const SCHOOL_MAPS: SchoolMap[] = [
  // one long, straight ramp: hold to drop in and keep the grip to the end
  { id: 'school-1', seed: 1, tier: 1, params: { stages: 1, rampsPerStage: [1, 1], rampLen: [6400, 6400], turnDeg: [0, 3], hiddenChance: 0 } },
  // two long ramps: grip when low, let go when high
  { id: 'school-2', seed: 1, tier: 1, params: { stages: 1, rampsPerStage: [2, 2], rampLen: [5600, 6000], turnDeg: [0, 6], gap: [260, 320], hiddenChance: 0 } },
  // two ramps that bend: turn with the face
  { id: 'school-3', seed: 3, tier: 1, params: { stages: 1, rampsPerStage: [2, 2], rampLen: [4800, 5200], turnDeg: [45, 60], gap: [260, 340], insideBias: 1, hiddenChance: 0 } },
  // three ramps with real gaps: fly off the end, grip as you land
  { id: 'school-4', seed: 1, tier: 1, params: { stages: 1, rampsPerStage: [3, 3], rampLen: [3200, 3800], turnDeg: [0, 12], gap: [480, 640], hiddenChance: 0 } },
  // turning gaps: steer in the air toward the next ramp
  { id: 'school-5', seed: 6, tier: 2, params: { stages: 1, rampsPerStage: [3, 3], rampLen: [3000, 3400], turnDeg: [28, 40], gap: [640, 820], insideBias: 0.6, hiddenChance: 0 } },
  // everything together
  { id: 'school-6', seed: 1, tier: 2, params: { stages: 2, rampsPerStage: [3, 3], hiddenChance: 0 } },
];
export const SCHOOL_MAP = new Map(SCHOOL_MAPS.map((m) => [m.id, m]));

const cache = new Map<string, MapData>();

export function getMap(id: string): MapData {
  let m = cache.get(id);
  if (m) return m;
  const sm = SCHOOL_MAP.get(id);
  if (sm) {
    m = generateMap(sm.seed, sm.tier, { id, name: 'Surf School', world: 0, params: sm.params });
  } else if (id.startsWith('wave-')) {
    const day = id.slice(5);
    m = generateMap(hashStr('wave' + day), 2, { id, name: `Daily Wave ${day.slice(5)}`, world: 3 });
  } else {
    const e = MAP.get(id)!;
    m = generateMap(e.seed, e.tier, { id: e.id, name: e.name, world: e.world, params: e.params });
  }
  cache.set(id, m);
  return m;
}

export function waveId(now: number): string {
  return 'wave-' + dayKey(now);
}
