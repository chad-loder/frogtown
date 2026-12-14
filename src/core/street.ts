/**
 * Everything on a street that does not keep to a lane: friends, riot lines, arrest teams, patrols and what is fired.
 * Rules only, like world.ts. Places are in columns and rows; one tick is one step.
 *
 * How the police move follows the US Army's field manual FM 3-19.15, chapter 6: a line of shields with gunners in
 * a second rank, advancing in half-steps; two shields step back and aside to let an arrest team out; the team goes
 * no further than about ten meters and returns through the same opening. Patrols walk in an echelon, wedge or pair.
 */
import type { Level } from "../levels/schema.ts";

type Plan = NonNullable<Level["street"]>;
type CrowdPlan = Plan["crowds"][number];
type LinePlan = Plan["lines"][number];
type PatrolPlan = Plan["patrols"][number];

export type BodyKind = "shield" | "gunner" | "arrest" | "officer" | "car";

/** Anyone or anything of the police. Touching it ends in an arrest, or under a car. */
export interface Body {
  readonly kind: BodyKind;
  x: number;
  row: number;
  /** 0 is to the right, a quarter turn is up the street. */
  facing: number;
  active: boolean;
}

/** A frog on our side, in its place in the march. */
export interface Friend {
  x: number;
  row: number;
  height: number;
  facing: number;
  /** The cell it stands on or is hopping to. */
  column: number;
  to: number;
  fromX: number;
  fromRow: number;
  hop: number;
  /** How hard it is for it to hold the police off with its umbrella, from 0 to 1, or null without one. */
  strain: number | null;
  /** Which rank it walks in, from the back. */
  readonly rank: number;
  /** Picks its color, in [0, 1). */
  readonly look: number;
}

/** A way through the crowd that is open right now: a column, and the rows it leads over. */
export interface Path {
  readonly x: number;
  readonly from: number;
  readonly to: number;
}

export interface Shot {
  /** A round flies low and straight. A canister goes up and comes down on its mark. */
  kind: "round" | "canister";
  active: boolean;
  x: number;
  row: number;
  fromX: number;
  fromRow: number;
  toX: number;
  toRow: number;
  /** Seconds since it was aimed. */
  t: number;
}

/** What a street needs to know about the one it is after. */
export interface Prey {
  readonly x: number;
  readonly row: number;
}

/** Things the player should hear. */
export type Noise = "path" | "rally" | "sweep" | "opening" | "launch" | "thud" | "chase";

/** Seconds between aiming and firing, and how fast a round is, in columns per second. */
export const AIM = 0.8;
const ROUND_SPEED = 7.5;
const ROUND_REACH = 0.42;
const ROUND_RANGE = 14;
/** Seconds a canister is in the air, how long it is dangerous after landing, and how far. */
export const FLIGHT = 1.3;
const BLAST = 0.12;
export const BLAST_REACH = 0.8;
/** Seconds the smoke stays. It is only smoke. */
export const SMOKE = 1.1;

const BODY_REACH = 0.64;
const HALF = 3;
const COLUMNS = 2 * HALF + 1;
const HOP = 0.3;
const SHOTS = 8;
/** An arrest team: one in front, a shield on either side, one behind. Ahead and to the left, in columns. */
const DIAMOND = [[0.6, 0], [0, 0.62], [0, -0.62], [-0.6, 0]] as const;
/** Seconds a cordon needs to file out of the opening, and how long it waits for the frog to come out of the crowd. */
const UNROLL = 1.15;
const WAIT = 1.4;
/** A chain never stretches further than this from one pig to the next, so there is no way between them. */
const REACH = 1.18;
/** Seconds a cordon shows where it is going before it goes. */
const WARN = 0.45;
/** Seconds they stay at the wall if the frog is not inside, and how often they swing back for it before they go home. */
const SHUT = 0.7;
const SWINGS = 3;
/** Rows below the frog that the far end makes for, and how fast it changes its mind, in rows per second. */
const UNDER = 1.3;
const STEER = 1.6;
/** Rows between the crowd and a chain that is shut, and one that a wall of umbrellas holds off: enough for a frog between. */
const [CLOSE, HELD] = [0.9, 1.75];
/** Columns per second at which a shut chain closes in on the wall. */
const SQUEEZE = 1.5;
/** Seconds until a chain goes home whose frog is back in the crowd, and until any swing is over. */
const [GIVE_UP, STUCK] = [0.8, 7];
/** Seconds a wall of umbrellas holds. */
const HOLD = 1.6;
/** Seconds of being held until it is an arrest. Brushing past is not. */
const GRIP = 0.35;
/** No hop ends this close to a pig. */
const SOLID = 0.55;
/** Seconds between two steps of the march, and how long the crowd stays closed and open. */
const BEAT = 0.6;
const CLOSED = 2.2;
/** It parts sooner while there is a way through the police. */
const QUICK = 0.5;
const OPEN = 2.4;
/** Seconds for a place in a rank to move over by one. */
const SHUFFLE = 0.13;

/** How many gunners run after a frog that has got past the line, and where each one heads: columns aside and rows ahead of it. */
const PACK = [[0, 0], [-0.8, 0.7], [0.8, 0.7]] as const;
/** Seconds until they react, until they are winded, and rows behind the line where they let it go. */
const [REACT, WINDED, LET_GO] = [0.45, 3.8, 8];
/** How fast they can change direction. Less than a frog, so a sharp turn shakes them off. */
const TURN = 3.2;
/** When the gunners who stay fire at its back, in seconds. */
const PARTING_SHOTS = [0.5, 1.7, 2.9];

const mod = (value: number, by: number): number => ((value % by) + by) % by;
const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
const clamp = (value: number, most: number): number => Math.max(-most, Math.min(most, value));

/** Moves `body` toward a place by at most `most`. */
function approach(body: { x: number; row: number }, x: number, row: number, most: number): void {
  const [dx, dy] = [x - body.x, row - body.row];
  const away = Math.hypot(dx, dy);
  const share = away > most ? most / away : 1;
  body.x += dx * share;
  body.row += dy * share;
}

