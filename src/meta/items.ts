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
  banner?: { a: string; b: string; style: number; anim?: boolean };
  speedo?: { style: string; color: string };
  sticker?: { glyph: number; color: number; finish?: number; cut?: boolean };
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
const board = (series: string, id: string, name: string, rarity: Rarity, shape: 'classic' | 'pin' | 'fish', kind: number, c1: number, c2: number, c3: number, scale = 1, fx = 0) =>
  D.push({ id, type: 'board', name, rarity, series, board: { shape, pattern: { kind, c1, c2, c3, scale, ...(fx ? { fx } : {}) } }, wears: true });
const trail = (series: string, id: string, name: string, rarity: Rarity, c1: number, c2: number, style: number, width = 0.35) =>
  D.push({ id, type: 'trail', name, rarity, series, trail: { c1, c2, style, width } });
const suit = (series: string, id: string, name: string, rarity: Rarity, s: SuitSpec) => D.push({ id, type: 'suit', name, rarity, series, suit: s });
const title = (series: string, id: string, name: string, rarity: Rarity) => D.push({ id, type: 'title', name: `“${name}”`, rarity, series, title: name });
const banner = (series: string, id: string, name: string, rarity: Rarity, a: string, b: string, style: number, anim = false) => D.push({ id, type: 'banner', name, rarity, series, banner: { a, b, style, ...(anim ? { anim } : {}) } });
const speedo = (series: string, id: string, name: string, rarity: Rarity, style: string, color: string) => D.push({ id, type: 'speedo', name, rarity, series, speedo: { style, color } });
/** finish: 0 vinyl, 1 holo, 2 gold foil; cut: die-cut round the glyph instead of a disc. */
const sticker = (series: string, id: string, name: string, rarity: Rarity, glyph: number, color: number, finish = 0, cut = false) =>
  D.push({ id, type: 'sticker', name, rarity, series, sticker: { glyph, color, ...(finish ? { finish } : {}), ...(cut ? { cut } : {}) } });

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
board('shore', 'b_sh_sunburst', 'Sunburst', 3, 'fish', 9, 0xffd24a, 0xff7a3d, 0xffd88a, 1, 3);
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
// Shoreline, second wave: woodwork and aloha prints, a holo hibiscus deck, a cresting trail
board('shore', 'b_sh_redwood', 'Redwood Stringer', 0, 'classic', 11, 0xe9d3a6, 0x8a3b22, 0x3a1a10);
board('shore', 'b_sh_towel', 'Beach Towel', 0, 'pin', 1, 0xff7a6b, 0xfff0c8, 0x2fd3c6, 0.8);
board('shore', 'b_sh_aloha', 'Aloha', 1, 'fish', 10, 0x0e6b74, 0xff6b57, 0x3fae6a);
board('shore', 'b_sh_chart', 'Chart Room', 1, 'classic', 14, 0x0b4f6c, 0x8fe3d6, 0xfff6e0);
board('shore', 'b_sh_halftone', 'Halftone Sun', 2, 'pin', 12, 0xfff0c8, 0xff7a3d, 0xffc933);
board('shore', 'b_sh_hibiscus', 'Hibiscus Holo', 3, 'classic', 10, 0x16243f, 0xff5f8f, 0x2fae7a, 0.9, 1);
trail('shore', 't_sh_sand', 'Sandspray', 0, 0xfff0c8, 0xe0b97a, 0, 0.32);
trail('shore', 't_sh_bubbles', 'Bubble Trouble', 1, 0x9ff7ff, 0xffffff, 6, 0.5);
trail('shore', 't_sh_crest', 'Crest of the Wave', 3, 0x2fd3c6, 0x0b5d7a, 8, 0.62);
suit('shore', 's_sh_aloha', 'Aloha Shirt', 1, { suit: 0x1fb6b0, accent: 0xfff0c8, helmet: 0xffffff, visor: 0x0a2a33, glove: 0x1fb6b0, boot: 0x0a2a33, print: { kind: 10, c1: 0x1fb6b0, c2: 0xfff0c8, c3: 0x2f8f4e } });
suit('shore', 's_sh_royale', 'Pearl Royale', 3, { suit: 0xf6eefa, accent: 0xffc933, helmet: 0xf3efe6, visor: 0x7aa7c7, glove: 0xf3efe6, boot: 0xffc933, metal: 0.7, fx: 1, print: { kind: 15, c1: 0xf6eefa, c2: 0xd8e8ff, c3: 0xffd6f2, scale: 1.2 } });
title('shore', 'ti_sh_dawn', 'Dawn Patrol', 0);
title('shore', 'ti_sh_waxpoet', 'Wax Poet', 1);
title('shore', 'ti_sh_barrel', 'Barrel Hunter', 2);
banner('shore', 'ba_sh_scales', 'Seigaiha', 1, '#2fd3c6', '#0b5d7a', 7);
banner('shore', 'ba_sh_golden', 'Golden Hour', 2, '#ffc933', '#ff6b57', 8, true);
speedo('shore', 'sp_sh_tide', 'Tide Gauge', 2, 'tide', '#2fd3c6');
sticker('shore', 'st_sh_palm', 'Palm', 0, 6, 0x2f8f4e, 0, true);
sticker('shore', 'st_sh_turtle', 'Sea Turtle', 1, 7, 0x1fb6b0);
sticker('shore', 'st_sh_nautilus', 'Holo Nautilus', 2, 8, 0xff7a6b, 1, true);
sticker('shore', 'st_sh_goldcrest', 'Gold Crest', 3, 18, 0xffc933, 2, true);

