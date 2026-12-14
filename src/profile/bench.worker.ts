import { loadFonts } from "../art/fonts.ts";
import { type PaintJob, PAINTERS } from "../art/pictures.ts";

const ROUNDS = 5;
/** What to leave out, one at a time, to see what it costs. */
const OPERATIONS = ["strokeText", "fillText", "stroke", "fill", "fillRect", "drawImage", "createPattern"] as const;

/** Browsers only note down what to paint, and do it when somebody looks. So look. */
function look(result: unknown): void {
  const picture = result instanceof OffscreenCanvas ? result : (result as { picture?: OffscreenCanvas }).picture;
  if (picture instanceof OffscreenCanvas) picture.getContext("2d")?.getImageData(0, 0, 1, 1);
}

function time(act: () => unknown): number {
  const start = performance.now();
  look(act());
  return performance.now() - start;
}

/** The middle one, so one hiccup does not count. The first is kept apart: the only one a player ever waits for. */
function measure(act: () => unknown): { first: number; usual: number } {
  const times = Array.from({ length: ROUNDS }, () => time(act));
  const first = times[0] as number;
  return { first: round(first), usual: round(times.sort((a, b) => a - b)[ROUNDS >> 1] as number) };
}

const round = (ms: number): number => Math.round(ms * 10) / 10;

self.onmessage = async ({ data: job }: MessageEvent<PaintJob>): Promise<void> => {
  const fonts = performance.now();
  await loadFonts();
  const steps: Record<string, { first: number; usual: number }> = { fonts: { first: round(performance.now() - fonts), usual: 0 } };
  const painters = Object.entries(PAINTERS) as [string, (job: PaintJob) => unknown][];
  for (const [name, paint] of painters) steps[name] = measure(() => paint(job));

  // Where the time of the slowest ones goes.
  const slowest = painters.toSorted(([a], [b]) => (steps[b]?.usual ?? 0) - (steps[a]?.usual ?? 0)).slice(0, 3);
  const brush = OffscreenCanvasRenderingContext2D.prototype as unknown as Record<string, unknown>;
  const costs: Record<string, Record<string, number>> = {};
  for (const [name, paint] of slowest) {
    const usual = steps[name]?.usual ?? 0;
    costs[name] = {};
    for (const operation of OPERATIONS) {
      const original = brush[operation];
      let calls = 0;
      brush[operation] = () => void calls++;
      if (operation === "createPattern") brush[operation] = () => (calls++, "transparent");
      const without = measure(() => paint(job)).usual;
      brush[operation] = original;
      if (calls) costs[name][`${operation} ×${Math.round(calls / ROUNDS)}`] = round(usual - without);
    }
  }
  self.postMessage({ total: round(Object.values(steps).reduce((sum, { first }) => sum + first, 0)), steps, costs });
};
