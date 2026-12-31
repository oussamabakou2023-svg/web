import type { RefObject } from "react";
import type { Snapshot } from "../game/game";

export function Scoreboard({ s }: { s: Snapshot }) {
  return (
    <div className="grid w-full max-w-xl gap-3 sm:grid-cols-2">
      {([0, 1] as const).map((team) => (
        <table key={team} className="w-full self-start rounded-lg bg-black/60 text-sm">
          <thead>
            <tr className={team === 0 ? "text-teal-300" : "text-red-400"}>
              <th className="p-1 text-right">{team === 0 ? "فريقك" : "العدو"} ({s.score[team]})</th>
              <th className="p-1">قتل</th>
              <th className="p-1">موت</th>
            </tr>
          </thead>
          <tbody>
            {s.board.filter((p) => p.team === team).map((p, i) => (
              <tr key={i} className={`${p.alive ? "" : "opacity-50"} ${p.you ? "text-amber-300" : ""}`}>
                <td className="p-1">{p.name}</td>
                <td className="p-1 text-center">{p.kills}</td>
                <td className="p-1 text-center">{p.deaths}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

export default function Hud({ s, radar, showBoard, touch }: { s: Snapshot | null; radar: RefObject<HTMLCanvasElement | null>; showBoard: boolean; touch: boolean }) {
  const time = s ? `${Math.floor(s.timer / 60)}:${String(Math.floor(s.timer % 60)).padStart(2, "0")}` : "";
  const gap = s ? 4 + s.spread * 500 : 6;
  return (
    <div className="pointer-events-none absolute inset-0 text-white [text-shadow:0_1px_3px_#000]">
      <canvas ref={radar} width={180} height={180} className={`absolute top-2 left-2 ${touch ? "h-24 w-24" : "h-28 w-28 sm:h-44 sm:w-44"}`} />
      {s && (
        <>
          {s.scoped ? (
            <div className="absolute inset-0" style={{ background: "radial-gradient(circle at center, transparent 0 34vmin, #000 34.5vmin)" }}>
              <div className="absolute top-1/2 h-px w-full bg-black" />
              <div className="absolute left-1/2 h-full w-px bg-black" />
            </div>
          ) : (
            !s.dead && (
              <div className="absolute top-1/2 left-1/2" dir="ltr">
                {[0, 90, 180, 270].map((a) => (
                  <span key={a} className="absolute h-0.5 w-2 bg-lime-300" style={{ transform: `translate(-50%,-50%) rotate(${a}deg) translateX(${gap + 4}px)` }} />
                ))}
              </div>
            )
          )}
          {s.hitMarker > 0 && <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-2xl font-black ${s.hitHead ? "text-red-500" : ""}`}>✕</div>}
          {s.damageAlpha > 0 && (
            <div className="absolute top-1/2 left-1/2" style={{ transform: `rotate(${-s.damageDir}rad)`, opacity: s.damageAlpha }}>
              <div className="absolute -top-28 -left-8 h-3 w-16 rounded-full bg-red-600" />
            </div>
          )}
          <div className="absolute top-2 left-1/2 -translate-x-1/2 rounded-lg bg-black/50 px-3 py-1 text-center font-bold">
            {s.mode === "survival" ? (
              <span>الموجة {s.wave} • الأعداء {s.alive[1]}</span>
            ) : (
              <span><span className="text-teal-300">{s.score[0]}</span> — {time} — <span className="text-red-400">{s.score[1]}</span></span>
            )}
            {s.mode === "bomb" && <div className="text-xs">{s.alive[0]} ضد {s.alive[1]}{s.bomb === "planted" ? " • 💣" : ""}</div>}
          </div>
          <div className={`absolute right-2 space-y-1 text-xs ${touch ? "top-16" : "top-2"}`}>
            {s.feed.map((f) => (
              <div key={f.id} className="rounded bg-black/50 px-2 py-0.5">
                <b className={f.killerTeam === 0 ? "text-teal-300" : "text-red-400"}>{f.killer}</b> [{f.weapon}{f.head ? " 🎯" : ""}] {f.victim}
              </div>
            ))}
          </div>
          {s.message && (
            <div className="absolute inset-x-0 top-1/4 text-center">
              <div className="text-3xl font-black text-amber-300">{s.message}</div>
              <div className="text-sm">{s.sub}</div>
            </div>
          )}
          {s.prompt && (
            <div className="absolute inset-x-0 bottom-1/3 text-center text-sm font-bold">
              {s.prompt}
              {s.progress > 0 && <div className="mx-auto mt-1 h-2 w-48 bg-black/60"><div className="h-full bg-amber-400" style={{ width: `${Math.min(100, s.progress * 100)}%` }} /></div>}
            </div>
          )}
          {s.dead && <div className="absolute inset-x-0 bottom-1/4 text-center font-bold">تم القضاء عليك {s.spectating && `• تشاهد ${s.spectating}`}</div>}
          <div className={`absolute flex gap-4 text-2xl font-black ${touch ? "top-28 left-2 text-base" : "bottom-3 left-4"}`}>
            <span className={s.hp < 30 ? "text-red-400" : ""}>✚ {s.hp}</span>
            <span>🛡 {s.armor}</span>
            <span className="text-lime-300" dir="ltr">${s.money}</span>
          </div>
          <div className={`absolute text-left ${touch ? "bottom-1 left-1/2 -translate-x-1/2 text-center" : "right-4 bottom-3"}`}>
            <div className="text-sm">{s.weaponName}{s.reloading > 0 ? " • تلقيم…" : ""}</div>
            <div className="text-3xl font-black" dir="ltr">{s.weapon === "knife" ? "—" : s.weapon === "grenade" ? s.grenades : `${s.mag} / ${s.reserve}`}</div>
            {!touch && <div className="flex gap-1 text-xs opacity-80">{s.owned.map((o) => <span key={o.id} className={`rounded px-1 ${o.id === s.weapon ? "bg-amber-400 text-black" : "bg-black/50"}`}>{o.slot} {o.name}</span>)}</div>}
          </div>
          {!touch && !s.usingPad && !s.locked && !s.dead && <div className="absolute inset-x-0 top-2/3 text-center font-bold">انقر على الشاشة للتحكم بالفأرة</div>}
          <div className="absolute bottom-1 left-1 text-[10px] opacity-50" dir="ltr">{s.fps} FPS</div>
          {showBoard && <div className="absolute inset-0 flex items-center justify-center bg-black/40 p-3"><Scoreboard s={s} /></div>}
        </>
      )}
    </div>
  );
}
