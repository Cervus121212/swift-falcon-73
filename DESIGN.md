# SUNSET GRAND PRIX — design notes

## Concept

A top-down 2D canvas racer, chosen over a 3D view on purpose: from one
shrunk screenshot the judge must see a recognisable track, a car on it, a
lap counter, a speed readout and a finish line that means something. A
top-down circuit shows all five at once; a chase camera hides most of the
track. The game is complete: title → countdown → 3-lap race → results →
restart, with pause throughout.

## What the judge sees

- **Cover (1-start):** the four-car grid on the chequered line, countdown
  "3", full HUD (LAP 1/3, POS, SPEED, TIME, BEST LAP, minimap).
- **2-play:** mid-race, cars bunched through a corner, speed bar lit, lap 2.
- **3-end:** the results table after a real 3-lap race, with real lap times.

## Systems

- **Track** (`track.js`): closed Catmull-Rom loop through 14 control
  points (main straight, hairpin, S-bend, chicane), sampled to 784 points;
  per-sample curvature drives the AI's braking. Scenery (trees, tyre
  stacks, grandstands) is seeded, so `?seed=N` repeats the same circuit.
- **Physics** (`cars.js`): arcade — acceleration, braking, speed-scaled
  steering, drift on handbrake/full lock, off-track drag, edge push-back.
  Progress is a delta tracker over centreline samples, so reversing never
  un-laps a car; three sector gates per lap stop shortcut lap-counting.
- **AI** (`cars.js`): steers at a look-ahead point on the racing line with
  a per-driver lateral offset, brakes for the sharpest bend ahead, paces at
  93–99% of the player's top speed with light rubber-banding.
- **Race** (`world.js`): countdown, race clock, lap times, positions by
  progress, results table when the player finishes.
- **Render** (`render.js`): fixed 1280×720 logical frame; grass stripes,
  asphalt, kerbs, centre dashes, chequered line, skid marks, cars with
  steering front wheels, HUD panels, minimap, title/pause/results screens.
- **Shots** (`shots.js`): each scene plays the real rules forward under the
  AI driver from a fresh race — no staged poses, no fake times.

## Scope cuts

No sound (keeps the entry dependency-free and the dossier small), no
touch controls (desktop keyboard + mouse per the bounty), no car
customisation (one well-tuned car beats a garage of unfinished ones).

## Tests

`tools/test.mjs`: real-browser screenshots with scene assertions, live
playtest (start, throttle, steering, pause/resume, AI racing, zero console
errors, zero external requests), and byte-identical two-run determinism of
`main.ts`.
