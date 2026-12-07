// Per-world looks: five inks and one accent each (docs/ART.md "World palettes"). Ramp shapes never
// change between worlds so skill transfers; colour, sky, light and scenery do. Every world colour
// in the game comes from here. Fog always equals the horizon haze, and rarity colours never appear.
export interface Theme {
  name: string;
  // sky
  skyTop: number;
  skyMid: number;
  skyHorizon: number; // equals fog
  skyBottom: number;
  skyBands: number; // 0 = smooth gradient; n = screenprint bands
  sunColor: number;
  sunDir: [number, number, number];
  sunSize: number; // disc radius, radians
  cloud: number;
  cloudShade: number;
  cloudCover: number; // 0..1
  stars: number; // 0..1
  lightning?: boolean; // distant flashes in the cloud deck
  // atmosphere and light
  fog: number;
  fogNear: number; // metres
  fogFar: number;
  ambient: number; // 0..1 share of light that is sky fill
  sunIntensity: number;
  rim: number; // rim light strength (sky colour)
  bands: number; // light bands on models
  // sea
  seaDeep: number;
  seaShallow: number;
  seaSky: number; // reflected at grazing angles
  // ramps
  rampTop: number; // lit upper face
  rampBottom: number; // wave colour down the face
  rampSide: number; // underside and caps
  ridge: number; // foam lip
  lipGlow: number; // 0..1 how much the lip glows (night)
  stripe: number;
  hidden: number; // hidden-line ramps
  // scenery and course kit (material names in docs/ASSETS.md)
  accent: number; // the one accent: gates, lamps, trims
  rock: number;
  rockDark: number;
  cap: number;
  foam: number;
  paint: number;
  wood: number;
  metal: number;
  /** Scenery pieces this world raises from the sea (kit.glb names), most common first. */
  scenery: string[];
}

export const THEMES: Theme[] = [
  {
    name: 'Shallows',
    skyTop: 0x2f86d1, skyMid: 0x74bde3, skyHorizon: 0xc4e8e6, skyBottom: 0x8fcfd0, skyBands: 0,
    sunColor: 0xfff2d2, sunDir: [0.35, 0.75, 0.45], sunSize: 0.03,
    cloud: 0xffffff, cloudShade: 0xb7d9e2, cloudCover: 0.38, stars: 0,
    fog: 0xc4e8e6, fogNear: 220, fogFar: 1500, ambient: 0.5, sunIntensity: 2.4, rim: 0.2, bands: 3,
    seaDeep: 0x0b5e6e, seaShallow: 0x1c9a9e, seaSky: 0xc4e8e6,
    rampTop: 0xf5eedd, rampBottom: 0x2aa6a8, rampSide: 0x0f4c58, ridge: 0xffffff, lipGlow: 0, stripe: 0x167f86, hidden: 0xff6b57,
    accent: 0xff6b57, rock: 0xc9b48e, rockDark: 0x8c7458, cap: 0xf4efe2, foam: 0xffffff, paint: 0xf6f3ea, wood: 0x9c7650, metal: 0x55606a,
    scenery: ['sea_stack_a', 'sea_stack_c', 'sea_stack_b', 'rock_arch', 'lighthouse'],
  },
  {
    name: 'Undertow',
    skyTop: 0x0b0f2e, skyMid: 0x1e1a4f, skyHorizon: 0x34295f, skyBottom: 0x120e2a, skyBands: 0,
    sunColor: 0xdce6ff, sunDir: [-0.45, 0.42, 0.55], sunSize: 0.05,
    cloud: 0x3b3470, cloudShade: 0x1b1740, cloudCover: 0.3, stars: 0.7,
    fog: 0x34295f, fogNear: 200, fogFar: 1300, ambient: 0.62, sunIntensity: 1.6, rim: 0.35, bands: 3,
    seaDeep: 0x05071a, seaShallow: 0x101a3a, seaSky: 0x34295f,
    rampTop: 0x7276b8, rampBottom: 0x2c2d66, rampSide: 0x0a0b22, ridge: 0x8afff2, lipGlow: 0.55, stripe: 0x5b5fb0, hidden: 0x3df5e0,
    accent: 0x3df5e0, rock: 0x2e2e5a, rockDark: 0x1a1a3a, cap: 0x5a5fa0, foam: 0x8afff2, paint: 0x8a8fc8, wood: 0x3a3050, metal: 0x40466a,
    scenery: ['coral_spire', 'sea_stack_a', 'coral_spire', 'sea_stack_c', 'rock_arch'],
  },
  {
    name: 'Stormfront',
    skyTop: 0x39434d, skyMid: 0x5f6b70, skyHorizon: 0x8c9890, skyBottom: 0x5a6660, skyBands: 0,
    sunColor: 0xe6ecef, sunDir: [0.15, 0.85, -0.35], sunSize: 0.025,
    cloud: 0x9ba5a3, cloudShade: 0x4f5a58, cloudCover: 0.72, stars: 0, lightning: true,
    fog: 0x8c9890, fogNear: 170, fogFar: 1150, ambient: 0.6, sunIntensity: 1.9, rim: 0.18, bands: 3,
    seaDeep: 0x1e2a2a, seaShallow: 0x34443f, seaSky: 0x8c9890,
    rampTop: 0xe9e5d8, rampBottom: 0x6f7c7a, rampSide: 0x2a2f33, ridge: 0xffffff, lipGlow: 0, stripe: 0x4b5654, hidden: 0xffe11a,
    accent: 0xffe11a, rock: 0x4a5052, rockDark: 0x2e3335, cap: 0x8d9692, foam: 0xe8eeec, paint: 0xdcdcd4, wood: 0x5c5248, metal: 0x3e4447,
    scenery: ['basalt_stack', 'sea_stack_b', 'basalt_stack', 'sea_stack_a', 'lighthouse'],
  },
  {
    name: 'Daybreak',
    skyTop: 0xb8336a, skyMid: 0xf26b38, skyHorizon: 0xffc46b, skyBottom: 0xe88a5a, skyBands: 7,
    sunColor: 0xfff0c2, sunDir: [0.6, 0.16, 0.35], sunSize: 0.07,
    cloud: 0xffd7a8, cloudShade: 0xd0607a, cloudCover: 0.3, stars: 0.05,
    fog: 0xffc46b, fogNear: 220, fogFar: 1400, ambient: 0.55, sunIntensity: 2.2, rim: 0.25, bands: 3,
    seaDeep: 0x3a1840, seaShallow: 0x6e2c5c, seaSky: 0xffb070,
    rampTop: 0xfff0d4, rampBottom: 0xe0624e, rampSide: 0x5a1e2e, ridge: 0xfff8e8, lipGlow: 0, stripe: 0xb8336a, hidden: 0x23c6b6,
    accent: 0x23c6b6, rock: 0xb0564e, rockDark: 0x6e2a3a, cap: 0xffe1b0, foam: 0xfff4e0, paint: 0xfff0de, wood: 0x7a4a3a, metal: 0x5a3a48,
    scenery: ['sea_stack_c', 'sea_stack_a', 'rock_arch', 'sea_stack_b', 'lighthouse'],
  },
];
