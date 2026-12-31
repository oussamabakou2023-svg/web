export type WeaponId =
  | "knife" | "pistol" | "smg" | "shotgun" | "rifle" | "sniper"
  | "viper" | "falconet" | "thunder" | "whisper" | "spark"
  | "hornet" | "cobra" | "phantom" | "drum"
  | "desert" | "guardian" | "raven" | "storm2" | "marksman" | "titan"
  | "sawed" | "auto12" | "lion"
  | "scout" | "eagle" | "colossus";
export type WeaponClass = "knife" | "pistol" | "smg" | "shotgun" | "rifle" | "sniper";
export type Mode = "bomb" | "survival" | "deathmatch";
export type Difficulty = "easy" | "normal" | "hard";
export type Quality = "auto" | "low" | "medium" | "high";
export type Side = "attack" | "defense";

/** visual changes applied to the shared base model of a weapon class */
export interface WeaponLook {
  body?: number;
  wood?: number;
  len?: number;
  silencer?: boolean;
  scope?: boolean;
  sight?: boolean;
  drum?: boolean;
  mag?: boolean;
}

export interface WeaponDef {
  id: WeaponId;
  cls: WeaponClass;
  name: string;
  info: string;
  price: number;
  slot: 1 | 2 | 3;
  model: string;
  damage: number;
  head: number;
  pellets: number;
  interval: number;
  auto: boolean;
  mag: number;
  reserve: number;
  reload: number;
  spread: number;
  recoil: number;
  sounds: string[];
  pitch: number;
  scale: number;
  reward: number;
  speed: number;
  look: WeaponLook;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  knife: { id: "knife", cls: "knife", name: "السكين", info: "سلاح أبيض", price: 0, slot: 3, model: "Knife_1", damage: 55, head: 1.8, pellets: 1, interval: 0.55, auto: true, mag: 0, reserve: 0, reload: 0, spread: 0, recoil: 0, sounds: [], pitch: 1, scale: 0.3, reward: 1000, speed: 1.12, look: {} },
  pistol: { id: "pistol", cls: "pistol", name: "صقر ٩", info: "المسدس الأساسي", price: 0, slot: 2, model: "Pistol", damage: 30, head: 3.6, pellets: 1, interval: 0.14, auto: false, mag: 12, reserve: 60, reload: 1.4, spread: 0.012, recoil: 0.018, sounds: ["pistol"], pitch: 1, scale: 0.36, reward: 300, speed: 1.05, look: {} },
  viper: { id: "viper", cls: "pistol", name: "الأفعى", info: "مخزن كبير وارتداد خفيف", price: 400, slot: 2, model: "Pistol", damage: 26, head: 3.4, pellets: 1, interval: 0.11, auto: false, mag: 18, reserve: 72, reload: 1.5, spread: 0.013, recoil: 0.014, sounds: ["pistol"], pitch: 1.12, scale: 0.35, reward: 300, speed: 1.06, look: { body: 0x4f6b45 } },
  whisper: { id: "whisper", cls: "pistol", name: "الهمس", info: "كاتم صوت", price: 500, slot: 2, model: "Pistol", damage: 31, head: 3.6, pellets: 1, interval: 0.15, auto: false, mag: 13, reserve: 52, reload: 1.5, spread: 0.009, recoil: 0.014, sounds: ["pistol"], pitch: 1.1, scale: 0.36, reward: 300, speed: 1.05, look: { body: 0x30343c, silencer: true } },
  falconet: { id: "falconet", cls: "pistol", name: "الباشق", info: "ضرر متوسط ودقة جيدة", price: 600, slot: 2, model: "Pistol", damage: 38, head: 3.4, pellets: 1, interval: 0.19, auto: false, mag: 10, reserve: 50, reload: 1.5, spread: 0.01, recoil: 0.024, sounds: ["pistol"], pitch: 0.92, scale: 0.38, reward: 300, speed: 1.04, look: { body: 0x9aa3ad, wood: 0x5a2d18 } },
  spark: { id: "spark", cls: "pistol", name: "الشرارة", info: "مسدس آلي سريع", price: 700, slot: 2, model: "Pistol", damage: 20, head: 3, pellets: 1, interval: 0.065, auto: true, mag: 20, reserve: 80, reload: 1.7, spread: 0.026, recoil: 0.017, sounds: ["pistol"], pitch: 1.2, scale: 0.36, reward: 300, speed: 1.04, look: { body: 0x2f5f8f, mag: true } },
  thunder: { id: "thunder", cls: "pistol", name: "الرعد", info: "أقوى مسدس وارتداد عالٍ", price: 800, slot: 2, model: "Pistol", damage: 58, head: 3, pellets: 1, interval: 0.3, auto: false, mag: 7, reserve: 35, reload: 2.0, spread: 0.012, recoil: 0.05, sounds: ["pistol"], pitch: 0.75, scale: 0.43, reward: 300, speed: 1.0, look: { body: 0xc79a3a, len: 1.1 } },
  hornet: { id: "hornet", cls: "smg", name: "الدبور", info: "الأسرع إطلاقًا وخفيف الحركة", price: 1050, slot: 1, model: "SMG", damage: 19, head: 2.8, pellets: 1, interval: 0.058, auto: true, mag: 32, reserve: 128, reload: 1.9, spread: 0.028, recoil: 0.012, sounds: ["smg1", "smg2"], pitch: 1.18, scale: 0.38, reward: 500, speed: 1.08, look: { body: 0xc9a227, len: 0.85 } },
  smg: { id: "smg", cls: "smg", name: "النحلة", info: "رشاش سريع", price: 1200, slot: 1, model: "SMG", damage: 23, head: 3, pellets: 1, interval: 0.072, auto: true, mag: 30, reserve: 120, reload: 2.0, spread: 0.022, recoil: 0.011, sounds: ["smg1", "smg2"], pitch: 1, scale: 0.42, reward: 500, speed: 1.04, look: {} },
  phantom: { id: "phantom", cls: "smg", name: "الطيف", info: "كاتم صوت وثبات عالٍ", price: 1500, slot: 1, model: "SMG", damage: 24, head: 3, pellets: 1, interval: 0.08, auto: true, mag: 30, reserve: 120, reload: 2.1, spread: 0.016, recoil: 0.009, sounds: ["smg1", "smg2"], pitch: 1.1, scale: 0.42, reward: 500, speed: 1.05, look: { body: 0x3a3f4a, silencer: true } },
  cobra: { id: "cobra", cls: "smg", name: "الكوبرا", info: "ضرر عالٍ بين الرشاشات", price: 1700, slot: 1, model: "SMG", damage: 29, head: 3, pellets: 1, interval: 0.09, auto: true, mag: 25, reserve: 100, reload: 2.2, spread: 0.018, recoil: 0.013, sounds: ["smg1", "smg2"], pitch: 0.9, scale: 0.44, reward: 500, speed: 1.02, look: { body: 0x47633d, sight: true } },
  drum: { id: "drum", cls: "smg", name: "الطاحونة", info: "مخزن من ٦٠ طلقة", price: 2350, slot: 1, model: "SMG", damage: 22, head: 2.8, pellets: 1, interval: 0.068, auto: true, mag: 60, reserve: 120, reload: 3.1, spread: 0.024, recoil: 0.011, sounds: ["smg1", "smg2"], pitch: 1.0, scale: 0.45, reward: 500, speed: 0.98, look: { body: 0x6b3f2a, drum: true } },
  desert: { id: "desert", cls: "rifle", name: "الصحراء", info: "بندقية اقتصادية", price: 2000, slot: 1, model: "AK", damage: 29, head: 3.6, pellets: 1, interval: 0.092, auto: true, mag: 35, reserve: 105, reload: 2.4, spread: 0.017, recoil: 0.015, sounds: ["rifle1", "rifle2"], pitch: 1.08, scale: 0.43, reward: 300, speed: 0.97, look: { body: 0xb59a6a, wood: 0x8a7448 } },
  rifle: { id: "rifle", cls: "rifle", name: "العاصفة", info: "بندقية هجومية", price: 2700, slot: 1, model: "AK", damage: 34, head: 3.8, pellets: 1, interval: 0.1, auto: true, mag: 30, reserve: 90, reload: 2.3, spread: 0.014, recoil: 0.017, sounds: ["rifle1", "rifle2"], pitch: 1, scale: 0.44, reward: 300, speed: 0.95, look: {} },
  guardian: { id: "guardian", cls: "rifle", name: "الحارس", info: "دقة عالية وارتداد خفيف", price: 2900, slot: 1, model: "AK", damage: 31, head: 3.8, pellets: 1, interval: 0.09, auto: true, mag: 30, reserve: 90, reload: 2.3, spread: 0.01, recoil: 0.013, sounds: ["rifle1", "rifle2"], pitch: 1.05, scale: 0.44, reward: 300, speed: 0.96, look: { body: 0x3f5870, wood: 0x2b3440, sight: true } },
  raven: { id: "raven", cls: "rifle", name: "الغراب الأسود", info: "كاتم صوت", price: 3000, slot: 1, model: "AK", damage: 32, head: 3.7, pellets: 1, interval: 0.096, auto: true, mag: 25, reserve: 75, reload: 2.3, spread: 0.01, recoil: 0.012, sounds: ["rifle1", "rifle2"], pitch: 1.0, scale: 0.44, reward: 300, speed: 0.96, look: { body: 0x23262c, wood: 0x17191d, silencer: true } },
  storm2: { id: "storm2", cls: "rifle", name: "الإعصار", info: "إطلاق سريع جدًا", price: 3200, slot: 1, model: "AK", damage: 28, head: 3.4, pellets: 1, interval: 0.068, auto: true, mag: 30, reserve: 90, reload: 2.5, spread: 0.019, recoil: 0.019, sounds: ["rifle1", "rifle2"], pitch: 1.15, scale: 0.42, reward: 300, speed: 0.95, look: { body: 0x8f2f2a, wood: 0x2a2a2a, len: 0.9 } },
  marksman: { id: "marksman", cls: "rifle", name: "الرامي", info: "طلقة طلقة للمسافات البعيدة", price: 3400, slot: 1, model: "AK", damage: 56, head: 3.2, pellets: 1, interval: 0.24, auto: false, mag: 15, reserve: 60, reload: 2.5, spread: 0.005, recoil: 0.03, sounds: ["rifle1", "rifle2"], pitch: 0.85, scale: 0.46, reward: 300, speed: 0.93, look: { body: 0x5c6b3e, len: 1.12, scope: true } },
  titan: { id: "titan", cls: "rifle", name: "العملاق", info: "رشاش ثقيل من ١٠٠ طلقة", price: 5000, slot: 1, model: "AK", damage: 32, head: 3, pellets: 1, interval: 0.08, auto: true, mag: 100, reserve: 200, reload: 5.0, spread: 0.024, recoil: 0.018, sounds: ["rifle1", "rifle2"], pitch: 0.85, scale: 0.5, reward: 300, speed: 0.8, look: { body: 0x4a4d52, wood: 0x33363b, len: 1.12, drum: true } },
  sawed: { id: "sawed", cls: "shotgun", name: "القصيرة", info: "طلقتان مدمرتان عن قرب", price: 1100, slot: 1, model: "Shotgun", damage: 15, head: 1.8, pellets: 10, interval: 0.45, auto: false, mag: 2, reserve: 24, reload: 1.7, spread: 0.085, recoil: 0.075, sounds: ["shotgun"], pitch: 1.05, scale: 0.42, reward: 900, speed: 1.05, look: { body: 0x6e6e6e, wood: 0x7a3f1c, len: 0.68 } },
  shotgun: { id: "shotgun", cls: "shotgun", name: "المطرقة", info: "بندقية صيد", price: 1800, slot: 1, model: "Shotgun", damage: 16, head: 2, pellets: 9, interval: 0.8, auto: false, mag: 7, reserve: 35, reload: 2.6, spread: 0.055, recoil: 0.06, sounds: ["shotgun"], pitch: 1, scale: 0.43, reward: 700, speed: 0.98, look: {} },
  lion: { id: "lion", cls: "shotgun", name: "الأسد", info: "انتشار ضيق ومدى أبعد", price: 2300, slot: 1, model: "Shotgun", damage: 20, head: 2, pellets: 9, interval: 0.95, auto: false, mag: 6, reserve: 30, reload: 2.8, spread: 0.036, recoil: 0.07, sounds: ["shotgun"], pitch: 0.85, scale: 0.45, reward: 700, speed: 0.96, look: { body: 0xa8843c, wood: 0x3c2010, len: 1.1 } },
  auto12: { id: "auto12", cls: "shotgun", name: "العاصفة ١٢", info: "بندقية صيد آلية", price: 3000, slot: 1, model: "Shotgun", damage: 12, head: 1.8, pellets: 8, interval: 0.26, auto: true, mag: 10, reserve: 40, reload: 3.0, spread: 0.065, recoil: 0.04, sounds: ["shotgun"], pitch: 1.15, scale: 0.43, reward: 500, speed: 0.94, look: { body: 0x3d4f3a, wood: 0x262b24, drum: true } },
  scout: { id: "scout", cls: "sniper", name: "الكشاف", info: "قناص خفيف وسريع", price: 2200, slot: 1, model: "Sniper", damage: 78, head: 3, pellets: 1, interval: 0.95, auto: false, mag: 10, reserve: 40, reload: 2.5, spread: 0.002, recoil: 0.045, sounds: ["sniper"], pitch: 1.15, scale: 0.36, reward: 300, speed: 1.02, look: { body: 0x7b8a5a, len: 0.95 } },
  sniper: { id: "sniper", cls: "sniper", name: "الشبح", info: "قناص بمنظار", price: 4500, slot: 1, model: "Sniper", damage: 110, head: 3, pellets: 1, interval: 1.3, auto: false, mag: 5, reserve: 25, reload: 3.0, spread: 0.0015, recoil: 0.07, sounds: ["sniper"], pitch: 1, scale: 0.4, reward: 150, speed: 0.88, look: {} },
  eagle: { id: "eagle", cls: "sniper", name: "النسر الذهبي", info: "قناص نصف آلي", price: 5200, slot: 1, model: "Sniper", damage: 82, head: 2.6, pellets: 1, interval: 0.42, auto: false, mag: 10, reserve: 30, reload: 3.2, spread: 0.003, recoil: 0.05, sounds: ["sniper"], pitch: 1.05, scale: 0.4, reward: 150, speed: 0.86, look: { body: 0xb8923a } },
  colossus: { id: "colossus", cls: "sniper", name: "المدمر", info: "يقتل بطلقة واحدة", price: 6500, slot: 1, model: "Sniper", damage: 190, head: 2, pellets: 1, interval: 1.7, auto: false, mag: 4, reserve: 16, reload: 3.8, spread: 0.001, recoil: 0.1, sounds: ["sniper"], pitch: 0.75, scale: 0.45, reward: 150, speed: 0.78, look: { body: 0x5a2f2f, len: 1.12 } },
};

export const SHOP: { title: string; cls: WeaponClass }[] = [
  { title: "المسدسات", cls: "pistol" },
  { title: "الرشاشات", cls: "smg" },
  { title: "البنادق", cls: "rifle" },
  { title: "بنادق الصيد", cls: "shotgun" },
  { title: "القناصات", cls: "sniper" },
];

export const DIFFICULTY: Record<Difficulty, { react: number; error: number; dmg: number; label: string }> = {
  easy: { react: 0.75, error: 0.085, dmg: 0.45, label: "سهل" },
  normal: { react: 0.45, error: 0.055, dmg: 0.65, label: "متوسط" },
  hard: { react: 0.25, error: 0.032, dmg: 0.9, label: "محترف" },
};

export interface Settings {
  quality: Quality;
  sensitivity: number;
  padSensitivity: number;
  volume: number;
  invertY: boolean;
  aimAssist: boolean;
}

export interface MatchOptions {
  mode: Mode;
  difficulty: Difficulty;
  side: Side;
}

const KEY = "fireline-settings";
export const defaultSettings: Settings = { quality: "auto", sensitivity: 1, padSensitivity: 1, volume: 0.8, invertY: false, aimAssist: true };

export function loadSettings(): Settings {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}
