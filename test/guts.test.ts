import assert from "node:assert/strict";
import { test } from "node:test";
import { FixedClock } from "../src/core/clock.ts";
import { Drag } from "../src/core/drag.ts";
import { AdaptiveResolution } from "../src/core/resolution.ts";
import { type Dir, STEP } from "../src/core/world.ts";

test("30, 60 and 120 Hz screens run the same number of ticks", () => {
  for (const hz of [30, 60, 120]) {
    const clock = new FixedClock(STEP);
    let ticks = 0;
    for (let i = 0; i < hz * 10; i++) {
      const alpha = clock.advance(1 / hz, () => ticks++);
      assert.ok(alpha >= 0 && alpha < 1);
    }
    assert.ok(Math.abs(ticks - 1200) <= 1, `${hz} Hz ran ${ticks} ticks`);
  }
});

test("a long pause does not fast-forward the game", () => {
  let ticks = 0;
  new FixedClock(STEP).advance(60, () => ticks++);
  assert.ok(ticks <= 12);
});

function record(): { drag: Drag; hops: Dir[]; slid: () => number } {
  const hops: Dir[] = [];
  let slid = 0;
  return { drag: new Drag((pixels) => (slid += pixels), (dir) => hops.push(dir)), hops, slid: () => slid };
}

test("a sideways drag follows the finger all the way, without hopping", () => {
  const { drag, hops, slid } = record();
  drag.down(100, 100);
  // Out and back along the slight arc a thumb makes.
  for (let i = 1; i <= 50; i++) drag.move(100 + i * 4, 100 - Math.sin(i / 16) * 20, i / 60, 30);
  assert.ok(Math.abs(slid() - 200) < 5, `slid ${slid()}`);
  for (let i = 1; i <= 50; i++) drag.move(300 - i * 4, 100, 1 + i / 60, 30);
  drag.up(100, 100);
  assert.ok(Math.abs(slid()) < 5);
  assert.deepEqual(hops, []);
});

test("a flick up is one hop, and a long drag up keeps hopping", () => {
  const { drag, hops } = record();
  drag.down(100, 500);
  for (let i = 1; i <= 8; i++) drag.move(100, 500 - i * 12, i / 60, 30);
  drag.up(100, 100);
  assert.deepEqual(hops, ["up"]);
  drag.down(100, 500);
  for (let i = 1; i <= 60; i++) drag.move(100, 500 - i * 5, 1 + i / 60, 30);
  drag.up(100, 100);
  assert.ok(hops.length >= 4 && hops.length <= 8, `${hops.length} hops`);
});

test("a slanted flick hops diagonally, and a thumb that drifts a little still goes straight up", () => {
  const flick = (dx: number, dy: number): { hops: Dir[]; slid: number } => {
    const { drag, hops, slid } = record();
    drag.down(200, 500);
    for (let i = 1; i <= 8; i++) drag.move(200 + i * dx, 500 + i * dy, i / 60, 30);
    drag.up(100, 100);
    return { hops, slid: slid() };
  };
  assert.deepEqual(flick(8, -8), { hops: ["up-right"], slid: 0 });
  assert.deepEqual(flick(-7, -9), { hops: ["up-left"], slid: 0 });
  assert.deepEqual(flick(4, -11), { hops: ["up"], slid: 0 });
  assert.deepEqual(flick(-10, -4).hops, []);
  assert.deepEqual(flick(3, 11).hops, ["down"]);
});

test("a tap beside or behind the frog hops that way, and any other forward", () => {
  const { drag, hops } = record();
  for (const [x, y] of [[60, 310], [260, 290], [150, 200], [155, 312], [150, 300], [160, 335], [240, 520]] as const) {
    drag.down(x, y);
    drag.up(150, 300);
  }
  assert.deepEqual(hops, ["left", "right", "up", "up", "up", "down", "down"]);
});

test("a tap hops forward and a cancelled touch does nothing", () => {
  const { drag, hops } = record();
  drag.down(100, 100);
  drag.move(104, 101, 0, 30);
  drag.up(100, 100);
  assert.deepEqual(hops, ["up"]);
  drag.down(100, 100);
  drag.cancel();
  drag.up(100, 100);
  assert.deepEqual(hops, ["up"]);
});

test("resolution drops while that speeds frames up", () => {
  const resolution = new AdaptiveResolution(2, 1);
  for (let i = 0; i < 600; i++) resolution.sample(0.008 * resolution.scale ** 2);
  assert.ok(resolution.scale < 2 && resolution.scale > 1);
});

test("resolution stays sharp when the display is capped at 30 Hz", () => {
  const resolution = new AdaptiveResolution(2, 1);
  for (let i = 0; i < 600; i++) resolution.sample(1 / 30);
  assert.equal(resolution.scale, 2);
});
