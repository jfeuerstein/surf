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

const cache = new Map<string, MapData>();

export function getMap(id: string): MapData {
  let m = cache.get(id);
  if (m) return m;
  if (id.startsWith('wave-')) {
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
