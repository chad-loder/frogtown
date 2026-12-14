/** What a worker answers with. Errors have to be sent: a rejected promise in a worker never reaches the page. */
export type Reply<Answer> = { answer: Answer } | { error: string };

/** The part of `Worker` used here, so tests can stand in for it. */
export type WorkerLike = Pick<Worker, "postMessage" | "terminate" | "onmessage" | "onerror" | "onmessageerror">;

/**
 * Does one job in a worker of its own. Aborting stops the worker at once, even in the middle of a loop, so the job
 * itself needs no checks. It always settles: with the answer, an error, the abort, or after `seconds`.
 */
export function work<Answer>(start: () => WorkerLike, job: unknown, signal: AbortSignal, seconds = 20): Promise<Answer> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = start();
    const stop = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", aborted);
      worker.terminate();
    };
    const fail = (reason: unknown): void => {
      stop();
      reject(reason);
    };
    const aborted = (): void => fail(signal.reason);
    const timer = setTimeout(() => fail(new Error(`The worker took over ${seconds} s`)), seconds * 1000);
    signal.addEventListener("abort", aborted);
    worker.onerror = (event) => fail(new Error(event.message || "The worker did not start"));
    worker.onmessageerror = () => fail(new Error("The worker's answer could not be read"));
    worker.onmessage = ({ data }: MessageEvent<Reply<Answer>>) => {
      if ("error" in data) return fail(new Error(data.error));
      stop();
      resolve(data.answer);
    };
    worker.postMessage(job);
  });
}
