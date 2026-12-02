# SUNSET GRAND PRIX

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Cervus121212/swift-falcon-73/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Cervus121212/swift-falcon-73/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down racing game for make.fun's **best racing game** bounty: 3 laps
around the Sunset Circuit against 3 AI rivals, in a desktop browser, from
static files only — no network requests, no libraries.

## How to play

Open `game/index.html` in a desktop browser (or `node serve.ts`, then
http://localhost:8080).

- **↑ / W** — accelerate · **↓ / S** — brake / reverse
- **← / →** — steer · **SPACE** — handbrake (drift) / start
- **P** — pause · **R** — restart · **Click** — start

## The race

- A closed circuit with a long main straight, a hairpin, an S-bend and a
  chicane; red/white kerbs, a chequered start/finish line, grandstands, tyre
  stacks and trees.
- 3 laps, 4 cars (you in red vs AZURA, KOVA and MILO), countdown start,
  live position, lap counter, speed in km/h, race timer, best and last lap,
  track minimap, and a results table at the finish.
- Arcade handling with a light drift; going off the asphalt slows you down,
  and the track edge pushes you back. Sector gates stop lap-counting
  shortcuts: a lap only counts once you have passed every sector.
- The AI follows the racing line, brakes for corners, and rubber-bands
  slightly so a dropped rival catches up and a runaway leader eases off.

## Screenshots

`?shot=start|play|end&seed=1` stages each scene deterministically (the
autopilot races the real rules forward), for repeatable screenshots.

## Tests

`node tools/test.mjs` — screenshots, live playtest in headless Chromium
(input, steering, pause, AI racing, no console errors, no external
requests) and a two-run determinism check of `main.ts`.

## Hand-in

`MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/` to
the output and writes `dossier.json` with the kit's vendored library.

---

<sub>Entered on [make.fun](https://make.fun/?ref=hb8k835f&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
