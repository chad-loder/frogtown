import type { Avenue } from "../src/core/avenue.ts";
import { BLAST_REACH, type Street } from "../src/core/street.ts";
import { COLUMNS, type Dir, HALF_COLUMNS, moverLength, moverX, STEP, World } from "../src/core/world.ts";
import type { Level } from "../src/levels/schema.ts";

/** How far from the end of a ride it wants to land. Planning and hopping have to agree, or it gets stuck halfway. */
const ON_RIDE = 0.3;

/** Whether hopping straight on from `landing`, carried along by each ride, always comes down on the next one. */
function rides(world: World, landing: number): boolean {
  let [x, time] = [world.frog.x, landing];
  for (let row = world.frog.row + 1; world.lane(row).kind === "sludge"; row++) {
    const lane = world.lane(row);
    let on = false;
    for (let i = 0; i < lane.movers; i++) on ||= Math.abs(moverX(lane, i, time) - x) < moverLength(lane, i) / 2 - ON_RIDE;
    if (!on) return false;
    // One tick on the ride, then the next hop.
    x += lane.speed * STEP;
    time += 17 * STEP;
  }
  return true;
}

/**
 * Plays by looking one hop ahead: goes up when the landing is safe, otherwise waits. `margin` is the room it wants to
 * whatever kills, and `misjudge` how many seconds its timing is off this time.
 */
export function play(world: World, margin = 1.5, misjudge = 0): void {
  const { frog } = world;
  if (!world.alive || world.hopping) return;
  if (world.street) return sneak(world, world.street, margin - 0.9, misjudge);
  if (world.avenue) return weave(world, world.avenue, margin, misjudge);
  const next = world.lane(frog.row + 1);
  if (next.blocks && world.lane(frog.row).kind !== "sludge") {
    const open = [...next.blocks].flatMap((c, i) => (c === "." ? [i - HALF_COLUMNS] : []));
    const to = open.reduce((a, b) => (Math.abs(a - frog.x) < Math.abs(b - frog.x) ? a : b));
    if (Math.abs(to - frog.x) > 0.1) return world.hop(to < frog.x ? "left" : "right");
  }
  // Lanes line up best in the middle, so it goes back there after a gap.
  if (!next.blocks && next.kind !== "ground" && world.lane(frog.row).kind === "ground" && !world.lane(frog.row).blocks && Math.abs(frog.x) > 0.5) {
    return world.hop(frog.x > 0 ? "left" : "right");
  }
  const landing = world.time + 17 * STEP + misjudge;
  const near = (room: number): boolean => {
    for (let i = 0; i < next.movers; i++) {
      if (Math.abs(moverX(next, i, landing) - frog.x) < moverLength(next, i) / 2 + room) return true;
    }
    return false;
  };
  // Nobody steps onto slime without a look at the whole way across.
  if (next.kind === "sludge" && world.lane(frog.row).kind !== "sludge" && !rides(world, landing)) return;
  if (next.kind === "ground" || (next.kind === "sludge" ? near(-ON_RIDE) : !near(margin))) world.hop("up");
}

