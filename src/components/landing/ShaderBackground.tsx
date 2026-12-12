"use client";

import { useEffect, useRef } from "react";

const VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform vec2 u_resolution;
uniform float u_cellSize;
uniform float u_time;
uniform float u_scene;
uniform vec2 u_mouse;

out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float bayer8(ivec2 p) {
  int x = p.x & 7;
  int y = p.y & 7;
  int v = 0;
  for (int bit = 0; bit < 3; bit++) {
    int xb = (x >> (2 - bit)) & 1;
    int yb = (y >> (2 - bit)) & 1;
    v = (v << 2) | ((xb ^ yb) << 1) | yb;
  }
  return (float(v) + 0.5) / 64.0;
}

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

// Procedural SDF glyphs: 0 empty, 1 small dot, 2 larger dot, 3 thin +, 4 thick +, 5 near-solid
float glyphMask(vec2 uv, int level) {
  if (level <= 0) return 0.0;
  float aa = 0.05;
  if (level == 1) {
    return 1.0 - smoothstep(0.11 - aa, 0.11 + aa, length(uv));
  }
  if (level == 2) {
    return 1.0 - smoothstep(0.22 - aa, 0.22 + aa, length(uv));
  }
  if (level == 3) {
    float h = sdBox(uv, vec2(0.32, 0.065));
    float v = sdBox(uv, vec2(0.065, 0.32));
    return 1.0 - smoothstep(-aa, aa, min(h, v));
  }
  if (level == 4) {
    float h = sdBox(uv, vec2(0.42, 0.14));
    float v = sdBox(uv, vec2(0.14, 0.42));
    return 1.0 - smoothstep(-aa, aa, min(h, v));
  }
  return 1.0 - smoothstep(0.45 - aa, 0.45 + aa, max(abs(uv.x), abs(uv.y)));
}

