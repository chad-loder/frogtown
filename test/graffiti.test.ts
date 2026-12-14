import assert from "node:assert/strict";
import { test } from "node:test";
import { Random } from "../src/art/random.ts";
import { Deck, type GraffitiSpot, overlap, placeGraffiti, type Sticker, type StickerStyle } from "../src/core/graffiti.ts";
import channel from "../src/levels/channel.json" with { type: "json" };
import { parseLevel } from "../src/levels/schema.ts";

const DETAIL = 80;
const make = (style: StickerStyle, count: number, width: number, height: number, rare = false): Sticker[] =>
  Array.from({ length: count }, (_, i) => ({ name: `${rare ? "rare " : ""}${style} ${i}`, style, rare, inked: style === "tag", x: 0, y: 0, width, height }));
const sheet = [...make("tag", 20, 170, 72), ...make("throw-up", 8, 270, 135), ...make("piece", 3, 620, 180), ...make("drawing", 8, 120, 110), ...make("tag", 5, 300, 72, true)];
const spot = (text: string, more: Partial<GraffitiSpot> = {}): GraffitiSpot => ({ text, style: "tag", row: 20, side: "left", height: 0.3, size: 1, chance: 1, ...more });
const place = (luck = 0.5, graffiti: GraffitiSpot[] = [], seed = 1) => placeGraffiti(sheet, { seed, length: 60, graffiti }, luck, DETAIL);

test("a deck deals everything before anything comes back, and never the same twice in a row", () => {
  const deck = new Deck(["a", "b", "c", "d"], new Random(2));
  const dealt = Array.from({ length: 400 }, () => deck.next());
  for (let i = 0; i < 400; i += 4) assert.equal(new Set(dealt.slice(i, i + 4)).size, 4);
  for (let i = 1; i < 400; i++) assert.notEqual(dealt[i], dealt[i - 1]);
});

test("walls are full, stay the same for a level, and differ between levels", () => {
  const walls = place();
  assert.ok(walls.length > 250 && walls.length < 900, `${walls.length} on the walls`);
  assert.deepEqual(place(), walls);
  assert.notDeepEqual(place(0.5, [], 2), walls);
  for (const name of sheet.filter(({ rare }) => !rare).map((s) => s.name)) assert.ok(walls.some((one) => one.sticker.name === name), name);
  for (const { up, sticker, size } of walls) {
    const half = (sticker.height * size) / DETAIL / 8;
    assert.ok(up - half > -0.001 && up + half < 1.001, "on the wall");
  }
});

test("nothing covers a big piece", () => {
  const fresh = place().filter(({ strength }) => strength > 0.9);
  for (const piece of fresh.filter(({ sticker }) => sticker.style === "piece")) {
    for (const other of fresh) if (other !== piece) assert.ok(!overlap(piece, other, DETAIL), other.sticker.name);
  }
});

test("no big piece is across from itself", () => {
  for (let seed = 1; seed < 20; seed++) {
    const pieces = place(0.5, [], seed).filter(({ sticker }) => sticker.style === "piece");
    for (let i = 1; i < pieces.length; i++) assert.notEqual(pieces[i]?.sticker.name, pieces[i - 1]?.sticker.name);
  }
});

test("a spot in a level file is there, uncovered, and as often as it should be", () => {
  const walls = place(0.5, [spot("rare tag 0")]);
  const found = walls.filter(({ sticker }) => sticker.name === "rare tag 0");
  assert.equal(found.length, 1);
  assert.deepEqual([found[0]?.row, found[0]?.side], [20, -1]);
  const after = walls.slice(walls.indexOf(found[0] as (typeof walls)[number]) + 1);
  assert.ok(!after.some((one) => overlap(one, found[0] as (typeof walls)[number], DETAIL)));
  let seen = 0;
  for (let i = 0; i < 300; i++) seen += place(i / 300, [spot("rare tag 0", { chance: 0.3 })]).filter(({ sticker }) => sticker.name === "rare tag 0").length;
  assert.ok(seen > 60 && seen < 120, `${seen} of 300`);
});

test("rare ones turn up on some visits only, and never twice", () => {
  let visits = 0;
  for (let i = 0; i < 200; i++) {
    const names = place(i / 200).filter(({ sticker }) => sticker.rare).map(({ sticker }) => sticker.name);
    assert.equal(new Set(names).size, names.length);
    if (names.length) visits++;
  }
  assert.ok(visits > 90 && visits < 180, `${visits} of 200 visits`);
});

test("a level file can only ask for drawings that exist", () => {
  const ask = (text: string) => parseLevel({ ...channel, graffiti: [{ text, style: "drawing", row: 4, side: "left" }] });
  assert.equal(ask("cat").graffiti[0]?.height, 0.2);
  assert.throws(() => ask("dog"), /no such drawing/);
});