const body = (kind: BodyKind): Body => ({ kind, x: 0, row: 0, facing: -Math.PI / 2, active: false });

/** Whether a car or tape is in this place. */
type Blocked = (column: number, row: number) => boolean;

/** The column nearest to `x` that is open in this row. */
function opening(blocked: Blocked, row: number, x: number): number {
  let best = x;
  let least = Infinity;
  for (let column = -HALF; column <= HALF; column++) {
    if (blocked(column, row) || Math.abs(column - x) >= least) continue;
    [best, least] = [column, Math.abs(column - x)];
  }
  return best;
}

/** Pushes someone out of cars and tape, along the shortest way. */
function keepOut(who: { x: number; row: number }, blocked: Blocked): void {
  const [column, row] = [Math.round(who.x), Math.round(who.row)];
  if (!blocked(column, row)) return;
  const [dx, dy] = [who.x - column, who.row - row];
  const side = Math.sign(dx) || 1;
  if (Math.abs(dx) > Math.abs(dy) && !blocked(column + side, row)) who.x = column + side * 0.501;
  else who.row = row + (dy > 0 ? 0.501 : -0.501);
}

/** Four who move as one. They are quick, but turn like a couch. */
class Team {
  readonly members = DIAMOND.map(() => body("arrest"));
  state: "in" | "out" | "back" = "in";
  x = 0;
  row = 0;
  #vx = 0;
  #vy = 0;
  #heading = -Math.PI / 2;

