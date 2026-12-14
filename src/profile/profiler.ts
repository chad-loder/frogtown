import type { WebGLRenderer } from "three";
import { Recorder } from "./recorder.ts";

const SEND_EVERY = 10_000;
/** Frames this much apart are a pause, such as a hidden tab. */
const PAUSE = 1000;

/**
 * Measures the game while developing. `__PROFILE__` is false in a normal build, so every use has to look like
 * `if (__PROFILE__) profiler.begin("rules")`: the bundler then drops the call, and this file with it.
 *
 * Loading shows up in the browser's own performance timeline. The numbers also go to the dev server, so a phone's can be
 * read on the computer with `pnpm perf`. A build made with `pnpm build:perf` measures but sends nothing: there,
 * type `profiler.report()` in the console.
 */
class Profiler {
  #recorder = new Recorder();
  #level = "";
  #loads: Record<string, number> = {};
  #blocked = { times: 0, longest: 0 };
  #renderer: WebGLRenderer | null = null;
  #sent = 0;

  start(renderer: WebGLRenderer): void {
    this.#renderer = renderer;
    Object.assign(globalThis, { profiler: this });
    // Chrome only: anything that kept the page from responding for over 50 ms.
    if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
      new PerformanceObserver((list) => {
        for (const { duration } of list.getEntries()) {
          this.#blocked.times++;
          this.#blocked.longest = Math.max(this.#blocked.longest, Math.round(duration));
        }
      }).observe({ type: "longtask" });
    }
    addEventListener("pagehide", () => this.send());
  }

  /** Starts over for a new level. */
  level(name: string): void {
    this.send();
    this.#recorder = new Recorder();
    this.#level = name;
    this.#loads = {};
    this.#blocked = { times: 0, longest: 0 };
  }

  begin(part: string): void {
    this.#recorder.begin(part, performance.now());
  }

  end(part: string): void {
    this.#recorder.end(part, performance.now());
  }

  frame(interval: number, now: number): void {
    if (interval < PAUSE) this.#recorder.frame(interval);
    if (now - this.#sent < SEND_EVERY) return;
    this.#sent = now;
    this.send();
  }

  /** Times something that takes many frames. Call the result when it is over. */
  span(name: string): () => void {
    const start = performance.now();
    return () => {
      performance.measure(name, { start });
      this.#loads[name] = Math.round(performance.now() - start);
    };
  }

  /** Something that was timed elsewhere, such as in a worker. */
  note(name: string, ms: number): void {
    this.#loads[name] = Math.round(ms);
  }

  report(): object {
    const { info } = this.#renderer as WebGLRenderer;
    return {
      level: this.#level,
      frames: this.#recorder.frames,
      late: this.#recorder.late,
      ms: this.#recorder.summary(),
      loads: this.#loads,
      blocked: this.#blocked,
      draws: info.render.calls,
      triangles: info.render.triangles,
      memory: { ...info.memory },
      programs: info.programs?.length,
      scale: this.#renderer?.getPixelRatio(),
      screen: `${innerWidth}x${innerHeight}`,
      browser: navigator.userAgent,
      time: new Date().toISOString(),
    };
  }

  send(): void {
    if (!import.meta.env.DEV || this.#recorder.frames === 0) return;
    const body = JSON.stringify(this.report());
    // `keepalive` lets it finish while the page closes. Nobody waits for it, and a lost one does not matter.
    void fetch("/__profile", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  }
}

export const profiler = /* @__PURE__ */ new Profiler();
