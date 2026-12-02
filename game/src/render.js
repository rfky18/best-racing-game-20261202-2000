// render.js — draws the world: grass, track ribbon, kerbs, start line,
// scenery, skid marks, cars, particles, speed lines. Everything is canvas
// 2D, no images. The camera fits the whole circuit on screen (the track
// must read from one screenshot) with a small pull toward the player car.

import { TRACK, trackBounds, trackSamples, pointAt, tangentAt, curvatureAt, decorations } from './track.js';
import { CAR_LENGTH, CAR_WIDTH } from './physics.js';

// Precomputed track path (centreline polyline) reused every frame.
const trackPath = new Path2D();
for (let i = 0; i <= trackSamples; i++) {
  const [x, y] = pointAt(i);
  if (i === 0) trackPath.moveTo(x, y);
  else trackPath.lineTo(x, y);
}
trackPath.closePath();

// Kerb segments: samples where the corner is sharp enough to deserve paint.
const KERBS = [];
for (let i = 0; i < trackSamples; i += 2) {
  if (Math.abs(curvatureAt(i)) > 0.0016) KERBS.push(i);
}

export function makeView(canvasW, canvasH) {
  const bw = trackBounds.maxX - trackBounds.minX + TRACK.halfWidth * 2;
  const bh = trackBounds.maxY - trackBounds.minY + TRACK.halfWidth * 2;
  const scale = Math.min((canvasW - 70) / bw, (canvasH - 150) / bh);
  const cx = (trackBounds.minX + trackBounds.maxX) / 2;
  const cy = (trackBounds.minY + trackBounds.maxY) / 2;
  return { scale, cx, cy, canvasW, canvasH };
}

