import assert from "node:assert/strict";
import { test } from "node:test";
import { type Dir, MAX_MOVERS, moverX, ROWS, ROWS_BEHIND, STEP, World } from "../src/core/world.ts";

function run(world: World, ticks: number): void {
  for (let i = 0; i < ticks; i++) world.step();
}

/** Plays by looking one hop ahead: goes up when the landing is safe, otherwise waits. */
function play(world: World): void {
  const { frog } = world;
  if (!world.alive || world.hopping) return;
  const next = world.lane(frog.row + 1);
  const landing = world.time + 17 * STEP;
  const near = (margin: number): boolean => {
    for (let i = 0; i < next.movers; i++) {
      if (Math.abs(moverX(next, i, landing) - frog.x) < next.length / 2 + margin) return true;
    }
    return false;
  };
  if (next.kind === "ground" || (next.kind === "water" ? near(-0.3) : !near(1.5))) world.hop("up");
}

test("a hop moves one row and starts on the next tick", () => {
  const world = new World(1);
  world.hop("up");
  world.step();
  assert.ok(world.frog.row > 0);
  run(world, 30);
  assert.equal(world.frog.row, 1);
  assert.equal(world.frog.height, 0);
});

test("one hop is buffered during a hop", () => {
  const world = new World(1);
  world.hop("up");
  run(world, 3);
  world.hop("right");
  run(world, 40);
  assert.equal(world.frog.row, 1);
  assert.equal(world.frog.x, 1);
});

test("the frog stays on the board at the start", () => {
  const world = new World(1);
  for (const dir of ["down", ...Array<Dir>(8).fill("left")] as Dir[]) {
    world.hop(dir);
    run(world, 30);
  }
  assert.equal(world.frog.row, 0);
  assert.equal(world.frog.x, -4);
  assert.ok(world.alive);
});

test("cars kill a waiting frog, water kills one that misses, and it respawns at the start", () => {
  const killers = new Set<string>();
  for (let seed = 0; seed < 40; seed++) {
    const world = new World(seed);
    for (let i = 0; i < 20_000 && world.alive; i++) {
      // Careful up to a road, then stand on it.
      if (world.lane(Math.round(world.frog.row)).kind !== "road") {
        if (seed % 2) play(world);
        else world.hop("up");
      }
      world.step();
    }
    assert.equal(world.deaths, 1);
    killers.add(world.lane(Math.round(world.frog.row)).kind);
    run(world, 100);
    assert.ok(world.alive);
    assert.equal(world.frog.row, 0);
    assert.equal(world.lane(0).row, 0);
  }
  assert.deepEqual([...killers].sort(), ["road", "water"]);
});

test("levels can be crossed, through both landscapes", () => {
  let best = 0;
  for (let seed = 0; seed < 10; seed++) {
    const world = new World(seed);
    for (let i = 0; i < 120 * 120; i++) {
      play(world);
      world.step();
      best = Math.max(best, world.furthest);
    }
  }
  assert.ok(best > 30, `furthest row was ${best}`);
});

test("ten minutes of random play keeps the world valid and repeatable", () => {
  const dirs: Dir[] = ["up", "up", "up", "left", "right", "down"];
  const soak = (): World => {
    const world = new World(7);
    const lanes = [...world.lanes];
    let random = 1;
    for (let i = 0; i < 10 * 60 * 120; i++) {
      random = (Math.imul(random, 48271) >>> 0) % 0x7fffffff;
      if (random % 20 === 0) world.hop(dirs[(random >>> 8) % dirs.length] as Dir);
      world.step();
      assert.ok(Number.isFinite(world.frog.x) && Math.abs(world.frog.x) < 6);
    }
    world.lanes.forEach((lane, i) => {
      assert.equal(lane, lanes[i], "lane objects are reused");
      assert.ok(lane.movers <= MAX_MOVERS);
    });
    for (let i = 0; i < ROWS; i++) {
      const row = world.furthest - ROWS_BEHIND + i;
      assert.equal(world.lane(row).row, row);
    }
    return world;
  };
  const [a, b] = [soak(), soak()];
  assert.ok(a.deaths > 0);
  assert.deepEqual([a.frog, a.deaths], [b.frog, b.deaths]);
});
