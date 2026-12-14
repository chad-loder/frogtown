import type { World } from "../core/world.ts";
import { SHOWN_FROM } from "../core/world.ts";
import { BEATS_PER_BAR, BeatClock, drops, Energy, type Layer, LAYERS, noteFor, SongPosition, type TrackInfo } from "./beat.ts";
import { TUNE } from "./bella-ciao.ts";
import { type Track, TRACKS } from "./music/tracks.ts";
import type { Sounds } from "./sounds.ts";

type Single = "note" | "crash" | "fill" | "riser";

/** The files were recorded at this rate. Keeping it saves a third of the memory. */
const RATE = 32_000;
/** What an MP3 encoder puts before the sound. Most browsers take it out again; with the others, everything would be late. */
const ENCODER_DELAY = 1105 / RATE;
/** Stays under the warnings, so a train or a car can still be heard coming. */
const LOUD = 0.32;
/** Where there is a protest to be heard as well: at first, and once the music has come to the foreground. */
const LOUD_IN_STREET = [0.2, 0.28] as const;
const SINGLE: Record<Single, number> = { note: 0.75, crash: 0.5, fill: 0.9, riser: 0.6 };
/** Each drop makes it this much faster. More would also raise the pitch too much. */
const FASTER = 0.035;
/** How long the old part of the song takes to go when the music jumps, in seconds. */
const CUT = 0.03;
const ECHO = 0.28;
/** How slowly it gets louder in the street, in seconds. */
const SWELL = 1.6;
const [OPEN, MUFFLED] = [15_000, 420];
/** Nothing is planned for sooner than this, in seconds. */
const SOON = 0.015;

interface Playing {
  source: AudioBufferSourceNode;
  /** Only for cutting this source off. */
  cut: GainNode;
  /** Whether the layer is on. */
  readonly gain: GainNode;
}

interface Player {
  readonly context: AudioContext;
  readonly clock: BeatClock;
  readonly song: SongPosition;
  readonly input: GainNode;
  readonly echo: DelayNode;
  readonly filter: BiquadFilterNode;
  readonly out: GainNode;
  readonly layers: ReadonlyMap<Layer, Playing>;
}

/**
 * Music the player makes, after the game Rez. It begins with a kick and a chord; what the player gets done brings in the
 * other instruments, on the next bar. Every hop plays a note of the current chord on the next sixteenth, and a streak
 * climbs. A close call is a drum fill. The last instrument, and every checkpoint, start the chorus. A death takes it all
 * away again.
 */
export class LiveMusic {
  readonly #world: World;
  readonly #sounds: Pick<Sounds, "context">;
  readonly #stop = new AbortController();
  readonly #buffers = new Map<Layer | Single, AudioBuffer>();
  readonly #energy = new Energy();
  readonly #drops: number[];
  #info: TrackInfo | null = null;
  #player: Player | null = null;
  #tempo = 1;
  #on = 1;
  #lastNote = -1;
  /** Which note of the tune the next hop plays, if the track has one. */
  #tune: number | null;
  #alive = true;
  #hopping = false;
  #finished = false;
  #furthest: number;
  #streak = 0;
  #closeCalls = 0;

  constructor(track: Track, world: World, sounds: Pick<Sounds, "context">) {
    this.#world = world;
    this.#sounds = sounds;
    this.#furthest = world.furthest;
    this.#tune = track === "ciao" ? 0 : null;
    this.#drops = [...drops(world.level.length, world.level.checkpoints)];
    // A level whose music fails to load is played without.
    void this.#load(track).catch(() => undefined);
  }

  /** Whether it plays the streaks. If not, somebody else has to. */
  get playing(): boolean {
    return this.#player !== null;
  }

  /** How far the music has come to the foreground, from 0 with only the first layer to 1 with all of them. */
  get foreground(): number {
    return this.#player ? (this.#on - 1) / (LAYERS.length - 1) : 0;
  }

