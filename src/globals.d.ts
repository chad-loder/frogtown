/** Filled in by vite.config.ts, and served beside the page as version.json. */
declare const __BUILD__: { id: string; time: number };
/** Whether to measure performance. False in a normal build, which then contains none of that code. */
declare const __PROFILE__: boolean;

/** Safari only, and not in TypeScript's DOM types yet. https://www.w3.org/TR/audio-session/ */
interface Navigator {
  readonly audioSession?: { type: "auto" | "playback" | "ambient" };
}
