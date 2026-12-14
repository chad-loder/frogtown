import assert from "node:assert/strict";
import { test } from "node:test";
import channel from "../src/levels/channel.json" with { type: "json" };
import elysian from "../src/levels/elysian.json" with { type: "json" };
import { placeLevel } from "../src/levels/index.ts";
import { parseLevel } from "../src/levels/schema.ts";
import { Badges } from "../src/core/badges.ts";
import { tally } from "../src/core/score.ts";
import { play } from "./player.ts";
import { type Dir, HALF_COLUMNS, MAX_MOVERS, moverX, ROWS, ROWS_BEHIND, STEP, World } from "../src/core/world.ts";
import { readLevels } from "./files.ts";

const level = (seed: number) => parseLevel({ ...channel, seed });

/** Open ground with one row of blocks at row 1. */
const blocked = (blocks: string) =>
  parseLevel({
    ...channel,
    lanes: { rest: { kind: "ground" }, wall: { kind: "ground", blocks } },
    sections: [{ rows: ["rest", "wall"] }, { rows: ["rest"] }],
  });

function run(world: World, ticks: number): void {
  for (let i = 0; i < ticks; i++) world.step();
}

test("a hop moves one row and starts on the next tick", () => {
  const world = new World(level(1));
  world.hop("up");
  world.step();
  assert.ok(world.frog.row > 0);
  run(world, 30);
  assert.equal(world.frog.row, 1);
  assert.equal(world.frog.height, 0);
});

test("the frog hops after a dragging finger, and turns back at once at the wall", () => {
  const world = new World(level(1));
  world.drag(0.4);
  run(world, 30);
  assert.equal(world.frog.x, 0, "too little to mean anything yet");
  world.drag(1.8);
  run(world, 8);
  assert.ok(world.hopping && world.frog.height > 0.5);
  run(world, 60);
  assert.equal(world.frog.x, 2);
  world.drag(50);
  run(world, 60);
  assert.equal(world.frog.x, 3);
  world.drag(-1);
  run(world, 30);
  assert.equal(world.frog.x, 2);
});

test("blocks stop hops from every side but never kill", () => {
  const world = new World(blocked("###.###"));
  const hop = (dir: Dir): void => {
    world.hop(dir);
    run(world, 30);
  };
  hop("right");
  hop("up");
  assert.equal(world.frog.row, 0, "stopped in front of the block");
  hop("left");
  hop("up");
  assert.equal(world.frog.row, 1, "through the gap");
  hop("right");
  assert.equal(world.frog.x, 0, "stopped beside the block");
  assert.ok(world.alive);
});

test("coming off the sludge lands on a whole column, beside a block if need be", () => {
  const sludge = { kind: "sludge", movers: ["trunk"], gap: 0.4, speed: [1, 1] };
  const lanes = { rest: { kind: "ground" }, sludge, wall: { kind: "ground", blocks: ".#.#.#." } };
  let crossed = 0;
  for (let seed = 0; seed < 20; seed++) {
    const world = new World(parseLevel({ ...channel, seed, lanes, sections: [{ rows: ["rest", "sludge", "wall"] }] }));
    world.hop("up");
    run(world, 60);
    if (!world.alive) continue;
    world.hop("up");
    run(world, 30);
    if (world.frog.row !== 2) continue;
    assert.equal(Math.abs(world.frog.x) % 2, 1, "the odd columns are the open ones");
    crossed++;
  }
  assert.ok(crossed > 5, `crossed ${crossed} times`);
});

test("traffic keeps to the speed and the least gap of the level", () => {
  const road = { kind: "road", movers: ["sedan", "pickup"], gap: 4, speed: [2, 3] };
  const lanes = { rest: { kind: "ground" }, road };
  const world = new World(parseLevel({ ...channel, lanes, sections: [{ rows: ["rest", ["road", 3]] }] }));
  assert.equal(world.lane(4).kind, "ground", "three lanes in a row, then rest again");
  for (const lane of world.lanes.filter(({ kind }) => kind === "road")) {
    assert.ok(Math.abs(lane.speed) >= 2 && Math.abs(lane.speed) <= 3);
    for (const time of [0, 17.3, 400]) {
      const at = Array.from({ length: lane.movers }, (_, i) => moverX(lane, i, time)).sort((a, b) => a - b);
      at.push((at[0] as number) + lane.loop);
      for (let i = 1; i < at.length; i++) {
        const gap = (at[i] as number) - (at[i - 1] as number) - lane.length;
        assert.ok(gap > 4 - 1e-6, `gap of ${gap}`);
      }
    }
  }
});

