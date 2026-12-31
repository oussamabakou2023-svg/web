import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { WEAPONS, type WeaponId } from "./config";

export type Team = 0 | 1;

export interface Actor {
  name: string;
  team: Team;
  pos: THREE.Vector3;
  yaw: number;
  hp: number;
  armor: number;
  alive: boolean;
  isPlayer: boolean;
  eye: number;
  kills: number;
  deaths: number;
  protect: number;
}

const HAND_GUNS = ["AK", "Pistol", "Shotgun", "SMG", "Sniper_2"];
const blobGeo = new THREE.CircleGeometry(0.45, 16).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false });

export class Bot implements Actor {
  name = "";
  pos = new THREE.Vector3();
  yaw = 0;
  hp = 100;
  maxHp = 100;
  armor = 0;
  alive = false;
  isPlayer = false;
  eye = 1.55;
  kills = 0;
  deaths = 0;
  protect = 0;
  heavy = false;
  speed = 3.4;
  weapon: WeaponId = "rifle";
  ammo = 30;
  reloading = 0;
  burst = 0;
  cooldown = 0;
  shooting = 0;
  flinch = 0;
  dying = 0;
  respawn = 0;
  think = Math.random() * 0.2;
  seenFor = 0;
  memory = 0;
  target: Actor | null = null;
  lastSeen = new THREE.Vector3();
  strafe = 0;
  strafeTime = 0;
  path: [number, number][] = [];
  goal: [number, number] | null = null;
  holdSpot: [number, number] | null = null;
  repath = 0;
  stuck = 0;
  stepAcc = 0;
  root = new THREE.Group();
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current = "";
  private pending = 0;

  constructor(gltf: GLTF, public team: Team) {
    this.model = clone(gltf.scene);
    const size = new THREE.Box3().setFromObject(this.model).getSize(new THREE.Vector3());
    this.model.scale.multiplyScalar(1.8 / (size.y || 1.8));
    this.model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    this.root.add(this.model, new THREE.Mesh(blobGeo, blobMat));
    this.root.children[1].position.y = 0.02;
    this.root.visible = false;
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of gltf.animations) this.actions.set(clip.name.split("|").pop()!, this.mixer.clipAction(clip));
  }

  setWeapon(id: WeaponId) {
    this.weapon = id;
    this.ammo = WEAPONS[id].mag;
    const model = WEAPONS[id].model === "Sniper" ? "Sniper_2" : WEAPONS[id].model;
    this.model.traverse((o) => {
      if (HAND_GUNS.includes(o.name)) o.visible = o.name === model;
    });
  }

  play(name: string) {
    if (name === this.current) return;
    const next = this.actions.get(name);
    if (!next) return;
    this.actions.get(this.current)?.fadeOut(0.15);
    next.reset().fadeIn(0.15).play();
    next.setLoop(name === "Death" ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = name === "Death";
    this.current = name;
  }

  spawn(x: number, z: number, yaw: number) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.hp = this.maxHp;
    this.armor = 0;
    this.alive = true;
    this.dying = this.respawn = this.memory = this.seenFor = this.reloading = this.burst = 0;
    this.cooldown = this.shooting = this.flinch = this.repath = this.stuck = 0;
    this.target = null;
    this.path = [];
    this.goal = this.holdSpot = null;
    this.ammo = WEAPONS[this.weapon].mag;
    this.mixer.stopAllAction();
    this.current = "";
    this.play("Idle");
    this.root.visible = true;
    this.sync();
  }

  die() {
    this.alive = false;
    this.hp = 0;
    this.deaths++;
    this.target = null;
    this.path = [];
    this.dying = 3;
    this.respawn = 0;
    this.root.visible = true;
    this.play("Death");
  }

  /** distant or unseen characters are animated less often */
  animate(dt: number, dist: number, visible: boolean) {
    this.pending += dt;
    if (!visible) return;
    if (dist > 35 && this.pending < 0.05) return;
    this.mixer.update(this.pending);
    this.pending = 0;
  }

  sync() {
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw + Math.PI;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}
