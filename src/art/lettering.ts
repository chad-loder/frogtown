import { type Brush, canvas } from "./brush.ts";
import type { Hand } from "./fonts.ts";
import type { Random } from "./random.ts";

type Fill = CanvasGradient | string;
type Detail = "melt" | "bubbles" | "fade" | "shards" | "plain";

/** How a word is painted. Back to front: cloud, halo, sides, outline, and then the faces of the letters. */
export interface Look {
  readonly hand: Hand;
  /** From the top of the letters to the bottom, or anything that depends on the size of the word. */
  readonly fill: readonly string[] | ((g: Brush, width: number, height: number) => Fill);
  readonly ink: string;
  /** The sides of the letters, which makes them stand out from the wall. */
  readonly side: string;
  readonly halo?: string;
  readonly cloud?: string;
  readonly detail: Detail;
  /** How far the letters lean and jump about. 1 is usual. */
  readonly wild?: number;
}

interface Letter {
  readonly text: string;
  readonly x: number;
  /** Middle of the letter. */
  readonly y: number;
  readonly turn: number;
  readonly wide: number;
  readonly tall: number;
}

export interface Word {
  readonly width: number;
  readonly height: number;
  /** Paints from 0, 0. */
  readonly paint: (g: Brush, random: Random) => void;
}

/** How tall capitals are in the fonts used here, for a font size of 1. */
const CAPITALS = 0.72;
/** Room around the letters for outline, sides and stars. */
const ROOM = 0.3;
const DRIPS = 26;

/**
 * The faces of the letters are painted here first, because only a picture can be painted on without going over its edge.
 * All faces of a word go side by side, so that they do not paint over each other.
 */
let easel: Brush | undefined;
const EASEL = [1024, 512] as const;

/** A four-pointed glint. */
function star(g: Brush, x: number, y: number, size: number): void {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const reach = i % 2 ? size * 0.2 : size;
    g.lineTo(x + Math.sin((i * Math.PI) / 4) * reach, y - Math.cos((i * Math.PI) / 4) * reach);
  }
  g.closePath();
  g.fill();
}

/** What is inside the letters, over a face that is `width` by `size` around 0, 0. */
function decorate(g: Brush, random: Random, detail: Detail, width: number, size: number, dark: string): void {
  const [left, half] = [-width / 2, (size * CAPITALS) / 2];
  g.fillStyle = dark;
  if (detail === "melt") {
    // The lower color runs down from a wavy edge.
    g.globalAlpha = 0.75;
    g.beginPath();
    g.moveTo(left - size, half * 2);
    g.lineTo(left - size, half * 0.35);
    for (let x = left; x < -left + size * 0.2; x += size * 0.16) {
      const deep = random.between(0.1, 0.55) * half;
      g.quadraticCurveTo(x + size * 0.04, half * 0.2 - deep, x + size * 0.08, half * 0.3);
      g.quadraticCurveTo(x + size * 0.12, half * 0.3 + deep, x + size * 0.16, half * 0.3);
    }
    g.lineTo(size * 2, half * 2);
    g.fill();
  } else if (detail === "bubbles") {
    for (let i = 0; i < 7; i++) {
      g.globalAlpha = random.between(0.35, 0.8);
      g.beginPath();
      g.arc(random.between(left, -left), random.between(0, half * 1.1), random.between(0.03, 0.1) * size, 0, 7);
      g.fill();
    }
  } else if (detail === "fade") {
    // Specks of spray that get denser toward the foot.
    g.globalAlpha = 0.6;
    for (let i = 0; i < 46; i++) {
      const down = Math.sqrt(random.next());
      g.beginPath();
      g.arc(random.between(left, -left), half * (down * 1.6 - 0.5), size * 0.035 * down, 0, 7);
      g.fill();
    }
  } else if (detail === "shards") {
    g.globalAlpha = 0.5;
    for (let i = 0; i < 3; i++) {
      const [x, y] = [random.between(left, -left), random.between(-half, half)];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + random.between(0.1, 0.45) * size, y - random.between(0, 0.3) * size);
      g.lineTo(x + random.between(0.1, 0.4) * size, y + random.between(0.1, 0.35) * size);
      g.fill();
    }
  }
  g.globalAlpha = 1;
}

