// audio.js — fully synthetic WebAudio: engine hum, skid noise, start beeps,
// finish jingle. No audio files, no network. The context is created lazily on
// the first user gesture (browsers block audio before interaction) and every
// call is a no-op until then, so headless runs stay silent and error-free.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._engineOsc1 = null;
    this._engineOsc2 = null;
    this._engineGain = null;
    this._skidGain = null;
    this._skidSrc = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      // Engine: two detuned saws through a lowpass, gain follows throttle.
      this._engineGain = this.ctx.createGain();
      this._engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this._engineOsc1 = this.ctx.createOscillator();
      this._engineOsc1.type = 'sawtooth';
      this._engineOsc1.frequency.value = 60;
      this._engineOsc2 = this.ctx.createOscillator();
      this._engineOsc2.type = 'square';
      this._engineOsc2.frequency.value = 90;
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.4;
      this._engineOsc1.connect(filter);
      this._engineOsc2.connect(g2);
      g2.connect(filter);
      filter.connect(this._engineGain);
      this._engineGain.connect(this.ctx.destination);
      this._engineOsc1.start();
      this._engineOsc2.start();
      // Skid: looped white noise through a bandpass.
      const len = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this._skidSrc = this.ctx.createBufferSource();
      this._skidSrc.buffer = buf;
      this._skidSrc.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1400;
      band.Q.value = 0.8;
      this._skidGain = this.ctx.createGain();
      this._skidGain.gain.value = 0;
      this._skidSrc.connect(band);
      band.connect(this._skidGain);
      this._skidGain.connect(this.ctx.destination);
      this._skidSrc.start();
    } catch {
      this.ctx = null; // audio unavailable: game stays silent, never crashes
    }
  }

  /** Called every frame while racing: speed 0..1 of max, throttle 0..1, slip 0..1. */
  update(speedNorm, throttle, slip) {
    if (!this.ctx || this.muted) {
      if (this._engineGain) this._engineGain.gain.value = 0;
      if (this._skidGain) this._skidGain.gain.value = 0;
      return;
    }
    // Never feed a non-finite value to an AudioParam (it throws / kills the
    // frame loop in some engines); clamp instead.
    if (!Number.isFinite(speedNorm)) speedNorm = 0;
    if (!Number.isFinite(throttle)) throttle = 0;
    if (!Number.isFinite(slip)) slip = 0;
    const t = this.ctx.currentTime;
    const rpm = 55 + speedNorm * 165 + throttle * 22;
    this._engineOsc1.frequency.setTargetAtTime(rpm, t, 0.05);
    this._engineOsc2.frequency.setTargetAtTime(rpm * 1.494, t, 0.05);
    this._engineGain.gain.setTargetAtTime(0.05 + throttle * 0.05 + speedNorm * 0.03, t, 0.08);
    this._skidGain.gain.setTargetAtTime(Math.min(0.16, slip * 0.2), t, 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.update(0, 0, 0);
    return this.muted;
  }

  beep(freq = 880, dur = 0.14, when = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.22, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  goBeep() { this.beep(1318, 0.35); }
  countBeep() { this.beep(880, 0.14); }

  finishJingle() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.22, i * 0.13));
  }
}
