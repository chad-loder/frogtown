/**
 * Game rules only: no DOM, no rendering, no wall clock. The same level and the same input give the same run.
 *
 * Columns run left to right with 0 in the middle; rows grow in the direction of travel. One hop is one row or one
 * column; only what floats on sludge carries the frog to places in between.
 */
import type { LaneSpec, Level } from "../levels/schema.ts";
import { Avenue } from "./avenue.ts";
import { CARS, CRUISER_SHARE, type Mover, MOVERS, type Prop } from "./movers.ts";
import type { Result } from "./score.ts";
import { Street } from "./street.ts";

export const STEP = 1 / 120;
export const HALF_COLUMNS = 3;
export const COLUMNS = 2 * HALF_COLUMNS + 1;
/** How far from the middle the frog can hop on sludge. */
const EDGE = 3.4;
/** A lane's movers go round a loop at least this long, so they leave and come back out of sight, inside the walls. */
const MIN_LOOP = 16;
export const MAX_MOVERS = 8;
/** Lanes kept alive: a ring buffer of rows around the furthest row reached. */
export const ROWS_BEHIND = 12;
export const ROWS = 44;

/** Beyond the finish there is only open ground. */
const PLAZA: LaneSpec = { kind: "ground", prop: "barrier" };

/** How long a person takes per row when hopping on without a stop. */
const SECONDS_PER_ROW = 0.25;
/** How long a way through stays open at least, in seconds: 1.4 at difficulty 0, 0.2 at 1. */
const openSeconds = (difficulty: number): number => 1.4 * (0.2 / 1.4) ** difficulty;

/** The least open slime between one ride and the next, in columns, at difficulty 0 and at 1. */
const RIDE_GAP = [2.2, 4] as const;

const HOP_TICKS = 16;
/** A streak goes on as long as the next hop starts this soon after landing. */
const QUICK_TICKS = 42;
/** Hops in a streak before the player sees it, and where it looks as hot as it gets. */
export const SHOWN_FROM = 3;
const HOTTEST = 16;
/** 0 for a streak that just shows, 1 for a long one. */
export const heat = (streak: number): number => Math.max(0, Math.min(1, (streak - SHOWN_FROM) / (HOTTEST - SHOWN_FROM)));
/** Long enough to watch the death. After the shorter time, a hop skips the rest. */
const RESPAWN_TICKS = 180;
const SKIP_TICKS = 55;
const MAX_RETREAT = 4;
const FROG_HALF = 0.3;
/** Where the current has carried the frog into the wall. */
const CARRIED_OFF = 3.8;

export type Dir = "up" | "down" | "left" | "right" | "up-left" | "up-right" | "down-left" | "down-right";
/** Columns and rows of one hop. */
const WAYS: Record<Dir, readonly [number, number]> = {
  up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0], "up-left": [-1, 1], "up-right": [1, 1], "down-left": [-1, -1], "down-right": [1, -1],
};
/**
 * Ground is safe. On road, rail and river everything that moves kills; the river itself does not, because frogs swim.
 * Sludge is toxic, so it kills unless the frog rides on something.
 */
export type LaneKind = "ground" | "road" | "rail" | "river" | "sludge";

export interface Lane {
  row: number;
  kind: LaneKind;
  /** Columns per second, negative to the left. */
  speed: number;
  movers: number;
  /** What each mover is. */
  kinds: Mover[];
  /** The longest there can be in this lane. `moverLength` is that of one. */
  length: number;
  /** Where each mover is at time 0, and how long the loop is. */
  starts: number[];
  loop: number;
  /** One character per column, # where something blocks the way, _ over a chasm and = over a torn joint. Empty when all is open. */
  blocks: string;
  prop: Prop;
}

/** What killed the frog. */
export type Killer = Mover | "sludge" | "chasm" | "arrest" | "round";

export interface Frog {
  x: number;
  row: number;
  height: number;
  facing: Dir;
  /** State one tick ago, for the renderer to interpolate from. */
  prevX: number;
  prevRow: number;
  prevHeight: number;
}

