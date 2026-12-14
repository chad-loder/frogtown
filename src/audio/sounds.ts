import { inPieces } from "../async/wait.ts";
import { work } from "../async/work.ts";
import { type Computed, computeEffects, type Effect } from "./effects.ts";
import { type Take, TAKES } from "./takes.ts";

export type Sound = Effect | Take;

const VOLUME: Record<Sound, number> = {
  ping: 0.22, badge: 0.4, newsJingle: 0.35,
  croak: 0.5, honk: 0.35, shuffle: 0.45, whoop: 0.5, rally: 0.6, whistle: 0.35, launch: 0.5, thud: 0.4, siren: 0.35, arrested: 0.7, bonk: 0.75,
  hop: 0.25, landDry: 0.4, splash: 0.6, paddle: 0.6, landSoft: 0.5, landRail: 0.35,
  carPassing: 0.6, trainPassing: 0.75, gatorMiss: 0.6, trainComing: 0.45,
  carDeath: 0.8, gatorDeath: 0.85, trainDeath: 0.95, sludgeDeath: 0.9, squish: 0.9, fall: 0.6,
};

const RATE = 48_000;

export class Sounds {
  #context: AudioContext | null = null;
  /** Filled while the page loads, because doing it at the first touch would make that touch stutter. */
  readonly #buffers = new Map<Sound, AudioBuffer[]>();

  /**
   * Browsers allow sound only after a touch or a key, and a phone call or the lock screen can stop it again. Which part
   * of a touch counts differs: on an iPhone it is the finger lifting, so this listens to all of them.
   */
  constructor() {
    void this.#compute();
    void this.#load();
    // Otherwise the silent switch of an iPhone also silences games.
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    const unlock = (): void => {
      this.#context ??= new AudioContext({ latencyHint: "interactive" });
      if (this.#context.state !== "running") void this.#context.resume();
    };
    // Nothing goes on sounding in a pocket.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) void this.#context?.suspend();
      else void this.#context?.resume().catch(() => undefined);
    });
    for (const event of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) {
      window.addEventListener(event, unlock, { capture: true, passive: true });
    }
  }

  /** For what mixes sounds by itself. Null until the first touch. */
  get context(): AudioContext | null {
    return this.#context;
  }

  /** For the debug panel. */
  get state(): string {
    return `${this.#context?.state ?? "not started"}, ${navigator.audioSession?.type ?? "no session control"}`;
  }

  async #compute(): Promise<void> {
    // Wanted for as long as the page is open.
    const { signal } = new AbortController();
    const start = (): Worker => new Worker(new URL("./compute.worker.ts", import.meta.url), { type: "module" });
    const computed = await work<Computed>(start, RATE, signal).catch(() => inPieces(computeEffects(RATE), signal));
    for (const [name, samples] of computed) {
      const buffer = new AudioBuffer({ length: samples.length, sampleRate: RATE });
      buffer.copyToChannel(samples, 0);
      this.#buffers.set(name, [buffer]);
    }
  }

  async #load(): Promise<void> {
    // An offline context may decode before the first touch.
    const decoder = new OfflineAudioContext(1, 1, RATE);
    const decode = async (url: string): Promise<AudioBuffer> => decoder.decodeAudioData(await (await fetch(url)).arrayBuffer());
    await Promise.all(
      (Object.keys(TAKES) as Take[]).map(async (name) => {
        // A recording that fails to load is left out, and the others still play.
        const takes = await Promise.allSettled(TAKES[name].map(decode));
        const loaded = takes.flatMap((take) => (take.status === "fulfilled" ? [take.value] : []));
        if (loaded.length) this.#buffers.set(name, loaded);
      }),
    );
  }

  /** For the very first sound: the touch that allows sound has only just happened, and the browser needs a moment. */
  playSoon(sound: Sound): void {
    void this.#context?.resume().then(() => this.play(sound));
  }

  /** `pitch` 1 is as recorded; `side` runs from -1 on the left to 1 on the right; `delay` is in seconds. */
  play(sound: Sound, pitch = 1, side = 0, delay = 0): void {
    const context = this.#context;
    const takes = this.#buffers.get(sound);
    if (context?.state !== "running" || !takes) return;
    const source = new AudioBufferSourceNode(context, {
      buffer: takes[Math.floor(Math.random() * takes.length)] ?? null,
      playbackRate: pitch,
    });
    source
      .connect(new GainNode(context, { gain: VOLUME[sound] }))
      .connect(new StereoPannerNode(context, { pan: Math.max(-1, Math.min(1, side)) }))
      .connect(context.destination);
    source.start(context.currentTime + delay);
  }
}
