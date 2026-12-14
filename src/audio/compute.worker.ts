import type { Reply } from "../async/work.ts";
import { computeEffects, type Computed } from "./effects.ts";

self.onmessage = ({ data: rate }: MessageEvent<number>): void => {
  const steps = computeEffects(rate);
  let step = steps.next();
  while (!step.done) step = steps.next();
  self.postMessage({ answer: step.value } satisfies Reply<Computed>, { transfer: step.value.map(([, samples]) => samples.buffer) });
};
