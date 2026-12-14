/** Prints what the dev server collected from phones and browsers: the last report of each level played. */
import { existsSync, readFileSync } from "node:fs";

const file = new URL("../.profile/runs.jsonl", import.meta.url);
if (!existsSync(file)) {
  console.log("Nothing yet. Play with `pnpm dev` running.");
  process.exit();
}
const runs = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
// Reports of one run follow each other with a growing number of frames.
const last = runs.filter((run, i) => !(runs[i + 1]?.level === run.level && runs[i + 1].browser === run.browser && runs[i + 1].frames > run.frames));
for (const { time, level, browser, screen, scale, frames, late, ms, loads, blocked, draws, triangles, memory, programs } of last.slice(-6)) {
  const device = /iPhone|iPad|Android/.exec(browser)?.[0] ?? "computer";
  console.log(`\n${time.slice(0, 19)}  ${level}  ${device} ${screen} at ${scale}x`);
  console.log(`${frames} frames, ${late} late; ${draws} draws, ${triangles} triangles, ${programs} programs, ${memory.textures} textures`);
  console.log(`blocked over 50 ms: ${blocked.times} times, longest ${blocked.longest} ms (Chrome only)`);
  console.log("loading, ms:", loads);
  console.table(ms);
}
