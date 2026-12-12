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
uniform float u_dpr;
uniform float u_time;
uniform float u_scene;
uniform vec2 u_mouse;
uniform vec4 u_calmRects[8];
uniform int u_calmCount;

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

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * h);
}

// Levels 0-2: positive glyphs on dark fill (0 empty, 1 small dot, 2 plus)
// Levels 3-5: negative glyphs (light cell with dark cut-out: 3 thick + cutout, 4 small dot cutout, 5 solid)
float glyphMask(vec2 uv, int level, float pxScale) {
  float aa = max(0.035, pxScale * 1.15);
  if (level <= 0) return 0.0;
  if (level == 1) {
    return 1.0 - smoothstep(0.13 - aa, 0.13 + aa, length(uv));
  }
  if (level == 2) {
    float h = sdBox(uv, vec2(0.32, 0.07));
    float v = sdBox(uv, vec2(0.07, 0.32));
    return 1.0 - smoothstep(-aa, aa, min(h, v));
  }
  if (level == 3) {
    float h = sdBox(uv, vec2(0.34, 0.11));
    float v = sdBox(uv, vec2(0.11, 0.34));
    float cutout = 1.0 - smoothstep(-aa, aa, min(h, v));
    return 1.0 - cutout;
  }
  if (level == 4) {
    float cutout = 1.0 - smoothstep(0.15 - aa, 0.15 + aa, length(uv));
    return 1.0 - cutout;
  }
  return 1.0;
}

