// Per-world looks. Ramp shapes never change between worlds so skill transfers; colour, sky,
// fog and glow do.
export interface Theme {
  name: string;
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  sunColor: number;
  sunDir: [number, number, number];
  fog: number;
  fogNear: number; // metres
  fogFar: number;
  rampTop: number; // face colour near the ridge
  rampBottom: number; // face colour near the base
  rampSide: number; // underside/caps
  ridge: number; // ridge line
  stripe: number; // speed stripes
  hidden: number; // hidden-line ramps glow
  glow: number; // emissive accents on kit pieces
  rock: number;
  crystal: number;
  stars: number; // 0..1
  ambient: number;
}

export const THEMES: Theme[] = [
  {
    name: 'Shallows',
    skyTop: 0x2b7fd6, skyHorizon: 0xbfe8ff, skyBottom: 0x5fc7d8,
    sunColor: 0xfff1d0, sunDir: [0.4, 0.8, 0.3],
    fog: 0xa9dcef, fogNear: 260, fogFar: 1500,
    rampTop: 0xf4f1e8, rampBottom: 0x1fb6b0, rampSide: 0x14707a,
    ridge: 0xffffff, stripe: 0x0d8f95, hidden: 0xffc94a, glow: 0x3ff3ff,
    rock: 0xd9c49a, crystal: 0x7ff0ff, stars: 0, ambient: 0.55,
  },
  {
    name: 'Undertow',
    skyTop: 0x150a35, skyHorizon: 0xff5fa8, skyBottom: 0x2a0f4a,
    sunColor: 0xffb0d0, sunDir: [-0.5, 0.25, 0.6],
    fog: 0x5a2063, fogNear: 220, fogFar: 1300,
    rampTop: 0x2a1f5c, rampBottom: 0x120a2e, rampSide: 0x0a0620,
    ridge: 0xff4fd8, stripe: 0x46e6ff, hidden: 0xfff04a, glow: 0xff4fd8,
    rock: 0x3d2a66, crystal: 0xff7ae0, stars: 0.6, ambient: 0.45,
  },
  {
    name: 'Stormfront',
    skyTop: 0x1b2330, skyHorizon: 0x7d8a99, skyBottom: 0x2b3440,
    sunColor: 0xdfe8ff, sunDir: [0.2, 0.9, -0.3],
    fog: 0x56606d, fogNear: 180, fogFar: 1100,
    rampTop: 0xe8edf2, rampBottom: 0x6c7a88, rampSide: 0x333c47,
    ridge: 0xfff36b, stripe: 0x2f3a46, hidden: 0x6bffb0, glow: 0xfff36b,
    rock: 0x4a525c, crystal: 0xcfe8ff, stars: 0.15, ambient: 0.5,
  },
  {
    name: 'Daybreak',
    skyTop: 0x3a4f9a, skyHorizon: 0xffb27a, skyBottom: 0xd77a6a,
    sunColor: 0xffd2a0, sunDir: [0.7, 0.18, 0.2],
    fog: 0xf0a88a, fogNear: 240, fogFar: 1400,
    rampTop: 0xfff3e2, rampBottom: 0xe2665a, rampSide: 0x8a3a44,
    ridge: 0xfffbe0, stripe: 0xb84a4a, hidden: 0x8affff, glow: 0xffd36b,
    rock: 0xa86a5a, crystal: 0xffe0a0, stars: 0.05, ambient: 0.55,
  },
];
