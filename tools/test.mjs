// Playtest + screenshots + determinism checks for SUNSET GRAND PRIX.
// Serves game/ itself and drives it in headless Chromium.
//   node tools/test.mjs         (screenshots + live playtest + determinism)
//   node tools/test.mjs shots   (screenshots only)
//   node tools/test.mjs play    (live playtest only)
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/makefun/misty-fox-27/node_modules/playwright-core');

const BASE = 'http://localhost:8080';
const EXE = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const mode = process.argv[2] || 'all';
const errors = [];
const netErrors = [];
const ROOT = new URL('..', import.meta.url).pathname;

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function treeHashes(dir, prefix = '') {
  const out = {};
  for (const name of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, name.name);
    if (name.isDirectory()) Object.assign(out, treeHashes(p, `${prefix}${name.name}/`));
    else out[`${prefix}${name.name}`] = sha256(p);
  }
  return out;
}

async function serve() {
  const srv = spawn('node', ['serve.ts', '--port', '8080'], { cwd: ROOT });
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('server did not start')), 15000);
    srv.stdout.on('data', (d) => { if (String(d).includes('game/ is on')) { clearTimeout(t); res(); } });
    srv.stderr.on('data', (d) => errors.push(`server stderr: ${String(d).trim()}`));
  });
  return srv;
}

async function newPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('request', (req) => {
    if (!req.url().startsWith(BASE)) netErrors.push(req.url());
  });
  return page;
}

const SHOTS = [
  ['start', '1-start.jpg'],
  ['play', '2-play.jpg'],
  ['end', '3-end.jpg'],
];

