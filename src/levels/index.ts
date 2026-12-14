import { type Level, parseLevel } from "./schema.ts";
import { slope } from "./slope.ts";

/** The levels in playing order. Each is fetched only when it is about to be played. */
export interface LevelEntry {
  /** Also the name of its file. Scores are saved under it, so never change one. */
  readonly id: string;
  readonly name: string;
  readonly load: () => Promise<{ default: unknown }>;
}

export const LEVELS: readonly LevelEntry[] = [
  { id: "elysian", name: "Elysian Valley", load: () => import("./elysian.json") },
  { id: "channel", name: "The Channel", load: () => import("./channel.json") },
  { id: "bridge", name: "Cesar Chavez Bridge", load: () => import("./bridge.json") },
  { id: "streets", name: "Alameda Street", load: () => import("./streets.json") },
];

/** Its place in the order decides how hard a level is, unless its file says otherwise. */
export const placeLevel = (file: unknown, index: number): Level => parseLevel({ ...slope(index), ...(file as object) });
