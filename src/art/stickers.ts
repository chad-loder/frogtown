import type { GraffitiSpot, Placed, Sticker, StickerStyle } from "../core/graffiti.ts";
import { type Brush, type Canvas, canvas } from "./brush.ts";
import { DRAWINGS } from "./drawings.ts";
import type { Hand } from "./fonts.ts";
import { letter, type Look, scribble, type Word } from "./lettering.ts";
import { Random } from "./random.ts";
import { PIECES, RARE, TAGS, THROW_UPS } from "./words.ts";

/** Pixels of the sheet per row on the wall. The sharpest phone shows about 76. */
export const DETAIL = 80;
const WIDTH = 2048;
/** Room around each, so that its neighbors do not shine through when it is drawn small. */
const MARGIN = 8;

type Palette = Pick<Look, "fill" | "ink" | "side" | "halo">;
const PALETTES: readonly Palette[] = [
  { fill: ["#ffe9f4", "#ff5fae", "#b5179e"], ink: "#1a1030", side: "#22d3e6", halo: "#fdf6ff" },
  // Silver that mirrors a horizon.
  { fill: ["#8fb4e8", "#f4f8ff", "#7d879c", "#d7deea"], ink: "#14121c", side: "#d8202f", halo: "#ffd93b" },
  { fill: ["#e6ffff", "#22d3e6", "#2457d6"], ink: "#0f1538", side: "#ff4fa3" },
  { fill: ["#f7ffd6", "#a4ec3a", "#1f9d55"], ink: "#10241a", side: "#8a2be2", halo: "#f4ffe6" },
  { fill: ["#fff3a8", "#ffb02e", "#f0353b"], ink: "#2a0f2e", side: "#6a1fb0", halo: "#fff8e6" },
  { fill: ["#f3e8ff", "#a76bff", "#4a1fb0"], ink: "#170d33", side: "#b7f04a" },
  { fill: ["#ffe0a8", "#ff6a3d", "#c81e5a"], ink: "#1d1230", side: "#1fc7b6", halo: "#eafffb" },
  { fill: ["#ffffff", "#fbeecb", "#f2a65a"], ink: "#15131b", side: "#e2322f" },
];
const DETAILS = ["melt", "bubbles", "fade", "shards"] as const;
const CLOUDS = ["#22d3e6", "#ffd93b", "#f7f4ee", "#ff8fc4"] as const;

interface Design {
  readonly name: string;
  readonly style: StickerStyle;
  readonly rare: boolean;
  readonly inked: boolean;
  readonly width: number;
  readonly height: number;
  /** Paints from 0, 0. */
  readonly paint: (g: Brush, random: Random) => void;
}

/** Everything this level can have on its walls: the usual words, and those its file asks for. */
function designs(ruler: Brush, random: Random, spots: readonly GraffitiSpot[]): Design[] {
  const all: Design[] = [];
  const add = (style: StickerStyle, name: string, rare: boolean): void => {
    // Each in two versions, so a word that does come back looks different.
    const at = Math.floor(random.next() * PALETTES.length);
    for (const version of [0, 1]) {
      const palette = PALETTES[(at + version * 3) % PALETTES.length] as Palette;
      const detail = random.pick(DETAILS);
      let word: Word;
      if (style === "tag") {
        word = scribble(ruler, name, version ? random.pick<Hand>(["marker", "blackletter"]) : "handstyle", 46, random);
      } else if (style === "throw-up") {
        const cloud = random.next() < 0.5 ? { cloud: random.pick(CLOUDS) } : {};
        word = letter(ruler, name, { hand: "bubble", ...palette, ...cloud, detail, wild: 1.3 }, 78, 270, random);
      } else {
        word = letter(ruler, name, { hand: version ? "bubble" : "wild", ...palette, detail }, 118, 620, random);
      }
      all.push({ name, style, rare, inked: style === "tag", ...word });
    }
  };
  for (const name of PIECES) add("piece", name, false);
  for (const name of THROW_UPS) add("throw-up", name, false);
  for (const name of TAGS) add("tag", name, false);
  for (const name of RARE) add("tag", name, true);
  for (const { style, text } of spots) {
    // It only appears where the file says, not among the rest.
    if (style !== "drawing" && !all.some((design) => design.style === style && design.name === text)) add(style, text, true);
  }
  for (const [name, { size: [width, height], paint, ...rest }] of Object.entries(DRAWINGS)) {
    all.push({ name, style: "drawing", rare: false, inked: "inked" in rest, width, height, paint });
  }
  return all;
}

/** Flakes and scratches. */
function wear(g: Brush, random: Random, width: number, height: number): void {
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < (width * height) / 900; i++) {
    g.globalAlpha = random.between(0.15, 0.6);
    g.fillRect(random.between(0, width), random.between(0, height), random.between(1, 4), random.between(1, 3));
  }
}

export interface StickerSheet<P> {
  picture: P;
  stickers: Sticker[];
}

/** The sheet, and what of it goes where on the walls. */
export interface Graffiti<P> {
  picture: P;
  placed: Placed[];
}

/** Paints each design once onto one transparent picture, in rows like books on shelves. */
export function paintStickers(seed: number, spots: readonly GraffitiSpot[]): StickerSheet<Canvas> {
  const random = new Random(seed + 77);
  const all = designs(canvas(1, 1), random, spots).sort((a, b) => b.height - a.height);
  let [x, y, shelf] = [0, 0, 0];
  const stickers = all.map(({ name, style, rare, inked, width, height }): Sticker => {
    const [w, h] = [Math.ceil(width), Math.ceil(height)];
    if (x + w + MARGIN > WIDTH) [x, y, shelf] = [0, y + shelf, 0];
    const sticker = { name, style, rare, inked, x, y, width: w, height: h };
    x += w + MARGIN;
    shelf = Math.max(shelf, h + MARGIN);
    return sticker;
  });
  const g = canvas(WIDTH, y + shelf);
  all.forEach((design, i) => {
    const spot = stickers[i] as Sticker;
    g.save();
    g.beginPath();
    g.rect(spot.x, spot.y, spot.width, spot.height);
    g.clip();
    g.translate(spot.x, spot.y);
    g.save();
    design.paint(g, random);
    g.restore();
    wear(g, random, spot.width, spot.height);
    g.restore();
  });
  return { picture: g.canvas, stickers };
}
