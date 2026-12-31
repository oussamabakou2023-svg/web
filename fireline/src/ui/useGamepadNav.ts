import { useEffect, useRef } from "react";

/** move between [data-nav] buttons with a gamepad: d-pad/stick, A to press, B to go back */
export function useGamepadNav(active: boolean, onBack?: () => void) {
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    if (!active) return;
    let prev: boolean[] | null = null;
    const id = setInterval(() => {
      const gp = [...(navigator.getGamepads?.() ?? [])].find((p) => p);
      if (!gp) return;
      const b = (i: number) => !!gp.buttons[i]?.pressed;
      const now = [b(12) || b(14) || gp.axes[1] < -0.6, b(13) || b(15) || gp.axes[1] > 0.6, b(0), b(1)];
      const edge = now.map((v, i) => v && !!prev && !prev[i]);
      prev = now;
      const list = [...document.querySelectorAll<HTMLButtonElement>("[data-nav]:not(:disabled)")];
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      if (edge[0] || edge[1]) list[(at + (edge[1] ? 1 : -1) + list.length) % list.length]?.focus();
      if (edge[2]) list[at]?.click();
      if (edge[3]) back.current?.();
    }, 80);
    return () => clearInterval(id);
  }, [active]);
}