// Undertow
board('under', 'b_un_grid', 'Gridline', 0, 'classic', 8, 0x1a1238, 0x2a1f5c, 0xff4fd8, 1.4);
board('under', 'b_un_static', 'Static', 0, 'pin', 4, 0x2a1f5c, 0x3e2f80, 0x46e6ff);
board('under', 'b_un_synth', 'Synth Stripe', 1, 'classic', 1, 0x150a35, 0xff4fd8, 0x46e6ff);
board('under', 'b_un_vapor', 'Vapor Fade', 1, 'fish', 5, 0xff5fa8, 0x46e6ff, 0xfff04a);
board('under', 'b_un_chev', 'Bass Drop', 2, 'pin', 2, 0x0b0620, 0xff4fd8, 0xffffff);
board('under', 'b_un_abyss', 'Abyssal Marble', 3, 'classic', 6, 0x05030f, 0x1a3d6e, 0xff4fd8, 1, 2);
trail('under', 't_un_neon', 'Neon Wake', 0, 0xff4fd8, 0x46e6ff, 0);
trail('under', 't_un_pulse', 'Pulse', 1, 0x46e6ff, 0xff4fd8, 1);
trail('under', 't_un_sparks', 'Sparkler', 2, 0xfff04a, 0xff4fd8, 3, 0.5);
suit('under', 's_un_night', 'Night Shift', 0, { suit: 0x141022, accent: 0xff4fd8, helmet: 0x1f1838, visor: 0x46e6ff, glove: 0x141022, boot: 0x141022 });
suit('under', 's_un_arcade', 'Arcade', 1, { suit: 0x2a1f5c, accent: 0xfff04a, helmet: 0xff4fd8, visor: 0x0b0620, glove: 0x46e6ff, boot: 0x2a1f5c });
suit('under', 's_un_chrome', 'Chrome Siren', 2, { suit: 0xc9ced8, accent: 0xff4fd8, helmet: 0xe6e9f0, visor: 0xff4fd8, glove: 0x8a90a0, boot: 0x3a3f4a, metal: 0.9, fx: 3 });
title('under', 'ti_un_afterhours', 'After Hours', 0);
title('under', 'ti_un_undertow', 'Pulled Under', 1);
banner('under', 'ba_un_grid', 'Grid', 0, '#2a1f5c', '#150a35', 3);
banner('under', 'ba_un_sunset', 'Retro Sunset', 1, '#ff5fa8', '#2a0f4a', 4);
speedo('under', 'sp_un_neon', 'Neon Tube', 0, 'neon', '#ff4fd8');
speedo('under', 'sp_un_nixie', 'Nixie', 1, 'nixie', '#ff9b4a');
sticker('under', 'st_un_bolt', 'Bolt', 0, 2, 0xfff04a);
sticker('under', 'st_un_eye', 'Third Eye', 1, 3, 0xff4fd8);
// Undertow, second wave: charts and scales of the deep, a glowing plankton deck, a comet trail
board('under', 'b_un_contour', 'Deep Contour', 0, 'classic', 14, 0x0b0620, 0x2a1f5c, 0x46e6ff);
board('under', 'b_un_scales', 'Night Scales', 0, 'pin', 15, 0x150a35, 0x2a1f5c, 0xff4fd8);
board('under', 'b_un_tiedye', 'Tide Dye', 1, 'fish', 16, 0xff5fa8, 0x46e6ff, 0xfff04a);
board('under', 'b_un_screen', 'Midnight Screen', 1, 'classic', 12, 0x150a35, 0x46e6ff, 0xff4fd8);
board('under', 'b_un_resin', 'Acid Splash', 2, 'pin', 18, 0x2a1f5c, 0xff4fd8, 0x46e6ff);
board('under', 'b_un_plankton', 'Bioluminescence', 3, 'classic', 20, 0x04030c, 0x2bb8d8, 0x9ffcff, 1, 2);
trail('under', 't_un_glow', 'Glowworm', 0, 0x46e6ff, 0x2a1f5c, 3, 0.4);
trail('under', 't_un_helix', 'Twin Current', 1, 0xff4fd8, 0x46e6ff, 4, 0.55);
trail('under', 't_un_comet', 'Shooting Star', 3, 0xfff04a, 0xff4fd8, 7, 0.5);
suit('under', 's_un_camo', 'Deep Camo', 1, { suit: 0x150a35, accent: 0x46e6ff, helmet: 0x1f1838, visor: 0x46e6ff, glove: 0x150a35, boot: 0x150a35, print: { kind: 4, c1: 0x150a35, c2: 0x2a1f5c, c3: 0x3b6f9a, scale: 1.3 } });
suit('under', 's_un_biolume', 'Bioluminant', 3, { suit: 0x05030f, accent: 0x46e6ff, helmet: 0x101418, visor: 0x46e6ff, glove: 0x05030f, boot: 0x05030f, fx: 2, print: { kind: 20, c1: 0x07051a, c2: 0x1f8fb0, c3: 0x9ffcff, scale: 0.8 } });
title('under', 'ti_un_owl', 'Night Owl', 0);
title('under', 'ti_un_diver', 'Deep Diver', 1);
title('under', 'ti_un_biolume', 'Bioluminescent', 2);
banner('under', 'ba_un_plankton', 'Plankton', 1, '#1a1048', '#05030f', 11);
banner('under', 'ba_un_palms', 'Night Palms', 2, '#ff5fa8', '#2a0f4a', 10, true);
speedo('under', 'sp_un_chrome', 'Chrome Line', 2, 'chrome', '#ff4fd8');
sticker('under', 'st_un_jelly', 'Jellyfish', 0, 9, 0xff4fd8, 0, true);
sticker('under', 'st_un_octo', 'Octopus', 1, 10, 0x46e6ff);
sticker('under', 'st_un_star', 'Holo Sea Star', 2, 11, 0xfff04a, 1, true);
sticker('under', 'st_un_goldeye', 'Gilded Eye', 3, 3, 0xffc933, 2);

