import assert from "node:assert/strict";
import { test } from "node:test";
import type { Street } from "../src/core/street.ts";
import { STEP, World } from "../src/core/world.ts";
import { readLevels } from "./files.ts";
import { play } from "./player.ts";

const levels = readLevels().filter(({ street }) => street);
const level = levels[0] as (typeof levels)[number];

/** A street and someone standing on it who cannot be caught. */
function watch(x: number, row: number, seconds: number, look: (street: Street, time: number) => void): void {
  const world = new World(level);
  const street = world.street as Street;
  for (let t = 0; t < seconds; t += STEP) {
    street.step({ x, row }, false, STEP);
    look(street, t);
  }
}

test("a clumsy player gets to the end of a street", () => {
  let finished = 0;
  for (let seed = 0; seed < 8; seed++) {
    const world = new World({ ...level, seed });
    for (let i = 0; i < 120 * 300 && !world.finished; i++) {
      if (i % 18 === 0) play(world, 1.2);
      world.step();
    }
    if (world.finished) finished++;
  }
  assert.ok(finished >= 5, `only ${finished} of 8`);
});

test("a street is the same every time", () => {
  const run = () => {
    const world = new World(level);
    for (let i = 0; i < 120 * 30; i++) {
      if (i % 18 === 0) play(world, 1.2);
      world.step();
    }
    const { bodies, friends } = world.street as Street;
    return JSON.stringify([world.frog, world.deaths, bodies, friends]);
  };
  assert.equal(run(), run());
});

test("a line opens away from the frog, then lets a team out", () => {
  let opened = 0;
  let out = 0;
  watch(-2, 16, 30, (street) => {
    const line = street.lines[0] as Street["lines"][number];
    if (line.gap !== null) {
      opened++;
      assert.ok(Math.abs(line.gap + 0.5 - -2) >= 1.5);
    }
    if (line.team.state === "out") out++;
  });
  assert.ok(opened && out);
});

/** Plays a frog that climbs to the front of the crowd and stays there. */
function camp(seconds: number, look: (street: Street, world: World) => void): World {
  const world = new World(level);
  const street = world.street as Street;
  for (let i = 0; i < 120 * seconds; i++) {
    if (i % 20 === 0 && street.edge !== null && world.frog.row < street.edge - 1) world.hop("up");
    world.step();
    look(street, world);
  }
  return world;
}
const columns = [-3, -2, -1, 0, 1, 2, 3];

test("a cordon shuts, but the umbrellas hold a way open along the crowd for a while", () => {
  let [held, shut] = [0, 0];
  camp(40, (street) => {
    const { team } = street.lines[0] as Street["lines"][number];
    const lane = (level.street?.crowds[0]?.to ?? 0) + 1;
    if (team.state !== "out") return;
    const open = columns.every((x) => !street.taken(x, lane));
    if (open && street.friends.some(({ strain }) => strain !== null)) held++;
    if (!open) shut++;
  });
  assert.ok(held > 120, `held for ${held} ticks`);
  assert.ok(shut > 30, `shut for ${shut} ticks`);
});

test("whoever stays behind the front row is safe, and gets nowhere", () => {
  const world = camp(120, () => undefined);
  assert.equal(world.deaths, 0);
  assert.equal(world.finished, false);
});

test("a chain never breaks on open ground, and keeps to one wall for each swing", () => {
  let decided: number | null = null;
  let swings = 0;
  camp(60, (street) => {
    const { team } = street.lines[0] as Street["lines"][number];
    if (team.state !== "out" || (team.phase !== "warn" && team.phase !== "sweep")) {
      decided = null;
      return;
    }
    const aim = team.aim.x;
    if (decided === null) swings++;
    assert.equal(aim, (decided ??= aim));
    team.members.slice(1).forEach((member, i) => {
      const before = team.members[i] as typeof member;
      assert.ok(Math.hypot(member.x - before.x, member.row - before.row) < 1.5);
    });
  });
  assert.ok(swings > 2);
});