export function applyCamera(ctx, view, player) {
  const px = player ? player.x : view.cx;
  const py = player ? player.y : view.cy;
  // Pull the view 12% toward the player so the action stays centred.
  const ox = view.canvasW / 2 - (view.cx + (px - view.cx) * 0.12) * view.scale;
  const oy = 78 + (view.canvasH - 78) / 2 - (view.cy + (py - view.cy) * 0.12) * view.scale;
  ctx.setTransform(view.scale, 0, 0, view.scale, ox, oy);
  return { ox, oy };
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

export function drawWorld(ctx, race, view) {
  const { scale } = view;
  // Grass.
  ctx.fillStyle = '#4c9a45';
  ctx.fillRect(-400, -400, TRACK.worldW + 800, TRACK.worldH + 800);
  // Mown stripes: alternating light bands across the grass for texture.
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let y = 0; y < TRACK.worldH; y += 120) ctx.fillRect(0, y, TRACK.worldW, 60);
  // Dirt runoff ring just outside the asphalt.
  ctx.strokeStyle = '#b98d54';
  ctx.lineWidth = TRACK.halfWidth * 2 + 26;
  ctx.lineJoin = 'round';
  ctx.stroke(trackPath);
  // Asphalt ribbon.
  ctx.strokeStyle = '#33373e';
  ctx.lineWidth = TRACK.halfWidth * 2;
  ctx.stroke(trackPath);
  ctx.strokeStyle = '#3d424b';
  ctx.lineWidth = TRACK.halfWidth * 2 - 10;
  ctx.stroke(trackPath);
  // Centre dashes.
  ctx.strokeStyle = 'rgba(232,200,50,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.stroke(trackPath);
  ctx.setLineDash([]);
  // Edge lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.5;
  ctx.stroke(trackPath);
  // Kerbs on the sharp corners (red/white blocks on the outer edge).
  for (let n = 0; n < KERBS.length; n++) {
    const i = KERBS[n];
    const c = curvatureAt(i);
    const [x, y] = pointAt(i);
    const t = tangentAt(i);
    const side = c > 0 ? 1 : -1; // outer edge of the corner
    const nx = -Math.sin(t) * side;
    const ny = Math.cos(t) * side;
    const ex = x + nx * (TRACK.halfWidth + 2);
    const ey = y + ny * (TRACK.halfWidth + 2);
    ctx.fillStyle = n % 2 === 0 ? '#e23b3b' : '#f2f2f2';
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(t);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }
  // Start / finish line: checkered band across the track at sample 0.
  {
    const [x, y] = pointAt(0);
    const t = tangentAt(0);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t);
    const rows = 2, cols = 8, cw = (TRACK.halfWidth * 2) / cols, ch = 9;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#111' : '#f5f5f5';
        ctx.fillRect(-TRACK.halfWidth + col * cw, -ch + r * ch, cw, ch);
      }
    }
    ctx.restore();
  }
  // Trees and tyre stacks.
  for (const tr of decorations.trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.arc(tr.x + 3, tr.y + 4, tr.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tr.shade > 0.5 ? '#2e7d32' : '#388e3c';
    ctx.beginPath();
    ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(tr.x - tr.r * 0.3, tr.y - tr.r * 0.3, tr.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const ty of decorations.tyres) {
    ctx.fillStyle = '#1d1d1d';
    ctx.beginPath();
    ctx.arc(ty.x, ty.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3a3a';
    ctx.beginPath();
    ctx.arc(ty.x, ty.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grandstand block in the infield, clear of the racing line.
  {
    ctx.save();
    ctx.translate(760, 720);
    ctx.fillStyle = '#5d6b7a';
    ctx.fillRect(-130, -24, 260, 48);
    ctx.fillStyle = '#7e8fa1';
    for (let r = 0; r < 3; r++) ctx.fillRect(-130, -24 + r * 17, 260, 8);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MERAPI', 0, 6);
    ctx.restore();
  }

  // Skid marks (fading).
  ctx.lineCap = 'round';
  for (const s of race.skids) {
    ctx.strokeStyle = `rgba(15,15,15,${0.5 * s.life})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }

  // Cars.
  for (const car of race.cars) drawCar(ctx, car, race);

  // Particles (smoke, dust, sparks).
  for (const p of race.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = `rgba(${p.color},${(0.55 * a).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }

  // Speed lines at high speed, in screen space.
  const ps = Math.abs(race.player.speed);
  if (ps > 430 && race.state === 'racing') {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const n = Math.min(14, Math.floor((ps - 430) / 18));
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + race.time * 0.7;
      const r0 = 330 + ((i * 53) % 90);
      const x1 = view.canvasW / 2 + Math.cos(a) * r0;
      const y1 = view.canvasH / 2 + Math.sin(a) * r0;
      const x2 = view.canvasW / 2 + Math.cos(a) * (r0 + 26);
      const y2 = view.canvasH / 2 + Math.sin(a) * (r0 + 26);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }
  void scale;
}

function drawCar(ctx, car, race) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(2, 3, CAR_LENGTH / 2 + 1, CAR_WIDTH / 2 + 1, car.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);
  const w = CAR_WIDTH;
  const l = CAR_LENGTH;
  // Rear + front wings.
  ctx.fillStyle = car.dark;
  ctx.fillRect(-l / 2 - 2, -w / 2 - 1, 5, w + 2);
  ctx.fillRect(l / 2 - 3, -w / 2 - 1, 5, w + 2);
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -l / 2, -w / 2, l, w, 6);
  ctx.fill();
  // Nose stripe.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(2, -2.5, l / 2 - 2, 5);
  // Cockpit + helmet.
  ctx.fillStyle = '#22262c';
  roundRect(ctx, -6, -6.5, 13, 13, 4);
  ctx.fill();
  ctx.fillStyle = car.isPlayer ? '#ffffff' : '#ffd23e';
  ctx.beginPath();
  ctx.arc(1, 0, 4.2, 0, Math.PI * 2);
  ctx.fill();
  // Wheels (front pair steers visibly).
  ctx.fillStyle = '#151515';
  const steer = car.steerVis * 0.35;
  for (const [wx, wy] of [[l / 2 - 7, -w / 2 - 2], [l / 2 - 7, w / 2 - 2], [-l / 2 + 6, -w / 2 - 2], [-l / 2 + 6, w / 2 - 2]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (wx > 0) ctx.rotate(steer);
    ctx.fillRect(-4.5, -2.5, 9, 5);
    ctx.restore();
  }
  // Player marker: white ring so the eye finds your car instantly.
  if (car.isPlayer) {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2;
    roundRect(ctx, -l / 2 - 3, -w / 2 - 3, l + 6, w + 6, 8);
    ctx.stroke();
  }
  ctx.restore();
  // Name label above the car (world space, upright). Skipped on the menu
  // (parked cars bunch up) and for AI cars crowded by another car, so labels
  // never stack on top of each other.
  const crowded = !car.isPlayer && race.cars.some((o) => o !== car && Math.hypot(o.x - car.x, o.y - car.y) < 62);
  if (race.state !== 'menu' && !crowded) {
    ctx.save();
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const label = car.isPlayer ? 'KAMU' : car.name;
    const tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, car.x - tw / 2, car.y - CAR_WIDTH / 2 - 22, tw, 16, 5);
    ctx.fill();
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
    ctx.fillText(label, car.x, car.y - CAR_WIDTH / 2 - 7);
    ctx.restore();
  }
  void race;
}
