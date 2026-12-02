// track.js — Sirkuit Merapi: closed-loop track geometry.
// A closed Catmull-Rom spline through hand-placed control points gives the
// circuit its shape (long main straight, tight hairpin, inner notch, S-curves).
// All distances are in world pixels. The module is pure geometry: no DOM, no
// audio, no game state. It precomputes dense samples so the race code can ask
// for the nearest point on the centreline in O(window) time.

export const TRACK = {
  name: 'SIRKUIT MERAPI',
  laps: 3,
  halfWidth: 48,
  worldW: 1900,
  worldH: 1250,
};

// Control points, clockwise, y grows downwards. The start/finish straight is
// the bottom edge (P0..P3); the hairpin is the right-hand U (P4..P7); the
// inner notch (P8) and the top S (P9..P11) make the shape recognisable.
const CONTROL = [
  [280, 935], [700, 940], [1150, 940], [1560, 935],
  [1750, 760], [1730, 540], [1560, 430], [1380, 500],
  [1280, 680], [1100, 480], [850, 360], [580, 400],
  [420, 580], [320, 740],
];

const SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    const seg = Math.max(8, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6));
    for (let j = 0; j < seg; j++) pts.push(catmullRom(p0, p1, p2, p3, j / seg));
  }
  // Resample to exactly SAMPLES evenly spaced points (arc-length uniform).
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[pts.length];
  const out = [];
  let j = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const d = (i / SAMPLES) * total;
    while (j < pts.length - 1 && cum[j + 1] < d) j++;
    const a = pts[j];
    const b = pts[(j + 1) % pts.length];
    const segLen = cum[j + 1] - cum[j] || 1;
    const t = (d - cum[j]) / segLen;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  // Rotate so sample 0 (the start/finish line) sits mid-way along the long
  // bottom straight, where the track runs straight — not mid-corner, where
  // a standing start would point a car at the grass.
  const rot = Math.round(SAMPLES * 0.19);
  return { points: [...out.slice(rot), ...out.slice(0, rot)], length: total };
}

const { points, length } = buildSamples();
const step = length / SAMPLES;

// Per-sample tangent angle and curvature (signed, 1/px), smoothed.
const tangents = points.map((_, i) => {
  const a = points[(i - 1 + SAMPLES) % SAMPLES];
  const b = points[(i + 1) % SAMPLES];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
});
const curvature = points.map((_, i) => {
  let d = tangents[(i + 1) % SAMPLES] - tangents[(i - 1 + SAMPLES) % SAMPLES];
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d / (2 * step);
});
// Smooth curvature over a small window so AI braking is not jittery.
for (let pass = 0; pass < 2; pass++) {
  for (let i = 0; i < SAMPLES; i++) {
    curvature[i] = (curvature[(i - 2 + SAMPLES) % SAMPLES] + curvature[(i - 1 + SAMPLES) % SAMPLES] * 2 + curvature[i] * 3 + curvature[(i + 1) % SAMPLES] * 2 + curvature[(i + 2) % SAMPLES]) / 9;
  }
}

// Bounding box of the centreline, for the camera fit.
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const [x, y] of points) {
  if (x < minX) minX = x;
  if (y < minY) minY = y;
  if (x > maxX) maxX = x;
  if (y > maxY) maxY = y;
}

export const trackLength = length;
export const trackSamples = SAMPLES;
export const trackBounds = { minX, minY, maxX, maxY };

export function pointAt(i) {
  return points[((i % SAMPLES) + SAMPLES) % SAMPLES];
}
export function tangentAt(i) {
  return tangents[((i % SAMPLES) + SAMPLES) % SAMPLES];
}
export function curvatureAt(i) {
  return curvature[((i % SAMPLES) + SAMPLES) % SAMPLES];
}
export function sampleDistance(i) {
  return ((i % SAMPLES) + SAMPLES) % SAMPLES * step;
}

/** Nearest sample index to (x, y), searching a window around `hint` (last known index). */
export function nearestIndex(x, y, hint = 0) {
  let best = hint;
  let bestD = Infinity;
  const W = 40;
  for (let k = -W; k <= W; k++) {
    const i = ((hint + k) % SAMPLES + SAMPLES) % SAMPLES;
    const p = points[i];
    const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  // If the hint was stale (teleport / race start), fall back to a full scan.
  if (bestD > 120 * 120) {
    for (let i = 0; i < SAMPLES; i++) {
      const p = points[i];
      const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Lateral offset of (x, y) from the centreline at sample i (positive = left of travel). */
export function lateralOffset(x, y, i) {
  const p = points[((i % SAMPLES) + SAMPLES) % SAMPLES];
  const t = tangents[((i % SAMPLES) + SAMPLES) % SAMPLES];
  const dx = x - p[0];
  const dy = y - p[1];
  return -Math.sin(t) * dx + Math.cos(t) * dy;
}

/** Curvature ahead of sample i, worst over the next `look` samples (1/px). */
export function maxCurvatureAhead(i, look) {
  let m = 0;
  for (let k = 0; k < look; k++) {
    const c = Math.abs(curvature[(i + k) % SAMPLES]);
    if (c > m) m = c;
  }
  return m;
}

// ---------------------------------------------------------------- decorations
// Deterministic pseudo-random (mulberry32) so the scenery is identical every run.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const decorations = (() => {
  const rnd = mulberry32(20261203);
  const trees = [];
  let guard = 0;
  while (trees.length < 90 && guard++ < 4000) {
    const x = 40 + rnd() * (TRACK.worldW - 80);
    const y = 40 + rnd() * (TRACK.worldH - 80);
    const { dist } = nearestIndex(x, y, Math.floor(rnd() * SAMPLES));
    if (dist > TRACK.halfWidth + 55 && dist < 420) {
      trees.push({ x, y, r: 9 + rnd() * 9, shade: rnd() });
    }
  }
  // Tyre stacks marking the hairpin outside edge: the apex is the sample
  // with the highest sustained curvature, found from the data (not a guess).
  let apex = 0;
  let apexScore = -1;
  for (let i = 0; i < SAMPLES; i++) {
    let s = 0;
    for (let k = -10; k <= 10; k++) s += Math.abs(curvature[(i + k + SAMPLES) % SAMPLES]);
    if (s > apexScore) { apexScore = s; apex = i; }
  }
  const tyres = [];
  for (let i = 0; i < 10; i++) {
    const idx = apex - 15 + i * 3;
    const p = pointAt(idx);
    const t = tangentAt(idx);
    const nx = Math.cos(t + Math.PI / 2);
    const ny = Math.sin(t + Math.PI / 2);
    tyres.push({ x: p[0] + nx * (TRACK.halfWidth + 22), y: p[1] + ny * (TRACK.halfWidth + 22) });
  }
  return { trees, tyres };
})();
