import { inPieces } from "../async/wait.ts";
import { work } from "../async/work.ts";
import { profiler } from "../profile/profiler.ts";
import { loadFonts } from "./fonts.ts";
import type { Painted } from "./paint.worker.ts";
import { type Half, type PaintJob, painting, type Pictures } from "./pictures.ts";

const start = (): Worker => new Worker(new URL("./paint.worker.ts", import.meta.url), { type: "module" });

/**
 * Paints in two workers at once. Older browsers cannot paint there, so then it happens here, one picture at a time.
 */
export async function paintLevel(job: PaintJob, signal: AbortSignal): Promise<Pictures> {
  // If one of them fails, the other has nothing left to work for.
  const both = new AbortController();
  const aborted = (): void => both.abort(signal.reason);
  signal.throwIfAborted();
  signal.addEventListener("abort", aborted);
  const paint = async (half: Half): Promise<Painted["pictures"]> => {
    const { pictures, times } = await work<Painted>(start, { ...job, half }, both.signal);
    if (__PROFILE__) for (const [stage, ms] of Object.entries(times ?? {})) profiler.note(`· ${half} ${stage}`, ms);
    return pictures;
  };
  try {
    const [graffiti, rest] = await Promise.all([paint("graffiti"), paint("rest")]);
    return { ...graffiti, ...rest } as Pictures;
  } catch (error) {
    both.abort();
    signal.throwIfAborted();
    console.warn("Painting on the page instead of in a worker:", error);
    await loadFonts();
    return (await inPieces(painting(job), signal)) as Pictures;
  } finally {
    signal.removeEventListener("abort", aborted);
  }
}
