import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { test } from "node:test";
import { Latest } from "../src/async/latest.ts";
import { atMost, inPieces, pause } from "../src/async/wait.ts";
import { work, type WorkerLike } from "../src/async/work.ts";
import { Recorder } from "../src/profile/recorder.ts";

class FakeWorker implements WorkerLike {
  onmessage: WorkerLike["onmessage"] = null;
  onerror: WorkerLike["onerror"] = null;
  onmessageerror: WorkerLike["onmessageerror"] = null;
  stopped = 0;
  postMessage(): void {}
  terminate(): void {
    this.stopped++;
  }
  reply(data: unknown): void {
    this.onmessage?.call(this as unknown as Worker, { data } as MessageEvent);
  }
}

test("a worker always settles and is always stopped, whatever happens", async () => {
  const endings: [string, (worker: FakeWorker, abort: AbortController) => void, RegExp | null][] = [
    ["answer", (worker) => worker.reply({ answer: 7 }), null],
    ["error inside", (worker) => worker.reply({ error: "no fonts" }), /no fonts/],
    ["crash", (worker) => worker.onerror?.call(worker as unknown as Worker, { message: "crashed" } as ErrorEvent), /crashed/],
    ["abort", (_, abort) => abort.abort(), /abort/i],
    ["silence", () => {}, /took over/],
  ];
  for (const [name, end, error] of endings) {
    const worker = new FakeWorker();
    const abort = new AbortController();
    const result = work<number>(() => worker, {}, abort.signal, 0.02);
    end(worker, abort);
    if (error) await assert.rejects(result, error, name);
    else assert.equal(await result, 7);
    assert.equal(worker.stopped, 1, name);
    assert.equal(getEventListeners(abort.signal, "abort").length, 0, `${name}: no listener stays behind`);
  }
});

test("a worker does not even start once aborted", async () => {
  await assert.rejects(work(() => assert.fail("started"), {}, AbortSignal.abort()), /abort/i);
});

test("waiting stops on an abort, and gives up on what never comes", async () => {
  const never = new Promise(() => {});
  const abort = new AbortController();
  const waiting = [atMost(never, 60, abort.signal), pause(abort.signal)];
  abort.abort();
  for (const wait of waiting) await assert.rejects(wait, /abort/i);
  const open = new AbortController();
  await atMost(never, 0.01, open.signal);
  await assert.rejects(atMost(Promise.reject(new Error("broken")), 60, open.signal), /broken/);
  assert.equal(getEventListeners(open.signal, "abort").length, 0);
});

test("work in pieces lets others run in between, and stops within one piece of an abort", async () => {
  let pieces = 0;
  const abort = new AbortController();
  function* endless(): Generator<void, never> {
    for (;;) {
      pieces++;
      yield;
    }
  }
  setTimeout(() => abort.abort(), 15);
  await assert.rejects(inPieces(endless(), abort.signal), /abort/i);
  const then = pieces;
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.ok(then > 1 && pieces === then);
});

test("only the latest load counts, even when an older one ignores its signal and ends last", async () => {
  const latest = new Latest<{ name: string; dispose(): void }>();
  const gone: string[] = [];
  const load = (name: string, ms: number) =>
    latest.load(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return { name, dispose: () => gone.push(name) };
    });
  const results = await Promise.all([load("a", 30), load("b", 5), load("c", 15)]);
  assert.deepEqual(results.map((result) => result?.name), [undefined, undefined, "c"]);
  assert.deepEqual(gone.sort(), ["a", "b"], "what came too late is freed");
  await assert.rejects(latest.load(() => Promise.reject(new Error("offline"))), /offline/, "a real failure is reported");
  assert.equal((await load("d", 1))?.name, "d", "and the next load works");
});

test("the profiler sums the parts of a frame and finds the slow ones", () => {
  const recorder = new Recorder(100);
  for (let i = 0; i < 250; i++) {
    for (const start of [0, 10]) {
      recorder.begin("rules", start);
      recorder.end("rules", start + 1);
    }
    recorder.frame(i % 50 === 0 ? 40 : 16);
  }
  const { interval, rules } = recorder.summary();
  assert.deepEqual(rules, { p50: 2, p95: 2, p99: 2, max: 2 });
  assert.deepEqual([interval?.p50, interval?.p95, interval?.max], [16, 16, 40]);
  assert.deepEqual([recorder.frames, recorder.late], [250, 5]);
});
