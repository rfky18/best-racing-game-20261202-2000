// physics.js — arcade car model shared by the player and the AI.
// The car has a heading and a velocity vector. At full grip the velocity is
// pulled toward the heading (the car goes where it points); when the driver
// steers hard at speed or holds the handbrake, grip drops and the car drifts:
// the velocity keeps its old direction, the tail slides out, and the renderer
// leaves skid marks. Braking before a corner keeps grip and speed; drifting
// through one looks fast but scrubs speed — that is the K2 trade-off.
//
// Units: pixels, seconds. Speeds are px/s; display converts to km/h.

import { TRACK, nearestIndex, lateralOffset, pointAt, tangentAt, trackLength, trackSamples } from './track.js';

export const CARS = [
  { id: 'komodo', name: 'KOMODO', desc: 'Seimbang — stabil di semua tikungan', color: '#ffc93c', dark: '#c78d12', maxSpeed: 625, accel: 435, grip: 1.0, turn: 2.9 },
  { id: 'elang', name: 'ELANG', desc: 'Top speed tertinggi, licin di tikungan', color: '#37c8ff', dark: '#0f7fb8', maxSpeed: 695, accel: 385, grip: 0.9, turn: 2.65 },
  { id: 'banteng', name: 'BANTENG', desc: 'Handling terbaik, akselerasi galak', color: '#ff4d6d', dark: '#b81e3d', maxSpeed: 575, accel: 475, grip: 1.18, turn: 3.25 },
];

export const CAR_LENGTH = 36;
export const CAR_WIDTH = 19;
const STEP = trackLength / trackSamples;

export function makeCar(spec, x, y, angle) {
  return {
    spec,
    x, y, angle,
    vx: 0, vy: 0,
    speed: 0, // signed forward speed (px/s)
    steerVis: 0, // smoothed steering for the rendered front wheels
    slip: 0, // 0..1, how much the car is sliding sideways right now
    offTrack: false,
    wallHit: 0, // cooldown timer after a wall scrape
    trackIndex: 0,
    trackDist: 0, // distance along the centreline of the nearest sample
    centerDist: 0, // distance from the centreline (wall test hook)
    lap: 0,
    checkpoints: 0, // 0..3 sequential checkpoints passed this lap
    totalProgress: 0, // lap * trackLength + trackDist, for positions
    finished: false,
    finishTime: null,
    lapTimes: [],
    lapStart: 0,
  };
}

/**
 * One physics step. `input` is { throttle: -1..1, steer: -1..1, drift: bool }.
 * Returns nothing; mutates the car and reports drift/off-track via car fields.
 */
export function stepCar(car, input, dt) {
  const spec = car.spec;
  const fwdX = Math.cos(car.angle);
  const fwdY = Math.sin(car.angle);
  // Forward speed is the velocity projected on the heading.
  let speed = car.vx * fwdX + car.vy * fwdY;

  const braking = input.throttle < 0;
  if (input.throttle > 0) speed += spec.accel * input.throttle * dt;
  if (braking) speed += 720 * input.throttle * dt; // throttle is negative
  if (input.throttle === 0) speed -= Math.sign(speed) * 90 * dt; // rolling drag
  // Off-track (grass) drags hard and caps speed.
  const near = nearestIndex(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  const lat = lateralOffset(car.x, car.y, near.index);
  car.offTrack = Math.abs(lat) > TRACK.halfWidth - 4;
  const cap = car.offTrack ? spec.maxSpeed * 0.42 : spec.maxSpeed;
  if (speed > cap) speed -= Math.min(speed - cap, 520 * dt);
  if (speed < -160) speed = -160;
  if (Math.abs(speed) < 4 && input.throttle === 0) speed = 0;

  // Steering: turn rate grows with speed up to a point, then falls off so
  // high-speed steering is stable; the handbrake sharpens the turn.
  const speedFactor = Math.min(1, Math.abs(speed) / 260);
  const highSpeedDamp = 1 / (1 + Math.max(0, Math.abs(speed) - 380) / 420);
  let turnRate = input.steer * spec.turn * speedFactor * highSpeedDamp;
  if (input.drift && Math.abs(speed) > 120) turnRate *= 1.55;
  car.angle += turnRate * dt * Math.sign(speed || 1);
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, dt * 10);

  // Grip: velocity is pulled toward the heading. Drifting or hard steering at
  // speed lowers grip, so the car keeps sliding sideways (visible drift).
  const hardSteer = Math.abs(input.steer) > 0.75 && Math.abs(speed) > 300;
  const wantDrift = (input.drift && Math.abs(speed) > 140) || hardSteer;
  const grip = (wantDrift ? 2.6 : 7.5) * spec.grip;
  const targetSlip = wantDrift ? 1 : 0;
  car.slip += (targetSlip - car.slip) * Math.min(1, dt * (wantDrift ? 6 : 3));
  if (wantDrift) speed -= Math.abs(speed) * 0.22 * dt; // drifting scrubs speed

  const nFwdX = Math.cos(car.angle);
  const nFwdY = Math.sin(car.angle);
  const k = Math.min(1, grip * dt);
  car.vx += (nFwdX * speed - car.vx) * k;
  car.vy += (nFwdY * speed - car.vy) * k;
  car.speed = car.vx * nFwdX + car.vy * nFwdY;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Wall: the track edge is a hard wall. Push the car back inside, kill some
  // speed, and flag a scrape the renderer shows as sparks.
  const after = nearestIndex(car.x, car.y, car.trackIndex);
  car.trackIndex = after.index;
  const latAfter = lateralOffset(car.x, car.y, after.index);
  const maxLat = TRACK.halfWidth + CAR_WIDTH * 0.45;
  if (Math.abs(latAfter) > maxLat) {
    const ta = tangentAt(after.index);
    const nx = -Math.sin(ta);
    const ny = Math.cos(ta);
    const over = Math.abs(latAfter) - maxLat;
    const sgn = Math.sign(latAfter);
    car.x -= nx * sgn * over;
    car.y -= ny * sgn * over;
    // Kill the velocity component pointing into the wall.
    const intoWall = car.vx * nx * sgn + car.vy * ny * sgn;
    if (intoWall > 0) {
      car.vx -= nx * sgn * intoWall * 1.4;
      car.vy -= ny * sgn * intoWall * 1.4;
    }
    car.speed *= 0.82;
    if (car.wallHit <= 0) car.wallHit = 0.35;
  }
  if (car.wallHit > 0) car.wallHit -= dt;

  car.trackDist = after.index * STEP;
  car.centerDist = after.dist; // distance from the centreline (wall test hook)
}
