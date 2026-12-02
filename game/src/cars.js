// Cars: arcade physics for the player, and a racing-line driver for the AI
// rivals. Every car is the same physics; only the input differs.
import { AI, PLAYER, RACE_LAPS, TRACK } from './config.js';

/** A car on the grid. `pace` scales its top speed; the player runs at 1. */
export function createCar(name, color, isPlayer, pace, startPose, slot) {
  const back = 34 * slot;
  const side = slot % 2 === 0 ? -1 : 1;
  const nx = Math.cos(startPose.angle + Math.PI / 2) * side * 26;
  const ny = Math.sin(startPose.angle + Math.PI / 2) * side * 26;
  return {
    name,
    color,
    isPlayer,
    pace,
    slot,
    x: startPose.x - Math.cos(startPose.angle) * back + nx,
    y: startPose.y - Math.sin(startPose.angle) * back + ny,
    angle: startPose.angle,
    speed: 0,
    // Velocity vector: the car keeps a real sideways slide when it drifts.
    vx: 0,
    vy: 0,
    steer: 0,
    // Race progress: metres along the loop, kept monotonic, across laps.
    progress: -back,
    lap: 1,
    lapStartProgress: 0,
    lapStartTime: 0,
    gates: [false, false, false],
    finished: false,
    finishTime: 0,
    lapTimes: [],
    offTrack: false,
    drifting: false,
    skids: [],
    // Lateral offset from the racing line this rival prefers.
    lineOffset: isPlayer ? 0 : (slot - 1.5) * 22,
    // Last centreline sample seen, for the delta-based progress tracker.
    lastIndex: 0,
  };
}

/**
 * One physics step. `input` is { throttle: -1..1, steer: -1..1, brake,
 * handbrake }. The car keeps a velocity vector: the engine pushes along the
 * heading, the tyres bleed off sideways slide (slowly while drifting), and
 * steering bites harder the faster the car goes. Off the asphalt the drag
 * rises; the track edge pushes the car back onto the asphalt instead of
 * pinning it in the runoff.
 */
export function stepCar(car, input, track, dt) {
  const topSpeed = PLAYER.maxSpeed * car.pace;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let forward = car.vx * fx + car.vy * fy;
  let lateral = car.vx * -fy + car.vy * fx;

  let accel = 0;
  if (input.throttle > 0) accel = PLAYER.accel * input.throttle;
  else if (input.throttle < 0) accel = PLAYER.reverseAccel * input.throttle;
  if (input.brake) accel = forward > 0 ? -PLAYER.brake : PLAYER.reverseAccel * -1;
  forward += accel * dt;

  const near = track.nearest(car.x, car.y, car.lastIndex);
  car.offTrack = Math.abs(near.lateral) > TRACK.halfWidth;
  const drag = 0.22 + (car.offTrack ? PLAYER.offTrackDrag : 0);
  forward -= forward * drag * dt;
  lateral -= lateral * drag * dt;

  // Steering still bites at low speed, so a car pinned against the edge can
  // always turn back onto the asphalt.
  const speedFactor = Math.min(1, 0.35 + Math.abs(forward) / 300);
  const targetSteer = input.steer * PLAYER.steerRate * speedFactor * (forward < 0 ? -1 : 1);
  car.steer += (targetSteer - car.steer) * Math.min(1, 10 * dt);
  car.angle += car.steer * dt * (input.handbrake ? 1.35 : 1);

  // Drift: handbrake, or full lock at speed, keeps the sideways slide.
  car.drifting = input.handbrake || (Math.abs(input.steer) > 0.85 && Math.abs(forward) > 300);
  const grip = car.drifting ? PLAYER.grip * 0.35 : PLAYER.grip;
  lateral *= Math.exp(-grip * dt);

  if (forward > topSpeed) forward = Math.max(topSpeed, forward - 900 * dt);
  if (forward < -PLAYER.maxReverse) forward = -PLAYER.maxReverse;
  if (Math.abs(forward) < 4 && accel === 0) forward = 0;

  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * forward + -nfy * lateral;
  car.vy = nfy * forward + nfx * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = forward;

  // The wall: past the asphalt the car is pushed back onto it and scrubbed
  // of its outward velocity, never through the scenery and never left
  // crawling in the runoff.
  const after = track.nearest(car.x, car.y, car.lastIndex);
  const limit = TRACK.halfWidth - 4;
  if (after.distance > limit) {
    const px = track.points[after.index][0];
    const py = track.points[after.index][1];
    const dx = car.x - px;
    const dy = car.y - py;
    const len = Math.hypot(dx, dy) || 1;
    const rx = dx / len;
    const ry = dy / len;
    car.x = px + rx * limit;
    car.y = py + ry * limit;
    const outward = car.vx * rx + car.vy * ry;
    if (outward > 0) {
      // A hard hit scrubs speed; a graze just takes the outward slide off.
      car.vx -= rx * outward;
      car.vy -= ry * outward;
      if (outward > 150) {
        car.vx *= 0.92;
        car.vy *= 0.92;
      }
      // The speed readout follows the corrected velocity, never a stale one.
      const fx2 = Math.cos(car.angle);
      const fy2 = Math.sin(car.angle);
      car.speed = car.vx * fx2 + car.vy * fy2;
    }
  }
  // lastIndex is the progress tracker's, updated in advanceProgress only, so
  // the delta between its calls is the car's real travel along the loop.

  if (car.drifting && Math.abs(car.speed) > 120) {
    car.skids.push({ x: car.x, y: car.y, angle: car.angle, life: 1 });
    if (car.skids.length > 40) car.skids.shift();
  }
  for (const skid of car.skids) skid.life -= dt * 0.5;
  car.skids = car.skids.filter((s) => s.life > 0);
}

