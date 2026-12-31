import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import type { Assets } from "./assets";

export interface Box {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  barrel?: Barrel;
}

export interface Barrel {
  mesh: THREE.Object3D;
  box: Box;
  hp: number;
  x: number;
  z: number;
}

export interface Hit {
  dist: number;
  normal: THREE.Vector3;
  box: Box | null;
}

export const HALF = 36;
export const SITES = [
  { id: "A", x: 24, z: -8, r: 5 },
  { id: "B", x: -24, z: -6, r: 5 },
];

type P2 = [number, number];
export const SPAWNS: { south: P2[]; north: P2[]; any: P2[] } = {
  south: [[0, 31], [-4, 31], [4, 31], [-8, 30], [8, 30], [-2, 33], [2, 33]],
  north: [[0, -31], [-4, -31], [4, -31], [-8, -30], [8, -30], [-2, -33], [2, -33]],
  any: [[0, 31], [0, -31], [-30, 28], [30, 28], [-30, -28], [30, -28], [-24, 4], [24, 4], [0, 10], [0, -25], [-18, -18], [18, 16]],
};

export class World {
  group = new THREE.Group();
  solids: Box[] = [];
  barrels: Barrel[] = [];
  sun!: THREE.DirectionalLight;
  private grid = new Uint8Array(HALF * 2 * HALF * 2);
  private readonly N = HALF * 2;
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private matCache = new Map<THREE.Material, THREE.Material>();
  private disposables: { dispose(): void }[] = [];

  constructor(private assets: Assets, private low: boolean) {}

