// race.js — the race itself: state machine, laps, positions, timing.
// States: menu -> countdown (3-2-1-GO) -> racing -> finished (results).
// Pause freezes racing/countdown. Lap counting needs all three checkpoints
// passed in order before crossing the start line counts as a lap, so cutting
// the track cannot farm laps. Positions come from total progress along the
// centreline; finished cars rank by finish time.

import { TRACK, trackLength, trackSamples, pointAt, tangentAt } from './track.js';
import { CARS, makeCar, stepCar, CAR_LENGTH } from './physics.js';
import { makeDriver, aiInput, gridSlot } from './ai.js';
import { loadBest, saveBest } from './storage.js';

const CHECKPOINTS = [0.25, 0.5, 0.75]; // fractions of the lap, in order
const AI_DEFS = [
  { name: 'RAKA', color: '#37c8ff', dark: '#0f7fb8', skill: 0.985, lane: -24 },
  { name: 'SARI', color: '#7dff5e', dark: '#3d9c1e', skill: 0.955, lane: 24 },
  { name: 'BIMO', color: '#c77dff', dark: '#7a2fd0', skill: 0.925, lane: 0 },
];

export class Race {
  constructor(audio) {
    this.audio = audio;
    this.state = 'menu'; // menu | countdown | racing | finished
    this.paused = false;
    this.carChoice = 0; // index into CARS, picked on the menu
    this.cars = [];
    this.drivers = [];
    this.player = null;
    this.time = 0; // race clock (racing only)
    this.countdown = 0; // seconds into the countdown
    this.lights = 0; // 0..3 red lights lit
    this.go = false;
    this.positions = []; // cars sorted by progress, best first
    this.playerPos = 1;
    this.skids = []; // {x1,y1,x2,y2,life} fading tyre marks
    this.particles = []; // {x,y,vx,vy,life,maxLife,color,size} smoke / sparks
    this.best = loadBest();
    this.newBestLap = false;
    this.newBestRace = false;
    this.finishOrder = [];
    this.autodrive = false; // demo/playtest: an AI drives the player car
    this._beeped = 0;
    this._prevIdx = [];
    this.reset();
  }

  reset() {
    const spec = CARS[this.carChoice];
    const defs = [
      { spec, name: 'KAMU', isPlayer: true },
      ...AI_DEFS.map((d, i) => ({
        spec: CARS[(this.carChoice + 1 + i) % CARS.length],
        name: d.name, color: d.color, dark: d.dark, skill: d.skill, lane: d.lane,
      })),
    ];
    this.cars = defs.map((d, slot) => {
      const g = gridSlot(slot);
      const car = makeCar(d.spec, g.x, g.y, g.angle);
      car.name = d.name;
      car.isPlayer = !!d.isPlayer;
      car.color = d.isPlayer ? spec.color : d.color;
      car.dark = d.isPlayer ? spec.dark : d.dark;
      car.trackIndex = trackSamples - 4 - Math.floor(slot / 2) * 8;
      car.trackDist = car.trackIndex * (trackLength / trackSamples);
      car.lapStart = 0;
      return car;
    });
    this.player = this.cars[0];
    this.drivers = this.cars.map((c, i) => (i === 0 ? null : makeDriver(AI_DEFS[i - 1].skill, AI_DEFS[i - 1].lane)));
    this.time = 0;
    this.countdown = 0;
    this.lights = 0;
    this.go = false;
    this._beeped = 0;
    this.skids = [];
    this.particles = [];
    this.positions = [...this.cars];
    this.playerPos = 1;
    this.finishOrder = [];
    this.newBestLap = false;
    this.newBestRace = false;
    this._prevIdx = this.cars.map((c) => c.trackIndex);
  }

  startRace() {
    this.reset();
    this.state = 'countdown';
    this.paused = false;
    this.audio.ensure();
  }

  toMenu() {
    this.state = 'menu';
    this.paused = false;
    this.reset();
  }

  togglePause() {
    if (this.state === 'racing' || this.state === 'countdown') this.paused = !this.paused;
  }

  /** True while the cars may move (racing, not paused, after GO). */
  get racing() {
    return this.state === 'racing' && !this.paused && this.go;
  }

