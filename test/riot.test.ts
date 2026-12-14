import assert from "node:assert/strict";
import { test } from "node:test";
import { Conductor, mixOf, type Mix, type Moment } from "../src/audio/riot.ts";
import { World } from "../src/core/world.ts";
import { readLevels } from "./files.ts";

const level = readLevels().find(({ street }) => street);
assert.ok(level);

test("the street gets louder toward the police, and goes quiet at the end", () => {
  const world = new World(level);
  const at = (row: number): Mix => {
    world.frog.row = row;
    return mixOf(world);
  };
  assert.ok(at(17).layers.street > at(0).layers.street);
  assert.ok(at(3).layers.crowd > at(65).layers.crowd);
  world.alive = false;
  assert.ok(at(17).all < 1);
  world.finished = true;
  assert.equal(at(17).all, 0);
});

test("single sounds take turns, at uneven times, and only play where they belong", () => {
  let seed = 7;
  const random = (): number => (seed = (Math.imul(seed, 48271) >>> 0) % 0x7fffffff) / 0x7fffffff;
  const conductor = new Conductor(random);
  const mix = { ...mixOf(new World(level)), all: 1, crowd: 1, police: 0 };
  const heard: { name: Moment; at: number }[] = [];
  for (let now = 0; now < 900; now += 0.1) {
    const next = conductor.next(mix, now, () => 5);
    if (next) heard.push({ name: next.name, at: now });
  }
  assert.ok(heard.length > 60);
  assert.deepEqual(new Set(heard.map(({ name }) => name)), new Set<Moment>(["chant", "drums", "bang", "wail"]));
  const gaps = heard.slice(1).map(({ at, name }, i) => {
    assert.notEqual(name, heard[i]?.name);
    return at - (heard[i]?.at ?? 0);
  });
  assert.ok(Math.min(...gaps) > 6.9 && Math.max(...gaps) - Math.min(...gaps) > 4);
});

test("nothing is asked for that has not loaded", () => {
  const conductor = new Conductor(Math.random);
  const mix = { ...mixOf(new World(level)), all: 1 };
  for (let now = 0; now < 60; now++) assert.equal(conductor.next(mix, now, () => null), null);
});

test("the crowd steps back step by step as the music comes to the foreground", () => {
  const world = new World(level);
  const mixes = [0, 0.25, 0.5, 0.75, 1].map((music) => mixOf(world, music));
  mixes.slice(1).forEach((mix, i) => {
    const before = mixes[i] as Mix;
    assert.ok(mix.layers.crowd < before.layers.crowd && mix.chants < before.chants);
    assert.ok(mix.layers.rotor < before.layers.rotor && mix.layers.street < before.layers.street);
  });
  const [first, last] = [mixes[0], mixes[4]] as [Mix, Mix];
  assert.ok(last.layers.crowd < first.layers.crowd * 0.25 && last.layers.crowd > 0, "quieter, but still there");
});
