import { readFileSync } from "node:fs";
import { LEVELS, placeLevel } from "../src/levels/index.ts";
import type { Level } from "../src/levels/schema.ts";

/** Every level as the game would load it. In Node a plain JSON import fails, so this reads the files. */
export const readLevels = (): Level[] =>
  LEVELS.map(({ id }, index) => placeLevel(JSON.parse(readFileSync(new URL(`../src/levels/${id}.json`, import.meta.url), "utf8")), index));
