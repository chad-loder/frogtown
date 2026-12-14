import type { WebGLRenderer } from "three";
import { paintLevel } from "./art/paint-level.ts";
import { Ambience } from "./audio/ambience.ts";
import { Cues } from "./audio/cues.ts";
import { LiveMusic } from "./audio/live-music.ts";
import type { Sounds } from "./audio/sounds.ts";
import { FixedClock } from "./core/clock.ts";
import { STEP, World } from "./core/world.ts";
import type { Level } from "./levels/schema.ts";
import { profiler } from "./profile/profiler.ts";
import { Progress } from "./progress.ts";
import { StreakCounter } from "./streak.ts";
import { View } from "./view.ts";

export interface Size {
  width: number;
  height: number;
  scale: number;
}

/** What outlives a level and is handed from one to the next. */
export interface Stage {
  readonly renderer: WebGLRenderer;
  readonly sounds: Pick<Sounds, "play" | "context">;
  readonly size: () => Size;
  readonly onTick: (world: World) => void;
}

/** One level being played: its rules, picture and sounds. Nothing of it is left after `dispose`. */
export class Game {
  readonly world: World;
  readonly view: View;
  readonly #cues: Cues;
  readonly #ambience: Ambience | null;
  readonly #music: LiveMusic | null;
  readonly #progress: Progress;
  readonly #streak: StreakCounter;
  readonly #clock = new FixedClock(STEP);
  readonly #onTick: (world: World) => void;

  private constructor(world: World, view: View, { sounds, onTick }: Stage) {
    this.world = world;
    this.view = view;
    this.#ambience = world.street ? new Ambience(world, sounds, () => this.#music?.foreground ?? 0) : null;
    const { music } = world.level;
    this.#music = music ? new LiveMusic(music, world, sounds) : null;
    this.#cues = new Cues(world, sounds, () => !!this.#music?.playing);
    this.#progress = new Progress(document.querySelector("#progress") as HTMLElement, world);
    this.#streak = new StreakCounter(document.querySelector("#streak") as HTMLElement, world);
    this.#onTick = onTick;
  }

  /**
   * Builds a level and gets it all the way to the graphics chip, so that the first second of play does not stutter.
   * Once aborted it frees whatever it had made and rejects.
   */
  static async load(level: Level, stage: Stage, signal: AbortSignal): Promise<Game> {
    const painted = __PROFILE__ ? profiler.span("paint") : null;
    const pictures = await paintLevel(level, signal);
    painted?.();
    const built = __PROFILE__ ? profiler.span("build") : null;
    const world = new World(level);
    const view = new View(stage.renderer, level, pictures, world.avenue?.cars.length);
    built?.();
    const warm = __PROFILE__ ? profiler.span("warm up") : null;
    try {
      const { width, height, scale } = stage.size();
      view.resize(width, height, scale);
      await view.warmUp(world, signal);
      warm?.();
      return new Game(world, view, stage);
    } catch (error) {
      view.dispose();
      throw error;
    }
  }

  frame(elapsed: number): void {
    if (__PROFILE__) profiler.begin("rules");
    const alpha = this.#clock.advance(elapsed, () => {
      this.world.step();
      this.#cues.update();
      this.#ambience?.update();
      this.#music?.update();
      this.#onTick(this.world);
    });
    if (__PROFILE__) profiler.end("rules");
    this.view.draw(this.world, alpha, elapsed);
    this.#progress.update();
    this.#streak.update(this.view.frogOnScreen(), this.view.columnPixels);
  }

  dispose(): void {
    this.view.dispose();
    this.#ambience?.dispose();
    this.#music?.dispose();
    this.#streak.clear();
    this.#progress.hide();
  }
}
