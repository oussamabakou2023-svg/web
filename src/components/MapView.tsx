import { useEffect, useRef } from "react";
import type { MapSnapshot } from "../game/engine";
import { TILE } from "../game/levels";

export type IconKind = "player" | "bench" | "station" | "locked" | "boss";

export function drawIcon(c: CanvasRenderingContext2D, kind: IconKind, x: number, y: number, r: number, color = "#e6eaf5") {
  c.save();
  c.translate(x, y);
  c.lineWidth = Math.max(1.4, r * 0.14);
  c.strokeStyle = color;
  c.fillStyle = color;
  if (kind === "boss") {
    c.fillStyle = "rgba(8,10,16,0.95)";
    c.fillRect(-r, -r, r * 2, r * 2);
    c.strokeRect(-r, -r, r * 2, r * 2);
  } else if (kind !== "player") {
    c.fillStyle = "rgba(8,10,16,0.95)";
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = color;
  }
  const k = r / 10;
  if (kind === "player" || kind === "boss") {
    const s = kind === "player" ? 1.15 : 0.85;
    c.scale(k * s, k * s);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-5, -4);
    c.quadraticCurveTo(-9, -12, -6, -17);
    c.quadraticCurveTo(-2, -12, -1, -5);
    c.moveTo(1, -5);
    c.quadraticCurveTo(2, -13, 6, -17);
    c.quadraticCurveTo(9, -11, 5, -4);
    c.fill();
    c.beginPath();
    c.ellipse(0, 1, 7.5, 7, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#07080e";
    c.beginPath();
    c.ellipse(-2.6, 1, 1.6, 2.8, 0, 0, Math.PI * 2);
    c.ellipse(2.6, 1, 1.6, 2.8, 0, 0, Math.PI * 2);
    c.fill();
  } else if (kind === "bench") {
    c.scale(k, k);
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-6, 1);
    c.lineTo(6, 1);
    c.moveTo(-5, 1);
    c.lineTo(-5, 5);
    c.moveTo(5, 1);
    c.lineTo(5, 5);
    c.moveTo(-6, 1);
    c.quadraticCurveTo(-7, -5, -3, -6);
    c.moveTo(6, 1);
    c.quadraticCurveTo(7, -5, 3, -6);
    c.stroke();
  } else if (kind === "station") {
    c.beginPath();
    c.arc(0, 0, r * 0.55, Math.PI, 0);
    c.fill();
    c.beginPath();
    c.arc(0, 0, r * 0.55, 0, Math.PI * 2);
    c.stroke();
  } else if (kind === "locked") {
    c.beginPath();
    c.moveTo(-r * 0.55, 0);
    c.lineTo(r * 0.55, 0);
    c.stroke();
    c.beginPath();
    c.arc(0, 0, r * 0.55, Math.PI, 0);
    c.stroke();
  }
  c.restore();
}

export function LegendIcon({ kind }: { kind: IconKind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    c.clearRect(0, 0, 40, 40);
    drawIcon(c, kind, 20, kind === "player" || kind === "boss" ? 22 : 20, 12);
  }, [kind]);
  return <canvas ref={ref} width={40} height={40} className="w-8 h-8" />;
}