// Stormfront
board('storm', 'b_st_slate', 'Slate', 0, 'classic', 4, 0x6c7a88, 0x4a5662, 0x9aa6b2);
board('storm', 'b_st_hazard', 'Hazard', 0, 'pin', 1, 0xfff36b, 0x1b2330, 0xfff36b, 1.6);
board('storm', 'b_st_front', 'Cold Front', 1, 'fish', 7, 0xe8edf2, 0x6c7a88, 0xfff36b);
board('storm', 'b_st_rain', 'Rain Check', 1, 'classic', 3, 0x2b3440, 0x9fd8ff, 0xffffff);
board('storm', 'b_st_bolt', 'Strikeline', 2, 'pin', 2, 0x1b2330, 0xfff36b, 0xffffff);
board('storm', 'b_st_eye', 'Eye of the Storm', 3, 'fish', 9, 0x1b2330, 0x6bffb0, 0xfff36b, 1, 1);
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
// Stormfront, second wave: weather charts and hot-rod flames, a living lightning deck, chain lightning
board('storm', 'b_st_isobar', 'Isobars', 0, 'classic', 14, 0xe8edf2, 0xb8c2cc, 0x2b3440);
board('storm', 'b_st_tiger', 'Tiger Shark', 0, 'pin', 17, 0x6c7a88, 0x1b2330, 0xe8edf2);
board('storm', 'b_st_flames', 'Flamejob', 1, 'classic', 13, 0x1b2330, 0xff6b2c, 0xfff36b);
board('storm', 'b_st_plank', 'Storm Plank', 1, 'fish', 11, 0xa9b3bd, 0x2b3440, 0xfff36b);
board('storm', 'b_st_hail', 'Hail Scales', 2, 'pin', 15, 0x2b3440, 0x4a5662, 0xfff36b);
board('storm', 'b_st_living', 'Living Lightning', 3, 'classic', 19, 0x0c121a, 0x3a4654, 0xfff36b, 1, 2);
trail('storm', 't_st_sleet', 'Sleet', 0, 0xe8edf2, 0x9aa6b2, 1, 0.3);
trail('storm', 't_st_ink', 'Ink Squall', 1, 0x8fa3b8, 0x1b2330, 9, 0.5);
trail('storm', 't_st_chain', 'Chain Lightning', 3, 0xfff36b, 0x9fd8ff, 5, 0.7);
suit('storm', 's_st_hazard', 'Hazard Stripe', 1, { suit: 0x1b2330, accent: 0xfff36b, helmet: 0xfff36b, visor: 0x1b2330, glove: 0x1b2330, boot: 0x1b2330, print: { kind: 1, c1: 0x1b2330, c2: 0xfff36b, c3: 0xffffff, scale: 1.2 } });
suit('storm', 's_st_rider', 'Stormrider', 3, { suit: 0x101820, accent: 0xfff36b, helmet: 0x2b3440, visor: 0xfff36b, glove: 0x101820, boot: 0x101820, metal: 0.6, fx: 2, print: { kind: 17, c1: 0x2b3440, c2: 0x101820, c3: 0xfff36b } });
title('storm', 'ti_st_rain', 'Rain Dancer', 0);
title('storm', 'ti_st_thunder', 'Thunder Child', 1);
title('storm', 'ti_st_gale', 'Gale Force', 2);
banner('storm', 'ba_st_isobar', 'Isobars', 1, '#7d8a99', '#2b3440', 9);
banner('storm', 'ba_st_static', 'Static Front', 2, '#3a4654', '#101820', 12, true);
speedo('storm', 'sp_st_flap', 'Split Flap', 2, 'flap', '#fff36b');
sticker('storm', 'st_st_gull', 'Seagull', 0, 12, 0xe8edf2, 0, true);
sticker('storm', 'st_st_light', 'Lighthouse', 1, 13, 0xfff36b);
sticker('storm', 'st_st_holobolt', 'Holo Bolt', 2, 2, 0x9fd8ff, 1);
sticker('storm', 'st_st_roger', 'Jolly Roger', 3, 14, 0xffc933, 2, true);

