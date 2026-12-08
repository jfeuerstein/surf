// Every feel, control and camera constant in one place. The on-phone tuning sheet edits these live
// and stores them; "Reset" brings back these defaults.
import { PHYS_DEFAULT, Phys } from '../sim/phys';

export interface Tuning {
  scheme: 'thumb' | 'side';
  thumbMode: 'rate' | 'drag';
  rateMax: number; // deg/s at full thumb offset (rate mode)
  curve: number; // response exponent: 1 linear, 2 soft centre
  deadzone: number; // px around the anchor that means "grip, no turn"
  fullOffset: number; // px offset for full rate
  hardFrac: number; // fraction of full offset that counts as a hard steer (launch)
  dragSens: number; // deg per px (drag mode)
  sideRate: number; // deg/s turn while a side is held (side scheme)
  sideHardMs: number; // hold this long on one side to launch (side scheme)
  edgeGuard: number; // px at the left/right edges where touches are ignored
  touchTop: number; // fraction of screen height where the thumb zone starts
  invert: boolean;
  leftHand: boolean;
  cam: 'chase' | 'first';
  chaseDist: number; // m behind
  chaseHeight: number; // m above
  chaseLook: number; // m ahead of the rider the camera aims at
  chasePitch: number; // extra degrees of downward pitch
  chaseLag: number; // yaw follow time constant, s
  fovBase: number;
  fovMax: number;
  fovSpeedLo: number; // u/s where FOV starts widening
  fovSpeedHi: number;
  fpPitch: number; // first-person look-down, degrees
  fpRoll: number; // degrees of roll per 100 deg/s of turn
  assist: number; // 0..100, stored with every time
  quality: 'high' | 'medium' | 'low' | 'battery';
  reducedMotion: boolean;
  showFps: boolean;
  coach: boolean; // live tips and the height meter in runs
  haptics: boolean;
  sfx: number; // 0..1
}

export const TUNING_DEFAULT: Tuning = {
  scheme: 'thumb',
  thumbMode: 'rate',
  rateMax: 220,
  curve: 1.6,
  deadzone: 14,
  fullOffset: 120,
  hardFrac: 0.82,
  dragSens: 0.32,
  sideRate: 95,
  sideHardMs: 260,
  edgeGuard: 18,
  touchTop: 0.42,
  invert: false,
  leftHand: false,
  cam: 'chase',
  chaseDist: 5.2,
  chaseHeight: 2.6,
  chaseLook: 7,
  chasePitch: 6,
  chaseLag: 0.12,
  fovBase: 70,
  fovMax: 92,
  fovSpeedLo: 700,
  fovSpeedHi: 2600,
  fpPitch: 10,
  fpRoll: 3,
  assist: 50,
  quality: 'high',
  reducedMotion: false,
  showFps: false,
  coach: true,
  haptics: true,
  sfx: 0.8,
};

/** Ranges for the tuning sheet sliders. */
export const TUNING_RANGES: Partial<Record<keyof Tuning, [number, number, number]>> = {
  rateMax: [60, 480, 5],
  curve: [0.6, 3, 0.1],
  deadzone: [0, 60, 1],
  fullOffset: [40, 260, 5],
  hardFrac: [0.4, 1, 0.02],
  dragSens: [0.05, 1.2, 0.01],
  sideRate: [30, 240, 5],
  sideHardMs: [80, 800, 10],
  edgeGuard: [0, 60, 1],
  touchTop: [0.1, 0.8, 0.02],
  chaseDist: [2, 12, 0.1],
  chaseHeight: [0.5, 7, 0.1],
  chaseLook: [0, 20, 0.5],
  chasePitch: [-10, 30, 1],
  chaseLag: [0, 0.6, 0.01],
  fovBase: [50, 100, 1],
  fovMax: [60, 120, 1],
  fovSpeedLo: [0, 2000, 50],
  fovSpeedHi: [800, 3500, 50],
  fpPitch: [-10, 35, 1],
  fpRoll: [0, 10, 0.5],
  assist: [0, 100, 5],
};

export const PHYS_RANGES: Partial<Record<keyof Phys, [number, number, number]>> = {
  gravity: [400, 1200, 10],
  airAccelerate: [10, 1000, 10],
  airWishCap: [10, 60, 1],
  maxSpeed: [150, 400, 5],
  launchSpeed: [200, 1000, 10],
  assistMagnet: [0, 1, 0.05],
  assistAlignRate: [0, 400, 10],
  assistSpeedFloor: [0, 1500, 25],
  assistStrafe: [0, 1, 0.05],
};

export function physFrom(over: Partial<Phys>): Phys {
  return { ...PHYS_DEFAULT, ...over };
}