/** Among cars that drive up and down it looks some hops ahead for the way that gets furthest without being hit. */
function weave(world: World, avenue: Avenue, margin: number, misjudge: number): void {
  const { frog } = world;
  const depth = margin > 1 ? 8 : 2;
  const room = margin > 1 ? 0.35 : 0;
  interface Way { x: number; row: number; first: Dir | null; cost: number }
  let ways: Way[] = [{ x: frog.x, row: frog.row, first: null, cost: 0 }];
  for (let hop = 1; hop <= depth; hop++) {
    const next = new Map<string, Way>();
    for (const way of ways) {
      for (const [dir, dx, dy] of [["up", 0, 1], [null, 0, 0], ["left", -1, 0], ["right", 1, 0], ["down", 0, -1]] as const) {
        const [x, row] = [way.x + dx, way.row + dy];
        if (Math.abs(x) > HALF_COLUMNS || row < Math.max(0, world.furthest - 2) || (world.level.meet !== undefined && row > world.level.length) || (world.lane(row).blocks[x + HALF_COLUMNS] ?? ".") !== ".") continue;
        // Halfway through the hop, at the end of it, and just before the next.
        const from = world.time + misjudge + (hop - 1) * 17 * STEP;
        const safe = [0.5, 1].every((t) => !avenue.hit(way.x + dx * t, way.row + dy * t, from + t * 17 * STEP, room));
        if (!safe) continue;
        const cost = way.cost + (dir ? 0.02 : 0);
        const key = `${x},${row}`;
        if (cost < (next.get(key)?.cost ?? Infinity)) next.set(key, { x, row, cost, first: hop === 1 ? dir : way.first });
      }
    }
    if (!next.size) break;
    ways = [...next.values()];
  }
  // How far it is from every place to a few rows on, around what stands in the way. Against the traffic costs more.
  const [bottom, top] = [Math.max(0, world.furthest - 3), frog.row + 24];
  const far = new Map<string, number>();
  for (let row = top; row >= bottom; row--) {
    const { blocks } = world.lane(Math.min(row, world.level.length));
    const open = [...Array(COLUMNS).keys()].map((i) => i - HALF_COLUMNS).filter((x) => (blocks[x + HALF_COLUMNS] ?? ".") === ".");
    const up = (x: number): number => (row === top ? 0 : (far.get(`${x},${row + 1}`) ?? 99)) + (x === -1 || x === -2 ? 3 : 1);
    for (const x of open) {
      // Along the row it can get to whatever nothing stands in front of.
      const there = open.filter((to) => open.filter((c) => (c - x) * (c - to) <= 0).length === Math.abs(to - x) + 1);
      far.set(`${x},${row}`, Math.min(...there.map((to) => up(to) + Math.abs(to - x))));
    }
  }
  // The sidewalks and the middle are good places to end up in.
  const score = ({ x, row, cost }: Way): number => {
    // Toward whoever waits at the end, in good time.
    const { length, meet } = world.level;
    const aside = meet !== undefined && row > length - 8 ? Math.abs(x - meet) * 0.8 : 0;
    return -(far.get(`${x},${row}`) ?? 99) - cost - aside - (x % 3 ? 0.6 : 0);
  };
  const { first } = ways.reduce((a, b) => (score(a) >= score(b) ? a : b));
  if (first) world.hop(first);
}

/** Hops that a careful and a clumsy player think ahead on a street. In lanes, both think of the next one only. */
const [CAREFUL, CLUMSY] = [5, 2];
const around = new WeakMap<object, { x: number; row: number }>();