  update(dt, input) {
    if (this.paused) return;
    if (this.state === 'countdown') {
      this.countdown += dt;
      const lit = Math.min(3, Math.floor(this.countdown / 0.8) + 1);
      if (lit > this._beeped && lit <= 3) {
        this._beeped = lit;
        this.audio.countBeep();
      }
      this.lights = lit;
      if (this.countdown >= 2.6) {
        this.state = 'racing';
        this.go = true;
        this.audio.goBeep();
        for (const c of this.cars) c.lapStart = 0;
      }
      return;
    }
    if (this.state !== 'racing') return;

    this.time += dt;
    // Player input (or the demo autopilot) + one AI driver per opponent.
    const pInput = this.autodrive
      ? aiInput(this.player, { skill: 0.97, laneOffset: -10 }, this.player.totalProgress, dt)
      : input;
    if (!this.go) pInput.throttle = 0;
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (car.finished) continue;
      const inp = i === 0 ? pInput : aiInput(car, this.drivers[i], this.player.totalProgress, dt);
      const prevX = car.x;
      const prevY = car.y;
      const prevAngle = car.angle;
      stepCar(car, inp, dt);
      this._trackLap(car, dt);
      // Skid marks + smoke while sliding; sparks while scraping the wall.
      if (car.slip > 0.55 && Math.abs(car.speed) > 160) {
        this._addSkid(car, prevX, prevY, prevAngle);
        if (Math.random() < 0.5) this._addSmoke(car);
      }
      if (car.offTrack && Math.abs(car.speed) > 200 && Math.random() < 0.3) this._addDust(car);
      if (car.wallHit > 0.25 && Math.random() < 0.6) this._addSparks(car);
    }

    // Positions: finished cars first by finish time, then by progress.
    this.positions = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    this.playerPos = this.positions.indexOf(this.player) + 1;

    // Finish: the player (or an AI) completing lap 3 ends the race when the
    // player crosses; AI finishing first is recorded, race ends on player.
    if (this.player.finished && this.state === 'racing') {
      this.state = 'finished';
      this.audio.finishJingle();
      if (this.best.bestRace === null || this.player.finishTime < this.best.bestRace) {
        this.best = saveBest({ bestRace: this.player.finishTime });
        this.newBestRace = true;
      }
    }

