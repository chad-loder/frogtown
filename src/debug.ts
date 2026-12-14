/** On while developing, and on the live site with `?dev` in the address. Players never see any of this. */
export const debugging = import.meta.env.DEV || new URLSearchParams(location.search).has("dev");

const CHECK_EVERY = 3000;

/** Frame rate, build time and uncaught errors on screen, since a phone has no console to look at. */
export class DebugPanel {
  readonly #output: HTMLOutputElement;
  #error = "";
  #since = performance.now();
  #frames = 0;
  #worst = 0;

  constructor(output: HTMLOutputElement) {
    this.#output = output;
    output.hidden = false;
    window.addEventListener("error", (e) => this.#fail(e.message));
    window.addEventListener("unhandledrejection", (e) => this.#fail(String(e.reason)));
  }

  frame(now: number, elapsed: number, details: () => string): void {
    this.#frames++;
    this.#worst = Math.max(this.#worst, elapsed);
    if (now - this.#since < 500) return;
    const fps = (this.#frames * 1000) / (now - this.#since);
    const built = new Date(__BUILD__.time).toLocaleTimeString();
    this.#output.value =
      `${fps.toFixed(0)} fps, worst ${(this.#worst * 1000).toFixed(0)} ms\n${details()}\n` +
      `${__BUILD__.id}, ${built}${this.#error}`;
    this.#since = now;
    this.#frames = this.#worst = 0;
  }

  #fail(message: string): void {
    this.#error = `\n${message}`;
    this.#output.value = message;
  }
}

/**
 * Moves an open page to a newer deploy by itself. GitHub Pages lets browsers keep a page for ten minutes, so it goes
 * to an address that names the build instead of reloading, which could show the old one again.
 */
export function reloadOnNewBuild(): void {
  if (import.meta.env.DEV) return;
  const check = async (): Promise<void> => {
    if (document.hidden) return;
    try {
      const response = await fetch(`version.json?${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(CHECK_EVERY * 3) });
      const { id } = (await response.json()) as typeof __BUILD__;
      const address = new URL(location.href);
      if (id === __BUILD__.id || address.searchParams.get("build") === id) return;
      address.searchParams.set("build", id);
      location.replace(address);
    } catch {
      // Offline or mid-deploy: the next check tries again.
    }
  };
  // One after the other, so a slow connection never piles them up.
  const again = (): unknown => setTimeout(() => void check().finally(again), CHECK_EVERY);
  again();
}