// Golden: holdables, shared by every case. Every model comes in every finish; the pattern seed
// shifts hue a little and, on three finishes, sets a trait worth chasing (finishTrait below).
export const FINISHES: [string, string, FinishSpec][] = [
  ['tide', 'Tidepool', { handle: 0x1fb6b0, blade: 0xd8e6ea, metal: 0.8, rough: 0.3, kind: 1 }],
  ['ember', 'Ember', { handle: 0xff5a2a, blade: 0xc8c8c8, metal: 0.7, rough: 0.35, kind: 2 }],
  ['pearl', 'Pearl', { handle: 0xf3efe6, blade: 0xe2e6ee, metal: 0.4, rough: 0.2, kind: 3 }],
  ['abyss', 'Abyss', { handle: 0x11122a, blade: 0x5a6cff, metal: 0.9, rough: 0.25, glow: 0.15, kind: 4 }],
  ['gilt', 'Gilt', { handle: 0xd9a52b, blade: 0xf1e3b0, metal: 1, rough: 0.18, kind: 5 }],
  ['glass', 'Tidal Glass', { handle: 0x17131f, blade: 0x14708c, blade2: 0x6d3cff, metal: 0.85, rough: 0.14, kind: 6 }],
  ['fade', 'Sunset Fade', { handle: 0x1d1622, blade: 0xffffff, metal: 0.9, rough: 0.2, kind: 7 }],
  ['salt', 'Salt Fired', { handle: 0x2b2420, blade: 0xbab2a2, metal: 0.95, rough: 0.3, kind: 8 }],
  ['storm', 'Stormglass', { handle: 0x10151b, blade: 0xffe36b, metal: 0.6, rough: 0.12, kind: 9 }],
];
export const HOLDABLES: [string, string][] = [
  ['flip_comb', 'Flip Comb'],
  ['hook_key', 'Hook Key'],
  ['fin_folder', 'Fin Folder'],
  ['trident_fan', 'Trident Fan'],
  ['doubloon', 'Doubloon'],
  ['tide_yo', 'Tide Yo'],
];
for (const [model, mname] of HOLDABLES)
  for (const [fid, fname, f] of FINISHES)
    D.push({ id: `h_${model}_${fid}`, type: 'holdable', name: `${mname} | ${fname}`, rarity: 4, series: '*', holdable: { model, finish: f }, wears: true });

