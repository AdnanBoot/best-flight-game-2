// Cakrawala — Island Hopper: every tunable number of the game in one place.
// Units: metres, seconds, degrees. Speeds are m/s; the HUD shows knots and feet.
export const STEP = 1 / 60;
export const WORLD = {
  size: 9000, // playable sea, metres across (x and z in [-size/2, size/2])
  seaLevel: 0,
  maxAlt: 900,
};

export const PLANE = {
  minSpeed: 24, // below this the wing stops flying and the nose drops
  maxSpeed: 95,
  cruiseSpeed: 62,
  accel: 14, // m/s^2 at full throttle
  drag: 0.055, // quadratic-ish drag factor
  climbRate: 0.9, // vertical speed factor of pitch
  turnRate: 26, // deg/s at full roll and cruise speed
  rollRate: 150, // deg/s toward the commanded roll
  maxRoll: 62,
  maxPitch: 28,
  fuelMax: 120,
  fuelBurn: 0.25, // fuel units per second at full throttle
  fuelBurnIdle: 0.04,
  gearDrag: 4.5,
  flapLift: 1.25,
  crashAlt: 2.5,
};

export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    brief: 'Fly through all 8 sky rings in order, then land on the home strip.',
    rings: 8,
    landings: 1,
  },
  {
    id: 'hop',
    name: 'Island Hop',
    brief: 'Touch down on three island strips, then come home to refuel.',
    rings: 0,
    landings: 4, // 3 island strips + home
  },
  {
    id: 'mail',
    name: 'Sunset Mail',
    brief: 'Thread 5 rings to drop the mail, then land before the fuel runs out.',
    rings: 5,
    landings: 1,
    fuel: 75,
  },
];

export const COLORS = {
  skyTop: '#2f6fb4',
  skyMid: '#7db8dd',
  skyHorizon: '#ffd9a0',
  seaDeep: '#0d4d6e',
  seaShallow: '#2fa08a',
  sand: '#e8d29a',
  grass: '#4f9e4d',
  forest: '#2e7d46',
  rock: '#8a7f72',
  runway: '#3a3f45',
  runwayLine: '#f5f5dc',
  ring: '#ffcf3d',
  ringGlow: 'rgba(255,207,61,0.35)',
  hud: '#eaf6ff',
  hudDim: 'rgba(234,246,255,0.65)',
  hudWarn: '#ffb03d',
  hudBad: '#ff5d4d',
  panel: 'rgba(8,24,38,0.62)',
};

export const SHOT_SEED = 20261220;