    // Decay effects.
    for (const s of this.skids) s.life -= dt * 0.12;
    this.skids = this.skids.filter((s) => s.life > 0);
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.98;
      p.vy *= 0.98;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    // Engine + skid audio follow the player car.
    const slip = this.player.slip;
    this.audio.update(Math.abs(this.player.speed) / this.player.spec.maxSpeed, input.throttle > 0 ? 1 : 0.25, slip);
  }

  _trackLap(car, dt) {
    void dt;
    const prev = this._prevIdx[this.cars.indexOf(car)];
    const idx = car.trackIndex;
    // Wrapped past the start line (index jumps from high to low).
    if (prev > trackSamples * 0.75 && idx < trackSamples * 0.25) {
      if (car.checkpoints >= 3) {
        car.lap += 1;
        const lapTime = this.time - car.lapStart;
        car.lapTimes.push(lapTime);
        car.lapStart = this.time;
        if (car.isPlayer && (this.best.bestLap === null || lapTime < this.best.bestLap)) {
          this.best = saveBest({ bestLap: lapTime });
          this.newBestLap = true;
        }
        car.checkpoints = 0;
        if (car.lap >= TRACK.laps && !car.finished) {
          car.finished = true;
          car.finishTime = this.time;
          this.finishOrder.push(car);
        }
      } else {
        // Crossed the line without the checkpoints: no lap, checkpoints reset.
        car.checkpoints = 0;
      }
    }
    // Sequential checkpoints: each one only counts after the previous.
    const frac = idx / trackSamples;
    if (car.checkpoints < 3 && frac >= CHECKPOINTS[car.checkpoints] && frac < CHECKPOINTS[car.checkpoints] + 0.25) {
      car.checkpoints += 1;
    }
    // Driving backwards across a checkpoint undoes it (anti-cut).
    if (car.checkpoints > 0 && frac < CHECKPOINTS[car.checkpoints - 1] - 0.1) {
      car.checkpoints -= 1;
    }
    car.totalProgress = car.lap * trackLength + car.trackDist;
    this._prevIdx[this.cars.indexOf(car)] = idx;
  }

  _rearWheels(car) {
    const bx = car.x - Math.cos(car.angle) * (CAR_LENGTH / 2 - 4);
    const by = car.y - Math.sin(car.angle) * (CAR_LENGTH / 2 - 4);
    const px = -Math.sin(car.angle);
    const py = Math.cos(car.angle);
    return [
      { x: bx + px * 8, y: by + py * 8 },
      { x: bx - px * 8, y: by - py * 8 },
    ];
  }

  _addSkid(car, prevX, prevY) {
    const [w1, w2] = this._rearWheels(car);
    const [p1, p2] = this._rearWheels({ ...car, x: prevX, y: prevY });
    this.skids.push({ x1: p1.x, y1: p1.y, x2: w1.x, y2: w1.y, life: 1 });
    this.skids.push({ x1: p2.x, y1: p2.y, x2: w2.x, y2: w2.y, life: 1 });
    if (this.skids.length > 500) this.skids.splice(0, this.skids.length - 500);
  }

  _addSmoke(car) {
    const [w] = this._rearWheels(car);
    this.particles.push({
      x: w.x, y: w.y,
      vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40 - 12,
      life: 0.7, maxLife: 0.7, color: '200,200,200', size: 7 + Math.random() * 6,
    });
  }

  _addDust(car) {
    this.particles.push({
      x: car.x + (Math.random() - 0.5) * 20, y: car.y + (Math.random() - 0.5) * 20,
      vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
      life: 0.5, maxLife: 0.5, color: '170,150,110', size: 5 + Math.random() * 5,
    });
  }

  _addSparks(car) {
    this.particles.push({
      x: car.x + (Math.random() - 0.5) * 30, y: car.y + (Math.random() - 0.5) * 30,
      vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220,
      life: 0.35, maxLife: 0.35, color: '255,200,60', size: 2.5,
    });
  }

  // ---- debug / playtest hooks (used by the screenshot + check scripts only)
  debugState() {
    return {
      state: this.state,
      paused: this.paused,
      time: this.time,
      lights: this.lights,
      go: this.go,
      carChoice: this.carChoice,
      carName: CARS[this.carChoice].name,
      muted: this.audio.muted,
      audioReady: !!this.audio.ctx,
      playerLap: this.player.lap,
      playerPos: this.playerPos,
      playerSpeed: this.player.speed,
      playerSlip: this.player.slip,
      playerOffTrack: this.player.offTrack,
      playerAngle: this.player.angle,
      playerCenterDist: this.player.centerDist ?? 0,
      playerX: this.player.x,
      playerY: this.player.y,
      playerIndex: this.player.trackIndex,
      cars: this.cars.map((c) => ({ name: c.name, lap: c.lap, progress: c.totalProgress, speed: c.speed, finished: c.finished, finishTime: c.finishTime })),
      bestLap: this.best.bestLap,
      bestRace: this.best.bestRace,
      skids: this.skids.length,
      particles: this.particles.length,
    };
  }

  /** Teleport the player to a lap fraction (0..1) of a lap number — playtests only.
   * `checkpoints` overrides the derived checkpoint count (anti-cut tests). */
  debugSetProgress(lap, frac, checkpoints = null) {
    const idx = Math.floor(frac * trackSamples) % trackSamples;
    const p = pointAt(idx);
    const t = tangentAt(idx);
    this.player.x = p[0];
    this.player.y = p[1];
    this.player.angle = t;
    this.player.vx = Math.cos(t) * 300;
    this.player.vy = Math.sin(t) * 300;
    this.player.trackIndex = idx;
    this.player.lap = lap;
    this.player.checkpoints = checkpoints !== null ? checkpoints : (frac >= 0.75 ? 3 : frac >= 0.5 ? 2 : frac >= 0.25 ? 1 : 0);
    this.player.lapStart = this.time;
    this._prevIdx[0] = idx;
    this.player.totalProgress = lap * trackLength + idx * (trackLength / trackSamples);
  }
}