test("a frog that gets out of the chain has it swing back, with the shields shut behind", () => {
  let [hunted, shut, last] = [0, 0, 0];
  const sides = new Set<number>();
  // It always stands on the side that the chain does not go for.
  const world = new World(level);
  const street = world.street as Street;
  for (let t = 0; t < 40; t += STEP) {
    const line = street.lines[0] as Street["lines"][number];
    const { team } = line;
    street.step({ x: team.phase === "file" || team.phase === "ready" ? 0 : -team.side * 3, row: 15.5 }, false, STEP);
    if (!team.hunting) {
      last = t;
      continue;
    }
    hunted++;
    sides.add(team.side);
    const door = line.gap ?? 0;
    if (t - last > 0.6 && line.shields.some(({ x, row }) => Math.hypot(x - door, row - line.rowAt(door)) < 0.2)) shut++;
  }
  assert.ok(hunted > 120 && shut > 60 && sides.size === 2, `${hunted} ${shut} ${sides.size}`);
});

test("being held is an arrest, brushing past is not", () => {
  const world = new World(level);
  const street = world.street as Street;
  const pig = street.bodies.find(({ kind }) => kind === "shield") as { x: number; row: number };
  const at = { x: pig.x, row: pig.row - 0.5 };
  const hold = (ticks: number) => {
    for (let i = 0; i < ticks; i++) street.step(at, false, STEP);
  };
  hold(15);
  assert.equal(street.touch(at), null);
  hold(60);
  assert.equal(street.touch(at), "arrest");
});

test("nothing is fired without a warning", () => {
  const aimed = new Map<object, number>();
  let fired = 0;
  watch(0, 17, 40, (street, time) => {
    for (const shot of street.shots) {
      if (!shot.active) aimed.delete(shot);
      else if (!aimed.has(shot)) aimed.set(shot, time);
    }
    if (street.touch({ x: 0, row: 17 }) !== "round") return;
    fired++;
    const hit = street.shots.some((shot) => time - (aimed.get(shot) ?? time) > 0.75);
    assert.ok(hit);
  });
  assert.ok(fired);
});

test("the crowd carries the frog, keeps it safe and never lets it push through", () => {
  const world = new World(level);
  const street = world.street as Street;
  let [parted, slipped, front] = [0, 0, 0];
  for (let i = 0; i < 120 * 40; i++) {
    const { x, row } = world.frog;
    const path = street.path;
    if (i % 20 === 0 && !world.hopping && row < street.front(99) && (street.friends[0]?.to ?? 0) < 20) {
      const before = world.frog.row;
      const friend = street.friendAt(x, row + 1);
      world.hop("up");
      world.step();
      if (friend && !street.carries) assert.equal(world.frog.row, before);
      if (!friend && !path) slipped++;
    } else world.step();
    if (path) parted++;
    const places = street.friends.map(({ column, to }) => `${column},${to}`);
    assert.equal(new Set(places).size, places.length);
    if (!world.hopping) assert.ok(!places.includes(`${world.frog.x},${world.frog.row}`), "a friend stands on the frog");
    if (street.safe) assert.ok(world.alive);
    front = Math.max(front, world.frog.row);
    if (!street.safe) break;
  }
  assert.ok(parted && front > 10, `row ${front}`);
  assert.ok(slipped < 4, `slipped through ${slipped} times`);
});

test("the crowd is bigger than any riot line", () => {
  const street = new World(level).street as Street;
  const ranks = street.lines.map(({ shields, gunners, team }) => shields.length + gunners.length + team.members.length);
  assert.ok(street.friends.length > 2 * ranks.reduce((sum, count) => sum + count, 0));
});

test("whoever starts again at a checkpoint has time to look around", () => {
  for (const { checkpoints } of levels) {
    for (const row of checkpoints) {
      const street = new World(level).street as Street;
      for (let attempt = 0; attempt < 12; attempt++) {
        for (const x of [-1, 0, 1]) {
          street.reset(row, attempt);
          for (let t = 0; t < 3; t += STEP) {
            street.step({ x, row }, false, STEP);
            assert.equal(street.touch({ x, row }), null, `row ${row}, column ${x}, after ${t.toFixed(1)} s`);
          }
        }
      }
    }
  }
});

