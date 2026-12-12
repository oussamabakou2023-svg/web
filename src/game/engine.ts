import { audio } from "./audio";
import { T, TILE, buildWorld, type RoomDef, type RoomId } from "./levels";

export const VW = 960;
export const VH = 544;

const G = 2100;
const MAX_FALL = 920;

export type Action = "left" | "right" | "up" | "down" | "jump" | "attack" | "dash" | "heal" | "interact";

const KEYMAP: Record<string, Action> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  Space: "jump",
  KeyZ: "jump",
  KeyX: "attack",
  KeyJ: "attack",
  ShiftLeft: "dash",
  ShiftRight: "dash",
  KeyC: "dash",
  KeyK: "dash",
  KeyF: "heal",
  KeyH: "heal",
  KeyE: "interact",
  Enter: "interact",
};

const ACTIONS: Action[] = ["left", "right", "up", "down", "jump", "attack", "dash", "heal", "interact"];

interface Body {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
}

interface Player extends Body {
  face: 1 | -1;
  onGround: boolean;
  coyote: number;
  jumpBuf: number;
  jumping: boolean;
  dashT: number;
  dashCd: number;
  canDash: boolean;
  atkT: number;
  atkCd: number;
  atkDir: "side" | "up" | "down";
  atkHit: Set<unknown>;
  hp: number;
  maxHp: number;
  soul: number;
  geo: number;
  inv: number;
  stun: number;
  healT: number;
  sitting: boolean;
  dead: boolean;
  deadT: number;
  safe: { x: number; y: number };
  groundT: number;
  recoil: number;
}

interface Enemy extends Body {
  kind: "crawler" | "flyer";
  key: string;
  hp: number;
  face: number;
  flash: number;
  t: number;
  state: number;
  hurtT: number;
  hx: number;
  hy: number;
  geo: number;
  seed: number;
}

type BossState =
  | "sleep"
  | "roar"
  | "idle"
  | "windThrust"
  | "thrust"
  | "windCharge"
  | "charge"
  | "stun"
  | "windLeap"
  | "leap"
  | "recover"
  | "dying";

interface Boss extends Body {
  hp: number;
  maxHp: number;
  face: number;
  state: BossState;
  t: number;
  flash: number;
  chargeT: number;
}

interface Wave {
  x: number;
  y: number;
  vx: number;
  life: number;
}

interface Drop extends Body {
  t: number;
}

interface Part {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  grav: number;
  glow: boolean;
}

interface Interactable {
  kind: "bench" | "station" | "lore" | "lady";
  x: number;
  y: number;
  text?: string[];
}

interface Pick {
  key: string;
  x: number;
  y: number;
  n: number;
  seed: number;
}

export interface UIState {
  paused: boolean;
  map: boolean;
  muted: boolean;
  ending: boolean;
}

export interface MapSnapshot {
  rooms: RoomDef[];
  visited: RoomId[];
  current: RoomId;
  px: number;
  py: number;
  stations: RoomId[];
  bossDead: boolean;
  benches: RoomId[];
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export class Game {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  world = buildWorld();
  room!: RoomDef;
  imgs = new Map<string, HTMLImageElement>();

  keys = {} as Record<Action, boolean>;
  pressed = {} as Record<Action, boolean>;

  p!: Player;
  enemies: Enemy[] = [];
  boss: Boss | null = null;
  waves: Wave[] = [];
  drops: Drop[] = [];
  parts: Part[] = [];
  inter: Interactable[] = [];
  picks: Pick[] = [];

  killed = new Set<string>();
  taken = new Set<string>();
  visited = new Set<RoomId>();
  stations = new Set<RoomId>();
  benchRooms = new Set<RoomId>();
  bossDead = false;
  respawn: { room: RoomId; x: number; y: number } = { room: "r1", x: 6.5 * T, y: 14 * T };

  cam = { x: 0, y: 0 };
  shake = 0;
  freeze = 0;
  slow = 0;
  time = 0;
  flash = 0;
  flashColor = "255,255,255";

  fadeA = 1;
  fadeDir = -1;
  fadeCb: (() => void) | null = null;

  banner = { text: "", t: 0 };
  toast = { text: "", t: 0 };
  dialog: { lines: string[]; i: number; kind: string } | null = null;
  near: Interactable | null = null;
  endingShown = false;
  deaths = 0;
  playTime = 0;

  ui: UIState = { paused: false, map: false, muted: false, ending: false };
  onUI?: (u: UIState) => void;

  private raf = 0;
  private last = 0;
  private acc = 0;
  private running = false;
  private res = 1;
  private motes: { x: number; y: number; s: number; v: number }[] = [];
  private glows: [number, number, number, string, number][] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    ACTIONS.forEach((a) => {
      this.keys[a] = false;
      this.pressed[a] = false;
    });
    this.ui.muted = audio.muted;
    for (let i = 0; i < 60; i++) this.motes.push({ x: Math.random() * VW, y: Math.random() * VH, s: rand(0.8, 2.4), v: rand(4, 16) });
    this.p = {
      x: 0,
      y: 0,
      w: 22,
      h: 38,
      vx: 0,
      vy: 0,
      face: 1,
      onGround: false,
      coyote: 0,
      jumpBuf: 0,
      jumping: false,
      dashT: 0,
      dashCd: 0,
      canDash: true,
      atkT: 0,
      atkCd: 0,
      atkDir: "side",
      atkHit: new Set(),
      hp: 5,
      maxHp: 5,
      soul: 0,
      geo: 0,
      inv: 0,
      stun: 0,
      healT: 0,
      sitting: false,
      dead: false,
      deadT: 0,
      safe: { x: 0, y: 0 },
      groundT: 0,
      recoil: 0,
    };
  }

  // ───────────────────────── دورة الحياة ─────────────────────────
  async loadImages() {
    const urls = Array.from(new Set(Object.values(this.world).map((r) => r.bg)));
    await Promise.all(
      urls.map(
        (u) =>
          new Promise<void>((res) => {
            const im = new Image();
            im.onload = () => res();
            im.onerror = () => res();
            im.src = u;
            this.imgs.set(u, im);
          })
      )
    );
  }

