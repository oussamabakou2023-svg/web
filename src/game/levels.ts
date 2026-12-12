import bgCity from "../assets/bg_city.jpg";
import bgCave from "../assets/bg_cave.jpg";
import bgLantern from "../assets/bg_lantern.jpg";
import bgLake from "../assets/bg_lake.jpg";
import bgArena from "../assets/bg_arena.jpg";
import type { Mood } from "./audio";

export const T = 32;

export const TILE = {
  EMPTY: 0,
  SOLID: 1,
  ONEWAY: 2,
  SPIKE: 3,
  GATE: 4,
} as const;

export type RoomId = "r1" | "r2" | "r3" | "r4" | "r5";

export interface EntDef {
  t: "crawler" | "flyer" | "boss" | "bench" | "station" | "lady" | "lore" | "geo";
  x: number; // tile x
  y: number; // tile y (row of the floor the entity stands on / centre row for flyers)
  text?: string[];
  n?: number;
}

export interface RoomDef {
  id: RoomId;
  name: string;
  w: number;
  h: number;
  floorY: number;
  bg: string;
  mood: Mood;
  tint: string; // لون الضباب
  fog: string;
  decor: "flowers" | "mushrooms" | "lamps" | "orbs" | "none";
  tiles: Uint8Array;
  ents: EntDef[];
  left?: RoomId;
  right?: RoomId;
  spawnL: { x: number; y: number };
  spawnR: { x: number; y: number };
  map: { mx: number; my: number };
}

class Builder {
  a: Uint8Array;
  constructor(
    public w: number,
    public h: number
  ) {
    this.a = new Uint8Array(w * h);
  }
  set(x: number, y: number, v: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.a[y * this.w + x] = v;
  }
  rect(x: number, y: number, w: number, h: number, v: number) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, v);
  }
}

function makeBase(w: number, h: number, left: boolean, right: boolean, gateRight = false) {
  const b = new Builder(w, h);
  const floorY = h - 3;
  b.rect(0, 0, w, h, TILE.SOLID);
  for (let x = 2; x < w - 2; x++) {
    const c = 2 + Math.round(Math.abs(Math.sin(x * 0.5) * Math.sin(x * 0.13 + 1)) * 2);
    b.rect(x, c, 1, floorY - c, TILE.EMPTY);
  }
  if (left) b.rect(0, floorY - 5, 3, 5, TILE.EMPTY);
  if (right) {
    if (gateRight) {
      b.rect(w - 3, floorY - 5, 3, 5, TILE.EMPTY);
      b.rect(w - 2, floorY - 5, 2, 5, TILE.GATE);
    } else b.rect(w - 3, floorY - 5, 3, 5, TILE.EMPTY);
  }
  return { b, floorY };
}

// ───────────── الغرفة ١: المدينة المنسية ─────────────
function room1(): RoomDef {
  const w = 56,
    h = 17;
  const { b, floorY } = makeBase(w, h, false, true);
  b.rect(14, floorY - 2, 4, 2, 1);
  b.rect(24, floorY - 3, 3, 3, 1);
  b.rect(30, 10, 6, 1, 2);
  b.rect(38, 8, 5, 1, 2);
  b.rect(44, floorY - 2, 3, 2, 1);
  return {
    id: "r1",
    name: "المدينة المنسية",
    w,
    h,
    floorY,
    bg: bgCity,
    mood: "calm",
    tint: "rgba(70,90,130,0.25)",
    fog: "180,195,225",
    decor: "flowers",
    tiles: b.a,
    ents: [
      { t: "bench", x: 6, y: floorY },
      {
        t: "lore",
        x: 10,
        y: floorY,
        text: [
          "تحرّك بـ A / D أو الأسهم، واقفز بـ Space أو Z.",
          "اضرب بـ X أو J — وجّه للأعلى أو للأسفل أثناء الضرب لتغيير الاتجاه.",
          "اضغط Shift للاندفاع، واستمرّ بالضغط على F لتضميد جراحك بالروح.",
        ],
      },
      { t: "crawler", x: 21, y: floorY },
      { t: "crawler", x: 34, y: floorY },
      { t: "crawler", x: 41, y: floorY },
      { t: "geo", x: 33, y: 9, n: 3 },
      { t: "geo", x: 40, y: 7, n: 4 },
      { t: "geo", x: 25, y: floorY - 5, n: 2 },
      { t: "station", x: 51, y: floorY },
    ],
    right: "r2",
    spawnL: { x: 3, y: floorY },
    spawnR: { x: w - 4, y: floorY },
    map: { mx: 0, my: 5 },
  };
}

// ───────────── الغرفة ٢: القاعة الزرقاء ─────────────
function room2(): RoomDef {
  const w = 70,
    h = 22;
  const { b, floorY } = makeBase(w, h, true, true);
  // حفرة أشواك
  b.rect(28, floorY, 8, 3, 0);
  b.rect(28, floorY + 2, 8, 1, TILE.SPIKE);
  b.rect(30, floorY - 2, 4, 1, 2);
  // عوائق وأرصفة
  b.rect(12, floorY - 3, 3, 3, 1);
  b.rect(16, floorY - 6, 4, 1, 2);
  b.rect(22, floorY - 9, 5, 1, 2);
  b.rect(38, floorY - 3, 5, 1, 2);
  b.rect(46, floorY - 6, 4, 1, 2);
  b.rect(52, floorY - 9, 5, 1, 2);
  b.rect(60, floorY - 3, 3, 3, 1);
  return {
    id: "r2",
    name: "القاعة الزرقاء",
    w,
    h,
    floorY,
    bg: bgCave,
    mood: "cave",
    tint: "rgba(40,70,140,0.22)",
    fog: "150,175,235",
    decor: "mushrooms",
    tiles: b.a,
    ents: [
      {
        t: "lore",
        x: 5,
        y: floorY,
        text: ["«بعض الأماكن لا تموت... بل تنتظر.»", "نقشٌ قديم على حجرٍ يتوهّج بخفوت."],
      },
      { t: "crawler", x: 9, y: floorY },
      { t: "crawler", x: 20, y: floorY },
      { t: "crawler", x: 44, y: floorY },
      { t: "crawler", x: 56, y: floorY },
      { t: "flyer", x: 31, y: 9 },
      { t: "flyer", x: 50, y: 8 },
      { t: "geo", x: 24, y: floorY - 11, n: 5 },
      { t: "geo", x: 31, y: floorY - 4, n: 2 },
      { t: "geo", x: 54, y: floorY - 11, n: 6 },
      { t: "geo", x: 17, y: floorY - 8, n: 3 },
    ],
    left: "r1",
    right: "r3",
    spawnL: { x: 3, y: floorY },
    spawnR: { x: w - 4, y: floorY },
    map: { mx: 60, my: 0 },
  };
}

