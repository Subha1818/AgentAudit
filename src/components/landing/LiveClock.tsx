"use client";

import { useEffect, useState } from "react";

function sceneLabel(u: number): string {
  if (u < 0.9) return "Night watch";
  if (u < 1.9) return "Observe";
  if (u < 3.0) return "Detect";
  if (u < 4.0) return "Control";
  if (u < 5.4) return "Aurora";
  return "First light";
}

export function LiveClock() {
  const [timeStr, setTimeStr] = useState("");
  const [sceneName, setSceneName] = useState("Night watch");

  useEffect(() => {
    const updateClock = () => {
      setTimeStr(new Date().toISOString().slice(11, 19) + " UTC");
    };

    const updateScene = () => {
      const sy = window.scrollY;
      const vh = Math.max(window.innerHeight, 1);
      const els = Array.from(
        document.querySelectorAll<HTMLElement>("[data-scene]")
      );
      if (els.length === 0) return;

      const anchors: Array<{ scrollY: number; scene: number }> = [];
      for (const el of els) {
        const startVal = Number(el.dataset.scene);
        if (Number.isNaN(startVal)) continue;
        const elTop = el.getBoundingClientRect().top + sy;
        const top = Math.max(0, elTop - vh * 0.25);
        anchors.push({
          scrollY: el.dataset.scene === "0" ? 0 : top,
          scene: startVal,
        });
        if (el.dataset.sceneEnd !== undefined) {
          const endVal = Number(el.dataset.sceneEnd);
          if (!Number.isNaN(endVal)) {
            anchors.push({
              scrollY: Math.max(top + 1, elTop + el.offsetHeight - vh),
              scene: endVal,
            });
          }
        }
      }
      anchors.sort((a, b) => a.scrollY - b.scrollY);
      let u = 0;
      if (anchors.length > 0) {
        if (sy <= anchors[0].scrollY) u = anchors[0].scene;
        else if (sy >= anchors[anchors.length - 1].scrollY)
          u = anchors[anchors.length - 1].scene;
        else {
          for (let i = 0; i < anchors.length - 1; i++) {
            const a = anchors[i];
            const b = anchors[i + 1];
            if (sy >= a.scrollY && sy <= b.scrollY) {
              const t = (sy - a.scrollY) / Math.max(1, b.scrollY - a.scrollY);
              u = a.scene + (b.scene - a.scene) * t;
              break;
            }
          }
        }
      }
      setSceneName(sceneLabel(u));
    };

    updateClock();
    updateScene();
    const id = window.setInterval(updateClock, 1000);
    window.addEventListener("scroll", updateScene, { passive: true });
    return () => {
      window.clearInterval(id);
      window.removeEventListener("scroll", updateScene);
    };
  }, []);

  const isDev = process.env.NODE_ENV === "development";

  return (
    <div className={isDev ? "pill dev-offset" : "pill"} aria-hidden="true">
      <i />
      <span suppressHydrationWarning>
        {timeStr ? `${sceneName} · ${timeStr}` : "Night watch"}
      </span>
    </div>
  );
}
