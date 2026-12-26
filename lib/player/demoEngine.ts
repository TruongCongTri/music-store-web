import type { Engine, EngineEvents, PlayOrder } from "./types";

/*
 * The stand-in's player: a small synthesiser (Web Audio). The stand-in's catalogue names real records, but no
 * recording of them is here to play; each of its tracks is instead a few bars of generated music, made from the
 * track's id (not the tune the track is named for), so a track always sounds the same and no two sound alike. It
 * keeps time, seeks, ends and hands over to the next track exactly as the real player does, which is the point:
 * the whole site can be tried with no Spotify app.
 */

/** A track's music: its tempo, key, chords and patterns, all drawn from its id. */
interface Tune {
  bpm: number;
  /** Four bars' chords, each a few notes (MIDI numbers). */
  chords: number[][];
  /** Which chord note the arpeggio plays on each eighth of a bar. */
  arp: number[];
  bass: boolean[];
  kick: boolean[];
  hat: boolean[];
  snare: boolean[];
  lead: OscillatorType;
  bright: number;
}

const SCALES = [
  [0, 2, 3, 5, 7, 8, 10], // minor
  [0, 2, 3, 5, 7, 9, 10], // dorian
  [0, 2, 4, 5, 7, 9, 11], // major
  [0, 2, 4, 6, 7, 9, 11], // lydian
];
const PROGRESSIONS = [
  [0, 5, 3, 4],
  [0, 3, 5, 4],
  [5, 3, 0, 4],
  [0, 4, 5, 3],
  [0, 2, 5, 3],
];
const KICKS = ["x...x...x...x...", "x.....x...x.....", "x...x..x..x.x...", "x.......x.x....."];
const HATS = ["..x...x...x...x.", "x.x.x.x.x.x.x.x.", "..x..x..x.x...x.", "x.xxx.x.x.xxx.x."];
const SNARES = ["....x.......x...", "....x..x....x...", "........x.......", "....x.......x.x."];
const BASSES = ["x.....x.x.......", "x..x..x...x.....", "x.......x.....x.", "x.x...x.x.x....."];