/** One line of letters, each at its own angle and leaning on the next. */
function line(ruler: Brush, text: string, hand: Hand, size: number, top: number, wild: number, random: Random): { letters: Letter[]; width: number } {
  ruler.font = `${size}px ${hand}`;
  const letters: Letter[] = [];
  let x = 0;
  [...text].forEach((character, i) => {
    if (character === " ") {
      x += size * 0.24;
      return;
    }
    // The first and the last are the biggest, as on a real throw-up.
    const ends = i === 0 || i === text.length - 1 ? 0.12 : 0;
    const wide = 1 + random.between(-0.04, 0.1) * wild + ends * 0.5;
    const advance = ruler.measureText(character).width * wide;
    letters.push({
      text: character,
      x: x + advance / 2,
      y: top + (size * CAPITALS) / 2 + random.between(-0.05, 0.05) * wild * size,
      turn: random.between(-0.11, 0.11) * wild,
      wide,
      tall: 1 + random.between(-0.04, 0.08) * wild + ends * wild,
    });
    // Punctuation needs its own place. Everything else overlaps.
    x += advance * (/[.,!]/.test(character) ? 1 : 0.95);
  });
  return { letters, width: x };
}

/** A long slogan goes on two lines, split where they come out most alike. */
function split(text: string): string[] {
  if (text.length < 12) return [text];
  const spaces = [...text].flatMap((character, i) => (character === " " ? [i] : []));
  if (spaces.length === 0) return [text];
  const middle = spaces.reduce((best, at) => (Math.abs(at - text.length / 2) < Math.abs(best - text.length / 2) ? at : best));
  return [text.slice(0, middle), text.slice(middle + 1)];
}

