import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE_URL = process.env.AUDIT_URL || "http://127.0.0.1:3102";
const OUT_DIR = path.join(process.cwd(), "docs", "references", "aria", "audit");
fs.mkdirSync(OUT_DIR, { recursive: true });

function srgbToLinear(c) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relLuminance(r, g, b) {
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  );
}

function parseRgb(cssColor) {
  const m = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return [244, 241, 234];
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

async function analyzeShaderPalette(page, pngBuffer, label) {
  const b64 = pngBuffer.toString("base64");
  const stats = await page.evaluate(async (b64Str) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64Str;
    await new Promise((r) => (img.onload = r));
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);

    const data = ctx.getImageData(0, 0, img.width, img.height).data;
    const s = (c) => {
      const x = c / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    };

    let sumHueSin = 0;
    let sumHueCos = 0;
    let sumSat = 0;
    let sumLum = 0;
    let n = 0;

    for (let i = 0; i < data.length; i += 32) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const d = max - min;
      const l = (max + min) / 2;
      const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      let hue = 0;
      if (d !== 0) {
        if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        else if (max === g) hue = ((b - r) / d + 2) * 60;
        else hue = ((r - g) / d + 4) * 60;
      }
      const rad = (hue * Math.PI) / 180;
      sumHueSin += Math.sin(rad);
      sumHueCos += Math.cos(rad);
      sumSat += sat;
      sumLum += 0.2126 * s(data[i]) + 0.7152 * s(data[i + 1]) + 0.0722 * s(data[i + 2]);
      n++;
    }

    let avgHue = (Math.atan2(sumHueSin / n, sumHueCos / n) * 180) / Math.PI;
    if (avgHue < 0) avgHue += 360;
    return {
      avgHue,
      meanSatPct: (sumSat / n) * 100,
      meanLumPct: (sumLum / n) * 100,
    };
  }, b64);

  if (stats.avgHue < 200 || stats.avgHue > 252) {
    throw new Error(
      `Palette hue failure at ${label}: avgHue=${stats.avgHue.toFixed(1)}° (expected 200-252°)`
    );
  }
  if (stats.meanSatPct < 30) {
    throw new Error(
      `Palette saturation failure at ${label}: meanSat=${stats.meanSatPct.toFixed(1)}% (expected >=30%)`
    );
  }
  if (stats.meanLumPct < 4 || stats.meanLumPct > 14) {
    throw new Error(
      `Palette luminance failure at ${label}: meanLum=${stats.meanLumPct.toFixed(1)}% (expected 4-14%)`
    );
  }
  return stats;
}