// ───────────── الغرفة ٣: الجسر المضيء ─────────────
function room3(): RoomDef {
  const w = 64,
    h = 22;
  const { b, floorY } = makeBase(w, h, true, true);
  b.rect(18, floorY, 9, 3, 0);
  b.rect(18, floorY + 2, 9, 1, TILE.SPIKE);
  b.rect(20, floorY - 2, 3, 1, 2);
  b.rect(24, floorY - 3, 3, 1, 2);
  b.rect(30, floorY - 3, 10, 1, 2);
  b.rect(43, floorY - 6, 4, 1, 2);
  b.rect(35, floorY - 8, 5, 1, 2);
  b.rect(46, floorY, 6, 3, 0);
  b.rect(46, floorY + 2, 6, 1, TILE.SPIKE);
  b.rect(48, floorY - 2, 2, 1, 2);
  return {
    id: "r3",
    name: "الجسر المضيء",
    w,
    h,
    floorY,
    bg: bgLantern,
    mood: "warm",
    tint: "rgba(150,90,30,0.2)",
    fog: "230,160,90",
    decor: "lamps",
    tiles: b.a,
    ents: [
      { t: "station", x: 7, y: floorY },
      { t: "crawler", x: 13, y: floorY },
      { t: "crawler", x: 34, y: floorY - 3 },
      { t: "crawler", x: 56, y: floorY },
      { t: "flyer", x: 28, y: 9 },
      { t: "flyer", x: 40, y: 8 },
      { t: "flyer", x: 52, y: 10 },
      { t: "geo", x: 36, y: floorY - 10, n: 6 },
      { t: "geo", x: 44, y: floorY - 8, n: 3 },
      { t: "geo", x: 21, y: floorY - 4, n: 2 },
      { t: "bench", x: 59, y: floorY },
    ],
    left: "r2",
    right: "r4",
    spawnL: { x: 3, y: floorY },
    spawnR: { x: w - 4, y: floorY },
    map: { mx: 20, my: 28 },
  };
}

// ───────────── الغرفة ٤: ساحة الحارس ─────────────
function room4(): RoomDef {
  const w = 36,
    h = 17;
  const { b, floorY } = makeBase(w, h, true, true, true);
  b.rect(5, 10, 4, 1, 2);
  b.rect(27, 10, 4, 1, 2);
  b.rect(16, 8, 4, 1, 2);
  return {
    id: "r4",
    name: "ساحة الحارس",
    w,
    h,
    floorY,
    bg: bgArena,
    mood: "calm",
    tint: "rgba(80,60,120,0.2)",
    fog: "170,160,200",
    decor: "none",
    tiles: b.a,
    ents: [{ t: "boss", x: 26, y: floorY }],
    left: "r3",
    right: "r5",
    spawnL: { x: 3, y: floorY },
    spawnR: { x: w - 4, y: floorY },
    map: { mx: 98, my: 34 },
  };
}

// ───────────── الغرفة ٥: بحيرة الصمت ─────────────
function room5(): RoomDef {
  const w = 48,
    h = 17;
  const { b, floorY } = makeBase(w, h, true, false);
  b.rect(8, 10, 4, 1, 2);
  b.rect(36, 10, 4, 1, 2);
  return {
    id: "r5",
    name: "بحيرة الصمت",
    w,
    h,
    floorY,
    bg: bgLake,
    mood: "lake",
    tint: "rgba(160,190,230,0.15)",
    fog: "190,215,245",
    decor: "orbs",
    tiles: b.a,
    ents: [
      { t: "bench", x: 12, y: floorY },
      {
        t: "lady",
        x: 30,
        y: floorY,
        text: [
          "…لقد وصلتَ أخيرًا، أيها الصغير.",
          "سقطت الأبراج، وصمتت الأجراس، لكنّ الفراغ لا يزال يتذكّر.",
          "كلّ خطوةٍ خطوتَها هنا تركت صدى... وكلّ صدىً سيجد من يسمعه يومًا.",
          "بعض الأماكن لا تموت... بل تنتظر.",
          "اذهب الآن. العالم أعمق مما يبدو.",
        ],
      },
      { t: "geo", x: 9, y: 9, n: 8 },
      { t: "geo", x: 37, y: 9, n: 8 },
    ],
    left: "r4",
    spawnL: { x: 3, y: floorY },
    spawnR: { x: w - 4, y: floorY },
    map: { mx: 138, my: 34 },
  };
}

export function buildWorld(): Record<RoomId, RoomDef> {
  return { r1: room1(), r2: room2(), r3: room3(), r4: room4(), r5: room5() };
}

export const ROOM_ORDER: RoomId[] = ["r1", "r2", "r3", "r4", "r5"];
