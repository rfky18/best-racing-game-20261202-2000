// hud.js — everything drawn in screen space: the top HUD bar (lap, position,
// timer, speed), the minimap, start lights, menu, results and pause screens.
// The HUD sits at the top and bottom edges so it never covers the racing line.

import { TRACK, trackSamples, pointAt } from './track.js';
import { CARS } from './physics.js';
import { formatTime } from './storage.js';

const W = 1280;
const H = 720;

function bar(ctx, x, y, w, h, frac, color, bg = 'rgba(0,0,0,0.45)') {
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

export function drawHUD(ctx, race, audio) {
  const p = race.player;
  // Top bar.
  ctx.fillStyle = 'rgba(10,14,20,0.82)';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(0, 64, W, 3);

  // Left: lap + position.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(p.lap + 1, TRACK.laps)}/${TRACK.laps}`, 18, 42);
  const posColor = race.playerPos === 1 ? '#ffd23e' : race.playerPos === 2 ? '#cfd8dc' : race.playerPos === 3 ? '#ff9e57' : '#ffffff';
  ctx.fillStyle = posColor;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(`${ordinal(race.playerPos)}/4`, 150, 43);

  // Centre: race time + best lap.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(formatTime(race.time), W / 2, 42);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '14px system-ui, sans-serif';
  const bestLap = p.lapTimes.length > 0 ? Math.min(...p.lapTimes) : null;
  ctx.fillText(`BEST LAP ${formatTime(bestLap ?? race.best.bestLap)}`, W / 2, 58);

  // Right: speed.
  ctx.textAlign = 'right';
  const kmh = Math.round(Math.abs(p.speed) * 0.45);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText(String(kmh), W - 88, 46);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('km/h', W - 18, 44);
  bar(ctx, W - 240, 54, 150, 6, Math.abs(p.speed) / p.spec.maxSpeed, p.speed > p.spec.maxSpeed * 0.92 ? '#ff5252' : '#37c8ff');
  // Off-track / drift warnings.
  ctx.textAlign = 'right';
  if (p.offTrack && race.state === 'racing') {
    ctx.fillStyle = '#ffb300';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('⚠ OFF TRACK — LAMBAT', W - 260, 44);
  } else if (p.slip > 0.6 && race.state === 'racing') {
    ctx.fillStyle = '#ff8a65';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('DRIFT!', W - 260, 44);
  }

  drawMinimap(ctx, race);

  // Bottom-left hints.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('↑ gas · ↓ rem · ← → setir · SPASI drift · P jeda · M suara ' + (audio.muted ? '(MATI)' : '(NYALA)') + ' · R restart', 14, H - 12);

  // Countdown lights.
  if (race.state === 'countdown') {
    const cx = W / 2;
    const cy = 150;
    ctx.fillStyle = 'rgba(10,14,20,0.85)';
    ctx.beginPath();
    ctx.roundRect(cx - 110, cy - 34, 220, 68, 12);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const lit = race.lights > i;
      ctx.fillStyle = lit ? '#ff2d2d' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(cx - 70 + i * 70, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(255,45,45,0.35)';
        ctx.beginPath();
        ctx.arc(cx - 70 + i * 70, cy, 30, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (race.state === 'racing' && race.go && race.time < 1.2) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7dff5e';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('GO!', W / 2, 220);
  }
  if (race.paused) {
    ctx.fillStyle = 'rgba(8,10,14,0.62)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText('JEDA', W / 2, H / 2 - 8);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('Tekan P untuk lanjut · R untuk restart · ESC ke menu', W / 2, H / 2 + 34);
  }
}

function drawMinimap(ctx, race) {
  const mw = 218;
  const mh = 132;
  const x0 = W - mw - 14;
  const y0 = H - mh - 34;
  ctx.fillStyle = 'rgba(10,14,20,0.78)';
  ctx.beginPath();
  ctx.roundRect(x0, y0, mw, mh, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const sx = mw / 1950;
  const sy = mh / 1300;
  const s = Math.min(sx, sy);
  const ox = x0 + (mw - 1900 * s) / 2;
  const oy = y0 + (mh - 1250 * s) / 2 + 6;
  // Track outline.
  ctx.beginPath();
  for (let i = 0; i <= trackSamples; i += 4) {
    const [x, y] = pointAt(i);
    const px = ox + x * s;
    const py = oy + y * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = '#8a929c';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Start tick.
  {
    const [x, y] = pointAt(0);
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(ox + x * s - 3, oy + y * s - 3, 6, 6);
  }
  // Cars.
  for (const car of race.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(TRACK.name, x0 + 10, y0 + 14);
}

export function drawMenu(ctx, race) {
  ctx.fillStyle = 'rgba(8,12,18,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('★  MERAPI GRAND PRIX  ★', W / 2, 108);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('BALAPAN SIRKUIT', W / 2, 168);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText('3 lap di Sirkuit Merapi melawan 3 rival — rem lebih awal, drift di tikungan, rebut posisi 1.', W / 2, 200);

  // Car cards.
  const cw = 250;
  const gap = 26;
  const total = cw * 3 + gap * 2;
  const x0 = (W - total) / 2;
  for (let i = 0; i < CARS.length; i++) {
    const c = CARS[i];
    const x = x0 + i * (cw + gap);
    const y = 238;
    const sel = race.carChoice === i;
    ctx.fillStyle = sel ? 'rgba(255,210,62,0.16)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(x, y, cw, 218, 14);
    ctx.fill();
    ctx.strokeStyle = sel ? '#ffd23e' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = sel ? 3 : 1.5;
    ctx.stroke();
    // Car top view.
    ctx.save();
    ctx.translate(x + cw / 2, y + 62);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = c.dark;
    ctx.fillRect(-17, -11, 5, 22);
    ctx.fillRect(12, -11, 5, 22);
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.roundRect(-13, -10, 26, 62, 7);
    ctx.fill();
    ctx.fillStyle = '#22262c';
    ctx.beginPath();
    ctx.roundRect(-8, 6, 16, 16, 4);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(c.name, x + cw / 2, y + 148);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(c.desc, x + cw / 2, y + 170);
    // Stat line: top speed / accel / handling.
    ctx.textAlign = 'left';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = '#c7d2de';
    ctx.fillText(`KEC ${Math.round(c.maxSpeed * 0.45)} km/h`, x + 16, y + 196);
    ctx.fillText(`AKS ${Math.round(c.accel / 5)}`, x + 96, y + 196);
    ctx.fillText(`KEMUDI ${c.grip >= 1.1 ? '★★★' : c.grip >= 1 ? '★★☆' : '★☆☆'}`, x + 168, y + 196);
    ctx.textAlign = 'center';
    if (sel) {
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('▼ DIPILIH — tekan 1/2/3 atau ← →', x + cw / 2, y + 240);
    }
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('TEKAN ENTER UNTUK BALAPAN', W / 2, 528);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('↑ gas · ↓ rem · ← → setir · SPASI drift (handbrake) · P jeda · M suara · R restart', W / 2, 560);
  const best = race.best;
  ctx.fillText(
    `REKOR: Best lap ${formatTime(best.bestLap)} · Best race ${formatTime(best.bestRace)}`,
    W / 2, 588,
  );
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Sirkuit Merapi — 3 lap · 4 mobil · dibuat dari nol untuk make.fun', W / 2, 690);
}

export function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(8,12,18,0.66)';
  ctx.fillRect(0, 0, W, H);
  const p = race.player;
  const panelW = 620;
  const panelH = 430;
  const x0 = (W - panelW) / 2;
  const y0 = (H - panelH) / 2 - 10;
  ctx.fillStyle = '#10151d';
  ctx.beginPath();
  ctx.roundRect(x0, y0, panelW, panelH, 16);
  ctx.fill();
  ctx.strokeStyle = race.playerPos === 1 ? '#ffd23e' : 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = race.playerPos === 1 ? '#ffd23e' : '#ffffff';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(race.playerPos === 1 ? '🏆 MENANG!' : 'FINISH!', W / 2, y0 + 66);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`Posisi ${ordinal(race.playerPos)} dari 4 — ${p.spec.name}`, W / 2, y0 + 106);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText(`Waktu total  ${formatTime(p.finishTime)}`, W / 2, y0 + 142);
  const bestLap = p.lapTimes.length ? Math.min(...p.lapTimes) : null;
  ctx.fillText(`Best lap  ${formatTime(bestLap)}${race.newBestLap ? '  ★ REKOR BARU!' : ''}`, W / 2, y0 + 172);
  if (race.newBestRace) {
    ctx.fillStyle = '#7dff5e';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('★ REKOR BALAPAN BARU! ★', W / 2, y0 + 200);
  }
  // Standings.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('KLASEMEN AKHIR', W / 2, y0 + 238);
  race.positions.forEach((car, i) => {
    const y = y0 + 268 + i * 30;
    ctx.textAlign = 'left';
    ctx.fillStyle = car.isPlayer ? '#ffd23e' : '#ffffff';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(`${ordinal(i + 1)}`, x0 + 90, y);
    ctx.fillStyle = car.color;
    ctx.fillRect(x0 + 140, y - 14, 18, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.isPlayer ? 'KAMU' : car.name, x0 + 170, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c7d2de';
    ctx.fillText(car.finished ? formatTime(car.finishTime) : `Lap ${Math.min(car.lap + 1, TRACK.laps)}/3`, x0 + panelW - 90, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('R — BALAPAN LAGI   ·   ESC — MENU', W / 2, y0 + panelH - 22);
}
