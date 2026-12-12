import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE_URL = process.env.AUDIT_URL || "http://localhost:3100";
const OUT_DIR = path.join(process.cwd(), "docs", "references", "aria", "audit");
fs.mkdirSync(OUT_DIR, { recursive: true });

function srgbToLinear(c) {
  const s = c / 255;
  return s <= 0.03928 ? xLin(s) : Math.pow((s + 0.055) / 1.055, 2.4);
}
function xLin(s) {
  return s / 12.92;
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
  if (!m) return [243, 238, 230];
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

async function checkDarkPixelRatio(page, pngBuffer, label) {
  const b64 = pngBuffer.toString("base64");
  const ratio = await page.evaluate(async (b64Str) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64Str;
    await new Promise((r) => (img.onload = r));
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);

    const mx = Math.floor(img.width * 0.12);
    const my = Math.floor(img.height * 0.12);
    const w = img.width - mx * 2;
    const h = img.height - my * 2;
    const data = ctx.getImageData(mx, my, w, h).data;
    const s = (c) => {
      const x = c / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    };
    let dark = 0;
    let total = 0;
    for (let i = 0; i < data.length; i += 16) {
      const lum =
        0.2126 * s(data[i]) + 0.7152 * s(data[i + 1]) + 0.0722 * s(data[i + 2]);
      if (lum < 0.03) dark++;
      total++;
    }
    return dark / Math.max(1, total);
  }, b64);

  if (ratio >= 0.35) {
    throw new Error(
      `Density failure at ${label}: ${(ratio * 100).toFixed(1)}% pixels < 3% luminance (must be < 35%)`
    );
  }
  return ratio;
}

async function runViewportAudit(browser, width, height, label, captureAll) {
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

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);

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

  if (!fonts.h1Font.replace(/['"]/g, "").startsWith("Instrument Serif")) {
    throw new Error(`h1 font-family "${fonts.h1Font}" does not start with Instrument Serif`);
  }
  if (!fonts.h2Font.replace(/['"]/g, "").startsWith("Instrument Serif")) {
    throw new Error(`h2 font-family "${fonts.h2Font}" does not start with Instrument Serif`);
  }
  if (!fonts.bodyFont.replace(/['"]/g, "").startsWith("Hanken Grotesk")) {
    throw new Error(`body font-family "${fonts.bodyFont}" does not start with Hanken Grotesk`);
  }

  // Hero assertions (signed out: max 8 words, 2 buttons)
  const heroCheck = await page.evaluate(() => {
    const hero = document.querySelector("header.hero");
    const h1 = hero?.querySelector("h1");
    const words = (h1?.textContent || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const buttons = hero?.querySelectorAll("a.btn, button.btn").length ?? 0;
    return { words: words.length, buttons, text: h1?.textContent?.trim() };
  });
  if (heroCheck.words > 8) {
    throw new Error(`Hero has ${heroCheck.words} words (max 8): "${heroCheck.text}"`);
  }
  if (heroCheck.buttons !== 2) {
    throw new Error(`Hero while signed out has ${heroCheck.buttons} buttons (expected 2)`);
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

  // Nav squeeze assertion after 80px scroll
  await page.evaluate(() => window.scrollTo(0, 140));
  await page.waitForTimeout(250);
  const navSqueezed = await page.evaluate(() =>
    document.querySelector("nav")?.classList.contains("squeezed")
  );
  if (!navSqueezed) {
    throw new Error(`Nav did not squeeze after scrolling > 80px at ${label}`);
  }
  await page.click(".nav-menu-btn");
  const navExpanded = await page.evaluate(() =>
    document.querySelector("nav")?.classList.contains("expanded")
  );
  if (!navExpanded) {
    throw new Error(`Nav did not expand when Menu button clicked at ${label}`);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  // Build scroll stops for every section + 3 tour chapters + 3 shown rows
  const stops = await page.evaluate(() => {
    const vh = window.innerHeight;
    const docTop = (el) =>
      el ? Math.max(0, el.getBoundingClientRect().top + window.scrollY) : 0;
    const story = document.getElementById("story");
    const storyTop = docTop(story);
    const storySpan = story ? Math.max(1, story.offsetHeight - vh) : 1;
    const shownRows = Array.from(document.querySelectorAll(".shown-row"));

    const list = [
      { name: "hero_signed_out", top: 0 },
      { name: "section_02_statement", top: docTop(document.querySelector(".statement")) },
      { name: "tour_01_observe", top: storyTop + 0.02 * storySpan },
      { name: "tour_02_detect", top: storyTop + 0.36 * storySpan + 4 },
      { name: "tour_03_control", top: storyTop + 0.70 * storySpan + 4 },
      { name: "section_04_connect", top: docTop(document.querySelector('[data-scene="3.9"]')) },
    ];

    if (shownRows[0]) list.push({ name: "shown_01_cost", top: docTop(shownRows[0]) - 80 });
    if (shownRows[1]) list.push({ name: "shown_02_incident", top: docTop(shownRows[1]) - 80 });
    if (shownRows[2]) list.push({ name: "shown_03_replay", top: docTop(shownRows[2]) - 80 });

    list.push(
      { name: "section_06_trust", top: docTop(document.querySelector('[data-scene="4.5"]')) },
      { name: "section_07_roadmap", top: docTop(document.querySelector('[data-scene="4.8"]')) },
      { name: "section_08_closing", top: docTop(document.querySelector("#cta")) },
      { name: "section_09_faq", top: docTop(document.querySelector("#faq")) },
      { name: "section_10_footer", top: docTop(document.querySelector("footer")) }
    );
    return list;
  });

  const contrastFailures = [];
  const darkRatios = [];

  for (const s of stops) {
    await page.evaluate((y) => {
      window.scrollTo(0, Math.max(0, y));
      window.dispatchEvent(new Event("scroll"));
    }, s.top);
    await page.waitForTimeout(750);

    const png = await page.screenshot({ type: "png" });
    if (captureAll) {
      fs.writeFileSync(path.join(OUT_DIR, `${s.name}.png`), png);
      if (s.name === "hero_signed_out") {
        const darkRatio = await checkDarkPixelRatio(page, png, s.name);
        darkRatios.push(`${s.name}=${(darkRatio * 100).toFixed(1)}%`);
      } else {
        await page.evaluate(() => {
          const st = document.createElement("style");
          st.id = "audit-hide-cards";
          st.textContent = ".screen, .term, .frag { visibility: hidden !important; }";
          document.head.appendChild(st);
        });
        await page.waitForTimeout(50);
        const bgScenePng = await page.screenshot({ type: "png" });
        await page.evaluate(() => {
          document.getElementById("audit-hide-cards")?.remove();
        });
        const darkRatio = await checkDarkPixelRatio(page, bgScenePng, s.name);
        darkRatios.push(`${s.name}=${(darkRatio * 100).toFixed(1)}%`);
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
          const r = el.getBoundingClientRect();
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
          ".landing-root * { color: transparent !important; -webkit-text-fill-color: transparent !important; }";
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
    `PASS ${label}: fonts=(${fonts.h1Font.split(",")[0]}, ${fonts.bodyFont.split(",")[0]}), heroWords=${heroCheck.words}, sections=${structCheck.sections}, navSqueezed=true, contrast=OK, consoleErrors=0`
  );
  if (darkRatios.length > 0) {
    console.log(`Dark pixels (<3% lum, target <35%): ${darkRatios.join(", ")}`);
  }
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
