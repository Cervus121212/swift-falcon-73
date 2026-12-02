// SUNSET GRAND PRIX — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race. */
export const RACE_LAPS = 3;

/** Cars on the grid: the player plus three AI rivals. */
export const GRID_SIZE = 4;

/** Track geometry, in world units. */
export const TRACK = {
  halfWidth: 58,
  /** The widest the camera ever zooms out to show. */
  worldWidth: 2000,
  worldHeight: 1200,
};

/** Player car tuning (arcade handling with a light drift). */
export const PLAYER = {
  length: 46,
  width: 24,
  accel: 420,
  brake: 760,
  reverseAccel: 260,
  maxSpeed: 440,
  maxReverse: 160,
  /** Steering rate at full lock, radians per second, at low speed. */
  steerRate: 2.9,
  /** How much grip the tyres keep sideways; below 1 the car slides. */
  grip: 8.5,
  /** Extra drag while any wheel is off the asphalt. */
  offTrackDrag: 1.6,
};

/** AI rivals share the player's physics, with a per-driver pace factor. */
export const AI = {
  /** Look-ahead along the racing line, in metres of track, scaled by speed. */
  lookAheadBase: 70,
  lookAheadPerSpeed: 0.18,
  /** How far below the player's top speed each rival tops out (they stay beatable). */
  pace: [0.93, 0.96, 0.99],
  /** Rubber-banding: rivals gain or lose up to this much pace by gap to the player. */
  rubberBand: 0.04,
};

export const PALETTE = {
  grassLight: '#3f9e4d',
  grassDark: '#378f45',
  asphalt: '#3a3f47',
  asphaltEdge: '#2c3038',
  curbRed: '#d8402f',
  curbWhite: '#f2f0e6',
  lineWhite: '#f5f3ea',
  lineYellow: '#f2c94c',
  startBlack: '#14161a',
  startWhite: '#ffffff',
  grandstand: '#8a5a3b',
  grandstandRoof: '#b8452f',
  tree: '#1f6b2e',
  treeDark: '#175723',
  tire: '#1b1d22',
  tireRing: '#3a3d44',
  sand: '#d9c08a',
  sky: '#1c2733',
  panel: 'rgba(12, 16, 22, 0.78)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  text: '#f4f6f8',
  muted: '#aab4c0',
  accent: '#ffb02e',
  player: '#e63329',
  rivals: ['#2563eb', '#f2c94c', '#22a06b'],
  countdown: '#ffb02e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-grand-prix.best-lap-ms';
