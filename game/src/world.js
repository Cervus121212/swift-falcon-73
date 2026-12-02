// The race: countdown, laps, positions, timing and the finish. The world owns
// the track, the cars and the clock; the renderer only paints what is here.
import { GRID_SIZE, PALETTE, RACE_LAPS, STEP } from './config.js';
import { buildTrack } from './track.js';
import { advanceProgress, aiInput, createCar, stepCar } from './cars.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_FINAL_LAP = 4;

const COUNTDOWN_SECONDS = 3;
const DRIVER_NAMES = ['YOU', 'AZURA', 'KOVA', 'MILO'];
const DRIVER_COLORS = [PALETTE.player, ...PALETTE.rivals];

/** A fresh race: track from the seed, four cars on the grid, clock at zero. */
export function createWorld(random) {
  const track = buildTrack(random);
  const world = {
    track,
    cars: [],
    phase: PHASE_TITLE,
    countdown: COUNTDOWN_SECONDS,
    raceTime: 0,
    message: '',
    messageTime: 0,
    results: null,
    bestLapMs: 0,
    // Camera target while the title screen idles over the circuit.
    attractDistance: 0,
  };
  resetWorld(world);
  return world;
}

export function resetWorld(world) {
  const { track } = world;
  world.cars = [];
  for (let slot = 0; slot < GRID_SIZE; slot += 1) {
    const car = createCar(DRIVER_NAMES[slot], DRIVER_COLORS[slot], slot === 0, slot === 0 ? 1 : [0.93, 0.96, 0.99][slot - 1], track.start, slot);
    car.lastIndex = track.nearest(car.x, car.y).index;
    world.cars.push(car);
  }
  world.phase = PHASE_TITLE;
  world.countdown = COUNTDOWN_SECONDS;
  world.raceTime = 0;
  world.message = '';
  world.messageTime = 0;
  world.results = null;
  world.attractDistance = 0;
}

/** The player car, always cars[0]. */
export function playerCar(world) {
  return world.cars[0];
}

/** Positions right now, best progress first; the player's place among them. */
export function positions(world) {
  return [...world.cars].sort((a, b) => b.progress - a.progress);
}

export function playerPosition(world) {
  return positions(world).indexOf(playerCar(world)) + 1;
}

/** Start the countdown from the title screen or the results screen. */
export function startRace(world) {
  resetWorld(world);
  world.phase = PHASE_COUNTDOWN;
  world.countdown = COUNTDOWN_SECONDS;
}

/** One fixed step. `input` is the player's { throttle, steer, brake, handbrake }. */
export function stepWorld(world, input, dt = STEP) {
  if (world.phase === PHASE_TITLE) {
    // Attract mode: the camera drifts along the circuit behind the title.
    world.attractDistance = (world.attractDistance + 26 * dt) % world.track.totalLength;
    return 0;
  }
  if (world.phase === PHASE_COUNTDOWN) {
    world.countdown -= dt;
    if (world.countdown <= 0) {
      world.phase = PHASE_RACING;
      world.raceTime = 0;
      for (const car of world.cars) car.lapStartTime = 0;
    }
    return 0;
  }

  let events = 0;
  world.raceTime += dt;
  const player = playerCar(world);
  for (const car of world.cars) {
    const drive = car.isPlayer ? input : aiInput(car, world.track, player.progress);
    stepCar(car, drive, world.track, dt);
    const done = advanceProgress(car, world.track, world.raceTime);
    if (car.isPlayer && done === 'lap') {
      events |= EVENT_LAP;
      if (car.lap === RACE_LAPS) {
        world.message = 'FINAL LAP!';
        world.messageTime = 2.5;
        events |= EVENT_FINAL_LAP;
      }
    }
    if (done === 'finish' && car.isPlayer) events |= EVENT_FINISH;
  }
  if (world.messageTime > 0) world.messageTime -= dt;

  // The race ends when the player finishes; rivals keep their order from
  // progress at that moment, so the results table is final.
  if (player.finished && world.phase === PHASE_RACING) {
    world.phase = PHASE_FINISHED;
    const order = positions(world);
    world.results = order.map((car, i) => ({
      place: i + 1,
      name: car.name,
      color: car.color,
      time: car.finished ? car.finishTime : null,
      bestLap: car.lapTimes.length ? Math.min(...car.lapTimes) : null,
    }));
    return events;
  }
  return events;
}

/** Race time formatted m:ss.mmm, for the HUD and the results table. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const m = Math.floor(totalMs / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/** Speed readout: world units per second shown as km/h. */
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.55);
}
