/** How many levels the game will have. The slope is laid over all of them, so adding one moves none of the others. */
export const PLANNED = 5;
/** How hard the first and the last level get in the end, from 0 to 1. */
const FIRST = 0.3;
const LAST = 0.85;
/** How far each level drops below its end at the start. More than one level's climb, so a new place begins as a breather. */
const DROP = 0.3;

export interface Slope {
  start: number;
  difficulty: number;
}

/** Where the level with this number, counted from 0, starts and ends on the way from easy to hard. */
export function slope(index: number): Slope {
  const difficulty = FIRST + ((LAST - FIRST) * Math.min(index, PLANNED - 1)) / (PLANNED - 1);
  return { start: Math.max(0, difficulty - DROP), difficulty };
}
