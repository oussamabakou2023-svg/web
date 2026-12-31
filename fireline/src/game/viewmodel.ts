import * as THREE from "three";
import type { Assets } from "./assets";
import { WEAPONS, type WeaponId } from "./config";

/** first person weapon, rendered in its own scene on top of the world */
export class ViewModel {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 1, 0.02, 10);
  private holder = new THREE.Group();
  private flash: THREE.Sprite;
  private owned: THREE.Material[] = [];
  private kick = 0;
  private flashT = 0;
  private bob = 0;
  private raise = 1;
  private swayX = 0;
  private swayY = 0;
  private melee = false;
  private hasFlash = false;
  private muzzle = new THREE.Vector3();

  constructor(private assets: Assets, flashTex: THREE.Texture) {
    this.scene.add(new THREE.HemisphereLight(0xdfeeff, 0x8a7055, 2));
    const sun = new THREE.DirectionalLight(0xffe2b8, 2);
    sun.position.set(1, 2, 1);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: 0xffc060, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flash.scale.setScalar(0.16);
    this.flash.visible = false;
    this.scene.add(sun, this.holder, this.flash);
  }

  private part(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.4 });
    this.owned.push(m);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    this.holder.add(mesh);
  }

  equip(id: WeaponId | "grenade") {
    this.holder.clear();
    this.owned.forEach((m) => m.dispose());
    this.owned = [];
    this.raise = 1;
    const def = id === "grenade" ? null : WEAPONS[id];
    this.melee = !def || def.cls === "knife";
    this.hasFlash = !this.melee && !def?.look.silencer;
    const src = this.assets.guns.get(def ? def.model : "Grenade");
    if (!src) return;
    const gun = src.clone(true);
    const look = def?.look ?? {};
    gun.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      const wood = /wood|brown/i.test(mat.name);
      const tint = wood ? look.wood : look.body;
      if (tint !== undefined) mat.color.setHex(tint);
      mesh.material = mat;
      this.owned.push(mat);
    });
    const scale = (def ? def.scale : 0.35) * 0.8;
    const wrap = new THREE.Group();
    wrap.add(gun);
    wrap.scale.setScalar(scale);
    if (def && def.cls !== "knife") {
      // the kit guns point along -X
      wrap.rotation.y = -Math.PI / 2;
      wrap.scale.x = scale * (look.len ?? 1);
    }
    this.holder.add(wrap);
    if (!def || def.cls === "knife") return;
    const box = new THREE.Box3().setFromObject(wrap);
    const front = box.min.z;
    if (look.silencer) this.part(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10).rotateX(Math.PI / 2), 0x1c1e22, 0, 0.07, front - 0.06);
    if (look.scope) this.part(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 10).rotateX(Math.PI / 2), 0x15171a, 0, box.max.y + 0.015, -0.1);
    if (look.sight) this.part(new THREE.BoxGeometry(0.03, 0.04, 0.05), 0x222222, 0, box.max.y, -0.08);
    if (look.drum) this.part(new THREE.CylinderGeometry(0.065, 0.065, 0.06, 14).rotateZ(Math.PI / 2), 0x2b2d31, 0, -0.04, -0.15);
    if (look.mag) this.part(new THREE.BoxGeometry(0.035, 0.14, 0.05), 0x2b2d31, 0, -0.08, -0.04);
    this.muzzle.set(0, 0.07, front - (look.silencer ? 0.16 : 0.05));
  }

  fire() {
    this.kick = 1;
    if (this.hasFlash) this.flashT = 0.05;
  }

  update(dt: number, speed: number, grounded: boolean, lookX: number, lookY: number, aim: number, reload: number) {
    this.kick *= Math.exp(-12 * dt);
    this.flashT -= dt;
    this.raise = Math.max(0, this.raise - dt * 4);
    if (grounded) this.bob += dt * speed * 2;
    const amp = Math.min(1, speed / 5) * 0.012 * (1 - aim * 0.85);
    this.swayX += (THREE.MathUtils.clamp(-lookX * 0.6, -0.03, 0.03) - this.swayX) * Math.min(1, dt * 10);
    this.swayY += (THREE.MathUtils.clamp(lookY * 0.6, -0.03, 0.03) - this.swayY) * Math.min(1, dt * 10);
    const dip = reload > 0 ? Math.sin(reload * Math.PI) : 0;
    const side = THREE.MathUtils.lerp(0.14, 0, aim);
    const down = THREE.MathUtils.lerp(-0.17, -0.12, aim);
    this.holder.position.set(
      side + Math.cos(this.bob) * amp + this.swayX,
      down + Math.abs(Math.sin(this.bob)) * amp + this.swayY - dip * 0.18 - this.raise * 0.25,
      -0.36 + (this.melee ? -this.kick * 0.18 : this.kick * 0.07),
    );
    this.holder.rotation.set((this.melee ? -this.kick * 1.1 : this.kick * 0.12) - dip * 0.7, 0, dip * 0.4);
    this.flash.visible = this.flashT > 0;
    if (this.flash.visible) {
      this.holder.updateMatrix();
      this.flash.position.copy(this.muzzle).applyMatrix4(this.holder.matrix);
      this.flash.material.rotation = Math.random() * 6;
    }
  }

  dispose() {
    this.holder.clear();
    this.owned.forEach((m) => m.dispose());
    this.flash.material.dispose();
  }
}