// Segment distance for lightning & beam
float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 cellCoord = floor(gl_FragCoord.xy / u_cellSize);
  vec2 cellCenterPx = (cellCoord + 0.5) * u_cellSize;
  vec2 uv = cellCenterPx / u_resolution;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 cellLocal = fract(gl_FragCoord.xy / u_cellSize) - 0.5;

  // Scene weights across u_scene in [0, 6]
  // 0-1 Night watch, 1-2 Observe, 2-3 Detect (storm), 3-4 Control (clearing), 4-5 Aurora, 5-6 First light
  float wObserve = smoothstep(0.7, 1.4, u_scene) * (1.0 - smoothstep(1.9, 2.5, u_scene));
  float wStorm = smoothstep(1.65, 2.25, u_scene) * (1.0 - smoothstep(3.25, 3.95, u_scene));
  float wAurora = smoothstep(3.7, 4.25, u_scene) * (1.0 - smoothstep(4.85, 5.35, u_scene));
  float wDawn = smoothstep(4.75, 5.55, u_scene);

  // Subtle parallax from pointer
  vec2 par = u_mouse * vec2(0.015, 0.01);
  float horizonY = 0.27;
  bool isSky = uv.y >= horizonY;

  // Base palettes (two-tone deep + light)
  vec3 deepNight = vec3(0.016, 0.024, 0.039);
  vec3 lightNight = vec3(0.48, 0.62, 0.72);

  vec3 deepStorm = vec3(0.014, 0.018, 0.030);
  vec3 lightStorm = vec3(0.42, 0.50, 0.62);

  vec3 deepAurora = vec3(0.014, 0.026, 0.036);
  vec3 lightAurora = vec3(0.40, 0.66, 0.64);

  vec3 deepDawn = vec3(0.065, 0.028, 0.048);
  vec3 lightDawn = vec3(0.92, 0.60, 0.54);

  vec3 deepCol = mix(deepNight, deepStorm, wStorm);
  deepCol = mix(deepCol, deepAurora, wAurora);
  deepCol = mix(deepCol, deepDawn, wDawn);

  vec3 lightCol = mix(lightNight, lightStorm, wStorm);
  lightCol = mix(lightCol, lightAurora, wAurora);
  lightCol = mix(lightCol, lightDawn, wDawn);

  vec3 accentCol = vec3(0.0);
  float accentWeight = 0.0;

  // Sky / Sea base tone
  float skyH = clamp((uv.y - horizonY) / (1.0 - horizonY), 0.0, 1.0);
  float tone = 0.14;

  // 1. Sky gradient + clouds + stars + celestial body
  float cloudCoverage = mix(0.32, 0.74, wStorm);
  cloudCoverage = mix(cloudCoverage, 0.42, wDawn);
  cloudCoverage += 0.10 * wObserve;

  // Aspect-corrected sky coordinates for celestial discs
  vec2 pSky = vec2((uv.x - 0.5) * aspect, uv.y);

  // Moon position (right-upper sky) & Sun position (rising at horizon)
  vec2 moonPos = vec2(0.30 * aspect, 0.72) + par * 0.6;
  vec2 sunCenter = vec2(-0.18 * aspect, horizonY + mix(-0.04, 0.11, wDawn));

  // Domain-warped FBM clouds
  vec2 cloudUV = vec2(uv.x * aspect * 2.1 + u_time * 0.014, uv.y * 3.2) + par;
  vec2 warp = vec2(
    fbm(cloudUV + vec2(1.7, 9.2) + u_time * 0.008),
    fbm(cloudUV + vec2(8.3, 2.8) - u_time * 0.006)
  );
  float nCloud = fbm(cloudUV + 1.5 * warp);
  float cloudMask = smoothstep(1.0 - cloudCoverage, 1.0 - cloudCoverage + 0.34, nCloud);
  cloudMask *= smoothstep(0.0, 0.16, skyH);

  if (isSky) {
    // Smooth vertical sky gradient
    float baseGrad = mix(0.24, 0.13, pow(skyH, 0.75));
    baseGrad += 0.36 * wObserve * pow(1.0 - skyH, 1.1);
    baseGrad = mix(baseGrad, mix(0.72, 0.36, pow(skyH, 0.85)), wDawn);
    tone = baseGrad;

    // Cloud halftone contribution
    float cloudBright = mix(0.28, 0.72, wDawn) + 0.20 * wObserve + 0.14 * wStorm;
    tone = mix(tone, max(tone, cloudBright), cloudMask * (1.0 - 0.35 * wAurora));

    // Stars (dim '.', bright '+')
    vec2 starGrid = floor(vec2(uv.x * aspect * 46.0, uv.y * 46.0));
    float sRand = hash12(starGrid);
    if (sRand > 0.945) {
      vec2 starCellLocal = fract(vec2(uv.x * aspect * 46.0, uv.y * 46.0)) - 0.5;
      float sDist = length(starCellLocal);
      float twinkle = 0.68 + 0.32 * sin(u_time * (1.2 + sRand * 3.0) + sRand * 62.0);
      float starVis = (1.0 - cloudMask * 0.85) * (1.0 - wDawn * 0.92) * smoothstep(0.04, 0.22, skyH);
      float starCore = smoothstep(0.28, 0.02, sDist) * twinkle * starVis;
      if (sRand > 0.982) {
        // Bright '+' star
        tone = max(tone, 0.88 * starCore + tone);
        accentCol += vec3(0.88, 0.95, 1.0) * starCore;
        accentWeight = max(accentWeight, starCore * 0.9);
      } else {
        tone = max(tone, 0.58 * starCore + tone);
      }
    }

    // Crescent moon (u_scene 0..4.8)
    float moonVis = 1.0 - smoothstep(4.2, 5.0, u_scene);
    if (moonVis > 0.01) {
      float dMoon = length(pSky - moonPos);
      float dCut = length(pSky - (moonPos + vec2(0.024, 0.012)));
      float moonDisc = (1.0 - smoothstep(0.033, 0.036, dMoon)) * smoothstep(0.027, 0.031, dCut);
      float moonHalo = exp(-dMoon * 11.5) * 0.46 * (1.0 - cloudMask * 0.5);
      tone += moonHalo * moonVis;
      tone = mix(tone, 1.0, moonDisc * moonVis);
      accentCol += vec3(0.86, 0.94, 1.0) * (moonDisc * 0.95 + moonHalo * 0.55) * moonVis;
      accentWeight = max(accentWeight, moonDisc * moonVis);
    }

    // Sunrise sun disc (~10% VH diameter => radius 0.05) + rose/peach radial glow
    if (wDawn > 0.01) {
      float dSun = length(pSky - sunCenter);
      float sunDisc = 1.0 - smoothstep(0.047, 0.052, dSun);
      float sunHalo = exp(-dSun * 4.8) * 0.42;
      float horizonGlow = exp(-skyH * 3.8) * 0.34;
      tone += (sunHalo + horizonGlow) * wDawn;
      tone = mix(tone, 1.0, sunDisc * wDawn);
      vec3 sunCol = vec3(1.0, 0.84, 0.72);
      vec3 roseCol = vec3(0.98, 0.56, 0.52);
      accentCol += mix(roseCol, sunCol, clamp(sunDisc + sunHalo, 0.0, 1.0)) * (sunDisc + sunHalo * 0.55 + horizonGlow * 0.45) * wDawn;
      accentWeight = max(accentWeight, (sunDisc + sunHalo * 0.35) * wDawn);
    }

    // Aurora curtains (u_scene ~ 4-5)
    if (wAurora > 0.01) {
      float ribbonY = 0.38 + 0.06 * sin(uv.x * 5.2 + u_time * 0.25) + 0.05 * fbm(vec2(uv.x * 2.5 + u_time * 0.06, 1.3));
      float dy = uv.y - ribbonY;
      float ribbonBase = exp(-abs(dy) * 38.0) * 0.48;
      float rayNoise = pow(clamp(fbm(vec2(uv.x * 34.0 + u_time * 0.06 - dy * 0.45, uv.y * 0.45 - u_time * 0.10)) * 1.4, 0.0, 1.0), 1.7);
      float upFade = exp(-max(0.0, dy) * 1.45) * smoothstep(-0.02, 0.03, dy);
      float auroraMask = clamp((ribbonBase + upFade * rayNoise * 0.82) * wAurora, 0.0, 0.72);
      tone += auroraMask * 0.58;
      vec3 aGreen = vec3(0.0, 0.90, 0.63);
      vec3 aTeal = vec3(0.08, 0.82, 0.80);
      vec3 aViolet = vec3(0.62, 0.42, 0.96);
      vec3 aCol = mix(aGreen, aTeal, smoothstep(0.0, 0.20, dy));
      aCol = mix(aCol, aViolet, smoothstep(0.18, 0.48, dy));
      accentCol += aCol * auroraMask * 0.95;
      accentWeight = max(accentWeight, auroraMask * 0.88);
    }

    // Storm rain & lightning (Detect)
    if (wStorm > 0.01) {
      // Rain streaks
      vec2 rainUV = vec2((uv.x + uv.y * 0.18) * 95.0, uv.y * 28.0 + u_time * 9.0);
      float rain = smoothstep(0.92, 0.99, noise(rainUV)) * wStorm * 0.22;
      tone += rain;

      // Periodic lightning flash + branching bolt
      float lPhase = fract(u_time * 0.28);
      float flash = exp(-lPhase * 18.0) * step(lPhase, 0.25) * wStorm;
      tone += flash * 0.35;

      vec2 boltTop = vec2(0.26 * aspect, 0.88);
      vec2 boltMid = vec2(0.22 * aspect + 0.03 * sin(floor(u_time * 0.28) * 7.0), 0.56);
      vec2 boltBot = vec2(0.28 * aspect, horizonY);
      float dBolt = min(sdSegment(pSky, boltTop, boltMid), sdSegment(pSky, boltMid, boltBot));
      float dBranch = sdSegment(pSky, boltMid, boltMid + vec2(-0.08, -0.14));
      float boltMask = smoothstep(0.012, 0.002, min(dBolt, dBranch)) * flash;
      tone += boltMask * 0.9;
      accentCol += vec3(0.86, 0.94, 1.0) * boltMask;
      accentWeight = max(accentWeight, boltMask);
    }
  } else {
    // 2. Sea below horizon
    float seaD = clamp((horizonY - uv.y) / horizonY, 0.0, 1.0);
    float persp = 1.0 / (seaD + 0.08);
    float wave = sin(uv.x * 24.0 + persp * 2.1 + u_time * 1.3) * 0.5 + 0.5;
    float waveBand = smoothstep(0.45, 0.95, wave) * (0.12 + 0.14 * (1.0 - seaD));
    tone = 0.14 + waveBand * (1.0 + 0.45 * wStorm);

    // Moon or sun reflection column on sea
    float reflX = mix(moonPos.x, sunCenter.x, wDawn);
    float reflDist = abs(pSky.x - reflX);
    float reflWidth = 0.035 + seaD * 0.11 + 0.02 * sin(persp * 3.0 + u_time * 2.0);
    float reflCol = exp(-(reflDist * reflDist) / (reflWidth * reflWidth)) * (0.45 + 0.35 * wave);
    float reflVis = mix(1.0 - smoothstep(4.2, 5.0, u_scene), 1.0, wDawn);
    tone += reflCol * reflVis * 0.65;
    vec3 reflColor = mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.68, 0.58), wDawn);
    accentCol += reflColor * reflCol * reflVis * 0.55;
    accentWeight = max(accentWeight, reflCol * reflVis * 0.45);

    // Faint aurora reflection on sea
    if (wAurora > 0.01) {
      float aRefl = fbm(vec2(uv.x * 6.0, seaD * 4.0 - u_time * 0.3)) * (1.0 - seaD * 0.6) * wAurora;
      tone += aRefl * 0.35;
      accentCol += vec3(0.0, 0.85, 0.65) * aRefl * 0.45;
      accentWeight = max(accentWeight, aRefl * 0.35);
    }
  }

  // 3. Lighthouse on rocky island at right + sweeping beam
  vec2 lhBase = vec2(0.82, horizonY);
  // Rocky island mound
  float islandD = length(vec2((uv.x - lhBase.x) * 4.2, (uv.y - (horizonY - 0.01)) * 18.0));
  float islandMask = 1.0 - smoothstep(0.28, 0.32, islandD);
  // Lighthouse tower
  float towerH = 0.15;
  float towerY = (uv.y - horizonY) / towerH;
  float inTowerY = step(0.0, towerY) * step(towerY, 1.0);
  float halfW = mix(0.016, 0.009, clamp(towerY, 0.0, 1.0));
  float towerMask = inTowerY * (1.0 - smoothstep(halfW - 0.002, halfW + 0.002, abs(uv.x - lhBase.x)));
  float lhSilhouette = max(islandMask, towerMask);

  // Lighthouse lamp & sweeping cone beam
  vec2 lampPos = vec2(lhBase.x, horizonY + towerH);
  float dLamp = length(vec2((uv.x - lampPos.x) * aspect, uv.y - lampPos.y));
  float lampGlow = exp(-dLamp * 42.0);
  float beamSweep = sin(u_time * 0.55) * 0.35 - 0.25;
  vec2 toPix = vec2((uv.x - lampPos.x) * aspect, uv.y - lampPos.y);
  vec2 beamDir = normalize(vec2(-0.92, beamSweep));
  float proj = dot(toPix, beamDir);
  float perp = length(toPix - beamDir * max(0.0, proj));
  float beamCone = smoothstep(0.0, 0.04, proj) * (1.0 - smoothstep(0.015 + proj * 0.16, 0.03 + proj * 0.22, perp)) * exp(-proj * 1.4);
  float beamVis = (1.0 - wDawn * 0.85);
  tone += (beamCone * 0.42 + lampGlow * 0.85) * beamVis;
  accentCol += vec3(0.0, 0.90, 0.63) * (beamCone * 0.55 + lampGlow * 0.9) * beamVis;
  accentWeight = max(accentWeight, (beamCone * 0.45 + lampGlow * 0.85) * beamVis);

  // Dark silhouette for lighthouse & island (still keeps faint minimum dither texture)
  tone = mix(tone, 0.13, lhSilhouette * 0.92);

  // 4. Tiny drifting ship silhouettes (3 ships; middle ship pulses red during storm)
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sx = fract(0.16 + fi * 0.23 + u_time * (0.004 + fi * 0.0015));
    float sy = horizonY - 0.035 - fi * 0.048;
    vec2 sp = vec2((uv.x - sx) * aspect, uv.y - sy);
    float hull = step(abs(sp.x), 0.018) * step(abs(sp.y), 0.0045);
    float sail = step(0.0, sp.y) * step(sp.y, 0.022) * step(abs(sp.x), 0.011 * (1.0 - sp.y / 0.022));
    float shipMask = max(hull, sail);
    if (shipMask > 0.5) {
      if (i == 1 && wStorm > 0.15) {
        float pulse = 0.55 + 0.45 * sin(u_time * 6.0);
        tone = max(tone, 0.78 * pulse);
        accentCol = vec3(1.0, 0.30, 0.31) * pulse * wStorm;
        accentWeight = max(accentWeight, pulse * wStorm);
      } else {
        tone = 0.13;
      }
    }
  }

  // Soft edge vignette
  float vig = 1.0 - 0.32 * dot(uv - 0.5, uv - 0.5);
  tone = clamp(tone * vig, 0.13, 1.0);

  // 8x8 ordered Bayer dither -> 6 glyph levels (0..5)
  ivec2 cellIdx = ivec2(cellCoord);
  float threshold = bayer8(cellIdx);
  int level = clamp(int(floor(tone * 5.0 + threshold)), 0, 5);
  float mask = glyphMask(cellLocal, level);

  // Two-tone colouring + accent tint
  vec3 glyphColor = mix(lightCol, accentCol / max(accentWeight, 1e-4), clamp(accentWeight, 0.0, 1.0));
  float glyphAlpha = clamp(0.28 + tone * 0.72, 0.28, 1.0);
  vec3 finalCol = mix(deepCol, glyphColor, mask * glyphAlpha);

  fragColor = vec4(finalCol, 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error("Shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function ShaderBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("Program link error:", gl.getProgramInfoLog(program));
      return;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_resolution");
    const uCell = gl.getUniformLocation(program, "u_cellSize");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uScene = gl.getUniformLocation(program, "u_scene");
    const uMouse = gl.getUniformLocation(program, "u_mouse");

    const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const params = new URLSearchParams(window.location.search);
    const sceneOverride = params.get("scene");
    const hasOverride = sceneOverride !== null && !Number.isNaN(Number(sceneOverride));

    let width = 1;
    let height = 1;
    let dpr = 1;
    let targetScene = hasOverride ? Number(sceneOverride) : 0;
    let currentScene = targetScene;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    let rafId = 0;

    const computeSceneFromScroll = () => {
      if (hasOverride) {
        targetScene = Number(sceneOverride);
        return;
      }
      const sy = window.scrollY;
      const vh = Math.max(window.innerHeight, 1);

      const hero = document.querySelector<HTMLElement>('[data-scene="hero"]');
      const story = document.querySelector<HTMLElement>('[data-scene="story"]');
      const aurora = document.querySelector<HTMLElement>('[data-scene="aurora"]');
      const sunrise = document.querySelector<HTMLElement>('[data-scene="sunrise"]');

      if (!hero || !story || !aurora || !sunrise) {
        const maxScroll = Math.max(
          document.documentElement.scrollHeight - vh,
          1
        );
        targetScene = Math.max(0, Math.min(6, (sy / maxScroll) * 6));
        return;
      }

      const heroEnd = story.offsetTop;
      const storyStart = story.offsetTop;
      const storyEnd = Math.max(storyStart + 1, storyStart + story.offsetHeight - vh);
      const auroraStart = aurora.offsetTop - vh * 0.45;
      const sunriseStart = sunrise.offsetTop - vh * 0.45;
      const docEnd = Math.max(
        sunriseStart + 1,
        document.documentElement.scrollHeight - vh
      );

      if (sy <= heroEnd) {
        targetScene = Math.max(0, Math.min(1, sy / Math.max(heroEnd, 1)));
      } else if (sy <= storyEnd) {
        const p = (sy - storyStart) / (storyEnd - storyStart);
        targetScene = 1 + Math.max(0, Math.min(1, p)) * 3;
      } else if (sy <= sunriseStart) {
        const span = Math.max(1, sunriseStart - Math.max(storyEnd, auroraStart));
        const p = (sy - storyEnd) / Math.max(1, sunriseStart - storyEnd);
        targetScene = 4 + Math.max(0, Math.min(1, p));
        void span;
      } else {
        const p = (sy - sunriseStart) / Math.max(1, docEnd - sunriseStart);
        targetScene = 5 + Math.max(0, Math.min(1, p));
      }
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, Math.floor(window.innerWidth * dpr));
      height = Math.max(1, Math.floor(window.innerHeight * dpr));
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      computeSceneFromScroll();
    };

    const renderFrame = (timeSec: number) => {
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uCell, 5.5 * dpr);
      gl.uniform1f(uTime, timeSec);
      gl.uniform1f(uScene, currentScene);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const loop = (ms: number) => {
      rafId = window.requestAnimationFrame(loop);
      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;
      currentScene += (targetScene - currentScene) * 0.12;
      renderFrame(ms * 0.001);
    };

    const onScroll = () => {
      computeSceneFromScroll();
      if (rm) {
        currentScene = targetScene;
        renderFrame(2.0);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      mouse.ty = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    };

    const onResize = () => {
      resize();
      if (rm) {
        currentScene = targetScene;
        renderFrame(2.0);
      }
    };

    resize();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    if (rm) {
      currentScene = targetScene;
      renderFrame(2.0);
    } else {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointerMove);
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return <canvas id="bg" ref={canvasRef} aria-hidden="true" />;
}
