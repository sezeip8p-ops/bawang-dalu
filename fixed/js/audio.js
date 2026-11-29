(function (global) {
  const BWDL = (global.BWDL = global.BWDL || {});

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
    }

    init() {
      if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    tone(freq, dur, type = 'triangle', vol = 0.14, delay = 0, slideTo = null) {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      }
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    noise(dur = 0.18, vol = 0.14, delay = 0, highpass = 600) {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const t = this.ctx.currentTime + delay;
      const bufSize = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.4));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(highpass, t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(t);
    }

    click() {
      this.tone(540, 0.06, 'triangle', 0.09, 0, 720);
    }

    coin() {
      this.tone(880, 0.08, 'sine', 0.11, 0);
      this.tone(1320, 0.14, 'sine', 0.11, 0.07);
    }

    drum() {
      this.tone(125, 0.24, 'sine', 0.28, 0, 46);
      this.noise(0.12, 0.08, 0, 180);
    }

    warStart() {
      this.drum();
      this.tone(130, 0.22, 'sine', 0.26, 0.18, 48);
      this.tone(293.66, 0.18, 'sawtooth', 0.11, 0.34);
      this.tone(392.0, 0.22, 'sawtooth', 0.12, 0.48);
      this.tone(440.0, 0.36, 'sawtooth', 0.13, 0.64);
    }

    clash() {
      this.noise(0.14, 0.2, 0, 1400);
      this.tone(920, 0.09, 'sawtooth', 0.12, 0, 260);
      this.tone(1480, 0.08, 'square', 0.08, 0.03, 520);
    }

    fire() {
      this.noise(0.35, 0.22, 0, 320);
      this.tone(240, 0.3, 'sawtooth', 0.1, 0, 110);
    }

    magic() {
      // Pentatonic guzheng arpeggio
      const notes = [440, 523.25, 659.25, 783.99, 880];
      notes.forEach((n, i) => this.tone(n, 0.16, 'triangle', 0.1, i * 0.045));
    }

    duelFanfare() {
      const notes = [293.66, 392, 440, 587.33];
      notes.forEach((n, i) => this.tone(n, 0.18, 'sawtooth', 0.11, i * 0.09));
    }

    turnEnd() {
      this.tone(392, 0.1, 'triangle', 0.1, 0);
      this.tone(523.25, 0.16, 'triangle', 0.11, 0.09);
    }

    victory() {
      const notes = [392, 440, 523.25, 659.25, 783.99];
      notes.forEach((n, i) => this.tone(n, 0.26, 'triangle', 0.14, i * 0.11));
    }

    defeat() {
      const notes = [392, 349.23, 293.66, 220];
      notes.forEach((n, i) => this.tone(n, 0.28, 'sawtooth', 0.1, i * 0.14));
    }
  }

  BWDL.sound = new SoundEngine();
})(window);
