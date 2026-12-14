/** What a track is like, written by scripts/music.ts next to its recordings. */
export interface TrackInfo {
  readonly bpm: number;
  readonly bars: number;
  /** The bar to go to for the chorus. Before it is a verse. */
  readonly chorus: number;
  /** The layers go on this many seconds past both of their ends. */
  readonly past: number;
  /** How much louder it was before it was recorded. The compressor is set for that. */
  readonly loud: number;
  /** For each bar, the notes of its chord: 0 is C, 11 is B. */
  readonly chords: readonly (readonly number[])[];
  /** What repeats the notes the player makes. */
  readonly echo: { readonly beats: number; readonly feedback: number };
  /** The notes in the file of single notes, as MIDI numbers, and the seconds from each to the next. */
  readonly notes: readonly number[];
  readonly noteSeconds: number;
  /** How long each file is, in seconds. */
  readonly seconds: Readonly<Record<string, number>>;
}

export const BEATS_PER_BAR = 4;

/** Turns seconds of the audio clock into beats and back, through changes of tempo. */
export class BeatClock {
  #time: number;
  #beat = 0;
  #perSecond: number;
  #next: { readonly time: number; readonly beat: number; readonly perSecond: number } | null = null;

  /** `start` is when beat 0 is. */
  constructor(start: number, bpm: number) {
    this.#time = start;
    this.#perSecond = bpm / 60;
  }

  beatAt(time: number): number {
    const next = this.#next;
    return next && time >= next.time ? next.beat + (time - next.time) * next.perSecond : this.#beat + (time - this.#time) * this.#perSecond;
  }

  timeOf(beat: number): number {
    const next = this.#next;
    return next && beat >= next.beat ? next.time + (beat - next.beat) / next.perSecond : this.#time + (beat - this.#beat) / this.#perSecond;
  }

  /** The first beat from this time on that is a multiple of `grid`: 1/4 for a sixteenth note, 4 for a bar. */
  next(time: number, grid: number): number {
    return Math.max(0, Math.ceil(this.beatAt(time) / grid - 1e-6) * grid);
  }

  /** From this beat on, which is still to come. One change at a time. */
  change(beat: number, bpm: number): void {
    if (this.#next && this.#next.beat < beat) ({ time: this.#time, beat: this.#beat, perSecond: this.#perSecond } = { ...this.#next });
    const time = this.#time + (beat - this.#beat) / this.#perSecond;
    this.#next = { time, beat, perSecond: bpm / 60 };
  }
}

/** Where in the song the music is, which can jump to another bar of it. */
export class SongPosition {
  #ahead = 0;
  #jump: { readonly beat: number; readonly ahead: number } | null = null;

  /** The beat of the song that is heard at this beat of the clock. */
  at(beat: number): number {
    return beat + (this.#jump && beat >= this.#jump.beat ? this.#jump.ahead : this.#ahead);
  }

  /** Whether a jump is still to come at this beat. */
  pending(beat: number): boolean {
    return this.#jump !== null && this.#jump.beat > beat;
  }

  /** At this beat of the clock, which is still to come, go on from that beat of the song. */
  jump(beat: number, to: number): void {
    if (this.#jump && this.#jump.beat < beat) this.#ahead = this.#jump.ahead;
    this.#jump = { beat, ahead: to - beat };
  }
}

/** The lowest and the highest note a hop plays, as MIDI numbers. */
const [LOW, HIGH] = [62, 93];

/** The note for a hop on this beat of the song: always one of the chord's, and higher the longer the streak. At the top it turns around. */
export function noteFor({ chords }: Pick<TrackInfo, "chords">, beat: number, streak: number): number {
  const chord = chords[Math.floor(beat / BEATS_PER_BAR + 1e-6) % chords.length] ?? [0];
  const ladder = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i).filter((note) => chord.includes(note % 12));
  const turn = Math.max(1, (ladder.length - 1) * 2);
  const at = streak % turn;
  return ladder[at < ladder.length ? at : turn - at] ?? LOW;
}

/** The layers in the order they come in, and how much has to be going on for each. A hop to a new row counts 1. */
export const LAYERS = ["base", "bass", "drums", "arp", "lead"] as const;
export type Layer = (typeof LAYERS)[number];
const NEEDS = [0, 3, 8, 14, 21];
/** How much a close call adds, and every eighth hop of a streak. */
const THRILL = 3;

/** Goes up with everything the player gets done, and back to nothing with a death. */
export class Energy {
  #points = 0;

  get layers(): number {
    return NEEDS.filter((need) => this.#points >= need).length;
  }

  hop(): void {
    this.#points++;
  }

  thrill(): void {
    this.#points += THRILL;
  }

  /** Everything at once. */
  drop(): void {
    this.#points = Math.max(this.#points, NEEDS.at(-1) as number);
  }

  lose(): void {
    this.#points = 0;
  }
}

/** Where everything comes in at once: at the checkpoints, or without any after each third of the way. */
export const drops = (length: number, checkpoints: readonly number[]): readonly number[] =>
  checkpoints.length ? checkpoints : [Math.round(length / 3), Math.round((length * 2) / 3)];
