// The cosmetic catalog. Everything is looks: rarity, wear and pattern seed are the chase.
import { PatternSpec, SuitSpec, FinishSpec } from '../render/skins';
import { TrailSpec } from '../render/rider';

export type ItemType = 'board' | 'trail' | 'suit' | 'title' | 'banner' | 'speedo' | 'sticker' | 'holdable';
export const TYPE_NAMES: Record<ItemType, string> = {
  board: 'Boards', trail: 'Trails', suit: 'Suits & helmets', title: 'Titles', banner: 'Banners',
  speedo: 'Speedometers', sticker: 'Stickers', holdable: 'Holdables',
};

export const RARITIES = [
  { name: 'Foam', color: '#b9c6d3', shape: 'circle', weight: 79.92 },
  { name: 'Reef', color: '#3fa9ff', shape: 'diamond', weight: 15.98 },
  { name: 'Barrel', color: '#a96bff', shape: 'triangle', weight: 3.2 },
  { name: 'Tsunami', color: '#ff4f7a', shape: 'hexagon', weight: 0.64 },
  { name: 'Golden', color: '#ffc933', shape: 'star', weight: 0.26 },
] as const;
export type Rarity = 0 | 1 | 2 | 3 | 4;

export const WEAR_BANDS = [
  { name: 'Mint', max: 0.07 },
  { name: 'Clean', max: 0.15 },
  { name: 'Ridden', max: 0.38 },
  { name: 'Salted', max: 0.45 },
  { name: 'Weathered', max: 1.0001 },
];
export function wearName(w: number): string {
  return WEAR_BANDS.find((b) => w < b.max)!.name;
}

export interface ItemDef {
  id: string;
  type: ItemType;
  name: string;
  rarity: Rarity;
  series: string; // case id ('' for starter/reward items)
  board?: { shape: 'classic' | 'pin' | 'fish'; pattern: Omit<PatternSpec, 'seed' | 'wear'> };
  trail?: TrailSpec;
  suit?: SuitSpec;
  title?: string;
  banner?: { a: string; b: string; style: number };
  speedo?: { style: string; color: string };
  sticker?: { glyph: number; color: number };
  holdable?: { model: string; finish: FinishSpec };
  wears?: boolean; // whether wear/pattern matter (boards, holdables)
}

export interface CaseDef {
  id: string;
  name: string;
  world: number;
  color: string;
}

export const CASES: CaseDef[] = [
  { id: 'shore', name: 'Shoreline Case', world: 0, color: '#ff6b57' },
  { id: 'under', name: 'Undertow Case', world: 1, color: '#3df5e0' },
  { id: 'storm', name: 'Stormfront Case', world: 2, color: '#ffe11a' },
];

const D: ItemDef[] = [];
const board = (series: string, id: string, name: string, rarity: Rarity, shape: 'classic' | 'pin' | 'fish', kind: number, c1: number, c2: number, c3: number, scale = 1) =>
  D.push({ id, type: 'board', name, rarity, series, board: { shape, pattern: { kind, c1, c2, c3, scale } }, wears: true });
const trail = (series: string, id: string, name: string, rarity: Rarity, c1: number, c2: number, style: number, width = 0.35) =>
  D.push({ id, type: 'trail', name, rarity, series, trail: { c1, c2, style, width } });
const suit = (series: string, id: string, name: string, rarity: Rarity, s: SuitSpec) => D.push({ id, type: 'suit', name, rarity, series, suit: s });
const title = (series: string, id: string, name: string, rarity: Rarity) => D.push({ id, type: 'title', name: `“${name}”`, rarity, series, title: name });
const banner = (series: string, id: string, name: string, rarity: Rarity, a: string, b: string, style: number) => D.push({ id, type: 'banner', name, rarity, series, banner: { a, b, style } });
const speedo = (series: string, id: string, name: string, rarity: Rarity, style: string, color: string) => D.push({ id, type: 'speedo', name, rarity, series, speedo: { style, color } });
const sticker = (series: string, id: string, name: string, rarity: Rarity, glyph: number, color: number) => D.push({ id, type: 'sticker', name, rarity, series, sticker: { glyph, color } });

