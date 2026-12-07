// Physics constants (Source units: 1 u = 1 inch = 0.0254 m, seconds).
// These change the simulation, so runs record PHYS_VERSION and a hash of any edited values;
// times set with edited physics are marked "custom" and never compete with normal times.

export const PHYS_VERSION = 1;
export const TICK_HZ = 100;
export const DT = 1 / TICK_HZ;

export interface Phys {
  gravity: number;
  airAccelerate: number; // sv_airaccelerate
  airWishCap: number; // air wishspeed cap (30 in Source)
  accelerate: number; // ground sv_accelerate
  friction: number;
  stopSpeed: number;
  maxSpeed: number; // wishspeed (sv_maxspeed)
  maxVelocity: number; // per-axis clamp (sv_maxvelocity)
  surfNormalZ: number; // planes with n.z below this are surfable (not walkable)
  hullHalf: [number, number, number]; // 16,16,36 (32x32x72 hull)
  launchSpeed: number; // spawn speed along the route
  // assist layer, applied scaled by the run's assist level (0..1)
  assistMagnet: number; // 0..1 how hard the wish direction is pulled into the face
  assistAlignRate: number; // yaw units per tick toward the next ramp when hands-off in air
  assistSpeedFloor: number; // u/s horizontal floor at 100% assist
  assistStrafe: number; // 0..1 blend toward the ideal air-strafe direction while turning
}

export const PHYS_DEFAULT: Phys = {
  gravity: 800,
  airAccelerate: 150,
  airWishCap: 30,
  accelerate: 5.5,
  friction: 5.2,
  stopSpeed: 80,
  maxSpeed: 250,
  maxVelocity: 3500,
  surfNormalZ: 0.7,
  hullHalf: [16, 16, 36],
  launchSpeed: 520,
  assistMagnet: 1,
  assistAlignRate: 160,
  assistSpeedFloor: 650,
  assistStrafe: 0.7,
};

export function physHash(p: Phys): number {
  const s = JSON.stringify(p);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
export const PHYS_DEFAULT_HASH = physHash(PHYS_DEFAULT);
