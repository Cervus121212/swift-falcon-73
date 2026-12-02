// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// countdown, play, paused and finished.
//
// ?seed=N fixes the track scenery and the rivals' behaviour. ?shot=start|play
// |end (with &seed=N) stages that scene instead of running the loop, paints
// it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FINISH, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE, formatTime, startRace, stepWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  // Test hook: the staged scene's real race state, for the playtest script.
  window.__shotInfo = {
    screen: scene.screen,
    lap: world.cars[0].lap,
    finished: world.cars[0].finished,
    raceTime: world.raceTime,
    lapTimes: [...world.cars[0].lapTimes],
    speed: world.cars[0].speed,
  };
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // Test hook: live race state for the playtest script (read-only view).
  window.__game = {
    world,
    screen: () => screen,
    player: () => world.cars[0],
  };

  // Screen readers (and anyone watching the page's text) hear the screen changes and each lap.
  function announce(message) {
    status.textContent = message;
  }

  function beginRace() {
    startRace(world);
    screen = SCREEN_COUNTDOWN;
    announce('Countdown. Three, two, one, go.');
  }

  function finishRace() {
    screen = SCREEN_FINISHED;
    const player = world.cars[0];
    if (player.lapTimes.length) {
      const bestLap = Math.min(...player.lapTimes);
      if (best === 0 || bestLap * 1000 < best) {
        best = Math.round(bestLap * 1000);
        saveBest(best);
      }
    }
    announce(`Finished. Race time ${formatTime(player.finishTime)}. Best lap ${formatTime(best / 1000)}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      beginRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_FINISHED)) {
      beginRace();
    } else if (actions & ACTION_PAUSE && (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN)) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = world.phase === PHASE_COUNTDOWN ? SCREEN_COUNTDOWN : SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function frame(now) {    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    handleActions();
    // The title screen idles the camera along the circuit; the countdown and
    // the race step the world. The pause and results screens hold still.
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const events = stepWorld(world, input.drive());
        if (events & EVENT_FINISH) finishRace();
        else if (world.phase === PHASE_COUNTDOWN) screen = SCREEN_COUNTDOWN;
        else if (world.phase === PHASE_RACING) screen = SCREEN_PLAY;
        else if (world.phase === PHASE_FINISHED) screen = SCREEN_FINISHED;
      }
    }
    renderer.draw(world, screen, best);
    requestAnimationFrame(frame);
  }

  announce('Sunset Grand Prix. Press Space or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