// starter kit (owned from the start, not in cases)
board('', 'b_starter', 'Driftwood', 0, 'classic', 0, 0xe9dcc3, 0xe9dcc3, 0xe9dcc3);
trail('', 't_starter', 'Spray', 0, 0xffffff, 0x9fe8ff, 0, 0.3);
suit('', 's_starter', 'Rookie', 0, { suit: 0x1d2b3a, accent: 0x29d3c4, helmet: 0xf2f2ee, visor: 0x101418, glove: 0x23272c, boot: 0x2b2f35 });
title('', 'ti_starter', 'Fresh Wax', 0);
banner('', 'ba_starter', 'Harbor', 0, '#16324a', '#0b1a2a', 0);
speedo('', 'sp_starter', 'Plain', 0, 'plain', '#ffffff');
// Everyone carries a stock Flip Comb (like a default knife) so inspecting works from the first run.
D.push({ id: 'h_stock', type: 'holdable', name: 'Flip Comb | Stock', rarity: 0, series: '', holdable: { model: 'flip_comb', finish: { handle: 0x2b2f35, blade: 0xb9c0c8, metal: 0.85, rough: 0.42 } }, wears: false });

// Shoreline
board('shore', 'b_sh_dunes', 'Dunes', 0, 'classic', 1, 0xf4e3c1, 0xe0b97a, 0xffffff, 1.2);
board('shore', 'b_sh_seafoam', 'Seafoam', 0, 'pin', 3, 0xd9fbf6, 0x7fe3d6, 0xffffff);
board('shore', 'b_sh_lagoon', 'Lagoon Fade', 1, 'fish', 5, 0x14b8c4, 0xfff0c8, 0xff9b6b);
board('shore', 'b_sh_reefcheck', 'Reef Check', 1, 'classic', 8, 0x0e6b74, 0x30d1c4, 0xffffff);
board('shore', 'b_sh_shell', 'Mother of Pearl', 2, 'pin', 6, 0xf6eefa, 0xc8e6ff, 0xffd6f2);
board('shore', 'b_sh_sunburst', 'Sunburst', 3, 'fish', 9, 0xffd24a, 0xff7a3d, 0xfff6d0);
trail('shore', 't_sh_mist', 'Sea Mist', 0, 0xc8fff6, 0x5fd0ff, 0);
trail('shore', 't_sh_dots', 'Bubble Line', 1, 0x7ff7ff, 0xffffff, 1);
trail('shore', 't_sh_prism', 'Prism Spray', 2, 0xffffff, 0xffffff, 2, 0.45);
suit('shore', 's_sh_lifeguard', 'Lifeguard', 0, { suit: 0xd8342c, accent: 0xffd34a, helmet: 0xffffff, visor: 0x1b2a3a, glove: 0x222222, boot: 0xd8342c });
suit('shore', 's_sh_coral', 'Coral', 1, { suit: 0xff7a6b, accent: 0xfff0c8, helmet: 0x2fd3c6, visor: 0x0a2a33, glove: 0xfff0c8, boot: 0x1b3a40 });
suit('shore', 's_sh_pearl', 'Pearl Diver', 2, { suit: 0xf3f1ec, accent: 0x9fd8ff, helmet: 0xe9e4ff, visor: 0x7aa7c7, glove: 0xd7d2c6, boot: 0x9fd8ff, metal: 0.6 });
title('shore', 'ti_sh_saltline', 'Salt Line', 0);
title('shore', 'ti_sh_tidecaller', 'Tidecaller', 1);
banner('shore', 'ba_sh_sandbar', 'Sandbar', 0, '#f2d49b', '#e2a35c', 1);
banner('shore', 'ba_sh_shallows', 'Shallows', 1, '#2fd3c6', '#0b5d7a', 2);
speedo('shore', 'sp_sh_lcd', 'Beach LCD', 0, 'lcd', '#b7f5c4');
speedo('shore', 'sp_sh_needle', 'Brass Needle', 1, 'needle', '#ffcf7a');
sticker('shore', 'st_sh_wave', 'Little Wave', 0, 0, 0x2fd3c6);
sticker('shore', 'st_sh_sun', 'Sunny', 1, 1, 0xffc933);