/** Plans a word in letters `tall` pixels high over all its lines, and no wider than `most`. */
export function letter(ruler: Brush, text: string, look: Look, tall: number, most: number, random: Random): Word {
  const rows = split(text);
  const size = tall / CAPITALS / (rows.length === 1 ? 1 : rows.length * 1.16);
  const step = size * CAPITALS * 1.2;
  const room = size * ROOM;
  const { wild = 1, hand, ink, side, halo, cloud, detail, fill } = look;
  const lines = rows.map((row, i) => line(ruler, row, hand, size, room + i * step, wild, random));
  const natural = Math.max(...lines.map(({ width }) => width));
  const squeeze = Math.min(1.1, (most - room * 2) / natural);
  const letters = lines.flatMap(({ letters, width }) => letters.map((one) => ({ ...one, x: room + (one.x + (natural - width) / 2) * squeeze, wide: one.wide * squeeze })));
  const [width, high] = [natural * squeeze + room * 2, step * (rows.length - 1) + size * CAPITALS + room * 2 + size * 0.06];
  const deep = size * 0.11;

  const each = (g: Brush, act: (one: Letter) => void, dx = 0, dy = 0): void => {
    for (const one of letters) {
      g.save();
      g.translate(one.x + dx, one.y + dy);
      g.rotate(one.turn);
      g.scale(one.wide, one.tall);
      act(one);
      g.restore();
    }
  };
  const foot = (size * CAPITALS) / 2;

  const paint = (g: Brush, random: Random): void => {
    const face = (easel ??= canvas(...EASEL));
    for (const brush of [g, face]) {
      brush.font = `${size}px ${hand}`;
      brush.textAlign = "center";
      brush.lineJoin = brush.lineCap = "round";
    }
    const outline = (color: string, wide: number, dx = 0, dy = 0): void => {
      g.strokeStyle = color;
      g.lineWidth = size * wide;
      each(g, ({ text }) => g.strokeText(text, 0, foot), dx, dy);
    };

    if (cloud) {
      const puffs = letters.flatMap(({ x, y }) =>
        [0, 1, 2].map(() => {
        const radius = random.between(0.26, 0.36) * size;
        // Not over the edge of the sticker, where it would be cut off.
        const within = (at: number, most: number): number => Math.max(radius + size * 0.05, Math.min(most - radius - size * 0.05, at));
        return [within(x + random.between(-0.3, 0.3) * size, width), within(y + random.between(-0.25, 0.25) * size, high), radius] as const;
      }));
      for (const [color, more] of [[ink, size * 0.035], [cloud, 0]] as const) {
        g.fillStyle = color;
        for (const [x, y, radius] of puffs) {
          g.beginPath();
          g.arc(x, y, radius + more, 0, 7);
          g.fill();
        }
      }
    }
    // Outlines are what takes time here, so each layer has as few as it can.
    if (halo) outline(halo, 0.42, deep / 2, deep / 2);

    // Runs of paint, from under the letters.
    g.strokeStyle = g.fillStyle = ink;
    for (const { x, y } of letters) {
      if (random.next() < 0.45) continue;
      const [at, end] = [x + random.between(-0.2, 0.2) * size, y + foot + deep + random.between(10, DRIPS)];
      g.lineWidth = random.between(2, 4);
      g.beginPath();
      g.moveTo(at, y);
      g.lineTo(at, end);
      g.stroke();
      g.beginPath();
      g.arc(at, end, g.lineWidth * 0.75, 0, 7);
      g.fill();
    }

    // The sides: the letters again and again, each time a little closer.
    for (const along of [1, 0.5]) outline(ink, 0.19, deep * along, deep * along);
    for (const along of [1, 0.67, 0.33]) outline(side, 0.11, deep * along, deep * along);

    const paintFill = typeof fill === "function" ? fill(face, width, high) : undefined;
    const dark = typeof fill === "function" ? side : (fill.at(-1) as string);
    const [cellWide, cellHigh] = [Math.ceil(size * 1.4), Math.ceil(size * 1.2)];
    const perRow = Math.floor(EASEL[0] / cellWide);
    // Where each face is on the easel, and where its corner goes in the word.
    const cells = letters.map(({ x, y }, i) => ({
      left: (i % perRow) * cellWide, top: Math.floor(i / perRow) * cellHigh, x: Math.round(x - cellWide / 2), y: Math.round(y - cellHigh / 2),
    }));
    face.clearRect(0, 0, ...EASEL);
    letters.forEach((one, i) => {
      const cell = cells[i] as (typeof cells)[number];
      const { x, y } = one;
      face.save();
      face.beginPath();
      face.rect(cell.left, cell.top, cellWide, cellHigh);
      face.clip();
      // From here on in the word's own measures.
      face.translate(cell.left - cell.x, cell.top - cell.y);
      let color = paintFill;
      if (!color) {
        const shades = face.createLinearGradient(0, y - foot, 0, y + foot);
        (fill as readonly string[]).forEach((shade, i, all) => shades.addColorStop(i / (all.length - 1), shade));
        color = shades;
      }
      face.save();
      // The letter's shape, a bit fatter and rounder than the font has it.
      face.translate(x, y);
      face.rotate(one.turn);
      face.scale(one.wide, one.tall);
      face.lineWidth = size * 0.05;
      face.strokeStyle = face.fillStyle = "#fff";
      face.strokeText(one.text, 0, foot);
      face.fillText(one.text, 0, foot);
      // From here on only within it.
      face.globalCompositeOperation = "source-atop";
      face.save();
      face.setTransform(1, 0, 0, 1, cell.left - cell.x, cell.top - cell.y);
      face.fillStyle = color;
      face.fillRect(cell.x, cell.y, cellWide, cellHigh);
      face.restore();
      const across = face.measureText(one.text).width;
      decorate(face, random, detail, across, size, dark);
      // Shade inside the lower right edges, and shine inside the upper left ones.
      face.lineWidth = size * 0.06;
      face.strokeStyle = "rgb(10 4 30 / 28%)";
      face.strokeText(one.text, -size * 0.02, foot - size * 0.025);
      face.lineWidth = size * 0.028;
      face.strokeStyle = "rgb(255 255 255 / 90%)";
      face.strokeText(one.text, size * 0.022, foot + size * 0.026);
      face.restore();
      face.restore();
    });
    letters.forEach((one, i) => {
      const { left, top, x, y } = cells[i] as (typeof cells)[number];
      g.save();
      g.translate(one.x, one.y);
      g.rotate(one.turn);
      g.scale(one.wide, one.tall);
      g.strokeStyle = ink;
      g.lineWidth = size * 0.15;
      g.strokeText(one.text, 0, foot);
      g.restore();
      g.drawImage(face.canvas, left, top, cellWide, cellHigh, x, y, cellWide, cellHigh);
    });

    g.fillStyle = "#fff";
    for (const one of [letters[0], letters.at(-1)]) {
      if (one && random.next() < 0.7) star(g, one.x + random.between(-0.3, 0.3) * size, one.y - foot * random.between(0.8, 1), size * random.between(0.13, 0.22));
    }
  };
  return { width, height: high + DRIPS * 0.6, paint };
}

