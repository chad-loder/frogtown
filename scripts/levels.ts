/** `pnpm levels`: what each level is made of, what is new in it, and how hard a clumsy robot finds it. */
import { readLevels } from "../test/files.ts";
import { measure } from "../test/player.ts";

const seen = new Set<string>();
for (const [index, level] of readLevels().entries()) {
  const rows: string[] = [];
  const all = level.sections.flatMap(({ repeat, rows }) => Array.from({ length: repeat }, () => rows).flat());
  const last = level.sections.at(-1)?.rows ?? [];
  while (all.length < level.length) all.push(...last);
  const fresh = new Set<string>();
  for (const row of all.slice(0, level.length)) {
    const lane = level.lanes[row];
    if (!lane) continue;
    rows.push({ ground: lane.kind === "ground" && lane.blocks ? "#" : ".", river: "~", sludge: "s", rail: "=", road: "c" }[lane.kind]);
    for (const what of "movers" in lane ? lane.movers : lane.blocks ? [lane.prop] : []) {
      if (!seen.has(what)) fresh.add(what);
      seen.add(what);
    }
  }
  const { deathsPer100, seconds } = measure(level);
  console.log(`\n${index + 1}. ${level.name}, ${level.length} rows, difficulty ${level.start.toFixed(2)} to ${level.difficulty.toFixed(2)}`);
  console.log(`   ${rows.join("")}`);
  console.log(`   new: ${[...fresh].join(", ") || "nothing"}`);
  console.log(`   clumsy robot: ${deathsPer100.toFixed(1)} deaths and ${seconds.toFixed(0)} s per 100 rows`);
}
console.log("\n   . safe  # blocked  ~ river  s slime  = train  c cars");
