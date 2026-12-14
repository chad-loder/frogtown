import assert from "node:assert/strict";
import { test } from "node:test";
import { BeatClock, drops, Energy, LAYERS, noteFor, SongPosition } from "../src/audio/beat.ts";
import { arrange, BARS, CHORUS } from "../scripts/bella-ciao.ts";
import { PICKUP, TUNE, TUNE_BARS } from "../src/audio/bella-ciao.ts";
import ciao from "../src/audio/music/ciao/track.json" with { type: "json" };
import obsidian from "../src/audio/music/obsidian/track.json" with { type: "json" };
import sunset from "../src/audio/music/sunset/track.json" with { type: "json" };
import velvet from "../src/audio/music/velvet/track.json" with { type: "json" };

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test("the beat clock turns times into beats and back, through every change of tempo", () => {
  const clock = new BeatClock(10, 120);
  near(clock.beatAt(11), 2);
  clock.change(8, 240);
  near(clock.timeOf(8), 14);
  near(clock.timeOf(12), 15);
  near(clock.beatAt(13), 6);
  clock.change(16, 60);
  near(clock.timeOf(16), 16);
  near(clock.timeOf(18), 18);
  for (let time = 14; time < 25; time += 0.37) near(clock.timeOf(clock.beatAt(time)), time);
});

test("the next beat is on the grid and never in the past", () => {
  const clock = new BeatClock(0, 112);
  for (let time = 0; time < 9; time += 0.013) {
    for (const grid of [0.25, 1, 4]) {
      const beat = clock.next(time, grid);
      near(beat / grid, Math.round(beat / grid));
      const wait = beat - clock.beatAt(time);
      assert.ok(wait > -1e-5 && wait < grid + 1e-5);
    }
  }
});

test("every hop plays a note of the chord that sounds just then, and a streak climbs", () => {
  for (const track of [velvet, sunset, obsidian, ciao]) {
    assert.equal(track.chords.length, track.bars);
    for (const [bar, chord] of track.chords.entries()) {
      assert.ok(chord.length >= 3);
      for (let streak = 0; streak < 60; streak++) {
        // Also after the loop has come around.
        for (const beat of [bar * 4, bar * 4 + 3.75, (bar + track.bars) * 4]) assert.ok(chord.includes(noteFor(track, beat, streak) % 12));
      }
      for (let streak = 1; streak < 6; streak++) assert.ok(noteFor(track, bar * 4, streak) > noteFor(track, bar * 4, streak - 1));
    }
  }
});

test("the song jumps to its chorus on the beat and goes on from there", () => {
  const song = new SongPosition();
  song.jump(12, 32);
  assert.ok(song.pending(11) && !song.pending(12));
  assert.deepEqual([song.at(11), song.at(12), song.at(20)], [11, 32, 40]);
  song.jump(28, 32);
  assert.deepEqual([song.at(27), song.at(28)], [47, 32]);
});

test("the levels get faster, so the music drives more as the night comes on", () => {
  assert.ok(velvet.bpm < sunset.bpm && sunset.bpm < obsidian.bpm && obsidian.bpm < ciao.bpm);
});

test("hops bring in the instruments one at a time, a drop brings all, and a death takes them away", () => {
  const energy = new Energy();
  assert.equal(energy.layers, 1);
  let before = 1;
  for (let i = 0; i < 40; i++) {
    energy.hop();
    assert.ok(energy.layers - before <= 1 && energy.layers >= before);
    before = energy.layers;
  }
  assert.equal(before, LAYERS.length);
  energy.lose();
  assert.equal(energy.layers, 1);
  energy.drop();
  assert.equal(energy.layers, LAYERS.length);
});

test("drops are at the checkpoints, or spread over a level without any", () => {
  assert.deepEqual(drops(90, [22, 52]), [22, 52]);
  assert.deepEqual(drops(60, []), [20, 40]);
});

test("Bella ciao is eight whole bars, and its long notes fit the chords", () => {
  const beats = TUNE.reduce((sum, [, length]) => sum + length, 0);
  // The next verse starts in its last bar, half a beat after the last note.
  assert.equal(beats + 0.5, TUNE_BARS * 4);
  let beat = -PICKUP;
  for (const [note, length] of TUNE) {
    if (length >= 2) assert.ok(ciao.chords[Math.floor(beat / 4)]?.includes(note % 12), `${note} at ${beat}`);
    beat += length;
  }
});

test("its arrangement plays the whole tune twice, and the chorus starts with the notes before the first bar", () => {
  const voice = { kick: 0, snare: 1, hat: 2, openHat: 3, tom: 4, crash: 5, bass: 7, pad: 8, arp: 9, lead: 10 };
  const bars = arrange(voice);
  assert.equal(bars.length, BARS);
  for (const bar of bars) for (const { beat } of bar) assert.ok(beat >= 0 && beat < 4);
  const lead = bars.flatMap((bar, n) => bar.filter((note) => note.voice === voice.lead).map((note) => ({ ...note, at: n * 4 + note.beat })));
  const chorus = lead.filter(({ at, velocity }) => at >= CHORUS * 4 + 2.5 && at < BARS * 4 - PICKUP && velocity > 0.5);
  assert.deepEqual(chorus.map(({ midi }) => midi), TUNE.map(([note]) => note));
});
