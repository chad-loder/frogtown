import { atMost } from "../async/wait.ts";
import marker from "@fontsource/permanent-marker/files/permanent-marker-latin-400-normal.woff2?url";
import blackletter from "@fontsource/pirata-one/files/pirata-one-latin-400-normal.woff2?url";
import bubble from "@fontsource/titan-one/files/titan-one-latin-400-normal.woff2?url";
import wild from "@fontsource/knewave/files/knewave-latin-400-normal.woff2?url";
import handstyle from "@fontsource/sedgwick-ave-display/files/sedgwick-ave-display-latin-400-normal.woff2?url";

const FILES = { marker, blackletter, bubble, wild, handstyle };
export type Hand = keyof typeof FILES;

const PATIENCE = 8;

/**
 * For the page or the worker, whichever calls it. Canvas text silently falls back to a system font, so the fonts must be
 * in before any wall is painted. One that fails or takes too long is left out: plain letters beat no game.
 */
export async function loadFonts(): Promise<void> {
  const { fonts } = globalThis.document ?? (globalThis as unknown as { fonts?: FontFaceSet });
  // An older Safari has workers that can paint but not load fonts. Then the page has to paint.
  if (!fonts) throw new Error("This worker cannot load fonts");
  const loading = Object.entries(FILES).map(async ([name, url]) => {
    fonts.add(await new FontFace(name, `url(${url})`).load());
  });
  await atMost(Promise.allSettled(loading), PATIENCE, new AbortController().signal);
}