const pattern = (p: string) => [...p].map((c) => c === "x");
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A repeatable stream of numbers in [0, 1) from a string. */
function seeded(text: string): () => number {
  let a = 2166136261;
  for (let i = 0; i < text.length; i++) a = Math.imul(a ^ text.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tuneFor(id: string): Tune {
  const next = seeded(id);
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const root = 45 + Math.floor(next() * 12);
  const scale = pick(SCALES);
  const note = (degree: number) => root + 12 * Math.floor(degree / 7) + scale[degree % 7];
  return {
    bpm: 76 + Math.floor(next() * 48),
    chords: pick(PROGRESSIONS).map((d) => [note(d), note(d + 2), note(d + 4), note(d + 6)]),
    arp: Array.from({ length: 8 }, () => Math.floor(next() * 4)),
    bass: pattern(pick(BASSES)),
    kick: pattern(pick(KICKS)),
    hat: pattern(pick(HATS)),
    snare: pattern(pick(SNARES)),
    lead: pick(["triangle", "square", "sawtooth"] as const),
    bright: 1400 + next() * 2600,
  };
}

export class DemoEngine implements Engine {
  readonly id = "demo" as const;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private echo: DelayNode | null = null;
  private noise: AudioBuffer | null = null;
  /** Everything one stretch of playing sounds through: cut to silence it at once (a pause, a seek). */
  private bus: GainNode | null = null;
  private timer: number | null = null;
  private tune: Tune | null = null;
  private uri: string | null = null;
  private durationMs = 0;
  private playing = false;
  /** Where in the track playing last began, and the audio clock's time when it did. */
  private fromMs = 0;
  private startedAt = 0;
  private nextStep = 0;
  private volume = 0.8;

  constructor(private readonly events: EngineEvents) {}

  unlock() {
    const ctx = this.context();
    if (ctx.state === "suspended") void ctx.resume();
  }

  private context(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext({ latencyHint: "playback" });
    const master = ctx.createGain();
    master.gain.value = this.volume;
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -16;
    glue.ratio.value = 3;
    master.connect(glue).connect(ctx.destination);
    // A dotted echo for the arpeggio: the room the music is in.
    const echo = ctx.createDelay(1.5);
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    const damp = ctx.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 2200;
    echo.connect(damp).connect(feedback).connect(echo);
    damp.connect(master);
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    Object.assign(this, { ctx, master, echo, noise });
    return ctx;
  }

  private position(): number {
    if (!this.playing || !this.ctx) return this.fromMs;
    return Math.min(this.durationMs, Math.max(this.fromMs, this.fromMs + (this.ctx.currentTime - this.startedAt) * 1000));
  }

  private emit(loading = false) {
    this.events.onState({ playing: this.playing, loading, positionMs: this.position(), at: performance.now(), durationMs: this.durationMs, uri: this.uri });
  }

  async play({ release, index, positionMs }: PlayOrder) {
    const track = release.tracks[index];
    if (!track) return;
    this.silence();
    this.tune = tuneFor(track.id);
    this.uri = track.uri;
    this.durationMs = track.durationMs;
    this.fromMs = Math.min(Math.max(0, positionMs), Math.max(0, track.durationMs - 1000));
    await this.start();
  }

  private async start() {
    const ctx = this.context();
    if (ctx.state === "suspended") await ctx.resume();
    if (!this.tune || !this.master) return;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.08);
    bus.connect(this.master);
    this.bus = bus;
    this.startedAt = ctx.currentTime + 0.06;
    this.nextStep = Math.ceil(this.fromMs / 1000 / (60 / this.tune.bpm / 4));
    this.playing = true;
    this.schedule();
    this.timer = window.setInterval(this.schedule, 60);
    this.emit();
  }

  /** Cuts the sound and stops writing more of it. */
  private silence() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const { ctx, bus } = this;
    if (ctx && bus) {
      bus.gain.cancelScheduledValues(ctx.currentTime);
      bus.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      window.setTimeout(() => bus.disconnect(), 250);
    }
    this.bus = null;
    this.fromMs = this.position();
    this.playing = false;
  }

  async pause() {
    if (!this.playing) return;
    this.silence();
    this.emit();
  }

  async resume() {
    if (this.playing || !this.tune) return;
    if (this.fromMs >= this.durationMs - 1000) this.fromMs = 0;
    await this.start();
  }

  async seek(positionMs: number) {
    const was = this.playing;
    this.silence();
    this.fromMs = Math.min(Math.max(0, positionMs), Math.max(0, this.durationMs - 1000));
    if (was) await this.start();
    else this.emit();
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.02);
  }

  stop() {
    this.silence();
    this.tune = null;
    this.uri = null;
  }

  /** Writes the notes that fall within the next moments (further ahead in a hidden tab, whose timers run slow). */
  private schedule = () => {
    const { ctx, tune } = this;
    if (!ctx || !tune || !this.playing) return;
    if (this.position() >= this.durationMs - 30) {
      this.silence();
      this.fromMs = 0;
      this.emit();
      this.events.onEnded();
      return;
    }
    const step = 60 / tune.bpm / 4;
    const horizon = ctx.currentTime + (document.hidden ? 1.6 : 0.3);
    for (;;) {
      const at = this.startedAt + this.nextStep * step - this.fromMs / 1000;
      if (at > horizon) break;
      if (at >= ctx.currentTime - 0.01 && (this.nextStep * step * 1000 < this.durationMs)) this.write(this.nextStep, at, step);
      this.nextStep++;
    }
  };

  private write(index: number, at: number, step: number) {
    const tune = this.tune;
    if (!tune) return;
    const bar = Math.floor(index / 16);
    const beat = index % 16;
    const chord = tune.chords[bar % 4];
    // It builds: chords and arpeggio first, the bass after two bars, the drums after four, with a breath every sixteen.
    const drums = bar >= 4 && bar % 16 < 14;
    const lastBars = (this.durationMs / 1000 - index * step) / (step * 16) < 2;

    if (beat === 0) for (const n of chord.slice(0, 3)) this.tone(hz(n + 12), at, step * 16, "sawtooth", 0.035, { attack: 0.4, cutoff: tune.bright * 0.45 });
    if (beat % 2 === 0) {
      const n = chord[tune.arp[(beat / 2) % 8] % chord.length] + 24;
      this.tone(hz(n), at, step * 1.6, tune.lead, 0.05, { attack: 0.004, cutoff: tune.bright, echo: true });
    }
    if (bar >= 2 && tune.bass[beat]) this.tone(hz(chord[0] - 12), at, step * 2.4, "triangle", 0.2, { attack: 0.008, cutoff: 520 });
    if (!drums || lastBars) return;
    if (tune.kick[beat]) this.kick(at);
    if (tune.snare[beat]) this.hit(at, 0.13, 0.15, 1900, "bandpass");
    if (tune.hat[beat]) this.hit(at, 0.035, 0.05, 7200, "highpass");
  }

  private tone(freq: number, at: number, length: number, type: OscillatorType, level: number, o: { attack: number; cutoff: number; echo?: boolean }) {
    const { ctx, bus } = this;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = o.cutoff;
    filter.Q.value = 0.8;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + o.attack);
    amp.gain.exponentialRampToValueAtTime(0.0008, at + length);
    osc.connect(filter).connect(amp).connect(bus);
    if (o.echo && this.echo) {
      const send = ctx.createGain();
      send.gain.value = 0.35;
      amp.connect(send).connect(this.echo);
      this.echo.delayTime.value = (60 / (this.tune?.bpm ?? 100)) * 0.75;
    }
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  private kick(at: number) {
    const { ctx, bus } = this;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(150, at);
    osc.frequency.exponentialRampToValueAtTime(44, at + 0.12);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.55, at);
    amp.gain.exponentialRampToValueAtTime(0.001, at + 0.24);
    osc.connect(amp).connect(bus);
    osc.start(at);
    osc.stop(at + 0.26);
  }

  private hit(at: number, length: number, level: number, freq: number, type: BiquadFilterType) {
    const { ctx, bus, noise } = this;
    if (!ctx || !bus || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(level, at);
    amp.gain.exponentialRampToValueAtTime(0.001, at + length);
    src.connect(filter).connect(amp).connect(bus);
    src.start(at, Math.random() * 0.5);
    src.stop(at + length + 0.02);
  }
}
