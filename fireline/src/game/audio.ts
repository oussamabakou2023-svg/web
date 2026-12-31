/** every sound is synthesised, so the game needs no audio files */
class Audio {
  ctx: AudioContext | null = null;
  listener = { x: 0, z: 0, yaw: 0 };
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private windSrc: AudioBufferSourceNode | null = null;
  private volume = 0.8;

  init() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private out(x?: number, z?: number) {
    const c = this.ctx!;
    const g = c.createGain();
    if (x === undefined || z === undefined) {
      g.connect(this.master!);
      return g;
    }
    const dx = x - this.listener.x;
    const dz = z - this.listener.z;
    const d = Math.hypot(dx, dz);
    g.gain.value = 1 / (1 + d * 0.09);
    const pan = c.createStereoPanner();
    pan.pan.value = d < 0.5 ? 0 : (dx * Math.cos(this.listener.yaw) - dz * Math.sin(this.listener.yaw)) / d;
    g.connect(pan).connect(this.master!);
    return g;
  }

  private noise(dur: number, freq: number, vol: number, x?: number, z?: number, delay = 0) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.out(x, z));
    s.start(t, Math.random());
    s.stop(t + dur);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = "square", delay = 0, end = freq, x?: number, z?: number) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(end, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.out(x, z));
    o.start(t);
    o.stop(t + dur);
  }

  sample(name: string, vol: number, x?: number, z?: number, pitch = 1) {
    const [dur, freq, low] = name === "sniper" ? [0.6, 2600, 70] : name === "shotgun" ? [0.45, 2200, 80] : name.startsWith("rifle") ? [0.22, 3400, 110] : name.startsWith("smg") ? [0.15, 4200, 140] : [0.18, 3800, 160];
    this.noise(dur, freq * pitch, vol * 0.7, x, z);
    this.tone(low * pitch * 1.6, dur * 0.6, vol * 0.5, "triangle", 0, low * 0.5, x, z);
  }

  wind(on: boolean) {
    this.windSrc?.stop();
    this.windSrc = null;
    const c = this.ctx;
    if (!on || !c) return;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 260;
    const g = c.createGain();
    g.gain.value = 0.06;
    s.connect(f).connect(g).connect(this.master!);
    s.start();
    this.windSrc = s;
  }

  ui() { this.tone(660, 0.06, 0.08); }
  click() { this.tone(1400, 0.03, 0.12); }
  pickup() { this.tone(520, 0.1, 0.15, "sine", 0, 1040); }
  swing() { this.noise(0.14, 1200, 0.25); }
  hit(head: boolean) { this.tone(head ? 1800 : 1100, 0.07, 0.18, "triangle"); }
  hurt() { this.tone(180, 0.18, 0.3, "sawtooth", 0, 90); }
  step(x?: number, z?: number, vol = 0.3) { this.noise(0.08, 500, vol, x, z); }
  impact(x: number, z: number) { this.noise(0.07, 1800, 0.3, x, z); }
  beep(x: number, z: number) { this.tone(1050, 0.09, 0.5, "square", 0, 1050, x, z); }

  explosion(x: number, z: number) {
    this.noise(1.2, 900, 1, x, z);
    this.tone(90, 0.8, 0.8, "sine", 0, 30, x, z);
  }

  reload(dur: number) {
    for (const k of [0.15, 0.6, 0.9]) this.noise(0.05, 3000, 0.25, undefined, undefined, dur * k);
  }

  jingle(won: boolean) {
    (won ? [523, 659, 784, 1046] : [392, 330, 262, 196]).forEach((f, i) => this.tone(f, 0.22, 0.14, "triangle", i * 0.14));
  }

  say(text: string) {
    if (!("speechSynthesis" in window) || this.volume <= 0) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ar";
    u.volume = this.volume;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
}

export const audio = new Audio();
