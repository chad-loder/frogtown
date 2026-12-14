import { type GraffitiSpot, placeGraffiti } from "../core/graffiti.ts";
import type { Level } from "../levels/schema.ts";
import { type Canvas, noisePixels } from "./brush.ts";
import { paintBridge, paintChasm, paintChecks, paintDeck, paintFloor, paintIslands, paintRoad, paintSigns, paintStreet, paintTrack } from "./ground.ts";
import { DETAIL, type Graffiti, paintStickers } from "./stickers.ts";
import { PANELS, paintShops, paintWall } from "./walls.ts";

/** Graffiti takes about as long as everything else together. */
export type Half = "graffiti" | "rest";

export interface PaintJob {
  seed: number;
  /** Rows to the finish. */
  length: number;
  /** For the sign over the finish. */
  exit: string;
  route?: string | undefined;
  bed: Level["bed"];
  bridges: Level["bridges"];
  graffiti: readonly GraffitiSpot[];
  /** Which half of the pictures, when two workers share the job. */
  half?: Half;
}

/** A bitmap when it comes from the worker, a canvas when it was painted here. */
export type Picture = Canvas | ImageBitmap;

/** Every large picture a level needs. */
export interface Pictures<P = Picture> {
  walls: P[];
  floor: P;
  road: P;
  track: P;
  chasm: P;
  deck: P;
  /** One sign under the other, in the order of the bridges. */
  bridgeSigns: P;
  exitSign: P;
  checks: P;
  noise: Uint8Array<ArrayBuffer>;
  graffiti: Graffiti<P>;
}

const FLOORS: Record<Level["bed"], (seed: number) => Canvas> = { concrete: paintFloor, wild: paintIslands, street: paintStreet, bridge: paintBridge };

/** One step each, so that they can be timed one by one (scripts/bench.ts). */
export const PAINTERS = {
  ...Object.fromEntries(Array.from({ length: PANELS }, (_, panel) => [`wall ${panel}`, ({ seed, bed }: PaintJob) => (bed === "street" ? paintShops : paintWall)(panel, seed)])),
  graffiti: (job: PaintJob): Graffiti<Canvas> => {
    const { picture, stickers } = paintStickers(job.seed, job.graffiti);
    // Another number on every visit: the rare ones are not always there.
    return { picture, placed: placeGraffiti(stickers, job, Math.random(), DETAIL) };
  },
  floor: ({ seed, bed }: PaintJob) => FLOORS[bed](seed),
  road: paintRoad,
  track: paintTrack,
  chasm: paintChasm,
  deck: paintDeck,
  bridgeSigns: ({ bridges }: PaintJob) => paintSigns(bridges),
  exitSign: ({ exit, route }: PaintJob) => paintSigns([{ name: exit, route }]),
  checks: paintChecks,
  noise: noisePixels,
};

/** Yields after each picture, so whoever paints on the page itself can let it breathe. */
export function* painting(job: PaintJob): Generator<void, Partial<Pictures<Canvas>>> {
  const done: Record<string, unknown> = {};
  for (const [name, paint] of Object.entries(PAINTERS)) {
    if (job.half && (name === "graffiti") !== (job.half === "graffiti")) continue;
    done[name] = (paint as (job: PaintJob) => unknown)(job);
    yield;
  }
  const walls: unknown[] = [];
  for (let panel = 0; panel < PANELS; panel++) {
    const name = `wall ${panel}`;
    if (name in done) walls.push(done[name]);
    delete done[name];
  }
  return { ...done, ...(walls.length && { walls }) } as Partial<Pictures<Canvas>>;
}
