import { Swipe } from "./core/swipe.ts";
import type { Dir } from "./core/world.ts";

const KEYS: Partial<Record<string, Dir>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  KeyW: "up",
  KeyS: "down",
  KeyA: "left",
  KeyD: "right",
};

export function listen(target: HTMLElement, hop: (dir: Dir) => void): void {
  const swipe = new Swipe();
  let finger: number | null = null;
  const send = (dir: Dir | null): void => {
    if (dir) hop(dir);
  };

  // The newest finger wins, so play can alternate thumbs.
  target.addEventListener("pointerdown", (e) => {
    finger = e.pointerId;
    swipe.down(e.clientX, e.clientY);
  });
  target.addEventListener("pointermove", (e) => {
    if (e.pointerId === finger) send(swipe.move(e.clientX, e.clientY));
  });
  target.addEventListener("pointerup", (e) => {
    if (e.pointerId === finger) send(swipe.up());
  });
  target.addEventListener("pointercancel", (e) => {
    if (e.pointerId === finger) swipe.cancel();
  });
  window.addEventListener("keydown", (e) => {
    const dir = KEYS[e.code];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) hop(dir);
  });
}
