/** How a level went. */
export interface Result {
  /** From the first hop to the finish, over all tries. */
  readonly seconds: number;
  readonly deaths: number;
  /** In the try that made it. */
  readonly closeCalls: number;
  readonly longestStreak: number;
  /** Rows in the level. */
  readonly length: number;
}

export interface Line {
  readonly label: string;
  readonly value: string;
  readonly points: number;
}

const FINISH = 1000;
/** Seconds per row that still earn a time bonus, and the points for each second saved. */
const PAR = 1.2;
const PER_SECOND = 20;
const PER_CLOSE_CALL = 50;
const PER_STREAK_HOP = 50;
const PER_DEATH = -100;

export function clockTime(seconds: number): string {
  const tenths = Math.floor(seconds * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, "0")}`;
}

/** The lines shown in the lobby, and what they add up to. */
export function tally(result: Result): { lines: Line[]; total: number } {
  const lines = [
    { label: "Made it", value: "", points: FINISH },
    { label: "Time", value: clockTime(result.seconds), points: Math.max(0, Math.round(result.length * PAR - result.seconds)) * PER_SECOND },
    { label: "Close calls", value: String(result.closeCalls), points: result.closeCalls * PER_CLOSE_CALL },
    { label: "Longest streak", value: String(result.longestStreak), points: result.longestStreak * PER_STREAK_HOP },
    { label: "Deaths", value: String(result.deaths), points: result.deaths * PER_DEATH || 0 },
  ];
  return { lines, total: Math.max(0, lines.reduce((sum, line) => sum + line.points, 0)) };
}