/** A quick one-line signature in white paint, to be given its color on the wall. */
export function scribble(ruler: Brush, text: string, hand: Hand, size: number, random: Random): Word {
  const { letters, width } = line(ruler, text, hand, size, 18, 0.9, random);
  const [left, high] = [16, 18 + size * CAPITALS + 24];
  const flourish = random.pick(["none", "line", "arrow", "quotes", "halo", "star"] as const);
  const spray = hand === "handstyle";
  return {
    width: width + left * 2 + 14,
    height: high,
    paint(g, random) {
      g.fillStyle = g.strokeStyle = "#fff";
      g.lineCap = g.lineJoin = "round";
      g.textAlign = "center";
      g.font = `${size}px ${hand}`;
      // A spray can leaves a soft edge, a marker a hard one.
      g.shadowColor = spray ? "rgb(255 255 255 / 70%)" : "transparent";
      g.shadowBlur = spray ? 7 : 0;
      const end = left + width;
      const base = 18 + size * CAPITALS;
      for (const { text, x, y, turn, wide, tall } of letters) {
        g.save();
        g.translate(left + x, y);
        g.rotate(turn);
        g.scale(wide, tall);
        g.fillText(text, 0, (size * CAPITALS) / 2);
        g.restore();
      }
      g.lineWidth = size * 0.085;
      g.beginPath();
      if (flourish === "line" || flourish === "arrow") {
        g.moveTo(left + width * 0.08, base + 13);
        g.quadraticCurveTo(left + width * 0.6, base + 5, end, base + 11);
        if (flourish === "arrow") {
          g.moveTo(end - 10, base + 2);
          g.lineTo(end + 2, base + 11);
          g.lineTo(end - 10, base + 19);
        }
      } else if (flourish === "quotes") {
        for (const [x, lean] of [[5, 3], [12, 3], [end + 5, -3], [end + 12, -3]] as const) {
          g.moveTo(x, 10);
          g.lineTo(x + lean, 22);
        }
      } else if (flourish === "halo") {
        g.ellipse(left + size * 0.35, 9, size * 0.28, 5, -0.1, 0, 7);
      }
      g.stroke();
      if (flourish === "star") star(g, end + 8, 16, 12);
      g.shadowBlur = 0;
      for (let i = 0; i < width / 90; i++) {
        const { x } = random.pick(letters);
        g.lineWidth = random.between(1.5, 2.8);
        g.beginPath();
        g.moveTo(left + x, base - 3);
        g.lineTo(left + x, base + random.between(6, 20));
        g.stroke();
      }
    },
  };
}
