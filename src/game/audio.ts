// محرك صوت مُركَّب بالكامل عبر Web Audio — لا يحتاج لأي ملفات خارجية.

export type SfxName =
  | "jump"
  | "land"
  | "slash"
  | "hitEnemy"
  | "hurt"
  | "geo"
  | "dash"
  | "heal"
  | "healTick"
  | "bench"
  | "bossRoar"
  | "bossHit"
  | "enemyDie"
  | "step"
  | "door"
  | "pogo"
  | "death"
  | "map"
  | "select"
  | "bossDie";

export type Mood = "calm" | "cave" | "warm" | "boss" | "lake" | "title";

const MOODS: Record<Mood, { root: number; scale: number[]; gap: [number, number]; drone: number }> = {
  title: { root: 73.42, scale: [0, 3, 5, 7, 10, 12, 15, 17], gap: [2.2, 4.5], drone: 0.5 },
  calm: { root: 65.41, scale: [0, 3, 7, 10, 12, 14, 15, 19], gap: [2.5, 5], drone: 0.5 },
  cave: { root: 82.41, scale: [0, 2, 3, 7, 10, 12, 14, 19], gap: [2, 4.2], drone: 0.55 },
  warm: { root: 61.74, scale: [0, 3, 5, 7, 8, 12, 15, 17], gap: [2.5, 5], drone: 0.5 },
  boss: { root: 55, scale: [0, 1, 3, 7, 8, 12], gap: [1.2, 2.2], drone: 0.8 },
  lake: { root: 98, scale: [0, 4, 7, 11, 12, 14, 19, 23], gap: [1.6, 3.2], drone: 0.4 },
};

