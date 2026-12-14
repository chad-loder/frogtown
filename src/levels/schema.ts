import { TRACKS } from "../audio/music/tracks.ts";
import * as v from "valibot";
import { CARS, PROPS, RIDES, SWIMMERS, TRAINS } from "../core/movers.ts";
import { STYLES } from "../core/graffiti.ts";
import { DRAWINGS } from "../art/drawings.ts";
import { COLUMNS } from "../core/world.ts";
import { SCENES } from "../story/scenes.ts";

const names = <T extends string>(of: Record<T, unknown>): T[] => Object.keys(of) as T[];

const oneOf = <T extends string>(of: Record<T, unknown>) => v.pipe(v.array(v.picklist(names(of))), v.nonEmpty());

const whole = (least: number) => v.pipe(v.number(), v.integer(), v.minValue(least));

const range = <T extends v.GenericSchema<number, number>>(value: T) =>
  v.pipe(
    v.strictTuple([value, value]),
    v.check(([low, high]) => low <= high, "The first number must not be larger than the second"),
  );

const traffic = {
  /** The least open space between one and the next, in columns. Left out, the difficulty decides. */
  gap: v.optional(v.pipe(v.number(), v.minValue(0.4), v.maxValue(90))),
  /** Columns per second, from easiest to hardest. */
  speed: range(v.pipe(v.number(), v.minValue(0.2), v.maxValue(14))),
};

const LaneSchema = v.variant("kind", [
  /**
   * Safe apart from chasms. `blocks` draws the row from left to right: # is blocked, _ is a chasm, . is open,
   * and = is a torn joint: cars roll over it, but a frog falls in.
   */
  v.strictObject({
    kind: v.literal("ground"),
    blocks: v.optional(
      v.pipe(
        v.string(),
        v.regex(/^[.#_=]*$/, "Use only #, _, = and ."),
        v.length(COLUMNS, `Must be ${COLUMNS} characters, one per column`),
        v.includes(".", "Leave at least one column open"),
      ),
    ),
    prop: v.optional(v.picklist(PROPS), "barrier"),
  }),
  /** In these three the movers kill. Frogs swim, so the river itself is safe. */
  v.strictObject({ kind: v.literal("road"), movers: oneOf(CARS), ...traffic }),
  v.strictObject({ kind: v.literal("rail"), movers: oneOf(TRAINS), ...traffic }),
  v.strictObject({ kind: v.literal("river"), movers: oneOf(SWIMMERS), ...traffic }),
  /** Toxic: deadly unless riding something. */
  v.strictObject({ kind: v.literal("sludge"), movers: oneOf(RIDES), ...traffic }),
]);

/** A lane's name, or the name and how many of it in a row: ["traffic", 3] is three lanes with nowhere safe between. */
const RowsSchema = v.pipe(
  v.array(v.union([v.string(), v.strictTuple([v.string(), whole(1)])], 'Use a lane\'s name, or ["name", 3] for three in a row')),
  v.nonEmpty(),
  v.transform((rows) => rows.flatMap((row) => (typeof row === "string" ? [row] : Array<string>(row[1]).fill(row[0])))),
);

/** How hard a level gets in the end, from 0 to 1. The names are there so nobody has to remember numbers. */
const DIFFICULTY = { easy: 0.35, normal: 0.65, hard: 1 } as const;
const DifficultySchema = v.union([
  v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  v.pipe(v.picklist(names(DIFFICULTY)), v.transform((name): number => DIFFICULTY[name])),
], `Use a number from 0 to 1, or one of: ${names(DIFFICULTY).join(", ")}`);

/** Graffiti in an exact place. Everything else on the walls is chosen by the game. */
const GraffitiSchema = v.pipe(
  v.strictObject({
    /** The words, or for a drawing its name. */
    text: v.pipe(v.string(), v.nonEmpty(), v.maxLength(24)),
    style: v.optional(v.picklist(STYLES), "tag"),
    row: whole(0),
    side: v.picklist(["left", "right"]),
    /** How far up the wall its middle is, from 0 to 1. Upright phones only show the part below 0.42. */
    height: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(1)), 0.2),
    size: v.optional(v.pipe(v.number(), v.minValue(0.3), v.maxValue(2)), 1),
    /** 1 is always there, 0.1 on one visit in ten. */
    chance: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(1)), 1),
  }),
  v.check(
    ({ style, text }) => style !== "drawing" || Object.hasOwn(DRAWINGS, text),
    `There is no such drawing. There are: ${Object.keys(DRAWINGS).join(", ")}`,
  ),
);

