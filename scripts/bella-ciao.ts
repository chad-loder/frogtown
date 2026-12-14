import { CHORDS, PICKUP, TUNE, TUNE_BARS } from "../src/audio/bella-ciao.ts";

/** An event of references/Synthwave_City/src/audio/song.ts. */
export interface Note {
  voice: number;
  beat: number;
  duration: number;
  midi: number;
  velocity: number;
  tone: number;
  pan: number;
  glide: number;
}
type Voices = Record<"kick" | "snare" | "hat" | "openHat" | "tom" | "crash" | "bass" | "pad" | "arp" | "lead", number>;

/** The tune twice: first low and quiet, then high and loud. */
export const BARS = TUNE_BARS * 2;
/** The bar before the second time, so whoever jumps here hears the three notes it starts with. */
export const CHORUS = TUNE_BARS - 1;

/** Sixteen steps of bass, in semitones above the chord. It gallops. */
const GALLOP = [0, null, 0, 0, 0, null, 0, 0, 0, null, 0, 0, 0, null, 12, 0];
const RUSH = [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 12, 0, 12];
const ARP = [0, 2, 3, 2, 1, 2, 3, 2, 0, 2, 3, 2, 1, 3, 2, 1];

/** Darksynth, harder than the generator's own. Gives the events of each bar, for its voices. */
export function arrange(voice: Voices): Note[][] {
  const bars: Note[][] = Array.from({ length: BARS }, () => []);
  const put = (bar: number, name: keyof Voices, beat: number, duration: number, midi: number, velocity: number, tone = 0.5, pan = 0): void => {
    // What comes before the first bar is at the end of the last one.
    const at = (bar * 4 + beat + BARS * 4) % (BARS * 4);
    const n = Math.floor(at / 4);
    (bars[n] as Note[]).push({ voice: voice[name], beat: at - n * 4, duration, midi, velocity, tone, pan, glide: 0 });
  };

  for (let bar = 0; bar < BARS; bar++) {
    const { bass, pad } = CHORDS[bar % TUNE_BARS] as (typeof CHORDS)[number];
    const loud = bar >= TUNE_BARS;
    const last = bar % TUNE_BARS === TUNE_BARS - 1;

    for (const beat of [0, 1, 2, 3]) put(bar, "kick", beat, 0.25, 0, 1);
    if (bar % 2) put(bar, "kick", 3.5, 0.25, 0, 0.7);
    if (bar % 4 === 2) put(bar, "kick", 2.75, 0.25, 0, 0.6);
    for (const beat of [1, 3]) put(bar, "snare", beat, 0.5, 0, 1, 0.9);
    for (let step = 0; step < 16; step++) {
      if (last && step >= 12) break;
      const off = step % 4 === 2;
      if (off && loud) put(bar, "openHat", step / 4, 0.5, 0, 0.75, 0.5, -0.18);
      else put(bar, "hat", step / 4, 0.25, 0, step % 4 === 0 ? 0.6 : off ? 0.9 : 0.36, 0.5, 0.18);
    }
    if (last) [50, 48, 45, 41].forEach((midi, i) => put(bar, "tom", 3 + i / 4, 0.25, midi, 0.8 + i * 0.06, 0.7));
    if (bar % TUNE_BARS === 0) put(bar, "crash", 0, 3, 0, loud ? 0.85 : 0.6);

    (loud ? RUSH : GALLOP).forEach((up, step) => {
      if (up !== null) put(bar, "bass", step / 4, 0.2, bass + up, step % 4 === 0 ? 1 : 0.82, loud ? 0.75 : 0.55);
    });
    pad.forEach((midi, i) => put(bar, "pad", 0, 3.9, midi, loud ? 1 : 0.85, loud ? 0.7 : 0.45, [-0.45, 0.45, -0.2, 0.2][i]));
    ARP.forEach((rung, step) => put(bar, "arp", step / 4, 0.25, (pad[rung] as number) + 12, (loud ? 0.6 : 0.5) * (step % 4 ? 0.8 : 1), loud ? 0.6 : 0.4, step % 2 ? 0.45 : -0.45));
  }

  for (const second of [false, true]) {
    let beat = (second ? TUNE_BARS * 4 : 0) - PICKUP;
    for (const [midi, beats] of TUNE) {
      put(0, "lead", beat, beats * 0.92, midi, second ? 0.9 : 0.75, second ? 0.75 : 0.45);
      if (second) put(0, "lead", beat, beats * 0.92, midi + 12, 0.4, 0.6);
      beat += beats;
    }
  }
  for (const bar of bars) bar.sort((a, b) => a.beat - b.beat || a.voice - b.voice);
  return bars;
}