// Undertow
board('under', 'b_un_grid', 'Gridline', 0, 'classic', 8, 0x1a1238, 0x2a1f5c, 0xff4fd8, 1.4);
board('under', 'b_un_static', 'Static', 0, 'pin', 4, 0x2a1f5c, 0x3e2f80, 0x46e6ff);
board('under', 'b_un_synth', 'Synth Stripe', 1, 'classic', 1, 0x150a35, 0xff4fd8, 0x46e6ff);
board('under', 'b_un_vapor', 'Vapor Fade', 1, 'fish', 5, 0xff5fa8, 0x46e6ff, 0xfff04a);
board('under', 'b_un_chev', 'Bass Drop', 2, 'pin', 2, 0x0b0620, 0xff4fd8, 0xffffff);
board('under', 'b_un_abyss', 'Abyssal Marble', 3, 'classic', 6, 0x05030f, 0x46e6ff, 0xff4fd8);
trail('under', 't_un_neon', 'Neon Wake', 0, 0xff4fd8, 0x46e6ff, 0);
trail('under', 't_un_pulse', 'Pulse', 1, 0x46e6ff, 0xff4fd8, 1);
trail('under', 't_un_sparks', 'Sparkler', 2, 0xfff04a, 0xff4fd8, 3, 0.5);
suit('under', 's_un_night', 'Night Shift', 0, { suit: 0x141022, accent: 0xff4fd8, helmet: 0x1f1838, visor: 0x46e6ff, glove: 0x141022, boot: 0x141022 });
suit('under', 's_un_arcade', 'Arcade', 1, { suit: 0x2a1f5c, accent: 0xfff04a, helmet: 0xff4fd8, visor: 0x0b0620, glove: 0x46e6ff, boot: 0x2a1f5c });
suit('under', 's_un_chrome', 'Chrome Siren', 2, { suit: 0xc9ced8, accent: 0xff4fd8, helmet: 0xe6e9f0, visor: 0xff4fd8, glove: 0x8a90a0, boot: 0x3a3f4a, metal: 0.9 });
title('under', 'ti_un_afterhours', 'After Hours', 0);
title('under', 'ti_un_undertow', 'Pulled Under', 1);
banner('under', 'ba_un_grid', 'Grid', 0, '#2a1f5c', '#150a35', 3);
banner('under', 'ba_un_sunset', 'Retro Sunset', 1, '#ff5fa8', '#2a0f4a', 4);
speedo('under', 'sp_un_neon', 'Neon Tube', 0, 'neon', '#ff4fd8');
speedo('under', 'sp_un_nixie', 'Nixie', 1, 'nixie', '#ff9b4a');
sticker('under', 'st_un_bolt', 'Bolt', 0, 2, 0xfff04a);
sticker('under', 'st_un_eye', 'Third Eye', 1, 3, 0xff4fd8);

