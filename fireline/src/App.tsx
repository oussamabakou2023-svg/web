import { useCallback, useEffect, useRef, useState } from "react";
import { loadAssets, type Assets } from "./game/assets";
import { audio } from "./game/audio";
import { loadSettings, saveSettings, SHOP, WEAPONS, type MatchOptions, type Settings, type WeaponId } from "./game/config";
import { Game, type Snapshot } from "./game/game";
import Hud, { Scoreboard } from "./ui/Hud";
import Menu, { Btn, Controls, SettingsPanel } from "./ui/Menu";
import Touch from "./ui/Touch";
import { useGamepadNav } from "./ui/useGamepadNav";

const isTouch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export default function App() {
  const [assets, setAssets] = useState<Assets | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [options, setOptions] = useState<MatchOptions>({ mode: "bomb", difficulty: "normal", side: "attack" });
  const [match, setMatch] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [buying, setBuying] = useState(false);
  const [hud, setHud] = useState<Snapshot | null>(null);
  const [padName, setPadName] = useState("");
  const [input, setInput] = useState<Game["input"] | null>(null);
  const [board, setBoard] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const radar = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game | null>(null);

  useEffect(() => {
    loadAssets(setProgress).then(
      (a) => {
        setProgress(1);
        setAssets(a);
      },
      (e) => setError("تعذر تحميل اللعبة: " + e),
    );
  }, []);

  useEffect(() => {
    const on = () => setPadName([...navigator.getGamepads()].find((p) => p)?.id ?? "");
    window.addEventListener("gamepadconnected", on);
    window.addEventListener("gamepaddisconnected", on);
    return () => {
      window.removeEventListener("gamepadconnected", on);
      window.removeEventListener("gamepaddisconnected", on);
    };
  }, []);

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
    audio.setVolume(s.volume);
    game.current?.applySettings(s);
  }, []);

  // options and settings are captured when a match starts
  const startRef = useRef({ options, settings });
  startRef.current = { options, settings };

  useEffect(() => {
    if (!playing || !assets || !host.current || !radar.current) return;
    setHud(null);
    setPaused(false);
    setBuying(false);
    try {
      const g = new Game(host.current, assets, startRef.current.options, startRef.current.settings, radar.current, setHud, setPaused, setBuying);
      game.current = g;
      setInput(g.input);
    } catch (e) {
      console.error(e);
      setError("متصفحك لا يدعم WebGL2 أو تعذر تشغيله.");
      setPlaying(false);
    }
    return () => {
      game.current?.dispose();
      game.current = null;
      setInput(null);
    };
  }, [playing, match, assets]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.code === "Tab" && setBoard(e.type === "keydown");
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    // gamepad "select" shows the scoreboard while held
    let was = false;
    const id = setInterval(() => {
      const now = !![...(navigator.getGamepads?.() ?? [])].find((p) => p)?.buttons[8]?.pressed;
      if (now !== was) setBoard((was = now));
    }, 100);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      clearInterval(id);
    };
  }, []);

  const over = playing && hud?.phase === "over";
  const resume = () => game.current?.setPaused(false);
  const closeBuy = () => game.current?.setBuy(false);
  useGamepadNav(!playing || paused || buying || over, paused ? resume : buying ? closeBuy : undefined);

  const start = () => {
    audio.init();
    setError("");
    setPlaying(true);
    setMatch((m) => m + 1);
  };

  type Item = { id: WeaponId | "grenade" | "armor" | "ammo"; name: string; price: number; info: string };
  const sections: { title: string; items: Item[] }[] = [
    ...SHOP.map(({ title, cls }) => ({ title, items: Object.values(WEAPONS).filter((w) => w.cls === cls) as Item[] })),
    {
      title: "المعدات",
      items: [
        { id: "armor", name: "درع", price: 650, info: "يمتص ٤٠٪ من الضرر" },
        { id: "grenade", name: "قنبلة يدوية", price: 300, info: "حتى ٣ قنابل" },
        { id: "ammo", name: "ذخيرة", price: 200, info: "تعبئة كاملة" },
      ],
    },
  ];

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-950 font-sans" dir="rtl">
      {!playing && (
        <Menu options={options} setOptions={setOptions} settings={settings} setSettings={setSettings} onStart={start} progress={assets ? 1 : Math.min(progress, 0.99)} error={error} padName={padName} />
      )}
      {playing && (
        <>
          <div ref={host} key={match} className="absolute inset-0" />
          <Hud s={hud} radar={radar} showBoard={board && !paused && !buying} touch={isTouch} />
          {isTouch && (
            <div className="pointer-events-none absolute inset-x-0 top-1/3 hidden justify-center portrait:flex">
              <span className="rounded-xl bg-black/80 px-4 py-2 font-bold text-amber-300">🔄 أدر الهاتف أفقياً للعب أفضل</span>
            </div>
          )}
          {isTouch && input && !paused && !buying && !over && <Touch input={input} />}

          {buying && hud && (
            <div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-black/55 p-3 text-white">
              <div className="max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-slate-900/95 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-2xl font-black">متجر السلاح</h2>
                  <span className="text-xl font-bold text-lime-300" dir="ltr">${hud.money}</span>
                </div>
                {sections.map((sec, si) => (
                  <section key={sec.title} className="mb-4">
                    <h3 className="mb-2 font-bold text-amber-300">{sec.title}</h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {sec.items.map((it, i) => (
                        <button
                          key={it.id}
                          data-nav
                          autoFocus={si === 0 && i === 0}
                          onClick={() => !game.current?.buy(it.id) && audio.click()}
                          className={`cursor-pointer rounded-xl border border-white/10 bg-white/5 p-3 text-right transition hover:bg-white/15 focus:ring-4 focus:ring-amber-300 focus:outline-none ${hud.money < it.price ? "opacity-40" : ""} ${hud.owned.some((o) => o.id === it.id) && it.id !== "grenade" ? "border-amber-400 bg-amber-400/15" : ""}`}
                        >
                          <div className="font-extrabold">{it.name}</div>
                          <div className="text-xs text-slate-400">{it.info}</div>
                          <div className="mt-1 font-mono text-lime-300" dir="ltr">${it.price}</div>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
                <Btn onClick={closeBuy} className="mt-3 w-full">إغلاق (B)</Btn>
              </div>
            </div>
          )}

          {paused && !over && (
            <div className="absolute inset-0 overflow-y-auto bg-slate-950/85 p-4 text-white">
              <div className="mx-auto max-w-lg space-y-4 py-4">
                <h2 className="text-center text-4xl font-black">إيقاف مؤقت</h2>
                <div className="flex gap-2">
                  <Btn active onClick={resume} className="flex-1 text-lg">متابعة ▶</Btn>
                  <Btn onClick={start}>إعادة المباراة</Btn>
                  <Btn onClick={() => setPlaying(false)}>القائمة</Btn>
                </div>
                <SettingsPanel settings={settings} onChange={setSettings} inGame />
                <Controls />
              </div>
            </div>
          )}

          {over && hud && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-slate-950/80 p-4 text-white">
              <h2 className="text-5xl font-black text-amber-300">{hud.message}</h2>
              <p>{hud.sub}</p>
              <Scoreboard s={hud} />
              <div className="flex gap-2">
                <Btn active onClick={start}>العب مجدداً</Btn>
                <Btn onClick={() => setPlaying(false)}>القائمة الرئيسية</Btn>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
