/** What a level file can name as its music, from mellow to dark. Recorded by scripts/music.ts; see README.md. */
export const TRACKS = {
  /** Chillwave, 84 beats a minute. */
  velvet: () => import("./velvet/index.ts"),
  /** Outrun, 105 beats a minute. */
  sunset: () => import("./sunset/index.ts"),
  /** Darksynth, 112 beats a minute. */
  obsidian: () => import("./obsidian/index.ts"),
  /** "Bella ciao" as darksynth, 126 beats a minute. Arranged in scripts/bella-ciao.ts. */
  ciao: () => import("./ciao/index.ts"),
} as const;
export type Track = keyof typeof TRACKS;
