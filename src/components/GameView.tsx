import { useEffect, useMemo, useRef, useState } from "react";
import { Game, type Action, type MapSnapshot, type UIState } from "../game/engine";
import { audio } from "../game/audio";
import MapView, { LegendIcon } from "./MapView";

function TouchBtn({ game, action, label, className = "" }: { game: Game | null; action: Action; label: string; className?: string }) {
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    audio.init();
    game?.setAction(action, true);
  };
  const up = (e: React.PointerEvent) => {
    e.preventDefault();
    game?.setAction(action, false);
  };
  return (
    <button
      className={`touch-btn select-none ${className}`}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}

export default function GameView({ onExit }: { onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true);
  const [ui, setUi] = useState<UIState>({ paused: false, map: false, muted: false, ending: false });
  const [mapData, setMapData] = useState<MapSnapshot | null>(null);
  const [stats, setStats] = useState({ deaths: 0, time: 0, geo: 0 });
  const [hint, setHint] = useState(true);
  const touch = useMemo(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches, []);

  useEffect(() => {
    const g = new Game(canvasRef.current!);
    let alive = true;
    g.onUI = (u) => {
      setUi(u);
      if (u.map) setMapData(g.mapData());
      if (u.ending) setStats({ deaths: g.deaths, time: Math.round(g.playTime), geo: g.p.geo });
    };
    g.loadImages().then(() => {
      if (!alive) return;
      audio.init();
      g.start();
      setGame(g);
      setLoading(false);
    });
    const t = setTimeout(() => setHint(false), 9000);
    return () => {
      alive = false;
      clearTimeout(t);
      g.stop();
    };
  }, []);

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  return (
    <div ref={wrapRef} className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
      <canvas ref={canvasRef} className="block" />

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center text-2xl text-[#aab4c8] bg-black">...جارٍ التحميل</div>
      )}

      {/* أزرار علوية */}
      {game && !ui.ending && (
        <div className="absolute top-2 left-2 flex gap-2 z-10 opacity-60 hover:opacity-100 transition-opacity">
          <button
            className="px-3 py-1 rounded border border-[#39415a] bg-black/50 text-sm"
            onClick={() => game.setMap(!ui.map)}
            title="Tab / M"
          >
            🗺 الخريطة
          </button>
          <button className="px-3 py-1 rounded border border-[#39415a] bg-black/50 text-sm" onClick={() => game.toggleMute()} title="N">
            {ui.muted ? "🔇" : "🔊"}
          </button>
          <button className="px-3 py-1 rounded border border-[#39415a] bg-black/50 text-sm" onClick={() => game.setPaused(true)} title="Esc">
            ⏸
          </button>
        </div>
      )}

      {/* تلميحات */}
      {game && hint && !touch && !ui.paused && !ui.map && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-sm text-[#9aa6c0] bg-black/50 px-4 py-1.5 rounded-full border border-[#232a3d] fade-in pointer-events-none">
          A/D حركة · Space قفز · X ضرب · Shift اندفاع · F شفاء · E تفاعل · Tab خريطة
        </div>
      )}

      {/* أزرار اللمس */}
      {game && touch && !ui.paused && !ui.map && !ui.ending && (
        <>
          <div className="absolute bottom-4 left-4 flex gap-3 z-10" dir="ltr">
            <TouchBtn game={game} action="left" label="◀" />
            <TouchBtn game={game} action="right" label="▶" />
            <div className="flex flex-col gap-3">
              <TouchBtn game={game} action="up" label="▲" />
            </div>
          </div>
          <div className="absolute bottom-4 right-4 grid grid-cols-2 gap-3 z-10" dir="rtl">
            <TouchBtn game={game} action="jump" label="قفز" />
            <TouchBtn game={game} action="attack" label="ضرب" />
            <TouchBtn game={game} action="dash" label="اندفاع" />
            <TouchBtn game={game} action="heal" label="شفاء" />
          </div>
          <div className="absolute bottom-24 left-4 z-10" dir="ltr">
            <TouchBtn game={game} action="down" label="▼" />
          </div>
        </>
      )}

      {/* قائمة الإيقاف */}
      {game && ui.paused && (
        <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center z-20 fade-in">
          <h2 className="title-glow text-6xl mb-6 text-[#e3e8f5]">توقّف</h2>
          <div className="w-40 h-px bg-gradient-to-r from-transparent via-[#cfd6e6] to-transparent mb-6" />
          <button className="menu-btn" onClick={() => game.setPaused(false)}>
            متابعة
          </button>
          <button
            className="menu-btn"
            onClick={() => {
              game.setPaused(false);
              game.setMap(true);
            }}
          >
            الخريطة
          </button>
          <button className="menu-btn" onClick={() => game.toggleMute()}>
            {ui.muted ? "تشغيل الصوت" : "كتم الصوت"}
          </button>
          <button
            className="menu-btn"
            onClick={() => {
              audio.setMood("title");
              onExit();
            }}
          >
            القائمة الرئيسية
          </button>
        </div>
      )}

      {/* الخريطة */}
      {game && ui.map && mapData && (
        <div className="absolute inset-0 bg-[#03050a]/95 z-20 flex flex-col fade-in" onClick={() => game.setMap(false)}>
          <div className="text-center pt-4 text-3xl text-[#e3e8f5] title-glow">الخريطة</div>
          <div className="flex-1 flex flex-col md:flex-row items-center justify-center gap-4 px-4 md:px-10 min-h-0">
            <div className="flex-1 min-w-0 flex items-center justify-center">
              <div className="w-full max-w-5xl border border-[#1c2336] rounded bg-[#05070e]">
                <MapView data={mapData} />
              </div>
            </div>
            <div className="flex md:flex-col gap-3 md:gap-4 flex-wrap justify-center md:w-48 text-lg text-[#c8d0e2]" dir="rtl">
              <div className="flex items-center gap-3">
                <LegendIcon kind="player" />
                <span>موقعك</span>
              </div>
              <div className="flex items-center gap-3">
                <LegendIcon kind="bench" />
                <span>مقعد الراحة</span>
              </div>
              <div className="flex items-center gap-3">
                <LegendIcon kind="station" />
                <span>محطة</span>
              </div>
              <div className="flex items-center gap-3">
                <LegendIcon kind="locked" />
                <span>منطقة مقفلة</span>
              </div>
              <div className="flex items-center gap-3">
                <LegendIcon kind="boss" />
                <span>رئيس</span>
              </div>
            </div>
          </div>
          <div className="flex justify-between items-end px-6 pb-4 text-[#7e8aa6]">
            <span className="text-sm">اضغط Tab أو M أو انقر للإغلاق</span>
            <span className="text-xl">عالمٌ أعمق مما يبدو</span>
          </div>
        </div>
      )}

      {/* النهاية */}
      {game && ui.ending && (
        <div className="absolute inset-0 bg-black/85 z-30 flex flex-col items-center justify-center text-center fade-in px-4">
          <p className="text-2xl md:text-3xl text-[#c5cde0] mb-2">بعض الأماكن لا تموت...</p>
          <p className="text-2xl md:text-3xl text-[#c5cde0] mb-8">بل تنتظر.</p>
          <h2 className="title-glow text-5xl md:text-7xl text-[#e6ebf7] mb-4">أصداء الفراغ</h2>
          <div className="w-64 h-px bg-gradient-to-r from-transparent via-[#cfd6e6] to-transparent mb-5" />
          <div className="flex gap-8 text-lg text-[#9aa6c0] mb-8">
            <span>الزمن: {fmt(stats.time)}</span>
            <span>السقطات: {stats.deaths}</span>
            <span>العملات: {stats.geo}</span>
          </div>
          <button className="menu-btn" onClick={() => game.dismissEnding()}>
            تابع الاستكشاف
          </button>
          <button
            className="menu-btn"
            onClick={() => {
              audio.setMood("title");
              onExit();
            }}
          >
            القائمة الرئيسية
          </button>
        </div>
      )}
    </div>
  );
}
