import * as THREE from "three";

interface Puff {
  s: THREE.Sprite;
  t: number;
  life: number;
  size: number;
  v: THREE.Vector3;
  grav: number;
  opacity: number;
}

function radial() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.4, "rgba(255,255,255,0.7)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Effects {
  flashTex = radial();
  private puffs: Puff[] = [];
  private next = 0;
  private tracers: { line: THREE.Line; t: number }[] = [];
  private decals: THREE.Mesh[] = [];
  private decalGeo = new THREE.CircleGeometry(0.06, 8);
  private decalMat = new THREE.MeshBasicMaterial({ color: 0x1a1512, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  private light = new THREE.PointLight(0xffaa44, 0, 18);
  private group = new THREE.Group();

  constructor(scene: THREE.Scene, private low: boolean) {
    for (let i = 0; i < (low ? 80 : 200); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, transparent: true, depthWrite: false }));
      s.visible = false;
      this.group.add(s);
      this.puffs.push({ s, t: 0, life: 1, size: 1, v: new THREE.Vector3(), grav: 0, opacity: 1 });
    }
    this.group.add(this.light);
    scene.add(this.group);
  }

  puff(pos: THREE.Vector3, color: number, size: number, life: number, rise = 0, spread = 0, additive = false, opacity = 0.9) {
    const p = this.puffs[this.next++ % this.puffs.length];
    const m = p.s.material;
    m.color.setHex(color);
    m.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.s.position.copy(pos);
    p.s.visible = true;
    p.t = 0;
    p.life = life;
    p.size = size;
    p.opacity = opacity;
    p.v.randomDirection().multiplyScalar(spread * Math.random());
    p.v.y += rise;
    p.grav = 0;
    return p;
  }

  blood(pos: THREE.Vector3, dir: THREE.Vector3) {
    for (let i = 0; i < (this.low ? 3 : 7); i++) {
      const p = this.puff(pos, 0x9b1414, 0.14, 0.35, 0.5, 1.6);
      p.v.addScaledVector(dir, 1.5);
      p.grav = 7;
    }
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffd88a, transparent: true, opacity: 0.7 }));
    this.group.add(line);
    this.tracers.push({ line, t: 0.06 });
  }

  impact(point: THREE.Vector3, normal: THREE.Vector3) {
    for (let i = 0; i < (this.low ? 2 : 4); i++) this.puff(point, 0xc9b08a, 0.22, 0.45, 0.6, 1);
    this.puff(point, 0xffd070, 0.18, 0.07, 0, 0, true, 1);
    const d = new THREE.Mesh(this.decalGeo, this.decalMat);
    d.position.copy(point).addScaledVector(normal, 0.008);
    d.lookAt(point.clone().add(normal));
    this.group.add(d);
    this.decals.push(d);
    if (this.decals.length > (this.low ? 30 : 100)) this.decals.shift()!.removeFromParent();
  }

  explosion(p: THREE.Vector3, scale: number) {
    const c = p.clone().setY(p.y + 0.8);
    for (let i = 0; i < (this.low ? 10 : 24); i++) this.puff(c, i % 2 ? 0xff7a20 : 0xffc040, 1.6 * scale, 0.45, 1, 5 * scale, true, 1);
    for (let i = 0; i < (this.low ? 8 : 18); i++) this.puff(c, 0x3a342e, 1.8 * scale, 1.6, 1.4, 2.5 * scale, false, 0.6);
    this.light.position.copy(c);
    this.light.intensity = 60 * scale;
  }

  clearDecals() {
    this.decals.forEach((d) => d.removeFromParent());
    this.decals = [];
  }

  update(dt: number) {
    for (const p of this.puffs) {
      if (!p.s.visible) continue;
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) {
        p.s.visible = false;
        continue;
      }
      p.v.y -= p.grav * dt;
      p.s.position.addScaledVector(p.v, dt);
      p.s.scale.setScalar(p.size * (1 + k));
      p.s.material.opacity = p.opacity * (1 - k);
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.t -= dt;
      if (t.t > 0) continue;
      t.line.removeFromParent();
      t.line.geometry.dispose();
      (t.line.material as THREE.Material).dispose();
      this.tracers.splice(i, 1);
    }
    this.light.intensity *= Math.exp(-10 * dt);
  }

  dispose() {
    this.update(10);
    this.clearDecals();
    this.puffs.forEach((p) => p.s.material.dispose());
    this.decalGeo.dispose();
    this.decalMat.dispose();
    this.flashTex.dispose();
    this.group.removeFromParent();
  }
}
