import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { Assets } from "./assets";
import { audio } from "./audio";
import { Bot, type Actor, type Team } from "./character";
import { DIFFICULTY, WEAPONS, type MatchOptions, type Settings, type WeaponId } from "./config";
import { Effects } from "./effects";
import { Input } from "./input";
import { ViewModel } from "./viewmodel";
import { SITES, SPAWNS, World, type Barrel } from "./world";

export interface Feed {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  head: boolean;
  killerTeam: Team;
}

export interface Snapshot {
  hp: number;
  armor: number;
  money: number;
  weapon: WeaponId | "grenade";
  weaponName: string;
  mag: number;
  reserve: number;
  reloading: number;
  grenades: number;
  owned: { slot: number; id: string; name: string }[];
  spread: number;
  scoped: boolean;
  aiming: boolean;
  hitMarker: number;
  hitHead: boolean;
  damageDir: number;
  damageAlpha: number;
  score: [number, number];
  alive: [number, number];
  timer: number;
  phase: Phase;
  message: string;
  sub: string;
  feed: Feed[];
  round: number;
  wave: number;
  dead: boolean;
  spectating: string;
  canBuy: boolean;
  prompt: string;
  progress: number;
  bomb: "none" | "carried" | "planted";
  side: "attack" | "defense";
  board: { name: string; team: Team; kills: number; deaths: number; alive: boolean; you: boolean }[];
  fps: number;
  mode: MatchOptions["mode"];
  usingPad: boolean;
  locked: boolean;
}

type Phase = "freeze" | "live" | "post" | "over";

interface Nade {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  fuse: number;
  owner: Actor;
}

interface Pickup {
  mesh: THREE.Object3D;
  t: number;
  x: number;
  z: number;
}

interface Gun {
  mag: number;
  reserve: number;
}