  send(x: number, row: number, heading: number): void {
    this.state = "out";
    [this.x, this.row, this.#heading] = [x, row, heading];
    this.#vx = this.#vy = 0;
    this.members.forEach((member, i) => {
      // A team that already waits in its column starts from there.
      if (!member.active) Object.assign(member, { x, row: row - Math.sin(heading) * i * 0.6, facing: heading, active: true });
    });
  }

  /** Waits in a column, one behind the other, as in figure 6-19. */
  wait(x: number, row: number, most: number): void {
    this.state = "in";
    this.members.forEach((member, i) => {
      member.active = true;
      member.facing = -Math.PI / 2;
      approach(member, x, row + i * 0.58, most);
    });
  }

  /** Runs toward a place, around what stands in the way. */
  run(x: number, row: number, speed: number, blocked: Blocked, dt: number): void {
    const next = Math.round(this.row + 1);
    if (row > this.row + 0.6 && blocked(Math.round(this.x), next)) x = opening(blocked, next, this.x);
    else if (row > next && blocked(Math.round(x), next)) x = opening(blocked, next, x);
    const [dx, dy] = [x - this.x, row - this.row];
    const away = Math.hypot(dx, dy) || 1;
    const turn = Math.min(1, dt * 3.5);
    this.#vx += ((dx / away) * speed - this.#vx) * turn;
    this.#vy += ((dy / away) * speed - this.#vy) * turn;
    this.x = clamp(this.x + this.#vx * dt, HALF + 0.2);
    this.row += this.#vy * dt;
    keepOut(this, blocked);
    if (Math.hypot(this.#vx, this.#vy) > 0.3) {
      const heading = Math.atan2(this.#vy, this.#vx);
      const by = Math.atan2(Math.sin(heading - this.#heading), Math.cos(heading - this.#heading));
      this.#heading += by * Math.min(1, dt * 5);
    }
    const [c, s] = [Math.cos(this.#heading), Math.sin(this.#heading)];
    this.members.forEach((member, i) => {
      const [ahead, left] = DIAMOND[i] as (typeof DIAMOND)[number];
      approach(member, this.x + c * ahead - s * left, this.row + s * ahead + c * left, speed * 1.7 * dt);
      keepOut(member, blocked);
      member.facing = this.#heading;
    });
  }

  stop(): void {
    this.state = "in";
    for (const member of this.members) member.active = false;
  }
}

/**
 * A cordon: pigs in a chain that files out of an opening and swings shut like a door, with the frog inside if it can. The far
 * end goes for a wall and steers to pass below the frog, so that the way back is cut off. A frog that gets out on the open side
 * has the chain swing back at it. Only the two ends decide where they go; the links pull the others along, around cars too. A crowd with umbrellas up holds it off for as long as its strength lasts.
 */
class Cordon {
  readonly members: Body[];
  state: "in" | "out" | "back" = "in";
  phase: "file" | "ready" | "warn" | "sweep" | "shut" = "file";
  /** The wall it goes for: 1 is on the right. */
  side = 1;
  /** Where its far end goes. */
  readonly aim = { x: 0, row: 0 };
  #hingeX = 0;
  #hingeTo = 0;
  #clock = 0;
  #swings = 0;

  constructor(size: number) {
    this.members = Array.from({ length: size }, () => body("arrest"));
  }

  get tip(): Body {
    return this.members[0] as Body;
  }

  /** Waits two by two: one long column would reach back to where the frog starts again. */
  wait(x: number, row: number, most: number): void {
    this.state = "in";
    this.members.forEach((member, i) => {
      member.active = true;
      member.facing = -Math.PI / 2;
      approach(member, x + (i % 2 ? 0.4 : -0.4), row + Math.floor(i / 2) * 0.5, most);
    });
  }

  /** Whether it is after a frog that got out. Until it is done, the shields stay shut behind it. */
  get hunting(): boolean {
    return this.state === "out" && this.#swings > 0;
  }

  send(doorX: number, side: number): void {
    this.state = "out";
    this.phase = "file";
    this.side = side;
    this.#hingeX = doorX + side * 0.6;
    this.#clock = 0;
    this.#swings = 0;
  }

  /** Returns false once it has nothing left to do out there. */
  step(line: Line, street: Street, door: Prey, prey: Prey, dt: number): boolean {
    this.#clock += dt;
    const { members, side, tip } = this;
    const last = members.length - 1;
    const { sweep } = line.plan;
    const bloc = street.bloc(door.row);
    const front = bloc?.front ?? door.row - 7;
    const top = (x: number): number => line.rowAt(x) - 1.2;

    if (this.phase === "file" || this.phase === "ready") {
      // Hangs down from its own line beside the opening.
      const bottom = Math.max(front + 3.4, top(this.#hingeX) - last * 0.85);
      members.forEach((member, i) => {
        const inside = member.row > door.row - 0.6;
        if (inside) approach(member, door.x, door.row - 1, 5.5 * dt);
        else approach(member, this.#hingeX, mix(bottom, top(this.#hingeX), i / last), 5.5 * dt);
        member.facing = inside ? -Math.PI / 2 : Math.atan2(-0.45, side);
      });
      if (this.phase === "file" && this.#clock > UNROLL) [this.phase, this.#clock] = ["ready", 0];
      if (this.phase === "ready" && (!street.hidden || this.#clock > WAIT)) this.#commit(street, front, top, prey);
      return true;
    }

    if (this.phase === "warn" && this.#clock > WARN) [this.phase, this.#clock] = ["sweep", 0];
    if (this.phase === "sweep") {
      // The frog got back to its friends, or the chain is caught on something.
      if ((this.hunting && street.hidden && this.#clock > GIVE_UP) || this.#clock > STUCK) return false;
      // It keeps an eye on the frog, as far as it can see one.
      if (!street.hidden) this.aim.row += clamp(Math.max(front + CLOSE, prey.row - UNDER) - this.aim.row, STEER * dt);
      const left = Math.hypot(this.aim.x - tip.x, this.aim.row - tip.row);
      // The last step before the wall is slower: a moment to slip out.
      const speed = sweep * (left < 0.8 ? 0.5 : 1);
      approach(tip, this.aim.x, this.aim.row, speed * dt);
      this.#hingeX += clamp(this.#hingeTo - this.#hingeX, sweep * dt);
      if (Math.abs(this.aim.x - tip.x) < 0.1) [this.phase, this.#clock] = ["shut", 0];
    } else if (this.phase === "shut") {
      approach(tip, this.aim.x, this.aim.row, sweep * dt);
      if (this.#holds(prey)) {
        const wall = side * (HALF + 0.2);
        this.#hingeX += clamp(wall - this.#hingeX, SQUEEZE * dt);
        for (const member of members) member.x += clamp(wall - member.x, SQUEEZE * dt);
      } else if (this.#clock > SHUT) {
        // Missed. If the frog is still out here, back the other way.
        if (street.hidden || prey.row > door.row - 1 || ++this.#swings >= SWINGS) return false;
        this.side = -side;
        this.#commit(street, front, top, prey);
      }
    }
    this.#pull(street, front, bloc, top);
    return true;
  }

  /** Whether the frog is between the chain and the wall. */
  #holds(prey: Prey): boolean {
    if (prey.row < this.tip.row - 0.3) return false;
    let nearest = this.tip;
    for (const member of this.members) if (Math.abs(member.row - prey.row) < Math.abs(nearest.row - prey.row)) nearest = member;
    return this.side * (prey.x - nearest.x) > -0.2;
  }

  /** Decides which wall to go for. */
  #commit(street: Street, front: number, top: (x: number) => number, prey: Prey): void {
    const { side, aim } = this;
    aim.x = side * (HALF + 0.2);
    aim.row = street.hidden ? front + CLOSE : Math.max(front + CLOSE, prey.row - UNDER);
    const down = top(aim.x) - aim.row;
    const across = Math.sqrt(Math.max(0, ((this.members.length - 1) * REACH * 0.97) ** 2 - down * down));
    this.#hingeTo = side * Math.max(side * this.#hingeX, HALF + 0.2 - across);
    this.phase = "warn";
    this.#clock = 0;
    street.noise("sweep");
  }

  /** Moves the links between the two ends, keeps everyone out of cars, and lets the crowd push back. */
  #pull(street: Street, front: number, bloc: Crowd | undefined, top: (x: number) => number): void {
    const { members } = this;
    const last = members.length - 1;
    const hinge = members[last] as Body;
    hinge.x = this.#hingeX;
    hinge.row = top(this.#hingeX);
    for (let round = 0; round < 6; round++) {
      for (let i = 0; i < last; i++) {
        const [a, b] = [members[i] as Body, members[i + 1] as Body];
        const [dx, dy] = [b.x - a.x, b.row - a.row];
        const away = Math.hypot(dx, dy) || 1e-5;
        const off = away > REACH ? away - REACH : away < 0.7 ? away - 0.7 : 0;
        // The hinge stays where it is, and the far end gives way half as much as the rest.
        const [giveA, giveB] = i + 1 === last ? [1, 0] : i === 0 ? [0.33, 0.67] : [0.5, 0.5];
        a.x += (dx / away) * off * giveA;
        a.row += (dy / away) * off * giveA;
        b.x -= (dx / away) * off * giveB;
        b.row -= (dy / away) * off * giveB;
      }
      for (let i = 1; i < last; i++) {
        const [a, b, c] = [members[i - 1] as Body, members[i] as Body, members[i + 1] as Body];
        b.x += ((a.x + c.x) / 2 - b.x) * 0.08;
        b.row += ((a.row + c.row) / 2 - b.row) * 0.08;
      }
      for (let i = 0; i < last; i++) {
        const member = members[i] as Body;
        keepOut(member, street.blocked);
        member.row = Math.max(member.row, front + CLOSE);
      }
    }
    for (const member of members) {
      if (member !== hinge && bloc?.push(member)) member.row = Math.max(member.row, front + HELD);
      member.facing = Math.atan2(-0.45, this.side);
    }
  }

  /** Goes home the way it came. Returns whether everyone is there. */
  retreat(door: Prey, most: number): boolean {
    this.state = "back";
    let home = true;
    for (const member of this.members) {
      const outside = member.row < door.row - 0.4;
      if (outside && Math.abs(member.x - door.x) > 0.3) approach(member, door.x, door.row - 1.1, most);
      else approach(member, door.x, door.row + COLUMN, most);
      member.facing = Math.PI / 2;
      if (member.row < door.row + 1.2) home = false;
    }
    return home;
  }
}

/** Rows from a line to the column that waits behind it. */
const COLUMN = 1.9;

/** A riot line from wall to wall, or a wedge with its point to the crowd, and the team behind it. */
class Line {
  readonly plan: LinePlan;
  readonly team: Cordon;
  readonly shields: Body[] = [];
  readonly gunners: Body[] = [];
  /** The left one of the two columns that are open, or null. */
  gap: number | null = null;
  /** Rows it has pushed forward. */
  push = 0;
  /** The frog starts beyond it, so it has nothing left to do. */
  #passed = false;
  #steps = 0;
  #clock = 0;
  #rounds = 0;
  #reload = 0;
  /** Seconds since the frog got past, or null. */
  #broken: number | null = null;
  #shots = 0;
  /** The gunners who run after it. */
  #pack: { readonly body: Body; vx: number; vy: number }[] = [];

  constructor(plan: LinePlan) {
    this.plan = plan;
    this.team = new Cordon(plan.pigs);
    for (let x = -4; x <= 4; x++) this.shields.push(Object.assign(body("shield"), { active: true }));
    for (let x = -3; x <= 3; x += 1.5) this.gunners.push(Object.assign(body("gunner"), { active: true }));
    this.reset(0);
  }

  reset(frogRow: number): void {
    this.gap = null;
    this.push = this.#steps = this.#clock = this.#rounds = 0;
    this.#reload = 1.2;
    this.#broken = null;
    this.#pack = [];
    this.team.wait(0, this.rowAt(0) + COLUMN, Infinity);
    this.#passed = frogRow > this.rowAt(0);
    // Nobody stands in the back of a frog that has made it past them.
    if (this.#passed) for (const member of this.team.members) member.active = false;
    this.#form(Infinity);
  }

  rowAt(x: number): number {
    const { shape, slant, row } = this.plan;
    return row - this.push + (shape === "wedge" ? Math.abs(x) : x) * slant;
  }

  /** Everyone goes to their place. Beside an opening that is one step back and one aside. */
  #form(most: number): void {
    const gap = this.team.hunting ? null : this.gap;
    this.shields.forEach((shield, i) => {
      const x = i - 4;
      const aside = gap === null ? 0 : x === gap ? -1 : x === gap + 1 ? 1 : 0;
      const slope = this.plan.slant * (this.plan.shape === "wedge" ? Math.sign(x) : 1);
      // They turn around to a frog that is behind them.
      shield.facing = this.chasing ? Math.PI / 2 : Math.atan2(-1, slope * 0.8);
      approach(shield, x + aside, this.rowAt(x + aside) + Math.abs(aside) * 0.9, most);
    });
    this.gunners.forEach((gunner, i) => {
      if (this.#pack.some((runner) => runner.body === gunner)) return;
      gunner.facing = this.chasing ? Math.PI / 2 : -Math.PI / 2;
      let x = i * 1.5 - 3;
      if (gap !== null && Math.abs(x - gap - 0.5) < 1.7) x = gap + 0.5 + (x < gap + 0.5 ? -2.3 : 2.3);
      approach(gunner, x, this.rowAt(x) + (gap !== null && Math.abs(x - gap - 0.5) < 2.4 ? 1.8 : 0.95), most);
    });
  }

  /** Whether they are after a frog that got past them. */
  get chasing(): boolean {
    return this.#broken !== null && this.#broken < WINDED;
  }

  /** The frog is through: the nearest gunners run it down from both sides, and the others fire at its back. */
  #scramble(street: Street, prey: Prey, dt: number): void {
    const past = prey.row - this.rowAt(prey.x);
    if (past < 0.4) {
      this.#broken = null;
      this.#pack = [];
      return;
    }
    if (this.#broken === null) {
      this.#broken = this.#shots = 0;
      const away = ({ x, row }: Body): number => Math.hypot(x - prey.x, row - prey.row);
      const nearest = [...this.gunners].sort((a, b) => away(a) - away(b)).slice(0, PACK.length);
      this.#pack = nearest.map((body) => ({ body, vx: 0, vy: 0 }));
      street.noise("sweep");
    }
    const before = this.#broken;
    this.#broken += dt;
    if (before >= WINDED || past > LET_GO) {
      this.#broken = WINDED;
      this.#pack = [];
      return;
    }
    const shot = PARTING_SHOTS[this.#shots];
    if (shot !== undefined && this.#broken > shot) {
      const still = this.gunners.filter((gunner) => !this.#pack.some(({ body }) => body === gunner));
      street.fire("round", still[this.#shots++ % still.length] as Body, prey);
    }
    if (this.#broken < REACT) return;
    const speed = mix(2.7, 3.3, street.difficulty);
    const turn = Math.min(1, dt * TURN);
    // Whoever is on the left comes from the left.
    const [middle, ...flanks] = PACK;
    const [left, right] = [...this.#pack].sort((a, b) => a.body.x - b.body.x).filter((_, i) => i !== 1);
    for (const runner of this.#pack) {
      const { body } = runner;
      const [aside, ahead] = (runner === left ? flanks[0] : runner === right ? flanks[1] : middle) as readonly [number, number];
      // Close by, each of them goes for the frog itself.
      const close = Math.hypot(prey.x - body.x, prey.row - body.row) < 1.5;
      const [dx, dy] = [prey.x + (close ? 0 : aside) - body.x, prey.row + (close ? 0 : ahead) - body.row];
      const length = Math.hypot(dx, dy) || 1;
      runner.vx += ((dx / length) * speed - runner.vx) * turn;
      runner.vy += ((dy / length) * speed - runner.vy) * turn;
      body.x = clamp(body.x + runner.vx * dt, HALF + 0.2);
      body.row += runner.vy * dt;
      for (const other of this.#pack) {
        const [ox, oy] = [body.x - other.body.x, body.row - other.body.row];
        const apart = Math.hypot(ox, oy);
        // They do not run through each other.
        if (other === runner || apart >= 0.7) continue;
        body.x += (ox / (apart || 1)) * (0.7 - apart) * 0.5;
        body.row += (oy / (apart || 1)) * (0.7 - apart) * 0.5;
      }
      keepOut(body, street.blocked);
      body.facing = Math.atan2(runner.vy, runner.vx);
    }
  }

  step(street: Street, prey: Prey, dt: number): void {
    if (this.#passed) return;
    this.#scramble(street, prey, dt);
    const { team } = this;
    const hard = street.difficulty;
    const before = this.rowAt(prey.x) - prey.row;
    const near = before > 0.8 && before < 12;
    this.#clock += dt;

    if (team.state === "in") {
      // Half a row at a time, two rows out and back again.
      if (this.gap === null && this.#clock > 1.1 * (this.#steps + 1)) this.#steps++;
      const at = this.#steps % 8;
      const want = (at < 4 ? at : 8 - at) * 0.5;
      this.push += clamp(want - this.push, 1.6 * dt);
      if (this.gap === null && near && this.#clock > mix(4.5, 2.5, hard)) {
        this.gap = this.#choose(street, prey.x);
        this.#clock = 0;
        street.noise("opening");
      } else if (this.gap !== null && this.#clock > 0.9) {
        const x = this.gap + 0.5;
        team.send(x, prey.x === x ? -Math.sign(x) || 1 : Math.sign(prey.x - x));
        this.#clock = 0;
      }
      if (team.state === "in") {
        const x = this.gap === null ? 0 : this.gap + 0.5;
        team.wait(x, this.rowAt(x) + COLUMN, 4.5 * dt);
      }
    } else if (this.gap !== null) {
      const door = { x: this.gap + 0.5, row: this.rowAt(this.gap + 0.5) };
      if (team.state === "out") {
        if (!team.step(this, street, door, prey, dt) || before < 0) team.state = "back";
      } else if (team.retreat(door, 4.5 * dt)) {
        team.state = "in";
        this.gap = null;
        this.#clock = this.#steps = 0;
      }
    }
    this.#form(2.8 * dt);

    this.#reload -= dt;
    if (near && before > 2 && this.#reload <= 0) {
      this.#reload = mix(2.4, 0.9, hard) * mix(0.8, 1.2, street.chance());
      // Without a target they fire in front of the crowd.
      const aim = street.covered ? { x: street.chance() * 6 - 3, row: this.rowAt(0) - 4 } : prey;
      const from = this.gunners[Math.floor(street.chance() * this.gunners.length)] as Body;
      street.fire(this.#rounds++ % 2 ? "canister" : "round", from, aim);
    }
  }

  /** Opens where the frog is not. */
  #choose(street: Street, x: number): number {
    // Never against a wall: whoever goes around the team there has nowhere to go.
    const gaps = [-2, -1, 0, 1].filter((gap) => Math.abs(gap + 0.5 - x) >= 1.5);
    return gaps[Math.floor(street.chance() * gaps.length)] as number;
  }
}

/** Where each one of a patrol walks: ahead of and to the left of the first, in columns. */
const SHAPES: Record<PatrolPlan["shape"], readonly (readonly [number, number])[]> = {
  pair: [[0, 0.45], [0, -0.45]],
  echelon: [[0, 0], [-0.85, 0.85], [-1.7, 1.7], [-2.55, 2.55]],
  wedge: [[0, 0], [-0.8, 0.8], [-0.8, -0.8], [-1.6, 1.6], [-1.6, -1.6]],
  car: [[0, 0]],
};
/** A car is as long as three of these circles. */
const CAR_CIRCLES = [-0.85, 0, 0.85];

/** Walks a route of straight stretches there and back, forever. It only depends on the time. */
class Patrol {
  readonly plan: PatrolPlan;
  readonly members: Body[];
  readonly #lengths: number[];
  readonly #total: number;

  constructor(plan: PatrolPlan) {
    this.plan = plan;
    this.members = SHAPES[plan.shape].map(() => Object.assign(body(plan.shape === "car" ? "car" : "officer"), { active: true }));
    this.#lengths = plan.route.slice(1).map(([x, row], i) => {
      const [fromX, fromRow] = plan.route[i] as [number, number];
      return Math.hypot(x - fromX, row - fromRow);
    });
    this.#total = this.#lengths.reduce((sum, length) => sum + length, 0);
  }

  place(time: number): void {
    const { route, speed } = this.plan;
    const along = mod(time * speed, this.#total * 2);
    const back = along > this.#total;
    let left = back ? this.#total * 2 - along : along;
    let leg = 0;
    while (leg < this.#lengths.length - 1 && left > (this.#lengths[leg] as number)) left -= this.#lengths[leg++] as number;
    const [from, to] = [route[leg], route[leg + 1]] as [[number, number], [number, number]];
    const share = left / (this.#lengths[leg] as number);
    const [x, row] = [mix(from[0], to[0], share), mix(from[1], to[1], share)];
    const heading = Math.atan2(to[1] - from[1], to[0] - from[0]);
    // A formation turns around on the spot. A car backs up.
    const facing = back && this.plan.shape !== "car" ? heading + Math.PI : heading;
    const [c, s] = [Math.cos(facing), Math.sin(facing)];
    this.members.forEach((member, i) => {
      const [ahead, side] = SHAPES[this.plan.shape][i] as readonly [number, number];
      member.x = x + c * ahead - s * side;
      member.row = row + s * ahead + c * side;
      member.facing = facing;
    });
  }
}

/**
 * The march: ranks from wall to wall that step forward together. Every rank has one free place, and the frog can only be
 * where one is. Most of the time these places are anywhere but in front of it. Then the crowd parts, and they line up.
 */
class Crowd {
  readonly friends: Friend[] = [];
  readonly plan: CrowdPlan;
  readonly ranks: number;
  /** The free column of each rank. */
  readonly #free: number[] = [];
  readonly #goal: number[] = [];
  #shift = 0;
  #beat = 0;
  #clock = 0;
  #shuffle = 0;
  #path: number | null = null;
  /** Seconds the umbrellas have held, and since the last push against each column. */
  #held = 0;
  readonly #pushed = Array.from({ length: COLUMNS }, () => Infinity);

  constructor(plan: CrowdPlan) {
    this.plan = plan;
    this.ranks = plan.rows[1] - plan.rows[0] + 1;
  }

  get back(): number {
    return this.plan.rows[0] + this.#shift;
  }

  get front(): number {
    return this.back + this.ranks - 1;
  }

  /** Whether the march is as close to the police as it goes. Before that, the front rank lets nobody out. */
  get arrived(): boolean {
    return this.front >= this.plan.to;
  }

  holds(row: number): boolean {
    return row > this.back - 0.5 && row < this.front + 0.5;
  }

  reset(street: Street, frogRow: number): void {
    this.#shift = this.#beat = this.#shuffle = 0;
    this.#clock = 1;
    this.#path = null;
    this.#held = 0;
    this.#pushed.fill(Infinity);
    this.friends.length = 0;
    for (let rank = 0; rank < this.ranks; rank++) {
      const row = this.back + rank;
      const free = row === frogRow ? 0 : Math.floor(1 + street.chance() * HALF) * (street.chance() < 0.5 ? 1 : -1);
      this.#free[rank] = this.#goal[rank] = free;
      for (let column = -HALF; column <= HALF; column++) {
        if (column === free) continue;
        this.friends.push({
          x: column, row, height: 0, facing: Math.PI / 2, column, to: row, fromX: column, fromRow: row, hop: 0, strain: null, rank, look: street.chance(),
        });
      }
    }
  }

  /** A pig pushes against the crowd, and umbrellas go up there. Returns whether they hold it off. */
  push(pig: Prey): boolean {
    if (!this.arrived || pig.row > this.front + HELD + 0.15) return false;
    this.#pushed[Math.round(clamp(pig.x, HALF)) + HALF] = 0;
    return this.#held < HOLD;
  }

  /** Nobody here is armed, so the wall gives in after a while. Once nobody pushes, it is as good as new. */
  #holdOff(street: Street, dt: number): void {
    let last = Infinity;
    for (let i = 0; i < COLUMNS; i++) last = Math.min(last, ((this.#pushed[i] as number) += dt));
    if (last < 0.2) {
      if (!this.#held) street.noise("rally");
      this.#held += dt;
    } else if (last > 1) this.#held = 0;
    for (const friend of this.friends) {
      const holds = friend.rank === this.ranks - 1 && this.#held < HOLD && (this.#pushed[friend.column + HALF] as number) < 0.2;
      friend.strain = holds ? this.#held / HOLD : null;
    }
  }

  path(frogRow: number): Path | null {
    if (this.#path === null || frogRow > this.front + 0.5) return null;
    return { x: this.#path, from: Math.max(this.back, Math.floor(frogRow) + 1), to: this.arrived ? this.front + 1 : this.front - 1 };
  }

  /** Returns whether the whole march took a step. */
  step(street: Street, prey: Prey, hopping: boolean, dt: number): boolean {
    for (const friend of this.friends) moveFriend(friend, dt);
    this.#holdOff(street, dt);
    const column = Math.round(prey.x);
    const close = prey.row > this.back - 5 && prey.row < this.front + 5;
    if (!close) return false;

    this.#clock += dt;
    if (this.#path === null && this.#clock > (street.open ? QUICK : CLOSED) && !hopping) {
      this.#path = column;
      this.#clock = 0;
      street.noise("path");
    } else if (this.#path !== null && this.#clock > OPEN) {
      this.#path = null;
      this.#clock = 0;
    }

    this.#shuffle += dt;
    if (this.#shuffle > SHUFFLE) {
      this.#shuffle = 0;
      for (let rank = 0; rank < this.ranks; rank++) this.#makeWay(street, rank, prey, column);
    }

    this.#beat += dt;
    const inTheWay = prey.row > this.front + 0.5 && prey.row < this.front + 2.5;
    if (this.#beat < BEAT || hopping || inTheWay || this.arrived) return false;
    this.#beat = 0;
    this.#shift++;
    // Once there, the crowd takes a breath before it parts.
    if (this.arrived) {
      this.#path = null;
      this.#clock = CLOSED - 1;
    }
    for (const friend of this.friends) send(friend, friend.column, this.back + friend.rank);
    return true;
  }

  /** A frog hops back toward us: everyone between it and the free place of that row moves over by one. */
  letIn(column: number, row: number): void {
    const rank = row - this.back;
    const free = this.#free[rank];
    if (free === undefined || free === column) return;
    const aside = Math.sign(free - column);
    for (const friend of this.friends) {
      if (friend.rank !== rank || (friend.column - column) * aside < 0 || (free - friend.column) * aside < 0) continue;
      send(friend, friend.column + aside, row);
    }
    this.#free[rank] = this.#goal[rank] = column;
  }

  /** The frog has left this place: whoever is beside it steps in, and the free place wanders off to a wall. */
  closeUp(column: number, row: number, back: boolean): void {
    if (back && this.holds(row - 1)) {
      // It came here for cover, so the way out shuts too, until the next one.
      this.#path = null;
      this.#clock = 0;
    }
    const rank = row - this.back;
    if (this.#free[rank] !== column) return;
    const side = column > 0 ? -1 : 1;
    const friend = this.friends.find((one) => one.rank === rank && one.column === column + side);
    if (!friend) return;
    this.#free[rank] = column + side;
    this.#goal[rank] = side * HALF;
    send(friend, column, row);
  }

  #makeWay(street: Street, rank: number, prey: Prey, column: number): void {
    const row = this.back + rank;
    // The frog is in this rank, or on its way in or out.
    if (Math.abs(row - prey.row) < 1) return;
    const free = this.#free[rank] as number;
    // Whoever is in front of the crowd can come back in.
    const ahead = prey.row > this.front ? rank >= this.ranks - 2 : row > prey.row;
    if (this.#path !== null && ahead && (this.arrived || rank < this.ranks - 1 || prey.row > this.front)) this.#goal[rank] = this.#path;
    else if (this.#goal[rank] === column || free === this.#goal[rank]) {
      // Somewhere else, but never past the frog, or it could slip through.
      const side = free === column ? (column > 0 || (column === 0 && street.chance() < 0.5) ? -1 : 1) : Math.sign(free - column);
      const room = side > 0 ? HALF - column : HALF + column;
      if (free === column || street.chance() < 0.04) this.#goal[rank] = column + side * (1 + Math.floor(street.chance() * room));
    }
    const step = Math.sign((this.#goal[rank] as number) - free);
    if (!step) return;
    const friend = this.friends.find((one) => one.rank === rank && one.column === free + step);
    if (!friend) return;
    this.#free[rank] = free + step;
    send(friend, free, row);
  }
}

function send(friend: Friend, column: number, row: number): void {
  friend.fromX = friend.x;
  friend.fromRow = friend.row;
  friend.column = column;
  friend.to = row;
  friend.hop = HOP;
}

function moveFriend(friend: Friend, dt: number): void {
  friend.hop = Math.max(0, friend.hop - dt);
  const t = 1 - friend.hop / HOP;
  friend.x = mix(friend.fromX, friend.column, t);
  friend.row = mix(friend.fromRow, friend.to, t);
  friend.height = 4 * t * (1 - t) * 0.5;
}

export class Street {
  readonly friends: Friend[] = [];
  readonly lines: Line[];
  readonly shots: Shot[];
  /** Everyone of the police, for drawing and for bumping into. */
  readonly bodies: Body[];
  /** Since the last tick. */
  readonly noises: Noise[] = [];
  readonly difficulty: number;
  /** Whether the frog is in the crowd, where nobody arrests it. */
  safe = false;
  /** The front row of the crowd the frog is in, if it is in one. */
  edge: number | null = null;
  /** Whether the crowd is between the frog and the police, or the frog stands in its front row. */
  hidden = false;
  /** Whether nothing that is fired can get to the frog. In the front row it can: that takes someone in front. */
  covered = false;
  /** Whether the crowd took a step just now and takes the frog along. */
  carries = false;
  /** How firmly the pigs hold the frog: 1 is an arrest. */
  grip = 0;
  /** The way out of the crowd, while there is one. */
  path: Path | null = null;
  readonly #plan: Plan;
  readonly #seed: number;
  readonly #crowds: Crowd[];
  readonly #patrols: Patrol[];
  readonly #chasers: Team[];
  readonly blocked: Blocked;
  #random = 1;
  #time = 0;

  constructor({ street, seed, start, difficulty }: Level, blocked: Blocked) {
    this.blocked = blocked;
    this.#plan = street as Plan;
    this.#seed = seed;
    this.difficulty = (start + difficulty) / 2;
    this.#crowds = this.#plan.crowds.map((crowd) => new Crowd(crowd));
    this.lines = this.#plan.lines.map((line) => new Line(line));
    this.#patrols = this.#plan.patrols.map((patrol) => new Patrol(patrol));
    this.#chasers = this.#plan.chases.map(() => new Team());
    this.shots = Array.from({ length: SHOTS }, () => ({
      kind: "round", active: false, x: 0, row: 0, fromX: 0, fromRow: 0, toX: 0, toRow: 0, t: 0,
    }));
    this.bodies = [
      ...this.lines.flatMap(({ shields, gunners, team }) => [...shields, ...gunners, ...team.members]),
      ...this.#patrols.flatMap(({ members }) => members),
      ...this.#chasers.flatMap(({ members }) => members),
    ];
    this.reset(0);
  }

  /** Everyone back to their places, with the frog at this row. Each attempt goes a little differently. */
  reset(frogRow: number, attempt = 0): void {
    this.#random = (this.#seed * 7919 + attempt * 104729 + 17) % 0x7fffffff || 1;
    this.#time = 0;
    this.safe = this.hidden = this.covered = this.carries = false;
    this.path = null;
    this.grip = 0;
    this.noises.length = 0;
    for (const line of this.lines) line.reset(frogRow);
    for (const team of this.#chasers) team.stop();
    for (const shot of this.shots) shot.active = false;
    for (const patrol of this.#patrols) patrol.place(0);
    for (const crowd of this.#crowds) crowd.reset(this, frogRow);
    this.friends.splice(0, Infinity, ...this.#crowds.flatMap(({ friends }) => friends));
  }

  /** Whether this is the front row of a march that has not arrived yet: it lets nobody run ahead. */
  sealed(row: number): boolean {
    return this.#crowds.some((crowd) => !crowd.arrived && crowd.front === row);
  }

  /** Whether there is a way through one of the lines now. */
  get open(): boolean {
    return this.lines.some(({ gap, team }) => gap !== null && team.state === "out" && !team.hunting && team.phase !== "file" && team.phase !== "shut");
  }

  /** The crowd that faces the police at this row. */
  bloc(row: number): Crowd | undefined {
    return this.#crowds.filter((crowd) => crowd.front < row).at(-1);
  }

  /** The front row of the crowd before this row. */
  front(row: number): number {
    return this.#crowds.reduce((front, crowd) => (crowd.front < row ? Math.max(front, crowd.front) : front), -Infinity);
  }

  /** Friends make room for a frog that hops back to them, wherever it comes from. */
  letIn(column: number, row: number): void {
    for (const crowd of this.#crowds) crowd.letIn(column, row);
  }

  /** Friends close up behind a frog that has left this place. `back` is whether it went away from the police. */
  closeUp(column: number, row: number, back: boolean): void {
    for (const crowd of this.#crowds) crowd.closeUp(column, row, back);
  }

  /** How far back a frog may go that has been at this row: well into the crowd it has left, if that is still near. */
  retreat(furthest: number): number {
    const front = this.front(furthest);
    return furthest - front < 10 ? front - 2 : Infinity;
  }

  /** The same numbers in every run. */
  chance(): number {
    this.#random = (Math.imul(this.#random, 48271) >>> 0) % 0x7fffffff || 1;
    return this.#random / 0x7fffffff;
  }

  noise(noise: Noise): void {
    this.noises.push(noise);
  }

  fire(kind: Shot["kind"], from: Prey, at: Prey): void {
    const shot = this.shots.find(({ active }) => !active);
    if (!shot) return;
    const start = { x: from.x, row: from.row, fromX: from.x, fromRow: from.row };
    Object.assign(shot, { kind, active: true, t: 0, toX: clamp(at.x, HALF), toRow: at.row, ...start });
    if (kind === "canister") this.noise("launch");
  }

  step(prey: Prey, hopping: boolean, dt: number): void {
    this.#time += dt;
    this.noises.length = 0;
    this.safe = this.hidden = this.covered = this.carries = false;
    this.path = this.edge = null;
    for (const crowd of this.#crowds) {
      const stepped = crowd.step(this, prey, hopping, dt);
      if (stepped && prey.row > crowd.back - 1.5 && prey.row < crowd.front - 0.5) this.carries = true;
      if (crowd.holds(prey.row)) [this.safe, this.edge] = [true, crowd.front];
      this.hidden ||= prey.row < crowd.front + 0.5 && prey.row > crowd.back - 4;
      this.covered ||= prey.row < crowd.front - 0.5 && prey.row > crowd.back - 4;
      this.path ??= crowd.path(prey.row);
    }
    for (const line of this.lines) line.step(this, prey, dt);
    for (const patrol of this.#patrols) patrol.place(this.#time);
    this.#plan.chases.forEach(({ from, to, speed }, i) => {
      const team = this.#chasers[i] as Team;
      if (team.state === "in" && prey.row >= from && prey.row < from + 1) {
        team.send(clamp(prey.x, 2), from - 5, Math.PI / 2);
        this.noise("chase");
      }
      if (team.state !== "out") return;
      // They keep up with whoever runs ahead, and are winded in the end.
      const behind = Math.hypot(prey.x - team.x, prey.row - team.row);
      if (prey.row >= to) team.state = "back";
      else team.run(prey.x, prey.row, speed * (behind > 5 ? 1.6 : 1), this.blocked, dt);
    });
    for (const shot of this.shots) if (shot.active) this.#stepShot(shot, dt);
    const held = !this.safe && this.#pigWithin(prey.x, prey.row, BODY_REACH);
    this.grip = held ? Math.min(1, this.grip + dt / GRIP) : Math.max(0, this.grip - (dt / GRIP) * 1.5);
  }

  #pigWithin(x: number, row: number, reach: number): boolean {
    return this.bodies.some((other) => other.active && other.kind !== "car" && Math.hypot(other.x - x, other.row - row) < reach);
  }

  /** Whether someone stands in this place, so that no hop can end there. */
  taken(column: number, row: number): boolean {
    return !!this.friendAt(column, row) || this.#pigWithin(column, row, SOLID);
  }

  friendAt(column: number, row: number): Friend | undefined {
    return this.friends.find((friend) => friend.column === column && friend.to === row);
  }

  /** What gets the frog at this spot, if anything. */
  touch({ x, row }: Prey): "arrest" | "cruiser" | "round" | null {
    if (this.#crowds.some((crowd) => row > crowd.back - 0.5 && row < crowd.front - 0.5)) return null;
    if (this.grip >= 1) return "arrest";
    for (const other of this.bodies) {
      if (!other.active || Math.abs(other.row - row) > 2) continue;
      if (other.kind !== "car") continue;
      for (const along of CAR_CIRCLES) {
        const away = Math.hypot(other.x + Math.cos(other.facing) * along - x, other.row + Math.sin(other.facing) * along - row);
        if (away < BODY_REACH + 0.08) return "cruiser";
      }
    }
    for (const shot of this.shots) {
      if (!shot.active) continue;
      const away = Math.hypot(shot.x - x, shot.row - row);
      if (shot.kind === "round" ? shot.t > AIM && away < ROUND_REACH : shot.t >= FLIGHT && shot.t < FLIGHT + BLAST && away < BLAST_REACH) return "round";
    }
    return null;
  }

  #stepShot(shot: Shot, dt: number): void {
    const before = shot.t;
    shot.t += dt;
    if (shot.kind === "canister") {
      const t = Math.min(1, shot.t / FLIGHT);
      shot.x = mix(shot.fromX, shot.toX, t);
      shot.row = mix(shot.fromRow, shot.toRow, t);
      if (before < FLIGHT && shot.t >= FLIGHT) this.noise("thud");
      if (shot.t > FLIGHT + SMOKE) shot.active = false;
      return;
    }
    if (shot.t < AIM) return;
    if (before < AIM) this.noise("launch");
    const [dx, dy] = [shot.toX - shot.fromX, shot.toRow - shot.fromRow];
    const away = (shot.t - AIM) * ROUND_SPEED;
    const length = Math.hypot(dx, dy) || 1;
    shot.x = shot.fromX + (dx / length) * away;
    shot.row = shot.fromRow + (dy / length) * away;
    // Signs and umbrellas stop it, and nobody on our side gets hurt.
    const caught = this.friends.some((friend) => Math.hypot(friend.x - shot.x, friend.row - shot.row) < 0.45);
    if (caught) this.noise("thud");
    if (caught || away > ROUND_RANGE || Math.abs(shot.x) > HALF + 1) shot.active = false;
  }
}
