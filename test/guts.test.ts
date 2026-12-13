import assert from "node:assert/strict";
import { test } from "node:test";
import { FixedClock } from "../src/core/clock.ts";
import { AdaptiveResolution } from "../src/core/resolution.ts";
import { Swipe } from "../src/core/swipe.ts";
import { STEP } from "../src/core/world.ts";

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

test("a swipe hops once, before the finger lifts", () => {
  const swipe = new Swipe();
  swipe.down(100, 100);
  assert.equal(swipe.move(106, 95), null);
  assert.equal(swipe.move(130, 95), "right");
  assert.equal(swipe.move(200, 95), null);
  assert.equal(swipe.up(), null);
});

test("a tap hops forward and a cancelled touch does nothing", () => {
  const swipe = new Swipe();
  swipe.down(100, 100);
  assert.equal(swipe.up(), "up");
  swipe.down(100, 100);
  swipe.cancel();
  assert.equal(swipe.up(), null);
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
