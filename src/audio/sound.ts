// All sound is made with the Web Audio API: a few oscillators and a noise
// buffer for effects, and a small step sequencer for the music loop.

type Wave = OscillatorType;

const TEMPO = 148;
const STEP = 60 / TEMPO / 2;

// An original 8 bar loop in A minor. MIDI note numbers, 0 is a rest, 8 steps per bar.
const LEAD = [
  69, 0, 72, 76, 0, 72, 74, 72,
  69, 0, 64, 69, 0, 71, 72, 0,
  77, 0, 76, 72, 0, 69, 72, 0,
  74, 0, 71, 67, 0, 71, 74, 76,
  76, 0, 81, 79, 0, 76, 72, 76,
  79, 0, 76, 72, 0, 76, 79, 0,
  77, 76, 72, 69, 0, 72, 77, 81,
  80, 0, 76, 71, 76, 80, 83, 0,
];
const ROOTS = [45, 45, 41, 43, 45, 48, 41, 40];
const BASS_PATTERN = [0, 0, 12, 0, 0, 12, 0, 7];

function freq(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;
  private nextStep = 0;
  private nextTime = 0;
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('pixel-duel-muted') === '1';
    } catch {
      // Storage can be blocked. The toggle still works for this visit.
    }
  }

  /** Browsers only allow audio after a key press or click, so this is called from the first one. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.32;
    this.musicGain.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  toggleMute(): void {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    try {
      localStorage.setItem('pixel-duel-muted', this.muted ? '1' : '0');
    } catch {
      // See the constructor.
    }
  }

  private tone(wave: Wave, f0: number, f1: number, dur: number, vol: number, at = 0, out?: AudioNode): void {
    if (!this.ctx || !this.master) return;
    const t = (at || this.ctx.currentTime) + 0.001;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(out ?? this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, type: BiquadFilterType, f0: number, f1: number, at = 0, out?: AudioNode): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = (at || this.ctx.currentTime) + 0.001;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out ?? this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  play(name: string): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    switch (name) {
      case 'hit':
        this.hiss(0.09, 0.5, 'lowpass', 2400, 500);
        this.tone('sine', 190, 70, 0.1, 0.5);
        break;
      case 'heavy':
        this.hiss(0.18, 0.7, 'lowpass', 1800, 250);
        this.tone('sine', 150, 42, 0.22, 0.8);
        this.tone('square', 90, 40, 0.12, 0.2);
        break;
      case 'block':
        this.hiss(0.05, 0.3, 'highpass', 3000, 3000);
        this.tone('square', 620, 480, 0.05, 0.14);
        break;
      case 'whoosh':
        this.hiss(0.12, 0.16, 'bandpass', 500, 1900);
        break;
      case 'special':
        this.tone('sawtooth', 220, 880, 0.18, 0.16);
        this.hiss(0.2, 0.14, 'bandpass', 700, 2600);
        break;
      case 'shot':
        this.tone('square', 700, 200, 0.14, 0.14);
        break;
      case 'clash':
        this.tone('square', 1200, 300, 0.12, 0.16);
        this.hiss(0.1, 0.3, 'highpass', 2000, 2000);
        break;
      case 'jump':
        this.tone('square', 260, 520, 0.08, 0.08);
        break;
      case 'land':
        this.hiss(0.05, 0.14, 'lowpass', 600, 300);
        break;
      case 'thud':
        this.hiss(0.14, 0.4, 'lowpass', 500, 120);
        this.tone('sine', 90, 40, 0.16, 0.5);
        break;
      case 'ko':
        this.tone('square', 660, 70, 0.7, 0.2);
        this.hiss(0.35, 0.5, 'lowpass', 2200, 200);
        break;
      case 'round':
        this.tone('square', 392, 392, 0.12, 0.14, now);
        this.tone('square', 523, 523, 0.2, 0.14, now + 0.14);
        break;
      case 'fight':
        [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.1, 0.14, now + i * 0.06));
        break;
      case 'timeup':
        [660, 660, 440].forEach((f, i) => this.tone('square', f, f, 0.16, 0.14, now + i * 0.2));
        break;
      case 'showtime':
        this.tone('sawtooth', 110, 104, 0.9, 0.2);
        this.tone('sawtooth', 165, 156, 0.9, 0.14);
        this.hiss(0.5, 0.3, 'lowpass', 1500, 200);
        break;
      case 'finisher':
        this.tone('sawtooth', 98, 196, 0.5, 0.2);
        this.tone('square', 392, 784, 0.5, 0.1, now + 0.1);
        break;
      case 'impact':
        this.hiss(0.3, 0.8, 'lowpass', 1400, 120);
        this.tone('sine', 120, 30, 0.35, 0.9);
        this.tone('sine', 1760, 2637, 0.25, 0.1, now + 0.05);
        break;
      case 'win':
        [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone('square', f, f, i === 5 ? 0.4 : 0.11, 0.14, now + i * 0.12));
        break;
      case 'move':
        this.tone('square', 660, 660, 0.04, 0.08);
        break;
      case 'select':
        this.tone('square', 660, 660, 0.06, 0.1, now);
        this.tone('square', 990, 990, 0.1, 0.1, now + 0.06);
        break;
      case 'back':
        this.tone('square', 440, 330, 0.1, 0.1);
        break;
      default:
    }
  }

  startMusic(): void {
    if (!this.ctx || this.timer !== null) return;
    this.nextStep = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    // Schedule a little ahead of the audio clock so timer jitter is never heard.
    this.timer = window.setInterval(() => this.schedule(), 80);
  }

  stopMusic(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule(): void {
    if (!this.ctx || !this.musicGain) return;
    if (this.nextTime < this.ctx.currentTime) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + 0.3) {
      const i = this.nextStep % LEAD.length;
      const t = this.nextTime;
      const out = this.musicGain;
      const lead = LEAD[i]!;
      if (lead) this.tone('square', freq(lead), freq(lead), STEP * 0.9, 0.11, t, out);
      const root = ROOTS[Math.floor(i / 8)]!;
      const bass = freq(root + BASS_PATTERN[i % 8]!);
      this.tone('triangle', bass, bass, STEP * 0.8, 0.3, t, out);
      if (i % 2 === 0) {
        const arp = freq(root + 24 + [0, 7, 12, 7][(i / 2) % 4]!);
        this.tone('square', arp, arp, STEP * 0.4, 0.035, t + STEP / 2, out);
      }
      this.hiss(i % 4 === 2 ? 0.07 : 0.025, i % 4 === 2 ? 0.16 : 0.07, 'highpass', i % 4 === 2 ? 1800 : 6000, 6000, t, out);
      if (i % 4 === 0) this.tone('sine', 120, 45, 0.09, 0.4, t, out);
      this.nextStep++;
      this.nextTime += STEP;
    }
  }
}