/** Short enough to read on a sign. */
const PlaceSchema = v.pipe(v.string(), v.nonEmpty(), v.maxLength(16));

const RouteSchema = v.optional(v.pipe(v.string(), v.regex(/^\d{1,3}$/)));

const RowSchema = v.pipe(v.number(), v.minValue(0));

/** The chain that comes out of a riot line. Both change how hard it is, the number of pigs the most. */
const cordon = {
  /** How many there are. Five leave a way around, seven reach from wall to wall. */
  pigs: v.optional(v.pipe(whole(4), v.maxValue(8)), 6),
  /** Columns per second of its sweep. */
  sweep: v.optional(v.pipe(v.number(), v.minValue(0.5), v.maxValue(8)), 2.2),
};

/** What moves freely over a street instead of along a lane. The rules are in src/core/street.ts. */
const StreetSchema = v.strictObject({
  /** A march that fills these rows from wall to wall, and walks until its front is at `to`. It carries and protects the frog. */
  crowds: v.optional(v.array(v.strictObject({ rows: v.strictTuple([whole(-4), whole(1)]), to: whole(1) })), []),
  /** Riot lines from wall to wall. `slant` is how many rows further each column stands: 0 is straight across. A wedge points at the crowd. */
  lines: v.optional(v.array(v.strictObject({ row: whole(6), shape: v.optional(v.picklist(["line", "wedge"]), "line"), slant: v.optional(v.pipe(v.number(), v.minValue(-0.7), v.maxValue(0.7)), 0), ...cordon })), []),
  /** They walk along these places, [column, row], there and back. `speed` is in columns per second. */
  patrols: v.optional(
    v.array(
      v.strictObject({
        shape: v.picklist(["pair", "echelon", "wedge", "car"]),
        route: v.pipe(v.array(v.strictTuple([v.pipe(v.number(), v.minValue(-5), v.maxValue(5)), RowSchema])), v.minLength(2)),
        speed: v.pipe(v.number(), v.minValue(0.2), v.maxValue(5)),
      }),
    ),
    [],
  ),
  /** An arrest team that comes from behind when the frog reaches `from`, and gives up at `to`. */
  chases: v.optional(v.array(v.strictObject({ from: whole(6), to: whole(7), speed: v.pipe(v.number(), v.minValue(0.5), v.maxValue(5)) })), []),
});