test("the crowd opens for a frog that hops back into it, from any column", () => {
  for (const crowd of level.street?.crowds ?? []) {
    for (const [x, zigzag] of [-3, -2, -1, 0, 1, 2, 3].flatMap((x) => [[x, false], [x, true]] as const)) {
      const world = new World(level);
      const street = world.street as Street;
      // The frog waits beyond the crowd until the march has arrived, and the police are kept out of it.
      for (let i = 0; i < 120 * 40; i++) street.step({ x: 0, row: crowd.rows[0] + 2 }, false, STEP);
      for (const other of street.bodies) other.active = false;
      const away = 7;
      Object.assign(world.frog, { x, row: crowd.to + away });
      world.furthest = crowd.to + away;
      let hops = 0;
      for (let i = 0; i < 120 * 4 && !street.safe; i++) {
        for (const other of street.bodies) other.active = false;
        if (!world.hopping && world.alive) {
          // Straight back, or zigzag.
          world.hop(zigzag ? (hops % 2 ? "down-left" : "down-right") : "down");
          hops++;
        }
        world.step();
        const places = street.friends.map(({ column, to }) => `${column},${to}`);
        assert.equal(new Set(places).size, places.length);
      }
      assert.ok(street.safe, `from column ${x} it got to row ${world.frog.row}`);
      assert.ok(hops <= away + 1, `${hops} hops from column ${x} to row ${world.frog.row}, ${JSON.stringify(crowd)}`);
    }
  }
});

test("in the front row nobody is arrested, but anybody can be shot: that takes someone in front", () => {
  for (const { to } of level.street?.crowds ?? []) {
    const hits = [to, to - 1].map((row) => {
      const street = new World(level).street as Street;
      for (let i = 0; i < 120 * 40; i++) street.step({ x: 0, row: 1 + (to > 20 ? 35 : 0) }, false, STEP);
      let shot = 0;
      for (let i = 0; i < 120 * 60; i++) {
        street.step({ x: 0, row }, false, STEP);
        const by = street.touch({ x: 0, row });
        assert.ok(by === null || by === "round", `${by} in row ${row}`);
        if (by) shot++;
      }
      return shot;
    });
    assert.ok(hits[0], "the front row is never hit");
    assert.equal(hits[1], 0);
  }
});

test("the crowd closes behind a frog that has come back for cover", () => {
  const world = new World(level);
  const street = world.street as Street;
  for (let i = 0; i < 120 * 40; i++) street.step({ x: 0, row: 1 }, false, STEP);
  for (const x of [-3, 0, 3]) {
    Object.assign(world.frog, { x, row: 13 });
    world.furthest = 13;
    const still = (): void => {
      for (const other of street.bodies) other.active = false;
      world.step();
    };
    for (let hop = 0; hop < 2; hop++) {
      world.hop("down");
      for (let i = 0; i < 30; i++) still();
    }
    assert.equal(world.frog.row, 11);
    assert.ok(street.covered);
    assert.ok(street.friendAt(x, 12), `nobody stands between the frog in column ${x} and the police`);
  }
});

test("a chain goes home when its frog is back in the crowd", () => {
  let seen = 0;
  for (const x of [-3, -1, 0, 2, 3]) {
    const street = new World(level).street as Street;
    const line = street.lines[0];
    assert.ok(line);
    let [t, hunted] = [0, 0];
    for (; t < 60 && !hunted; t += STEP) {
      // Out in the open above the chain, until it swings back for the frog.
      street.step({ x, row: t < 8 ? 2 : 15.5 }, false, STEP);
      if (line.team.hunting) hunted = t;
    }
    if (!hunted) continue;
    seen++;
    for (t = 0; t < 6 && line.team.state === "out"; t += STEP) street.step({ x, row: 11 }, false, STEP);
    assert.ok(t < 3, `still out after ${t.toFixed(1)} s, from column ${x}`);
  }
  assert.ok(seen);
});

