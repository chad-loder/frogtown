/**
 * "Bella ciao", the song of the Italian partisans. Traditional; the tune is as Wikipedia and Wikibooks write it down, in A minor.
 * Each note is a MIDI number and its length in beats. It starts with three notes before its first bar.
 */
export const TUNE: readonly (readonly [note: number, beats: number])[] = [
  [64, 0.5], [69, 0.5], [71, 0.5], // U-na mat-
  [72, 0.5], [69, 2], [64, 0.5], [69, 0.5], [71, 0.5], // ti-na, mi son sve-
  [72, 0.5], [69, 2], [64, 0.5], [69, 0.5], [71, 0.5], // glia-to, o bel-la
  [72, 1], [71, 0.5], [69, 0.5], [72, 1], [71, 0.5], [69, 0.5], // ciao, bella ciao, bella
  [76, 1], [76, 1], [76, 0.5], [76, 0.5], [74, 0.5], [76, 0.5], // ciao ciao ciao, una mat-
  [77, 0.5], [77, 2], [77, 0.5], [76, 0.5], [74, 0.5], // ti-na, mi son sve-
  [77, 0.5], [76, 2], [76, 0.5], [74, 0.5], [72, 0.5], // glia-to, e ho tro-
  [71, 1], [76, 1], [72, 1], [71, 1], // va-to l'in-va-
  [69, 2], // sor
];
/** Beats of the tune before its first bar. */
export const PICKUP = 1.5;
/** Its bars. The last one is cut short, so the next verse can start in it. */
export const TUNE_BARS = 8;

/** The chord of each of its bars: the bass note, and the notes of the pad. */
export const CHORDS: readonly { readonly bass: number; readonly pad: readonly number[] }[] = (() => {
  const am = { bass: 33, pad: [57, 60, 64, 69] };
  const dm = { bass: 38, pad: [57, 62, 65, 69] };
  const e = { bass: 40, pad: [56, 59, 64, 68] };
  return [am, am, am, am, dm, am, e, am];
})();