async function takeShots(browser) {
  mkdirSync(join(ROOT, 'screenshots'), { recursive: true });
  const results = {};
  for (const [shot, file] of SHOTS) {
    const page = await newPage(browser);
    await page.goto(`${BASE}/?shot=${shot}&seed=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 60000 });
    const info = await page.evaluate(() => window.__shotInfo);
    results[shot] = info;
    await page.screenshot({ path: join(ROOT, 'screenshots', file), type: 'jpeg', quality: 85 });
    const size = statSync(join(ROOT, 'screenshots', file)).size;
    console.log(`shot ${shot}: ${file} ${size} bytes, screen=${info.screen} lap=${info.lap} finished=${info.finished} raceTime=${info.raceTime.toFixed(1)}s laps=${JSON.stringify(info.lapTimes.map((t) => t.toFixed(2)))}`);
    if (size > 262144) errors.push(`screenshot ${file} is ${size} bytes, over the 256 KiB cap`);
    await page.close();
  }
  // The staged scenes must show what they claim.
  if (results.start.screen !== 'countdown' || results.start.lap !== 1) errors.push('start shot is not the countdown on the grid');
  if (results.play.screen !== 'play' || results.play.raceTime < 10 || results.play.lap < 2) errors.push(`play shot is not mid-race: ${JSON.stringify(results.play)}`);
  if (results.end.screen !== 'finished' || !results.end.finished || results.end.lapTimes.length !== 3) errors.push(`end shot is not a finished 3-lap race: ${JSON.stringify(results.end)}`);
}

async function playtest(browser) {
  const page = await newPage(browser);
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const screen0 = await page.evaluate(() => window.__game.screen());
  console.log(`playtest: title screen = ${screen0}`);
  if (screen0 !== 'title') errors.push(`expected title screen, got ${screen0}`);

  // Start with Space, wait out the countdown.
  await page.keyboard.press('Space');
  await page.waitForTimeout(3600);
  const screen1 = await page.evaluate(() => window.__game.screen());
  console.log(`playtest: after Space + countdown, screen = ${screen1}`);
  if (screen1 !== 'play') errors.push(`expected play after countdown, got ${screen1}`);

  // Hold accelerate for 6 seconds: the car must cover ground and reach speed
  // (sampled through the run, since it brakes for corners mid-run).
  const before = await page.evaluate(() => ({ progress: window.__game.player().progress, speed: window.__game.player().speed, angle: window.__game.player().angle }));
  await page.keyboard.down('ArrowUp');
  let topSpeed = 0;
  for (let i = 0; i < 12; i += 1) {
    await page.waitForTimeout(500);
    const s = await page.evaluate(() => Math.abs(window.__game.player().speed));
    if (s > topSpeed) topSpeed = s;
  }
  const mid = await page.evaluate(() => ({ progress: window.__game.player().progress, speed: window.__game.player().speed, angle: window.__game.player().angle, lap: window.__game.player().lap, raceTime: window.__game.world.raceTime }));
  console.log(`playtest: after 6s of throttle: progress ${before.progress.toFixed(0)} -> ${mid.progress.toFixed(0)}, top speed ${topSpeed.toFixed(0)} px/s, lap ${mid.lap}, raceTime ${mid.raceTime.toFixed(1)}s`);
  if (topSpeed < 300) errors.push(`car barely moves: top speed ${topSpeed}`);
  if (mid.progress <= before.progress + 200) errors.push('progress did not grow while accelerating');

  // Steering must turn the car.
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(1200);
  await page.keyboard.up('ArrowLeft');
  const afterSteer = await page.evaluate(() => window.__game.player().angle);
  console.log(`playtest: steering changed heading ${mid.angle.toFixed(2)} -> ${afterSteer.toFixed(2)}`);
  if (Math.abs(afterSteer - mid.angle) < 0.05) errors.push('steering did not turn the car');

  // Pause and resume.
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(300);
  const paused = await page.evaluate(() => window.__game.screen());
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(300);
  const resumed = await page.evaluate(() => window.__game.screen());
  console.log(`playtest: pause = ${paused}, resume = ${resumed}`);
  if (paused !== 'paused' || resumed !== 'play') errors.push(`pause/resume broken: ${paused} -> ${resumed}`);

  // Race time must keep running and the AI must be racing too.
  const ai = await page.evaluate(() => window.__game.world.cars.slice(1).map((c) => ({ progress: Math.round(c.progress), speed: Math.round(c.speed) })));
  console.log(`playtest: AI rivals: ${JSON.stringify(ai)}`);
  if (ai.some((c) => c.progress <= 0)) errors.push('an AI rival is not racing');
  await page.close();
}

async function determinism() {
  execSync('rm -rf /tmp/sgp-out1 /tmp/sgp-out2', { stdio: 'ignore' });
  execSync('MAKEFUN_OUTPUT_DIR=/tmp/sgp-out1 node main.ts', { cwd: ROOT, stdio: 'pipe' });
  execSync('MAKEFUN_OUTPUT_DIR=/tmp/sgp-out2 node main.ts', { cwd: ROOT, stdio: 'pipe' });
  const a = treeHashes('/tmp/sgp-out1');
  const b = treeHashes('/tmp/sgp-out2');
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let diff = 0;
  for (const k of keys) {
    if (a[k] !== b[k]) {
      diff += 1;
      errors.push(`non-deterministic output: ${k}`);
    }
  }
  const dossier = JSON.parse(readFileSync('/tmp/sgp-out1/dossier.json', 'utf8'));
  console.log(`determinism: ${keys.size} files, ${diff} differ; dossier ${statSync('/tmp/sgp-out1/dossier.json').size} bytes`);
  console.log(`dossier files: game ${existsSync('/tmp/sgp-out1/game/index.html') ? 'ok' : 'MISSING'}, screenshots ${readdirSync('/tmp/sgp-out1/screenshots').join(', ')}`);
}

const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
const srv = await serve();
try {
  if (mode === 'all' || mode === 'shots') await takeShots(browser);
  if (mode === 'all' || mode === 'play') await playtest(browser);
  if (mode === 'all') await determinism();
} finally {
  srv.kill();
  await browser.close();
}
if (netErrors.length) errors.push(`external requests: ${netErrors.join(', ')}`);
if (errors.length) {
  console.error(`\nFAIL (${errors.length}):`);
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
