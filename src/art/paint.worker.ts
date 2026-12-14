import type { Reply } from "../async/work.ts";
import type { Canvas } from "./brush.ts";
import { loadFonts } from "./fonts.ts";
import { type PaintJob, painting, type Pictures } from "./pictures.ts";
import type { Graffiti } from "./stickers.ts";

/** Pictures for the page, and while measuring also how long each stage took. */
export interface Painted {
  pictures: Partial<Pictures<ImageBitmap>>;
  times?: Record<string, number>;
}

/** Upside down, the way WebGL wants it. */
function flip(picture: Canvas): OffscreenCanvas {
  const flipped = new OffscreenCanvas(picture.width, picture.height);
  const g = flipped.getContext("2d") as OffscreenCanvasRenderingContext2D;
  g.scale(1, -1);
  g.drawImage(picture, 0, -picture.height);
  return flipped;
}

async function paintAll(job: PaintJob, transfer: Transferable[]): Promise<Painted["pictures"]> {
  const steps = painting(job);
  let step = steps.next();
  while (!step.done) step = steps.next();
  const hand = <T extends Transferable>(thing: T): T => {
    transfer.push(thing);
    return thing;
  };
  const bitmap = (picture: Canvas): ImageBitmap => hand(flip(picture).transferToImageBitmap());
  const done: Record<string, unknown> = {};
  for (const [name, picture] of Object.entries(step.value)) {
    if (name === "walls") done[name] = (picture as Canvas[]).map(bitmap);
    else if (name === "noise") hand((done[name] = picture as Uint8Array<ArrayBuffer>).buffer as ArrayBuffer);
    else if (name === "graffiti") {
      const sheet = picture as Graffiti<Canvas>;
      // See-through, so its colors must not be mixed with its transparency.
      done[name] = { ...sheet, picture: hand(await createImageBitmap(flip(sheet.picture), { premultiplyAlpha: "none" })) };
    } else done[name] = bitmap(picture as Canvas);
  }
  return done as Painted["pictures"];
}

self.onmessage = async ({ data }: MessageEvent<PaintJob>): Promise<void> => {
  try {
    const start = performance.now();
    await loadFonts();
    const ready = performance.now();
    const transfer: Transferable[] = [];
    const answer: Painted = { pictures: await paintAll(data, transfer) };
    // The clock of a worker starts with the worker, so the first number is how long its code took to arrive.
    if (__PROFILE__) answer.times = { code: start, fonts: ready - start, paint: performance.now() - ready };
    self.postMessage({ answer } satisfies Reply<Painted>, { transfer });
  } catch (error) {
    self.postMessage({ error: String(error) } satisfies Reply<Painted>);
  }
};
