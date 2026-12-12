"use client";

import { useEffect, useState } from "react";

export function LiveClock() {
  const [text, setText] = useState("monitoring");

  useEffect(() => {
    const tick = () => {
      setText(`monitoring ${new Date().toISOString().slice(11, 19)} UTC`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="pill" aria-hidden="true">
      <i />
      <span id="ck" suppressHydrationWarning>
        {text}
      </span>
    </div>
  );
}
