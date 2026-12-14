import * as v from "valibot";

const PREFIX = "frogtown.";

/** Something saved on this phone, or `otherwise` when there is nothing, it is damaged, or the browser refuses. */
function load<T>(key: string, schema: v.GenericSchema<unknown, T>, otherwise: T): T {
  try {
    const result = v.safeParse(v.pipe(v.string(), v.parseJson(), schema), localStorage.getItem(PREFIX + key));
    return result.success ? result.output : otherwise;
  } catch {
    return otherwise;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private browsing: it lasts until the page closes.
  }
}

const Ids = v.array(v.string());
const Scores = v.record(v.string(), v.number());

export const loadBadges = (): string[] => load("badges", Ids, []);
export const saveBadges = (ids: readonly string[]): void => save("badges", ids);
/** The best score of each level, by its id. */
export const loadBest = (): Record<string, number> => load("best", Scores, {});
export const saveBest = (best: Readonly<Record<string, number>>): void => save("best", best);