export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfxBus!: GainNode;
  musicBus!: GainNode;
  reverb!: ConvolverNode;
  reverbSend!: GainNode;
  noiseBuf!: AudioBuffer;
  muted = false;
  mood: Mood = "title";
  private droneOscs: OscillatorNode[] = [];
  private droneGain!: GainNode;
  private droneFilter!: BiquadFilterNode;
  timer: number | null = null;
  private beatTimer: number | null = null;
  private lastStep = 0;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.55;
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.5;
    this.musicBus.connect(this.master);

    // صدى
    const len = ctx.sampleRate * 3.2;
    const imp = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = imp.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = imp;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.7;
    this.reverb.connect(this.reverbSend);
    this.reverbSend.connect(this.master);

    // ضوضاء
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;

    this.startMusic();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  // ---------- أدوات ----------
  private tone(opts: {
    f: number;
    to?: number;
    dur: number;
    type?: OscillatorType;
    gain?: number;
    delay?: number;
    attack?: number;
    wet?: number;
    bus?: GainNode;
  }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = opts.type ?? "sine";
    o.frequency.setValueAtTime(opts.f, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(Math.max(1, opts.to), t + opts.dur);
    const a = opts.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.3, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    o.connect(g);
    g.connect(opts.bus ?? this.sfxBus);
    if (opts.wet) {
      const s = ctx.createGain();
      s.gain.value = opts.wet;
      g.connect(s);
      s.connect(this.reverb);
    }
    o.start(t);
    o.stop(t + opts.dur + 0.05);
  }

  private noise(opts: {
    dur: number;
    f0: number;
    f1?: number;
    q?: number;
    type?: BiquadFilterType;
    gain?: number;
    delay?: number;
    attack?: number;
  }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? "bandpass";
    f.Q.value = opts.q ?? 1;
    f.frequency.setValueAtTime(opts.f0, t);
    if (opts.f1) f.frequency.exponentialRampToValueAtTime(opts.f1, t + opts.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.3, t + (opts.attack ?? 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    src.start(t, Math.random());
    src.stop(t + opts.dur + 0.05);
  }

  // ---------- المؤثرات ----------
  play(name: SfxName) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case "jump":
        this.noise({ dur: 0.16, f0: 500, f1: 1800, q: 0.8, gain: 0.12 });
        this.tone({ f: 220, to: 340, dur: 0.12, gain: 0.05, type: "triangle" });
        break;
      case "land":
        this.noise({ dur: 0.12, f0: 300, f1: 120, type: "lowpass", gain: 0.25 });
        break;
      case "step": {
        const now = this.ctx.currentTime;
        if (now - this.lastStep < 0.16) return;
        this.lastStep = now;
        this.noise({ dur: 0.05, f0: 900 + Math.random() * 400, f1: 400, q: 1.5, gain: 0.05 });
        break;
      }
      case "slash":
        this.noise({ dur: 0.18, f0: 2800, f1: 700, q: 1.2, gain: 0.28 });
        this.tone({ f: 520, to: 180, dur: 0.12, type: "sawtooth", gain: 0.05 });
        break;
      case "hitEnemy":
        this.noise({ dur: 0.14, f0: 1800, f1: 300, q: 0.7, gain: 0.35 });
        this.tone({ f: 160, to: 60, dur: 0.14, type: "square", gain: 0.12 });
        break;
      case "pogo":
        this.tone({ f: 300, to: 700, dur: 0.1, type: "triangle", gain: 0.15 });
        break;
      case "hurt":
        this.noise({ dur: 0.35, f0: 1200, f1: 120, q: 0.5, gain: 0.5 });
        this.tone({ f: 190, to: 50, dur: 0.4, type: "sawtooth", gain: 0.25, wet: 0.2 });
        break;
      case "geo":
        this.tone({ f: 1760 + Math.random() * 300, dur: 0.12, gain: 0.1, type: "triangle", wet: 0.3 });
        this.tone({ f: 2640, dur: 0.1, gain: 0.05, delay: 0.04, wet: 0.3 });
        break;
      case "dash":
        this.noise({ dur: 0.25, f0: 3000, f1: 400, q: 0.6, gain: 0.3 });
        break;
      case "heal":
        [0, 4, 7, 12].forEach((n, i) =>
          this.tone({ f: 330 * Math.pow(2, n / 12), dur: 0.9, gain: 0.12, delay: i * 0.07, wet: 0.6 })
        );
        break;
      case "healTick":
        this.tone({ f: 520, to: 780, dur: 0.15, gain: 0.05, wet: 0.4 });
        break;
      case "bench":
        [0, 7, 12, 16].forEach((n, i) =>
          this.tone({ f: 220 * Math.pow(2, n / 12), dur: 2.2, gain: 0.1, delay: i * 0.12, wet: 0.9, attack: 0.05 })
        );
        break;
      case "bossRoar":
        this.tone({ f: 90, to: 50, dur: 1.3, type: "sawtooth", gain: 0.3, wet: 0.5, attack: 0.1 });
        this.noise({ dur: 1.2, f0: 600, f1: 150, q: 0.4, gain: 0.35, attack: 0.1 });
        break;
      case "bossHit":
        this.noise({ dur: 0.2, f0: 1200, f1: 200, q: 0.6, gain: 0.4 });
        this.tone({ f: 110, to: 45, dur: 0.25, type: "square", gain: 0.18 });
        break;
      case "bossDie":
        this.tone({ f: 120, to: 30, dur: 2.5, type: "sawtooth", gain: 0.3, wet: 0.7 });
        this.noise({ dur: 2.2, f0: 1500, f1: 80, q: 0.4, gain: 0.4, attack: 0.05 });
        [0, 3, 7, 10, 14].forEach((n, i) =>
          this.tone({ f: 330 * Math.pow(2, n / 12), dur: 3, gain: 0.08, delay: 1 + i * 0.18, wet: 1 })
        );
        break;
      case "enemyDie":
        this.noise({ dur: 0.3, f0: 1500, f1: 150, q: 0.5, gain: 0.35 });
        this.tone({ f: 260, to: 60, dur: 0.3, type: "triangle", gain: 0.15 });
        break;
      case "door":
        this.noise({ dur: 1.2, f0: 200, f1: 90, type: "lowpass", gain: 0.5, attack: 0.1 });
        this.tone({ f: 55, to: 40, dur: 1.2, type: "sawtooth", gain: 0.15 });
        break;
      case "death":
        this.tone({ f: 330, to: 40, dur: 1.6, type: "sawtooth", gain: 0.2, wet: 0.8 });
        this.noise({ dur: 1.2, f0: 800, f1: 60, gain: 0.3 });
        break;
      case "map":
        this.noise({ dur: 0.25, f0: 1800, f1: 3500, q: 2, gain: 0.08 });
        break;
      case "select":
        this.tone({ f: 660, dur: 0.25, gain: 0.1, wet: 0.7, type: "triangle" });
        this.tone({ f: 990, dur: 0.3, gain: 0.07, delay: 0.06, wet: 0.7 });
        break;
    }
  }

  // ---------- الموسيقى ----------
  private startMusic() {
    const ctx = this.ctx!;
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.0001;
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = "lowpass";
    this.droneFilter.frequency.value = 420;
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.musicBus);
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.droneGain.connect(wet);
    wet.connect(this.reverb);

    const ratios = [1, 1.5, 2, 3.01];
    ratios.forEach((r, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? "sawtooth" : "sine";
      o.frequency.value = MOODS[this.mood].root * r;
      o.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.25 : 0.3 / (i + 1);
      o.connect(g);
      g.connect(this.droneFilter);
      o.start();
      this.droneOscs.push(o);
    });
    // LFO بطيء
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 160;
    lfo.connect(lg);
    lg.connect(this.droneFilter.frequency);
    lfo.start();

    this.applyMood();
    this.scheduleBell();
  }

  setMood(m: Mood) {
    if (this.mood === m) return;
    this.mood = m;
    this.applyMood();
  }

  private applyMood() {
    const ctx = this.ctx;
    if (!ctx) return;
    const M = MOODS[this.mood];
    const t = ctx.currentTime;
    const ratios = [1, 1.5, 2, 3.01];
    this.droneOscs.forEach((o, i) => o.frequency.setTargetAtTime(M.root * ratios[i], t, 1.5));
    this.droneGain.gain.setTargetAtTime(0.18 * M.drone, t, 1.2);
    this.droneFilter.frequency.setTargetAtTime(this.mood === "boss" ? 700 : 420, t, 1);
    if (this.beatTimer) {
      clearInterval(this.beatTimer);
      this.beatTimer = null;
    }
    if (this.mood === "boss") {
      this.beatTimer = window.setInterval(() => {
        if (this.muted || !this.ctx) return;
        this.tone({ f: 70, to: 38, dur: 0.35, type: "sine", gain: 0.35, bus: this.musicBus });
      }, 760);
    }
  }

  private scheduleBell() {
    const M = MOODS[this.mood];
    const wait = M.gap[0] + Math.random() * (M.gap[1] - M.gap[0]);
    this.timer = window.setTimeout(() => {
      if (this.ctx && !this.muted && this.ctx.state === "running") {
        const m = MOODS[this.mood];
        const n = m.scale[Math.floor(Math.random() * m.scale.length)];
        const f = m.root * 4 * Math.pow(2, n / 12);
        this.tone({ f, dur: 3.2, gain: 0.07, wet: 1, attack: 0.02, bus: this.musicBus, type: "sine" });
        this.tone({ f: f * 2.76, dur: 1.4, gain: 0.02, wet: 1, attack: 0.01, bus: this.musicBus, type: "sine" });
        if (Math.random() < 0.4) {
          const n2 = m.scale[Math.floor(Math.random() * m.scale.length)];
          this.tone({
            f: m.root * 4 * Math.pow(2, n2 / 12),
            dur: 3,
            gain: 0.05,
            wet: 1,
            delay: 0.5,
            bus: this.musicBus,
          });
        }
      }
      this.scheduleBell();
    }, wait * 1000);
  }
}

export const audio = new AudioEngine();