// Stormfront
board('storm', 'b_st_slate', 'Slate', 0, 'classic', 4, 0x6c7a88, 0x4a5662, 0x9aa6b2);
board('storm', 'b_st_hazard', 'Hazard', 0, 'pin', 1, 0xfff36b, 0x1b2330, 0xfff36b, 1.6);
board('storm', 'b_st_front', 'Cold Front', 1, 'fish', 7, 0xe8edf2, 0x6c7a88, 0xfff36b);
board('storm', 'b_st_rain', 'Rain Check', 1, 'classic', 3, 0x2b3440, 0x9fd8ff, 0xffffff);
board('storm', 'b_st_bolt', 'Strikeline', 2, 'pin', 2, 0x1b2330, 0xfff36b, 0xffffff);
board('storm', 'b_st_eye', 'Eye of the Storm', 3, 'fish', 9, 0x1b2330, 0x6bffb0, 0xfff36b);
trail('storm', 't_st_rain', 'Drizzle', 0, 0x9fd8ff, 0xe8edf2, 1);
trail('storm', 't_st_volt', 'Voltage', 1, 0xfff36b, 0xffffff, 3, 0.4);
trail('storm', 't_st_aurora', 'Aurora', 2, 0x6bffb0, 0x9f7aff, 0, 0.55);
suit('storm', 's_st_slicker', 'Slicker', 0, { suit: 0xfff36b, accent: 0x1b2330, helmet: 0xfff36b, visor: 0x1b2330, glove: 0x1b2330, boot: 0x1b2330 });
suit('storm', 's_st_squall', 'Squall', 1, { suit: 0x3a4654, accent: 0x6bffb0, helmet: 0xe8edf2, visor: 0x6bffb0, glove: 0x2b3440, boot: 0x2b3440 });
suit('storm', 's_st_thunder', 'Thunderhead', 2, { suit: 0x101820, accent: 0xfff36b, helmet: 0x2b3440, visor: 0xfff36b, glove: 0x101820, boot: 0x101820, metal: 0.5 });
title('storm', 'ti_st_squall', 'Squall Chaser', 0);
title('storm', 'ti_st_lightning', 'Lightning Rod', 1);
banner('storm', 'ba_st_cloud', 'Cloudbank', 0, '#7d8a99', '#2b3440', 5);
banner('storm', 'ba_st_bolt', 'Strike', 1, '#fff36b', '#1b2330', 6);
speedo('storm', 'sp_st_baro', 'Barometer', 0, 'needle', '#e8edf2');
speedo('storm', 'sp_st_radar', 'Radar', 1, 'radar', '#6bffb0');
sticker('storm', 'st_st_cloud', 'Raincloud', 0, 4, 0xe8edf2);
sticker('storm', 'st_st_skull', 'Storm Crest', 1, 5, 0xfff36b);

// Golden: holdables, shared by every case. Finishes vary; pattern seed shifts hue a little.
const FINISHES: [string, string, FinishSpec][] = [
  ['tide', 'Tidepool', { handle: 0x1fb6b0, blade: 0xd8e6ea, metal: 0.8, rough: 0.3, kind: 1 }],
  ['ember', 'Ember', { handle: 0xff5a2a, blade: 0xc8c8c8, metal: 0.7, rough: 0.35, kind: 2 }],
  ['pearl', 'Pearl', { handle: 0xf3efe6, blade: 0xe2e6ee, metal: 0.4, rough: 0.2, kind: 3 }],
  ['abyss', 'Abyss', { handle: 0x11122a, blade: 0x5a6cff, metal: 0.9, rough: 0.25, glow: 0.15, kind: 4 }],
  ['gilt', 'Gilt', { handle: 0xd9a52b, blade: 0xf1e3b0, metal: 1, rough: 0.18, kind: 5 }],
];
const HOLDABLES: [string, string][] = [
  ['flip_comb', 'Flip Comb'],
  ['hook_key', 'Hook Key'],
  ['fin_folder', 'Fin Folder'],
];
for (const [model, mname] of HOLDABLES)
  for (const [fid, fname, f] of FINISHES)
    D.push({ id: `h_${model}_${fid}`, type: 'holdable', name: `${mname} | ${fname}`, rarity: 4, series: '*', holdable: { model, finish: f }, wears: true });

// Tsunami extras per series (rare titles/banners with animated styles)
title('shore', 'ti_sh_legend', 'Glassmaker', 3);
title('under', 'ti_un_legend', 'Undertow Royalty', 3);
title('storm', 'ti_st_legend', 'Eye Walker', 3);

// Season One free pass rewards
board('season', 'b_season1', 'Season One', 3, 'pin', 7, 0x0b1020, 0x2fd3c6, 0xffc933);
trail('season', 't_season1', 'First Light', 2, 0xffc933, 0x2fd3c6, 0, 0.5);
title('season', 'ti_season1', 'Season One', 2);

export const ITEMS: ItemDef[] = D;
export const ITEM = new Map(D.map((d) => [d.id, d]));
export const STARTER_IDS = D.filter((d) => d.series === '').map((d) => d.id);

/** Items a case can give, grouped by rarity. Golden = every holdable. */
export function casePool(caseId: string): ItemDef[][] {
  const pool: ItemDef[][] = [[], [], [], [], []];
  for (const d of D) {
    if (d.series === caseId) pool[d.rarity].push(d);
    else if (d.series === '*') pool[4].push(d);
  }
  return pool;
}