  get #loud(): number {
    const [first, full] = LOUD_IN_STREET;
    return this.#world.street ? first + (full - first) * this.foreground : LOUD;
  }

  async #load(track: Track): Promise<void> {
    const { signal } = this.#stop;
    const { info, files } = await TRACKS[track]();
    const decoder = new OfflineAudioContext(1, 1, RATE);
    await Promise.all(
      (Object.entries(files) as [Layer | Single, string][]).map(async ([name, url]) => {
        const file = await (await fetch(url, { signal })).arrayBuffer();
        this.#buffers.set(name, await decoder.decodeAudioData(file));
      }),
    );
    if (!signal.aborted) this.#info = info;
  }

  /** Where the sound begins in a file, in seconds. */
  #lead(name: Layer | Single): number {
    const extra = (this.#buffers.get(name)?.duration ?? 0) - (this.#info?.seconds[name] ?? 0);
    return extra > 0.02 ? ENCODER_DELAY : 0;
  }

  /** A layer from a bar of the song on, at this time. It goes around until it is stopped. */
  #source(context: AudioContext, info: TrackInfo, name: Layer, bar: number, time: number, gain: GainNode): Pick<Playing, "source" | "cut"> {
    const perBar = (BEATS_PER_BAR * 60) / info.bpm;
    const loopStart = info.past + this.#lead(name);
    const loopEnd = loopStart + info.bars * perBar;
    const source = new AudioBufferSourceNode(context, { buffer: this.#buffers.get(name) ?? null, loop: true, loopStart, loopEnd, playbackRate: this.#tempo });
    const cut = new GainNode(context);
    source.connect(cut).connect(gain);
    source.start(time, loopStart + bar * perBar);
    return { source, cut };
  }

  #start(context: AudioContext, info: TrackInfo): Player {
    const { bpm, loud, echo: { beats, feedback } } = info;
    const start = context.currentTime + 0.1;
    const input = new GainNode(context, { gain: loud });
    const filter = new BiquadFilterNode(context, { type: "lowpass", frequency: OPEN, Q: 0.8 });
    const out = new GainNode(context, { gain: this.#loud });
    // The generator's own compressor, which its levels are made for.
    input
      .connect(filter)
      .connect(new DynamicsCompressorNode(context, { threshold: -14, knee: 10, ratio: 2.5, attack: 0.015, release: 0.25 }))
      .connect(out)
      .connect(context.destination);
    const echo = new DelayNode(context, { maxDelayTime: 1, delayTime: (beats * 60) / bpm });
    echo.connect(new GainNode(context, { gain: feedback })).connect(echo);
    echo.connect(new GainNode(context, { gain: ECHO })).connect(input);
    const layers = new Map(
      LAYERS.map((name, i): [Layer, Playing] => {
        const gain = new GainNode(context, { gain: i < this.#on ? 1 : 0 });
        gain.connect(input);
        return [name, { gain, ...this.#source(context, info, name, 0, start, gain) }];
      }),
    );
    return { context, clock: new BeatClock(start, bpm), song: new SongPosition(), input, echo, filter, out, layers };
  }

  #single({ context, input }: Player, name: Exclude<Single, "note">, time: number, { loud = 1, skip = 0 } = {}): void {
    const source = new AudioBufferSourceNode(context, { buffer: this.#buffers.get(name) ?? null });
    source.connect(new GainNode(context, { gain: SINGLE[name] * loud })).connect(input);
    source.start(time, this.#lead(name) + skip);
  }

  #note(player: Player, info: TrackInfo, streak: number): void {
    const { context, clock, song, input, echo } = player;
    const { notes, noteSeconds } = info;
    // One note to a sixteenth, so quick hops become a run instead of a chord.
    const beat = Math.max(clock.next(context.currentTime + SOON, 0.25), this.#lastNote + 0.25);
    if (beat - clock.beatAt(context.currentTime) > 1) return;
    this.#lastNote = beat;
    const play = (at: number, step: number, loud: number): void => sound(at, noteFor(info, song.at(at), step), loud);
    const sound = (at: number, note: number, loud: number): void => {
      const nearest = notes.reduce((best, one, i) => (Math.abs(one - note) < Math.abs((notes[best] as number) - note) ? i : best), 0);
      // The layers are higher when they are faster, and so is this.
      const rate = this.#tempo * 2 ** ((note - (notes[nearest] as number)) / 12);
      const source = new AudioBufferSourceNode(context, { buffer: this.#buffers.get("note") ?? null, playbackRate: rate });
      const side = new StereoPannerNode(context, { pan: this.#world.frog.x / 5 });
      source.connect(new GainNode(context, { gain: SINGLE.note * loud })).connect(side).connect(input);
      side.connect(echo);
      // Stops short of the next one.
      source.start(clock.timeOf(at), this.#lead("note") + nearest * noteSeconds, noteSeconds - 0.03);
    };
    // Until the melody comes in, the hops are the melody.
    if (this.#tune !== null && this.#on < LAYERS.length) {
      const [note] = TUNE[this.#tune++ % TUNE.length] as (typeof TUNE)[number];
      sound(beat, note + 12, 1);
      if (streak >= SHOWN_FROM) sound(beat, note, 0.6);
      return;
    }
    play(beat, streak, 0.8);
    // A streak adds a second voice, and a long one another note in between.
    if (streak >= SHOWN_FROM) play(beat, streak + 2, 0.55);
    if (streak >= 8) play(beat + 0.25, streak + 1, 0.5);
  }

  /** Turns layers on from this bar. The last one is the melody of the chorus, so that starts there too. */
  #bring(player: Player, info: TrackInfo, count: number, bar: number): void {
    const { clock, layers } = player;
    for (const name of LAYERS.slice(this.#on, count)) layers.get(name)?.gain.gain.setTargetAtTime(1, clock.timeOf(bar), 0.008);
    if (count === LAYERS.length && this.#on < count) this.#chorus(player, info, bar);
    this.#on = Math.max(this.#on, count);
    player.out.gain.setTargetAtTime(this.#loud, clock.timeOf(bar), SWELL);
  }

  /** Goes to the chorus at this bar, wherever the song is. */
  #chorus({ context, clock, song, layers }: Player, info: TrackInfo, bar: number): void {
    if (song.pending(clock.beatAt(context.currentTime))) return;
    song.jump(bar, info.chorus * BEATS_PER_BAR);
    const time = clock.timeOf(bar);
    for (const [name, layer] of layers) {
      const { source, cut, gain } = layer;
      cut.gain.setTargetAtTime(0, time, CUT / 4);
      source.stop(time + CUT * 2);
      Object.assign(layer, this.#source(context, info, name, info.chorus, time, gain));
    }
  }

  /** A riser up to the next bar, and then the chorus with everything in it, a little faster. */
  #drop(player: Player, info: TrackInfo): void {
    const { context, clock, layers, echo } = player;
    const now = context.currentTime + SOON;
    // At least a beat and a half to build up.
    const bar = clock.next(clock.timeOf(clock.beatAt(now) + 1.5), BEATS_PER_BAR);
    const time = clock.timeOf(bar);
    const rises = (BEATS_PER_BAR * 60) / info.bpm;
    this.#single(player, "riser", Math.max(now, time - rises), { skip: Math.max(0, rises - (time - now)) });
    this.#single(player, "crash", time);
    this.#energy.drop();
    this.#chorus(player, info, bar);
    this.#bring(player, info, this.#energy.layers, bar);
    this.#tempo += FASTER;
    const bpm = info.bpm * this.#tempo;
    clock.change(bar, bpm);
    echo.delayTime.setValueAtTime((info.echo.beats * 60) / bpm, time);
    for (const { source } of layers.values()) source.playbackRate.setValueAtTime(this.#tempo, time);
  }

  #die({ context, filter, layers, out }: Player): void {
    const now = context.currentTime;
    this.#energy.lose();
    if (this.#tune !== null) this.#tune = 0;
    this.#on = 1;
    out.gain.cancelScheduledValues(now);
    out.gain.setTargetAtTime(this.#loud, now, 0.3);
    LAYERS.forEach((name, i) => {
      const gain = layers.get(name)?.gain.gain;
      if (!i || !gain) return;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, 0.06);
    });
    filter.frequency.cancelScheduledValues(now);
    filter.frequency.setTargetAtTime(MUFFLED, now, 0.12);
  }

  /** Call it after every tick. */
  update(): void {
    const { context } = this.#sounds;
    const info = this.#info;
    if (!info || context?.state !== "running") return;
    this.#player ??= this.#start(context, info);
    const player = this.#player;
    const { clock, filter, out } = player;
    const { alive, finished, hopping, frog, furthest, streak, closeCalls } = this.#world;

    if (this.#alive && !alive) this.#die(player);
    if (!this.#alive && alive) filter.frequency.setTargetAtTime(OPEN, context.currentTime, 0.1);
    if (hopping && !this.#hopping && frog.facing.startsWith("up")) this.#note(player, info, streak);
    if (alive && furthest > this.#furthest) {
      this.#energy.hop();
      if (streak > this.#streak && streak % 8 === 0) {
        this.#energy.thrill();
        this.#single(player, "crash", clock.timeOf(clock.next(context.currentTime + SOON, 1)), { loud: 0.7 });
      }
      // Each drop only once, however often the frog has to come back here.
      if ((this.#drops[0] ?? Infinity) <= furthest) {
        this.#drops.shift();
        this.#drop(player, info);
      }
    }
    if (alive && closeCalls > this.#closeCalls) {
      this.#energy.thrill();
      this.#single(player, "fill", clock.timeOf(clock.next(context.currentTime + SOON, 0.5)));
    }
    if (alive && this.#energy.layers > this.#on) this.#bring(player, info, this.#energy.layers, clock.next(context.currentTime + SOON, BEATS_PER_BAR));
    if (finished && !this.#finished) {
      const time = clock.timeOf(clock.next(context.currentTime + SOON, 1));
      this.#single(player, "crash", time, { loud: 1.2 });
      out.gain.cancelScheduledValues(context.currentTime);
      out.gain.setTargetAtTime(0, time + 0.4, 0.7);
    }
    this.#alive = alive;
    this.#hopping = hopping;
    this.#finished = finished;
    this.#furthest = furthest;
    this.#streak = streak;
    this.#closeCalls = closeCalls;
  }

  dispose(): void {
    this.#stop.abort();
    this.#info = null;
    const player = this.#player;
    if (!player) return;
    const { context, out, layers } = player;
    out.gain.cancelScheduledValues(context.currentTime);
    out.gain.setTargetAtTime(0, context.currentTime, 0.2);
    for (const { source } of layers.values()) source.stop(context.currentTime + 1.5);
    setTimeout(() => out.disconnect(), 1600);
  }
}