// Tsunami extras per series (rare titles/banners with animated styles)
title('shore', 'ti_sh_legend', 'Glassmaker', 3);
title('under', 'ti_un_legend', 'Undertow Royalty', 3);
title('storm', 'ti_st_legend', 'Eye Walker', 3);

// Season One free pass rewards
board('season', 'b_season1', 'Season One', 3, 'pin', 7, 0x0b1020, 0x2fd3c6, 0xffc933, 1, 3);
trail('season', 't_season1', 'First Light', 2, 0xffc933, 0x2fd3c6, 0, 0.5);
title('season', 'ti_season1', 'Season One', 2);

export const ITEMS: ItemDef[] = D;

/** A seed-set trait on a holdable finish: the phase of Tidal Glass (with three rare gems), the fade
 *  share of Sunset Fade, the blue share of Salt Fired. `gem` marks the ones worth shouting about. */
export interface FinishTrait {
  label: string;
  gem: boolean;
  blade?: number;
  blade2?: number;
  amt?: number;
}
const PHASES: { label: string; blade: number; blade2: number }[] = [
  { label: 'Phase 1', blade: 0x14708c, blade2: 0x6d3cff },
  { label: 'Phase 2', blade: 0x7b2fd6, blade2: 0xff4fa3 },
  { label: 'Phase 3', blade: 0x138a64, blade2: 0xf2c14e },
  { label: 'Phase 4', blade: 0x1c4fd8, blade2: 0x3fe0ff },
];
// quantiles of the Salt Fired noise field (k / 20), measured from a port of the shader's noise:
// a blue share b paints the blade blue below the threshold SALT_Q(b)
const SALT_Q = [0.0255, 0.2492, 0.3012, 0.3376, 0.3679, 0.3949, 0.4198, 0.443, 0.4653, 0.487, 0.5084, 0.5292, 0.5507, 0.5728, 0.5955, 0.62, 0.6469, 0.6769, 0.7136, 0.7634, 0.9856];
function saltThreshold(b: number): number {
  const x = Math.max(0, Math.min(1, b)) * 20;
  const i = Math.min(19, Math.floor(x));
  return SALT_Q[i] + (SALT_Q[i + 1] - SALT_Q[i]) * (x - i);
}
/** The seed scrambled so neighbouring pattern numbers do not share a trait. 0..999. */
export const traitRoll = (seed: number) => (seed * 7919 + 104729) % 1000;
export function finishTrait(kind: number | undefined, seed: number): FinishTrait | null {
  const k = traitRoll(seed);
  const u = k / 999;
  if (kind === 6) {
    if (k < 10) return { label: 'Red Tide', gem: true, blade: 0xa80d27, blade2: 0xff3552 };
    if (k < 22) return { label: 'Bluewater', gem: true, blade: 0x0a2bb0, blade2: 0x2f86ff };
    if (k < 30) return { label: 'Black Pearl', gem: true, blade: 0x160b25, blade2: 0x2b5a7a, amt: 1 };
    return { ...PHASES[k % 4], gem: false };
  }
  if (kind === 7) {
    const fade = 80 + 20 * u ** 3;
    return { label: `Fade ${Math.floor(fade)}%`, gem: fade >= 99, amt: fade / 100 };
  }
  if (kind === 8) {
    const blue = 0.12 + 0.68 * u ** 4;
    const pct = Math.round(blue * 100);
    return { label: pct >= 70 ? `Blue Gem ${pct}%` : `${pct}% blue`, gem: pct >= 70, amt: saltThreshold(blue) };
  }
  return null;
}
/** The trait of an owned holdable, or null. */
export function itemTrait(d: ItemDef | undefined, seed: number): FinishTrait | null {
  return d?.holdable && d.rarity === 4 ? finishTrait(d.holdable.finish.kind, seed) : null;
}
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