test("a straight way through four lanes keeps opening, whenever the player arrives", () => {
  const road = { kind: "road", movers: ["sedan", "pickup", "cruiser"], speed: [1.5, 4] };
  const lanes = { rest: { kind: "ground" }, road };
  for (const difficulty of [0, 0.5, 1]) {
    for (let seed = 0; seed < 12; seed++) {
      const sections = [{ rows: [["rest", 2], ["road", 4], "rest"] }];
      const world = new World(parseLevel({ ...channel, seed, difficulty, rise: 1, lanes, sections }));
      const open = (start: number): boolean => {
        for (let row = 2; row < 6; row++) {
          const lane = world.lane(row);
          const enter = start + (row - 2) * 0.25;
          for (let time = enter; time < enter + 0.25; time += STEP) {
            for (let i = 0; i < lane.movers; i++) if (Math.abs(moverX(lane, i, time)) < lane.length / 2 + 0.3) return false;
          }
        }
        return true;
      };
      for (const arrive of [0, 61.7, 903.2]) {
        let wait = 0;
        while (!open(arrive + wait) && wait < 10) wait += 0.05;
        assert.ok(wait < 5, `difficulty ${difficulty}, seed ${seed}: waited ${wait.toFixed(1)} s`);
      }
    }
  }
});

test("levels start easy, get faster, and level off", () => {
  const road = { kind: "road", movers: ["sedan"], speed: [1, 4] };
  const lanes = { rest: { kind: "ground" }, road };
  const speedAt = (row: number, difficulty: number | string): number => {
    const sections = [{ repeat: row / 2, rows: ["rest", "rest"] }, { rows: ["road", "rest"] }];
    let sum = 0;
    for (let seed = 0; seed < 40; seed++) {
      const world = new World(parseLevel({ ...channel, length: 400, seed, start: 0, difficulty, lanes, sections: row ? sections : [{ rows: ["rest", "road"] }] }));
      for (let i = 0; i < row; i++) {
        world.hop("up");
        run(world, 20);
      }
      sum += Math.abs(world.lanes.filter((lane) => lane.kind === "road" && lane.row >= row).sort((a, b) => a.row - b.row)[0]?.speed ?? 0);
    }
    return sum / 40;
  };
  const [start, middle, far, further] = [0, 40, 200, 240].map((row) => speedAt(row, "normal")) as [number, number, number, number];
  assert.ok(start < 1.2 && start < middle && middle < far, [start, middle, far].join());
  assert.ok(Math.abs(further - far) < 0.1, "levelled off");
  assert.ok(speedAt(200, "easy") < far && far < speedAt(200, "hard"));
});

test("a chasm kills whoever lands in it, and a hop skips the rest of the dying", () => {
  const world = new World(blocked("___._.."));
  world.hop("up");
  run(world, 30);
  assert.ok(world.alive && world.frog.row === 1, "the open column is safe");
  world.hop("right");
  run(world, 30);
  assert.equal(world.killer, "chasm");
  world.hop("up");
  run(world, 10);
  assert.ok(!world.alive, "too soon to skip");
  run(world, 50);
  world.hop("up");
  run(world, 2);
  assert.ok(world.alive);
  assert.equal(world.deaths, 1);
  assert.equal(world.furthest, 0);
});

test("the river itself is safe to wait in, and a hop just ahead of a car is a close call", () => {
  const river = { kind: "river", movers: ["gator"], gap: 80, speed: [0.2, 0.2] };
  const road = { kind: "road", movers: ["sedan"], gap: 3, speed: [3, 3] };
  const build = (lane: object, seed: number) =>
    new World(parseLevel({ ...channel, seed, lanes: { rest: { kind: "ground" }, lane }, sections: [{ rows: ["rest", "lane"] }] }));
  const swimmer = build(river, 3);
  swimmer.hop("up");
  run(swimmer, 600);
  assert.ok(swimmer.alive && swimmer.frog.row === 1);

  let [calls, safe] = [0, 0];
  for (let seed = 0; seed < 60; seed++) {
    const world = build(road, seed);
    world.hop("up");
    for (let i = 0; i < 45 && world.alive; i++) {
      if (i === 20) world.hop("up");
      world.step();
      if (world.closeCall) calls++;
    }
    if (world.alive) safe++;
  }
  assert.ok(calls > 3 && calls < safe, `${calls} close calls in ${safe} crossings`);
});

test("mistakes in a level file are named", () => {
  const broken = (change: object) => () => parseLevel({ ...channel, ...change });
  assert.throws(broken({ sections: [{ rows: ["rest", "lava"] }] }), /No lane is called "lava"/);
  assert.throws(broken({ lanes: { rest: { kind: "ground", blocks: "##" } } }), /7 characters/);
  assert.throws(broken({ lanes: { rest: { kind: "ground", blocks: "#######" } } }), /at least one column open/);
  assert.throws(broken({ difficulty: "brutal" }), /easy, normal, hard/);
  assert.throws(broken({ sections: [{ rows: ["rest"] }, { rows: ["river"] }] }), /last section needs a ground row/);
  assert.throws(broken({ colour: "pink" }), /colour/);
  assert.throws(broken({ sections: [{ rows: ["rest", ["traffic", "3"]] }] }), /three in a row/);
});

