import type { Brush } from "./brush.ts";
import { letter, type Look } from "./lettering.ts";
import { Random } from "./random.ts";

/** Width and height in pixels of the sheet, whether it takes any ink color, and how to paint it. */
interface Drawing {
  readonly size: readonly [number, number];
  /** Painted in white, to be tinted on the wall. */
  readonly inked?: true;
  readonly paint: (g: Brush) => void;
}

function dot(g: Brush, x: number, y: number, radius: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, radius, 0, 7);
  g.fill();
}

function line(g: Brush, width: number, color: string, ...points: readonly (readonly [number, number])[]): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.stroke();
}

/** Overspray: specks that get smaller and rarer away from a ring around `x`, `y`. */
function splatter(g: Brush, seed: number, x: number, y: number, ring: number, color: string): void {
  const random = new Random(seed);
  for (let i = 0; i < 70; i++) {
    const away = random.next() ** 2;
    const angle = random.between(0, 7);
    const reach = ring * (1 + away * 0.28);
    dot(g, x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, random.between(0.8, 4.5) * (1 - away * 0.7), color);
  }
}

/** A run of paint with a drop at its end. */
function drip(g: Brush, x: number, from: number, to: number, width: number, color: string): void {
  line(g, width, color, [x, from], [x, to]);
  dot(g, x, to, width * 0.8, color);
}

/** A frog's head, about 80 wide, around 0, 0. */
function frogHead(g: Brush, skin: string): void {
  g.fillStyle = skin;
  g.beginPath();
  g.ellipse(0, 6, 40, 28, 0, 0, 7);
  g.fill();
  for (const side of [-1, 1]) {
    dot(g, side * 21, -19, 16, skin);
    dot(g, side * 21, -20, 10.5, "#fff");
    dot(g, side * 20, -19, 5, "#101014");
  }
}

const [COAL, PAPER, BLOOD] = ["#121015", "#f4f1ea", "#d8202f"] as const;

/** A stencil: every shape first in white and a bit bigger, so that it stands out on any wall, then in black on top. */
function stenciled(g: Brush, shapes: readonly ((g: Brush) => void)[]): void {
  g.lineJoin = g.lineCap = "round";
  g.strokeStyle = g.fillStyle = PAPER;
  g.lineWidth = 11;
  for (const shape of shapes) {
    g.beginPath();
    shape(g);
    g.stroke();
    g.fill();
  }
  g.fillStyle = COAL;
  for (const shape of shapes) {
    g.beginPath();
    shape(g);
    g.fill();
  }
}

/** A limb as a filled shape: thick at the first point, thinner at the last. */
const limb = (from: readonly [number, number], to: readonly [number, number], thick: number, thin: number) => (g: Brush): void => {
  const turn = Math.atan2(to[1] - from[1], to[0] - from[0]);
  g.arc(...from, thick, turn + Math.PI / 2, turn - Math.PI / 2);
  g.arc(...to, thin, turn - Math.PI / 2, turn + Math.PI / 2);
  g.closePath();
};
const oval = (x: number, y: number, wide: number, high: number, turn = 0) => (g: Brush): void => g.ellipse(x, y, wide, high, turn, 0, 7);
/** Three toes. */
const foot = (x: number, y: number, way: number) => (g: Brush): void => {
  for (const [dx, dy] of [[0, 0], [25, -5], [27, 3], [22, 9], [0, 8]] as const) g.lineTo(x + dx * way, y + dy);
  g.closePath();
};

/** Two lines of fat letters, the second one bigger. */
function shout(g: Brush, width: number, seed: number, look: Look, ...lines: readonly (readonly [text: string, tall: number, y: number])[]): void {
  const random = new Random(seed);
  for (const [text, tall, y] of lines) {
    const word = letter(g, text, look, tall, width - 6, random);
    g.save();
    g.translate((width - word.width) / 2, y);
    word.paint(g, random);
    g.restore();
  }
}