async function runViewportAudit(browser, width, height, label, isDesktop) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on("console", (msg) => {
    const text = msg.text();
    if (
      msg.type() === "error" ||
      /hydrat|did not match|warning:/i.test(text)
    ) {
      consoleErrors.push(`[${msg.type()}] ${text}`);
    }
  });
  page.on("pageerror", (err) => {
    consoleErrors.push(`[pageerror] ${err.message}`);
  });

  if (isDesktop) {
    // Capture hero boot timeline at 0, 300, 700, 1100, 1500 ms
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("h1.hero-wordmark");
    await page.screenshot({ path: path.join(OUT_DIR, "hero_boot_0ms.png") });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, "hero_boot_300ms.png") });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, "hero_boot_700ms.png") });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, "hero_boot_1100ms.png") });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, "hero_boot_1500ms.png") });
    await page.waitForTimeout(650);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
  } else {
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2150);
    await page.screenshot({ path: path.join(OUT_DIR, "hero_390x844.png") });
  }

  // Font assertions
  const fonts = await page.evaluate(() => {
    const h1 = document.querySelector("h1");
    const h2 = document.querySelector("h2");
    return {
      bodyFont: getComputedStyle(document.body).fontFamily,
      h1Font: h1 ? getComputedStyle(h1).fontFamily : "",
      h2Font: h2 ? getComputedStyle(h2).fontFamily : "",
    };
  });

  if (!fonts.h1Font.replace(/['"]/g, "").startsWith("Inter Tight")) {
    throw new Error(`h1 font-family "${fonts.h1Font}" does not start with Inter Tight`);
  }
  if (!fonts.h2Font.replace(/['"]/g, "").startsWith("Inter Tight")) {
    throw new Error(`h2 font-family "${fonts.h2Font}" does not start with Inter Tight`);
  }
  if (!fonts.bodyFont.replace(/['"]/g, "").startsWith("Hanken Grotesk")) {
    throw new Error(`body font-family "${fonts.bodyFont}" does not start with Hanken Grotesk`);
  }

  // Hero assertions (only wordmark, subline, 1 button)
  const heroCheck = await page.evaluate(() => {
    const hero = document.querySelector("header.hero");
    const h1 = hero?.querySelector("h1");
    const sub = hero?.querySelector(".hero-sub");
    const buttons = hero?.querySelectorAll("a.btn, button.btn").length ?? 0;
    return {
      h1Text: h1?.textContent?.trim() || h1?.getAttribute("aria-label") || "",
      subText: sub?.textContent?.trim() || "",
      buttons,
    };
  });
  if (heroCheck.h1Text !== "AgentAudit") {
    throw new Error(`Hero h1 aria-label "${heroCheck.h1Text}" != "AgentAudit"`);
  }
  if (heroCheck.buttons !== 1) {
    throw new Error(`Hero expected 1 button, got ${heroCheck.buttons}`);
  }

  // Structure assertions
  const structCheck = await page.evaluate(() => {
    const sections = document.querySelectorAll("main section, header.hero, footer").length;
    const hasFaq = Boolean(document.querySelector("#faq"));
    const hasFooter = Boolean(document.querySelector("footer"));
    const oldBento = document.querySelectorAll(".bento, .bx").length;
    const overflowX = document.documentElement.scrollWidth > window.innerWidth;
    return { sections, hasFaq, hasFooter, oldBento, overflowX };
  });
  if (!structCheck.hasFaq) throw new Error("Missing #faq section");
  if (!structCheck.hasFooter) throw new Error("Missing footer");
  if (structCheck.sections < 9) {
    throw new Error(`Expected >= 9 sections, got ${structCheck.sections}`);
  }
  if (structCheck.oldBento > 0) {
    throw new Error(`Found ${structCheck.oldBento} old bento elements`);
  }
  if (structCheck.overflowX) {
    throw new Error(`Horizontal overflow detected at ${width}x${height}`);
  }

  // Navbar assertions: scrollY 0 (>=90% width) and scrollY 300 (<=720px and centered)
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(
    () => {
      const nav = document.querySelector("nav");
      return nav && !nav.classList.contains("squeezed") && nav.getBoundingClientRect().width >= window.innerWidth * 0.9;
    },
    null,
    { timeout: 3000 }
  );
  const navAt0 = await page.evaluate(() => {
    const r = document.querySelector("nav").getBoundingClientRect();
    return { width: r.width, vw: window.innerWidth, squeezed: document.querySelector("nav").classList.contains("squeezed") };
  });
  if (navAt0.width < navAt0.vw * 0.9 || navAt0.squeezed) {
    throw new Error(`Nav at scrollY=0 invalid at ${label}: width=${navAt0.width}/${navAt0.vw}, squeezed=${navAt0.squeezed}`);
  }
  if (isDesktop) {
    await page.screenshot({ path: path.join(OUT_DIR, "nav_scroll_0.png") });
  }

  await page.evaluate(() => {
    window.scrollTo({ top: 300, behavior: "instant" });
    window.dispatchEvent(new Event("scroll"));
  });
  await page.waitForFunction(
    () => {
      const nav = document.querySelector("nav");
      return nav && nav.classList.contains("squeezed") && nav.getBoundingClientRect().width <= 720;
    },
    null,
    { timeout: 6000 }
  );
  const navAt300 = await page.evaluate(() => {
    const nav = document.querySelector("nav");
    const r = nav.getBoundingClientRect();
    const centerDelta = Math.abs((r.left + r.right) / 2 - window.innerWidth / 2);
    return { width: r.width, centerDelta, squeezed: nav.classList.contains("squeezed") };
  });
  if (navAt300.width > 720 || navAt300.centerDelta > 4 || !navAt300.squeezed) {
    throw new Error(`Nav at scrollY=300 invalid at ${label}: ${JSON.stringify(navAt300)}`);
  }
  if (isDesktop) {
    await page.screenshot({ path: path.join(OUT_DIR, "nav_scroll_300.png") });
  }

  // Scroll stops for every section + 3 tour chapters
  const stops = await page.evaluate(() => {
    const vh = window.innerHeight;
    const docTop = (el) =>
      el ? Math.max(0, el.getBoundingClientRect().top + window.scrollY) : 0;
    const story = document.getElementById("story");
    const storyTop = docTop(story);
    const storySpan = story ? Math.max(1, story.offsetHeight - vh) : 1;

    return [
      { name: "hero", top: 0, checkBlue: true },
      { name: "section_02_statement", top: docTop(document.querySelector(".statement")), checkBlue: true },
      { name: "tour_01_observe", top: storyTop + 0.02 * storySpan, checkBlue: true },
      { name: "tour_02_detect", top: storyTop + 0.36 * storySpan + 4, checkBlue: true },
      { name: "tour_03_control", top: storyTop + 0.85 * storySpan + 4, checkBlue: true },
      { name: "section_04_connect", top: docTop(document.querySelector('[data-scene="3.9"]')), checkBlue: true },
      { name: "section_06_trust", top: docTop(document.querySelector('[data-scene="4.5"]')), checkBlue: false },
      { name: "section_07_roadmap", top: docTop(document.querySelector('[data-scene="4.8"]')), checkBlue: false },
      { name: "section_08_closing", top: docTop(document.querySelector("#cta")), checkBlue: false },
      { name: "section_09_faq", top: docTop(document.querySelector("#faq")), checkBlue: false },
      { name: "section_10_footer", top: docTop(document.querySelector("footer")), checkBlue: false },
    ];
  });

  const contrastFailures = [];
  const paletteStats = [];

  for (const s of stops) {
    await page.evaluate((y) => {
      window.scrollTo({ top: Math.max(0, y), behavior: "instant" });
      window.dispatchEvent(new Event("scroll"));
    }, s.top);
    await page.waitForTimeout(750);

    const png = await page.screenshot({ type: "png" });
    if (isDesktop) {
      fs.writeFileSync(path.join(OUT_DIR, `${s.name}.png`), png);

      if (s.checkBlue) {
        await page.evaluate(() => {
          const st = document.createElement("style");
          st.id = "audit-hide-ui";
          st.textContent = "header, main, footer, nav, .pill, .skip { visibility: hidden !important; }";
          document.head.appendChild(st);
        });
        await page.waitForTimeout(50);
        const bgOnly = await page.screenshot({ type: "png" });
        await page.evaluate(() => document.getElementById("audit-hide-ui")?.remove());
        const pStats = await analyzeShaderPalette(page, bgOnly, s.name);
        paletteStats.push(
          `${s.name}(h=${pStats.avgHue.toFixed(0)}°,s=${pStats.meanSatPct.toFixed(0)}%,l=${pStats.meanLumPct.toFixed(1)}%)`
        );
      }
    }

    const textEls = await page.evaluate(() => {
      const candidates = Array.from(
        document.querySelectorAll(
          ".landing-root h1, .landing-root h2, .landing-root h3, .landing-root p, .landing-root li, .landing-root a.btn, .landing-root button.btn, .landing-root .faq-q"
        )
      );
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const isVisiblyShown = (el) => {
        let cur = el;
        while (cur && cur !== document.body) {
          const cst = getComputedStyle(cur);
          if (cst.opacity === "0" || cst.visibility === "hidden" || cst.display === "none") {
            return false;
          }
          cur = cur.parentElement;
        }
        return true;
      };
      return candidates
        .map((el) => {
          let r = el.getBoundingClientRect();
          if (!el.matches(".faq-q")) {
            const range = document.createRange();
            range.selectNodeContents(el);
            const rr = range.getBoundingClientRect();
            if (rr.width > 2 && rr.height > 2) r = rr;
          }
          const st = getComputedStyle(el);
          if (
            r.width <= 2 ||
            r.height <= 2 ||
            r.bottom <= 74 ||
            r.top >= vh - 20 ||
            r.right <= 0 ||
            r.left >= vw ||
            !isVisiblyShown(el)
          ) {
            return null;
          }
          if (st.color === "rgba(0, 0, 0, 0)") return null;
          const y0 = Math.max(74, Math.floor(r.top));
          const y1 = Math.min(vh - 20, Math.ceil(r.bottom));
          if (y1 - y0 <= 2) return null;
          return {
            text: (el.textContent || "").trim().slice(0, 40),
            color: st.color,
            fontSize: parseFloat(st.fontSize),
            fontWeight: parseInt(st.fontWeight, 10) || 400,
            rect: {
              x: Math.max(0, Math.floor(r.left)),
              y: y0,
              w: Math.min(vw - Math.max(0, Math.floor(r.left)), Math.ceil(r.width)),
              h: y1 - y0,
            },
          };
        })
        .filter(Boolean);
    });

    if (textEls.length > 0) {
      await page.evaluate(() => {
        const style = document.createElement("style");
        style.id = "audit-hide-text";
        style.textContent =
          ".landing-root * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }";
        document.head.appendChild(style);
      });
      await page.waitForTimeout(60);
      const bgPng = await page.screenshot({ type: "png" });
      await page.evaluate(() => {
        document.getElementById("audit-hide-text")?.remove();
      });

      const b64 = bgPng.toString("base64");
      const results = await page.evaluate(
        async ({ b64, textEls }) => {
          const img = new Image();
          img.src = "data:image/png;base64," + b64;
          await new Promise((r) => (img.onload = r));
          const cv = document.createElement("canvas");
          cv.width = img.width;
          cv.height = img.height;
          const ctx = cv.getContext("2d");
          ctx.drawImage(img, 0, 0);

          return textEls.map((el) => {
            if (el.rect.w <= 0 || el.rect.h <= 0) return { el, p95: 0 };
            const data = ctx.getImageData(
              el.rect.x,
              el.rect.y,
              el.rect.w,
              el.rect.h
            ).data;
            const lums = [];
            for (let i = 0; i < data.length; i += 16) {
              const s = (c) => {
                const x = c / 255;
                return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
              };
              lums.push(
                0.2126 * s(data[i]) +
                  0.7152 * s(data[i + 1]) +
                  0.0722 * s(data[i + 2])
              );
            }
            lums.sort((a, b) => a - b);
            const p95 = lums[Math.min(lums.length - 1, Math.floor(lums.length * 0.95))] || 0;
            return { el, p95 };
          });
        },
        { b64, textEls }
      );

      for (const { el, p95 } of results) {
        const [r, g, b] = parseRgb(el.color);
        const textLum = relLuminance(r, g, b);
        const lighter = Math.max(textLum, p95);
        const darker = Math.min(textLum, p95);
        const ratio = (lighter + 0.05) / (darker + 0.05);
        const isLarge =
          el.fontSize >= 24 || (el.fontSize >= 18.67 && el.fontWeight >= 700);
        const minRatio = isLarge ? 3.0 : 4.5;
        if (ratio < minRatio) {
          contrastFailures.push(
            `[${label} sec=${s.name}] "${el.text}" ratio=${ratio.toFixed(2)} < ${minRatio} (bg95=${p95.toFixed(3)}, fg=${el.color})`
          );
        }
      }
    }
  }

  await context.close();

  if (consoleErrors.length > 0) {
    throw new Error(`Console/hydration errors at ${label}:\n${consoleErrors.join("\n")}`);
  }
  if (contrastFailures.length > 0) {
    throw new Error(`WCAG contrast failures at ${label}:\n${contrastFailures.join("\n")}`);
  }

  console.log(
    `PASS ${label}: fonts=(${fonts.h1Font.split(",")[0]}, ${fonts.bodyFont.split(",")[0]}), nav0=${Math.round(navAt0.width)}px, nav300=${Math.round(navAt300.width)}px, sections=${structCheck.sections}, contrast=OK, consoleErrors=0`
  );
  if (paletteStats.length > 0) {
    console.log(`Night-blue palette (hue 200-252°, sat>=30%, lum 4-14%): ${paletteStats.join(", ")}`);
  }
}

async function save4xCrop(page, srcPath, outPath, sx, sy, sw, sh) {
  if (!fs.existsSync(srcPath)) return;
  const dataUrl = `data:image/${srcPath.endsWith(".jpg") ? "jpeg" : "png"};base64,${fs.readFileSync(srcPath).toString("base64")}`;
  const outB64 = await page.evaluate(
    async ({ dataUrl, sx, sy, sw, sh }) => {
      const img = new Image();
      img.src = dataUrl;
      await new Promise((r) => (img.onload = r));
      const c = document.createElement("canvas");
      c.width = sw * 4;
      c.height = sh * 4;
      const ctx = c.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw * 4, sh * 4);
      return c.toDataURL("image/png").split(",")[1];
    },
    { dataUrl, sx, sy, sw, sh }
  );
  fs.writeFileSync(outPath, Buffer.from(outB64, "base64"));
}

async function captureLabAndCrops(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const scenes = [0, 1.5, 2.5, 3.5, 4.2, 4.8, 5.3, 5.8, 6];
  for (const u of scenes) {
    await page.goto(`${BASE_URL}/?scene=${u}`, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      const st = document.createElement("style");
      st.textContent = "header, main, footer, nav, .pill, .skip { visibility: hidden !important; }";
      document.head.appendChild(st);
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT_DIR, `scene_u${u}.png`) });
  }

  const ariaNightRef =
    "C:/Users/subha/.gemini/antigravity/brain/a0a07b73-d77b-4760-9d58-0546dcecd3ff/.user_uploaded/media_1797062761266_83b797c2.jpg";
  await save4xCrop(page, ariaNightRef, path.join(OUT_DIR, "crop_aria_night.png"), 120, 80, 120, 120);
  await save4xCrop(page, path.join(OUT_DIR, "scene_u0.png"), path.join(OUT_DIR, "crop_hero_sky.png"), 180, 140, 120, 120);
  await save4xCrop(page, path.join(OUT_DIR, "scene_u0.png"), path.join(OUT_DIR, "crop_cloud_edge.png"), 420, 260, 120, 120);
  await save4xCrop(page, path.join(OUT_DIR, "scene_u0.png"), path.join(OUT_DIR, "crop_moon_halo.png"), 1000, 84, 120, 120);
  await save4xCrop(page, path.join(OUT_DIR, "scene_u3.5.png"), path.join(OUT_DIR, "crop_beam.png"), 1020, 530, 160, 120);
  await save4xCrop(page, path.join(OUT_DIR, "scene_u5.8.png"), path.join(OUT_DIR, "crop_horizon_u5.8.png"), 500, 620, 160, 120);

  await ctx.close();
}

async function main() {
  const systemChrome =
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(systemChrome) ? systemChrome : undefined,
    args: [
      "--no-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
    ],
  });

  try {
    await runViewportAudit(browser, 1440, 900, "1440x900", true);
    await runViewportAudit(browser, 390, 844, "390x844", false);
    await captureLabAndCrops(browser);
  } finally {
    await browser.close();
  }

  const lhPath = path.join(OUT_DIR, "lighthouse.json");
  execSync(
    `npx --yes lighthouse ${BASE_URL} --chrome-flags="--headless=new --no-sandbox" --output=json --output-path="${lhPath}" --quiet`,
    { stdio: "inherit" }
  );
  const report = JSON.parse(fs.readFileSync(lhPath, "utf8"));
  const perf = Math.round((report.categories.performance.score || 0) * 100);
  const a11y = Math.round((report.categories.accessibility.score || 0) * 100);
  const bp = Math.round((report.categories["best-practices"].score || 0) * 100);
  const seo = Math.round((report.categories.seo.score || 0) * 100);
  console.log(`Lighthouse: performance=${perf}, accessibility=${a11y}, best-practices=${bp}, seo=${seo}`);

  if (a11y < 95) {
    throw new Error(`Lighthouse accessibility ${a11y} < 95`);
  }
}

main().catch((err) => {
  console.error("AUDIT FAILED:", err);
  process.exit(1);
});