test("quick hops straight ahead make a streak, and anything else ends it", () => {
  const open = () => new World(blocked("......."));
  const ahead = (world: World, hops: number, rest = 10) => {
    for (let i = 0; i < hops; i++) {
      world.hop("up");
      run(world, 17 + rest);
    }
  };
  const world = open();
  ahead(world, 6);
  assert.equal(world.streak, 6);
  world.hop("left");
  run(world, 20);
  assert.equal(world.streak, 0, "a side hop ends it");
  ahead(world, 4);
  assert.equal(world.streak, 4);
  world.hop("down");
  run(world, 20);
  assert.equal(world.streak, 0, "a hop back ends it");
  ahead(world, 1);
  assert.equal(world.streak, 0, "old ground does not count");
  ahead(world, 4);
  assert.equal(world.streak, 4);
  run(world, 60);
  assert.equal(world.streak, 0, "waiting ends it");
  ahead(world, 5, 60);
  assert.equal(world.streak, 0, "slow hops never start one");
});

test("a badge is earned once, also across visits", () => {
  const world = new World(blocked("......."));
  const badges = new Badges([]);
  const won: string[] = [];
  for (let i = 0; i < 12; i++) {
    world.hop("up");
    run(world, 20);
    won.push(...badges.check(world).map(({ id }) => id));
  }
  assert.deepEqual(won, ["streak-5", "streak-10"]);
  assert.deepEqual(new Badges(badges.earned).check(world), []);
});

test("one hop is buffered during a hop", () => {
  const world = new World(level(1));
  world.hop("up");
  run(world, 3);
  world.hop("right");
  run(world, 40);
  assert.equal(world.frog.row, 1);
  assert.ok(Math.abs(world.frog.x - 1) < 1e-9);
});

test("the frog stays on the board at the start", () => {
  const world = new World(level(1));
  for (const dir of ["down", ...Array<Dir>(8).fill("left")] as Dir[]) {
    world.hop(dir);
    run(world, 30);
  }
  assert.equal(world.frog.row, 0);
  assert.equal(world.frog.x, -HALF_COLUMNS);
  assert.ok(world.alive);
});

test("the killer is known, and the frog respawns at the start", () => {
  const killers = new Set<string>();
  for (let seed = 0; seed < 40; seed++) {
    // One level has the alligators, the other the cars.
    const world = new World(seed % 4 < 2 ? level(seed) : parseLevel({ ...elysian, seed }));
    for (let i = 0; i < 20_000 && world.alive; i++) {
      // Careful up to a road or river, then stay in it.
      if (world.lane(Math.round(world.frog.row)).kind !== (seed % 4 < 2 ? "road" : "river")) {
        if (seed % 2 || world.lane(world.furthest + 1).blocks) play(world);
        else world.hop("up");
      }
      world.step();
    }
    assert.equal(world.deaths, 1);
    killers.add(world.killer as string);
    run(world, 200);
    assert.ok(world.alive);
    assert.equal(world.frog.row, 0);
    assert.equal(world.lane(0).row, 0);
  }
  assert.ok(killers.has("gator"), [...killers].join());
  assert.ok(["sedan", "pickup", "cruiser"].some((car) => killers.has(car)), [...killers].join());
});

test("every level can be finished, and then nothing can hurt the frog", () => {
  for (const [index, file] of [elysian, channel].entries()) {
    let finished = 0;
    for (let seed = 0; seed < 10; seed++) {
      const world = new World(placeLevel({ ...file, seed }, index));
      for (let i = 0; i < 600 * 120 && !world.finished; i++) {
        play(world);
        world.step();
      }
      if (!world.finished) continue;
      finished++;
      const { result } = world;
      assert.equal(world.frog.row, file.length);
      assert.ok(result.seconds > file.length * 0.13 && result.longestStreak > 0);
      world.hop("down");
      run(world, 2000);
      assert.ok(world.alive && world.frog.row === file.length && world.finishedFor > 16);
      assert.deepEqual(world.result, result, "the result no longer changes");
    }
    assert.ok(finished >= 5, `${file.name}: ${finished} of 10 finished`);
  }
});

test("a score adds up and never goes below zero", () => {
  const good = tally({ seconds: 61.25, deaths: 1, closeCalls: 2, longestStreak: 8, length: 60 });
  assert.deepEqual(good.lines.map((line) => line.points), [1000, 220, 100, 400, -100]);
  assert.equal(good.total, 1620);
  assert.equal(good.lines[1]?.value, "1:01.2");
  assert.equal(tally({ seconds: 900, deaths: 50, closeCalls: 0, longestStreak: 1, length: 60 }).total, 0);
});