/** Small pictures between the words. The key is the name to use in a level file. */
export const DRAWINGS = {
  /** The storm drain covers along the river have cat faces. */
  cat: {
    size: [120, 110],
    inked: true,
    paint(g) {
      line(g, 7, "#fff", [14, 62], [18, 14], [44, 32], [76, 32], [102, 14], [106, 62]);
      g.beginPath();
      g.ellipse(60, 64, 46, 38, 0, 0, Math.PI);
      g.stroke();
      dot(g, 42, 56, 6, "#fff");
      dot(g, 78, 56, 6, "#fff");
      line(g, 5, "#fff", [50, 72], [60, 79], [70, 72]);
      for (const y of [66, 76]) {
        line(g, 4, "#fff", [4, y - 2], [28, y]);
        line(g, 4, "#fff", [92, y], [116, y - 2]);
      }
    },
  },
  crown: {
    size: [110, 80],
    inked: true,
    paint: (g) => line(g, 8, "#fff", [12, 66], [10, 20], [36, 46], [55, 10], [74, 46], [100, 20], [98, 66], [12, 66]),
  },
  stencil: {
    size: [110, 100],
    inked: true,
    paint(g) {
      g.translate(55, 52);
      frogHead(g, "#fff");
      // Cut out, as a stencil is.
      g.globalCompositeOperation = "destination-out";
      for (const side of [-1, 1]) dot(g, side * 21, -20, 8, "#000");
      line(g, 6, "#000", [-24, 8], [0, 17], [24, 8]);
    },
  },
  bandana: {
    size: [120, 124],
    paint(g) {
      g.translate(60, 48);
      frogHead(g, "#63d13e");
      g.fillStyle = "#d8202f";
      g.beginPath();
      g.moveTo(-42, 2);
      g.quadraticCurveTo(0, 12, 42, 2);
      g.lineTo(0, 66);
      g.fill();
      for (const [x, y] of [[-20, 16], [0, 22], [20, 16], [-9, 36], [9, 36], [0, 50]] as const) dot(g, x, y, 3, "#fff");
    },
  },
  /** A small tree frog with a bullhorn, in three colors, as a stencil on a corner would be. */
  "megaphone ranita": {
    size: [190, 204],
    paint(g) {
      splatter(g, 12, 84, 110, 74, COAL);
      stenciled(g, [
        limb([50, 152], [30, 176], 22, 12), limb([88, 152], [106, 176], 22, 12), foot(26, 184, 1), foot(100, 184, 1),
        oval(70, 130, 32, 40), limb([46, 112], [26, 140], 10, 7), limb([26, 140], [44, 152], 7, 6),
        oval(74, 80, 42, 27, -0.08), oval(52, 56, 17, 17), oval(94, 52, 17, 17),
        limb([94, 114], [124, 104], 10, 8),
      ]);
      // Cut out of the black.
      for (const [x, y] of [[53, 55], [95, 51]] as const) {
        dot(g, x, y, 11, PAPER);
        dot(g, x + 4, y - 1, 5.5, COAL);
      }
      line(g, 6, COAL, [38, 38], [64, 46]);
      line(g, 6, COAL, [82, 42], [108, 34]);
      line(g, 5, PAPER, [56, 112], [60, 142], [74, 158]);
      line(g, 4, PAPER, [40, 152], [34, 168]);
      line(g, 4, PAPER, [92, 150], [100, 168]);
      line(g, 4, PAPER, [48, 86], [66, 92], [84, 91]);
      // The bullhorn.
      g.beginPath();
      for (const [x, y] of [[98, 80], [116, 74], [162, 44], [174, 106], [120, 94], [102, 96]] as const) g.lineTo(x, y);
      g.closePath();
      g.lineWidth = 11;
      g.strokeStyle = PAPER;
      g.stroke();
      g.fillStyle = BLOOD;
      g.fill();
      g.beginPath();
      g.ellipse(168, 75, 9, 32, -0.18, 0, 7);
      g.fillStyle = COAL;
      g.fill();
      line(g, 7, COAL, [128, 94], [124, 110]);
      drip(g, 150, 92, 122, 4, BLOOD);
    },
  },
  /** After the flower thrower: a masked frog about to throw a bouquet. */
  "flower ranita": {
    size: [230, 214],
    paint(g) {
      splatter(g, 21, 116, 116, 78, COAL);
      stenciled(g, [
        // Weight on the back leg, the front one stretched out.
        limb([92, 152], [74, 178], 24, 11), limb([74, 178], [88, 192], 11, 7), foot(82, 194, 1),
        limb([124, 150], [164, 178], 21, 10), limb([164, 178], [172, 194], 10, 7), foot(168, 196, 1),
        oval(108, 128, 32, 41, 0.22), oval(122, 78, 42, 27, 0.06), oval(104, 52, 17, 17), oval(146, 56, 17, 17),
        // One arm points where it will go, the other is back with the flowers.
        limb([132, 114], [196, 100], 11, 7), limb([196, 100], [210, 94], 6, 4), limb([196, 100], [211, 102], 6, 4),
        limb([88, 112], [52, 104], 11, 9), limb([52, 104], [44, 76], 9, 8),
      ]);
      for (const [x, y] of [[107, 52], [149, 56]] as const) {
        dot(g, x, y, 11, PAPER);
        dot(g, x + 5, y, 5.5, COAL);
      }
      line(g, 7, COAL, [92, 36], [120, 46]);
      line(g, 7, COAL, [136, 48], [164, 42]);
      // The bandana.
      g.beginPath();
      for (const [x, y] of [[82, 76], [122, 84], [164, 78], [160, 94], [128, 118], [94, 100]] as const) g.lineTo(x, y);
      g.closePath();
      g.fillStyle = PAPER;
      g.fill();
      line(g, 3, COAL, [94, 86], [118, 94], [132, 108]);
      line(g, 3, COAL, [150, 88], [136, 98]);
      line(g, 5, PAPER, [94, 128], [98, 152], [112, 164]);
      line(g, 4, PAPER, [134, 152], [158, 172]);
      line(g, 4, PAPER, [84, 160], [78, 174]);
      // The bouquet, the only color in it.
      g.beginPath();
      for (const [x, y] of [[22, 56], [66, 50], [52, 92], [38, 92]] as const) g.lineTo(x, y);
      g.closePath();
      g.lineWidth = 8;
      g.strokeStyle = COAL;
      g.stroke();
      g.fillStyle = PAPER;
      g.fill();
      for (const [x, y] of [[20, 46], [44, 34], [68, 42], [32, 26], [57, 22], [44, 50]] as const) {
        dot(g, x, y, 14.5, PAPER);
        dot(g, x, y, 11.5, BLOOD);
        dot(g, x, y, 4, PAPER);
      }
    },
  },
  "hops not cops": {
    size: [250, 192],
    paint(g) {
      const look: Look = { hand: "bubble", fill: ["#f7ffd6", "#a4ec3a", "#1f9d55"], ink: "#10241a", side: "#7a2bd0", halo: "#f4ffe6", detail: "bubbles", wild: 1.1 };
      shout(g, 250, 4, look, ["HOPS", 66, 0], ["NOT COPS", 50, 92]);
    },
  },
  "frogs not hogs": {
    size: [250, 192],
    paint(g) {
      const look: Look = { hand: "bubble", fill: ["#ffe9f4", "#ff8fc4", "#e8407f"], ink: "#1a1030", side: "#1fc7b6", halo: "#fdf6ff", detail: "fade", wild: 1.1 };
      shout(g, 250, 9, look, ["FROGS", 64, 0], ["NOT HOGS", 50, 90]);
    },
  },
  /** A road sign for ponds. */
  "no pigs": {
    size: [180, 226],
    paint(g) {
      splatter(g, 31, 90, 82, 78, BLOOD);
      dot(g, 90, 82, 78, BLOOD);
      dot(g, 90, 82, 62, PAPER);
      for (const side of [-1, 1]) {
        g.beginPath();
        for (const [x, y] of [[40, -18], [36, -50], [10, -36]] as const) g.lineTo(90 + x * side, 82 + y);
        g.fillStyle = COAL;
        g.fill();
      }
      // In a police cap.
      dot(g, 90, 88, 41, COAL);
      g.beginPath();
      g.ellipse(90, 50, 38, 14, 0, 0, 7);
      g.fill();
      g.fillStyle = PAPER;
      g.fillRect(54, 57, 72, 4);
      for (const side of [-1, 1]) dot(g, 90 + side * 18, 78, 5.5, PAPER);
      g.beginPath();
      g.ellipse(90, 98, 19, 13, 0, 0, 7);
      g.fill();
      for (const side of [-1, 1]) dot(g, 90 + side * 7, 98, 4, COAL);
      line(g, 15, BLOOD, [44, 36], [136, 128]);
      g.textAlign = "center";
      g.font = "34px bubble";
      g.lineJoin = "round";
      g.lineWidth = 9;
      g.strokeStyle = COAL;
      g.fillStyle = PAPER;
      for (const [text, y] of [["NO PIGS IN", 186], ["OUR POND", 216]] as const) {
        g.strokeText(text, 90, y, 166);
        g.fillText(text, 90, y, 166);
      }
    },
  },
  heart: {
    size: [100, 92],
    paint(g) {
      g.beginPath();
      g.moveTo(50, 86);
      g.bezierCurveTo(-14, 42, 14, -10, 50, 22);
      g.bezierCurveTo(86, -10, 114, 42, 50, 86);
      g.save();
      g.clip();
      ["#e8303a", "#ff9a2e", "#ffd93b", "#3fb54a", "#3a6fe0", "#8a3fc0"].forEach((color, i) => {
        g.fillStyle = color;
        g.fillRect(0, 6 + i * 14, 100, 15);
      });
      g.restore();
    },
  },
  /** An ICE cube on a hot day. */
  melting: {
    size: [130, 120],
    paint(g) {
      g.fillStyle = "#4fb9dd";
      g.beginPath();
      g.ellipse(65, 100, 58, 14, 0, 0, 7);
      g.fill();
      g.fillStyle = "#bfeefb";
      g.beginPath();
      g.roundRect(25, 22, 80, 76, 14);
      g.fill();
      g.fillStyle = "#e9fbff";
      g.fillRect(33, 28, 62, 12);
      g.fillStyle = "#14577c";
      g.font = "40px bubble";
      g.textAlign = "center";
      g.fillText("ICE", 65, 80, 66);
      for (const [x, y] of [[20, 70], [112, 52], [110, 84]] as const) dot(g, x, y, 6, "#8fdcf2");
    },
  },
  missing: {
    size: [128, 170],
    paint(g) {
      g.fillStyle = "#efe8d6";
      g.fillRect(2, 2, 124, 166);
      g.fillStyle = "#1b171d";
      g.textAlign = "center";
      g.font = "900 27px Helvetica, Arial, sans-serif";
      g.fillText("MISSING", 64, 30, 116);
      g.strokeStyle = "#1b171d";
      g.lineWidth = 2;
      g.strokeRect(14, 40, 100, 78);
      g.save();
      g.translate(64, 86);
      g.scale(0.85, 0.85);
      frogHead(g, "#8d9a86");
      g.restore();
      g.font = "700 13px Helvetica, Arial, sans-serif";
      g.fillText("LAST SEEN IN A", 64, 136, 112);
      g.fillText("WHITE VAN", 64, 154, 112);
    },
  },
  hello: {
    size: [150, 100],
    paint(g) {
      g.fillStyle = "#d8202f";
      g.beginPath();
      g.roundRect(2, 2, 146, 96, 10);
      g.fill();
      g.fillStyle = "#fff";
      g.fillRect(8, 38, 134, 50);
      g.textAlign = "center";
      g.font = "900 21px Helvetica, Arial, sans-serif";
      g.fillText("HELLO", 75, 22);
      g.font = "700 11px Helvetica, Arial, sans-serif";
      g.fillText("my name is", 75, 34);
      g.fillStyle = "#16141c";
      g.font = "34px marker";
      g.fillText("Ribbit", 75, 75, 124);
    },
  },
  /** The Iron Front's three arrows. */
  arrows: {
    size: [170, 210],
    paint(g) {
      const ink = "#121015";
      dot(g, 85, 84, 66, "#f1ece2");
      splatter(g, 3, 85, 84, 66, ink);
      g.strokeStyle = ink;
      g.lineWidth = 10;
      g.beginPath();
      g.arc(85, 84, 64, 0, 7);
      g.stroke();
      for (const [x, y] of [[40, 86], [59, 106], [78, 126]] as const) {
        g.save();
        // The tip is at 0, 0 and the shaft runs up to the right.
        g.translate(x, y);
        g.rotate(-Math.PI / 4);
        g.fillStyle = ink;
        g.fillRect(14, -6.5, 64, 13);
        g.beginPath();
        g.moveTo(-4, 0);
        g.lineTo(22, -17);
        g.lineTo(22, 17);
        g.fill();
        g.restore();
      }
      drip(g, 66, 146, 196, 6, ink);
      drip(g, 88, 148, 172, 5, ink);
      drip(g, 112, 142, 160, 4, ink);
    },
  },
  /** AFA, by the numbers of its letters. */
  "161": {
    size: [230, 130],
    paint(g) {
      g.fillStyle = "#d9d7d2";
      g.beginPath();
      g.moveTo(6, 44);
      g.lineTo(46, 22);
      g.lineTo(190, 8);
      g.lineTo(192, 118);
      g.lineTo(8, 122);
      g.fill();
      line(g, 5, "#2a4fb0", [6, 44], [46, 22], [190, 8]);
      g.fillStyle = g.strokeStyle = "#cf1f2b";
      g.lineWidth = 3;
      g.textAlign = "center";
      g.font = "118px bubble";
      g.fillText("161", 99, 112, 176);
      g.strokeText("161", 99, 112, 176);
      line(g, 9, "#e8602a", [211, 28], [208, 82]);
      dot(g, 208, 106, 7, "#e8602a");
    },
  },
  /** The two flags, red over black. */
  antifa: {
    size: [160, 160],
    paint(g) {
      dot(g, 80, 80, 77, "#121015");
      dot(g, 80, 80, 69, "#f4f1ea");
      dot(g, 80, 80, 51, "#121015");
      dot(g, 80, 80, 47, "#f4f1ea");
      for (const [x, y, color] of [[7, 7, "#121015"], [0, 0, "#d8202f"]] as const) {
        line(g, 4, color, [54 + x, 112 + y], [64 + x, 46 + y]);
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(64 + x, 46 + y);
        g.bezierCurveTo(80 + x, 34 + y, 92 + x, 60 + y, 113 + x, 48 + y);
        g.lineTo(107 + x, 82 + y);
        g.bezierCurveTo(88 + x, 94 + y, 76 + x, 68 + y, 59 + x, 82 + y);
        g.fill();
      }
      g.fillStyle = "#121015";
      g.font = "900 15px Helvetica, Arial, sans-serif";
      g.textAlign = "center";
      for (const [text, middle, turn] of [["ANTIFASCIST", -Math.PI / 2, 1], ["ACTION", Math.PI / 2, -1]] as const) {
        [...text].forEach((letter, i) => {
          const angle = middle + turn * (i - (text.length - 1) / 2) * 0.235;
          g.save();
          g.translate(80 + Math.cos(angle) * 60, 80 + Math.sin(angle) * 60);
          g.rotate(angle + (turn * Math.PI) / 2);
          g.fillText(letter, 0, 5);
          g.restore();
        });
      }
    },
  },
  /** In the colors of the Mexican flag. */
  "fuck ice": {
    size: [250, 190],
    paint(g) {
      // Sprayed behind it, in the same three bands.
      const random = new Random(8);
      for (let i = 0; i < 260; i++) {
        const x = random.between(8, 242);
        g.globalAlpha = random.between(0.25, 0.7);
        dot(g, x, random.between(10, 158), random.between(1, 9), x < 88 ? "#12a150" : x < 162 ? "#f4f1ea" : "#d8202f");
      }
      g.globalAlpha = 1;
      const ink = "#0f0d12";
      for (const [x, to] of [[62, 176], [96, 168], [128, 182], [171, 172], [190, 180]] as const) drip(g, x, 140, to, 4, ink);
      const flag: Look["fill"] = (g, width) => {
        const bands = g.createLinearGradient(width * 0.1, 0, width * 0.9, 0);
        for (const [at, color] of [[0, "#12a150"], [0.36, "#1fb560"], [0.45, "#ffffff"], [0.56, "#ffffff"], [0.65, "#ea2b3a"], [1, "#cf1526"]] as const) bands.addColorStop(at, color);
        return bands;
      };
      [["FUCK", 2], ["ICE", 70]].forEach(([text, y]) => {
        const word = letter(g, text as string, { hand: "bubble", fill: flag, ink, side: "#0f0d12", detail: "plain", wild: 1.4 }, 62, 236, random);
        g.save();
        g.translate((250 - word.width) / 2, y as number);
        word.paint(g, random);
        g.restore();
      });
    },
  },
  /** Letters cut from ice, with snow on top. */
  "fuck i.c.e.": {
    size: [370, 150],
    paint(g) {
      const random = new Random(5);
      const word = letter(
        g, "FUCK I.C.E.",
        { hand: "bubble", fill: ["#ffffff", "#e4f8ff", "#8fd6f5", "#4fa6e0", "#c9f1ff"], ink: "#16257a", side: "#4f8fe0", halo: "#c81e3c", detail: "shards", wild: 0.8 },
        66, 366, random,
      );
      word.paint(g, random);
      // Cracks and glints, only where there already is paint.
      g.globalCompositeOperation = "source-atop";
      for (let i = 0; i < 22; i++) {
        const [x, y] = [random.between(24, 346), random.between(44, 78)];
        line(g, 1.5, "rgb(255 255 255 / 85%)", [x, y], [x + random.between(-7, 7), y + 7], [x + random.between(-9, 9), y + 15]);
      }
      g.globalCompositeOperation = "source-over";
      for (const [x, to] of [[52, 124], [120, 132], [196, 126], [262, 134], [318, 124]] as const) {
        g.fillStyle = "#bdeafb";
        g.beginPath();
        g.moveTo(x - 6, 98);
        g.lineTo(x + 6, 98);
        g.lineTo(x, to);
        g.fill();
      }
    },
  },
} as const satisfies Record<string, Drawing>;
