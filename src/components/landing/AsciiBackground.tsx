"use client";

import { useEffect, useRef } from "react";

const CW = 8;
const CH = 13;
const RAMP = " .:-=+*#%@";
const MONO = 'ui-monospace,"JetBrains Mono",Consolas,monospace';
const HS: ReadonlyArray<readonly [number, number]> = [
  [0.8, 0.3],
  [-1.2, -0.25],
  [2.4, 0.45],
];

export function AsciiBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const star = Array.from({ length: 90 }, () => [
      Math.random(),
      Math.random(),
      Math.random(),
    ]);

    let W = window.innerWidth;
    let H = window.innerHeight;
    let cols = Math.ceil(W / CW);
    let rows = Math.ceil(H / CH);
    let sy = window.scrollY;
    let rafId = 0;
    let last = 0;
    let st = -1;

    const M = { x: 0, y: 0, tx: 0, ty: 0 };
    const S = { x: 0.74, y: 0.5, r: 0.38, a: 1 };
    const tint = [0, 229, 160];

    function rs() {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv!.width = W * d;
      cv!.height = H * d;
      ctx!.setTransform(d, 0, 0, d, 0, 0);
      cols = Math.ceil(W / CW);
      rows = Math.ceil(H / CH);
      ctx!.font = `${CH - 3}px ${MONO}`;
      ctx!.textBaseline = "top";
    }

    function updateScrollState() {
      sy = window.scrollY;
      const story = document.getElementById("story");
      if (story) {
        const r = story.getBoundingClientRect();
        const p = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - H)));
        const s = p < 0.34 ? 0 : p < 0.67 ? 1 : 2;
        st = r.top <= 0 && r.bottom >= H ? s : -1;
      } else {
        st = -1;
      }
    }

    function draw(t: number) {
      const sc = Math.min(W, H);
      const hp = Math.min(sy / Math.max(1, H), 1);
      const ctaEl = document.getElementById("cta");
      const cr = ctaEl ? ctaEl.getBoundingClientRect() : null;
      const cp = cr ? Math.max(0, Math.min(1, 1 - cr.top / Math.max(1, H))) : 0;

      let tx = 0.74 + 0.14 * hp;
      let ty = 0.5 - 0.3 * hp;
      let tr = 0.38 - 0.17 * hp;
      let ta = 1 - 0.1 * hp;

      if (W < 900) {
        tx = 0.5;
        ty = 0.38 - 0.2 * hp;
        tr = 0.3 - 0.12 * hp;
        ta = 0.6;
      }
      if (cp > 0) {
        tx += (0.5 - tx) * cp;
        ty += (0.5 - ty) * cp;
        tr += (0.46 - tr) * cp;
        ta *= 1 - 0.6 * cp;
      }

      const k = rm ? 1 : 0.08;
      S.x += (tx - S.x) * k;
      S.y += (ty - S.y) * k;
      S.r += (tr - S.r) * k;
      S.a += (ta - S.a) * k;

      const tg =
        st === 1 ? [255, 176, 32] : st === 2 ? [255, 77, 79] : [0, 229, 160];
      for (let i = 0; i < 3; i++) {
        tint[i] += (tg[i] - tint[i]) * (rm ? 1 : 0.06);
      }

      const R = S.r * sc;
      const cx = S.x * W;
      const cy = S.y * H;
      const a = t * 0.00025 + M.x * 0.7;
      const tl = 0.38 + M.y * 0.35;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ct = Math.cos(tl);
      const sn = Math.sin(tl);

      let lx = M.x * 0.9 - 0.35;
      let ly = -M.y * 0.9 + 0.45;
      let lz = 0.8;
      const ll = Math.hypot(lx, ly, lz);
      lx /= ll;
      ly /= ll;
      lz /= ll;

      const scan = ((t * 0.0009) % 6.2832) - 3.1416;
      const L: string[] = [];
      for (let q = 0; q < 10; q++) {
        L.push(
          `rgba(${tint[0] | 0},${tint[1] | 0},${tint[2] | 0},${((0.1 + q * 0.1) * S.a).toFixed(2)})`
        );
      }

      ctx!.clearRect(0, 0, W, H);
      const m = new Map<number, [string, string]>();

      for (const s of star) {
        const i = (((s[0] * W - M.x * 18 * s[2] + W) % W) / CW) | 0;
        const j = ((s[1] * H) / CH) | 0;
        m.set(j * cols + i, [
          s[2] > 0.8 ? "+" : ".",
          `rgba(160,190,210,${(0.12 + s[2] * 0.22).toFixed(2)})`,
        ]);
      }

      const i0 = Math.max(0, ((cx - R * 1.5) / CW) | 0);
      const i1 = Math.min(cols, ((cx + R * 1.5) / CW + 1) | 0);
      const j0 = Math.max(0, ((cy - R) / CH) | 0);
      const j1 = Math.min(rows, ((cy + R) / CH + 1) | 0);

      for (let j = j0; j < j1; j++) {
        for (let i = i0; i < i1; i++) {
          const dx = ((i + 0.5) * CW - cx) / R;
          const dy = ((j + 0.5) * CH - cy) / R;
          const q = dx * dx + dy * dy;
          if (q >= 1) continue;
          const dz = Math.sqrt(1 - q);
          const ny = -dy;
          const lam = Math.max(0, dx * lx + ny * ly + dz * lz);
          const x1 = dx * ca - dz * sa;
          const z1 = dx * sa + dz * ca;
          const y2 = ny * ct - z1 * sn;
          const z2 = ny * sn + z1 * ct;
          const lon = Math.atan2(x1, z2);
          const lat = Math.asin(Math.max(-1, Math.min(1, y2)));
          let b = 0.08 + 0.72 * lam;
          if (Math.abs(Math.sin(lat * 12)) < 0.1 || Math.abs(Math.sin(lon * 6)) < 0.09) {
            b += 0.3;
          }
          let d = Math.abs(lon - scan);
          d = Math.min(d, 6.2832 - d);
          if (d < 0.22) b += 0.55 * (1 - d / 0.22);

          let ch = RAMP[Math.min(9, Math.max(0, (b * 9) | 0))];
          let col = L[Math.min(9, Math.max(0, (b * 9) | 0))];

          for (const h of HS) {
            const u = Math.sin(lon - h[0]) * Math.cos(lat);
            const v = lat - h[1];
            if (u * u + v * v < 0.012) {
              ch = "@";
              col = `rgba(255,77,79,${(0.7 + 0.3 * Math.sin(t * 0.008)).toFixed(2)})`;
            }
          }
          if (b > 0.07) m.set(j * cols + i, [ch, col]);
        }
      }

      for (let n = 0; n < 260; n++) {
        const th = (n / 260) * 6.2832 + t * 0.0004;
        const x = 1.42 * Math.cos(th);
        const z0 = 1.42 * Math.sin(th);
        const y = z0 * 0.43;
        const z = z0 * 0.9;
        const xr = x * 0.97 - y * 0.25;
        const yr = x * 0.25 + y * 0.97;
        if (z < 0 && xr * xr + yr * yr < 1) continue;
        const i = ((cx + xr * R) / CW) | 0;
        const j = ((cy - yr * R) / CH) | 0;
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
        m.set(j * cols + i, [z > 0 ? "o" : ".", L[z > 0 ? 8 : 4]]);
      }

      for (const [idx, v] of m) {
        ctx!.fillStyle = v[1];
        ctx!.fillText(v[0], (idx % cols) * CW, ((idx / cols) | 0) * CH);
      }
    }

    function loop(t: number) {
      rafId = window.requestAnimationFrame(loop);
      if (t - last < 33) return;
      last = t;
      M.x += (M.tx - M.x) * 0.06;
      M.y += (M.ty - M.y) * 0.06;
      draw(t);
    }

    const onResize = () => {
      rs();
      updateScrollState();
      if (rm) draw(1200);
    };

    const onPointerMove = (e: PointerEvent) => {
      M.tx = (e.clientX / Math.max(1, W)) * 2 - 1;
      M.ty = (e.clientY / Math.max(1, H)) * 2 - 1;
    };

    const onScroll = () => {
      updateScrollState();
      if (rm) draw(1200);
    };

    rs();
    updateScrollState();
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });

    if (rm) {
      draw(1200);
    } else {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return <canvas id="bg" ref={canvasRef} aria-hidden="true" />;
}