void main() {
  vec2 cellCoord = floor(gl_FragCoord.xy / u_cellSize);
  vec2 cellCenterPx = (cellCoord + 0.5) * u_cellSize;
  vec2 uv = cellCenterPx / u_resolution;
  vec2 pxUV = gl_FragCoord.xy / u_resolution;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 cellLocal = fract(gl_FragCoord.xy / u_cellSize) - 0.5;
  float pxScale = 1.0 / max(u_cellSize, 1.0);

  // Timeline u_scene in [0, 6]:
  // 0-0.8 Night watch/Statement, 1-2 Observe, 2-3 Detect (storm), 3-3.6 Control (beam locks),
  // 4.2 Shown (calm teal), 4.5-4.8 Trust/Roadmap, 5.0-5.3 Aurora, 5.5-6.0 FAQ/First light
  float wObserve = smoothstep(0.85, 1.3, u_scene) * (1.0 - smoothstep(1.9, 2.4, u_scene));
  float wStorm = smoothstep(1.75, 2.25, u_scene) * (1.0 - smoothstep(3.0, 3.55, u_scene));
  float wControl = smoothstep(2.9, 3.3, u_scene) * (1.0 - smoothstep(3.75, 4.1, u_scene));
  float wTeal = smoothstep(3.85, 4.2, u_scene) * (1.0 - smoothstep(4.75, 5.05, u_scene));
  float wAurora = smoothstep(4.75, 5.05, u_scene) * (1.0 - smoothstep(5.45, 5.75, u_scene));
  float wDawn = smoothstep(5.45, 5.95, u_scene);

  vec2 par = u_mouse * vec2(0.014, 0.009);
  float horizonY = 0.27;
  bool isSky = uv.y >= horizonY;

  // Palettes (two-tone deep + light)
  vec3 deepNight = vec3(0.015, 0.022, 0.036);
  vec3 lightNight = vec3(0.46, 0.58, 0.70);

  vec3 deepStorm = vec3(0.013, 0.017, 0.028);
  vec3 lightStorm = vec3(0.40, 0.48, 0.60);

  vec3 deepTeal = vec3(0.014, 0.028, 0.036);
  vec3 lightTeal = vec3(0.28, 0.66, 0.62);

  vec3 deepAurora = vec3(0.012, 0.024, 0.035);
  vec3 lightAurora = vec3(0.34, 0.64, 0.62);

  // Sunrise: deep ember #12060d, glyph #ff9e7a
  vec3 deepDawn = vec3(0.071, 0.024, 0.051);
  vec3 lightDawn = vec3(1.0, 0.62, 0.48);

  vec3 deepCol = mix(deepNight, deepStorm, wStorm);
  deepCol = mix(deepCol, deepTeal, wTeal);
  deepCol = mix(deepCol, deepAurora, wAurora);
  deepCol = mix(deepCol, deepDawn, wDawn);

  vec3 lightCol = mix(lightNight, lightStorm, wStorm);
  lightCol = mix(lightCol, lightTeal, wTeal);
  lightCol = mix(lightCol, lightAurora, wAurora);
  lightCol = mix(lightCol, lightDawn, wDawn);

  vec3 accentCol = vec3(0.0);
  float accentWeight = 0.0;

  float skyH = clamp((uv.y - horizonY) / (1.0 - horizonY), 0.0, 1.0);
  float tone = 0.14;

  float cloudCoverage = mix(0.30, 0.72, wStorm);
  cloudCoverage = mix(cloudCoverage, 0.36, wDawn);
  cloudCoverage += 0.08 * wObserve;

  vec2 pSky = vec2((uv.x - 0.5) * aspect, uv.y);
  vec2 pPx = vec2((pxUV.x - 0.5) * aspect, pxUV.y);

  vec2 moonPos = vec2(0.31 * aspect, 0.72) + par * 0.5;
  // Small sun disc (~5% VH => radius 0.025)
  vec2 sunCenter = vec2(-0.16 * aspect, horizonY + mix(-0.015, 0.065, wDawn));

  // Domain-warped FBM clouds
  vec2 cloudUV = vec2(uv.x * aspect * 2.1 + u_time * 0.012, uv.y * 3.1) + par;
  vec2 warp = vec2(
    fbm(cloudUV + vec2(1.7, 9.2) + u_time * 0.007),
    fbm(cloudUV + vec2(8.3, 2.8) - u_time * 0.005)
  );
  float nCloud = fbm(cloudUV + 1.4 * warp);
  float cloudMask = smoothstep(1.0 - cloudCoverage, 1.0 - cloudCoverage + 0.36, nCloud);
  cloudMask *= smoothstep(0.0, 0.18, skyH);

  // Analytic celestial discs (computed at pixel resolution)
  float analyticMoon = 0.0;
  float analyticSun = 0.0;

  if (isSky) {
    float baseGrad = mix(0.24, 0.13, pow(skyH, 0.78));
    baseGrad += 0.22 * wObserve * pow(1.0 - skyH, 1.2);
    baseGrad += 0.12 * wTeal * pow(1.0 - skyH, 1.3);
    baseGrad = mix(baseGrad, mix(0.38, 0.16, pow(skyH, 0.75)), wDawn);
    tone = baseGrad;

    float cloudBright = mix(0.26, 0.42, wDawn) + 0.14 * wObserve + 0.14 * wStorm;
    tone = mix(tone, max(tone, cloudBright), cloudMask * (1.0 - 0.35 * wAurora));

    // Stars
    vec2 starGrid = floor(vec2(uv.x * aspect * 52.0, uv.y * 52.0));
    float sRand = hash12(starGrid);
    if (sRand > 0.942) {
      vec2 starCellLocal = fract(vec2(uv.x * aspect * 52.0, uv.y * 52.0)) - 0.5;
      float sDist = length(starCellLocal);
      float twinkle = 0.68 + 0.32 * sin(u_time * (1.2 + sRand * 3.0) + sRand * 62.0);
      float starVis = (1.0 - cloudMask * 0.88) * (1.0 - wDawn * 0.94) * smoothstep(0.04, 0.22, skyH);
      float starCore = smoothstep(0.28, 0.02, sDist) * twinkle * starVis;
      if (sRand > 0.984) {
        tone = max(tone, 0.85 * starCore + tone);
        accentCol += vec3(0.88, 0.95, 1.0) * starCore;
        accentWeight = max(accentWeight, starCore * 0.9);
      } else {
        tone = max(tone, 0.55 * starCore + tone);
      }
    }

    // Crescent moon (analytic two-circle crescent + soft dithered halo)
    float moonVis = 1.0 - smoothstep(4.8, 5.5, u_scene);
    if (moonVis > 0.01) {
      float dMoonCell = length(pSky - moonPos);
      float moonHalo = exp(-dMoonCell * 11.0) * 0.42 * (1.0 - cloudMask * 0.45);
      tone += moonHalo * moonVis;

      float dMoonPx = length(pPx - moonPos);
      float dCutPx = length(pPx - (moonPos + vec2(0.020, 0.010)));
      analyticMoon = (1.0 - smoothstep(0.029, 0.0315, dMoonPx)) * smoothstep(0.024, 0.0265, dCutPx) * moonVis;
    }

    // Sunrise sun disc (small ~5% VH -> radius 0.025) + narrow ember horizon glow
    if (wDawn > 0.01) {
      float dSunCell = length(pSky - sunCenter);
      float sunHalo = exp(-dSunCell * 8.5) * 0.40;
      float horizonGlow = exp(-skyH * 7.5) * 0.28;
      tone += (sunHalo + horizonGlow) * wDawn;

      float dSunPx = length(pPx - sunCenter);
      analyticSun = (1.0 - smoothstep(0.0235, 0.026, dSunPx)) * wDawn;

      vec3 sunCol = vec3(1.0, 0.72, 0.56);
      accentCol += sunCol * (sunHalo * 0.65 + horizonGlow * 0.4) * wDawn;
      accentWeight = max(accentWeight, (sunHalo * 0.4) * wDawn);
    }

    // Aurora curtains (Closing scene 4.8..5.5)
    if (wAurora > 0.01) {
      float ribbonY = 0.39 + 0.06 * sin(uv.x * 5.2 + u_time * 0.25) + 0.05 * fbm(vec2(uv.x * 2.5 + u_time * 0.06, 1.3));
      float dy = uv.y - ribbonY;
      float ribbonBase = exp(-abs(dy) * 36.0) * 0.46;
      float rayNoise = pow(clamp(fbm(vec2(uv.x * 34.0 + u_time * 0.06 - dy * 0.45, uv.y * 0.45 - u_time * 0.10)) * 1.4, 0.0, 1.0), 1.7);
      float upFade = exp(-max(0.0, dy) * 1.45) * smoothstep(-0.02, 0.03, dy);
      float auroraMask = clamp((ribbonBase + upFade * rayNoise * 0.80) * wAurora, 0.0, 0.72);
      tone += auroraMask * 0.56;
      vec3 aGreen = vec3(0.0, 0.90, 0.63);
      vec3 aTeal = vec3(0.08, 0.82, 0.80);
      vec3 aViolet = vec3(0.62, 0.42, 0.96);
      vec3 aCol = mix(aGreen, aTeal, smoothstep(0.0, 0.20, dy));
      aCol = mix(aCol, aViolet, smoothstep(0.18, 0.48, dy));
      accentCol += aCol * auroraMask * 0.95;
      accentWeight = max(accentWeight, auroraMask * 0.88);
    }

    // Storm rain & lightning (Detect 2..3)
    if (wStorm > 0.01) {
      vec2 rainUV = vec2((uv.x + uv.y * 0.18) * 110.0, uv.y * 30.0 + u_time * 9.0);
      float rain = smoothstep(0.92, 0.99, noise(rainUV)) * wStorm * 0.20;
      tone += rain;

      float lPhase = fract(u_time * 0.28);
      float flash = exp(-lPhase * 18.0) * step(lPhase, 0.25) * wStorm;
      tone += flash * 0.30;

      vec2 boltTop = vec2(0.24 * aspect, 0.88);
      vec2 boltMid = vec2(0.20 * aspect + 0.03 * sin(floor(u_time * 0.28) * 7.0), 0.56);
      vec2 boltBot = vec2(0.26 * aspect, horizonY);
      float dBolt = min(sdSegment(pPx, boltTop, boltMid), sdSegment(pPx, boltMid, boltBot));
      float dBranch = sdSegment(pPx, boltMid, boltMid + vec2(-0.08, -0.14));
      float boltMask = smoothstep(0.008, 0.0015, min(dBolt, dBranch)) * flash;
      tone += boltMask * 0.85;
      accentCol += vec3(0.86, 0.94, 1.0) * boltMask;
      accentWeight = max(accentWeight, boltMask);
    }
  } else {
    // Sea below horizon
    float seaD = clamp((horizonY - uv.y) / horizonY, 0.0, 1.0);
    float persp = 1.0 / (seaD + 0.08);
    float wave = sin(uv.x * 24.0 + persp * 2.1 + u_time * 1.3) * 0.5 + 0.5;
    float waveBand = smoothstep(0.45, 0.95, wave) * (0.11 + 0.13 * (1.0 - seaD));
    tone = 0.14 + waveBand * (1.0 + 0.45 * wStorm);

    // Moon / sun reflection column
    float reflX = mix(moonPos.x, sunCenter.x, wDawn);
    float reflDist = abs(pSky.x - reflX);
    float reflWidth = 0.03 + seaD * 0.10 + 0.018 * sin(persp * 3.0 + u_time * 2.0);
    float reflCol = exp(-(reflDist * reflDist) / (reflWidth * reflWidth)) * (0.45 + 0.35 * wave);
    float reflVis = mix(1.0 - smoothstep(4.8, 5.5, u_scene), 0.85, wDawn);
    tone += reflCol * reflVis * 0.55;
    vec3 reflColor = mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.62, 0.48), wDawn);
    accentCol += reflColor * reflCol * reflVis * 0.50;
    accentWeight = max(accentWeight, reflCol * reflVis * 0.45);

    if (wAurora > 0.01) {
      float aRefl = fbm(vec2(uv.x * 6.0, seaD * 4.0 - u_time * 0.3)) * (1.0 - seaD * 0.6) * wAurora;
      tone += aRefl * 0.32;
      accentCol += vec3(0.0, 0.85, 0.65) * aRefl * 0.45;
      accentWeight = max(accentWeight, aRefl * 0.35);
    }
  }

  // Lighthouse beam (dithered cone; locks steady during Control 3..3.6)
  vec2 lhBase = vec2(0.83, horizonY);
  float towerH = 0.145;
  vec2 lampPos = vec2(lhBase.x, horizonY + towerH);
  float dLamp = length(vec2((uv.x - lampPos.x) * aspect, uv.y - lampPos.y));
  float lampGlow = exp(-dLamp * 44.0);
  float sweepAngle = mix(sin(u_time * 0.55) * 0.32 - 0.22, -0.18, wControl);
  vec2 toPix = vec2((uv.x - lampPos.x) * aspect, uv.y - lampPos.y);
  vec2 beamDir = normalize(vec2(-0.94, sweepAngle));
  float proj = dot(toPix, beamDir);
  float perp = length(toPix - beamDir * max(0.0, proj));
  float beamCone = smoothstep(0.0, 0.035, proj) * (1.0 - smoothstep(0.012 + proj * 0.14, 0.028 + proj * 0.20, perp)) * exp(-proj * 1.45);
  float beamVis = (1.0 - wDawn * 0.88);
  tone += (beamCone * 0.40 + lampGlow * 0.80) * beamVis;
  accentCol += vec3(0.0, 0.90, 0.63) * (beamCone * 0.55 + lampGlow * 0.90) * beamVis;
  accentWeight = max(accentWeight, (beamCone * 0.45 + lampGlow * 0.85) * beamVis);

  // Soft edge vignette
  float vig = 1.0 - 0.30 * dot(uv - 0.5, uv - 0.5);
  tone = clamp(tone * vig, 0.13, 1.0);

  // 8x8 ordered Bayer dither -> 6 levels (0-2 positive, 3-5 negative)
  ivec2 cellIdx = ivec2(cellCoord);
  float threshold = bayer8(cellIdx);
  int level = clamp(int(floor(tone * 5.0 + threshold)), 0, 5);
  float mask = glyphMask(cellLocal, level, pxScale);

  vec3 glyphColor = mix(lightCol, accentCol / max(accentWeight, 1e-4), clamp(accentWeight, 0.0, 1.0));
  float maxAlpha = mix(1.0, 0.50, wDawn);
  float glyphAlpha = clamp((0.28 + tone * 0.72) * maxAlpha, 0.18, maxAlpha);
  vec3 finalCol = mix(deepCol, glyphColor, mask * glyphAlpha);

  // Analytic pixel-resolution silhouettes & discs
  // 1. Crescent moon & sunrise sun disc
  finalCol = mix(finalCol, vec3(0.92, 0.96, 1.0), analyticMoon);
  finalCol = mix(finalCol, vec3(1.0, 0.70, 0.54), analyticSun * 0.92);

  // 2. Lighthouse silhouette with horizontal stripes & glowing lamp room
  float islandD = length(vec2((pxUV.x - lhBase.x) * 4.8, (pxUV.y - (horizonY - 0.008)) * 22.0));
  float islandMask = 1.0 - smoothstep(0.28, 0.30, islandD);
  float towerY = (pxUV.y - horizonY) / towerH;
  float inTowerY = step(0.0, towerY) * step(towerY, 1.0);
  float halfW = mix(0.013, 0.007, clamp(towerY, 0.0, 1.0));
  float towerMask = inTowerY * (1.0 - smoothstep(halfW - 0.0012, halfW + 0.0012, abs(pxUV.x - lhBase.x)));
  float stripe = step(0.5, fract(towerY * 4.0));
  vec3 towerCol = mix(deepCol * 0.8, vec3(0.16, 0.21, 0.28), stripe * inTowerY * 0.65);
  float lhSilhouette = max(islandMask, towerMask);
  finalCol = mix(finalCol, towerCol, lhSilhouette);

  // Lamp room at top of tower
  float dLampPx = length(vec2((pxUV.x - lampPos.x) * aspect, pxUV.y - lampPos.y));
  float lampCore = 1.0 - smoothstep(0.0055, 0.0075, dLampPx);
  finalCol = mix(finalCol, vec3(0.0, 0.92, 0.66), lampCore * beamVis);

  // 3. Analytic drifting ship silhouettes (hull + triangular sail; middle ship pulses red during storm)
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sx = fract(0.16 + fi * 0.24 + u_time * (0.0035 + fi * 0.0012));
    float sy = horizonY - 0.036 - fi * 0.048;
    vec2 sp = vec2((pxUV.x - sx) * aspect, pxUV.y - sy);
    float hullHalf = mix(0.010, 0.016, clamp((sp.y + 0.004) / 0.008, 0.0, 1.0));
    float hull = step(-0.004, sp.y) * step(sp.y, 0.004) * (1.0 - smoothstep(hullHalf - 0.001, hullHalf + 0.001, abs(sp.x)));
    float sailW = 0.010 * (1.0 - clamp(sp.y / 0.022, 0.0, 1.0));
    float sail = step(0.004, sp.y) * step(sp.y, 0.024) * (1.0 - smoothstep(sailW - 0.001, sailW + 0.001, abs(sp.x - 0.002)));
    float shipMask = max(hull, sail);
    if (i == 1 && wStorm > 0.15) {
      float pulse = 0.55 + 0.45 * sin(u_time * 6.0);
      vec3 alertShip = mix(deepCol, vec3(1.0, 0.30, 0.31), pulse * wStorm);
      finalCol = mix(finalCol, alertShip, shipMask);
    } else {
      finalCol = mix(finalCol, deepCol * 0.75, shipMask);
    }
  }

  // Data-calm contrast protection (40px feather, 0.25 glyph brightness + luminance cap)
  float calmMask = 0.0;
  float feather = 40.0 * u_dpr;
  for (int i = 0; i < 8; i++) {
    if (i >= u_calmCount) break;
    vec4 r = u_calmRects[i];
    vec2 dVec = max(max(r.xy - gl_FragCoord.xy, gl_FragCoord.xy - r.zw), vec2(0.0));
    float dist = length(dVec);
    calmMask = max(calmMask, 1.0 - smoothstep(0.0, feather, dist));
  }
  if (calmMask > 0.001) {
    vec3 calmed = mix(deepCol, finalCol, 0.25);
    // Ensure relative luminance stays safely <= 0.12 behind calm text regions
    float lum = dot(calmed, vec3(0.2126, 0.7152, 0.0722));
    if (lum > 0.10) {
      calmed *= 0.10 / lum;
    }
    finalCol = mix(finalCol, calmed, calmMask);
  }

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