/**
 * The AI driver: steer at a point ahead on the racing line, brake for the
 * corner after it, and keep a rival's pace — with a little rubber-banding so
 * a rival dropped far behind catches up and one far ahead eases off.
 */
export function aiInput(car, track, playerProgress) {
  const lookAhead = AI.lookAheadBase + Math.abs(car.speed) * AI.lookAheadPerSpeed;
  const target = track.pointAt(car.progress + lookAhead);
  const tx = target.x + Math.cos(target.angle + Math.PI / 2) * car.lineOffset;
  const ty = target.y + Math.sin(target.angle + Math.PI / 2) * car.lineOffset;
  const dx = tx - car.x;
  const dy = ty - car.y;
  let want = Math.atan2(dy, dx) - car.angle;
  while (want > Math.PI) want -= 2 * Math.PI;
  while (want < -Math.PI) want += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, want * 2.6));

  // Brake for the corners ahead: the speed each bend ahead allows, worked
  // back along the braking distance, so the car arrives at the bend already
  // slow enough instead of braking into it. A bend allows the slower of the
  // grip limit and the steering limit: faster than that, no lock turns the
  // car quickly enough to stay on the asphalt.
  const segLen = track.totalLength / track.count;
  const ahead = Math.floor(lookAhead / segLen);
  let targetSpeed = PLAYER.maxSpeed;
  for (let k = 0; k < ahead; k += 4) {
    const c = track.curvature[(target.index + k) % track.count];
    const allowed = Math.min(
      PLAYER.maxSpeed,
      Math.sqrt(1000 / Math.max(c, 0.0005)),
      2.3 / Math.max(c, 0.0001),
    );
    const dist = k * segLen;
    const reachable = Math.sqrt(allowed * allowed + 2 * 500 * dist);
    if (reachable < targetSpeed) targetSpeed = reachable;
  }
  const gap = playerProgress - car.progress;
  const band = 1 + Math.max(-AI.rubberBand, Math.min(AI.rubberBand, gap * 0.00004));
  targetSpeed = Math.min(targetSpeed, PLAYER.maxSpeed * car.pace * band);
  return {
    throttle: car.speed < targetSpeed ? 1 : 0,
    steer,
    brake: car.speed > targetSpeed + 40,
    handbrake: false,
  };
}

/**
 * Advance a car's race progress from its nearest centreline sample. Progress
 * is a delta tracker, so a car sitting behind the start line (whose nearest
 * sample is at the loop's far end) starts below zero and only counts forward
 * motion: reversing over the line does not un-lap the car. Returns 'lap'
 * when the car completes a lap with every sector gate passed, 'finish' on
 * the last lap.
 */
export function advanceProgress(car, track, raceTime) {
  const near = track.nearest(car.x, car.y, car.lastIndex);
  // Samples are not evenly spaced along the loop (long straights spread
  // them out, tight corners bunch them), so progress advances by the real
  // cumulative distance between samples, never by an average step.
  let delta = track.cumulative[near.index] - track.cumulative[car.lastIndex];
  if (delta > track.totalLength / 2) delta -= track.totalLength;
  if (delta < -track.totalLength / 2) delta += track.totalLength;
  car.lastIndex = near.index;
  // A teleport-sized jump (reset, staging) is not racing: ignore it.
  if (Math.abs(delta) < track.totalLength / 4) {
    car.progress += delta;
  }

  const lapBase = (car.lap - 1) * track.totalLength;
  const intoLap = car.progress - lapBase;
  if (intoLap > track.totalLength * 0.25) car.gates[0] = true;
  if (intoLap > track.totalLength * 0.5) car.gates[1] = true;
  if (intoLap > track.totalLength * 0.75) car.gates[2] = true;

  if (intoLap >= track.totalLength && car.gates.every(Boolean)) {
    const lapTime = raceTime - car.lapStartTime;
    car.lapTimes.push(lapTime);
    car.lapStartTime = raceTime;
    car.lap += 1;
    car.lapStartProgress = car.progress;
    car.gates = [false, false, false];
    if (car.lap > RACE_LAPS) {
      car.finished = true;
      car.finishTime = raceTime;
      return 'finish';
    }
    return 'lap';
  }
  return null;
}
