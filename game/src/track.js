// The circuit: a closed loop through control points, smoothed with a
// Catmull-Rom spline and sampled into a centreline the cars, the AI and the
// renderer all share. The loop has a long main straight, a hairpin, an
// S-bend and a chicane, so one screenshot reads as a race track at once.
import { range } from './random.js';
import { TRACK } from './config.js';

/** Control points of the loop, in world units (y grows downwards). */
const CONTROL_POINTS = [
  [440, 1000],
  [920, 1030],
  [1340, 982],
  [1640, 880],
  [1784, 664],
  [1700, 448],
  [1460, 304],
  [1160, 352],
  [980, 256],
  [740, 328],
  [536, 400],
  [368, 544],
  [296, 760],
  [344, 952],
];

/** Centreline samples: enough that the nearest-point lookup stays smooth. */
const SAMPLES_PER_SEGMENT = 56;

/** Decor items per kind, scattered from the seed. */
const TREE_COUNT = 90;
const TIRE_STACKS = 14;

/** One Catmull-Rom point on the closed loop, t in [0, 1) along a segment. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Distance from a point to the centreline, brute force over the samples. */
function nearestSample(points, x, y) {
  let best = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const dx = points[i][0] - x;
    const dy = points[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  return { index: best, distance: Math.sqrt(bestD2) };
}

/**
 * Distance from a point to the centreline near a hint sample. The loop folds
 * back on itself (the hairpin's legs run close together), so a whole-track
 * search can jump the answer across to the other leg; searching a window
 * around where the car was last seen keeps the progress tracker on the right
 * leg, and a far-away best match falls back to the whole track (a teleport).
 */
function nearestNear(points, x, y, hint) {
  const count = points.length;
  const window = 100;
  let best = -1;
  let bestD2 = Infinity;
  for (let k = -window; k <= window; k += 1) {
    const i = (((hint + k) % count) + count) % count;
    const dx = points[i][0] - x;
    const dy = points[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  if (bestD2 > 140 * 140) return nearestSample(points, x, y);
  return { index: best, distance: Math.sqrt(bestD2) };
}

/**
 * Build the circuit and its scenery from a seed. Returns the centreline, its
 * length, per-sample curvature for the AI's braking, the start pose and the
 * decor (trees, tyre stacks, grandstands) placed clear of the asphalt.
 */
export function buildTrack(random) {
  const n = CONTROL_POINTS.length;
  const points = [];
  for (let s = 0; s < n; s += 1) {
    const p0 = CONTROL_POINTS[(s - 1 + n) % n];
    const p1 = CONTROL_POINTS[s];
    const p2 = CONTROL_POINTS[(s + 1) % n];
    const p3 = CONTROL_POINTS[(s + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k += 1) {
      points.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  const count = points.length;

  // Cumulative length along the loop, and the direction of each sample.
  const cumulative = new Float64Array(count + 1);
  const heading = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % count];
    cumulative[i + 1] = cumulative[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    heading[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  const totalLength = cumulative[count];

  // Curvature: how sharply the heading turns per metre, smoothed over a
  // short window so the AI brakes once per corner, not once per sample.
  const curvature = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    let turn = 0;
    for (let w = -4; w <= 4; w += 1) {
      const a = heading[(i + w + count) % count];
      const b = heading[(i + w + 1 + count) % count];
      let d = b - a;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turn += d;
    }
    curvature[i] = Math.abs(turn) / (9 * (totalLength / count));
  }

  // Start/finish sits on the main straight (sample 0); cars face along it.
  const start = {
    x: points[0][0],
    y: points[0][1],
    angle: heading[0],
  };

  // Scenery: trees anywhere clear of the asphalt, tyre stacks just outside
  // the sharpest corners, grandstands along the main straight.
  const trees = [];
  let guard = 0;
  while (trees.length < TREE_COUNT && guard < TREE_COUNT * 40) {
    guard += 1;
    const x = range(random, 40, TRACK.worldWidth - 40);
    const y = range(random, 40, TRACK.worldHeight - 40);
    if (nearestSample(points, x, y).distance < TRACK.halfWidth + 46) continue;
    trees.push({ x, y, r: range(random, 9, 16), shade: random() });
  }
  const cornerOrder = [...curvature].map((c, i) => [c, i]).sort((a, b) => b[0] - a[0]);
  const tires = [];
  for (let k = 0; k < TIRE_STACKS; k += 1) {
    const i = cornerOrder[k * 3][1];
    const nx = Math.cos(heading[i] + Math.PI / 2);
    const ny = Math.sin(heading[i] + Math.PI / 2);
    const side = k % 2 === 0 ? 1 : -1;
    tires.push({
      x: points[i][0] + nx * side * (TRACK.halfWidth + 26),
      y: points[i][1] + ny * side * (TRACK.halfWidth + 26),
    });
  }
  const stands = [];
  for (let d = 140; d < 560; d += 140) {
    const i = Math.floor((d / totalLength) * count) % count;
    const nx = Math.cos(heading[i] + Math.PI / 2);
    const ny = Math.sin(heading[i] + Math.PI / 2);
    stands.push({ x: points[i][0] - nx * (TRACK.halfWidth + 62), y: points[i][1] - ny * (TRACK.halfWidth + 62), angle: heading[i] });
  }

  return {
    points,
    count,
    cumulative,
    totalLength,
    curvature,
    heading,
    start,
    trees,
    tires,
    stands,
    /** Distance along the loop of sample `index`, in world units. */
    distanceAt(index) {
      return cumulative[((index % count) + count) % count];
    },
    /** Centreline point + heading at a distance along the loop. */
    pointAt(distance) {
      let d = ((distance % totalLength) + totalLength) % totalLength;
      let lo = 0;
      let hi = count;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumulative[mid + 1] < d) lo = mid + 1;
        else hi = mid;
      }
      const i = Math.min(lo, count - 1);
      const seg = cumulative[i + 1] - cumulative[i] || 1;
      const t = (d - cumulative[i]) / seg;
      const a = points[i];
      const b = points[(i + 1) % count];
      return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, angle: heading[i], index: i };
    },
    /** Nearest centreline sample to (x, y): index, distance and signed side.
     * With a hint (the car's last sample) the search stays on the right leg
     * of the loop; without one it searches the whole track. */
    nearest(x, y, hint) {
      const found = Number.isInteger(hint) ? nearestNear(points, x, y, hint) : nearestSample(points, x, y);
      const a = Math.atan2(y - points[found.index][1], x - points[found.index][0]);
      const side = Math.sin(a - heading[found.index]) >= 0 ? 1 : -1;
      return { index: found.index, distance: found.distance, lateral: found.distance * side };
    },
  };
}