interface AnchorPoint {
  scrollY: number;
  scene: number;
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
    const uDpr = gl.getUniformLocation(program, "u_dpr");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uScene = gl.getUniformLocation(program, "u_scene");
    const uMouse = gl.getUniformLocation(program, "u_mouse");
    const uCalmRects = gl.getUniformLocation(program, "u_calmRects");
    const uCalmCount = gl.getUniformLocation(program, "u_calmCount");

    const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const params = new URLSearchParams(window.location.search);
    const sceneOverride = params.get("scene");
    const hasOverride =
      sceneOverride !== null && !Number.isNaN(Number(sceneOverride));

    let width = 1;
    let height = 1;
    let dpr = 1;
    let targetScene = hasOverride ? Number(sceneOverride) : 0;
    let currentScene = targetScene;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    let rafId = 0;

    const calmRectsData = new Float32Array(8 * 4);
    let calmCount = 0;

    const computeSceneFromScroll = () => {
      if (hasOverride) {
        targetScene = Number(sceneOverride);
        return;
      }

      const sy = window.scrollY;
      const vh = Math.max(window.innerHeight, 1);
      const els = Array.from(
        document.querySelectorAll<HTMLElement>("[data-scene]")
      );
      if (els.length === 0) {
        targetScene = 0;
        return;
      }

      const anchors: AnchorPoint[] = [];
      for (const el of els) {
        const startVal = Number(el.dataset.scene);
        if (Number.isNaN(startVal)) continue;
        const top = Math.max(0, el.offsetTop - vh * 0.25);
        anchors.push({ scrollY: el.dataset.scene === "0" ? 0 : top, scene: startVal });

        if (el.dataset.sceneEnd !== undefined) {
          const endVal = Number(el.dataset.sceneEnd);
          if (!Number.isNaN(endVal)) {
            const endY = Math.max(top + 1, el.offsetTop + el.offsetHeight - vh);
            anchors.push({ scrollY: endY, scene: endVal });
          }
        }
      }

      anchors.sort((a, b) => a.scrollY - b.scrollY);
      if (anchors.length === 0) {
        targetScene = 0;
        return;
      }

      if (sy <= anchors[0].scrollY) {
        targetScene = anchors[0].scene;
        return;
      }
      const last = anchors[anchors.length - 1];
      if (sy >= last.scrollY) {
        targetScene = last.scene;
        return;
      }

      for (let i = 0; i < anchors.length - 1; i++) {
        const a = anchors[i];
        const b = anchors[i + 1];
        if (sy >= a.scrollY && sy <= b.scrollY) {
          const span = Math.max(1, b.scrollY - a.scrollY);
          const t = (sy - a.scrollY) / span;
          targetScene = a.scene + (b.scene - a.scene) * t;
          return;
        }
      }
    };

    const collectCalmRects = () => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const els = document.querySelectorAll<HTMLElement>("[data-calm]");
      let count = 0;
      for (let i = 0; i < els.length && count < 8; i++) {
        const r = els[i].getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.bottom < -60 || r.top > vh + 60 || r.right < 0 || r.left > vw) {
          continue;
        }
        const x0 = r.left * dpr;
        const x1 = r.right * dpr;
        // WebGL gl_FragCoord.y is bottom-up
        const y0 = (vh - r.bottom) * dpr;
        const y1 = (vh - r.top) * dpr;
        calmRectsData[count * 4 + 0] = x0;
        calmRectsData[count * 4 + 1] = y0;
        calmRectsData[count * 4 + 2] = x1;
        calmRectsData[count * 4 + 3] = y1;
        count++;
      }
      calmCount = count;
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
      collectCalmRects();
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uCell, 6.0 * dpr);
      gl.uniform1f(uDpr, dpr);
      gl.uniform1f(uTime, timeSec);
      gl.uniform1f(uScene, currentScene);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform4fv(uCalmRects, calmRectsData);
      gl.uniform1i(uCalmCount, calmCount);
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