const ALLY_NAMES = ["صقر", "فهد", "رعد", "نمر"];
const ENEMY_NAMES = ["الظل", "العقرب", "الذئب", "الأفعى", "الغراب", "الضبع", "القرش", "الوشق", "النسر", "الثعلب", "الدب", "الفك"];
const WIN_SCORE = 7;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(75, 1, 0.08, 400);
  private composer: EffectComposer | null = null;
  private world: World;
  private fx: Effects;
  private vm: ViewModel;
  input: Input;
  private bots: Bot[] = [];
  private raf = 0;
  private last = 0;
  paused = false;
  buyOpen = false;
  private disposed = false;

  private player: Actor = { name: "أنت", team: 0, pos: new THREE.Vector3(0, 0, 31), yaw: 0, hp: 100, armor: 0, alive: true, isPlayer: true, eye: 1.6, kills: 0, deaths: 0, protect: 0 };
  private pitch = 0;
  private vy = 0;
  private grounded = true;
  private vel = new THREE.Vector3();
  private weapon: WeaponId | "grenade" = "pistol";
  private previous: WeaponId = "knife";
  private primary: WeaponId | null = null;
  private secondary: WeaponId = "pistol";
  private guns = new Map<WeaponId, Gun>();
  private grenades = 1;
  private money = 800;
  private cooldown = 0;
  private reloadT = 0;
  private bloom = 0;
  private recoil = 0;
  private aim = 0;
  private stepAcc = 0;
  private shake = 0;
  private respawnT = 0;
  private specIndex = 0;

  private phase: Phase = "freeze";
  private timer = 6;
  private round = 1;
  private wave = 1;
  private score: [number, number] = [0, 0];
  private message = "";
  private sub = "";
  private messageT = 0;
  private feed: (Feed & { t: number })[] = [];
  private feedId = 0;
  private hitMarker = 0;
  private hitHead = false;
  private damageDir = 0;
  private damageAlpha = 0;
  private prompt = "";
  private progress = 0;
  private lossStreak = 0;

  private bombState: "none" | "carried" | "planted" = "none";
  private bombMesh: THREE.Group;
  private bombLight: THREE.PointLight;
  private beepT = 0;
  private planter: Actor | null = null;
  private targetSite = 0;
  private defuser: Actor | null = null;
  private botWork = 0;
  private playerWork = 0;

  private nades: Nade[] = [];
  private pickups: Pickup[] = [];

  private fps = 60;
  private fpsT = 0;
  private frames = 0;
  private scale = 1;
  private maxScale = 1;
  private hudT = 0;
  private radarT = 0;
  private resizeObs: ResizeObserver;
  private frustum = new THREE.Frustum();
  private mat = new THREE.Matrix4();
  private sphere = new THREE.Sphere(new THREE.Vector3(), 1.6);
  private low: boolean;
  private dynamicShadows: boolean;

  constructor(
    private host: HTMLElement,
    private assets: Assets,
    private opts: MatchOptions,
    private settings: Settings,
    private radar: HTMLCanvasElement,
    private onHud: (s: Snapshot) => void,
    private onPause: (p: boolean) => void,
    private onBuy: (b: boolean) => void,
  ) {
    let q = settings.quality;
    if (q === "auto") {
      const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
      const weak = (navigator.hardwareConcurrency || 4) <= 4;
      q = mobile || weak ? "low" : (navigator.hardwareConcurrency || 4) >= 8 ? "high" : "medium";
    }
    this.low = q === "low";
    this.dynamicShadows = q === "high";
    this.renderer = new THREE.WebGLRenderer({ antialias: q !== "low", powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.maxScale = Math.min(window.devicePixelRatio || 1, q === "high" ? 1.5 : q === "medium" ? 1.15 : 0.85);
    this.scale = this.maxScale;
    this.renderer.setPixelRatio(this.scale);
    this.renderer.shadowMap.enabled = q !== "low";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    host.appendChild(this.renderer.domElement);

    this.world = new World(assets, this.low);
    this.world.build(this.scene, this.renderer, q === "high" ? 2048 : q === "medium" ? 1536 : 0);
    if (q === "medium") {
      // static shadows: render the shadow map once
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.fx = new Effects(this.scene, this.low);
    this.vm = new ViewModel(assets, this.fx.flashTex);
    this.input = new Input(this.renderer.domElement);
    this.input.onLockLost = () => {
      if (!this.paused && !this.buyOpen && this.phase !== "over") this.setPaused(true);
    };

    if (q === "high") {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const vmPass = new RenderPass(this.vm.scene, this.vm.camera);
      vmPass.clear = false;
      vmPass.clearDepth = true;
      this.composer.addPass(vmPass);
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 1.1));
      this.composer.addPass(new OutputPass());
    }

    // bomb prop
    this.bombMesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.34), new THREE.MeshLambertMaterial({ color: 0x3c4436 }));
    body.position.y = 0.09;
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.1), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
    led.position.y = 0.2;
    this.bombLight = new THREE.PointLight(0xff2020, 0, 6);
    this.bombLight.position.y = 0.5;
    this.bombMesh.add(body, led, this.bombLight);
    this.bombMesh.visible = false;
    this.scene.add(this.bombMesh);

    this.setupMatch();

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    this.resize();
    audio.init();
    audio.setVolume(settings.volume);
    audio.wind(true);
    this.input.lock();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private resize() {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.scale);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.scale);
    this.composer?.setSize(w, h);
    this.camera.aspect = this.vm.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vm.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------ setup & rounds
  private addBot(team: Team, name: string, type: "soldier" | "enemy" | "hazmat", weapon: WeaponId) {
    const b = new Bot(this.assets[type], team);
    b.name = name;
    b.setWeapon(weapon);
    // only fully dynamic shadows may include characters; otherwise blob shadows are used
    if (!this.dynamicShadows) b.root.traverse((o) => (o.castShadow = false));
    this.scene.add(b.root);
    this.bots.push(b);
    return b;
  }

  private setupMatch() {
    const { mode } = this.opts;
    if (mode !== "survival") {
      ALLY_NAMES.forEach((n, i) => this.addBot(0, n, "soldier", (["rifle", "smg", "rifle", "shotgun"] as WeaponId[])[i]));
      for (let i = 0; i < 5; i++) this.addBot(1, ENEMY_NAMES[i], i === 4 ? "hazmat" : "enemy", (["rifle", "rifle", "smg", "shotgun", "rifle"] as WeaponId[])[i]);
    }
    if (mode === "deathmatch") {
      this.money = 16000;
      this.primary = "rifle";
      this.give("rifle");
    }
    if (mode === "survival") this.money = 500;
    this.give("pistol");
    this.startRound();
  }

  private give(id: WeaponId) {
    const d = WEAPONS[id];
    this.guns.set(id, { mag: d.mag, reserve: d.reserve });
  }

  private announce(msg: string, sub = "", dur = 2.5) {
    this.message = msg;
    this.sub = sub;
    this.messageT = dur;
  }

  private yawTo(x0: number, z0: number, x1: number, z1: number) {
    return Math.atan2(-(x1 - x0), -(z1 - z0));
  }

  private placePlayer(x: number, z: number) {
    this.player.pos.set(x, 0, z);
    this.player.yaw = this.yawTo(x, z, 0, z > 0 ? z - 10 : z + 10);
    this.pitch = 0;
    this.vel.set(0, 0, 0);
    this.vy = 0;
    this.player.alive = true;
    this.player.hp = 100;
  }

  private startRound() {
    const { mode } = this.opts;
    this.nades.forEach((n) => this.scene.remove(n.mesh));
    this.nades = [];
    this.fx.clearDecals();
    this.world.resetBarrels();
    this.renderer.shadowMap.needsUpdate = true;
    this.pickups.forEach((p) => this.scene.remove(p.mesh));
    this.pickups = [];
    this.bombMesh.visible = false;
    this.bombState = "none";
    this.planter = this.defuser = null;
    this.botWork = this.playerWork = 0;

    if (mode === "bomb") {
      const attackSouth = this.opts.side === "attack";
      const mine = attackSouth ? SPAWNS.south : SPAWNS.north;
      const theirs = attackSouth ? SPAWNS.north : SPAWNS.south;
      const wasDead = !this.player.alive;
      this.placePlayer(mine[0][0], mine[0][1]);
      if (wasDead) this.loseLoadout();
      let a = 1;
      let e = 0;
      for (const b of this.bots) {
        const s = b.team === 0 ? mine[a++] : theirs[e++];
        b.spawn(s[0], s[1], this.yawTo(s[0], s[1], 0, 0));
        b.armor = 50;
      }
      this.targetSite = Math.random() < 0.5 ? 0 : 1;
      this.bombState = "carried";
      this.phase = "freeze";
      this.timer = 7;
      this.announce(`الجولة ${this.round}`, this.opts.side === "attack" ? "ازرع القنبلة في الموقع A أو B — اضغط B للشراء" : "دافع عن الموقعين A و B — اضغط B للشراء", 5);
    } else if (mode === "survival") {
      this.placePlayer(0, 8);
      this.player.yaw = 0;
      this.phase = "freeze";
      this.timer = 8;
      this.announce("البقاء", "استعد… الأعداء قادمون. اضغط B للشراء", 5);
    } else {
      this.placePlayer(SPAWNS.south[0][0], SPAWNS.south[0][1]);
      let a = 1;
      let e = 0;
      for (const b of this.bots) {
        const s = b.team === 0 ? SPAWNS.south[a++] : SPAWNS.north[e++];
        b.spawn(s[0], s[1], this.yawTo(s[0], s[1], 0, 0));
      }
      this.phase = "freeze";
      this.timer = 3;
      this.announce("اشتباك الفرق", "أول فريق يصل إلى ٤٠ قتلة يفوز", 3);
      for (const [x, z] of [[0, 2], [-24, -2], [24, -12]]) this.addPickup(x, z);
    }
    this.cooldown = this.reloadT = 0;
    this.guns.forEach((g, id) => {
      g.mag = WEAPONS[id].mag;
      g.reserve = WEAPONS[id].reserve;
    });
    this.equip(this.primary ?? this.secondary, true);
  }

  private loseLoadout() {
    this.primary = null;
    this.guns.clear();
    this.secondary = "pistol";
    this.give("pistol");
    this.player.armor = 0;
    this.grenades = 1;
  }

  private spawnWave() {
    this.bots.forEach((b) => b.dispose());
    this.bots = [];
    const n = Math.min(3 + this.wave * 2, 16);
    const points = SPAWNS.any
      .filter((p) => Math.hypot(p[0] - this.player.pos.x, p[1] - this.player.pos.z) > 18)
      .sort(() => Math.random() - 0.5);
    for (let i = 0; i < n; i++) {
      const heavy = this.wave >= 3 && i % 5 === 0;
      const weapons: WeaponId[] = this.wave === 1 ? ["pistol"] : this.wave === 2 ? ["smg", "pistol"] : ["rifle", "smg", "shotgun"];
      const b = this.addBot(1, ENEMY_NAMES[i % ENEMY_NAMES.length], heavy ? "hazmat" : "enemy", heavy ? "shotgun" : weapons[i % weapons.length]);
      b.heavy = heavy;
      b.maxHp = heavy ? 220 + this.wave * 10 : 70 + this.wave * 6;
      b.speed = heavy ? 2.4 : 3.1 + Math.min(1, this.wave * 0.1);
      const p = points[i % points.length];
      const [x, z] = this.world.randomPoint(p[0], p[1], 3);
      b.spawn(x, z, this.yawTo(x, z, this.player.pos.x, this.player.pos.z));
      b.lastSeen.copy(this.player.pos);
    }
    this.announce(`الموجة ${this.wave}`, `${n} أعداء`, 3);
    audio.say(`الموجة ${this.wave}`);
  }

  private addPickup(x: number, z: number) {
    const src = this.assets.env.get("Health");
    if (!src) return;
    const mesh = src.clone(true);
    mesh.position.set(x, 0.2, z);
    this.scene.add(mesh);
    this.pickups.push({ mesh, t: 0, x, z });
  }

  private endRound(winner: Team, reason: string) {
    if (this.phase === "post" || this.phase === "over") return;
    this.score[winner]++;
    this.phase = "post";
    this.timer = 5;
    const won = winner === 0;
    if (won) {
      this.money += 3250;
      this.lossStreak = 0;
    } else {
      this.money += 1900 + Math.min(3, this.lossStreak++) * 500;
    }
    this.money = Math.min(16000, this.money);
    audio.jingle(won);
    audio.say(won ? "فاز فريقك" : "فاز العدو");
    this.announce(won ? "فزتم بالجولة" : "خسرتم الجولة", reason, 5);
  }

  private finish(won: boolean, sub: string) {
    this.phase = "over";
    audio.jingle(won);
    this.announce(won ? "انتصار!" : "انتهت المباراة", sub, 9999);
    this.input.unlock();
  }

  // ------------------------------------------------ player actions
  private equip(id: WeaponId | "grenade", force = false) {
    if (!force && id === this.weapon) return;
    if (this.weapon !== "grenade" && id !== this.weapon) this.previous = this.weapon;
    this.weapon = id;
    this.reloadT = 0;
    this.cooldown = Math.max(this.cooldown, 0.3);
    this.vm.equip(id);
  }

  private hasScope() {
    return this.weapon !== "grenade" && (WEAPONS[this.weapon].cls === "sniper" || !!WEAPONS[this.weapon].look.scope);
  }

  private inventory(): (WeaponId | "grenade")[] {
    const list: (WeaponId | "grenade")[] = [];
    if (this.primary) list.push(this.primary);
    list.push(this.secondary, "knife");
    if (this.grenades > 0) list.push("grenade");
    return list;
  }

  canBuy() {
    if (!this.player.alive || this.phase === "over") return false;
    if (this.opts.mode === "deathmatch" || this.opts.mode === "survival") return true;
    return this.phase === "freeze" || (this.phase === "live" && this.timer > 100);
  }

  buy(item: WeaponId | "grenade" | "armor" | "ammo"): boolean {
    if (!this.canBuy()) return false;
    const price = item === "grenade" ? 300 : item === "armor" ? 650 : item === "ammo" ? 200 : WEAPONS[item].price;
    if (this.money < price) return false;
    if (item === "grenade") {
      if (this.grenades >= 3) return false;
      this.grenades++;
    } else if (item === "armor") {
      if (this.player.armor >= 100) return false;
      this.player.armor = 100;
    } else if (item === "ammo") {
      this.guns.forEach((g, id) => {
        g.mag = WEAPONS[id].mag;
        g.reserve = WEAPONS[id].reserve;
      });
    } else {
      const slot = WEAPONS[item].slot;
      if (slot === 3 || this.primary === item || this.secondary === item) return false;
      if (slot === 2) {
        this.guns.delete(this.secondary);
        this.secondary = item;
      } else {
        if (this.primary) this.guns.delete(this.primary);
        this.primary = item;
      }
      this.give(item);
      this.equip(item, true);
    }
    this.money -= price;
    audio.pickup();
    this.pushHud();
    return true;
  }

  setBuy(open: boolean) {
    if (open && !this.canBuy()) return;
    if (this.buyOpen === open) return;
    this.buyOpen = open;
    if (open) this.input.unlock();
    else this.input.lock();
    this.onBuy(open);
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (p) {
      this.input.unlock();
      if (this.buyOpen) this.setBuy(false);
      this.input.unlock();
    } else this.input.lock();
    void (p ? audio.ctx?.suspend() : audio.ctx?.resume());
    this.onPause(p);
  }

  applySettings(s: Settings) {
    this.settings = s;
    audio.setVolume(s.volume);
  }

  private startReload() {
    if (this.weapon === "grenade" || this.weapon === "knife" || this.reloadT > 0) return;
    const g = this.guns.get(this.weapon);
    const d = WEAPONS[this.weapon];
    if (!g || g.mag >= d.mag || g.reserve <= 0) return;
    this.reloadT = d.reload;
    audio.reload(d.reload);
  }

  private eyePos(out = new THREE.Vector3()) {
    return out.set(this.player.pos.x, this.player.pos.y + this.player.eye, this.player.pos.z);
  }

  private lookDir(spread = 0) {
    const yaw = this.player.yaw;
    const d = new THREE.Vector3(-Math.sin(yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(yaw) * Math.cos(this.pitch));
    if (spread) d.add(new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * spread)).normalize();
    return d;
  }

  private currentSpread() {
    if (this.weapon === "grenade" || this.weapon === "knife") return 0;
    const d = WEAPONS[this.weapon];
    const speed = Math.hypot(this.vel.x, this.vel.z);
    let s = d.spread + this.bloom;
    if (d.cls === "sniper") s = this.aim > 0.8 ? d.spread : 0.06;
    else if (d.cls !== "shotgun") s *= 1 - this.aim * 0.5;
    s += (speed / 5) * 0.025;
    if (!this.grounded) s += 0.06;
    if (this.player.eye < 1.3) s *= 0.7;
    return s;
  }

  private fire() {
    const w = this.weapon;
    if (w === "grenade") {
      this.throwNade(this.player, this.eyePos(), this.lookDir());
      this.grenades--;
      this.cooldown = 0.9;
      this.vm.fire();
      if (this.grenades <= 0) this.equip(this.primary ?? this.secondary);
      return;
    }
    const d = WEAPONS[w];
    this.player.protect = 0;
    if (w === "knife") {
      this.cooldown = d.interval;
      this.vm.fire();
      audio.swing();
      const o = this.eyePos();
      const dir = this.lookDir();
      for (const b of this.bots) {
        if (!b.alive || b.team === 0) continue;
        const to = b.pos.clone().setY(b.pos.y + 1).sub(o);
        if (to.length() < 2.2 && to.normalize().dot(dir) > 0.5 && this.world.visible(o, b.pos.clone().setY(b.pos.y + 1))) {
          const back = Math.cos(angleDiff(this.player.yaw, b.yaw)) > 0.5;
          this.fx.blood(b.pos.clone().setY(1.1), dir);
          this.hurt(b, back ? 200 : d.damage, this.player, "knife", false);
          break;
        }
      }
      return;
    }
    const g = this.guns.get(w)!;
    if (g.mag <= 0) {
      audio.click();
      this.cooldown = 0.25;
      this.startReload();
      return;
    }
    g.mag--;
    this.cooldown = d.interval;
    this.vm.fire();
    audio.sample(d.sounds[(Math.random() * d.sounds.length) | 0], d.look.silencer ? 0.28 : 0.75, undefined, undefined, d.pitch);
    this.input.rumble(d.recoil * 8, 0.6, 70);
    const o = this.eyePos();
    const spread = this.currentSpread();
    const muzzle = o.clone().addScaledVector(this.lookDir(), 0.6);
    muzzle.y -= 0.12;
    muzzle.x += Math.cos(this.player.yaw) * 0.14;
    muzzle.z -= Math.sin(this.player.yaw) * 0.14;
    for (let i = 0; i < d.pellets; i++) {
      const dir = this.lookDir(d.pellets > 1 ? spread : spread * 1.4);
      const end = this.shot(this.player, o, dir, w);
      if (i < 3 && (d.pellets > 1 || Math.random() < 0.7)) this.fx.tracer(muzzle, end);
    }
    const kick = d.recoil * (this.player.eye < 1.3 ? 0.65 : 1) * (1 - this.aim * 0.25);
    this.pitch += kick;
    this.recoil += kick * 0.7;
    this.player.yaw += (Math.random() - 0.5) * kick * 0.6;
    this.bloom = Math.min(0.05, this.bloom + d.spread * 0.45);
    this.shake = Math.max(this.shake, d.recoil * 0.5);
    // bots hear gunfire
    for (const b of this.bots)
      if (b.alive && b.team !== 0 && !b.target && b.pos.distanceTo(this.player.pos) < (d.look.silencer ? 10 : 30)) {
        b.lastSeen.copy(this.player.pos);
        b.memory = 5;
      }
    if (g.mag === 0) setTimeout(() => !this.disposed && this.weapon === w && this.startReload(), 250);
  }

  // ------------------------------------------------ combat
  private shot(shooter: Actor, o: THREE.Vector3, dir: THREE.Vector3, weapon: WeaponId): THREE.Vector3 {
    const d = WEAPONS[weapon];
    const wall = this.world.raycast(o, dir, 200);
    let best = wall.dist;
    let victim: Actor | null = null;
    let head = false;
    const test = (a: Actor) => {
      if (!a.alive || a.team === shooter.team) return;
      const crouch = a.isPlayer && a.eye < 1.3 ? 0.45 : 0;
      // head sphere
      const hx = a.pos.x - o.x, hy = a.pos.y + 1.55 - crouch - o.y, hz = a.pos.z - o.z;
      const tc = hx * dir.x + hy * dir.y + hz * dir.z;
      if (tc > 0 && tc < best) {
        const d2 = hx * hx + hy * hy + hz * hz - tc * tc;
        if (d2 < 0.25 * 0.25) {
          best = tc;
          victim = a;
          head = true;
          return;
        }
      }
      // body capsule approximated by closest approach on the XZ plane
      const len2 = dir.x * dir.x + dir.z * dir.z || 1e-6;
      const t = (hx * dir.x + hz * dir.z) / len2;
      if (t > 0 && t < best) {
        const px = o.x + dir.x * t - a.pos.x, pz = o.z + dir.z * t - a.pos.z;
        const y = o.y + dir.y * t - a.pos.y;
        if (px * px + pz * pz < 0.36 * 0.36 && y > 0 && y < 1.36 - crouch) {
          best = t;
          victim = a;
          head = false;
        }
      }
    };
    for (const b of this.bots) test(b);
    if (!shooter.isPlayer) test(this.player);
    const end = o.clone().addScaledVector(dir, best);
    if (victim) {
      const v = victim as Actor;
      let dmg = d.damage * (head ? d.head : 1);
      if (d.cls !== "sniper") dmg *= Math.max(0.55, 1 - Math.max(0, best - (d.cls === "shotgun" ? 6 : 18)) * (d.cls === "shotgun" ? 0.06 : 0.008));
      if (!shooter.isPlayer) {
        dmg *= v.isPlayer ? DIFFICULTY[this.opts.difficulty].dmg : shooter.team === 0 ? 0.75 : 0.5;
        if (head) dmg *= 0.55;
      }
      this.fx.blood(end, dir);
      this.hurt(v, dmg, shooter, weapon, head);
    } else if (wall.dist < 200) {
      this.fx.impact(end, wall.normal);
      if (Math.random() < 0.4) audio.impact(end.x, end.z);
      if (wall.box?.barrel) this.damageBarrel(wall.box.barrel, d.damage, shooter);
    }
    return end;
  }

  private hurt(v: Actor, dmg: number, by: Actor, weapon: WeaponId | "grenade" | "bomb", head: boolean) {
    if (!v.alive || v.protect > 0 || this.phase === "over") return;
    if (v.armor > 0) {
      const absorbed = Math.min(v.armor, dmg * 0.4);
      v.armor -= absorbed;
      dmg -= absorbed;
    }
    v.hp -= dmg;
    if (by.isPlayer && v !== by) {
      this.hitMarker = 0.18;
      this.hitHead = head;
      audio.hit(head);
    }
    if (v.isPlayer) {
      audio.hurt();
      this.input.rumble(0.8, 0.5, 160);
      this.shake = Math.max(this.shake, 0.025);
      this.damageDir = angleDiff(this.yawTo(v.pos.x, v.pos.z, by.pos.x, by.pos.z), this.player.yaw);
      this.damageAlpha = 1;
    } else {
      const b = v as Bot;
      if (!b.target && by !== v) {
        b.lastSeen.copy(by.pos);
        b.memory = 6;
        b.yaw = this.yawTo(b.pos.x, b.pos.z, by.pos.x, by.pos.z);
      }
      b.flinch = 0.18;
    }
    if (v.hp <= 0) this.kill(v, by, weapon, head);
  }

  private kill(v: Actor, by: Actor, weapon: WeaponId | "grenade" | "bomb", head: boolean) {
    if (v.isPlayer) {
      v.alive = false;
      v.hp = 0;
      v.deaths++;
      this.playerWork = 0;
      this.aim = 0;
      this.respawnT = 4;
      if (this.buyOpen) this.setBuy(false);
    } else (v as Bot).die();
    const name = weapon === "grenade" ? "قنبلة يدوية" : weapon === "bomb" ? "الانفجار" : WEAPONS[weapon].name;
    if (by !== v && by.team !== v.team) by.kills++;
    this.feed.push({ id: ++this.feedId, killer: by.name, victim: v.name, weapon: name, head, killerTeam: by.team, t: 5 });
    if (this.feed.length > 5) this.feed.shift();
    if (this.bombState === "carried" && this.planter === v) this.planter = null;

    if (by.isPlayer && v !== by) {
      const reward = weapon === "grenade" || weapon === "bomb" ? 300 : WEAPONS[weapon].reward;
      this.money = Math.min(16000, this.money + reward);
      if (head) this.announce("إصابة في الرأس!", `+${reward}$`, 1.2);
    }
    if (this.opts.mode === "survival" && !v.isPlayer && Math.random() < 0.22) this.addPickup(v.pos.x, v.pos.z);
    if (this.opts.mode === "deathmatch" && by.team !== v.team) {
      this.score[by.team]++;
      if (this.score[by.team] >= 40) this.finish(by.team === 0, `النتيجة ${this.score[0]} - ${this.score[1]}`);
    }
  }

  private damageBarrel(b: Barrel, dmg: number, by: Actor) {
    if (b.hp <= 0) return;
    b.hp -= dmg;
    if (b.hp > 0) return;
    b.mesh.visible = false;
    this.world.removeSolid(b.box);
    this.renderer.shadowMap.needsUpdate = true;
    this.explode(new THREE.Vector3(b.x, 0, b.z), 5.5, 130, by, 1);
  }

  private explode(p: THREE.Vector3, radius: number, damage: number, by: Actor, scale: number) {
    this.fx.explosion(p, scale);
    audio.explosion(p.x, p.z);
    const d = p.distanceTo(this.player.pos);
    this.shake = Math.max(this.shake, Math.max(0, 0.09 - d * 0.004) * scale);
    if (d < 15) this.input.rumble(1, 1, 350);
    const from = p.clone().setY(p.y + 0.7);
    for (const a of [this.player, ...this.bots] as Actor[]) {
      if (!a.alive) continue;
      // no friendly fire, but you can hurt yourself
      if (a !== by && a.team === by.team) continue;
      const to = a.pos.clone().setY(a.pos.y + 1);
      const dist = from.distanceTo(to);
      if (dist > radius || !this.world.visible(from, to)) continue;
      this.hurt(a, damage * (1 - (dist / radius) * 0.75) * (a === by ? 0.5 : 1), by, "grenade", false);
    }
    for (const b of this.world.barrels) if (b.hp > 0 && Math.hypot(b.x - p.x, b.z - p.z) < radius * 0.7) setTimeout(() => !this.disposed && this.damageBarrel(b, 100, by), 150);
  }

  private throwNade(owner: Actor, from: THREE.Vector3, dir: THREE.Vector3) {
    const src = this.assets.guns.get("Grenade");
    const mesh = src ? src.clone(true) : new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshLambertMaterial({ color: 0x334422 }));
    mesh.scale.multiplyScalar(0.35);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    this.scene.add(mesh);
    const vel = dir.clone().multiplyScalar(15);
    vel.y += 3.5;
    this.nades.push({ mesh, vel, fuse: 1.9, owner });
    audio.swing();
  }

  private updateNades(dt: number) {
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i];
      n.fuse -= dt;
      n.vel.y -= 14 * dt;
      const p = n.mesh.position;
      for (const axis of ["x", "y", "z"] as const) {
        const old = p[axis];
        p[axis] += n.vel[axis] * dt;
        if (this.world.collides(p.x, p.y - 0.1, p.z, 0.1, 0.2) || p.y < 0.1) {
          p[axis] = axis === "y" ? Math.max(0.1, old) : old;
          if (Math.abs(n.vel[axis]) > 2) audio.impact(p.x, p.z);
          n.vel[axis] *= -0.4;
          n.vel.multiplyScalar(0.82);
        }
      }
      n.mesh.rotation.x += dt * n.vel.length();
      if (n.fuse <= 0) {
        this.scene.remove(n.mesh);
        this.nades.splice(i, 1);
        this.explode(p.clone().setY(Math.max(0, p.y - 0.1)), 7, 120, n.owner, 1.1);
      }
    }
  }

  // ------------------------------------------------ player update
  private updatePlayer(dt: number) {
    const i = this.input;
    const p = this.player;
    if (!p.alive) {
      if (this.opts.mode === "deathmatch" && this.phase === "live") {
        this.respawnT -= dt;
        if (this.respawnT <= 0) this.respawnPlayer();
      }
      if (i.pressed("fire") || i.pressed("jump")) this.specIndex++;
      return;
    }
    p.protect = Math.max(0, p.protect - dt);
    const locked = this.buyOpen || this.phase === "over";

    const scoped = this.hasScope() && this.aim > 0.8;
    const zoomSens = scoped ? 0.3 : 1 - this.aim * 0.35;
    if (!locked) {
      const inv = this.settings.invertY ? -1 : 1;
      const sens = 0.0022 * this.settings.sensitivity * zoomSens;
      p.yaw -= i.lookX * sens;
      this.pitch -= i.lookY * sens * inv;
      // gamepad look with aim friction / magnetism
      let friction = 1;
      if (this.settings.aimAssist && (i.usingPad || i.touch.size || i.touchMove.x || i.touchMove.y)) {
        const assist = this.aimTarget();
        if (assist) {
          friction = 0.55;
          const k = Math.min(1, dt * (i.down("aim") || i.down("fire") ? 4 : 1.5));
          p.yaw += assist.yaw * k;
          this.pitch += assist.pitch * k * 0.6;
        }
      }
      p.yaw -= i.padLookX * 3.2 * this.settings.padSensitivity * zoomSens * friction * dt;
      this.pitch -= i.padLookY * 2.2 * this.settings.padSensitivity * zoomSens * friction * dt * inv;
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.45, 1.45);

    // recoil recovery
    const back = this.recoil * Math.min(1, dt * 7);
    this.recoil -= back;
    this.pitch -= back * 0.75;
    this.bloom *= Math.exp(-6 * dt);

    const frozen = locked || (this.phase === "freeze" && this.opts.mode !== "survival");
    const crouch = !locked && i.down("crouch");
    let targetEye = crouch ? 1.1 : 1.6;
    if (!crouch && p.eye < 1.3 && this.world.collides(p.pos.x, p.pos.y, p.pos.z, 0.35, 1.75)) targetEye = 1.1;
    p.eye += (targetEye - p.eye) * Math.min(1, dt * 12);
    const def = this.weapon === "grenade" ? null : WEAPONS[this.weapon];
    let speed = 5.2 * (def?.speed ?? 1);
    if (crouch) speed *= 0.45;
    else if (i.down("walk")) speed *= 0.55;
    speed *= 1 - this.aim * 0.4;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const rx = -fz, rz = fx;
    const mx = frozen ? 0 : i.moveX;
    const my = frozen ? 0 : i.moveY;
    const tx = (fx * my + rx * mx) * speed;
    const tz = (fz * my + rz * mx) * speed;
    const accel = Math.min(1, dt * (this.grounded ? 14 : 3));
    this.vel.x += (tx - this.vel.x) * accel;
    this.vel.z += (tz - this.vel.z) * accel;
    if (!frozen && this.grounded && i.pressed("jump")) {
      this.vy = 6.2;
      this.grounded = false;
    }
    this.vy -= 18 * dt;
    const res = this.world.move(p.pos, this.vel.x * dt, this.vy * dt, this.vel.z * dt, 0.35, crouch ? 1.25 : 1.75);
    if (res.ground && this.vy < 0) {
      if (this.vy < -5) audio.step(undefined, undefined, 0.6);
      this.vy = 0;
    }
    if (res.ceil && this.vy > 0) this.vy = 0;
    this.grounded = res.ground;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hs > 3.2) {
      this.stepAcc += hs * dt;
      if (this.stepAcc > 2) {
        this.stepAcc = 0;
        audio.step();
      }
    }

    // pickups
    for (let k = this.pickups.length - 1; k >= 0; k--) {
      const h = this.pickups[k];
      if (h.mesh.visible && Math.hypot(h.x - p.pos.x, h.z - p.pos.z) < 1 && p.hp < 100) {
        p.hp = Math.min(100, p.hp + 40);
        audio.pickup();
        if (this.opts.mode === "deathmatch") h.t = 15;
        else {
          this.scene.remove(h.mesh);
          this.pickups.splice(k, 1);
        }
      }
    }

    if (locked) {
      this.aim = Math.max(0, this.aim - dt * 8);
      return;
    }

    // weapon switching
    const inv = this.inventory();
    if (i.pressed("slot1") && this.primary) this.equip(this.primary);
    if (i.pressed("slot2")) this.equip(this.secondary);
    if (i.pressed("slot3")) this.equip("knife");
    if (i.pressed("slot4") && this.grenades > 0) this.equip("grenade");
    if (i.pressed("lastWeapon") && inv.includes(this.previous)) this.equip(this.previous);
    if (i.pressed("next")) this.equip(inv[(inv.indexOf(this.weapon) + 1) % inv.length]);
    if (i.pressed("prev")) this.equip(inv[(inv.indexOf(this.weapon) + inv.length - 1) % inv.length]);
    // quick grenade: one button throws
    if (i.pressed("grenade") && this.grenades > 0 && this.cooldown <= 0 && this.phase !== "freeze") {
      this.throwNade(p, this.eyePos(), this.lookDir());
      this.grenades--;
      this.cooldown = 0.7;
      if (this.weapon === "grenade" && !this.grenades) this.equip(this.primary ?? this.secondary);
    }

    if (i.pressed("reload") && !this.prompt) this.startReload();
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0 && def) {
        const g = this.guns.get(def.id)!;
        const n = Math.min(def.mag - g.mag, g.reserve);
        g.mag += n;
        g.reserve -= n;
      }
    }
    const wantAim = i.down("aim") && this.weapon !== "knife" && this.weapon !== "grenade" && this.reloadT <= 0;
    this.aim = THREE.MathUtils.clamp(this.aim + (wantAim ? dt * 7 : -dt * 7), 0, 1);

    this.cooldown -= dt;
    const auto = def ? def.auto : false;
    const trigger = auto ? i.down("fire") : i.pressed("fire");
    const shotgunInterrupt = trigger && this.reloadT > 0 && def?.cls === "shotgun" && (this.guns.get(def.id)?.mag ?? 0) > 0;
    if (shotgunInterrupt) this.reloadT = 0;
    if (trigger && this.cooldown <= 0 && this.reloadT <= 0 && this.phase !== "freeze") this.fire();
  }

  private aimTarget() {
    const o = this.eyePos();
    let best: { yaw: number; pitch: number } | null = null;
    let bestAng = 0.13;
    for (const b of this.bots) {
      if (!b.alive || b.team === 0) continue;
      const t = b.pos.clone().setY(b.pos.y + 1.15);
      const dy = angleDiff(this.yawTo(o.x, o.z, t.x, t.z), this.player.yaw);
      const dp = Math.atan2(t.y - o.y, Math.hypot(t.x - o.x, t.z - o.z)) - this.pitch;
      const ang = Math.hypot(dy, dp);
      if (ang < bestAng && this.world.visible(o, t)) {
        bestAng = ang;
        best = { yaw: dy, pitch: dp };
      }
    }
    return best;
  }

  private safeSpawn(team: Team): [number, number] {
    let best: [number, number] = team === 0 ? [0, 31] : [0, -31];
    let bestScore = -1;
    for (let k = 0; k < 6; k++) {
      const s = SPAWNS.any[(Math.random() * SPAWNS.any.length) | 0];
      let near = 99;
      for (const a of [this.player, ...this.bots] as Actor[]) if (a.alive && a.team !== team) near = Math.min(near, Math.hypot(a.pos.x - s[0], a.pos.z - s[1]));
      if (near > bestScore) {
        bestScore = near;
        best = s;
      }
    }
    return this.world.randomPoint(best[0], best[1], 2);
  }

  private respawnPlayer() {
    const [x, z] = this.safeSpawn(0);
    this.placePlayer(x, z);
    this.player.yaw = this.yawTo(x, z, 0, 0);
    this.player.protect = 2;
    this.guns.forEach((g, id) => {
      g.mag = WEAPONS[id].mag;
      g.reserve = WEAPONS[id].reserve;
    });
    this.grenades = Math.max(1, this.grenades);
    this.equip(this.primary ?? this.secondary, true);
  }

  // ------------------------------------------------ AI
  private updateBot(b: Bot, dt: number) {
    if (!b.alive) {
      if (b.dying > 0) {
        b.dying -= dt;
        b.animate(dt, 5, true);
        if (b.dying <= 0) b.root.visible = false;
      }
      if (this.opts.mode === "deathmatch" && this.phase === "live") {
        b.respawn += dt;
        if (b.respawn > 4) {
          b.respawn = 0;
          const [x, z] = this.safeSpawn(b.team);
          b.spawn(x, z, this.yawTo(x, z, 0, 0));
          b.protect = 1.5;
        }
      }
      return;
    }
    b.protect = Math.max(0, b.protect - dt);
    const diff = DIFFICULTY[this.opts.difficulty];
    const active = this.phase === "live" || this.phase === "post";

    // perception
    b.think -= dt;
    if (b.think <= 0 && active) {
      b.think = 0.18;
      const eye = b.pos.clone().setY(b.pos.y + b.eye);
      let best: Actor | null = null;
      let bestD = 55;
      for (const a of [this.player, ...this.bots] as Actor[]) {
        if (!a.alive || a.team === b.team) continue;
        const d = a.pos.distanceTo(b.pos);
        if (d >= bestD) continue;
        const ang = Math.abs(angleDiff(this.yawTo(b.pos.x, b.pos.z, a.pos.x, a.pos.z), b.yaw));
        if (ang > 1.25 && d > 4 && a !== b.target) continue;
        const to = a.pos.clone().setY(a.pos.y + (a.isPlayer ? a.eye - 0.2 : 1.3));
        if (!this.world.visible(eye, to)) continue;
        best = a;
        bestD = d;
      }
      if (best !== b.target) b.seenFor = 0;
      b.target = best;
    }
    if (b.target && !b.target.alive) b.target = null;

    let moveX = 0;
    let moveZ = 0;
    let wantYaw = b.yaw;
    let shooting = false;
    b.cooldown -= dt;
    b.shooting -= dt;
    b.flinch -= dt;

    if (b.target && active) {
      const t = b.target;
      b.seenFor += dt;
      b.lastSeen.copy(t.pos);
      b.memory = 4;
      const dist = t.pos.distanceTo(b.pos);
      wantYaw = this.yawTo(b.pos.x, b.pos.z, t.pos.x, t.pos.z);
      b.strafeTime -= dt;
      if (b.strafeTime <= 0) {
        b.strafeTime = rand(0.5, 1.4);
        const skill = this.opts.difficulty === "easy" ? 0.35 : 0.65;
        b.strafe = Math.random() < skill ? (Math.random() < 0.5 ? -1 : 1) : 0;
      }
      const fx = -Math.sin(wantYaw), fz = -Math.cos(wantYaw);
      const approach = b.weapon === "shotgun" || b.heavy ? (dist > 6 ? 1 : 0) : dist > 24 ? 0.7 : dist < 5 ? -0.6 : 0;
      moveX = fx * approach + -fz * b.strafe * 0.7;
      moveZ = fz * approach + fx * b.strafe * 0.7;
      const aligned = Math.abs(angleDiff(wantYaw, b.yaw)) < 0.25;
      if (b.seenFor > diff.react && aligned) {
        shooting = true;
        if (b.reloading <= 0 && b.cooldown <= 0) this.botShoot(b, t, dist);
      }
    } else if (active) {
      this.botObjective(b, dt);
      if (b.path.length) {
        const [tx, tz] = b.path[0];
        const dx = tx - b.pos.x, dz = tz - b.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.45) b.path.shift();
        else {
          moveX = dx / d;
          moveZ = dz / d;
          wantYaw = this.yawTo(b.pos.x, b.pos.z, tx, tz);
        }
      } else if (b.memory > 0) wantYaw = this.yawTo(b.pos.x, b.pos.z, b.lastSeen.x, b.lastSeen.z);
      else if (b.goal) wantYaw = b.yaw + Math.sin(performance.now() / 900 + b.think * 40) * dt * 1.4;
    }
    b.memory -= dt;
    if (b.reloading > 0) {
      b.reloading -= dt;
      if (b.reloading <= 0) b.ammo = WEAPONS[b.weapon].mag;
    }

    const turn = angleDiff(wantYaw, b.yaw);
    b.yaw += THREE.MathUtils.clamp(turn, -dt * 7, dt * 7);

    // separation
    if (active) {
      for (const o of this.bots) {
        if (o === b || !o.alive) continue;
        const dx = b.pos.x - o.pos.x, dz = b.pos.z - o.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.7 && d2 > 1e-4) {
          moveX += (dx / Math.sqrt(d2)) * 0.6;
          moveZ += (dz / Math.sqrt(d2)) * 0.6;
        }
      }
    }

    const len = Math.hypot(moveX, moveZ);
    let speed = b.speed * (b.target ? 0.6 : 1);
    if (len < 0.05) speed = 0;
    else {
      moveX /= len;
      moveZ /= len;
    }
    const ox = b.pos.x, oz = b.pos.z;
    this.world.move(b.pos, moveX * speed * dt, -6 * dt, moveZ * speed * dt, 0.34, 1.75);
    const moved = Math.hypot(b.pos.x - ox, b.pos.z - oz);
    if (speed > 0 && moved < speed * dt * 0.3) {
      b.stuck += dt;
      if (b.stuck > 0.7) {
        b.stuck = 0;
        b.path = [];
        b.repath = 0;
        b.strafe *= -1;
        if (!b.target) {
          const [x, z] = this.world.randomPoint(b.pos.x, b.pos.z, 3);
          b.path = [[x, z]];
        }
      }
    } else b.stuck = 0;
    if (speed > 0 && moved > 0) {
      b.stepAcc += moved;
      if (b.stepAcc > 2.2) {
        b.stepAcc = 0;
        if (b.pos.distanceTo(this.player.pos) < 18) audio.step(b.pos.x, b.pos.z, 0.5);
      }
    }

    const moving = moved > dt * 0.8;
    const firing = shooting || b.shooting > 0;
    b.play(moving ? (firing ? "Run_Shoot" : "Run_Gun") : firing ? "Idle_Shoot" : "Idle");
    b.sync();
  }

  private botShoot(b: Bot, t: Actor, dist: number) {
    const d = WEAPONS[b.weapon];
    if (b.ammo <= 0) {
      b.reloading = d.reload;
      return;
    }
    const diff = DIFFICULTY[this.opts.difficulty];
    if (b.burst <= 0) b.burst = d.auto ? Math.floor(rand(2, 6)) : 1;
    b.burst--;
    b.cooldown = b.burst > 0 ? d.interval * 1.15 : Math.max(d.interval, rand(0.25, 0.65) * (b.weapon === "pistol" ? 1.4 : 1));
    b.ammo--;
    b.shooting = 0.25;
    const o = b.pos.clone().setY(b.pos.y + 1.35);
    const aimY = t.pos.y + (t.isPlayer && t.eye < 1.3 ? 0.75 : 1.05);
    const base = new THREE.Vector3(t.pos.x, aimY, t.pos.z).sub(o).normalize();
    // accuracy improves the longer the target stays in sight
    const settle = Math.max(0, 1 - (b.seenFor - diff.react) * 0.5);
    let err = diff.error * (1 + settle);
    if (t.isPlayer && Math.hypot(this.vel.x, this.vel.z) > 3) err *= 1.3;
    for (let i = 0; i < d.pellets; i++) {
      const dir = base.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * err + (d.pellets > 1 ? Math.random() * d.spread : 0))).normalize();
      const end = this.shot(b, o, dir, b.weapon);
      if (i === 0 && dist > 3) this.fx.tracer(o.clone().addScaledVector(dir, 0.7), end);
    }
    this.fx.puff(o.clone().addScaledVector(base, 0.85), 0xffc060, 0.45, 0.06, 0, 0, true, 1);
    audio.sample(d.sounds[0], 0.9, b.pos.x, b.pos.z);
  }

  private goTo(b: Bot, x: number, z: number) {
    if (b.goal && Math.hypot(b.goal[0] - x, b.goal[1] - z) < 1.5 && (b.path.length || Math.hypot(b.pos.x - x, b.pos.z - z) < 2)) return;
    b.goal = [x, z];
    b.path = this.world.findPath(b.pos.x, b.pos.z, x, z);
  }

  private botObjective(b: Bot, dt: number) {
    b.repath -= dt;
    const mode = this.opts.mode;
    const idx = this.bots.indexOf(b);

    // investigate contact
    if (b.memory > 0 && !(this.bombState === "planted")) {
      if (b.repath <= 0) {
        b.repath = 1.2;
        this.goTo(b, b.lastSeen.x, b.lastSeen.z);
      }
      return;
    }
    if (mode === "survival") {
      if (b.repath <= 0) {
        b.repath = rand(0.8, 1.6);
        b.goal = null;
        this.goTo(b, this.player.pos.x, this.player.pos.z);
      }
      return;
    }
    if (mode === "deathmatch") {
      if (!b.path.length && b.repath <= 0) {
        b.repath = 1;
        const foes = ([this.player, ...this.bots] as Actor[]).filter((a) => a.alive && a.team !== b.team);
        const f = foes[(Math.random() * foes.length) | 0];
        if (f) {
          const [x, z] = this.world.randomPoint(f.pos.x, f.pos.z, 6);
          b.goal = null;
          this.goTo(b, x, z);
        }
      }
      return;
    }

    const attacking = (b.team === 0) === (this.opts.side === "attack");
    const bp = this.bombMesh.position;
    if (this.bombState === "planted") {
      if (attacking) {
        if (!b.path.length && b.repath <= 0) {
          b.repath = rand(2, 4);
          const [x, z] = this.world.randomPoint(bp.x, bp.z, 8);
          this.goTo(b, x, z);
        }
      } else {
        if (b.repath <= 0) {
          b.repath = 1;
          if (this.defuser && this.defuser !== b && this.defuser.alive) {
            const [x, z] = this.world.randomPoint(bp.x, bp.z, 6);
            this.goTo(b, x, z);
          } else this.goTo(b, bp.x, bp.z);
        }
        if (Math.hypot(b.pos.x - bp.x, b.pos.z - bp.z) < 1.4 && (!this.defuser || this.defuser === b || !this.defuser.alive)) {
          if (this.defuser !== b) this.botWork = 0;
          this.defuser = b;
          b.path = [];
          this.botWork += dt;
          if (this.botWork > 6) this.defused(b);
        }
      }
      return;
    }
    if (attacking) {
      // elect a carrier
      if (!this.planter || !this.planter.alive) {
        const mates = this.bots.filter((o) => o.alive && (o.team === 0) === (this.opts.side === "attack"));
        this.planter = mates[0] ?? null;
        this.botWork = 0;
      }
      const site = SITES[this.targetSite];
      const inSite = Math.abs(b.pos.x - site.x) < 3 && Math.abs(b.pos.z - site.z) < 3;
      // if the player is attacking, bots escort and only plant late in the round
      const botMayPlant = this.opts.side === "defense" || !this.player.alive || this.timer < 45;
      if (b === this.planter && inSite && botMayPlant) {
        b.path = [];
        this.botWork += dt;
        if (this.botWork > 3.5) this.plant(b.pos, b);
        return;
      }
      if (b.repath <= 0 && !b.path.length) {
        b.repath = rand(1, 3);
        const [x, z] = b === this.planter ? this.world.randomPoint(site.x, site.z, 2) : this.world.randomPoint(site.x, site.z, 7);
        // some attackers flank through the middle first
        if (idx % 3 === 2 && this.timer > 90) this.goTo(b, rand(-6, 6), rand(-6, 6));
        else this.goTo(b, x, z);
      }
    } else {
      if (!b.holdSpot) {
        const posts: [number, number, number][] = [[SITES[0].x, SITES[0].z, 6], [SITES[1].x, SITES[1].z, 6], [0, this.opts.side === "attack" ? -13 : 13, 5], [SITES[0].x, SITES[0].z, 8], [SITES[1].x, SITES[1].z, 8]];
        const p = posts[idx % posts.length];
        b.holdSpot = this.world.randomPoint(p[0], p[1], p[2]);
      }
      if (b.repath <= 0 && !b.path.length) {
        b.repath = rand(4, 9);
        if (Math.hypot(b.pos.x - b.holdSpot[0], b.pos.z - b.holdSpot[1]) > 1.5) this.goTo(b, b.holdSpot[0], b.holdSpot[1]);
        else if (Math.random() < 0.35) b.holdSpot = null;
        else {
          // watch towards enemy side
          b.yaw = this.yawTo(b.pos.x, b.pos.z, rand(-10, 10), this.opts.side === "attack" ? 25 : -25);
        }
      }
    }
  }

  private plant(pos: THREE.Vector3, by: Actor) {
    if (this.bombState === "planted" || this.phase !== "live") return;
    this.bombState = "planted";
    this.bombMesh.position.set(pos.x, pos.y, pos.z);
    this.bombMesh.visible = true;
    this.timer = 40;
    this.beepT = 0;
    this.botWork = 0;
    this.defuser = null;
    if (by.isPlayer) this.money = Math.min(16000, this.money + 300);
    this.bots.forEach((b) => {
      b.path = [];
      b.repath = Math.random();
      b.goal = null;
    });
    this.announce("تم زرع القنبلة!", "٤٠ ثانية على الانفجار", 3);
    audio.say("تم زرع القنبلة");
  }

  private defused(by: Actor) {
    this.bombState = "none";
    this.bombMesh.visible = false;
    if (by.isPlayer) this.money = Math.min(16000, this.money + 300);
    audio.say("تم تفكيك القنبلة");
    this.endRound(by.team, "تم تفكيك القنبلة");
  }

  // ------------------------------------------------ rules
  private updateRules(dt: number) {
    const { mode } = this.opts;
    this.prompt = "";
    this.progress = 0;
    if (this.phase === "over") return;
    this.timer -= dt;
    if (this.phase === "freeze" && this.timer <= 0) {
      this.phase = "live";
      if (mode === "bomb") {
        this.timer = 115;
        audio.say("انطلقوا");
        this.announce("انطلقوا!", "", 1.5);
      } else if (mode === "survival") {
        this.spawnWave();
        this.timer = 0;
      } else {
        this.timer = 600;
        this.announce("ابدأ!", "", 1.5);
      }
      return;
    }
    const teamAlive = (t: Team) => this.bots.filter((b) => b.team === t && b.alive).length + (t === 0 && this.player.alive ? 1 : 0);

    if (mode === "bomb") {
      const attackTeam: Team = this.opts.side === "attack" ? 0 : 1;
      const defendTeam: Team = attackTeam === 0 ? 1 : 0;
      if (this.phase === "post") {
        if (this.timer <= 0) {
          if (Math.max(...this.score) >= WIN_SCORE) this.finish(this.score[0] > this.score[1], `النتيجة ${this.score[0]} - ${this.score[1]}`);
          else {
            this.round++;
            this.startRound();
          }
        }
        return;
      }
      if (this.phase !== "live") return;

      // player interaction
      const p = this.player;
      let working = false;
      if (p.alive && !this.buyOpen) {
        if (attackTeam === 0 && this.bombState === "carried") {
          const site = SITES.find((s) => Math.abs(p.pos.x - s.x) < s.r && Math.abs(p.pos.z - s.z) < s.r);
          if (site) {
            this.prompt = `استمر بالضغط على E / □ لزرع القنبلة في ${site.id}`;
            if (this.input.down("use") && this.grounded) {
              working = true;
              this.playerWork += dt;
              this.progress = this.playerWork / 3;
              if (this.playerWork >= 3) this.plant(p.pos, p);
            }
          }
        } else if (attackTeam === 1 && this.bombState === "planted" && p.pos.distanceTo(this.bombMesh.position) < 2) {
          this.prompt = "استمر بالضغط على E / □ لتفكيك القنبلة";
          if (this.input.down("use")) {
            working = true;
            this.playerWork += dt;
            this.progress = this.playerWork / 5;
            if (this.playerWork >= 5) this.defused(p);
          }
        }
      }
      if (working) {
        this.vel.set(0, 0, 0);
        this.cooldown = Math.max(this.cooldown, 0.1);
        if (Math.floor((this.playerWork - dt) * 4) !== Math.floor(this.playerWork * 4)) audio.click();
      } else this.playerWork = 0;
      if ((this.phase as Phase) !== "live") return;

      if (this.bombState === "planted") {
        this.beepT -= dt;
        const blink = this.beepT < 0.08;
        this.bombLight.intensity = blink ? 8 : 0;
        if (this.beepT <= 0) {
          this.beepT = Math.max(0.12, this.timer / 40);
          audio.beep(this.bombMesh.position.x, this.bombMesh.position.z);
        }
        if (this.timer <= 0) {
          const pos = this.bombMesh.position.clone();
          this.bombMesh.visible = false;
          this.bombState = "none";
          this.fx.explosion(pos, 3);
          audio.explosion(pos.x, pos.z);
          this.shake = 0.12;
          this.endRound(attackTeam, "انفجرت القنبلة");
          const planterProxy = { ...this.player, name: "القنبلة", team: attackTeam, isPlayer: false } as Actor;
          for (const a of [this.player, ...this.bots] as Actor[]) if (a.alive && a.pos.distanceTo(pos) < 13) this.kill(a, planterProxy, "bomb", false);
          return;
        }
        if (teamAlive(defendTeam) === 0) this.endRound(attackTeam, "تم القضاء على المدافعين");
      } else {
        if (teamAlive(0) === 0) this.endRound(1, "تم القضاء على فريقك");
        else if (teamAlive(1) === 0) this.endRound(0, "تم القضاء على العدو");
        else if (this.timer <= 0) this.endRound(defendTeam, "انتهى الوقت");
      }
    } else if (mode === "survival") {
      if (!this.player.alive) {
        this.finish(false, `صمدت حتى الموجة ${this.wave} — ${this.player.kills} قتلة`);
        return;
      }
      if (this.phase === "live" && teamAlive(1) === 0) {
        this.money = Math.min(16000, this.money + 500 + this.wave * 150);
        if (this.wave >= 10) {
          this.finish(true, `أكملت ١٠ موجات — ${this.player.kills} قتلة`);
          return;
        }
        this.phase = "post";
        this.timer = 10;
        this.player.hp = Math.min(100, this.player.hp + 30);
        audio.jingle(true);
        this.announce(`انتهت الموجة ${this.wave}`, "اشترِ عتادك (B) قبل الموجة التالية", 4);
      } else if (this.phase === "post" && this.timer <= 0) {
        this.wave++;
        this.phase = "live";
        this.spawnWave();
      }
    } else if (this.phase === "live" && this.timer <= 0) {
      this.finish(this.score[0] >= this.score[1], `النتيجة ${this.score[0]} - ${this.score[1]}`);
    }
  }

  // ------------------------------------------------ frame
  private updateCamera(dt: number) {
    const p = this.player;
    this.shake *= Math.exp(-8 * dt);
    const def = this.weapon === "grenade" ? null : WEAPONS[this.weapon];
    let fov = 75;
    if (p.alive) {
      this.camera.position.set(p.pos.x, p.pos.y + p.eye, p.pos.z);
      this.camera.rotation.set(this.pitch + (Math.random() - 0.5) * this.shake, p.yaw + (Math.random() - 0.5) * this.shake, 0, "YXZ");
      fov = 75 - this.aim * (def?.cls === "sniper" ? 55 : def?.look.scope ? 42 : def?.look.sight ? 30 : 22);
    } else {
      const mates = this.bots.filter((b) => b.team === 0 && b.alive);
      if (mates.length) {
        const m = mates[this.specIndex % mates.length];
        const back = new THREE.Vector3(Math.sin(m.yaw), 0, Math.cos(m.yaw));
        const from = m.pos.clone().setY(m.pos.y + 1.9);
        const dist = Math.min(3, this.world.raycast(from, back, 3).dist - 0.3);
        this.camera.position.lerp(from.addScaledVector(back, dist), Math.min(1, dt * 8));
        this.camera.rotation.set(-0.15, m.yaw, 0, "YXZ");
      } else {
        this.camera.position.lerp(new THREE.Vector3(p.pos.x, 6, p.pos.z + 3), dt * 2);
        this.camera.lookAt(p.pos);
      }
    }
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    audio.listener.x = this.camera.position.x;
    audio.listener.z = this.camera.position.z;
    audio.listener.yaw = this.camera.rotation.y;
  }

  private drawRadar() {
    const c = this.radar;
    const g = c.getContext("2d");
    if (!g) return;
    const s = c.width;
    const p = this.player;
    const k = s / 46;
    g.clearRect(0, 0, s, s);
    g.save();
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2 - 2, 0, 7);
    g.fillStyle = "rgba(14,22,30,0.65)";
    g.fill();
    g.clip();
    g.translate(s / 2, s / 2);
    g.rotate(p.yaw);
    g.translate(-p.pos.x * k, -p.pos.z * k);
    g.fillStyle = "rgba(215,200,170,0.5)";
    for (const b of this.world.solids) if (b.y1 > 0.8) g.fillRect(b.x0 * k, b.z0 * k, (b.x1 - b.x0) * k, (b.z1 - b.z0) * k);
    g.font = `bold ${s * 0.11}px Arial`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (this.opts.mode === "bomb")
      for (const site of SITES) {
        g.save();
        g.translate(site.x * k, site.z * k);
        g.rotate(-p.yaw);
        g.fillStyle = "#f2b035";
        g.fillText(site.id, 0, 0);
        g.restore();
      }
    const dot = (x: number, z: number, color: string, r = 0.55) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x * k, z * k, r * k, 0, 7);
      g.fill();
    };
    for (const b of this.bots) {
      if (!b.alive) continue;
      // enemies appear when a teammate sees them or when they fire
      const spotted = b.team === 0 || b.shooting > 0 || this.bots.some((a) => a.team === 0 && a.alive && a.target === b) || this.opts.mode === "survival";
      if (spotted) dot(b.pos.x, b.pos.z, b.team === 0 ? "#45f0d8" : "#ff5347");
    }
    if (this.bombState === "planted") dot(this.bombMesh.position.x, this.bombMesh.position.z, "#ff2020", 0.9);
    g.restore();
    g.fillStyle = "#fff";
    g.beginPath();
    g.moveTo(s / 2, s / 2 - 7);
    g.lineTo(s / 2 + 5, s / 2 + 5);
    g.lineTo(s / 2 - 5, s / 2 + 5);
    g.fill();
  }

  private pushHud() {
    const def = this.weapon === "grenade" ? null : WEAPONS[this.weapon];
    const gun = def ? this.guns.get(def.id) : null;
    const mates = this.bots.filter((b) => b.team === 0 && b.alive);
    const count = (t: Team) => this.bots.filter((b) => b.team === t && b.alive).length + (t === 0 && this.player.alive ? 1 : 0);
    this.onHud({
      hp: Math.max(0, Math.ceil(this.player.hp)),
      armor: Math.ceil(this.player.armor),
      money: this.money,
      weapon: this.weapon,
      weaponName: def ? def.name : "قنبلة يدوية",
      mag: gun?.mag ?? (this.weapon === "grenade" ? this.grenades : 0),
      reserve: gun?.reserve ?? 0,
      reloading: def && this.reloadT > 0 ? 1 - this.reloadT / def.reload : 0,
      grenades: this.grenades,
      owned: this.inventory().map((id) => ({ slot: id === "grenade" ? 4 : WEAPONS[id].slot, id, name: id === "grenade" ? `قنبلة ×${this.grenades}` : WEAPONS[id].name })),
      spread: this.currentSpread(),
      scoped: this.player.alive && this.hasScope() && this.aim > 0.8,
      aiming: this.player.alive && this.aim > 0.6,
      hitMarker: this.hitMarker,
      hitHead: this.hitHead,
      damageDir: this.damageDir,
      damageAlpha: this.damageAlpha,
      score: [this.score[0], this.score[1]],
      alive: [count(0), count(1)],
      timer: Math.max(0, this.timer),
      phase: this.phase,
      message: this.messageT > 0 ? this.message : "",
      sub: this.messageT > 0 ? this.sub : "",
      feed: this.feed.map((f) => ({ ...f })),
      round: this.round,
      wave: this.wave,
      dead: !this.player.alive,
      spectating: !this.player.alive && mates.length ? mates[this.specIndex % mates.length].name : "",
      canBuy: this.canBuy(),
      prompt: this.prompt,
      progress: this.progress,
      bomb: this.bombState,
      side: this.opts.side,
      board: ([this.player, ...this.bots] as Actor[])
        .map((a) => ({ name: a.name, team: a.team, kills: a.kills, deaths: a.deaths, alive: a.alive, you: a.isPlayer }))
        .sort((a, b) => b.kills - a.kills),
      fps: Math.round(this.fps),
      mode: this.opts.mode,
      usingPad: this.input.usingPad,
      locked: this.input.locked,
    });
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(0.05, Math.max(0, raw));

    this.input.poll();
    if (this.input.pressed("pause") && this.phase !== "over") {
      if (this.buyOpen) this.setBuy(false);
      else this.setPaused(!this.paused);
    }
    if (this.paused) {
      this.input.endFrame();
      return;
    }
    // while the shop is open the d-pad navigates it, so the pad closes it with B instead
    if (this.input.pressed("buy") && !(this.buyOpen && this.input.usingPad)) this.setBuy(!this.buyOpen);
    if (this.buyOpen && !this.canBuy()) this.setBuy(false);

    this.updatePlayer(dt);
    this.updateRules(dt);
    for (const b of this.bots) this.updateBot(b, dt);
    this.updateNades(dt);
    for (const h of this.pickups) {
      h.t -= dt;
      h.mesh.visible = h.t <= 0;
      h.mesh.rotation.y += dt * 2;
      h.mesh.position.y = 0.25 + Math.sin(now / 300) * 0.08;
    }
    this.updateCamera(dt);
    this.fx.update(dt);

    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.mat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    for (const b of this.bots) {
      if (!b.alive) continue;
      this.sphere.center.copy(b.pos).y += 1;
      const inView = this.frustum.intersectsSphere(this.sphere);
      b.root.visible = inView;
      b.animate(dt, b.pos.distanceTo(this.camera.position), inView);
    }

    const speed = Math.hypot(this.vel.x, this.vel.z);
    const def = this.weapon === "grenade" ? null : WEAPONS[this.weapon];
    this.vm.update(dt, speed, this.grounded, this.input.lookX * 0.002 + this.input.padLookX * dt, this.input.lookY * 0.002 + this.input.padLookY * dt, this.aim, def && this.reloadT > 0 ? 1 - this.reloadT / def.reload : 0);

    const scoped = this.hasScope() && this.aim > 0.8;
    const showVm = this.player.alive && !scoped;
    if (this.composer) {
      this.composer.passes[1].enabled = showVm;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
      if (showVm) {
        this.renderer.autoClear = false;
        this.renderer.clearDepth();
        this.renderer.render(this.vm.scene, this.vm.camera);
        this.renderer.autoClear = true;
      }
    }

    // timers
    this.hitMarker -= dt;
    this.damageAlpha = Math.max(0, this.damageAlpha - dt * 1.2);
    this.messageT -= dt;
    for (const f of this.feed) f.t -= dt;
    this.feed = this.feed.filter((f) => f.t > 0);

    // adaptive resolution keeps weak devices smooth
    this.frames++;
    this.fpsT += raw;
    if (this.fpsT >= 1) {
      this.fps = this.frames / this.fpsT;
      this.frames = 0;
      this.fpsT = 0;
      if (this.settings.quality === "auto" || this.settings.quality === "low") {
        const prev = this.scale;
        if (this.fps < 42) this.scale = Math.max(0.45, this.scale - 0.1);
        else if (this.fps > 56) this.scale = Math.min(this.maxScale, this.scale + 0.05);
        if (prev !== this.scale) this.resize();
      }
    }
    this.radarT -= dt;
    if (this.radarT <= 0) {
      this.radarT = 0.07;
      this.drawRadar();
    }
    this.hudT -= dt;
    if (this.hudT <= 0 || this.input.pressed("fire")) {
      this.hudT = 0.06;
      this.pushHud();
    }
    this.input.endFrame();
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.input.dispose();
    this.bots.forEach((b) => b.dispose());
    this.fx.dispose();
    this.vm.dispose();
    this.world.dispose();
    this.composer?.dispose();
    audio.wind(false);
    void audio.ctx?.resume();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