test("a diagonal hop slips past friends and through the riot line into a free place, and never onto anybody", () => {
  // Once the march has arrived it goes to the front, or the police would not open.
  const waiting = (tick: number): { x: number; row: number } => ({ x: 0, row: tick < 1200 ? 5 : 11 });
  for (const place of ["crowd", "line"] as const) {
    for (const dir of ["up-left", "up-right"] as const) {
      const side = dir === "up-left" ? -1 : 1;
      let [slipped, refused] = [0, 0];
      let world = new World(level);
      for (let i = 0; i < 120 * 90 && (slipped < 3 || refused < 3); i++) {
        const street = world.street as Street;
        const line = street.lines[0];
        assert.ok(line);
        street.step(waiting(i), false, STEP);
        if (i < 120 * 12 || i % 10) continue;
        const row = place === "crowd" ? 8 : Math.round(line.rowAt(0)) - 1;
        for (let x = -2; x <= 2; x++) {
          const free = !street.taken(x + side, row + 1);
          // Somebody stands right ahead, so only a diagonal hop gets past.
          if (street.taken(x, row) || !street.taken(x, row + 1) || (free ? slipped : refused) >= 3) continue;
          Object.assign(world.frog, { x, row, height: 0 });
          world.furthest = row;
          world.hop(dir);
          world.step();
          if (!world.alive) break;
          assert.equal(world.hopping, free, `${place}, ${dir} from column ${x}`);
          if (free) slipped++;
          else refused++;
          // The same street again, at another moment.
          world = new World(level);
          for (let again = 0; again <= i; again++) world.street?.step(waiting(again), false, STEP);
          break;
        }
      }
      assert.ok(slipped && refused, `${place}, ${dir}: slipped past ${slipped} times, refused ${refused} times`);
    }
  }
});

/** A frog that has just got through an opening of the first line, and hops on every so many seconds. */
function scramble(seed: number, every: number): { alive: boolean; closest: number; world: World; line: Street["lines"][number] } {
  const world = new World({ ...level, seed });
  const street = world.street as Street;
  const line = street.lines[0] as Street["lines"][number];
  for (let i = 0; i < 120 * 90 && !(line.gap !== null && line.team.phase === "sweep"); i++) street.step({ x: 0, row: 11 }, false, STEP);
  Object.assign(world.frog, { x: (line.gap as number) + (seed % 2), row: Math.round(line.rowAt(0)) + 1 });
  world.furthest = world.frog.row;
  street.grip = 0;
  let closest = Infinity;
  for (let i = 0; i < 120 * 5 && world.alive && world.frog.row < 26; i++) {
    if (i % Math.round(every * 120) === 0) world.hop("up");
    world.step();
    for (const { x, row } of line.gunners) closest = Math.min(closest, Math.hypot(x - world.frog.x, row - world.frog.row));
  }
  return { alive: world.alive, closest, world, line };
}

test("police run after a frog that got past them: who is quick gets away, who waits does not", () => {
  const seeds = [...Array(30).keys()];
  const away = (every: number): number => seeds.filter((seed) => scramble(seed, every).alive).length / seeds.length;
  assert.ok(away(0.25) > 0.9, "quick");
  assert.ok(away(0.8) < 0.2, "slow");
  assert.ok(seeds.every((seed) => scramble(seed, 0.45).closest < 1.3), "and it gets close");
});

test("police who ran after a frog go back to their line, and do not wait for it at the checkpoint", () => {
  const { world, line } = scramble(2, 0.25);
  assert.ok(world.alive);
  const street = world.street as Street;
  for (let i = 0; i < 120 * 10; i++) street.step({ x: 0, row: 31 }, false, STEP);
  assert.ok(!line.chasing);
  for (const { row } of line.gunners) assert.ok(row < line.rowAt(0) + 2.5, `${row}`);
});
