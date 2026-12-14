/**
 * Lets the page draw and respond between two pieces of work, and stops there if aborted. Not an animation frame: those
 * never come in a hidden tab, and loading would hang.
 */
export async function pause(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  await new Promise((resolve) => setTimeout(resolve));
  signal.throwIfAborted();
}

/** Waits for something that may never happen, but no longer than `seconds`, and not once aborted. */
export function atMost(promise: Promise<unknown>, seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const stop = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", aborted);
    };
    const done = (): void => {
      stop();
      resolve();
    };
    const fail = (reason: unknown): void => {
      stop();
      reject(reason);
    };
    const aborted = (): void => fail(signal.reason);
    const timer = setTimeout(done, seconds * 1000);
    signal.addEventListener("abort", aborted);
    promise.then(done, fail);
  });
}

/** Runs a generator to its end with a pause at every `yield`. */
export async function inPieces<T>(steps: Generator<void, T>, signal: AbortSignal): Promise<T> {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    await pause(signal);
  }
}