const LevelSchema = v.pipe(
  v.strictObject({
    name: v.pipe(v.string(), v.nonEmpty()),
    /** What to do, in a few words. Shown when the level begins. */
    goal: v.pipe(v.string(), v.nonEmpty(), v.maxLength(70)),
    /** The scene before it, from src/story/scenes.ts. */
    intro: v.optional(v.picklist(names(SCENES))),
    /** The scene after it. */
    outro: v.optional(v.picklist(names(SCENES))),
    /** Left out, there is none. */
    music: v.optional(v.picklist(names(TRACKS))),
    /** Picks the random details. Another number gives another mix of the same level. */
    seed: v.pipe(v.number(), v.integer()),
    /** How hard it gets in the end, and where it starts. Left out, its place among the levels decides (slope.ts). */
    difficulty: v.optional(DifficultySchema, "normal"),
    start: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(1)), 0),
    /** It levels off: after this many rows it is about two thirds of the way there. */
    rise: v.optional(v.pipe(v.number(), v.minValue(1)), 40),
    /** Rows from the start to the finish. */
    length: whole(10),
    /** Rows to start again from once the frog has been there. They must be open ground. */
    checkpoints: v.optional(v.array(whole(1)), []),
    /** The finish is only this column of the last row, because somebody is waiting there. Left out, all of the row is. */
    meet: v.optional(v.pipe(v.number(), v.integer(), v.minValue(-3), v.maxValue(3))),
    /** On the freeway sign over the finish. */
    exit: PlaceSchema,
    /** State route number on that sign, if it is a freeway. */
    route: RouteSchema,
    /** Concrete, or the wild stretch where the river has islands of cobble and reeds. */
    bed: v.optional(v.picklist(["concrete", "wild", "street", "bridge"]), "concrete"),
    light: v.optional(v.picklist(["golden", "sunset", "dusk", "neon"]), "sunset"),
    bridges: v.optional(
      v.array(
        v.strictObject({
          row: whole(0),
          name: PlaceSchema,
          route: RouteSchema,
          /** White arches with a road, or a narrow footbridge of orange steel. */
          look: v.optional(v.picklist(["arches", "truss"]), "arches"),
        }),
      ),
      [],
    ),
    street: v.optional(StreetSchema),
    /**
     * Traffic up and down the street: each entry is one direction, with its one or two columns. Below 0 they come toward
     * the frog. Where `blocks` closes a lane, its cars merge into the other. Rules: src/core/avenue.ts.
     */
    avenue: v.optional(
      v.array(
        v.strictObject({
          columns: v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(-3), v.maxValue(3))), v.minLength(1), v.maxLength(2)),
          /** Rows per second. */
          speed: v.pipe(v.number(), v.check((speed) => Math.abs(speed) >= 0.5 && Math.abs(speed) <= 9, "Between 0.5 and 9, either way")),
          /** The least and the most open rows between one car and the next in either lane. */
          gap: range(v.pipe(v.number(), v.minValue(1.5), v.maxValue(40))),
        }),
      ),
      [],
    ),
    graffiti: v.optional(v.array(GraffitiSchema), []),
    /** Reusable lanes by name. */
    lanes: v.record(v.string(), LaneSchema),
    /** The rows in order from the start, as lane names. The last section repeats until the finish. */
    sections: v.pipe(
      v.array(
        v.strictObject({
          repeat: v.optional(whole(1), 1),
          rows: RowsSchema,
        }),
      ),
      v.nonEmpty(),
    ),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const { lanes, sections } = dataset.value;
    const unknown = new Set(sections.flatMap((section) => section.rows).filter((name) => !Object.hasOwn(lanes, name)));
    for (const name of unknown) addIssue({ message: `No lane is called "${name}". There are: ${Object.keys(lanes).join(", ")}` });
    const start = lanes[sections[0]?.rows[0] ?? ""];
    const last = sections.at(-1)?.rows ?? [];
    if (!last.some((name) => lanes[name]?.kind === "ground")) {
      addIssue({ message: "The last section needs a ground row: it repeats, and nobody can hop forever" });
    }
    const opening = sections.flatMap(({ repeat, rows }) => Array.from({ length: repeat }, () => rows).flat());
    for (const [name, lane] of Object.entries(lanes)) {
      if (lane.kind !== "ground" || lane.prop !== "squad") continue;
      const parked = lane.blocks?.match(/#+/g)?.every((run) => run.length % 3 === 0);
      if (!parked) addIssue({ message: `"${name}": a parked car is three blocks wide` });
    }
    for (const { rows: [back, front], to } of dataset.value.street?.crowds ?? []) {
      if (front <= back || to < front) addIssue({ message: "A crowd needs its rows from back to front, and a `to` ahead of them" });
      for (let row = Math.max(0, back); row <= to + 1; row++) {
        const lane = lanes[opening[row] ?? ""];
        if (lane?.kind !== "ground" || lane.blocks) addIssue({ message: `The crowd cannot walk over row ${row}` });
      }
    }
    for (const row of dataset.value.checkpoints) {
      const lane = lanes[opening[row] ?? ""];
      if (lane?.kind !== "ground" || lane.blocks) addIssue({ message: `The checkpoint at row ${row} must be open ground written out in the sections` });
    }
    if (start && start.kind !== "ground") addIssue({ message: "The first row must be ground: the frog starts there" });
  }),
);

export type Level = v.InferOutput<typeof LevelSchema>;
export type LaneSpec = v.InferOutput<typeof LaneSchema>;

/** Checks a level file once, when it loads. Everything after this can trust it. */
export function parseLevel(file: unknown): Level {
  const result = v.safeParse(LevelSchema, file);
  if (!result.success) throw new Error(`Level file has mistakes:\n${v.summarize(result.issues)}`);
  return result.output;
}
