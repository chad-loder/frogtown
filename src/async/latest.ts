/** Loads one thing at a time. A new load aborts the one before, whose result can then never turn up late. */
export class Latest<T extends { dispose(): void }> {
  #current: AbortController | null = null;

  /** Null if another load took over. */
  async load(task: (signal: AbortSignal) => Promise<T>): Promise<T | null> {
    this.#current?.abort();
    const mine = new AbortController();
    this.#current = mine;
    try {
      const made = await task(mine.signal);
      if (!mine.signal.aborted) return made;
      made.dispose();
      return null;
    } catch (error) {
      if (mine.signal.aborted) return null;
      throw error;
    }
  }
}
