import assert from "node:assert/strict";
import { test } from "node:test";
import { Cues } from "../src/audio/cues.ts";
import { EFFECTS } from "../src/audio/effects.ts";
import { World } from "../src/core/world.ts";
import channel from "../src/levels/channel.json" with { type: "json" };
import { parseLevel } from "../src/levels/schema.ts";

test("every computed sound is audible, does not clip, and starts and ends silent", () => {
  for (const [name, make] of Object.entries(EFFECTS)) {
    for (const rate of [44_100, 48_000]) {
      const samples = make(rate);
      const peak = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
      assert.ok(peak > 0.3 && peak < 1, `${name} peaks at ${peak}`);
      assert.ok(Math.abs(samples[0] as number) < 0.01 && Math.abs(samples.at(-1) as number) < 0.01, name);
    }
  }
});

/** Plays rows of one lane kind and lists the sounds. */
function listen(lane: object, seed: number, hops: number, wait = 40): { heard: string[]; world: World } {
  const lanes = { rest: { kind: "ground" }, lane };
  const world = new World(parseLevel({ ...channel, seed, lanes, sections: [{ rows: ["rest", ["lane", 2], "rest", "rest"] }] }));
  const heard: string[] = [];
  const cues = new Cues(world, { play: (effect) => heard.push(effect) });
  for (let hop = 0; hop < hops; hop++) {
    world.hop("up");
    for (let i = 0; i < wait; i++) {
      world.step();
      cues.update();
    }
  }
  return { heard, world };
}

test("landings tell water from dry land", () => {
  const river = { kind: "river", movers: ["gator"], gap: 90, speed: [0.2, 0.2] };
  const { heard } = listen(river, 3, 4, 90);
  assert.deepEqual(heard, ["hop", "splash", "hop", "paddle", "hop", "splash", "hop", "landDry"]);
});

test("each killer has its own sound, played once", () => {
  const cases = [
    [{ kind: "road", movers: ["sedan"], gap: 1, speed: [2, 2] }, "carDeath"],
    [{ kind: "river", movers: ["gator"], gap: 1, speed: [2, 2] }, "gatorDeath"],
    [{ kind: "rail", movers: ["train"], gap: 10, speed: [9, 9] }, "trainDeath"],
    [{ kind: "sludge", movers: ["couch"], gap: 9, speed: [1, 1] }, "sludgeDeath"],
  ] as const;
  for (const [lane, sound] of cases) {
    let deaths = 0;
    for (let seed = 0; seed < 10; seed++) {
      const { heard, world } = listen(lane, seed, 1, 500);
      const died = heard.filter((effect) => effect.endsWith("Death"));
      assert.equal(died.length, world.deaths);
      for (const effect of died) assert.equal(effect, sound);
      deaths += died.length;
    }
    assert.ok(deaths > 0, sound);
  }
});