export default function MapView({ data }: { data: MapSnapshot }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const c = cv.getContext("2d")!;
    const W = cv.width;
    const H = cv.height;
    c.clearRect(0, 0, W, H);

    const rooms = data.rooms;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    rooms.forEach((r) => {
      minX = Math.min(minX, r.map.mx);
      minY = Math.min(minY, r.map.my);
      maxX = Math.max(maxX, r.map.mx + r.w);
      maxY = Math.max(maxY, r.map.my + r.h);
    });
    const pad = 40;
    const sc = Math.min((W - pad * 2) / (maxX - minX + 6), (H - pad * 2) / (maxY - minY + 6));
    const ox = (W - (maxX - minX) * sc) / 2 - minX * sc;
    const oy = (H - (maxY - minY) * sc) / 2 - minY * sc;
    const P = (x: number, y: number): [number, number] => [ox + x * sc, oy + y * sc];
    const byId = Object.fromEntries(rooms.map((r) => [r.id, r]));
    const seen = new Set(data.visited);

    // الوصلات
    c.strokeStyle = "rgba(210,220,240,0.6)";
    c.lineWidth = 2;
    c.setLineDash([5, 4]);
    rooms.forEach((a) => {
      if (!a.right || !seen.has(a.id)) return;
      const b = byId[a.right];
      const ax = a.map.mx + a.w;
      const ay = a.map.my + a.floorY - 2;
      const bx = b.map.mx;
      const by = b.map.my + b.floorY - 2;
      const pts: [number, number][] = [[ax, ay]];
      if (bx >= ax) {
        pts.push([ax + 2, ay], [ax + 2, by], [bx, by]);
      } else {
        const midY = a.map.my + a.h + 3;
        pts.push([ax + 3, ay], [ax + 3, midY], [bx - 3, midY], [bx - 3, by], [bx, by]);
      }
      c.beginPath();
      pts.forEach((pt, i) => {
        const [x, y] = P(pt[0], pt[1]);
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      });
      c.stroke();
    });
    c.setLineDash([]);

    // الغرف
    rooms.forEach((r) => {
      if (!seen.has(r.id)) {
        // غرفة غير مستكشفة: ظل خافت
        const [x, y] = P(r.map.mx, r.map.my);
        c.strokeStyle = "rgba(120,130,155,0.25)";
        c.setLineDash([3, 5]);
        c.strokeRect(x, y, r.w * sc, r.h * sc);
        c.setLineDash([]);
        c.fillStyle = "rgba(160,170,195,0.35)";
        c.font = "22px Amiri, serif";
        c.textAlign = "center";
        c.fillText("؟", x + (r.w * sc) / 2, y + (r.h * sc) / 2 + 8);
        return;
      }
      const empty = (x: number, y: number) => {
        if (x < 0 || y < 0 || x >= r.w || y >= r.h) return false;
        const t = r.tiles[y * r.w + x];
        return t === TILE.EMPTY || t === TILE.ONEWAY || t === TILE.SPIKE || (t === TILE.GATE && data.bossDead);
      };
      c.fillStyle = r.id === data.current ? "rgba(210,222,245,0.2)" : "rgba(190,200,225,0.12)";
      for (let y = 0; y < r.h; y++)
        for (let x = 0; x < r.w; x++)
          if (empty(x, y)) {
            const [px, py] = P(r.map.mx + x, r.map.my + y);
            c.fillRect(px, py, sc + 0.6, sc + 0.6);
          }
      c.strokeStyle = "rgba(225,232,248,0.9)";
      c.lineWidth = 1.6;
      c.beginPath();
      for (let y = 0; y < r.h; y++)
        for (let x = 0; x < r.w; x++) {
          if (!empty(x, y)) continue;
          const [px, py] = P(r.map.mx + x, r.map.my + y);
          const t = r.tiles[y * r.w + x];
          if (!empty(x, y - 1)) {
            c.moveTo(px, py);
            c.lineTo(px + sc, py);
          }
          if (!empty(x, y + 1) && t !== TILE.SPIKE) {
            c.moveTo(px, py + sc);
            c.lineTo(px + sc, py + sc);
          }
          if (!empty(x - 1, y)) {
            c.moveTo(px, py);
            c.lineTo(px, py + sc);
          }
          if (!empty(x + 1, y)) {
            c.moveTo(px + sc, py);
            c.lineTo(px + sc, py + sc);
          }
        }
      c.stroke();
      // اسم الغرفة
      c.fillStyle = "rgba(200,210,232,0.55)";
      c.font = "15px Amiri, serif";
      c.textAlign = "center";
      c.direction = "rtl";
      const [nx, ny] = P(r.map.mx + r.w / 2, r.map.my - 0.8);
      c.fillText(r.name, nx, ny);

      // الأيقونات
      r.ents.forEach((e) => {
        if (e.t !== "bench" && e.t !== "station") return;
        const [ix, iy] = P(r.map.mx + e.x + 0.5, r.map.my + e.y - 3.5);
        drawIcon(c, e.t === "bench" ? "bench" : "station", ix, iy, 11);
      });
      if (r.ents.some((e) => e.t === "boss") && !data.bossDead) {
        const [ix, iy] = P(r.map.mx + r.w * 0.7, r.map.my + r.floorY - 4);
        drawIcon(c, "boss", ix, iy, 13);
      }
      if (r.id === "r4" && !data.bossDead) {
        const [ix, iy] = P(r.map.mx + r.w - 1, r.map.my + r.floorY - 3);
        drawIcon(c, "locked", ix, iy, 10);
      }
    });

    // الموقع
    const cur = byId[data.current];
    const pulse = 1 + Math.sin(performance.now() / 300) * 0.0;
    const [px, py] = P(cur.map.mx + data.px, cur.map.my + data.py);
    c.fillStyle = "rgba(255,255,255,0.15)";
    c.beginPath();
    c.arc(px, py, 20 * pulse, 0, Math.PI * 2);
    c.fill();
    drawIcon(c, "player", px, py + 4, 11);
  }, [data]);

  return <canvas ref={ref} width={1000} height={480} className="w-full h-auto" />;
}
