// ai.js — one AI driver per opponent. The driver looks ahead along the
// centreline, steers toward a point in front of the car, and brakes for
// corners: the sharper the curvature ahead, the lower the target speed.
// Each AI has its own lateral offset (its racing line), skill (top speed
// factor) and a mild rubber band so the field stays close all race —
// the AI can be overtaken and can overtake back (K2).

import { pointAt, tangentAt, trackSamples, maxCurvatureAhead, sampleDistance } from './track.js';

export function makeDriver(skill, laneOffset) {
  return { skill, laneOffset };
}

/**
 * Driving input for one AI car this frame.
 * `car` is the physics car; `playerProgress` is the player's totalProgress
 * for the rubber band; `dt` is unused but kept for a uniform driver API.
 */
export function aiInput(car, driver, playerProgress, dt) {
  void dt;
  const idx = car.trackIndex;
  const speed = Math.max(0, car.speed);
  // Lookahead grows with speed so the car aims further down the straight.
  const look = Math.round(6 + speed * 0.055);
  const target = pointAt(idx + look);
  const tAng = tangentAt(idx + look);
  // Racing line offset: laneOffset is the canonical key; accept `lane` too
  // so a hand-built driver object cannot silently produce NaN.
  const lane = Number.isFinite(driver.laneOffset) ? driver.laneOffset : (Number.isFinite(driver.lane) ? driver.lane : 0);
  // Aim at the target point shifted onto this driver's racing line.
  const nx = -Math.sin(tAng);
  const ny = Math.cos(tAng);
  const tx = target[0] + nx * lane;
  const ty = target[1] + ny * lane;
  const want = Math.atan2(ty - car.y, tx - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Corner speed: a corner of curvature c taken at lateral accel ~850 px/s^2
  // wants speed sqrt(850 / c). Brake early when the corner ahead is sharp.
  // The lookahead is short (braking distance at 720 px/s^2 is small), so the
  // car carries speed deep into the corner entry instead of lifting early.
  const ahead = maxCurvatureAhead(idx + 4, Math.round(6 + speed * 0.03));
  const cornerSpeed = ahead > 0.0004 ? Math.sqrt(850 / ahead) : 9999;
  let targetSpeed = Math.min(car.spec.maxSpeed * driver.skill, cornerSpeed);
  // Rubber band: catch up when far behind, ease off when far ahead.
  const gap = playerProgress - car.totalProgress;
  if (gap > 350) targetSpeed *= 1.07;
  else if (gap < -350) targetSpeed *= 0.94;

  let throttle = 1;
  if (speed > targetSpeed) throttle = speed > targetSpeed + 60 ? -0.9 : 0;
  // Nudge the throttle when the car is badly off its line (recovery).
  return { throttle, steer, drift: false };
}

/** Grid slot for a car: behind the start line, staggered two by two.
 * Rows are 8 samples (~42 px) apart so 36 px cars never overlap. */
export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -22 : 22;
  const idx = trackSamples - 4 - row * 8;
  const p = pointAt(idx);
  const t = tangentAt(idx);
  const nx = -Math.sin(t);
  const ny = Math.cos(t);
  return { x: p[0] + nx * side, y: p[1] + ny * side, angle: t };
}

export { sampleDistance };
