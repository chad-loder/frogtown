import type { Mover } from "../core/movers.ts";
import { arrival, HALF_COLUMNS, type Killer, type LaneKind, SHOWN_FROM, type World } from "../core/world.ts";
import { BITES } from "../core/timing.ts";
import type { Noise } from "../core/street.ts";
import type { Sound, Sounds } from "./sounds.ts";

const DEATH: Record<Killer, Sound> = {
  sedan: "carDeath",
  pickup: "carDeath",
  cruiser: "carDeath",
  train: "trainDeath",
  gator: "gatorDeath",
  couch: "sludgeDeath",
  trunk: "sludgeDeath",
  sludge: "sludgeDeath",
  chasm: "fall",
  arrest: "arrested",
  round: "bonk",
};
const STREET: Record<Noise, Sound> = { path: "croak", rally: "rally", sweep: "whistle", opening: "shuffle", launch: "launch", thud: "thud", chase: "siren" };
/** When, in each of these, the squishy part comes: in seconds from the start. */
const SQUISH: Partial<Record<Sound, number>> = { carDeath: 0.02, gatorDeath: BITES[1], trainDeath: 0.04 };
const CLOSE_CALL: Partial<Record<Mover, Sound>> = {
  sedan: "carPassing",
  pickup: "carPassing",
  cruiser: "whoop",
  train: "trainPassing",
  gator: "gatorMiss",
};
const LANDING: Record<LaneKind, Sound> = {
  ground: "landDry",
  road: "landDry",
  rail: "landRail",
  river: "splash",
  sludge: "landSoft",
};
/** A streak climbs this scale, in semitones. No two of its notes clash. */
const SCALE = [0, 3, 5, 7, 10];
/** Seconds between a train's horn and the train, and how many rows ahead it is heard. */
const TRAIN_HORN_LEAD = 1.6;
const TRAIN_HORN_ROWS = 4;

export function landing(from: LaneKind, to: LaneKind): Sound {
  if (from === "river") return to === "river" ? "paddle" : "splash";
  return LANDING[to];
}

/** Watches the game and plays what happens in it. Call `update` after every tick. */
export class Cues {
  readonly #world: World;
  readonly #sounds: Pick<Sounds, "play">;
  /** Whether the music plays the streaks, in its own key and on the beat. */
  readonly #inMusic: () => boolean;
  #hopping = false;
  #alive = true;
  #from: LaneKind = "ground";
  #trainDue = false;
  #streak = 0;

  constructor(world: World, sounds: Pick<Sounds, "play">, inMusic = (): boolean => false) {
    this.#world = world;
    this.#sounds = sounds;
    this.#inMusic = inMusic;
  }

  update(): void {
    const world = this.#world;
    const { frog } = world;
    const side = frog.x / (HALF_COLUMNS + 1);
    // Nothing sounds quite the same twice.
    const vary = (sound: Sound, delay = 0): void =>
      this.#sounds.play(sound, 0.93 + Math.random() * 0.14, side, delay);

    if (world.hopping && !this.#hopping) {
      this.#from = world.lane(Math.round(frog.prevRow)).kind;
      vary("hop");
    }
    if (world.alive && this.#hopping && !world.hopping) vary(landing(this.#from, world.lane(frog.row).kind));
    if (world.streak > this.#streak && world.streak >= SHOWN_FROM && !this.#inMusic()) {
      const step = Math.min(world.streak - SHOWN_FROM, SCALE.length * 3 - 1);
      const note = (SCALE[step % SCALE.length] as number) + 12 * Math.floor(step / SCALE.length);
      this.#sounds.play("ping", 2 ** (note / 12), side);
    }
    this.#streak = world.streak;
    if (world.closeCall) {
      const sound = CLOSE_CALL[world.closeCall];
      if (sound) vary(sound);
    }
    if (world.honked) vary("honk");
    if (this.#alive && world.killer) {
      const death = DEATH[world.killer];
      vary(death);
      const squish = SQUISH[death];
      if (squish !== undefined) vary("squish", squish);
    }
    if (world.street && world.alive && !world.finished) for (const noise of world.street.noises) vary(STREET[noise]);
    this.#hopping = world.hopping;
    this.#alive = world.alive;

    let due = false;
    for (let row = Math.round(frog.row); row <= frog.row + TRAIN_HORN_ROWS; row++) {
      const lane = world.lane(row);
      if (lane.kind !== "rail") continue;
      const seconds = arrival(lane, world.time);
      if (seconds > 0 && seconds < TRAIN_HORN_LEAD) due = true;
      if (due && !this.#trainDue) this.#sounds.play("trainComing", 1, -Math.sign(lane.speed) * 0.7);
    }
    this.#trainDue = due;
  }
}