test("ten minutes of random play keeps the world valid and repeatable", () => {
  const dirs: Dir[] = ["up", "up", "up", "left", "right", "down"];
  const soak = (): World => {
    const world = new World(level(7));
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

test("every road has a mix of cars, and about one in eight is police", () => {
  const road = { kind: "road", movers: ["sedan", "pickup", "cruiser"], speed: [2, 3] };
  const counts = { sedan: 0, pickup: 0, cruiser: 0 } as Record<string, number>;
  let uniform = 0;
  let lanes = 0;
  for (let seed = 0; seed < 60; seed++) {
    const world = new World(parseLevel({ ...channel, seed, lanes: { rest: { kind: "ground" }, road }, sections: [{ rows: ["rest", ["road", 3]] }] }));
    for (const lane of world.lanes.filter(({ kind }) => kind === "road")) {
      const kinds = lane.kinds.slice(0, lane.movers);
      for (const kind of kinds) counts[kind] = (counts[kind] ?? 0) + 1;
      lanes++;
      if (new Set(kinds).size === 1) uniform++;
    }
  }
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const share = (counts["cruiser"] ?? 0) / total;
  assert.ok(share > 0.1 && share < 0.15, `${share}`);
  assert.ok(uniform / lanes < 0.2, `${uniform} of ${lanes} lanes are all the same`);
});

test("a diagonal hop goes ahead and aside at once, but not between two blocks or through a wall", () => {
  const land = (blocks: string, dir: Dir, from = 0): readonly [number, number] => {
    const world = new World(blocked(blocks));
    world.frog.x = from;
    world.hop(dir);
    run(world, 30);
    return [world.frog.x, world.frog.row];
  };
  assert.deepEqual(land(".......", "up-right"), [1, 1]);
  assert.deepEqual(land(".......", "up-left"), [-1, 1]);
  assert.deepEqual(land("...#...", "up-left"), [-1, 1], "around the corner of a block");
  assert.deepEqual(land("....#..", "up-right"), [0, 0]);
});

test("a diagonal hop back follows the same rules", () => {
  const back = (blocks: string, dir: Dir, from: number): readonly [number, number] => {
    const world = new World(blocked(blocks));
    Object.assign(world.frog, { x: from, row: 2 });
    world.furthest = 2;
    world.hop(dir);
    run(world, 30);
    return [world.frog.x, world.frog.row];
  };
  assert.deepEqual(back(".......", "down-left", 0), [-1, 1]);
  assert.deepEqual(back(".......", "down-right", 0), [1, 1]);
  assert.deepEqual(back("...#...", "down-right", 0), [1, 1], "around the corner of a block");
  assert.deepEqual(back("....#..", "down-right", 0), [0, 2]);
});

test("no diagonal hop in any level ends in an obstacle or squeezes between two", () => {
  let [hops, corners, refused] = [0, 0, 0];
  const pairs = new Map<string, [string, string]>();
  for (const { sections, lanes } of readLevels()) {
    const rows = sections.flatMap(({ repeat, rows }) => Array.from({ length: repeat }, () => rows).flat()).map((name) => {
      const lane = lanes[name];
      return lane?.kind === "ground" ? lane.blocks ?? "......." : null;
    });
    rows.forEach((from, i) => {
      const to = rows[i + 1];
      if (from && to) pairs.set(from + to, [from, to]);
    });
  }
  for (const [a, b] of pairs.values()) {
    const lane = (blocks: string): object => ({ kind: "ground", blocks });
    const level = parseLevel({ ...channel, lanes: { rest: { kind: "ground" }, a: lane(a), b: lane(b) }, sections: [{ rows: ["rest", "a", "b"] }, { rows: ["rest"] }] });
    for (let x = -3; x <= 3; x++) {
      for (const side of [-1, 1]) {
        const at = (blocks: string, column: number): boolean => blocks[column + 3] === "#" || Math.abs(column) > 3;
        if (a[x + 3] !== "." || at(b, x + side) && Math.abs(x + side) > 3) continue;
        const world = new World(level);
        Object.assign(world.frog, { x, row: 1 });
        world.furthest = 1;
        world.hop(side < 0 ? "up-left" : "up-right");
        run(world, 17);
        const [ahead, beside] = [at(b, x), at(a, x + side)];
        const moved = !at(b, x + side) && !(ahead && beside);
        assert.deepEqual([world.frog.x, world.frog.row], moved ? [x + side, 2] : [x, 1], `${a} then ${b}, from ${x}`);
        hops++;
        if (moved && (ahead || beside)) corners++;
        if (!moved) refused++;
      }
    }
  }
  assert.ok(pairs.size > 20 && hops > 100 && corners > 10 && refused > 10, `${pairs.size} pairs, ${hops} hops, ${corners} around a corner, ${refused} refused`);
});
