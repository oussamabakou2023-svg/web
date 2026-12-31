import { useRef, useState, type PointerEvent } from "react";
import type { Input } from "../game/input";

const BUTTONS: [string, string, string][] = [
  ["fire", "🔥", "right-5 bottom-24 h-20 w-20 text-3xl"],
  ["aim", "🎯", "right-28 bottom-36"],
  ["jump", "⤒", "right-28 bottom-8"],
  ["crouch", "⤓", "right-44 bottom-8"],
  ["reload", "⟳", "right-44 bottom-24"],
  ["next", "🔁", "right-5 bottom-48"],
  ["grenade", "💣", "right-28 bottom-56"],
  ["use", "E", "right-44 bottom-44"],
  ["buy", "🛒", "right-3 top-24"],
  ["pause", "❚❚", "right-20 top-24"],
];

export default function Touch({ input }: { input: Input }) {
  const move = useRef<{ id: number; x: number; y: number } | null>(null);
  const look = useRef<{ id: number; x: number; y: number } | null>(null);
  const [stick, setStick] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (e.clientX < window.innerWidth * 0.4 && !move.current) {
      move.current = p;
      setStick({ x: p.x, y: p.y, dx: 0, dy: 0 });
    } else look.current = p;
  };
  const drag = (e: PointerEvent) => {
    const m = move.current;
    const l = look.current;
    if (m?.id === e.pointerId) {
      let dx = (e.clientX - m.x) / 50;
      let dy = (e.clientY - m.y) / 50;
      const len = Math.max(1, Math.hypot(dx, dy));
      dx /= len;
      dy /= len;
      input.touchMove.x = dx;
      input.touchMove.y = -dy;
      setStick({ x: m.x, y: m.y, dx: dx * 40, dy: dy * 40 });
    } else if (l?.id === e.pointerId) {
      input.addLook((e.clientX - l.x) * 2.4, (e.clientY - l.y) * 2.4);
      l.x = e.clientX;
      l.y = e.clientY;
    }
  };
  const up = (e: PointerEvent) => {
    if (move.current?.id === e.pointerId) {
      move.current = null;
      input.touchMove.x = input.touchMove.y = 0;
      setStick(null);
    }
    if (look.current?.id === e.pointerId) look.current = null;
  };

  return (
    <div className="absolute inset-0 touch-none select-none" dir="ltr">
      <div className="absolute inset-0 touch-none" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} />
      {stick && (
        <div className="pointer-events-none fixed h-28 w-28 rounded-full border-2 border-white/40" style={{ left: stick.x - 56, top: stick.y - 56 }}>
          <div className="absolute top-8 left-8 h-12 w-12 rounded-full bg-white/60" style={{ transform: `translate(${stick.dx}px, ${stick.dy}px)` }} />
        </div>
      )}
      {BUTTONS.map(([action, label, pos]) => (
        <button
          key={action}
          className={`absolute flex touch-none items-center justify-center rounded-full border border-white/40 bg-black/40 text-white active:bg-amber-400/70 ${pos.includes("h-20") ? "" : "h-13 w-13 text-xl"} ${pos}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            input.press(action);
          }}
          onPointerUp={() => input.release(action)}
          onPointerCancel={() => input.release(action)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
