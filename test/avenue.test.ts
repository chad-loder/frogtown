import assert from "node:assert/strict";
import { test } from "node:test";
import { MOVERS } from "../src/core/movers.ts";
import { World } from "../src/core/world.ts";
import { readLevels } from "./files.ts";
import { play } from "./player.ts";

const levels = readLevels().filter(({ avenue }) => avenue.length);

test("a careful player gets across every avenue, and to whoever waits there", () => {
  for (const level of levels) {
    for (let seed = 0; seed < 8; seed++) {
      const world = new World({ ...level, seed });
      for (let i = 0; i < 120 * 120 && !world.finished; i++) {
        if (i % 6 === 0) play(world);
        world.step();
      }
      assert.ok(world.finished, `${level.name}, seed ${seed}: got to row ${world.furthest}`);
      if (level.meet !== undefined) assert.equal(world.frog.x, level.meet);
    }
  }
});

test("cars of one direction always fit into one lane, and they go both ways", () => {
  for (const level of levels) {
    const { avenue } = new World(level);
    assert.ok(avenue);
    for (const time of [0, 7.3, 91]) {
      for (const car of avenue.cars) {
        for (const other of avenue.cars) {
          if (other === car || other.speed !== car.speed) continue;
          const apart = Math.abs(avenue.rowOf(car, time) - avenue.rowOf(other, time));
          assert.ok(apart > (MOVERS[car.kind] + MOVERS[other.kind]) / 2 + 1);
        }
      }
    }
    assert.ok(avenue.cars.some(({ speed }) => speed > 0) && avenue.cars.some(({ speed }) => speed < 0));
  }
});

test("a car from behind honks before it hits", () => {
  for (const level of levels) {
    const world = new World(level);
    let honked = false;
    // Nobody is beside it or about to be when it steps out.
    while (world.avenue?.hit(1, 0, world.time, 5)) world.step();
    world.hop("right");
    for (let i = 0; i < 120 * 30 && world.alive; i++) {
      world.step();
      honked ||= world.honked;
    }
    assert.ok(!world.alive && honked);
  }
});

test("no car ever drives into a hole or off its side of the road", () => {
  for (const level of levels) {
    const world = new World(level);
    const rows = level.sections.flatMap(({ repeat, rows }) => Array.from({ length: repeat }, () => rows).flat()).map((name) => level.lanes[name]);
    const closed = (column: number, row: number): boolean => {
      const lane = rows[row];
      return lane?.kind === "ground" && "#_".includes(lane.blocks?.[column + 3] ?? ".");
    };
    for (const car of world.avenue?.cars ?? []) {
      for (let row = 0; row < level.length; row += 0.1) {
        const x = world.avenue?.xAt(car, row) ?? 0;
        assert.equal(Math.sign(x), Math.sign(car.column));
        for (let part = -MOVERS[car.kind] / 2; part <= MOVERS[car.kind] / 2; part += 0.25) {
          for (const column of [-2, -1, 1, 2]) {
            const inside = Math.abs(x - column) < 0.9 && closed(column, Math.round(row + part));
            assert.ok(!inside, `${level.name}: a ${car.kind} is in column ${column} at row ${Math.round(row + part)}`);
          }
        }
      }
    }
  }
});

test("hiding behind a car and hopping on does not get anybody across", () => {
  for (const level of levels) {
    let across = 0;
    for (let seed = 0; seed < 20; seed++) {
      const world = new World({ ...level, seed });
      // Waits beside the lane, gets in behind a car, and from then on only hops ahead when there is room.
      let behind = false;
      for (let i = 0; i < 120 * 90 && world.alive && world.furthest < level.length; i++) {
        const { frog, avenue, time } = world;
        if (avenue && !world.hopping && i % 4 === 0) {
          const free = (x: number, row: number, room: number): boolean => !avenue.hit(x, row, time + 0.07, room) && !avenue.hit(x, row, time + 0.15, room);
          if (!behind && free(1, frog.row, 1) && avenue.hit(1, frog.row + 2, time, 0.5)) {
            world.hop("right");
            behind = true;
          } else if (behind && free(frog.x, frog.row + 1, 0.2)) world.hop("up");
        }
        world.step();
      }
      if (world.furthest >= level.length) across++;
    }
    assert.ok(across <= 1, `${level.name}: ${across} of 20 got across`);
  }
});

const rowsOf = (level: (typeof levels)[number]): string[] =>
  level.sections.flatMap(({ repeat, rows }) => Array.from({ length: repeat }, () => rows).flat()).map((name) => {
    const lane = level.lanes[name];
    return (lane?.kind === "ground" && lane.blocks) || ".......";
  });

test("nobody can camp beside a hole", () => {
  for (const level of levels) {
    const { avenue } = new World(level);
    const rows = rowsOf(level);
    rows.slice(0, level.length).forEach((blocks, row) => {
      for (const x of [-2, -1, 1, 2]) {
        if (blocks[x + 3] !== "." || (rows[row - 1]?.[x + 3] !== "_" && rows[row + 1]?.[x + 3] !== "_")) continue;
        let free = 0;
        for (let time = 0; time < 90; time += 0.05) {
          free = avenue?.hit(x, row, time) ? 0 : free + 0.05;
          assert.ok(free < 12, `${level.name}: safe in column ${x} of row ${row}`);
        }
      }
    });
  }
});

test("there is no way across the bridge without going into oncoming traffic", () => {
  for (const level of levels) {
    const rows = rowsOf(level);
    const oncoming = new Set(level.avenue.filter(({ speed }) => speed < 0).flatMap(({ columns }) => columns));
    const open = (x: number, row: number): boolean => rows[row]?.[x + 3] === "." && !oncoming.has(x);
    const reached = new Set(["0,0"]);
    for (const spot of reached) {
      const [x, row] = spot.split(",").map(Number) as [number, number];
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1]] as const) if (open(x + dx, row + dy)) reached.add(`${x + dx},${row + dy}`);
    }
    const furthest = Math.max(...[...reached].map((spot) => Number(spot.split(",")[1])));
    assert.ok(furthest < level.length / 2, `${level.name}: got to row ${furthest}`);
  }
});
