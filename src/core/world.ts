/**
 * Game rules only: no DOM, no rendering, no wall clock. The same seed and the same hops give the same run.
 *
 * Columns run left to right with 0 in the middle; rows grow in the direction of travel. One unit is one hop.
 */

export const STEP = 1 / 120;
export const HALF_COLUMNS = 4;
/** Movers leave one side of this span and come back on the other, beyond what a phone shows. */
export const SPAN = 28;
export const MAX_MOVERS = 8;
/** Lanes kept alive: a ring buffer of rows around the furthest row reached. */
export const ROWS_BEHIND = 12;
export const ROWS = 44;

const HOP_TICKS = 16;
const RESPAWN_TICKS = 72;
const MAX_RETREAT = 4;
const SECTION_ROWS = 12;
const FROG_HALF = 0.3;

export type Dir = "up" | "down" | "left" | "right";
export type LaneKind = "ground" | "road" | "water";
export type Biome = "river" | "city";

export interface Lane {
  row: number;
  kind: LaneKind;
  biome: Biome;
  /** Columns per second, negative to the left. */
  speed: number;
  movers: number;
  length: number;
  offset: number;
}

export interface Frog {
  x: number;
  row: number;
  height: number;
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

function fillLane(lane: Lane, seed: number, row: number): void {
  lane.row = row;
  lane.biome = Math.floor(Math.max(row, 0) / SECTION_ROWS) % 2 === 0 ? "river" : "city";
  if (row < 3 || row % 4 === 0) {
    lane.kind = "ground";
    lane.movers = lane.speed = lane.length = lane.offset = 0;
    return;
  }
  lane.kind = lane.biome === "river" ? "water" : "road";
  const water = lane.kind === "water";
  const direction = row % 2 === 0 ? 1 : -1;
  lane.speed = direction * (water ? 0.8 + hash(seed, row, 1) : 1.5 + 2 * hash(seed, row, 1));
  lane.movers = (water ? 5 : 3) + Math.floor(hash(seed, row, 2) * 3);
  lane.length = water ? 2.5 + hash(seed, row, 3) : 1.2 + 1.2 * hash(seed, row, 3);
  lane.offset = hash(seed, row, 4) * SPAN;
}

/** Centre of a lane's mover at a given time. A function of time, so it can be drawn between ticks exactly. */
export function moverX(lane: Lane, index: number, time: number): number {
  const x = (lane.offset + (index * SPAN) / lane.movers + lane.speed * time) % SPAN;
  return (x < 0 ? x + SPAN : x) - SPAN / 2;
}

function touchesMover(lane: Lane, x: number, time: number, reach: number): boolean {
  for (let i = 0; i < lane.movers; i++) {
    if (Math.abs(moverX(lane, i, time) - x) < reach) return true;
  }
  return false;
}

export class World {
  readonly seed: number;
  readonly lanes: Lane[] = [];
  readonly frog: Frog = { x: 0, row: 0, height: 0, prevX: 0, prevRow: 0, prevHeight: 0 };
  tick = 0;
  alive = true;
  deaths = 0;
  /** Furthest row of this life. */
  furthest = 0;

  #queued: Dir | null = null;
  #hopTick = 0;
  #fromX = 0;
  #fromRow = 0;
  #toX = 0;
  #toRow = 0;
  #deadTicks = 0;

  constructor(seed: number) {
    this.seed = seed;
    for (let i = 0; i < ROWS; i++) {
      this.lanes.push({ row: 0, kind: "ground", biome: "river", speed: 0, movers: 0, length: 0, offset: 0 });
    }
    this.#respawn();
  }

  get time(): number {
    return this.tick * STEP;
  }

  get hopping(): boolean {
    return this.#hopTick > 0;
  }

  lane(row: number): Lane {
    return this.lanes[((row % ROWS) + ROWS) % ROWS] as Lane;
  }

  /** Ask for a hop. One asked for during a hop waits for the landing; a newer one replaces it. */
  hop(dir: Dir): void {
    if (this.alive) this.#queued = dir;
  }

  step(): void {
    this.tick++;
    const frog = this.frog;
    frog.prevX = frog.x;
    frog.prevRow = frog.row;
    frog.prevHeight = frog.height;

    if (!this.alive) {
      if (--this.#deadTicks === 0) this.#respawn();
      return;
    }
    if (!this.hopping && this.#queued) this.#startHop(this.#queued);
    if (this.hopping) this.#moveHop();
    else if (this.lane(frog.row).kind === "water") frog.x += this.lane(frog.row).speed * STEP;
    this.#checkDeath();
  }

  #startHop(dir: Dir): void {
    this.#queued = null;
    const { x, row } = this.frog;
    const toRow = row + (dir === "up" ? 1 : dir === "down" ? -1 : 0);
    if (toRow < 0 || toRow < this.furthest - MAX_RETREAT) return;
    let toX = x + (dir === "right" ? 1 : dir === "left" ? -1 : 0);
    // Logs carry the frog off the grid; solid ground puts it back on.
    if (this.lane(toRow).kind !== "water") {
      toX = Math.max(-HALF_COLUMNS, Math.min(HALF_COLUMNS, Math.round(toX)));
    }
    if (toX === x && toRow === row) return;
    this.#fromX = x;
    this.#fromRow = row;
    this.#toX = toX;
    this.#toRow = toRow;
    this.#hopTick = 1;
  }

  #moveHop(): void {
    const frog = this.frog;
    // Along a log, the hop rides with the log.
    if (this.#toRow === this.#fromRow) {
      const drift = this.lane(this.#toRow).kind === "water" ? this.lane(this.#toRow).speed * STEP : 0;
      this.#fromX += drift;
      this.#toX += drift;
    }
    const t = this.#hopTick / HOP_TICKS;
    if (this.#hopTick++ < HOP_TICKS) {
      frog.x = this.#fromX + (this.#toX - this.#fromX) * t;
      frog.row = this.#fromRow + (this.#toRow - this.#fromRow) * t;
      frog.height = 4 * t * (1 - t);
      return;
    }
    this.#hopTick = 0;
    frog.x = this.#toX;
    frog.row = this.#toRow;
    frog.height = 0;
    if (frog.row > this.furthest) {
      this.furthest = frog.row;
      this.#fillLanes();
    }
  }

  #checkDeath(): void {
    const frog = this.frog;
    const lane = this.lane(Math.round(frog.row));
    const hit = lane.kind === "road" && touchesMover(lane, frog.x, this.time, lane.length / 2 + FROG_HALF);
    const drowned =
      lane.kind === "water" && !this.hopping && !touchesMover(lane, frog.x, this.time, lane.length / 2);
    const carriedOff = Math.abs(frog.x) > HALF_COLUMNS + 1;
    if (!hit && !drowned && !carriedOff) return;
    this.alive = false;
    this.deaths++;
    this.#deadTicks = RESPAWN_TICKS;
    this.#queued = null;
    this.#hopTick = 0;
  }

  #respawn(): void {
    Object.assign(this.frog, { x: 0, row: 0, height: 0, prevX: 0, prevRow: 0, prevHeight: 0 });
    this.alive = true;
    this.furthest = 0;
    this.#fillLanes();
  }

  /** Reuses lane objects that fell out of range, so play allocates nothing. */
  #fillLanes(): void {
    const first = this.furthest - ROWS_BEHIND;
    for (let row = first; row < first + ROWS; row++) {
      const lane = this.lane(row);
      if (lane.row !== row || this.furthest === 0) fillLane(lane, this.seed, row);
    }
  }
}
