import type { World } from "../core/world.ts";
import type { Sounds } from "./sounds.ts";
import bang from "./riot/bang.mp3?url";
import chant from "./riot/chant.mp3?url";
import crowd from "./riot/crowd.mp3?url";
import drums from "./riot/drums.mp3?url";
import gas from "./riot/gas.mp3?url";
import helicopter from "./riot/helicopter.mp3?url";
import loudspeaker from "./riot/loudspeaker.mp3?url";
import street from "./riot/street.mp3?url";
import wail from "./riot/wail.mp3?url";
import { Conductor, type Layer, LAYERS, mixOf, type Moment } from "./riot.ts";

/**
 * Real protests, all CC0, from freesound.org. Sources are in riot/README.md. Only fetched by a level with a street.
 */
const FILES: Record<Layer | Moment, string> = { crowd, street, rotor: helicopter, chant, drums, loudspeaker, wail, bang, gas };
/** They were cut at this rate. Keeping it saves a third of the memory. */
const RATE = 32_000;
/** The loops go on this long past both of their ends, because an MP3 adds silence there. */
const PAST = 0.2;
/** How slowly the loops get louder and quieter, in seconds. */
const SWELL = 1.6;

interface Playing {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly pan: StereoPannerNode;
}

/** What a street sounds like. Call `update` after every tick, and `dispose` in the end. */
export class Ambience {
  readonly #world: World;
  readonly #sounds: Pick<Sounds, "context">;
  readonly #music: () => number;
  readonly #buffers = new Map<Layer | Moment, AudioBuffer>();
  readonly #layers = new Map<Layer, Playing>();
  readonly #conductor = new Conductor(Math.random);
  readonly #stop = new AbortController();
  #out: GainNode | null = null;
  #ticks = 0;

  /** `music` gives how far the music has come to the foreground, from 0 to 1. */
  constructor(world: World, sounds: Pick<Sounds, "context">, music: () => number) {
    this.#world = world;
    this.#sounds = sounds;
    this.#music = music;
    void this.#load();
  }

  async #load(): Promise<void> {
    const decoder = new OfflineAudioContext(1, 1, RATE);
    const { signal } = this.#stop;
    // Whatever fails to load is left out, and the rest still plays.
    await Promise.allSettled(
      Object.entries(FILES).map(async ([name, url]) => {
        // Two beats at different speeds would fight.
        if (name === "drums" && this.#world.level.music) return;
        const file = await (await fetch(url, { signal })).arrayBuffer();
        this.#buffers.set(name as keyof typeof FILES, await decoder.decodeAudioData(file));
      }),
    );
  }

  #play(context: AudioContext, out: GainNode, name: Layer | Moment, loud: number, side: number): Playing | null {
    const buffer = this.#buffers.get(name);
    if (!buffer) return null;
    const source = new AudioBufferSourceNode(context, { buffer });
    const gain = new GainNode(context, { gain: loud });
    const pan = new StereoPannerNode(context, { pan: side });
    source.connect(gain).connect(pan).connect(out);
    return { source, gain, pan };
  }

  update(): void {
    // Ten times a second is plenty.
    if (this.#ticks++ % 12) return;
    const context = this.#sounds.context;
    if (context?.state !== "running" || this.#stop.signal.aborted) return;
    const now = context.currentTime;
    if (!this.#out) {
      this.#out = new GainNode(context, { gain: 0 });
      this.#out.connect(context.destination);
    }
    const out = this.#out;
    const mix = mixOf(this.#world, this.#music());
    out.gain.setTargetAtTime(mix.all, now, 0.6);
    for (const name of LAYERS) {
      let playing = this.#layers.get(name);
      if (!playing) {
        const made = this.#play(context, out, name, 0, 0);
        if (!made) continue;
        const { source } = made;
        source.loop = true;
        if (source.buffer) [source.loopStart, source.loopEnd] = [PAST, source.buffer.duration - PAST];
        source.start(now, PAST);
        this.#layers.set(name, (playing = made));
      }
      playing.gain.gain.setTargetAtTime(mix.layers[name], now, SWELL);
      // The crowd is a bit to one side and the street to the other, and the helicopter circles.
      playing.pan.pan.setTargetAtTime(name === "crowd" ? -0.3 : name === "street" ? 0.3 : 0.8 * Math.sin(now * 0.21), now, 0.5);
    }
    const next = this.#conductor.next(mix, now, (name) => this.#buffers.get(name)?.duration ?? null);
    if (next) this.#play(context, out, next.name, next.loud, next.side)?.source.start(now);
  }

  dispose(): void {
    this.#stop.abort();
    const [context, out] = [this.#sounds.context, this.#out];
    if (!context || !out) return;
    out.gain.setTargetAtTime(0, context.currentTime, 0.15);
    // A single sound that is still going ends by itself, unheard.
    for (const { source } of this.#layers.values()) source.stop(context.currentTime + 1);
    setTimeout(() => out.disconnect(), 1100);
  }
}
