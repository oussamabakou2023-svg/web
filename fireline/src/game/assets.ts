import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import envUrl from "../assets/models/env.glb?url&inline";
import gunsUrl from "../assets/models/guns.glb?url&inline";
import soldierUrl from "../assets/models/soldier.glb?url&inline";
import enemyUrl from "../assets/models/enemy.glb?url&inline";
import hazmatUrl from "../assets/models/hazmat.glb?url&inline";

export interface Assets {
  sand: THREE.Texture;
  plaster: THREE.Texture;
  brick: THREE.Texture;
  env: Map<string, THREE.Object3D>;
  guns: Map<string, THREE.Object3D>;
  soldier: GLTF;
  enemy: GLTF;
  hazmat: GLTF;
}

function texture(base: string, draw?: (g: CanvasRenderingContext2D, s: number) => void) {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, s, s);
  draw?.(g, s);
  for (let i = 0; i < 3500; i++) {
    g.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.08)";
    const r = 1 + Math.random() * 3;
    g.fillRect(Math.random() * s, Math.random() * s, r, r);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function bricks(g: CanvasRenderingContext2D, s: number) {
  const h = s / 8;
  const w = s / 4;
  for (let row = 0; row < 8; row++)
    for (let col = -1; col < 4; col++) {
      const x = col * w + (row % 2 ? w / 2 : 0);
      g.fillStyle = ["#b57a55", "#a96d4a", "#c08a62", "#9f6747"][(row * 3 + col + 5) % 4];
      g.fillRect(x + 2, row * h + 2, w - 4, h - 4);
    }
}

export async function loadAssets(onProgress: (p: number) => void): Promise<Assets> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  let done = 0;
  const load = async (url: string) => {
    const g = await loader.loadAsync(url);
    onProgress(++done / 5);
    return g;
  };
  const [env, guns, soldier, enemy, hazmat] = await Promise.all([envUrl, gunsUrl, soldierUrl, enemyUrl, hazmatUrl].map(load));
  const byName = (g: GLTF) => new Map(g.scene.children.map((o) => [o.name.replace(/^PK_/, ""), o] as const));
  return {
    sand: texture("#d8bd8e"),
    plaster: texture("#e8e2d8"),
    brick: texture("#d9c3a5", bricks),
    env: byName(env),
    guns: byName(guns),
    soldier,
    enemy,
    hazmat,
  };
}
