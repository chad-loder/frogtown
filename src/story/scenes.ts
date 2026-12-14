import type { Sound } from "../audio/sounds.ts";

/**
 * Short drawn scenes that can play before or after a level. To add one: draw `<name>.svg`, 360 by 640 with what matters in the
 * middle, add it here, and name it as `intro` or `outro` in a level file.
 *
 * Each line of text starts a beat. The drawing can follow them with `animation-delay: var(--beat-0)` and so on, so the
 * timing is only written down here.
 */
export interface Scene {
  /** The drawing as text. It becomes part of the page, so it can use the game's fonts. */
  readonly art: () => Promise<{ default: string }>;
  /** What there is to see, for those who cannot. */
  readonly alt: string;
  /** `at` is in seconds from the start. Without `who` it is the storyteller. */
  readonly lines: readonly { readonly at: number; readonly who?: string; readonly text: string }[];
  /** How long all of it takes, in seconds. */
  readonly seconds: number;
  readonly sound?: Sound;
}

export const SCENES = {
  home: {
    art: () => import("./home.svg?raw"),
    alt: "A frog sits on the couch in its small, cozy living room and watches the news about frogs being kidnapped.",
    sound: "newsJingle",
    lines: [
      { at: 0, text: "Frogtown, Los Angeles. A quiet night in." },
      { at: 3, who: "News", text: "Breaking: another frog has vanished from the river tonight." },
      { at: 7, who: "News", text: "Neighbors saw masked men and an unmarked van." },
      { at: 10.8, who: "Officials", text: "“What frogs?”" },
      { at: 13.4, who: "You", text: "Those are my friends." },
    ],
    seconds: 16.8,
  },
  frutera: {
    art: () => import("./frutera.svg?raw"),
    alt: "At the end of the bridge, a frog in a straw hat stands by her fruit cart, under a rainbow umbrella and the flag of Guatemala. She gives you a cup of pineapple with chile and lime. At the end you pull a black mask over your face.",
    lines: [
      { at: 0, who: "Fruit vendor", text: "¡Ay, corazón! You ran across all that? Come here. Eat something." },
      { at: 4.4, who: "Fruit vendor", text: "Piña, con chile y limón. No, no, put your money away." },
      { at: 8.6, who: "Fruit vendor", text: "ICE has been kidnapping frogs all week. From the river. From the bus stop." },
      { at: 13.4, who: "Fruit vendor", text: "They take them to MDC, on Alameda. Everybody is out there tonight." },
      { at: 18, who: "You", text: "Then that’s where I’m going." },
      { at: 20.6, who: "Fruit vendor", text: "Tené cuidado, mi amor. And take some for your friends." },
    ],
    seconds: 26.4,
  },
} as const satisfies Record<string, Scene>;

export type SceneName = keyof typeof SCENES;
