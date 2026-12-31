const KEYS: Record<string, string> = {
  Space: "jump", KeyC: "crouch", ControlLeft: "crouch", ShiftLeft: "walk", ShiftRight: "walk",
  Digit1: "slot1", Digit2: "slot2", Digit3: "slot3", Digit4: "slot4", KeyQ: "lastWeapon",
  KeyG: "grenade", KeyR: "reload", KeyE: "use", KeyB: "buy", Escape: "pause", KeyP: "pause",
};
// standard gamepad mapping
const PAD: Record<number, string[]> = {
  0: ["jump"], 1: ["crouch"], 2: ["reload", "use"], 3: ["next"], 4: ["grenade"], 5: ["next"],
  6: ["aim"], 7: ["fire"], 9: ["pause"], 10: ["walk"], 12: ["buy"], 14: ["prev"], 15: ["next"],
};

export class Input {
  touch = new Set<string>();
  touchMove = { x: 0, y: 0 };
  lookX = 0;
  lookY = 0;
  padLookX = 0;
  padLookY = 0;
  moveX = 0;
  moveY = 0;
  usingPad = false;
  locked = false;
  onLockLost: () => void = () => {};
  private keys = new Set<string>();
  private pad = new Set<string>();
  private hit = new Set<string>();
  private abort = new AbortController();
  private readonly coarse = window.matchMedia("(pointer: coarse)").matches;

  constructor(private dom: HTMLElement) {
    const o = { signal: this.abort.signal };
    window.addEventListener("keydown", (e) => {
      const a = KEYS[e.code];
      if (e.code === "Tab" || e.code === "Space") e.preventDefault();
      if (e.code.startsWith("Key") || e.code.startsWith("Arrow") || a) this.usingPad = false;
      this.keys.add(e.code);
      if (a && !e.repeat) this.hit.add(a);
    }, o);
    window.addEventListener("keyup", (e) => this.keys.delete(e.code), o);
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.touch.clear();
    }, o);
    dom.addEventListener("mousedown", (e) => {
      if (this.coarse) return;
      this.usingPad = false;
      if (!this.locked) return this.lock();
      const code = e.button === 2 ? "aim" : "fire";
      this.keys.add(code);
      this.hit.add(code);
    }, o);
    window.addEventListener("mouseup", (e) => this.keys.delete(e.button === 2 ? "aim" : "fire"), o);
    dom.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    window.addEventListener("mousemove", (e) => {
      if (this.locked) this.addLook(e.movementX, e.movementY);
    }, o);
    window.addEventListener("wheel", (e) => {
      if (this.locked) this.hit.add(e.deltaY > 0 ? "next" : "prev");
    }, { ...o, passive: true });
    document.addEventListener("pointerlockchange", () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.dom;
      if (was && !this.locked) {
        this.keys.clear();
        this.onLockLost();
      }
    }, o);
  }

  lock() {
    if (this.coarse || this.usingPad) return;
    try {
      void (this.dom.requestPointerLock() as unknown as Promise<void> | undefined)?.catch(() => {});
    } catch {
      /* needs a click */
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  addLook(x: number, y: number) {
    this.lookX += x;
    this.lookY += y;
  }

  press(action: string) {
    this.touch.add(action);
    this.hit.add(action);
  }

  release(action: string) {
    this.touch.delete(action);
  }

  down(a: string) {
    if (this.touch.has(a) || this.pad.has(a) || this.keys.has(a)) return true;
    for (const k of this.keys) if (KEYS[k] === a) return true;
    return false;
  }

  pressed(a: string) {
    return this.hit.has(a);
  }

  poll() {
    const k = (...c: string[]) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    let x = k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft") + this.touchMove.x;
    let y = k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown") + this.touchMove.y;
    this.padLookX = this.padLookY = 0;
    const gp = [...(navigator.getGamepads?.() ?? [])].find((p) => p);
    const now = new Set<string>();
    if (gp) {
      const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
      x += dz(gp.axes[0] ?? 0);
      y -= dz(gp.axes[1] ?? 0);
      this.padLookX = dz(gp.axes[2] ?? 0);
      this.padLookY = dz(gp.axes[3] ?? 0);
      gp.buttons.forEach((b, i) => {
        if (b.pressed || b.value > 0.4) PAD[i]?.forEach((a) => now.add(a));
      });
      if (now.size || this.padLookX || this.padLookY) this.usingPad = true;
    }
    for (const a of now) if (!this.pad.has(a)) this.hit.add(a);
    this.pad = now;
    const len = Math.max(1, Math.hypot(x, y));
    this.moveX = x / len;
    this.moveY = y / len;
  }

  endFrame() {
    this.hit.clear();
    this.lookX = this.lookY = 0;
  }

  rumble(strong: number, weak: number, ms: number) {
    if (!this.usingPad) return;
    const gp = [...(navigator.getGamepads?.() ?? [])].find((p) => p);
    void gp?.vibrationActuator
      ?.playEffect("dual-rumble", { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })
      .catch(() => {});
  }

  dispose() {
    this.abort.abort();
    this.unlock();
  }
}