/** A number in [0, 1) that depends only on its inputs, so any row can be generated on its own. */
function hash(seed: number, row: number, salt: number): number {
  let h = Math.imul(seed ^ Math.imul(row, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
const mod = (value: number, by: number): number => ((value % by) + by) % by;

/** Rows without a rest between them, from `first`, and how hard they are from 0 to 1. */
interface Run {
  first: number;
  specs: (LaneSpec & { kind: Exclude<LaneKind, "ground"> })[];
  difficulty: number;
}

/** Every car on a road is its own, and few are police. Everywhere else a lane has one kind of thing in it. */
function moverOf(spec: Run["specs"][number], seed: number, row: number, index: number): Mover {
  const salt = spec.kind === "road" ? 20 + index : 3;
  const civil = spec.movers.filter((mover) => mover !== "cruiser");
  if (spec.kind === "road" && civil.length < spec.movers.length && civil.length) {
    if (hash(seed, row, salt + 40) < CRUISER_SHARE) return "cruiser";
    return civil[Math.floor(hash(seed, row, salt) * civil.length)] as Mover;
  }
  return spec.movers[Math.floor(hash(seed, row, salt) * spec.movers.length)] as Mover;
}

/** How much room to leave for what can be in a lane. */
const longest = (spec: Run["specs"][number], seed: number, row: number): number =>
  spec.kind === "road" ? Math.max(...spec.movers.map((mover) => MOVERS[mover])) : MOVERS[moverOf(spec, seed, row, 0)];

/** Harder means faster. Lanes differ a little, but never leave the range in the level file. */
function speedOf(spec: Run["specs"][number], seed: number, row: number, difficulty: number): number {
  const [easiest, hardest] = spec.speed;
  const speed = mix(easiest, hardest, difficulty) * mix(0.85, 1.15, hash(seed, row, 1));
  return Math.max(easiest, Math.min(hardest, speed));
}

function fillGround(lane: Lane, spec: LaneSpec & { kind: "ground" }, row: number): void {
  lane.row = row;
  lane.kind = "ground";
  lane.movers = lane.speed = lane.length = 0;
  lane.blocks = spec.blocks ?? "";
  lane.prop = spec.prop;
}

/**
 * All lanes of a run share one schedule: in every lane something passes the middle column at the same moments, only a
 * little later in each next row. So when a way opens it opens through the whole run, and it opens again and again for as
 * long as the player waits. Lanes that each kept their own time would almost never line up.
 */
function fillMoving(lane: Lane, run: Run, seed: number, row: number): void {
  const { first, specs, difficulty } = run;
  /** Seconds between one mover and the next, enough for the slowest or longest of the run. */
  let slot = 0;
  let shortest = 0;
  specs.forEach((spec, i) => {
    const length = longest(spec, seed, first + i);
    const speed = speedOf(spec, seed, first + i, difficulty);
    if (spec.gap !== undefined) slot = Math.max(slot, (length + spec.gap) / speed);
    if (spec.kind === "sludge") slot = Math.max(slot, (length + mix(...RIDE_GAP, difficulty)) / speed);
    else slot = Math.max(slot, (length + 2 * FROG_HALF) / speed + SECONDS_PER_ROW + openSeconds(difficulty));
    shortest = Math.max(shortest, Math.max(MIN_LOOP, length + MIN_LOOP) / speed);
  });

  const spec = specs[row - first] as Run["specs"][number];
  lane.row = row;
  lane.kind = spec.kind;
  lane.blocks = "";
  lane.length = longest(spec, seed, row);
  const speed = speedOf(spec, seed, row, difficulty);
  const toRight = spec.kind === "river" ? row % 2 === 0 : goesRight(run, seed, row);
  lane.speed = toRight ? speed : -speed;

  let period = 0;
  lane.movers = 0;
  while (lane.movers < MAX_MOVERS && period < shortest) {
    const own = slot * (1 + 0.5 * hash(seed, first, 10 + lane.movers));
    // What kills passes at the start of its slot, and what carries in the middle of it.
    lane.kinds[lane.movers] = moverOf(spec, seed, row, lane.movers);
    lane.starts[lane.movers++] = period + (spec.kind === "sludge" ? own / 2 : 0);
    period += own;
  }
  lane.loop = speed * period;
  const delay = hash(seed, first, 2) * period + (row - first) * SECONDS_PER_ROW;
  for (let i = 0; i < lane.movers; i++) {
    lane.starts[i] = mod(lane.loop / 2 - lane.speed * ((lane.starts[i] as number) + delay), lane.loop);
  }
}

/** How many lanes go against the one before them, where a level is easiest and where it is hardest. */
const AGAINST = [0.2, 0.6] as const;

/**
 * Lanes that flow the same way line up everywhere, opposite ones only at the middle column. So the harder it gets, the
 * more of them turn around. Alligators always take turns: they are slow, and the frog can wait in the river.
 */
function goesRight({ first, difficulty }: Run, seed: number, row: number): boolean {
  let right = hash(seed, first, 5) < 0.5;
  for (let next = first + 1; next <= row; next++) if (hash(seed, next, 6) < mix(...AGAINST, difficulty)) right = !right;
  return right;
}

/** Centre of a lane's mover at a given time. A function of time, so it can be drawn between ticks exactly. */
export function moverX(lane: Lane, index: number, time: number): number {
  const x = ((lane.starts[index] as number) + lane.speed * time) % lane.loop;
  return (x < 0 ? x + lane.loop : x) - lane.loop / 2;
}

export const moverLength = (lane: Lane, index: number): number => MOVERS[lane.kinds[index] as Mover];

/** Seconds until a lane's next mover reaches the board, and 0 while one is on it. */
export function arrival(lane: Lane, time: number): number {
  let soonest = Infinity;
  for (let i = 0; i < lane.movers; i++) {
    const ahead = Math.sign(lane.speed) * moverX(lane, i, time);
    const edge = HALF_COLUMNS + 1;
    if (ahead - lane.length / 2 > edge) continue;
    soonest = Math.min(soonest, Math.max(0, -edge - ahead - lane.length / 2) / Math.abs(lane.speed));
  }
  return soonest;
}

/** What deadly thing is about to reach `x`, or has only just left it. */
function narrowlyMisses(lane: Lane, x: number, time: number, coming: boolean): Mover | null {
  if (lane.kind === "ground" || lane.kind === "sludge") return null;
  const near = coming ? Math.max(0.6, Math.abs(lane.speed) * 0.25) : Math.max(0.3, Math.abs(lane.speed) * 0.12);
  for (let i = 0; i < lane.movers; i++) {
    const away = x - moverX(lane, i, time);
    if (Math.abs(away) - moverLength(lane, i) / 2 - FROG_HALF < near && away * lane.speed > 0 === coming) return lane.kinds[i] as Mover;
  }
  return null;
}

/** The index of the mover that is no more than `margin` away from `x`, or -1. */
function moverAt(lane: Lane, x: number, time: number, margin: number): number {
  for (let i = 0; i < lane.movers; i++) {
    if (Math.abs(moverX(lane, i, time) - x) < moverLength(lane, i) / 2 + margin) return i;
  }
  return -1;
}

const blocked = (lane: Lane, column: number): boolean => lane.blocks[column + HALF_COLUMNS] === "#";

export class World {
  readonly level: Level;
  readonly lanes: Lane[] = [];
  /** Friends and police, on levels that have them. */
  readonly street: Street | null;
  /** Cars that drive up and down, on levels that have them. */
  readonly avenue: Avenue | null;
  /** A car behind the frog honked during this tick. */
  honked = false;
  readonly frog: Frog = { x: 0, row: 0, height: 0, facing: "up", prevX: 0, prevRow: 0, prevHeight: 0 };
  tick = 0;
  alive = true;
  deaths = 0;
  killer: Killer | null = null;
  /** Which of its lane's movers the killer is, if it is one. */
  killerIndex = 0;
  /** What nearly got the frog during this tick. */
  closeCall: Mover | null = null;
  /** Where the next life begins: the last checkpoint. */
  start = 0;
  /** Furthest row of this life. */
  furthest = 0;
  /** Quick hops in a row, all straight ahead and onto new ground. */
  streak = 0;
  longestStreak = 0;
  /** Near misses in this life. */
  closeCalls = 0;
  /** The frog has reached the last row, and stays there. */
  finished = false;

  /** Every row up to the last section, and the last section, which repeats until the finish. */
  readonly #opening: LaneSpec[];
  readonly #ending: LaneSpec[];
  #queued: Dir | null = null;
  /** Columns between the frog and the finger that drags it. */
  #pull = 0;
  #hopTick = 0;
  #fromX = 0;
  #fromRow = 0;
  #toX = 0;
  #toRow = 0;
  #deadTicks = 0;
  #restTicks = 0;
  /** When the first hop started and the last one landed. */
  #startTick = 0;
  #finishTick = 0;

  constructor(level: Level) {
    this.level = level;
    const sections = level.sections.map(({ repeat, rows }) =>
      Array.from({ length: repeat }, () => rows.map((name) => level.lanes[name] as LaneSpec)).flat(),
    );
    this.#ending = sections.pop() as LaneSpec[];
    this.#opening = sections.flat();
    for (let i = 0; i < ROWS; i++) {
      this.lanes.push({
        row: 0, kind: "ground", speed: 0, movers: 0, kinds: [], length: 0, blocks: "", prop: "barrier", loop: 1,
        starts: Array<number>(MAX_MOVERS).fill(0),
      });
    }
    this.street = level.street
      ? new Street(level, (column, row) => {
          const spec = this.#spec(row);
          return spec.kind === "ground" && spec.blocks?.[column + HALF_COLUMNS] === "#";
        })
      : null;
    this.avenue = level.avenue.length
      ? new Avenue(level, hash, (column, i) => {
          const spec = { kind: "road", movers: Object.keys(CARS) as Mover[], speed: [1, 1] } as LaneSpec & { kind: "road" };
          return moverOf(spec, level.seed, column + 50, i);
        }, (column, row) => {
          const spec = this.#spec(row);
          return spec.kind === "ground" && "#_".includes(spec.blocks?.[column + HALF_COLUMNS] ?? ".");
        })
      : null;
    this.#respawn();
  }

  get time(): number {
    return this.tick * STEP;
  }

  /** Seconds since the frog died. */
  get deadFor(): number {
    return this.alive ? 0 : (RESPAWN_TICKS - this.#deadTicks) * STEP;
  }

  /** Seconds since the finish. */
  get finishedFor(): number {
    return this.finished ? (this.tick - this.#finishTick) * STEP : 0;
  }

  get result(): Result {
    const end = this.finished ? this.#finishTick : this.tick;
    return {
      seconds: this.#startTick ? (end - this.#startTick) * STEP : 0,
      deaths: this.deaths,
      closeCalls: this.closeCalls,
      longestStreak: this.longestStreak,
      length: this.level.length,
    };
  }

  get hopping(): boolean {
    return this.#hopTick > 0;
  }

  lane(row: number): Lane {
    return this.lanes[((row % ROWS) + ROWS) % ROWS] as Lane;
  }

  /** Ask for a hop. One asked for during a hop waits for the landing; a newer one replaces it. */
  hop(dir: Dir): void {
    if (!this.alive) {
      if (this.#deadTicks < RESPAWN_TICKS - SKIP_TICKS) this.#deadTicks = 1;
      return;
    }
    this.#queued = dir;
    this.#pull = 0;
  }

  /** A finger moved sideways by this much. The frog follows in hops, one after the other, until it has caught up. */
  drag(columns: number): void {
    if (!this.alive || this.finished) return;
    // A finger beyond the edge counts as on it, so dragging back responds at once.
    const x = this.hopping ? this.#toX : this.frog.x;
    this.#pull = Math.max(-HALF_COLUMNS - x, Math.min(HALF_COLUMNS - x, this.#pull + columns));
  }

  step(): void {
    this.tick++;
    const frog = this.frog;
    frog.prevX = frog.x;
    frog.prevRow = frog.row;
    frog.prevHeight = frog.height;
    this.closeCall = null;
    this.honked = false;

    if (!this.alive) {
      if (--this.#deadTicks === 0) this.#respawn();
      return;
    }
    if (this.finished) return;
    this.street?.step(frog, this.hopping, STEP);
    if (this.street?.carries) this.#startHop(frog.x, frog.row + 1);
    if (!this.hopping) this.#startNextHop();
    if (!this.hopping && ++this.#restTicks > QUICK_TICKS) this.streak = 0;
    if (this.hopping) this.#moveHop();
    else if (this.lane(frog.row).kind === "sludge") frog.x += this.lane(frog.row).speed * STEP;
    this.#checkDeath();
    if (this.alive) this.#checkCloseCall();
    if (this.alive && this.avenue) this.honked = this.avenue.honks(frog.x, frog.row, this.time);
  }

  #startNextHop(): void {
    let dir = this.#queued;
    this.#queued = null;
    // Half a column of drag is enough to mean the next one.
    if (!dir && Math.abs(this.#pull) >= 0.5) {
      dir = this.#pull < 0 ? "left" : "right";
      this.#pull -= Math.sign(this.#pull);
    }
    if (!dir) return;
    const { x, row } = this.frog;
    this.frog.facing = dir;
    const [across, ahead] = WAYS[dir];
    const toRow = row + ahead;
    const toX = this.#landing(toRow, x + across);
    if (toX === null || toRow < 0 || toRow < this.furthestBack || (this.level.meet !== undefined && toRow > this.level.length) || (toRow === row && toX === x)) {
      this.#pull = 0;
      return;
    }
    const fits = !across || !ahead || this.#fitsThrough(x, row, across, ahead);
    // Friends let it back in, but nobody lets it push ahead.
    if (fits && ahead < 0) this.street?.letIn(toX, toRow);
    if (!fits || this.street?.taken(toX, toRow)) {
      this.#pull = 0;
      return;
    }
    this.#startHop(toX, toRow);
    if (ahead <= 0) this.streak = 0;
  }

  #startHop(toX: number, toRow: number): void {
    this.#fromX = this.frog.x;
    this.#fromRow = this.frog.row;
    this.#toX = toX;
    this.#toRow = toRow;
    this.#hopTick = 1;
    this.#startTick ||= this.tick;
  }

  /** A diagonal hop needs room on at least one side of the corner it cuts. It slips past people, but not between two walls. */
  #fitsThrough(x: number, row: number, across: number, ahead: number): boolean {
    const free = (column: number, at: number): boolean => Math.abs(column) <= HALF_COLUMNS && !blocked(this.lane(at), column);
    const column = Math.round(x);
    if (ahead > 0 && this.street?.sealed(row + 1)) return false;
    return free(column, row + ahead) || free(column + across, row);
  }

  /** The last row the frog can go back to. */
  get furthestBack(): number {
    return Math.min(this.furthest - MAX_RETREAT, this.street?.retreat(this.furthest) ?? Infinity);
  }

  /** Where a hop aimed at `x` comes down in a row, or null if something blocks the way. */
  #landing(row: number, x: number): number | null {
    const lane = this.lane(row);
    if (lane.kind === "sludge") {
      // The current may already have carried the frog past the edge.
      const edge = Math.max(EDGE, Math.abs(this.frog.x));
      return Math.max(-edge, Math.min(edge, x));
    }
    const inside = (column: number): number => Math.max(-HALF_COLUMNS, Math.min(HALF_COLUMNS, column));
    const nearest = inside(Math.round(x));
    // Coming off the sludge between two columns, either will do.
    const other = inside(nearest + Math.sign(x - nearest));
    return [nearest, other].find((column) => !blocked(lane, column)) ?? null;
  }

  #moveHop(): void {
    const frog = this.frog;
    // A sideways hop on sludge moves along with what floats there.
    const lane = this.lane(this.#toRow);
    if (this.#toRow === this.#fromRow && lane.kind === "sludge") {
      this.#fromX += lane.speed * STEP;
      this.#toX += lane.speed * STEP;
    }
    const t = this.#hopTick / HOP_TICKS;
    if (this.#hopTick++ < HOP_TICKS) {
      frog.x = this.#fromX + (this.#toX - this.#fromX) * t;
      frog.row = this.#fromRow + (this.#toRow - this.#fromRow) * t;
      frog.height = 4 * t * (1 - t);
      return;
    }
    this.#hopTick = this.#restTicks = 0;
    if (this.#toRow !== this.#fromRow) this.street?.closeUp(this.#fromX, this.#fromRow, this.#toRow < this.#fromRow);
    frog.x = this.#toX;
    frog.row = this.#toRow;
    frog.height = 0;
    if (frog.row > this.furthest) {
      this.furthest = frog.row;
      if (this.level.checkpoints.includes(frog.row)) this.start = frog.row;
      this.longestStreak = Math.max(this.longestStreak, ++this.streak);
      this.#fillLanes();
    } else {
      this.streak = 0;
    }
    const { length, meet = frog.x } = this.level;
    if (frog.row >= length && frog.x === meet) {
      this.finished = true;
      this.#finishTick = this.tick;
    }
  }

  #checkDeath(): void {
    const frog = this.frog;
    const lane = this.lane(Math.round(frog.row));
    const deadly = lane.kind !== "ground" && lane.kind !== "sludge";
    const hitBy = deadly ? moverAt(lane, frog.x, this.time, FROG_HALF) : -1;
    const sank =
      lane.kind === "sludge" && !this.hopping && moverAt(lane, frog.x, this.time, 0) < 0;
    const under = lane.blocks[Math.round(frog.x) + HALF_COLUMNS];
    const fell = !this.hopping && (under === "_" || under === "=");
    const carriedOff = Math.abs(frog.x) > CARRIED_OFF;
    const caught = this.street?.touch(frog) ?? this.avenue?.hit(frog.x, frog.row, this.time)?.kind ?? null;
    if (hitBy < 0 && !sank && !fell && !carriedOff && !caught) return;
    this.alive = false;
    this.streak = 0;
    this.killer = caught ? caught : hitBy >= 0 ? (lane.kinds[hitBy] as Mover) : fell ? "chasm" : "sludge";
    this.killerIndex = Math.max(0, hitBy);
    this.deaths++;
    this.#deadTicks = RESPAWN_TICKS;
    this.#queued = null;
    this.#hopTick = this.#pull = 0;
  }

  /** Looks at the lane the frog leaves and the one it enters, at the moment it crosses the line. */
  #checkCloseCall(): void {
    const { frog } = this;
    if (this.avenue) {
      // Out of a column just before a car gets there, or into it right behind one.
      const [left, entered] = [Math.round(frog.prevX), Math.round(frog.x)];
      if (left === entered) return;
      const car = this.avenue.hit(left, frog.row, this.time, 0.9) ?? this.avenue.hit(entered, frog.row, this.time, 0.5);
      if (car) this.closeCall = car.kind;
      if (car) this.closeCalls++;
      return;
    }
    const [from, to] = [Math.round(frog.prevRow), Math.round(frog.row)];
    if (from === to) return;
    this.closeCall = narrowlyMisses(this.lane(from), frog.x, this.time, true) ?? narrowlyMisses(this.lane(to), frog.x, this.time, false);
    if (this.closeCall) this.closeCalls++;
  }

  #respawn(): void {
    const row = this.start;
    Object.assign(this.frog, { x: 0, row, height: 0, facing: "up", prevX: 0, prevRow: row, prevHeight: 0 });
    this.alive = true;
    this.killer = null;
    this.furthest = row;
    this.closeCalls = 0;
    this.street?.reset(row, this.deaths);
    this.#fillLanes();
  }

  #spec(row: number): LaneSpec {
    if (row >= this.level.length) return PLAZA;
    // What lies behind the start looks like the start.
    const index = Math.max(0, row);
    const beyond = index - this.#opening.length;
    const spec = beyond < 0 ? this.#opening[index] : this.#ending[beyond % this.#ending.length];
    return spec as LaneSpec;
  }

  #fillLane(lane: Lane, row: number): void {
    const spec = this.#spec(row);
    if (spec.kind === "ground") {
      fillGround(lane, spec, row);
      return;
    }
    let first = row;
    while (this.#spec(first - 1).kind !== "ground") first--;
    const specs: Run["specs"] = [];
    for (let next = this.#spec(first); next.kind !== "ground"; next = this.#spec(first + specs.length)) specs.push(next);
    const { start, difficulty, rise } = this.level;
    fillMoving(lane, { first, specs, difficulty: mix(difficulty, start, Math.exp(-first / rise)) }, this.level.seed, row);
  }

  /** Reuses lane objects that fell out of range, so play allocates nothing. */
  #fillLanes(): void {
    const first = this.furthest - ROWS_BEHIND;
    for (let row = first; row < first + ROWS; row++) {
      const lane = this.lane(row);
      if (lane.row !== row || this.furthest === this.start) this.#fillLane(lane, row);
    }
  }
}
