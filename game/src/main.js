// main.js — bootstrap: canvas, game loop, menu keys, debug API.
// The loop runs at requestAnimationFrame with a clamped dt; the race module
// owns all state. URL params (playtest/screenshots only):
//   ?autodrive=1  an AI drives the player car
//   ?quickstart=1 skip the menu straight into the countdown
//   ?car=0|1|2    pre-select a car on the menu
// window.__RACE exposes the race state and test hooks for the check scripts.

import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Race } from './race.js';
import { CARS } from './physics.js';
import { drawWorld, makeView, applyCamera } from './render.js';
import { drawHUD, drawMenu, drawResults } from './hud.js';

const W = 1280;
const H = 720;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
// roundRect shipped in Chrome 99 / Firefox 112; polyfill for older engines.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const rr = typeof r === 'number' ? r : 0;
    this.moveTo(x + rr, y);
    this.arcTo(x + w, y, x + w, y + h, rr);
    this.arcTo(x + w, y + h, x, y + h, rr);
    this.arcTo(x, y + h, x, y, rr);
    this.arcTo(x, y, x + w, y, rr);
    this.closePath();
    return this;
  };
}

const input = new Input();
const audio = new AudioEngine();
const race = new Race(audio);
const view = makeView(W, H);

const params = new URLSearchParams(location.search);
if (params.get('autodrive') === '1') race.autodrive = true;
const carParam = Number.parseInt(params.get('car') ?? '', 10);
if (Number.isInteger(carParam) && carParam >= 0 && carParam < CARS.length) race.carChoice = carParam;

const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;

  // Global keys, handled by state.
  if (input.wasPressed('KeyM')) audio.toggleMute();
  if (race.state === 'menu') {
    if (input.wasPressed('Enter') || input.wasPressed('NumpadEnter')) {
      audio.ensure();
      race.startRace();
    }
    if (input.wasPressed('ArrowLeft')) race.carChoice = (race.carChoice + CARS.length - 1) % CARS.length;
    if (input.wasPressed('ArrowRight')) race.carChoice = (race.carChoice + 1) % CARS.length;
    if (input.wasPressed('Digit1')) race.carChoice = 0;
    if (input.wasPressed('Digit2')) race.carChoice = 1;
    if (input.wasPressed('Digit3')) race.carChoice = 2;
  } else if (race.state === 'finished') {
    if (input.wasPressed('KeyR') || input.wasPressed('Enter')) {
      audio.ensure();
      race.startRace();
    }
    if (input.wasPressed('Escape')) race.toMenu();
  } else {
    // countdown / racing
    if (input.wasPressed('KeyP') || input.wasPressed('Escape')) race.togglePause();
    if (input.wasPressed('KeyR')) {
      audio.ensure();
      race.startRace();
    }
  }

  try {
    if (race.state === 'menu' || race.state === 'finished') {
      // Keep the world visible behind the overlays: idle camera, cars parked.
      race.update(0, { throttle: 0, steer: 0, drift: false });
    } else {
      race.update(dt, input.drive());
    }
  } catch (err) {
    errors.push(`update: ${err && err.message ? err.message : String(err)}`);
  }
  input.endFrame();
  pollCommands();
  debugEl.textContent = JSON.stringify({ ...race.debugState(), errors });

  // ---- render (guarded: one bad frame must never kill the loop)
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    applyCamera(ctx, view, race.state === 'menu' ? null : race.player);
    drawWorld(ctx, race, view);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (race.state === 'menu') {
      drawMenu(ctx, race);
    } else {
      drawHUD(ctx, race, audio);
      if (race.state === 'finished') drawResults(ctx, race);
    }
  } catch (err) {
    errors.push(`render: ${err && err.message ? err.message : String(err)}`);
  }
  requestAnimationFrame(frame);
}

// Debug / playtest API. NOTE: Camoufox's evaluate() runs in a different JS
// realm than page scripts here, so window globals are NOT visible to the
// test driver. State and commands therefore travel through the DOM, which
// both realms share: #__debug mirrors the race state as JSON every frame,
// and #__cmd carries one-shot test commands (setProgress/start/...) keyed
// by a nonce the page polls.
const debugEl = document.createElement('div');
debugEl.id = '__debug';
debugEl.style.display = 'none';
document.body.appendChild(debugEl);
const cmdEl = document.createElement('div');
cmdEl.id = '__cmd';
cmdEl.style.display = 'none';
document.body.appendChild(cmdEl);
let lastCmdNonce = '';

window.__RACE = {
  race,
  input,
  audio,
  errors,
  state: () => race.debugState(),
  start: () => race.startRace(),
  setProgress: (lap, frac, cp) => race.debugSetProgress(lap, frac, cp ?? null),
  setAutodrive: (on) => { race.autodrive = !!on; },
  chooseCar: (i) => { race.carChoice = i; race.reset(); },
};

function pollCommands() {
  const nonce = cmdEl.dataset.nonce || '';
  const raw = cmdEl.dataset.cmd || '';
  if (!nonce || nonce === lastCmdNonce || !raw) return;
  lastCmdNonce = nonce;
  try {
    const cmd = JSON.parse(raw);
    if (cmd.cmd === 'setProgress') race.debugSetProgress(cmd.lap, cmd.frac, cmd.cp ?? null);
    else if (cmd.cmd === 'start') race.startRace();
    else if (cmd.cmd === 'setAutodrive') race.autodrive = !!cmd.on;
    else if (cmd.cmd === 'chooseCar') { race.carChoice = cmd.i; race.reset(); }
  } catch { /* malformed test command: ignore */ }
}

if (params.get('quickstart') === '1') {
  race.startRace();
}

requestAnimationFrame(frame);
