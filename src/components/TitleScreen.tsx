import { useEffect, useState } from "react";
import bgCity from "../assets/bg_city.jpg";
import { audio } from "../game/audio";

function Knight() {
  return (
    <svg viewBox="-20 -66 40 70" className="knight-bob" width="86" height="150">
      <path
        d="M-8 -18 Q-12 -8 -13 2 L-5 0 L0 -3 L5 0 L11 2 Q10 -8 8 -18 Z"
        fill="#0b0d18"
        stroke="#3a4262"
        strokeWidth="1.2"
      />
      <path d="M-8 -32 Q-14 -44 -11 -56 Q-4 -46 -2 -33 Z" fill="#f2f4f9" stroke="#1a1e30" strokeWidth="1" />
      <path d="M2 -33 Q4 -46 10 -58 Q14 -44 10 -31 Z" fill="#f2f4f9" stroke="#1a1e30" strokeWidth="1" />
      <ellipse cx="1" cy="-25" rx="12" ry="10.5" fill="#f7f8fc" stroke="#1a1e30" strokeWidth="1.2" />
      <ellipse cx="-3" cy="-25" rx="3" ry="4.6" fill="#05060c" />
      <ellipse cx="7" cy="-25" rx="3" ry="4.6" fill="#05060c" />
    </svg>
  );
}

export default function TitleScreen({ onStart }: { onStart: () => void }) {
  const [showControls, setShowControls] = useState(false);

  useEffect(() => {
    const unlock = () => {
      audio.init();
      audio.setMood("title");
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const controls: [string, string][] = [
    ["الحركة", "A / D  أو  ← →"],
    ["القفز (اضغط مطوّلًا لقفزة أعلى)", "Space  أو  Z"],
    ["الضرب  (↑ للأعلى · ↓ في الهواء للأسفل)", "X  أو  J"],
    ["الاندفاع", "Shift  أو  C"],
    ["الشفاء بالروح (اضغط مطوّلًا)", "F"],
    ["التفاعل / الجلوس على المقعد", "E  أو  ↑"],
    ["الخريطة", "Tab  أو  M"],
    ["إيقاف مؤقت", "Esc"],
    ["كتم الصوت", "N"],
  ];

  return (
    <div className="relative w-full h-full overflow-hidden bg-black">
      <img
        src={bgCity}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-90 fade-in"
        style={{ animation: "fadeIn 2.4s ease both, drift 40s ease-in-out infinite alternate" }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/10 to-black/50" />
      <div className="absolute inset-0 bg-gradient-to-l from-black/70 via-transparent to-black/40" />
      <div className="absolute bottom-0 left-0 right-0 h-[14%] bg-black/90" />
      <div className="absolute bottom-[12%] left-[10%] fade-in" style={{ animationDelay: "1s" }}>
        <Knight />
      </div>

      <div className="absolute top-1/2 -translate-y-1/2 right-[6%] md:right-[9%] text-center fade-in" style={{ animationDelay: "0.6s" }}>
        <h1 className="title-glow text-6xl md:text-8xl font-bold text-[#dde3f0] leading-tight">أصداء الفراغ</h1>
        <div className="mx-auto mt-2 flex items-center justify-center gap-3 text-[#cfd6e6]">
          <span className="h-px w-24 md:w-40 bg-gradient-to-l from-[#cfd6e6] to-transparent" />
          <span className="text-xl">◆</span>
          <span className="h-px w-24 md:w-40 bg-gradient-to-r from-[#cfd6e6] to-transparent" />
        </div>
        <p className="mt-3 text-lg md:text-2xl text-[#aab4c8]">رحلة في عالمٍ صامتٍ لا يُنسى</p>

        <div className="mt-10 flex flex-col items-center gap-1">
          <button className="menu-btn" onClick={onStart}>
            ابدأ الرحلة
          </button>
          <button className="menu-btn" onClick={() => setShowControls((v) => !v)}>
            الأزرار
          </button>
        </div>
      </div>

      <div className="absolute bottom-[3%] left-0 right-0 text-center text-[#6f7a92] text-sm md:text-base">
        عالمٌ أعمق مما يبدو
      </div>

      {showControls && (
        <div
          className="absolute inset-0 bg-black/80 flex items-center justify-center p-4 z-20"
          onClick={() => setShowControls(false)}
        >
          <div className="max-w-xl w-full border border-[#39415a] bg-[#05070d]/95 rounded-lg p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-3xl text-center mb-4 text-[#e3e8f5]">أزرار التحكّم</h2>
            <ul className="space-y-2">
              {controls.map(([a, b]) => (
                <li key={a} className="flex items-center justify-between gap-4 border-b border-[#1a2030] pb-1">
                  <span className="text-[#c5cde0] text-lg">{a}</span>
                  <span dir="ltr" className="text-[#8ea0d0] font-mono text-sm whitespace-nowrap">
                    {b}
                  </span>
                </li>
              ))}
            </ul>
            <div className="text-center mt-5">
              <button className="menu-btn" onClick={() => setShowControls(false)}>
                رجوع
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
