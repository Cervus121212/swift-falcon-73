// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh race for a fixed number of steps, steered by the
// same AI driver the rivals use, so the frame is what a short race really
// looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { aiInput, stepCar, advanceProgress } from './cars.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PLAY } from './render.js';
import { PHASE_FINISHED, PHASE_RACING, playerCar, startRace, stepWorld } from './world.js';

const START_HOLD_SECONDS = 0.4;
const PLAY_SECONDS = 16;
const END_SECONDS = 140;

/**
 * Set `world` to the named scene (start, play or end; any other name is
 * start) and return the screen to draw over it and the best lap to show.
 */
export function stageShot(name, world) {
  if (name !== 'play' && name !== 'end') {
    startRace(world);
    // Hold the countdown on "3" so the cover shows the grid, the lights and
    // the whole HUD at the start line.
    for (let i = 0; i < START_HOLD_SECONDS / STEP; i += 1) {
      world.countdown = Math.max(world.countdown, 2.6);
      stepWorld(world, { throttle: 0, steer: 0, brake: false, handbrake: false });
    }
    return { screen: SCREEN_COUNTDOWN, best: 0 };
  }
  if (name === 'play') {
    startRace(world);
    world.phase = PHASE_RACING;
    world.raceTime = 0;
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) {
      world.raceTime += STEP;
      for (const car of world.cars) {
        const drive = aiInput(car, world.track, playerCar(world).progress);
        stepCar(car, drive, world.track, STEP);
        advanceProgress(car, world.track, world.raceTime);
      }
      if (playerCar(world).finished) break;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // end: race the whole three laps out with the autopilot driving every car,
  // so the results table shows lap times the race really produced, then stop
  // the moment the player crosses the line for the last time.
  startRace(world);
  world.phase = PHASE_RACING;
  world.raceTime = 0;
  for (let i = 0; i < END_SECONDS / STEP; i += 1) {
    world.raceTime += STEP;
    for (const car of world.cars) {
      const drive = aiInput(car, world.track, playerCar(world).progress);
      stepCar(car, drive, world.track, STEP);
      const done = advanceProgress(car, world.track, world.raceTime);
      if (done === 'finish' && car.isPlayer) break;
    }
    if (playerCar(world).finished) break;
  }
  if (!playerCar(world).finished) {
    // The autopilot should always make it inside the limit; if it did not,
    // close the race by hand so the shot still shows the results table.
    const player = playerCar(world);
    player.finished = true;
    player.finishTime = world.raceTime;
    player.lap = 4;
  }
  world.phase = PHASE_FINISHED;
  const order = [...world.cars].sort((a, b) => b.progress - a.progress);
  world.results = order.map((car, i) => ({
    place: i + 1,
    name: car.name,
    color: car.color,
    time: car.finished ? car.finishTime : null,
    bestLap: car.lapTimes.length ? Math.min(...car.lapTimes) : null,
  }));
  return { screen: SCREEN_FINISHED, best: 0 };
}
