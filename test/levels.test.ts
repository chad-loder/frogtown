import assert from "node:assert/strict";
import { test } from "node:test";
import { PLANNED, slope } from "../src/levels/slope.ts";
import { readLevels } from "./files.ts";
import { measure } from "./player.ts";

const levels = readLevels();

/** What a level is made of: every kind of lane, and everything that moves or stands in it. */
const cast = (index: number): Set<string> =>
  new Set(levels[index]?.sections.flatMap(({ rows }) => rows).flatMap((name) => {
    const lane = levels[index]?.lanes[name];
    return lane ? [lane.kind, ...("movers" in lane ? lane.movers : lane.blocks ? [lane.prop] : [])] : [];
  }));

test("every level has its own music, darker from one to the next", () => {
  assert.deepEqual(levels.map(({ music }) => music), ["velvet", "sunset", "obsidian", "ciao"]);
});

test("each level ends harder than the last, and starts as a breather", () => {
  for (let i = 1; i < PLANNED; i++) {
    const [before, now] = [slope(i - 1), slope(i)];
    assert.ok(now.difficulty > before.difficulty && now.start > before.start);
    assert.ok(now.start < before.difficulty, "a new place begins easier than the last one ended");
  }
});

test("a clumsy player does worse from level to level", () => {
  const hard = levels.map((level) => measure(level).deathsPer100);
  for (let i = 1; i < hard.length; i++) assert.ok((hard[i] as number) > (hard[i - 1] as number), hard.join(" < "));
});

test("no level repeats another: each brings something new and leaves something out", () => {
  for (let i = 1; i < levels.length; i++) {
    const [before, now] = [cast(i - 1), cast(i)];
    assert.ok([...now].filter((what) => !before.has(what)).length >= 2, `${levels[i]?.name} brings nothing new`);
    assert.ok([...before].some((what) => !now.has(what)), `${levels[i]?.name} leaves nothing out`);
  }
});

test("the first level has no cars", () => {
  assert.ok(!cast(0).has("road"));
});

test("nobody has to find a gap right after a train", () => {
  for (const { name, lanes, sections } of levels) {
    const rows = sections.flatMap(({ repeat, rows }) => Array.from({ length: repeat }, () => rows).flat()).map((row) => lanes[row]);
    rows.forEach((lane, i) => {
      const next = rows[i + 1];
      assert.ok(lane?.kind !== "rail" || next?.kind !== "ground" || !next.blocks, `${name}, row ${i + 1}`);
    });
  }
});
