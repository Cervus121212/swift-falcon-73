// The renderer: one canvas, one logical 1280x720 frame, scaled to the window.
// It paints the circuit (grass, asphalt, kerbs, start line, scenery), the
// cars, the HUD (lap, position, speed, time, minimap) and the screens.
import { FONT, PALETTE, RACE_LAPS, TRACK, VIEW } from './config.js';
import { formatTime, playerPosition, positions, speedKmh } from './world.js';
import { PLAYER } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISHED = 'finished';

/** Camera: follow a world point, clamped so the view never leaves the world. */
function cameraFor(world, focusX, focusY) {
  const x = Math.max(VIEW.width / 2 - 40, Math.min(TRACK.worldWidth - VIEW.width / 2 + 40, focusX));
  const y = Math.max(VIEW.height / 2 - 40, Math.min(TRACK.worldHeight - VIEW.height / 2 + 40, focusY));
  return { x, y };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function tracePoints(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
}

/** The circuit's edge line, offset from the centreline by `offset` units. */
function edgeLine(track, offset) {
  const line = [];
  for (let i = 0; i < track.count; i += 1) {
    const a = track.heading[i] + Math.PI / 2;
    line.push([track.points[i][0] + Math.cos(a) * offset, track.points[i][1] + Math.sin(a) * offset]);
  }
  return line;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let edges = null;

  function drawGrass(cam) {
    ctx.fillStyle = PALETTE.grassLight;
    ctx.fillRect(cam.x - VIEW.width / 2, cam.y - VIEW.height / 2, VIEW.width, VIEW.height);
    // Mowing stripes across the whole world, cheap and readable.
    ctx.fillStyle = PALETTE.grassDark;
    const stripe = 120;
    const left = Math.floor((cam.x - VIEW.width / 2) / stripe) * stripe;
    for (let x = left; x < cam.x + VIEW.width / 2; x += stripe * 2) {
      ctx.fillRect(x, cam.y - VIEW.height / 2, stripe, VIEW.height);
    }
  }

  function drawTrack(world) {
    const { track } = world;
    if (!edges) {
      edges = { left: edgeLine(track, -TRACK.halfWidth), right: edgeLine(track, TRACK.halfWidth) };
    }
    // Asphalt.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK.halfWidth * 2;
    tracePoints(ctx, track.points);
    ctx.stroke();
    // Outer edge.
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = TRACK.halfWidth * 2 + 8;
    tracePoints(ctx, track.points);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK.halfWidth * 2;
    tracePoints(ctx, track.points);
    ctx.stroke();
    // Red/white kerbs on both edges.
    for (const side of [edges.left, edges.right]) {
      ctx.strokeStyle = PALETTE.curbRed;
      ctx.lineWidth = 7;
      ctx.setLineDash([20, 20]);
      ctx.lineDashOffset = 0;
      tracePoints(ctx, side);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.curbWhite;
      ctx.lineDashOffset = 20;
      tracePoints(ctx, side);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Centre dashes.
    ctx.strokeStyle = PALETTE.lineWhite;
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    tracePoints(ctx, track.points);
    ctx.stroke();
    ctx.setLineDash([]);
    drawStartLine(world);
  }

  function drawStartLine(world) {
    const { track } = world;
    const p = track.points[0];
    const a = track.heading[0];
    const nx = Math.cos(a + Math.PI / 2);
    const ny = Math.sin(a + Math.PI / 2);
    const cols = 8;
    const rows = 2;
    const cell = (TRACK.halfWidth * 2) / cols;
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.rotate(a);
    // After the rotation the x-axis runs along the track, so the chequered
    // band runs across it: 2 rows along the track, 8 columns across it.
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.startWhite : PALETTE.startBlack;
        ctx.fillRect(-14 + r * 14, -TRACK.halfWidth + c * cell, 14, cell);
      }
    }
    ctx.restore();
    void nx;
    void ny;
  }

  function drawDecor(world) {
    const { track } = world;
    for (const stand of track.stands) {
      ctx.save();
      ctx.translate(stand.x, stand.y);
      ctx.rotate(stand.angle);
      ctx.fillStyle = PALETTE.grandstand;
      ctx.fillRect(-70, -26, 140, 52);
      ctx.fillStyle = PALETTE.grandstandRoof;
      ctx.fillRect(-74, -32, 148, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      for (let i = -3; i <= 3; i += 1) ctx.fillRect(i * 18 - 3, -18, 7, 10);
      ctx.restore();
    }
    for (const tire of track.tires) {
      ctx.fillStyle = PALETTE.tire;
      ctx.beginPath();
      ctx.arc(tire.x, tire.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PALETTE.tireRing;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = PALETTE.tireRing;
      ctx.beginPath();
      ctx.arc(tire.x, tire.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const tree of track.trees) {
      ctx.fillStyle = tree.shade > 0.5 ? PALETTE.tree : PALETTE.treeDark;
      ctx.beginPath();
      ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(tree.x - 3, tree.y - 3, tree.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSkids(world) {
    for (const car of world.cars) {
      for (const skid of car.skids) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, skid.life * 0.5);
        ctx.translate(skid.x, skid.y);
        ctx.rotate(skid.angle);
        ctx.fillStyle = '#14161a';
        ctx.fillRect(-PLAYER.length / 2, -PLAYER.width / 2 + 2, 14, 4);
        ctx.fillRect(-PLAYER.length / 2, PLAYER.width / 2 - 6, 14, 4);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(2, 4, PLAYER.length / 2 + 2, PLAYER.width / 2 + 2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wheels (front pair steers).
    ctx.fillStyle = '#14161a';
    const wy = PLAYER.width / 2 - 1;
    for (const [wx, front] of [[-14, false], [14, true]]) {
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(wx, s * wy);
        if (front) ctx.rotate(car.steer * 0.3);
        ctx.fillRect(-7, -4, 14, 8);
        ctx.restore();
      }
    }
    // Body.
    ctx.fillStyle = car.color;
    roundRect(ctx, -PLAYER.length / 2, -PLAYER.width / 2, PLAYER.length, PLAYER.width, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Nose stripe, windshield, rear wing, number.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(PLAYER.length / 2 - 12, -3, 10, 6);
    ctx.fillStyle = 'rgba(20,24,30,0.85)';
    roundRect(ctx, 2, -PLAYER.width / 2 + 4, 12, PLAYER.width - 8, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,24,30,0.9)';
    ctx.fillRect(-PLAYER.length / 2 - 2, -PLAYER.width / 2 - 1, 5, PLAYER.width + 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.slot + 1), -4, 0);
    // Headlights.
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(PLAYER.length / 2 - 2, -PLAYER.width / 2 + 5, 2.5, 0, Math.PI * 2);
    ctx.arc(PLAYER.length / 2 - 2, PLAYER.width / 2 - 5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (car.isPlayer) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(car.x, car.y, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawMinimap(world, x, y, w, h) {
    const { track } = world;
    panel(ctx, x, y, w, h);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of track.points) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const scale = Math.min((w - 24) / (maxX - minX), (h - 24) / (maxY - minY));
    const ox = x + 12 + ((w - 24) - (maxX - minX) * scale) / 2;
    const oy = y + 12 + ((h - 24) - (maxY - minY) * scale) / 2;
    const map = (px, py) => [ox + (px - minX) * scale, oy + (py - minY) * scale];
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.points.forEach((p, i) => {
      const [mx, my] = map(p[0], p[1]);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.stroke();
    const [sx, sy] = map(track.points[0][0], track.points[0][1]);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);
    for (const car of [...world.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0))) {
      const [cx, cy] = map(car.x, car.y);
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(cx, cy, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '10px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('TRACK MAP', x + 10, y + 6);
    ctx.textBaseline = 'alphabetic';
  }

  function drawHud(world, screen) {
    const player = world.cars[0];
    const pos = playerPosition(world);
    ctx.textBaseline = 'alphabetic';
    // Lap counter.
    panel(ctx, 16, 14, 210, 64);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 12px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText('LAP', 30, 34);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 30px ' + FONT;
    const lapText = player.finished ? `${RACE_LAPS}/${RACE_LAPS}` : `${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`;
    ctx.fillText(lapText, 30, 64);
    const best = player.lapTimes.length ? Math.min(...player.lapTimes) : null;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText('BEST LAP', 212, 34);
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(best === null ? '--:--.---' : formatTime(best), 212, 56);
    // Position + race time.
    panel(ctx, VIEW.width / 2 - 105, 14, 210, 64);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 30px ' + FONT;
    ctx.fillText(`${pos}${pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'} / ${world.cars.length}`, VIEW.width / 2, 48);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 16px ' + FONT;
    ctx.fillText(formatTime(world.raceTime), VIEW.width / 2, 68);
    // Speed readout.
    panel(ctx, VIEW.width - 226, 14, 210, 64);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 34px ' + FONT;
    ctx.fillText(String(speedKmh(player)), VIEW.width - 40, 52);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 13px ' + FONT;
    ctx.fillText('km/h', VIEW.width - 40, 70);
    ctx.textAlign = 'left';
    ctx.fillText('SPEED', VIEW.width - 212, 34);
    const ratio = Math.min(1, Math.abs(player.speed) / PLAYER.maxSpeed);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, VIEW.width - 212, 58, 120, 8, 4);
    ctx.fill();
    ctx.fillStyle = ratio > 0.85 ? '#ff5a3c' : PALETTE.accent;
    roundRect(ctx, VIEW.width - 212, 58, 120 * ratio, 8, 4);
    ctx.fill();
    // Last lap, bottom left.
    const last = player.lapTimes.length ? player.lapTimes[player.lapTimes.length - 1] : null;
    panel(ctx, 16, VIEW.height - 54, 230, 40);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 11px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText('LAST LAP', 30, VIEW.height - 36);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillText(last === null ? '--:--.---' : formatTime(last), 30, VIEW.height - 20);
    // Off-track warning.
    if (player.offTrack && screen === SCREEN_PLAY) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff5a3c';
      ctx.font = 'bold 20px ' + FONT;
      ctx.fillText('OFF TRACK — SLOWING DOWN', VIEW.width / 2, VIEW.height - 84);
    }
    // Centre messages.
    if (world.message && world.messageTime > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 44px ' + FONT;
      ctx.fillText(world.message, VIEW.width / 2, 190);
    }
    drawMinimap(world, VIEW.width - 226, VIEW.height - 150, 210, 136);
    // Controls hint during the countdown.
    if (screen === SCREEN_COUNTDOWN) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '15px ' + FONT;
      ctx.fillText('↑ / W accelerate    ↓ / S brake    ← → steer    SPACE handbrake    P pause', VIEW.width / 2, VIEW.height - 24);
    }
  }

  function drawCountdown(world) {
    const n = Math.ceil(world.countdown);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.countdown;
    ctx.font = 'bold 150px ' + FONT;
    ctx.fillText(n > 0 ? String(n) : 'GO!', VIEW.width / 2, VIEW.height / 2 - 40);
    ctx.textBaseline = 'alphabetic';
  }

  function drawTitle(world, bestLapMs) {
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 26px ' + FONT;
    ctx.fillText('S U N S E T   C I R C U I T', VIEW.width / 2, 168);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 84px ' + FONT;
    ctx.fillText('GRAND PRIX', VIEW.width / 2, 258);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '22px ' + FONT;
    ctx.fillText('3 laps · 4 cars · one sunset circuit — beat the rivals to the line', VIEW.width / 2, 302);
    const pulse = 0.65 + 0.35 * Math.sin(Date.now() / 350);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px ' + FONT;
    ctx.fillText('PRESS  SPACE  OR  CLICK  TO  RACE', VIEW.width / 2, 392);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '16px ' + FONT;
    ctx.fillText('↑/W accelerate · ↓/S brake · ←/→ steer · SPACE handbrake · P pause · R restart', VIEW.width / 2, 438);
    if (bestLapMs > 0) {
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 18px ' + FONT;
      ctx.fillText(`BEST LAP  ${formatTime(bestLapMs / 1000)}`, VIEW.width / 2, 478);
    }
    drawMinimap(world, VIEW.width / 2 - 150, 520, 300, 150);
  }

  function drawPaused() {
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(10, 14, 20, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 64px ' + FONT;
    ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 10);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '20px ' + FONT;
    ctx.fillText('P to resume · R to restart the race', VIEW.width / 2, VIEW.height / 2 + 36);
  }

  function drawResults(world) {
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(10, 14, 20, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const player = world.cars[0];
    const pos = playerPosition(world);
    ctx.textAlign = 'center';
    ctx.fillStyle = pos === 1 ? PALETTE.accent : PALETTE.text;
    ctx.font = 'bold 64px ' + FONT;
    ctx.fillText(pos === 1 ? 'YOU WIN!' : `FINISH — ${pos}${pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'} PLACE`, VIEW.width / 2, 130);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '20px ' + FONT;
    ctx.fillText(`Race time ${formatTime(player.finishTime)}  ·  Best lap ${player.lapTimes.length ? formatTime(Math.min(...player.lapTimes)) : '--:--.---'}`, VIEW.width / 2, 168);
    const rows = world.results ?? [];
    const tableW = 560;
    const tableX = VIEW.width / 2 - tableW / 2;
    const tableY = 210;
    panel(ctx, tableX, tableY, tableW, 54 + rows.length * 44);
    ctx.font = 'bold 15px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('POS', tableX + 24, tableY + 34);
    ctx.fillText('DRIVER', tableX + 96, tableY + 34);
    ctx.textAlign = 'right';
    ctx.fillText('TIME', tableX + tableW - 150, tableY + 34);
    ctx.fillText('BEST LAP', tableX + tableW - 24, tableY + 34);
    rows.forEach((row, i) => {
      const y = tableY + 54 + i * 44 + 20;
      ctx.textAlign = 'left';
      ctx.fillStyle = row.name === 'YOU' ? PALETTE.accent : PALETTE.text;
      ctx.font = 'bold 20px ' + FONT;
      ctx.fillText(String(row.place), tableX + 24, y);
      ctx.fillStyle = row.color;
      ctx.beginPath();
      ctx.arc(tableX + 78, y - 7, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = row.name === 'YOU' ? PALETTE.accent : PALETTE.text;
      ctx.fillText(row.name, tableX + 96, y);
      ctx.textAlign = 'right';
      ctx.font = '17px ' + FONT;
      ctx.fillText(row.time === null ? '—' : formatTime(row.time), tableX + tableW - 150, y);
      ctx.fillText(row.bestLap === null ? '—' : formatTime(row.bestLap), tableX + tableW - 24, y);
    });
    const pulse = 0.65 + 0.35 * Math.sin(Date.now() / 350);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('PRESS  R  TO  RACE  AGAIN', VIEW.width / 2, tableY + 54 + rows.length * 44 + 108);
    ctx.globalAlpha = 1;
  }

  return {
    /** Paint one frame. `screen` is one of the SCREEN_* constants. */
    draw(world, screen, bestLapMs) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
      const ox = (canvas.width - VIEW.width * scale) / 2;
      const oy = (canvas.height - VIEW.height * scale) / 2;
      ctx.fillStyle = PALETTE.sky;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const player = world.cars[0];
      let focus = { x: player.x, y: player.y };
      if (screen === SCREEN_TITLE) {
        const at = world.track.pointAt(world.attractDistance);
        focus = { x: at.x, y: at.y };
      }
      const cam = cameraFor(world, focus.x, focus.y);

      ctx.setTransform(scale, 0, 0, scale, ox, oy);
      ctx.save();
      ctx.translate(VIEW.width / 2 - cam.x, VIEW.height / 2 - cam.y);
      drawGrass(cam);
      drawTrack(world);
      drawDecor(world);
      drawSkids(world);
      const ordered = [...world.cars].sort((a, b) => a.progress - b.progress);
      for (const car of ordered) drawCar(car);
      ctx.restore();

      ctx.setTransform(scale, 0, 0, scale, ox, oy);
      if (screen === SCREEN_COUNTDOWN) {
        drawHud(world, screen);
        drawCountdown(world);
      } else if (screen === SCREEN_PLAY) {
        drawHud(world, screen);
      } else if (screen === SCREEN_TITLE) {
        drawTitle(world, bestLapMs);
      } else if (screen === SCREEN_PAUSED) {
        drawHud(world, SCREEN_PLAY);
        drawPaused();
      } else if (screen === SCREEN_FINISHED) {
        drawHud(world, SCREEN_PLAY);
        drawResults(world);
      }
    },
  };
}