  private mat(params: THREE.MeshStandardMaterialParameters) {
    const m = this.low
      ? new THREE.MeshLambertMaterial({ color: params.color, map: params.map, side: params.side })
      : new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...params });
    this.disposables.push(m);
    return m;
  }

  private push(mat: THREE.Material, geo: THREE.BufferGeometry) {
    let list = this.buckets.get(mat);
    if (!list) this.buckets.set(mat, (list = []));
    list.push(geo);
  }

  /** textured box with world-scaled UVs */
  private block(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, solid = true, tile = 3) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const dims: P2[] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++)
      for (let i = 0; i < 4; i++) {
        const k = f * 4 + i;
        uv.setXY(k, (uv.getX(k) * dims[f][0]) / tile, (uv.getY(k) * dims[f][1]) / tile);
      }
    g.translate(x, y + h / 2, z);
    this.push(mat, g);
    if (solid) this.solids.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2 });
  }

  private convert(src: THREE.Material): THREE.Material {
    let m = this.matCache.get(src);
    if (!m) {
      const s = src as THREE.MeshStandardMaterial;
      m = this.mat({ color: s.color.clone(), map: s.map, side: s.side, roughness: 0.75, metalness: 0.05 });
      if (s.alphaTest || s.transparent) (m as THREE.MeshStandardMaterial).alphaTest = 0.4;
      this.matCache.set(src, m);
    }
    return m;
  }

  /** place a kit prop; rot is in quarter turns. collider: null = none, number = square half-size */
  private prop(name: string, x: number, z: number, rot = 0, y = 0, scale = 1, collider?: number | null) {
    const src = this.assets.env.get(name);
    if (!src) return;
    const obj = src.clone(true);
    obj.position.set(x, y, z);
    obj.rotation.set(0, (rot * Math.PI) / 2, 0);
    obj.scale.multiplyScalar(scale);
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = new THREE.BufferGeometry();
      for (const key of ["position", "normal", "uv"]) {
        const a = mesh.geometry.getAttribute(key);
        const size = key === "uv" ? 2 : 3;
        const arr = new Float32Array(mesh.geometry.getAttribute("position").count * size);
        if (a)
          for (let i = 0; i < a.count; i++)
            for (let c = 0; c < size; c++) arr[i * size + c] = a.getComponent(i, c);
        g.setAttribute(key, new THREE.BufferAttribute(arr, size));
      }
      const idx = mesh.geometry.index;
      g.setIndex(idx ? Array.from(idx.array) : [...Array(g.attributes.position.count).keys()]);
      g.applyMatrix4(mesh.matrixWorld);
      this.push(this.convert(mesh.material as THREE.Material), g);
    });
    if (collider === null) return;
    if (collider !== undefined) {
      this.solids.push({ x0: x - collider, x1: x + collider, y0: y, y1: y + 4, z0: z - collider, z1: z + collider });
    } else {
      const b = new THREE.Box3().setFromObject(obj);
      this.solids.push({ x0: b.min.x, x1: b.max.x, y0: Math.max(0, b.min.y), y1: b.max.y, z0: b.min.z, z1: b.max.z });
    }
  }

  private barrel(x: number, z: number) {
    const src = this.assets.env.get("ExplodingBarrel");
    if (!src) return;
    const mesh = src.clone(true);
    mesh.position.set(x, 0, z);
    this.group.add(mesh);
    const box: Box = { x0: x - 0.38, x1: x + 0.38, y0: 0, y1: 1.02, z0: z - 0.38, z1: z + 0.38 };
    const b: Barrel = { mesh, box, hp: 60, x, z };
    box.barrel = b;
    this.barrels.push(b);
    this.solids.push(box);
  }

  build(scene: THREE.Scene, renderer: THREE.WebGLRenderer, shadowSize: number) {
    const { sand, plaster, brick } = this.assets;
    const ground = this.mat({ map: sand, color: 0xe9d6b8 });
    const wall = this.mat({ map: brick, color: 0xffffff });
    const stucco = this.mat({ map: plaster, color: 0xfff1dc });
    const trim = this.mat({ map: plaster, color: 0x9a7b5c });
    const teal = this.mat({ map: plaster, color: 0x4fa7a0 });
    const coral = this.mat({ map: plaster, color: 0xd9795a });
    const dark = this.mat({ color: 0x26333f, roughness: 0.3, metalness: 0.4 });
    const paint = this.mat({ color: 0xf2b035 });

    const gg = new THREE.PlaneGeometry(HALF * 2 + 60, HALF * 2 + 60);
    gg.rotateX(-Math.PI / 2);
    const uv = gg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 30, uv.getY(i) * 30);
    this.push(ground, gg);

    // perimeter
    const H = HALF;
    for (const s of [-1, 1]) {
      this.block(wall, 0, 0, s * (H + 0.5), H * 2 + 2, 5, 1);
      this.block(wall, s * (H + 0.5), 0, 0, 1, 5, H * 2);
      this.block(trim, 0, 5, s * (H + 0.5), H * 2 + 2.3, 0.35, 1.3, false);
      this.block(trim, s * (H + 0.5), 5, 0, 1.3, 0.35, H * 2, false);
    }

    // lane dividers
    const vwall = (x: number, a: number, b: number, h = 4.2) => {
      this.block(stucco, x, 0, (a + b) / 2, 1, h, b - a);
      this.block(trim, x, h, (a + b) / 2, 1.25, 0.25, b - a + 0.25, false);
    };
    vwall(-12, -22, -12); vwall(-12, -6, 8); vwall(-12, 14, 22);
    vwall(12, -22, -10); vwall(12, -4, 6); vwall(12, 12, 22);
    // mid gates
    const hwall = (z: number, a: number, b: number, mat = stucco, h = 4.2) => {
      this.block(mat, (a + b) / 2, 0, z, b - a, h, 1);
      this.block(trim, (a + b) / 2, h, z, b - a + 0.25, 0.25, 1.25, false);
    };
    hwall(18, -11.5, -3, teal); hwall(18, 3, 11.5, teal);
    hwall(-18, -11.5, -3, coral); hwall(-18, 3, 11.5, coral);
    // archway lintels
    this.block(trim, 0, 3.6, 18, 6.2, 0.7, 1.1);
    this.block(trim, 0, 3.6, -18, 6.2, 0.7, 1.1);
    // flank walls near spawns
    hwall(24, -28, -18, stucco, 3.2); hwall(24, 18, 28, stucco, 3.2);
    hwall(-22, -30, -21, stucco, 3.2); hwall(-22, 21, 30, stucco, 3.2);
    // low cover walls
    this.block(trim, 0, 0, 0, 5, 1.15, 0.8);
    this.block(trim, -24, 0, 11, 6, 1.15, 0.8);
    this.block(trim, 25, 0, 10, 5, 1.15, 0.8);

    // site markers
    for (const s of SITES) {
      for (const k of [-1, 1]) {
        this.block(paint, s.x, 0.01, s.z + k * s.r, s.r * 2, 0.02, 0.25, false);
        this.block(paint, s.x + k * s.r, 0.01, s.z, 0.25, 0.02, s.r * 2, false);
      }
      this.sign(s.id, s.x > 0 ? H - 0.02 : -H + 0.02, 3.2, s.z, s.x > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
    this.sign("A", 11.45, 2.8, 2, -Math.PI / 2);
    this.sign("B", -11.45, 2.8, 2, Math.PI / 2);

    // props: mid
    this.prop("Container_Long", -6.5, -10, 1);
    this.prop("Container_Small", 7, 9);
    this.prop("Crate", 5.5, 9);
    this.prop("Crate", -3, 0.2); this.prop("Crate", 3.1, -0.2, 1);
    this.prop("SackTrench", 2, -12); this.prop("Barrier_Single", -3, 9);
    this.prop("Debris_Tires", 9, -14);
    this.prop("CardboardBoxes_3", -10.5, 2);
    this.barrel(8, -2); this.barrel(-8.5, 12);
    // A site (east)
    this.prop("Container_Long", 27, -13);
    this.prop("Container_Small", 19.5, -4);
    this.prop("Crate", 18, -4); this.prop("Crate", 23, -7); this.prop("Crate", 23.8, -7); this.prop("Crate", 23.4, -7, 0, 0.79);
    this.prop("SackTrench", 28, -2, 1); this.prop("Barrier_Single", 21, -12);
    this.barrel(31, -8); this.barrel(16, -14);
    // B site (west)
    this.prop("Container_Long", -27, -10, 1);
    this.prop("Container_Long", -20, 0);
    this.prop("Crate", -17.4, 0); this.prop("Crate", -23, -6); this.prop("Crate", -23, -6, 0, 0.79); this.prop("Crate", -22.2, -6);
    this.prop("SackTrench_Small", -20, -13); this.prop("Barrier_Single", -30, -3, 1);
    this.prop("GasTank", -34, -14); this.prop("GasTank", -34, -12.8);
    this.barrel(-16, -9);
    // long lanes
    this.prop("Debris_BrokenCar", -28, 17);
    this.prop("Debris_BrokenCar", 20, 16, 1);
    this.prop("WaterTank_Floor", 32, 16);
    this.prop("TrashContainer", -34.8, 7, 1);
    this.prop("Container_Small", 31, 3);
    this.prop("Container_Long", -20, 29, 1);
    this.prop("Container_Long", 22, -29);
    this.prop("Container_Small", -18, -28);
    this.prop("Pipes", 14, 28, 1);
    this.prop("Barrier_Single", -15, 17); this.prop("Barrier_Single", 16, -18);
    this.prop("SackTrench_Small", 6, 25); this.prop("SackTrench_Small", -6, -25, 2);
    this.prop("Crate", -31, -31); this.prop("Crate", 31, 31); this.prop("CardboardBoxes_1", 30, 31);
    this.prop("Tank", -33, 33); this.prop("GasCan", 33, -34);
    // decoration
    for (const [x, z] of [[-34, 22], [34, 24], [-33, -32], [34, -24], [14, 34], [-14, -34]] as P2[])
      this.prop("Tree_" + (1 + (Math.abs(x + z) % 3)), x, z, Math.abs(x) % 4, 0, 1, 0.3);
    for (const [x, z, r] of [[-11, 27, 1], [11, -27, 3], [-35, -1, 1], [35, -18, 3]] as number[][])
      this.prop("StreetLight", x, z, r, 0, 1, 0.2);
    for (let i = 0; i < 26; i++) {
      const x = Math.sin(i * 91.7) * 33;
      const z = Math.cos(i * 47.3) * 33;
      this.prop(i % 3 ? "Debris_Pile" : "WoodPlanks", x, z, i % 4, i % 3 ? -0.08 : -0.06, 0.8, null);
    }

    // skyline buildings outside the arena
    const cols = [stucco, teal, coral, trim, stucco];
    let k = 0;
    for (let side = 0; side < 4; side++) {
      for (let p = -32; p <= 32; p += 13) {
        k++;
        const h = 7 + ((k * 37) % 9);
        const off = H + 7 + ((k * 13) % 5);
        const x = side < 2 ? p : side === 2 ? off : -off;
        const z = side < 2 ? (side === 0 ? off : -off) : p;
        const w = 10;
        this.block(cols[k % cols.length], x, 0, z, w, h, w, false);
        this.block(trim, x, h, z, w + 0.6, 0.5, w + 0.6, false);
        for (let fl = 6; fl < h - 1; fl += 2.6)
          for (let c = -3; c <= 3; c += 3) {
            if (side < 2) this.block(dark, x + c, fl, z - Math.sign(z) * (w / 2), 1.4, 1.5, 0.12, false);
            else this.block(dark, x - Math.sign(x) * (w / 2), fl, z + c, 0.12, 1.5, 1.4, false);
          }
      }
    }

    // merge static geometry: one draw call per material
    for (const [mat, list] of this.buckets) {
      const geo = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mat !== ground;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.disposables.push(geo);
    }
    this.buckets.clear();
    this.barrels.forEach((b) => b.mesh.traverse((o) => (o.castShadow = true)));
    scene.add(this.group);
    this.lights(scene, renderer, shadowSize);
    this.buildNav();
  }

  private sign(letter: string, x: number, y: number, z: number, ry: number) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#f2b035";
    g.beginPath();
    g.arc(64, 64, 60, 0, 7);
    g.fill();
    g.fillStyle = "#1b2430";
    g.font = "bold 92px Arial";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(letter, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true });
    const geo = new THREE.PlaneGeometry(1.8, 1.8);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    this.group.add(mesh);
    this.disposables.push(t, m, geo);
  }

  private lights(scene: THREE.Scene, renderer: THREE.WebGLRenderer, shadowSize: number) {
    const sunDir = new THREE.Vector3(0.55, 0.62, 0.38).normalize();
    const sky = new Sky();
    sky.scale.setScalar(400);
    const u = sky.material.uniforms;
    u.turbidity.value = 5;
    u.rayleigh.value = 1.6;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.82;
    u.sunPosition.value.copy(sunDir);

    if (!this.low) {
      const pm = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.add(sky);
      const rt = pm.fromScene(envScene, 0, 1, 1000);
      scene.environment = rt.texture;
      scene.environmentIntensity = 0.28;
      pm.dispose();
      this.disposables.push(rt);
    }
    scene.background = new THREE.Color(0x8fc4ee);
    // gradient sky dome: cheap and colourful on every device
    const skyGeo = new THREE.SphereGeometry(300, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { sunDir: { value: sunDir } },
      vertexShader: "varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: `
        varying vec3 vP; uniform vec3 sunDir;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          vec3 d=normalize(vP);
          vec3 c=mix(vec3(0.93,0.78,0.60), vec3(0.18,0.45,0.82), pow(max(d.y,0.0),0.55));
          float s=max(dot(d,sunDir),0.0);
          c+=vec3(1.0,0.8,0.5)*(pow(s,900.0)*6.0+pow(s,12.0)*0.25);
          if(d.y>0.02){ vec2 p=d.xz/(d.y+0.12)*1.6;
            float k=n(p)*0.55+n(p*2.7)*0.3+n(p*7.0)*0.15;
            c=mix(c, vec3(1.0,0.95,0.9), smoothstep(0.52,0.8,k)*smoothstep(0.02,0.25,d.y)*0.85); }
          gl_FragColor=vec4(c,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(skyGeo, skyMat);
    this.group.add(dome);
    sky.geometry.dispose();
    this.disposables.push(skyGeo, skyMat, sky.material);

    scene.fog = new THREE.Fog(0xe3c9a5, 45, this.low ? 120 : 170);
    this.group.add(new THREE.HemisphereLight(0xbfdcff, 0xa07c55, this.low ? 1.7 : 1.15));
    const sun = new THREE.DirectionalLight(0xffdfae, this.low ? 2.0 : 2.7);
    sun.position.copy(sunDir).multiplyScalar(70);
    if (shadowSize) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(shadowSize, shadowSize);
      const cam = sun.shadow.camera;
      cam.left = cam.bottom = -52;
      cam.right = cam.top = 52;
      cam.near = 10;
      cam.far = 160;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.04;
    }
    this.sun = sun;
    this.group.add(sun);
  }

  // ---------- collision ----------
  collides(x: number, y: number, z: number, r: number, h: number): Box | null {
    for (const b of this.solids)
      if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1 && y + h > b.y0 && y < b.y1) return b;
    return null;
  }

  /** move a body with sliding and small step-up; mutates pos */
  move(pos: THREE.Vector3, dx: number, dy: number, dz: number, r: number, h: number): { ground: boolean; ceil: boolean } {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz), Math.abs(dy)) / 0.25));
    let ground = false;
    let ceil = false;
    for (let s = 0; s < steps; s++) {
      for (const axis of ["x", "z"] as const) {
        const d = (axis === "x" ? dx : dz) / steps;
        if (!d) continue;
        pos[axis] += d;
        const b = this.collides(pos.x, pos.y, pos.z, r, h);
        if (b) {
          if (b.y1 - pos.y <= 0.45 && !this.collides(pos.x, b.y1 + 0.001, pos.z, r, h)) pos.y = b.y1 + 0.001;
          else pos[axis] -= d;
        }
      }
      pos.y += dy / steps;
      const b = this.collides(pos.x, pos.y, pos.z, r, h);
      if (b) {
        if (dy <= 0) {
          pos.y = b.y1;
          ground = true;
        } else {
          pos.y = b.y0 - h - 0.001;
          ceil = true;
        }
      }
      if (pos.y <= 0) {
        pos.y = 0;
        ground = true;
      }
    }
    return { ground, ceil };
  }

  raycast(o: THREE.Vector3, d: THREE.Vector3, max: number): Hit {
    let best = max;
    let box: Box | null = null;
    let axis = 1;
    const ix = 1 / (d.x || 1e-9);
    const iy = 1 / (d.y || 1e-9);
    const iz = 1 / (d.z || 1e-9);
    for (const b of this.solids) {
      const ax = (b.x0 - o.x) * ix, bx = (b.x1 - o.x) * ix;
      const ay = (b.y0 - o.y) * iy, by = (b.y1 - o.y) * iy;
      const az = (b.z0 - o.z) * iz, bz = (b.z1 - o.z) * iz;
      const nx = Math.min(ax, bx), ny = Math.min(ay, by), nz = Math.min(az, bz);
      const tn = Math.max(nx, ny, nz);
      const tf = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
      if (tf >= tn && tn > 0 && tn < best) {
        best = tn;
        box = b;
        axis = tn === nx ? 0 : tn === ny ? 1 : 2;
      }
    }
    if (d.y < 0) {
      const t = -o.y / d.y;
      if (t < best) {
        best = t;
        box = null;
        axis = 1;
      }
    }
    const normal = new THREE.Vector3();
    const comp = axis === 0 ? d.x : axis === 1 ? d.y : d.z;
    normal.setComponent(axis, comp > 0 ? -1 : 1);
    return { dist: best, normal, box };
  }

  private tmpA = new THREE.Vector3();
  private tmpD = new THREE.Vector3();
  visible(a: THREE.Vector3, b: THREE.Vector3) {
    this.tmpD.subVectors(b, a);
    const len = this.tmpD.length();
    this.tmpD.divideScalar(len || 1);
    return this.raycast(this.tmpA.copy(a), this.tmpD, len).dist >= len - 0.05;
  }

  // ---------- navigation ----------
  buildNav() {
    const N = this.N;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = i - HALF + 0.5;
        const z = j - HALF + 0.5;
        this.grid[j * N + i] = this.collides(x, 0.46, z, 0.42, 1.2) ? 1 : 0;
      }
  }

  private cell(x: number, z: number) {
    const N = this.N;
    let i = Math.min(N - 1, Math.max(0, Math.floor(x + HALF)));
    let j = Math.min(N - 1, Math.max(0, Math.floor(z + HALF)));
    if (!this.grid[j * N + i]) return j * N + i;
    for (let r = 1; r < 6; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
          const a = i + di, b = j + dj;
          if (a >= 0 && b >= 0 && a < N && b < N && !this.grid[b * N + a]) {
            i = a;
            j = b;
            return j * N + i;
          }
        }
    return j * N + i;
  }

  private walkable(x0: number, z0: number, x1: number, z1: number) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.ceil(d / 0.35);
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      if (this.collides(x0 + (x1 - x0) * t, 0.46, z0 + (z1 - z0) * t, 0.36, 1.2)) return false;
    }
    return true;
  }

  findPath(x0: number, z0: number, x1: number, z1: number): P2[] {
    const N = this.N;
    const start = this.cell(x0, z0);
    const goal = this.cell(x1, z1);
    const g = new Float32Array(N * N).fill(Infinity);
    const from = new Int32Array(N * N).fill(-1);
    const closed = new Uint8Array(N * N);
    const heap: [number, number][] = [[0, start]];
    g[start] = 0;
    const gx = goal % N, gz = (goal / N) | 0;
    const push = (f: number, c: number) => {
      let i = heap.push([f, c]) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let m = i;
          const l = i * 2 + 1, r = l + 1;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top[1];
    };
    while (heap.length) {
      const c = pop();
      if (c === goal) break;
      if (closed[c]) continue;
      closed[c] = 1;
      const ci = c % N, cj = (c / N) | 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = ci + di, b = cj + dj;
          if (a < 0 || b < 0 || a >= N || b >= N) continue;
          const n = b * N + a;
          if (this.grid[n] || closed[n]) continue;
          if (di && dj && (this.grid[cj * N + a] || this.grid[b * N + ci])) continue;
          const cost = g[c] + (di && dj ? 1.414 : 1);
          if (cost < g[n]) {
            g[n] = cost;
            from[n] = c;
            push(cost + Math.hypot(a - gx, b - gz), n);
          }
        }
    }
    if (from[goal] < 0) return [[x1, z1]];
    const raw: P2[] = [];
    for (let c = goal; c !== start && c >= 0; c = from[c]) raw.push([(c % N) - HALF + 0.5, ((c / N) | 0) - HALF + 0.5]);
    raw.reverse();
    // smooth
    const out: P2[] = [];
    let ax = x0, az = z0;
    for (let i = 0; i < raw.length; i++) {
      if (i + 1 < raw.length && this.walkable(ax, az, raw[i + 1][0], raw[i + 1][1])) continue;
      out.push(raw[i]);
      [ax, az] = raw[i];
    }
    return out;
  }

  randomPoint(cx: number, cz: number, r: number): P2 {
    for (let i = 0; i < 20; i++) {
      const x = THREE.MathUtils.clamp(cx + (Math.random() - 0.5) * r * 2, -HALF + 1, HALF - 1);
      const z = THREE.MathUtils.clamp(cz + (Math.random() - 0.5) * r * 2, -HALF + 1, HALF - 1);
      if (!this.collides(x, 0.46, z, 0.45, 1.2)) return [x, z];
    }
    return [cx, cz];
  }

  removeSolid(b: Box) {
    const i = this.solids.indexOf(b);
    if (i >= 0) this.solids.splice(i, 1);
    this.buildNav();
  }

  resetBarrels() {
    for (const b of this.barrels) {
      b.hp = 60;
      b.mesh.visible = true;
      if (!this.solids.includes(b.box)) this.solids.push(b.box);
    }
    this.buildNav();
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
    this.sun?.shadow.map?.dispose();
  }
}