  start() {
    this.loadRoom("r1", 4.5 * T, this.world.r1.floorY * T);
    this.fadeA = 1;
    this.fadeDir = -1;
    this.setBanner(this.room.name, 4);
    this.running = true;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("resize", this.resize);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onBlur);
    this.resize();
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.acc += dt;
      let steps = 0;
      while (this.acc >= 1 / 60 && steps < 4) {
        this.update(1 / 60);
        this.acc -= 1 / 60;
        steps++;
      }
      if (steps === 4) this.acc = 0;
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onBlur);
  }

  resize = () => {
    const parent = this.canvas.parentElement;
    const aw = parent ? parent.clientWidth : window.innerWidth;
    const ah = parent ? parent.clientHeight : window.innerHeight;
    const scale = Math.min(aw / VW, ah / VH);
    const dpr = window.devicePixelRatio || 1;
    this.res = clamp(scale * dpr, 0.75, 2);
    this.canvas.width = Math.round(VW * this.res);
    this.canvas.height = Math.round(VH * this.res);
    this.canvas.style.width = `${Math.floor(VW * scale)}px`;
    this.canvas.style.height = `${Math.floor(VH * scale)}px`;
  };

  private onBlur = () => {
    if (document.hidden || !document.hasFocus()) {
      ACTIONS.forEach((a) => (this.keys[a] = false));
      if (!this.ui.map && !this.ui.ending) this.setPaused(true);
    }
  };

  private emit() {
    this.onUI?.({ ...this.ui });
  }

  setPaused(v: boolean) {
    if (this.ui.paused === v) return;
    this.ui.paused = v;
    if (v) this.ui.map = false;
    this.emit();
  }
  setMap(v: boolean) {
    if (this.ui.map === v || this.ui.ending) return;
    this.ui.map = v;
    if (v) this.ui.paused = false;
    audio.play("map");
    this.emit();
  }
  toggleMute() {
    this.ui.muted = audio.toggleMute();
    this.emit();
  }
  dismissEnding() {
    this.ui.ending = false;
    this.emit();
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === "Escape" || e.code === "KeyP") {
      if (this.ui.ending) return;
      if (this.ui.map) this.setMap(false);
      else this.setPaused(!this.ui.paused);
      return;
    }
    if (e.code === "Tab" || e.code === "KeyM") {
      this.setMap(!this.ui.map);
      return;
    }
    if (e.code === "KeyN") {
      this.toggleMute();
      return;
    }
    const a = KEYMAP[e.code];
    if (a) this.setAction(a, true);
  };
  private onKeyUp = (e: KeyboardEvent) => {
    const a = KEYMAP[e.code];
    if (a) this.setAction(a, false);
  };

  setAction(a: Action, down: boolean) {
    if (down && !this.keys[a]) this.pressed[a] = true;
    this.keys[a] = down;
  }

  mapData(): MapSnapshot {
    return {
      rooms: Object.values(this.world),
      visited: Array.from(this.visited),
      current: this.room.id,
      px: (this.p.x + this.p.w / 2) / T,
      py: (this.p.y + this.p.h / 2) / T,
      stations: Array.from(this.stations),
      bossDead: this.bossDead,
      benches: Array.from(this.benchRooms),
    };
  }

  // ───────────────────────── الغرف ─────────────────────────
  loadRoom(id: RoomId, sx: number, sy: number) {
    this.room = this.world[id];
    this.visited.add(id);
    this.populate();
    const p = this.p;
    p.x = sx - p.w / 2;
    p.y = sy - p.h;
    p.vx = 0;
    p.vy = 0;
    p.safe = { x: p.x, y: p.y };
    p.sitting = false;
    this.waves = [];
    this.drops = [];
    this.parts = [];
    this.dialog = null;
    this.cam.x = clamp(sx - VW / 2, 0, this.room.w * T - VW);
    this.cam.y = clamp(sy - VH * 0.6, 0, Math.max(0, this.room.h * T - VH));
    audio.setMood(this.room.mood);
    this.setBanner(this.room.name, 3.6);
  }

  populate() {
    const room = this.room;
    this.enemies = [];
    this.boss = null;
    this.inter = [];
    this.picks = [];
    room.ents.forEach((e, i) => {
      const key = `${room.id}:${i}`;
      const cx = (e.x + 0.5) * T;
      switch (e.t) {
        case "crawler":
          if (!this.killed.has(key))
            this.enemies.push({
              kind: "crawler",
              key,
              x: cx - 15,
              y: e.y * T - 22,
              w: 30,
              h: 22,
              vx: 0,
              vy: 0,
              hp: 3,
              face: Math.random() < 0.5 ? 1 : -1,
              flash: 0,
              t: Math.random() * 10,
              state: 0,
              hurtT: 0,
              hx: cx,
              hy: e.y * T,
              geo: 3,
              seed: Math.random() * 10,
            });
          break;
        case "flyer":
          if (!this.killed.has(key))
            this.enemies.push({
              kind: "flyer",
              key,
              x: cx - 14,
              y: e.y * T - 14,
              w: 28,
              h: 28,
              vx: 0,
              vy: 0,
              hp: 3,
              face: 1,
              flash: 0,
              t: Math.random() * 10,
              state: 0,
              hurtT: 0,
              hx: cx,
              hy: e.y * T,
              geo: 5,
              seed: Math.random() * 10,
            });
          break;
        case "boss":
          if (!this.bossDead)
            this.boss = {
              x: cx - 38,
              y: e.y * T - 92,
              w: 76,
              h: 92,
              vx: 0,
              vy: 0,
              hp: 26,
              maxHp: 26,
              face: -1,
              state: "sleep",
              t: 0,
              flash: 0,
              chargeT: 0,
            };
          break;
        case "bench":
        case "station":
        case "lore":
        case "lady":
          this.inter.push({ kind: e.t, x: cx, y: e.y * T, text: e.text });
          break;
        case "geo":
          if (!this.taken.has(key)) this.picks.push({ key, x: cx, y: e.y * T + 16, n: e.n ?? 1, seed: Math.random() * 6 });
          break;
      }
    });
  }

  setBanner(text: string, t: number) {
    this.banner = { text, t };
  }
  say(text: string, t = 3) {
    this.toast = { text, t };
  }

  transition(cb: () => void) {
    if (this.fadeDir > 0 || this.fadeA > 0.5) return;
    this.fadeDir = 1;
    this.fadeCb = cb;
  }

  private busy() {
    return this.fadeDir > 0;
  }

  // ───────────────────────── الفيزياء ─────────────────────────
  tileAt(tx: number, ty: number) {
    const r = this.room;
    if (tx < 0 || tx >= r.w || ty < 0) return TILE.SOLID;
    if (ty >= r.h) return TILE.EMPTY;
    return r.tiles[ty * r.w + tx];
  }
  solidTile(tx: number, ty: number) {
    const t = this.tileAt(tx, ty);
    return t === TILE.SOLID || (t === TILE.GATE && !this.bossDead);
  }

  moveBody(b: Body, dt: number, drop = false) {
    const res = { ground: false, wall: 0, ceil: false };
    b.x += b.vx * dt;
    let x0 = Math.floor(b.x / T);
    let x1 = Math.floor((b.x + b.w - 0.01) / T);
    let y0 = Math.floor(b.y / T);
    let y1 = Math.floor((b.y + b.h - 0.01) / T);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (this.solidTile(tx, ty)) {
          if (b.vx > 0) {
            b.x = tx * T - b.w;
            res.wall = 1;
          } else if (b.vx < 0) {
            b.x = (tx + 1) * T;
            res.wall = -1;
          }
          b.vx = 0;
        }
      }
    }
    const pb = b.y + b.h;
    b.y += b.vy * dt;
    x0 = Math.floor(b.x / T);
    x1 = Math.floor((b.x + b.w - 0.01) / T);
    if (b.vy >= 0) {
      const ty = Math.floor((b.y + b.h) / T);
      for (let tx = x0; tx <= x1; tx++) {
        const t = this.tileAt(tx, ty);
        const solid = t === TILE.SOLID || (t === TILE.GATE && !this.bossDead);
        if (solid || (t === TILE.ONEWAY && !drop && pb <= ty * T + 1)) {
          b.y = ty * T - b.h;
          b.vy = 0;
          res.ground = true;
        }
      }
    } else {
      y0 = Math.floor(b.y / T);
      for (let tx = x0; tx <= x1; tx++) {
        if (this.solidTile(tx, y0)) {
          b.y = (y0 + 1) * T;
          b.vy = 0;
          res.ceil = true;
        }
      }
    }
    return res;
  }

  overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  touchesSpike(b: Body) {
    const x0 = Math.floor((b.x + 3) / T);
    const x1 = Math.floor((b.x + b.w - 3) / T);
    const y0 = Math.floor(b.y / T);
    const y1 = Math.floor((b.y + b.h - 1) / T);
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++)
        if (this.tileAt(tx, ty) === TILE.SPIKE && b.y + b.h > ty * T + 12) return true;
    return false;
  }

  // ───────────────────────── التحديث ─────────────────────────
  update(rawDt: number) {
    const blocked = this.ui.paused || this.ui.map || this.ui.ending;
    if (blocked) {
      ACTIONS.forEach((a) => (this.pressed[a] = false));
      return;
    }
    let dt = rawDt;
    if (this.slow > 0) {
      this.slow -= rawDt;
      dt *= 0.3;
    }
    this.time += rawDt;
    this.playTime += rawDt;

    // التلاشي
    if (this.fadeDir > 0) {
      this.fadeA = Math.min(1, this.fadeA + rawDt * 3.2);
      if (this.fadeA >= 1) {
        const cb = this.fadeCb;
        this.fadeCb = null;
        this.fadeDir = -1;
        cb?.();
      }
    } else if (this.fadeA > 0) {
      this.fadeA = Math.max(0, this.fadeA - rawDt * 1.8);
    }

    this.banner.t = Math.max(0, this.banner.t - rawDt);
    this.toast.t = Math.max(0, this.toast.t - rawDt);
    this.shake = Math.max(0, this.shake - rawDt * 1.8);
    this.flash = Math.max(0, this.flash - rawDt * 2.2);

    if (this.freeze > 0) {
      this.freeze -= rawDt;
      ACTIONS.forEach((a) => (this.pressed[a] = false));
      return;
    }

    this.updatePlayer(dt);
    this.updateEnemies(dt);
    this.updateBoss(dt);
    this.updateMisc(dt);
    this.updateCamera(rawDt);

    ACTIONS.forEach((a) => (this.pressed[a] = false));
  }

  private updatePlayer(dt: number) {
    const p = this.p;
    const k = this.keys;
    const pr = this.pressed;

    if (p.dead) {
      p.deadT += dt;
      p.vx *= 0.9;
      p.vy += G * dt;
      this.moveBody(p, dt);
      if (p.deadT > 1.6 && this.fadeDir <= 0 && this.fadeA < 0.1) {
        this.transition(() => this.doRespawn());
      }
      return;
    }

    p.inv = Math.max(0, p.inv - dt);
    p.stun = Math.max(0, p.stun - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.atkCd = Math.max(0, p.atkCd - dt);
    p.atkT = Math.max(0, p.atkT - dt);
    p.coyote = Math.max(0, p.coyote - dt);
    p.jumpBuf = Math.max(0, p.jumpBuf - dt);
    p.recoil = Math.max(0, p.recoil - dt);

    // الحوار
    if (this.dialog) {
      p.vx = 0;
      p.vy += G * dt;
      this.moveBody(p, dt);
      if (pr.interact || pr.jump || pr.attack || pr.up) this.advanceDialog();
      return;
    }

    if (this.busy()) {
      p.vx *= 0.8;
      return;
    }

    // الجلوس على المقعد
    if (p.sitting) {
      p.vx = 0;
      p.vy = 0;
      if (pr.left || pr.right || pr.jump || pr.down || pr.dash) {
        p.sitting = false;
        p.vy = pr.jump ? -300 : 0;
      }
      return;
    }

    const dir = (k.right ? 1 : 0) - (k.left ? 1 : 0);

    // الشفاء
    const canHeal = k.heal && p.onGround && p.soul >= 33 && p.hp < p.maxHp && p.dashT <= 0 && p.atkT <= 0 && p.stun <= 0;
    if (canHeal) {
      p.healT += dt;
      p.vx = 0;
      if (Math.random() < 0.5) this.spawnPart(p.x + p.w / 2 + rand(-14, 14), p.y + p.h - rand(0, 30), rand(-10, 10), rand(-80, -30), 0.7, 2.4, "230,240,255", -20, true);
      if (Math.floor(p.healT * 8) !== Math.floor((p.healT - dt) * 8)) audio.play("healTick");
      if (p.healT >= 0.85) {
        p.healT = 0;
        p.soul -= 33;
        p.hp = Math.min(p.maxHp, p.hp + 1);
        audio.play("heal");
        this.flash = 0.25;
        this.flashColor = "220,235,255";
        this.burst(p.x + p.w / 2, p.y + p.h / 2, 18, "220,235,255", 160, 0.8, 0, true);
      }
    } else p.healT = 0;

    // التفاعل
    this.near = null;
    for (const it of this.inter) {
      if (Math.abs(it.x - (p.x + p.w / 2)) < 56 && Math.abs(it.y - (p.y + p.h)) < 60) this.near = it;
    }
    if (this.near && p.onGround && (pr.interact || pr.up) && p.stun <= 0 && p.atkT <= 0) {
      this.interact(this.near);
      if (this.dialog || p.sitting) return;
    }

    // الحركة الأفقية
    if (p.stun <= 0 && p.dashT <= 0 && !canHeal) {
      const target = dir * 275;
      const acc = p.onGround ? 3400 : 2400;
      if (p.recoil > 0) {
        /* ارتداد */
      } else if (dir !== 0) {
        p.vx += clamp(target - p.vx, -acc * dt, acc * dt);
        p.face = dir > 0 ? 1 : -1;
      } else {
        const d = (p.onGround ? 4200 : 1800) * dt;
        p.vx = Math.abs(p.vx) <= d ? 0 : p.vx - Math.sign(p.vx) * d;
      }
    }

    // الاندفاع
    if (pr.dash && p.dashCd <= 0 && p.canDash && p.stun <= 0 && !canHeal) {
      p.dashT = 0.17;
      p.dashCd = 0.5;
      p.canDash = false;
      p.vx = p.face * 650;
      p.vy = 0;
      audio.play("dash");
      this.burst(p.x + p.w / 2, p.y + p.h / 2, 8, "200,210,230", 90, 0.4, 0, true);
    }
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.vx = p.face * 650;
      p.vy = 0;
      if (Math.random() < 0.6) this.spawnPart(p.x + p.w / 2, p.y + p.h / 2 + rand(-12, 12), -p.face * 30, 0, 0.3, 3, "190,200,225", 0, true);
    } else {
      p.vy = Math.min(MAX_FALL, p.vy + G * dt);
    }

    // القفز
    if (pr.jump) p.jumpBuf = 0.12;
    if (p.onGround) {
      p.coyote = 0.1;
      p.canDash = true;
    }
    if (p.jumpBuf > 0 && p.coyote > 0 && p.stun <= 0 && !canHeal) {
      p.vy = -760;
      p.jumpBuf = 0;
      p.coyote = 0;
      p.jumping = true;
      p.onGround = false;
      p.dashT = 0;
      audio.play("jump");
    }
    if (p.jumping && !k.jump && p.vy < -240) {
      p.vy *= 0.5;
      p.jumping = false;
    }
    if (p.vy >= 0) p.jumping = false;

    // الهجوم
    if (pr.attack && p.atkCd <= 0 && p.stun <= 0 && !canHeal) {
      p.atkDir = k.up ? "up" : k.down && !p.onGround ? "down" : "side";
      p.atkT = 0.2;
      p.atkCd = 0.34;
      p.atkHit = new Set();
      audio.play("slash");
    }
    if (p.atkT > 0.06) this.processAttack();

    // الحركة والتصادم
    const wasGround = p.onGround;
    const prevVy = p.vy;
    const drop = k.down && pr.jump;
    const r = this.moveBody(p, dt, drop);
    p.onGround = r.ground;
    if (!wasGround && p.onGround) {
      if (prevVy > 300) {
        audio.play("land");
        this.burst(p.x + p.w / 2, p.y + p.h, 6, "150,160,185", 80, 0.35, 200, false);
      }
    }
    if (p.onGround && Math.abs(p.vx) > 60 && Math.random() < 0.08) audio.play("step");
    if (p.onGround && Math.abs(p.vx) > 60) audio.play("step");

    // آخر موضع آمن
    if (p.onGround) {
      p.groundT += dt;
      if (p.groundT > 0.15) p.safe = { x: p.x, y: p.y };
    } else p.groundT = 0;

    // الأشواك
    if (this.touchesSpike(p) && p.inv <= 0) {
      this.hurtPlayer(p.x + p.w / 2, true);
    }
    if (p.y > this.room.h * T + 160) {
      p.x = p.safe.x;
      p.y = p.safe.y;
      p.vx = p.vy = 0;
    }

    // الخروج من الغرفة
    const cx = p.x + p.w / 2;
    if (cx < 14 && this.room.left && dir < 0) this.exitRoom(this.room.left, "left");
    else if (cx > this.room.w * T - 14 && this.room.right && dir > 0) this.exitRoom(this.room.right, "right");
  }

  private exitRoom(to: RoomId, side: "left" | "right") {
    if (this.busy() || this.fadeA > 0.3) return;
    const p = this.p;
    p.vx = 0;
    this.transition(() => {
      const r = this.world[to];
      const sp = side === "right" ? r.spawnL : r.spawnR;
      this.loadRoom(to, (sp.x + 0.5) * T, sp.y * T);
      p.face = side === "right" ? 1 : -1;
    });
  }

  private processAttack() {
    const p = this.p;
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    let hb: { x: number; y: number; w: number; h: number };
    if (p.atkDir === "side") hb = { x: p.face > 0 ? cx + 4 : cx - 4 - 74, y: cy - 28, w: 74, h: 56 };
    else if (p.atkDir === "up") hb = { x: cx - 32, y: cy - 22 - 70, w: 64, h: 76 };
    else hb = { x: cx - 32, y: cy + 4, w: 64, h: 74 };

    let hit = false;
    for (const e of this.enemies) {
      if (p.atkHit.has(e) || !this.overlap(hb, e)) continue;
      p.atkHit.add(e);
      this.damageEnemy(e, p.face);
      hit = true;
    }
    const b = this.boss;
    if (b && b.state !== "sleep" && b.state !== "dying" && !p.atkHit.has(b) && this.overlap(hb, b)) {
      p.atkHit.add(b);
      this.damageBoss(b);
      hit = true;
    }
    let spike = false;
    if (p.atkDir === "down") {
      for (let ty = Math.floor(hb.y / T); ty <= Math.floor((hb.y + hb.h) / T); ty++)
        for (let tx = Math.floor(hb.x / T); tx <= Math.floor((hb.x + hb.w) / T); tx++)
          if (this.tileAt(tx, ty) === TILE.SPIKE) spike = true;
    }
    if (hit || spike) {
      if (!p.atkHit.has("fx")) {
        p.atkHit.add("fx");
        this.shake = Math.max(this.shake, 0.2);
        this.freeze = 0.045;
        if (p.atkDir === "down") {
          p.vy = -560;
          p.canDash = true;
          p.jumping = false;
          audio.play("pogo");
        } else if (p.atkDir === "side") {
          p.vx = -p.face * 170;
          p.recoil = 0.09;
        }
      }
    }
  }

  private damageEnemy(e: Enemy, dir: number) {
    const p = this.p;
    e.hp -= 1;
    e.flash = 0.12;
    e.hurtT = 0.2;
    e.vx = (p.atkDir === "side" ? dir : p.x + p.w / 2 < e.x + e.w / 2 ? 1 : -1) * 280;
    e.vy = e.kind === "flyer" ? (p.atkDir === "down" ? 160 : p.atkDir === "up" ? -160 : -60) : -160;
    p.soul = Math.min(99, p.soul + 11);
    audio.play("hitEnemy");
    this.burst(e.x + e.w / 2, e.y + e.h / 2, 9, "255,190,120", 220, 0.45, 300, true);
    this.burst(e.x + e.w / 2, e.y + e.h / 2, 5, "240,245,255", 160, 0.4, 100, false);
    if (e.hp <= 0) {
      this.killed.add(e.key);
      this.enemies = this.enemies.filter((x) => x !== e);
      audio.play("enemyDie");
      this.burst(e.x + e.w / 2, e.y + e.h / 2, 22, "255,200,140", 260, 0.7, 300, true);
      this.dropGeo(e.x + e.w / 2, e.y + e.h / 2, e.geo);
      this.shake = Math.max(this.shake, 0.3);
    }
  }

  private damageBoss(b: Boss) {
    const p = this.p;
    b.hp -= 1;
    b.flash = 0.1;
    p.soul = Math.min(99, p.soul + 11);
    audio.play("bossHit");
    this.burst(b.x + b.w / 2, b.y + b.h / 2, 10, "255,200,140", 240, 0.5, 300, true);
    if (b.hp <= 0 && b.state !== "dying") {
      b.state = "dying";
      b.t = 2.4;
      b.vx = 0;
      this.slow = 1.4;
      this.shake = 1;
      this.flash = 0.8;
      this.flashColor = "255,255,255";
      audio.play("bossDie");
      audio.setMood("calm");
      this.waves = [];
    }
  }

  private dropGeo(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++)
      this.drops.push({ x, y, w: 8, h: 8, vx: rand(-140, 140), vy: rand(-380, -160), t: 0 });
  }

  hurtPlayer(fromX: number, spike = false) {
    const p = this.p;
    if (p.inv > 0 || p.dead || this.busy()) return;
    p.hp -= 1;
    p.inv = 1.4;
    p.healT = 0;
    p.atkT = 0;
    p.dashT = 0;
    this.freeze = 0.14;
    this.shake = 0.5;
    this.flash = 0.35;
    this.flashColor = "255,255,255";
    audio.play("hurt");
    this.burst(p.x + p.w / 2, p.y + p.h / 2, 14, "235,240,255", 220, 0.6, 300, true);
    if (p.hp <= 0) {
      p.dead = true;
      p.deadT = 0;
      p.vx = (p.x + p.w / 2 < fromX ? -1 : 1) * 160;
      p.vy = -300;
      this.deaths++;
      audio.play("death");
      this.say("لقد سقطتَ... لكنّ الصدى يبقى", 3.5);
      return;
    }
    if (spike) {
      p.x = p.safe.x;
      p.y = p.safe.y;
      p.vx = 0;
      p.vy = 0;
      p.stun = 0.3;
    } else {
      p.vx = (p.x + p.w / 2 < fromX ? -1 : 1) * 330;
      p.vy = -320;
      p.stun = 0.25;
    }
  }

  private doRespawn() {
    const p = this.p;
    p.dead = false;
    p.hp = p.maxHp;
    p.soul = 0;
    p.inv = 1;
    p.geo = Math.floor(p.geo * 0.75);
    this.killed.clear();
    this.loadRoom(this.respawn.room, this.respawn.x, this.respawn.y);
    p.sitting = true;
    this.say("استعدتَ وعيك عند آخر مقعد", 3);
  }

  private interact(it: Interactable) {
    const p = this.p;
    switch (it.kind) {
      case "bench":
        p.sitting = true;
        p.x = it.x - p.w / 2;
        p.y = it.y - p.h;
        p.vx = p.vy = 0;
        p.hp = p.maxHp;
        this.killed.clear();
        this.respawn = { room: this.room.id, x: it.x, y: it.y };
        this.benchRooms.add(this.room.id);
        const keepGeo = this.picks;
        this.populate();
        this.picks = this.picks.length ? this.picks : keepGeo;
        audio.play("bench");
        this.flash = 0.3;
        this.flashColor = "200,220,255";
        this.say("استرحتَ على المقعد — حُفظ التقدّم وشُفيت جراحك", 3.5);
        break;
      case "station":
        if (!this.stations.has(this.room.id)) {
          this.stations.add(this.room.id);
          audio.play("select");
          this.say(this.stations.size > 1 ? "تم تفعيل المحطة — اضغط مجددًا للتنقّل" : "تم تفعيل المحطة — فعّل محطة أخرى للتنقّل بينهما", 3.5);
          return;
        }
        const others = Array.from(this.stations).filter((r) => r !== this.room.id);
        if (others.length === 0) {
          this.say("لا توجد محطة أخرى مفعّلة بعد", 2.5);
          return;
        }
        const target = others[0];
        audio.play("door");
        this.transition(() => {
          const r = this.world[target];
          const st = r.ents.find((e) => e.t === "station")!;
          this.loadRoom(target, (st.x + 0.5) * T, st.y * T);
          this.say("وصلتَ عبر المحطة", 2.5);
        });
        break;
      case "lore":
      case "lady":
        this.dialog = { lines: it.text ?? [], i: 0, kind: it.kind };
        audio.play("select");
        break;
    }
  }

  private advanceDialog() {
    const d = this.dialog;
    if (!d) return;
    d.i++;
    audio.play("select");
    if (d.i >= d.lines.length) {
      this.dialog = null;
      if (d.kind === "lady" && !this.endingShown) {
        this.endingShown = true;
        this.ui.ending = true;
        this.emit();
      }
    }
  }

  // ───────────────────────── الأعداء ─────────────────────────
  private updateEnemies(dt: number) {
    const p = this.p;
    const pcx = p.x + p.w / 2;
    const pcy = p.y + p.h / 2;
    for (const e of this.enemies) {
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      e.hurtT = Math.max(0, e.hurtT - dt);
      const ecx = e.x + e.w / 2;
      const ecy = e.y + e.h / 2;
      if (e.kind === "crawler") {
        e.vy = Math.min(MAX_FALL, e.vy + G * dt);
        if (e.hurtT > 0) e.vx *= 0.92;
        else e.vx = e.face * 58;
        const r = this.moveBody(e, dt);
        if (e.hurtT <= 0) {
          if (r.wall) e.face = -r.wall;
          else if (r.ground) {
            const ax = e.face > 0 ? e.x + e.w + 3 : e.x - 3;
            const ty = Math.floor((e.y + e.h + 4) / T);
            const t = this.tileAt(Math.floor(ax / T), ty);
            if (t !== TILE.SOLID && t !== TILE.ONEWAY) e.face = -e.face;
          }
        }
      } else {
        const dx = pcx - ecx;
        const dy = pcy - ecy;
        const d = Math.hypot(dx, dy) || 1;
        if (e.hurtT > 0) {
          e.vx *= 0.93;
          e.vy *= 0.93;
        } else if (e.state === 0) {
          e.vx += (Math.sin(e.t * 1.3 + e.seed) * 26 - e.vx) * Math.min(1, 3 * dt);
          e.vy += (Math.sin(e.t * 2.1 + e.seed) * 28 - e.vy) * Math.min(1, 3 * dt);
          if (d < 320 && !p.dead) e.state = 1;
        } else {
          const sp = 158;
          e.vx += ((dx / d) * sp - e.vx) * Math.min(1, 2.6 * dt);
          e.vy += ((dy / d) * sp * 0.9 + Math.sin(e.t * 6 + e.seed) * 70 - e.vy) * Math.min(1, 2.6 * dt);
          if (d > 620 || p.dead) e.state = 0;
        }
        e.face = dx >= 0 ? 1 : -1;
        this.moveBody(e, dt, true);
      }
      if (!p.dead && p.inv <= 0 && this.overlap({ x: p.x + 3, y: p.y + 3, w: p.w - 6, h: p.h - 4 }, { x: e.x + 3, y: e.y + 3, w: e.w - 6, h: e.h - 6 })) {
        this.hurtPlayer(ecx);
      }
    }
  }

  private updateBoss(dt: number) {
    const b = this.boss;
    if (!b) return;
    const p = this.p;
    const pcx = p.x + p.w / 2;
    const bcx = b.x + b.w / 2;
    b.flash = Math.max(0, b.flash - dt);
    b.t -= dt;
    b.vy = Math.min(MAX_FALL, b.vy + G * dt);
    const dx = pcx - bcx;
    const dist = Math.abs(dx);

    switch (b.state) {
      case "sleep":
        b.vx = 0;
        if (dist < 520 && !p.dead && Math.abs(p.y - b.y) < 200) {
          b.state = "roar";
          b.t = 1.5;
          audio.play("bossRoar");
          audio.setMood("boss");
          this.shake = 0.9;
          this.setBanner("الحارس الصامت", 3.5);
        }
        break;
      case "roar":
        b.vx = 0;
        b.face = dx >= 0 ? 1 : -1;
        if (Math.random() < 0.3) this.shake = Math.max(this.shake, 0.3);
        if (b.t <= 0) {
          b.state = "idle";
          b.t = 0.5;
        }
        break;
      case "idle":
        b.face = dx >= 0 ? 1 : -1;
        b.vx = dist > 200 ? b.face * 95 : 0;
        if (b.t <= 0) {
          const r = Math.random();
          if (dist < 230) {
            if (r < 0.5) this.bossGo(b, "windThrust", 0.55);
            else if (r < 0.78) this.bossGo(b, "windLeap", 0.5);
            else this.bossGo(b, "windCharge", 0.7);
          } else {
            if (r < 0.45) this.bossGo(b, "windCharge", 0.7);
            else if (r < 0.85) this.bossGo(b, "windLeap", 0.5);
            else this.bossGo(b, "windThrust", 0.55);
          }
        }
        break;
      case "windThrust":
        b.vx = 0;
        b.face = dx >= 0 ? 1 : -1;
        if (b.t <= 0) {
          b.state = "thrust";
          b.t = 0.22;
          b.vx = b.face * 160;
          audio.play("slash");
        }
        break;
      case "thrust":
        if (b.t <= 0) this.bossGo(b, "recover", 0.55);
        break;
      case "windCharge":
        b.vx = 0;
        b.face = dx >= 0 ? 1 : -1;
        this.shake = Math.max(this.shake, 0.12);
        if (b.t <= 0) {
          b.state = "charge";
          b.t = 1.1;
          b.vx = b.face * 560;
          audio.play("dash");
        }
        break;
      case "charge": {
        b.vx = b.face * 560;
        if (Math.random() < 0.5) this.spawnPart(bcx - b.face * 30, b.y + b.h, -b.face * 60, -40, 0.5, 4, "170,170,190", 100, false);
        if (b.t <= 0) this.bossGo(b, "recover", 0.5);
        break;
      }
      case "stun":
        b.vx = 0;
        if (b.t <= 0) this.bossGo(b, "idle", 0.4);
        break;
      case "windLeap":
        b.vx = 0;
        b.face = dx >= 0 ? 1 : -1;
        if (b.t <= 0) {
          b.state = "leap";
          b.vy = -830;
          b.vx = clamp(dx * 0.95, -420, 420);
          b.t = 0.2;
          audio.play("jump");
        }
        break;
      case "leap":
        break;
      case "recover":
        b.vx *= 0.9;
        if (b.t <= 0) this.bossGo(b, "idle", 0.35);
        break;
      case "dying":
        b.vx = 0;
        if (Math.random() < 0.6) this.burst(b.x + rand(0, b.w), b.y + rand(0, b.h), 2, "255,230,200", 160, 0.8, 100, true);
        this.shake = Math.max(this.shake, 0.4);
        if (b.t <= 0) {
          this.burst(bcx, b.y + b.h / 2, 60, "255,240,220", 380, 1.2, 100, true);
          this.dropGeo(bcx, b.y + b.h / 2, 70);
          this.boss = null;
          this.bossDead = true;
          audio.play("door");
          this.flash = 1;
          this.say("هُزم الحارس الصامت — فُتح الطريق نحو البحيرة", 5);
          this.setBanner("انفتح الطريق", 3);
          return;
        }
        break;
    }

    const wasAir = b.state === "leap";
    const r = this.moveBody(b, dt);
    if (b.state === "charge" && r.wall) {
      b.state = "stun";
      b.t = 1.0;
      b.vx = 0;
      this.shake = 0.8;
      audio.play("bossHit");
      this.burst(bcx + b.face * 40, b.y + b.h * 0.5, 14, "180,180,200", 200, 0.5, 400, false);
    }
    if (wasAir && r.ground && b.t <= 0) {
      b.vx = 0;
      this.shake = 0.8;
      audio.play("land");
      audio.play("bossHit");
      this.burst(bcx, b.y + b.h, 18, "170,170,195", 260, 0.6, 400, false);
      this.waves.push({ x: bcx, y: b.y + b.h, vx: 380, life: 1.3 }, { x: bcx, y: b.y + b.h, vx: -380, life: 1.3 });
      this.bossGo(b, "recover", 0.8);
    }

    // الأضرار
    if (b.state === "sleep" || b.state === "dying" || p.dead || p.inv > 0) return;
    const body = { x: b.x + 8, y: b.y + 10, w: b.w - 16, h: b.h - 10 };
    const pr = { x: p.x + 3, y: p.y + 3, w: p.w - 6, h: p.h - 4 };
    if (this.overlap(pr, body)) this.hurtPlayer(bcx);
    else if (b.state === "thrust") {
      const sx = b.face > 0 ? bcx + 20 : bcx - 20 - 170;
      if (this.overlap(pr, { x: sx, y: b.y + b.h - 70, w: 170, h: 28 })) this.hurtPlayer(bcx);
    }
  }

  private bossGo(b: Boss, s: BossState, t: number) {
    b.state = s;
    b.t = t;
  }

  private updateMisc(dt: number) {
    const p = this.p;
    // الموجات
    for (const w of this.waves) {
      w.x += w.vx * dt;
      w.life -= dt;
      if (Math.random() < 0.4) this.spawnPart(w.x, w.y - rand(0, 30), 0, -60, 0.4, 3, "200,200,225", 0, true);
      if (this.solidTile(Math.floor(w.x / T), Math.floor((w.y - 10) / T))) w.life = 0;
      if (!p.dead && p.inv <= 0 && this.overlap({ x: p.x + 3, y: p.y + 3, w: p.w - 6, h: p.h - 4 }, { x: w.x - 18, y: w.y - 44, w: 36, h: 44 }))
        this.hurtPlayer(w.x - w.vx);
    }
    this.waves = this.waves.filter((w) => w.life > 0);

    // العملات
    const pcx = p.x + p.w / 2;
    const pcy = p.y + p.h / 2;
    for (const d of this.drops) {
      d.t += dt;
      d.vy = Math.min(MAX_FALL, d.vy + G * 0.8 * dt);
      const pv = d.vy;
      const dxp = pcx - d.x;
      const dyp = pcy - d.y;
      const dist = Math.hypot(dxp, dyp);
      if (d.t > 0.6 && dist < 140 && !p.dead) {
        d.vx += (dxp / dist) * 1800 * dt;
        d.vy += (dyp / dist) * 1800 * dt - G * 0.8 * dt;
      }
      const r = this.moveBody(d, dt, true);
      if (r.ground) {
        d.vy = -pv * 0.35;
        d.vx *= 0.7;
      }
      if (r.wall) d.vx = -d.vx * 0.4;
    }
    this.drops = this.drops.filter((d) => {
      if (d.t > 0.35 && !p.dead && Math.hypot(pcx - d.x, pcy - d.y) < 26) {
        p.geo += 1;
        audio.play("geo");
        return false;
      }
      return d.t < 40;
    });
    for (const pk of this.picks) {
      if (!p.dead && Math.hypot(pcx - pk.x, pcy - pk.y) < 34) {
        this.taken.add(pk.key);
        p.geo += pk.n;
        audio.play("geo");
        this.burst(pk.x, pk.y, 8, "235,240,255", 100, 0.5, 0, true);
        this.picks = this.picks.filter((q) => q !== pk);
        break;
      }
    }

    // الجسيمات
    for (const q of this.parts) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += q.grav * dt;
    }
    this.parts = this.parts.filter((q) => q.life > 0);
    if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);

    // الغبار الطائر
    for (const m of this.motes) {
      m.y -= m.v * dt;
      m.x += Math.sin(this.time + m.s * 5) * 6 * dt;
      if (m.y < -10) {
        m.y = VH + 10;
        m.x = Math.random() * VW;
      }
    }
  }

  private updateCamera(dt: number) {
    const p = this.p;
    const r = this.room;
    const tx = clamp(p.x + p.w / 2 + p.face * 40 - VW / 2, 0, r.w * T - VW);
    const ty = clamp(p.y + p.h / 2 - VH * 0.55, 0, Math.max(0, r.h * T - VH));
    const k = 1 - Math.pow(0.0015, dt);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
  }

  // ───────────────────────── الجسيمات ─────────────────────────
  spawnPart(x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, grav: number, glow: boolean) {
    this.parts.push({ x, y, vx, vy, life, max: life, size, color, grav, glow });
  }
  burst(x: number, y: number, n: number, color: string, speed: number, life: number, grav: number, glow: boolean) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(0.2, 1) * speed;
      this.spawnPart(x, y, Math.cos(a) * s, Math.sin(a) * s - speed * 0.2, rand(0.5, 1) * life, rand(1.5, 4), color, grav, glow);
    }
  }

  // ───────────────────────── الرسم ─────────────────────────
  private txt(s: string, x: number, y: number, size: number, color = "#e8ecf5", align: CanvasTextAlign = "center", alpha = 1, rtl = true) {
    const c = this.ctx;
    c.save();
    c.globalAlpha = alpha;
    c.font = `${size}px Amiri, "Noto Naskh Arabic", "Traditional Arabic", serif`;
    c.direction = rtl ? "rtl" : "ltr";
    c.textAlign = align;
    c.textBaseline = "middle";
    c.fillStyle = color;
    c.fillText(s, x, y);
    c.restore();
  }

  private wrap(s: string, maxW: number, size: number): string[] {
    const c = this.ctx;
    c.save();
    c.font = `${size}px Amiri, "Noto Naskh Arabic", serif`;
    const words = s.split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (c.measureText(t).width > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    c.restore();
    return lines;
  }

  render() {
    const c = this.ctx;
    c.setTransform(this.res, 0, 0, this.res, 0, 0);
    c.clearRect(0, 0, VW, VH);
    c.fillStyle = "#020308";
    c.fillRect(0, 0, VW, VH);
    if (!this.room) return;

    this.glows = [];
    this.drawBackground();

    let sx = 0;
    let sy = 0;
    if (this.shake > 0) {
      sx = (Math.random() - 0.5) * this.shake * 14;
      sy = (Math.random() - 0.5) * this.shake * 14;
    }
    const camX = Math.round(this.cam.x + sx);
    const camY = Math.round(this.cam.y + sy);

    c.save();
    c.translate(-camX, -camY);
    this.drawTiles(camX, camY);
    this.drawInteractables();
    this.drawPicks();
    this.drawEnemies();
    this.drawBoss();
    this.drawWaves();
    this.drawDrops();
    this.drawPlayer();
    this.drawSlash();
    this.drawParticles();
    this.drawGlows();
    c.restore();

    this.drawForeground(camX, camY);
    this.drawLighting();
    this.drawHUD();
    this.drawOverlays();
  }

  private drawBackground() {
    const c = this.ctx;
    const r = this.room;
    const im = this.imgs.get(r.bg);
    if (im && im.naturalWidth) {
      const sc = Math.max((VW * 1.2) / im.naturalWidth, (VH * 1.18) / im.naturalHeight);
      const dw = im.naturalWidth * sc;
      const dh = im.naturalHeight * sc;
      const px = r.w * T > VW ? this.cam.x / (r.w * T - VW) : 0.5;
      const py = r.h * T > VH ? this.cam.y / (r.h * T - VH) : 0.65;
      c.drawImage(im, -(dw - VW) * px, -(dh - VH) * (0.35 + py * 0.65), dw, dh);
    }
    c.fillStyle = r.tint;
    c.fillRect(0, 0, VW, VH);
    c.fillStyle = "rgba(0,0,0,0.28)";
    c.fillRect(0, 0, VW, VH);
    // ضباب متحرك
    for (let i = 0; i < 4; i++) {
      const x = ((this.time * (10 + i * 4) + i * 330) % (VW + 700)) - 350;
      const y = VH * (0.45 + i * 0.12);
      const g = c.createRadialGradient(x, y, 0, x, y, 320);
      g.addColorStop(0, `rgba(${r.fog},0.10)`);
      g.addColorStop(1, `rgba(${r.fog},0)`);
      c.fillStyle = g;
      c.fillRect(x - 320, y - 320, 640, 640);
    }
  }

  private drawTiles(camX: number, camY: number) {
    const c = this.ctx;
    const r = this.room;
    const x0 = Math.max(0, Math.floor(camX / T) - 1);
    const x1 = Math.min(r.w - 1, Math.floor((camX + VW) / T) + 1);
    const y0 = Math.max(0, Math.floor(camY / T) - 1);
    const y1 = Math.min(r.h - 1, Math.floor((camY + VH) / T) + 1);
    const rim = `rgba(${r.fog},0.32)`;
    const solid = (x: number, y: number) => {
      const t = this.tileAt(x, y);
      return t === TILE.SOLID || (t === TILE.GATE && !this.bossDead);
    };

    // الكتل الصلبة
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (this.tileAt(tx, ty) !== TILE.SOLID) continue;
        const h = hash(tx, ty);
        c.fillStyle = h < 0.33 ? "#04050a" : h < 0.66 ? "#06070d" : "#05060b";
        c.fillRect(tx * T, ty * T, T + 0.5, T + 0.5);
      }
    }
    // الحواف والزخارف
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const t = this.tileAt(tx, ty);
        const px = tx * T;
        const py = ty * T;
        if (t === TILE.SOLID) {
          const up = !solid(tx, ty - 1);
          const dn = !solid(tx, ty + 1) && ty + 1 < r.h;
          if (up) {
            c.fillStyle = rim;
            c.fillRect(px, py, T, 2);
            c.fillStyle = "#030409";
            c.beginPath();
            c.moveTo(px, py + 1);
            for (let i = 0; i <= 4; i++) c.lineTo(px + i * 8, py - 2 - hash(tx * 5 + i, ty) * 4);
            c.lineTo(px + T, py + 1);
            c.fill();
            this.drawTopDecor(tx, ty, px, py);
          }
          if (!solid(tx - 1, ty) && tx > 0) {
            c.fillStyle = `rgba(${r.fog},0.14)`;
            c.fillRect(px, py, 1.5, T);
          }
          if (!solid(tx + 1, ty) && tx < r.w - 1) {
            c.fillStyle = `rgba(${r.fog},0.14)`;
            c.fillRect(px + T - 1.5, py, 1.5, T);
          }
          if (dn) {
            const hh = hash(tx + 3, ty * 2);
            if (hh < 0.82) {
              const len = 12 + hash(tx, ty + 9) * 44;
              const off = (hash(tx + 1, ty) - 0.5) * 10;
              c.fillStyle = "#030409";
              c.beginPath();
              c.moveTo(px + 2, py + T - 1);
              c.lineTo(px + T - 2, py + T - 1);
              c.lineTo(px + T / 2 + off, py + T + len);
              c.fill();
              if (hh < 0.3) {
                c.fillStyle = "#030409";
                c.beginPath();
                c.moveTo(px + T - 2, py + T - 1);
                c.lineTo(px + T + 8, py + T - 1);
                c.lineTo(px + T + 2, py + T + len * 0.5);
                c.fill();
              }
            }
            if (r.decor === "lamps" && hash(tx, ty + 17) < 0.16) this.drawLamp(px + T / 2, py + T, tx, ty);
          }
        } else if (t === TILE.ONEWAY) {
          c.fillStyle = "#050609";
          c.fillRect(px, py, T + 0.5, 8);
          c.fillStyle = rim;
          c.fillRect(px, py, T + 0.5, 1.6);
          if (tx % 2 === 0) {
            c.fillStyle = "#050609";
            c.beginPath();
            c.moveTo(px + 4, py + 8);
            c.lineTo(px + 14, py + 8);
            c.lineTo(px + 9, py + 20 + hash(tx, ty) * 14);
            c.fill();
          }
          if (this.tileAt(tx - 1, ty) !== TILE.ONEWAY) this.drawPost(px, py);
          if (this.tileAt(tx + 1, ty) !== TILE.ONEWAY) this.drawPost(px + T, py);
        } else if (t === TILE.SPIKE) {
          c.fillStyle = "#020307";
          for (let i = 0; i < 4; i++) {
            c.beginPath();
            c.moveTo(px + i * 8, py + T);
            c.lineTo(px + i * 8 + 4, py + 8 + (i % 2) * 5);
            c.lineTo(px + i * 8 + 8, py + T);
            c.fill();
          }
          c.strokeStyle = `rgba(${r.fog},0.5)`;
          c.lineWidth = 1;
          for (let i = 0; i < 4; i++) {
            c.beginPath();
            c.moveTo(px + i * 8 + 1, py + T);
            c.lineTo(px + i * 8 + 4, py + 8 + (i % 2) * 5);
            c.lineTo(px + i * 8 + 7, py + T);
            c.stroke();
          }
        } else if (t === TILE.GATE && !this.bossDead) {
          c.fillStyle = "#07080f";
          c.fillRect(px, py, T, T);
          c.strokeStyle = "rgba(190,200,230,0.5)";
          c.lineWidth = 1.5;
          c.strokeRect(px + 2, py + 2, T - 4, T - 4);
          c.beginPath();
          c.moveTo(px + T / 2, py + 4);
          c.lineTo(px + T / 2, py + T - 4);
          c.stroke();
          if (ty % 2 === 0 && tx === r.w - 2) this.glows.push([px + T, py + T / 2, 60, "200,210,255", 0.08 + Math.sin(this.time * 2) * 0.03]);
        }
      }
    }
    // وهج البوابة
    // (يُرسم ضمن العناصر)
  }

  private drawPost(x: number, y: number) {
    const c = this.ctx;
    c.fillStyle = "#050609";
    c.fillRect(x - 3, y, 6, 14);
    c.beginPath();
    c.arc(x, y + 14, 4, 0, Math.PI * 2);
    c.fill();
  }

  private drawLamp(x: number, y: number, tx: number, ty: number) {
    const c = this.ctx;
    const len = 40 + hash(tx, ty) * 70;
    const sway = Math.sin(this.time * 1.2 + tx) * 2;
    c.strokeStyle = "#030409";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + sway * 0.4, y + len);
    c.stroke();
    const lx = x + sway * 0.4;
    const ly = y + len;
    c.fillStyle = "#06070c";
    c.fillRect(lx - 7, ly, 14, 3);
    c.fillRect(lx - 5, ly + 3, 10, 18);
    c.fillStyle = "rgba(255,170,80,0.9)";
    c.fillRect(lx - 3, ly + 6, 6, 12);
    c.fillStyle = "#06070c";
    c.beginPath();
    c.moveTo(lx - 8, ly);
    c.lineTo(lx + 8, ly);
    c.lineTo(lx, ly - 7);
    c.fill();
    const fl = 0.28 + Math.sin(this.time * 7 + tx * 3) * 0.04;
    this.glows.push([lx, ly + 12, 150, "255,160,70", fl]);
  }

  private drawTopDecor(tx: number, ty: number, px: number, py: number) {
    const c = this.ctx;
    const r = this.room;
    const h = hash(tx * 3 + 1, ty * 7);
    if (r.decor === "flowers") {
      if (h < 0.55) {
        c.strokeStyle = "#030409";
        c.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const bx = px + 6 + i * 10 + hash(tx, i) * 4;
          const hh = 10 + hash(tx + i, ty) * 18;
          c.beginPath();
          c.moveTo(bx, py);
          c.quadraticCurveTo(bx + Math.sin(this.time + bx) * 2 + 3, py - hh * 0.6, bx + 5 + Math.sin(this.time * 1.3 + bx) * 2, py - hh);
          c.stroke();
        }
      }
      if (h > 0.82) {
        const bx = px + 16;
        c.fillStyle = "#030409";
        c.fillRect(bx - 1, py - 14, 2, 14);
        c.fillStyle = "rgba(140,175,255,0.95)";
        c.beginPath();
        c.arc(bx, py - 16, 3.2, 0, Math.PI * 2);
        c.fill();
        this.glows.push([bx, py - 16, 26, "130,170,255", 0.4]);
      }
    } else if (r.decor === "mushrooms") {
      if (h < 0.3) {
        const n = 1 + Math.floor(hash(tx, ty + 4) * 3);
        for (let i = 0; i < n; i++) {
          const bx = px + 6 + i * 9;
          const hh = 8 + hash(tx + i, ty + 2) * 14;
          c.fillStyle = "#cfd8f0";
          c.fillRect(bx - 1, py - hh, 2, hh);
          c.fillStyle = "#e6ecff";
          c.beginPath();
          c.ellipse(bx, py - hh, 5 + i, 3.2, 0, Math.PI, 0);
          c.fill();
          this.glows.push([bx, py - hh, 30, "170,195,255", 0.35]);
        }
      } else if (h < 0.5) {
        c.strokeStyle = "#030409";
        c.lineWidth = 2;
        for (let i = 0; i < 2; i++) {
          const bx = px + 8 + i * 14;
          c.beginPath();
          c.moveTo(bx, py);
          c.quadraticCurveTo(bx + 2, py - 10, bx + 6, py - 16 - hash(tx, i) * 8);
          c.stroke();
        }
      }
    } else if (r.decor === "orbs") {
      // لمعان الماء
      c.fillStyle = `rgba(190,220,255,${0.1 + Math.sin(this.time * 2 + tx) * 0.04})`;
      c.fillRect(px, py + 2, T, 3);
      if (h < 0.18) {
        const hh = 34 + hash(tx, ty) * 40;
        c.fillStyle = "#030409";
        c.fillRect(px + T / 2 - 1.2, py - hh, 2.4, hh);
        c.fillStyle = "rgba(235,245,255,0.95)";
        c.beginPath();
        c.arc(px + T / 2, py - hh - 3, 3.6, 0, Math.PI * 2);
        c.fill();
        this.glows.push([px + T / 2, py - hh - 3, 46, "200,225,255", 0.5 + Math.sin(this.time * 2 + tx) * 0.1]);
      }
    } else if (r.decor === "lamps") {
      if (h < 0.18) {
        c.fillStyle = "#030409";
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.moveTo(px + 4 + i * 9, py);
          c.lineTo(px + 8 + i * 9, py - 14);
          c.lineTo(px + 12 + i * 9, py);
          c.fill();
        }
      }
    }
  }

  private drawInteractables() {
    const c = this.ctx;
    const t = this.time;
    for (const it of this.inter) {
      c.save();
      c.translate(it.x, it.y);
      if (it.kind === "bench") {
        const sat = this.p.sitting && Math.abs(this.p.x + this.p.w / 2 - it.x) < 4;
        c.fillStyle = "#04050a";
        c.fillRect(-30, -24, 60, 5);
        c.fillRect(-26, -19, 4, 19);
        c.fillRect(22, -19, 4, 19);
        c.beginPath();
        c.moveTo(-30, -24);
        c.quadraticCurveTo(-34, -50, -24, -56);
        c.lineTo(-20, -52);
        c.quadraticCurveTo(-28, -44, -24, -24);
        c.fill();
        c.beginPath();
        c.moveTo(30, -24);
        c.quadraticCurveTo(34, -50, 24, -56);
        c.lineTo(20, -52);
        c.quadraticCurveTo(28, -44, 24, -24);
        c.fill();
        c.strokeStyle = "rgba(210,220,245,0.55)";
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(-30, -24.5);
        c.lineTo(30, -24.5);
        c.stroke();
        this.glows.push([0, -34, sat ? 120 : 70, "200,220,255", sat ? 0.4 : 0.22 + Math.sin(t * 2) * 0.05]);
      } else if (it.kind === "station") {
        c.fillStyle = "#04050a";
        c.fillRect(-5, -110, 10, 110);
        c.fillRect(-18, -4, 36, 4);
        c.fillRect(-12, -9, 24, 6);
        c.beginPath();
        c.arc(0, -126, 22, 0, Math.PI * 2);
        c.fill();
        const active = this.stations.has(this.room.id);
        c.strokeStyle = active ? "rgba(235,245,255,0.95)" : "rgba(180,195,225,0.55)";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(0, -126, 17, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = active ? "rgba(235,245,255,0.9)" : "rgba(180,195,225,0.5)";
        c.beginPath();
        c.arc(0, -126, 14, Math.PI, 0);
        c.fill();
        this.glows.push([0, -126, active ? 120 : 60, "200,220,255", active ? 0.4 : 0.18]);
      } else if (it.kind === "lore") {
        c.fillStyle = "#04050a";
        c.beginPath();
        c.moveTo(-16, 0);
        c.lineTo(-14, -44);
        c.quadraticCurveTo(0, -54, 14, -44);
        c.lineTo(16, 0);
        c.fill();
        c.strokeStyle = `rgba(170,200,255,${0.5 + Math.sin(t * 2) * 0.2})`;
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(-7, -34);
        c.lineTo(7, -34);
        c.moveTo(-7, -26);
        c.lineTo(3, -26);
        c.moveTo(-7, -18);
        c.lineTo(7, -18);
        c.stroke();
        this.glows.push([0, -28, 50, "160,190,255", 0.22]);
      } else if (it.kind === "lady") {
        const sway = Math.sin(t * 0.9) * 3;
        const g = c.createLinearGradient(0, -190, 0, 0);
        g.addColorStop(0, "rgba(235,245,255,0.55)");
        g.addColorStop(1, "rgba(200,225,255,0)");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(0, -176);
        c.quadraticCurveTo(-22 + sway, -150, -64, -6);
        c.lineTo(64, -6);
        c.quadraticCurveTo(22 + sway, -150, 0, -176);
        c.fill();
        c.strokeStyle = "rgba(230,242,255,0.35)";
        c.lineWidth = 1;
        for (let i = -6; i <= 6; i++) {
          c.beginPath();
          c.moveTo(i * 2, -165);
          c.quadraticCurveTo(i * 6 + sway, -90, i * 10 + Math.sin(t + i) * 3, -6);
          c.stroke();
        }
        c.fillStyle = "rgba(245,250,255,0.9)";
        c.beginPath();
        c.ellipse(0, -168, 9, 12, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#04060c";
        c.beginPath();
        c.ellipse(-3, -168, 1.6, 3, 0, 0, Math.PI * 2);
        c.ellipse(3, -168, 1.6, 3, 0, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = "rgba(240,248,255,0.9)";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(0, -188, 15, Math.PI * 0.15, Math.PI * 0.85, false);
        c.stroke();
        this.glows.push([0, -150, 160, "210,230,255", 0.35 + Math.sin(t * 1.5) * 0.06]);
      }
      c.restore();
    }
  }

  private drawPicks() {
    const c = this.ctx;
    for (const pk of this.picks) {
      const y = pk.y + Math.sin(this.time * 2 + pk.seed) * 3;
      const rr = 5 + Math.min(4, pk.n * 0.4);
      const g = c.createRadialGradient(pk.x - 1, y - 1, 0, pk.x, y, rr);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(1, "#aab5cf");
      c.fillStyle = g;
      c.beginPath();
      c.arc(pk.x, y, rr, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(20,24,36,0.8)";
      c.lineWidth = 1;
      c.stroke();
      this.glows.push([pk.x, y, 30, "210,225,255", 0.4]);
    }
  }

  private drawDrops() {
    const c = this.ctx;
    for (const d of this.drops) {
      c.fillStyle = "#e8eefc";
      c.beginPath();
      c.arc(d.x, d.y, 4, 0, Math.PI * 2);
      c.fill();
      this.glows.push([d.x, d.y, 16, "220,230,255", 0.35]);
    }
  }

  private drawWaves() {
    const c = this.ctx;
    for (const w of this.waves) {
      const dir = Math.sign(w.vx);
      const g = c.createLinearGradient(w.x - dir * 30, 0, w.x + dir * 10, 0);
      g.addColorStop(0, "rgba(220,225,245,0)");
      g.addColorStop(1, "rgba(235,240,255,0.9)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(w.x - dir * 34, w.y);
      c.quadraticCurveTo(w.x - dir * 4, w.y - 10, w.x + dir * 10, w.y - 44);
      c.quadraticCurveTo(w.x + dir * 16, w.y - 14, w.x + dir * 16, w.y);
      c.fill();
      this.glows.push([w.x, w.y - 20, 60, "200,210,255", 0.3]);
    }
  }

  private drawEnemies() {
    const c = this.ctx;
    for (const e of this.enemies) {
      const cx = e.x + e.w / 2;
      const cy = e.y + e.h / 2;
      c.save();
      c.translate(cx, cy);
      if (e.kind === "crawler") {
        c.scale(e.face, 1);
        const fl = e.flash > 0;
        // الأرجل
        c.strokeStyle = "#0a0c14";
        c.lineWidth = 2.4;
        for (let i = 0; i < 4; i++) {
          const ph = Math.sin(e.t * 12 + i * 1.6) * 3;
          c.beginPath();
          c.moveTo(-10 + i * 7, 4);
          c.lineTo(-12 + i * 7 + ph, 11);
          c.stroke();
        }
        c.fillStyle = fl ? "#ffffff" : "#161a2a";
        c.strokeStyle = fl ? "#fff" : "#7d87a8";
        c.lineWidth = 1.5;
        c.beginPath();
        c.ellipse(0, 0, 15, 10, 0, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.strokeStyle = fl ? "#fff" : "rgba(160,170,200,0.55)";
        for (let i = -1; i <= 1; i++) {
          c.beginPath();
          c.moveTo(i * 6, -9);
          c.quadraticCurveTo(i * 6 + 2, 0, i * 6, 9);
          c.stroke();
        }
        c.fillStyle = fl ? "#fff" : "#1e2336";
        c.beginPath();
        c.arc(14, 1, 6, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = fl ? "#fff" : "#7d87a8";
        c.stroke();
        c.fillStyle = "#ffd9a8";
        c.beginPath();
        c.arc(16, -1, 1.8, 0, Math.PI * 2);
        c.fill();
        this.glows.push([cx + e.face * 16, cy - 1, 18, "255,190,120", 0.35]);
      } else {
        c.scale(e.face, 1);
        const fl = e.flash > 0;
        const wing = Math.sin(e.t * 22) * 0.6;
        c.fillStyle = fl ? "rgba(255,255,255,0.9)" : "rgba(40,50,95,0.85)";
        c.strokeStyle = "rgba(150,170,230,0.6)";
        c.lineWidth = 1;
        for (const s of [-1, 1]) {
          c.save();
          c.translate(-4, -6);
          c.rotate(-0.7 + wing * s * 0.5 - (s === 1 ? 0.6 : 0));
          c.beginPath();
          c.moveTo(0, 0);
          c.quadraticCurveTo(-8, -26, -22, -30);
          c.quadraticCurveTo(-18, -10, 0, 0);
          c.fill();
          c.stroke();
          c.restore();
        }
        c.fillStyle = fl ? "#fff" : "#12172c";
        c.strokeStyle = fl ? "#fff" : "#7f8bc0";
        c.lineWidth = 1.5;
        c.beginPath();
        c.ellipse(-3, 4, 11, 9, 0, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.fillStyle = fl ? "#fff" : "#eef1f8";
        c.beginPath();
        c.ellipse(7, -2, 9, 8.5, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#06070c";
        c.beginPath();
        c.ellipse(5, -2, 1.8, 3.2, 0, 0, Math.PI * 2);
        c.ellipse(11, -2, 1.8, 3.2, 0, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = "#7f8bc0";
        c.beginPath();
        c.moveTo(-12, 8);
        c.lineTo(-18, 14);
        c.stroke();
        this.glows.push([cx, cy, 36, "150,170,255", 0.18]);
      }
      c.restore();
    }
  }

  private drawBoss() {
    const b = this.boss;
    if (!b) return;
    const c = this.ctx;
    const cx = b.x + b.w / 2;
    const fy = b.y + b.h;
    c.save();
    c.translate(cx, fy);
    if (b.state === "dying") {
      c.translate(rand(-3, 3), rand(-2, 2));
      c.globalAlpha = clamp(b.t / 2.4 + 0.2, 0, 1);
    }
    c.scale(b.face, 1);
    const fl = b.flash > 0;
    const t = this.time;
    let crouch = 0;
    if (b.state === "windLeap") crouch = 12;
    if (b.state === "windCharge") crouch = 6 + Math.sin(t * 40) * 1.5;
    if (b.state === "sleep") crouch = 18;
    if (b.state === "stun") crouch = 10 + Math.sin(t * 20) * 2;
    c.translate(0, crouch * 0.5);
    const walk = Math.abs(b.vx) > 40 ? Math.sin(t * 10) * 5 : 0;
    // الأرجل
    c.strokeStyle = "#0a0c14";
    c.lineWidth = 9;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(-18, -30);
    c.lineTo(-24 + walk, 0);
    c.moveTo(16, -30);
    c.lineTo(24 - walk, 0);
    c.stroke();
    c.lineCap = "butt";
    // الرمح
    const raise = b.state === "windThrust" ? -0.7 : b.state === "thrust" ? 0.05 : -0.25;
    const ext = b.state === "thrust" ? 160 : 100;
    c.save();
    c.translate(16, -52 + crouch * 0.3);
    c.rotate(raise);
    c.strokeStyle = "#0a0c14";
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(-40, 0);
    c.lineTo(ext, 0);
    c.stroke();
    c.fillStyle = fl ? "#fff" : "#dfe4f2";
    c.beginPath();
    c.moveTo(ext, -6);
    c.lineTo(ext + 40, 0);
    c.lineTo(ext, 6);
    c.fill();
    c.restore();
    // الجسم
    const g = c.createLinearGradient(0, -100, 0, -10);
    g.addColorStop(0, fl ? "#fff" : "#c9cedd");
    g.addColorStop(1, fl ? "#fff" : "#5d6378");
    c.fillStyle = g;
    c.strokeStyle = "#0a0c14";
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(-4, -50 + crouch * 0.4, 44, 40 - crouch * 0.3, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = "rgba(15,18,30,0.5)";
    c.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      c.beginPath();
      c.moveTo(-4 + i * 14, -88 + crouch * 0.4);
      c.quadraticCurveTo(-4 + i * 20, -50, -4 + i * 14, -12);
      c.stroke();
    }
    // الرأس والقرن
    c.fillStyle = fl ? "#fff" : "#d6dae8";
    c.strokeStyle = "#0a0c14";
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(34, -66 + crouch * 0.5, 20, 16, -0.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(44, -76 + crouch * 0.5);
    c.lineTo(86, -108 + crouch * 0.5);
    c.lineTo(48, -62 + crouch * 0.5);
    c.fill();
    c.stroke();
    c.fillStyle = "#06070c";
    c.beginPath();
    c.ellipse(40, -68 + crouch * 0.5, 3, 5, 0.2, 0, Math.PI * 2);
    c.fill();
    if (b.state !== "sleep") {
      c.fillStyle = "rgba(255,230,200,0.9)";
      c.beginPath();
      c.arc(41, -70 + crouch * 0.5, 1.2, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    this.glows.push([cx, fy - 60, 120, "190,190,230", b.state === "sleep" ? 0.06 : 0.14]);
  }

  private drawPlayer() {
    const p = this.p;
    const c = this.ctx;
    const cx = p.x + p.w / 2;
    const fy = p.y + p.h;
    c.save();
    c.translate(cx, fy);
    if (p.inv > 0 && !p.dead && Math.floor(this.time * 24) % 2 === 0) c.globalAlpha = 0.4;
    if (p.dead) c.globalAlpha = clamp(1 - p.deadT / 1.6, 0, 1);
    c.scale(p.face, 1);

    const localVx = p.vx * p.face;
    const sway = clamp(-localVx * 0.014, -6, 6);
    const run = p.onGround && Math.abs(p.vx) > 40;
    const bob = run ? Math.abs(Math.sin(this.time * 16)) * 2 : Math.sin(this.time * 2) * 0.6;
    let sx = 1,
      sy = 1;
    if (p.dashT > 0) {
      sx = 1.25;
      sy = 0.85;
    } else if (!p.onGround) {
      sy = 1 + clamp(-p.vy / 4000, -0.08, 0.1);
      sx = 1 / sy;
    }
    c.scale(sx, sy);
    const sit = p.sitting;
    if (sit) c.translate(0, -14);
    c.translate(0, -bob);

    // الجبة
    c.fillStyle = "#0b0d18";
    c.strokeStyle = "#323a58";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(-8, -18);
    c.quadraticCurveTo(-12 + sway, -8, -13 + sway * 1.6, sit ? 0 : 2 - (run ? Math.sin(this.time * 16) : 0));
    c.lineTo(-5, sit ? -2 : 0);
    c.lineTo(0, sit ? 0 : -3);
    c.lineTo(5, sit ? -2 : 0);
    c.lineTo(11 + sway * 1.4, 2);
    c.quadraticCurveTo(10 + sway * 0.5, -8, 8, -18);
    c.closePath();
    c.fill();
    c.stroke();
    // الأذنان
    const ear = clamp(-localVx * 0.01, -4, 4) + (p.vy < -100 ? 2 : p.vy > 300 ? -2 : 0);
    c.fillStyle = "#f2f4f9";
    c.strokeStyle = "#1a1e30";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-8, -32);
    c.quadraticCurveTo(-14 + ear, -44, -11 + ear * 1.6, -56);
    c.quadraticCurveTo(-4 + ear * 0.4, -46, -2, -33);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(2, -33);
    c.quadraticCurveTo(4 + ear, -46, 10 + ear * 1.6, -58);
    c.quadraticCurveTo(14 + ear * 0.5, -44, 10, -31);
    c.closePath();
    c.fill();
    c.stroke();
    // القناع
    const hg = c.createRadialGradient(-2, -29, 1, 0, -26, 13);
    hg.addColorStop(0, "#ffffff");
    hg.addColorStop(1, "#dfe3ee");
    c.fillStyle = hg;
    c.strokeStyle = "#1a1e30";
    c.lineWidth = 1.4;
    c.beginPath();
    c.ellipse(1, -25, 12, 10.5, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#05060c";
    c.beginPath();
    c.ellipse(-3, -25, 3, 4.6, 0, 0, Math.PI * 2);
    c.ellipse(7, -25, 3, 4.6, 0, 0, Math.PI * 2);
    c.fill();
    // السيف على الظهر
    if (p.atkT <= 0) {
      c.strokeStyle = "#cfd5e6";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(-8, -10);
      c.lineTo(-20, -30);
      c.stroke();
    }
    c.restore();

    if (p.healT > 0) {
      const a = clamp(p.healT / 0.85, 0, 1);
      this.glows.push([cx, fy - 24, 40 + 70 * a, "225,238,255", 0.2 + a * 0.45]);
    } else {
      this.glows.push([cx, fy - 24, 56, "225,238,255", 0.12]);
    }
  }

  private drawSlash() {
    const p = this.p;
    if (p.atkT <= 0.02 || p.dead) return;
    const c = this.ctx;
    const prog = 1 - p.atkT / 0.2;
    const alpha = clamp(1 - prog * prog, 0, 1) * 0.95;
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    c.save();
    if (p.atkDir === "side") {
      c.translate(cx + p.face * 12, cy - 2);
      c.scale(p.face, 1);
    } else if (p.atkDir === "up") {
      c.translate(cx, cy - 12);
      c.rotate(-Math.PI / 2);
    } else {
      c.translate(cx, cy + 8);
      c.rotate(Math.PI / 2);
    }
    const R = 52 + prog * 10;
    const a = 0.95;
    const d = 20;
    const a2 = Math.atan2(R * Math.sin(a), R * Math.cos(a) + d);
    const R2 = Math.hypot(R * Math.cos(a) + d, R * Math.sin(a));
    c.beginPath();
    c.arc(0, 0, R, -a, a);
    c.arc(-d, 0, R2, a2, -a2, true);
    c.closePath();
    const g = c.createLinearGradient(-10, 0, R, 0);
    g.addColorStop(0, `rgba(255,255,255,${alpha * 0.2})`);
    g.addColorStop(1, `rgba(255,255,255,${alpha})`);
    c.fillStyle = g;
    c.fill();
    c.restore();
  }

  private drawParticles() {
    const c = this.ctx;
    for (const q of this.parts) {
      const a = clamp(q.life / q.max, 0, 1);
      c.fillStyle = `rgba(${q.color},${a * (q.glow ? 0.9 : 0.7)})`;
      c.beginPath();
      c.arc(q.x, q.y, q.size * (0.4 + a * 0.6), 0, Math.PI * 2);
      c.fill();
    }
  }

  private drawGlows() {
    const c = this.ctx;
    c.save();
    c.globalCompositeOperation = "lighter";
    for (const [x, y, r, col, a] of this.glows) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${col},${a})`);
      g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.restore();
  }

  private drawForeground(camX: number, camY: number) {
    const c = this.ctx;
    const r = this.room;
    // غبار ومضات
    c.save();
    c.globalCompositeOperation = "lighter";
    for (const m of this.motes) {
      const a = 0.25 + Math.sin(this.time * 2 + m.s * 9) * 0.2;
      c.fillStyle = `rgba(${r.fog},${Math.max(0, a)})`;
      c.beginPath();
      c.arc(m.x, m.y, m.s, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    // نباتات متدلية في المقدمة
    c.save();
    c.strokeStyle = "#010208";
    c.lineCap = "round";
    const n = Math.ceil((r.w * T * 1.3) / 240);
    for (let i = 0; i < n; i++) {
      const wx = i * 240 + hash(i, 3) * 160;
      const x = wx - camX * 1.3;
      if (x < -60 || x > VW + 60) continue;
      const len = 90 + hash(i, 8) * 170;
      c.lineWidth = 3 + hash(i, 5) * 3;
      const sw = Math.sin(this.time * 0.7 + i) * 8;
      c.beginPath();
      c.moveTo(x, -10 - camY * 0.2);
      c.bezierCurveTo(x + sw, len * 0.3, x - sw * 1.5, len * 0.7, x + sw * 0.6, len - camY * 0.2);
      c.stroke();
      c.fillStyle = "#010208";
      for (let k = 1; k < 5; k++) {
        const ty = len * (k / 5);
        c.beginPath();
        c.ellipse(x + sw * (k / 5) * 0.6 + (k % 2 ? 7 : -7), ty - camY * 0.2, 6, 3, k % 2 ? 0.6 : -0.6, 0, Math.PI * 2);
        c.fill();
      }
    }
    // أعمدة المقدمة
    const pn = Math.ceil((r.w * T * 1.45) / 700);
    for (let i = 0; i < pn; i++) {
      const wx = i * 700 + 300 + hash(i, 21) * 250;
      const x = wx - camX * 1.45;
      if (x < -80 || x > VW + 80) continue;
      const wdt = 26 + hash(i, 2) * 26;
      c.fillStyle = "rgba(1,2,6,0.96)";
      c.fillRect(x - wdt / 2, 0, wdt, VH);
      c.fillStyle = "rgba(1,2,6,0.96)";
      c.fillRect(x - wdt / 2 - 6, 0, wdt + 12, 14);
    }
    c.restore();
  }

  private drawLighting() {
    const c = this.ctx;
    const p = this.p;
    const sx = p.x + p.w / 2 - this.cam.x;
    const sy = p.y + p.h / 2 - this.cam.y;
    const g = c.createRadialGradient(sx, sy, 120, sx, sy, 640);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,2,0.7)");
    c.fillStyle = g;
    c.fillRect(0, 0, VW, VH);
    if (this.flash > 0) {
      c.fillStyle = `rgba(${this.flashColor},${Math.min(0.7, this.flash)})`;
      c.fillRect(0, 0, VW, VH);
    }
    if (this.p.hp === 1 && !this.p.dead) {
      const a = 0.12 + Math.sin(this.time * 5) * 0.05;
      const rg = c.createRadialGradient(VW / 2, VH / 2, 260, VW / 2, VH / 2, 620);
      rg.addColorStop(0, "rgba(120,0,10,0)");
      rg.addColorStop(1, `rgba(120,0,10,${a})`);
      c.fillStyle = rg;
      c.fillRect(0, 0, VW, VH);
    }
  }

  private drawMask(x: number, y: number, s: number, full: boolean) {
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.fillStyle = full ? "#f2f4fa" : "rgba(25,28,42,0.85)";
    c.strokeStyle = full ? "#0a0c14" : "rgba(150,160,190,0.6)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(0, -9);
    c.bezierCurveTo(8, -9, 10, 0, 6, 8);
    c.quadraticCurveTo(0, 13, -6, 8);
    c.bezierCurveTo(-10, 0, -8, -9, 0, -9);
    c.fill();
    c.stroke();
    if (full) {
      c.fillStyle = "#05060c";
      c.beginPath();
      c.ellipse(-3, 0, 1.8, 3.2, 0, 0, Math.PI * 2);
      c.ellipse(3, 0, 1.8, 3.2, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  private drawHUD() {
    const c = this.ctx;
    const p = this.p;
    // كرة الروح
    const ox = 62;
    const oy = 58;
    const R = 27;
    c.save();
    c.fillStyle = "rgba(6,8,14,0.9)";
    c.beginPath();
    c.arc(ox, oy, R, 0, Math.PI * 2);
    c.fill();
    c.save();
    c.beginPath();
    c.arc(ox, oy, R - 2, 0, Math.PI * 2);
    c.clip();
    const lvl = p.soul / 99;
    const top = oy + R - 2 * R * lvl;
    const g = c.createLinearGradient(0, top, 0, oy + R);
    g.addColorStop(0, "rgba(235,245,255,0.95)");
    g.addColorStop(1, "rgba(130,160,215,0.9)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(ox - R, oy + R);
    for (let x = -R; x <= R; x += 4) c.lineTo(ox + x, top + Math.sin(this.time * 3 + x * 0.3) * 1.6);
    c.lineTo(ox + R, oy + R);
    c.fill();
    c.restore();
    c.strokeStyle = "#d4d9e8";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(ox, oy, R, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "rgba(190,200,225,0.6)";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(ox + R, oy - 6);
    c.quadraticCurveTo(ox + R + 18, oy - 10, ox + R + 30, oy - 16);
    c.stroke();
    c.restore();
    if (p.soul >= 33 && p.hp < p.maxHp) this.txt("F", ox, oy, 14, "rgba(10,12,20,0.7)", "center", 1, false);

    for (let i = 0; i < p.maxHp; i++) this.drawMask(ox + R + 44 + i * 30, oy - 10, 1.1, i < p.hp);

    // العملات
    const gx = ox + R + 18;
    const gy = oy + 26;
    c.save();
    c.translate(gx, gy);
    c.fillStyle = "#cdd3e4";
    for (let i = 0; i < 6; i++) {
      c.rotate(Math.PI / 3);
      c.beginPath();
      c.ellipse(0, -6, 3, 6, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#0a0c14";
    c.beginPath();
    c.arc(0, 0, 3.5, 0, Math.PI * 2);
    c.fill();
    c.restore();
    this.txt(String(p.geo), gx + 16, gy + 1, 24, "#e8ecf5", "left", 1, false);
  }

  private drawOverlays() {
    const c = this.ctx;
    const p = this.p;

    // شريط الزعيم
    const b = this.boss;
    if (b && b.state !== "sleep") {
      const w = 440;
      const x = VW / 2 - w / 2;
      const y = VH - 46;
      this.txt("الحارس الصامت", VW / 2, y - 16, 22, "#e6e9f4");
      c.fillStyle = "rgba(0,0,0,0.6)";
      c.fillRect(x - 2, y - 2, w + 4, 10);
      c.fillStyle = "#e8ecf8";
      c.fillRect(x, y, (w * Math.max(0, b.hp)) / b.maxHp, 6);
      c.strokeStyle = "rgba(200,210,235,0.6)";
      c.strokeRect(x - 2.5, y - 2.5, w + 5, 11);
    }

    // اسم المنطقة
    if (this.banner.t > 0) {
      const t = this.banner.t;
      const a = clamp(Math.min(t, 1.2) / 1.2, 0, 1) * clamp((this.bannerTotal() - t) / 1, 0, 1);
      const bx = VW / 2;
      const by = VH * 0.3;
      this.txt(this.banner.text, bx, by, 54, "#e9edf7", "center", a);
      c.save();
      c.globalAlpha = a;
      const gr = c.createLinearGradient(bx - 200, 0, bx + 200, 0);
      gr.addColorStop(0, "rgba(220,228,245,0)");
      gr.addColorStop(0.5, "rgba(220,228,245,0.9)");
      gr.addColorStop(1, "rgba(220,228,245,0)");
      c.fillStyle = gr;
      c.fillRect(bx - 200, by + 38, 400, 1.4);
      c.fillStyle = "#e9edf7";
      c.beginPath();
      c.moveTo(bx, by + 33);
      c.lineTo(bx + 6, by + 39);
      c.lineTo(bx, by + 45);
      c.lineTo(bx - 6, by + 39);
      c.fill();
      c.restore();
    }

    // نصيحة التفاعل
    if (this.near && !this.dialog && !p.sitting && !p.dead) {
      const label = { bench: "استراحة", station: "المحطة", lore: "قراءة", lady: "التحدّث" }[this.near.kind];
      const hh = this.near.kind === "lady" ? 215 : this.near.kind === "station" ? 160 : 76;
      const sx = this.near.x - this.cam.x;
      const sy = this.near.y - this.cam.y - hh;
      c.fillStyle = "rgba(5,7,14,0.7)";
      c.strokeStyle = "rgba(200,210,235,0.6)";
      c.lineWidth = 1;
      c.beginPath();
      c.roundRect(sx - 46, sy - 15, 92, 30, 15);
      c.fill();
      c.stroke();
      this.txt(`${label}  ·  E`, sx, sy + 1, 17, "#e8ecf5");
    }

    // الحوار
    if (this.dialog) {
      const d = this.dialog;
      const line = d.lines[Math.min(d.i, d.lines.length - 1)] ?? "";
      const lines = this.wrap(line, 640, 26);
      const bh = 40 + lines.length * 36 + 26;
      const by = VH - bh - 36;
      c.fillStyle = "rgba(4,6,12,0.82)";
      c.strokeStyle = "rgba(200,212,240,0.5)";
      c.lineWidth = 1.2;
      c.beginPath();
      c.roundRect(VW / 2 - 380, by, 760, bh, 10);
      c.fill();
      c.stroke();
      lines.forEach((l, i) => this.txt(l, VW / 2, by + 36 + i * 36, 26, "#eef1fa"));
      this.txt(`${d.i + 1} / ${d.lines.length}   ▾`, VW / 2 - 330, by + bh - 18, 14, "rgba(190,200,225,0.7)", "left", 1, false);
    }

    // رسالة
    if (this.toast.t > 0) {
      const a = clamp(this.toast.t / 0.6, 0, 1);
      c.fillStyle = `rgba(4,6,12,${0.6 * a})`;
      c.beginPath();
      c.roundRect(VW / 2 - 300, 22, 600, 38, 19);
      c.fill();
      this.txt(this.toast.text, VW / 2, 42, 20, "#dfe5f4", "center", a);
    }

    if (this.fadeA > 0.001) {
      c.fillStyle = `rgba(0,0,0,${this.fadeA})`;
      c.fillRect(0, 0, VW, VH);
    }
  }

  private bannerTotal() {
    return 3.6;
  }
}