/** On a street there is no lane to wait for. It weighs the five places it can be next by who is about to be there. */
function sneak(world: World, street: Street, margin: number, misjudge: number): void {
  const { frog } = world;
  const open = (x: number, row: number): boolean =>
    Math.abs(x) <= HALF_COLUMNS && row >= Math.max(0, world.furthestBack) && world.lane(row).blocks[x + HALF_COLUMNS] !== "#";
  /** Steps up the street from here, past whatever stands still. */
  const steps = (x: number, row: number): number => {
    let sideways = 0;
    for (let r = row; r < row + 5; r++) {
      const ways = [...Array(COLUMNS).keys()].map((i) => i - HALF_COLUMNS).filter((c) => open(c, r + 1));
      if (!ways.length) break;
      const to = ways.reduce((a, b) => (Math.abs(a - x) < Math.abs(b - x) ? a : b));
      sideways += Math.abs(to - x);
      x = to;
    }
    return sideways;
  };
  const line = street.lines.find((one) => one.rowAt(frog.x) > frog.row - 0.5);
  const ready = line && line.gap !== null && line.team.state === "out" && !line.team.hunting && line.team.phase !== "file" && line.team.phase !== "shut";
  // At the front of the crowd it waits for the police to open.
  if (line && !ready && street.edge !== null && frog.row === street.edge - 1) return;
  /** How good a place is to end up in. Lower is better. */
  const goal = (x: number, row: number): number => {
    let sum = -row + steps(x, row) * 0.25;
    if (!line) return sum;
    const before = line.rowAt(x) - row;
    const gap = line.gap ?? 0;
    const aside = ready ? Math.min(Math.abs(x - gap), Math.abs(x - gap - 1)) : 0;
    // In front of the opening first, and only then through it.
    if (ready) sum += aside && before < 3 ? (3 - before) * 6 + aside : aside * 0.3;
    else {
      if (before < 5) sum += (5 - before) * 3;
      // Nowhere is better than behind the front row until the police open.
      if (row >= street.front(world.furthest + 1) && line.rowAt(x) - street.front(world.furthest + 1) < 12) sum += 8;
    }
    return sum;
  };
  const bodies = street.bodies.filter((other) => other.active && Math.abs(other.row - frog.row) < 12).map((other) => {
    const before = around.get(other) ?? other;
    return { other, vx: other.x - before.x, vy: other.row - before.row };
  });
  /** How dangerous a place is after this many hops, if everybody goes on like this. */
  const danger = (x: number, row: number, hops: number): number => {
    if (row < street.front(world.furthest + 1) && row > street.front(world.furthest + 1) - 5) return 0;
    let sum = 0;
    for (const { other, vx, vy } of row === street.edge ? [] : bodies) {
      let [dx, dy] = [other.x + vx * hops + misjudge * 2 - x, other.row + vy * hops + misjudge * 2 - row];
      if (other.kind === "car") {
        // A car is long: only what sticks out past its ends counts.
        const [c, s] = [Math.cos(other.facing), Math.sin(other.facing)];
        const along = Math.max(-0.85, Math.min(0.85, dx * c + dy * s));
        [dx, dy] = [dx - along * c, dy - along * s];
      }
      const away = Math.hypot(dx, dy);
      const reach = 0.75 + margin * 0.5;
      if (away < reach) sum += 30;
      else if (away < reach + 0.7) sum += (reach + 0.7 - away) * 2;
    }
    for (const shot of street.shots) {
      if (!shot.active) continue;
      if (shot.kind === "canister") {
        if (Math.hypot(shot.toX - x, shot.toRow - row) < BLAST_REACH + 0.2) sum += 6;
        continue;
      }
      const [dx, dy] = [shot.toX - shot.fromX, shot.toRow - shot.fromRow];
      const length = Math.hypot(dx, dy) || 1;
      if (Math.abs((x - shot.fromX) * dy - (row - shot.fromRow) * dx) / length < 0.7 && row < shot.row + 0.5) sum += 6;
    }
    return sum;
  };

  // Back into the crowd with a pig at its heels, or when there is no way through. Else it would never leave.
  const hunted = !ready || bodies.some(({ other }) => Math.hypot(other.x - frog.x, other.row - frog.row) < 1.6);

  // The best way to every place it can reach in a few hops, and the first hop of that way.
  interface Way { x: number; row: number; cost: number; first: Dir | null }
  let ways: Way[] = [{ x: frog.x, row: frog.row, cost: 0, first: null }];
  for (let hops = 1; hops <= (margin > 0 ? CAREFUL : CLUMSY); hops++) {
    const next = new Map<string, Way>();
    for (const way of ways) {
      for (const [dir, dx, dy] of [[null, 0, 0], ["up", 0, 1], ["left", -1, 0], ["right", 1, 0], ["down", 0, -1]] as const) {
        const [x, row] = [way.x + dx, way.row + dy];
        if (dir && (!open(x, row) || (dir === "down" && street.friendAt(x, row) ? !hunted : hops === 1 ? street.taken(x, row) : street.friendAt(x, row)))) continue;
        const cost = way.cost + danger(x, row, hops) / hops + (dir ? 0.05 : 0);
        const key = `${x},${row}`;
        if (cost < (next.get(key)?.cost ?? Infinity)) next.set(key, { x, row, cost, first: hops === 1 ? dir : way.first });
      }
    }
    ways = [...next.values()];
  }
  for (const other of street.bodies) around.set(other, { x: other.x, row: other.row });
  if (!ways.length) return;
  const { first } = ways.reduce((a, b) => (a.cost + goal(a.x, a.row) <= b.cost + goal(b.x, b.row) ? a : b));
  if (first) world.hop(first);
}

/** A clumsy player that leaves little room and is up to a fifth of a second off. How it does says how hard a level is. */
export function measure(level: Level, runs = 60): { deathsPer100: number; seconds: number } {
  let [deaths, rows, ticks] = [0, 0, 0];
  let random = 1;
  for (let seed = 0; seed < runs; seed++) {
    const world = new World({ ...level, seed });
    for (let life = 0; life < 8 && !world.finished; life++) {
      let off = 0;
      let furthest = world.start;
      for (let i = 0; i < 180 * 120 && world.alive && !world.finished; i++) {
        // It looks again five times a second, and is wrong in another way each time.
        if (i % 24 === 0) {
          random = (Math.imul(random, 48271) >>> 0) % 0x7fffffff;
          off = (random / 0x7fffffff - 0.5) * 0.4;
          play(world, 0.5, off);
        }
        world.step();
        // Where the crowd carries it, nothing can happen, so those rows say nothing.
        if (!world.street?.safe) rows += Math.max(0, world.furthest - furthest);
        furthest = world.furthest;
        ticks++;
      }
      if (!world.alive) deaths++;
      while (!world.alive) world.step();
    }
  }
  return { deathsPer100: (deaths / rows) * 100, seconds: (ticks * STEP * 100) / rows };
}
