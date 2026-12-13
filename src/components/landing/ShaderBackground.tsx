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
uniform float u_sceneFade;
uniform float u_boot;
uniform float u_drawText;
uniform vec4 u_textRect; // (u0, v0, u1, v1) in normalized UV [0..1]
uniform sampler2D u_text;
uniform float u_dim;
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

// Smooth 3-octave FBM
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * h);
}

float b2(vec2 a) {
  a = floor(a);
  return fract(a.x * 0.5 + a.y * a.y * 0.75);
}

float b4(vec2 a) {
  return b2(0.5 * a) * 0.25 + b2(a);
}

float b8(vec2 a) {
  return b4(0.5 * a) * 0.25 + b2(a);
}

vec3 srgbToLin(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 linToSrgb(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}

vec3 ditherRamp(float t, vec3 p[6], vec2 px) {
  float x = clamp(t, 0.0, 1.0) * 5.0;
  float i = floor(x);
  float up = step(b8(px), x - i);
  int idx = int(min(i + up, 5.0));
  if (idx == 0) return p[0];
  if (idx == 1) return p[1];
  if (idx == 2) return p[2];
  if (idx == 3) return p[3];
  if (idx == 4) return p[4];
  return p[5];
}

void mixRamp(inout vec3 dst[6], vec3 src[6], float w) {
  float cw = clamp(w, 0.0, 1.0);
  for (int i = 0; i < 6; i++) {
    dst[i] = mix(dst[i], src[i], cw);
  }
}

void main() {
  // Pixel-block grid (3 CSS px, 4 on mobile/slow)
  vec2 blockCoord = floor(gl_FragCoord.xy / u_cellSize);
  vec2 blockCenter = (blockCoord + 0.5) * u_cellSize;
  vec2 uv = blockCenter / u_resolution;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);

  // Scene weights: 0 Night, 1 Observe, 2 Detect, 3-4 Control, 5 Aurora, 6 Dawn
  float wObserve = smoothstep(0.65, 1.15, u_scene) * (1.0 - smoothstep(1.75, 2.25, u_scene));
  float wStorm   = smoothstep(1.65, 2.20, u_scene) * (1.0 - smoothstep(2.85, 3.35, u_scene));
  float wControl = smoothstep(2.80, 3.25, u_scene) * (1.0 - smoothstep(4.55, 4.90, u_scene));
  float wAurora  = smoothstep(4.65, 5.00, u_scene) * (1.0 - smoothstep(5.35, 5.65, u_scene));
  float wDawn    = smoothstep(5.45, 5.95, u_scene);

  // 6-colour ramps in linear light
  vec3 rNight[6];
  rNight[0] = srgbToLin(vec3(0.012, 0.024, 0.102)); // #03061a
  rNight[1] = srgbToLin(vec3(0.027, 0.059, 0.169)); // #070f2b
  rNight[2] = srgbToLin(vec3(0.047, 0.102, 0.271)); // #0c1a45
  rNight[3] = srgbToLin(vec3(0.078, 0.161, 0.420)); // #14296b
  rNight[4] = srgbToLin(vec3(0.165, 0.263, 0.588)); // #2a4396
  rNight[5] = srgbToLin(vec3(0.435, 0.525, 0.839)); // #6f86d6

  vec3 rObserve[6];
  rObserve[0] = srgbToLin(vec3(0.012, 0.031, 0.102)); // #03081a
  rObserve[1] = srgbToLin(vec3(0.024, 0.078, 0.161)); // #061429
  rObserve[2] = srgbToLin(vec3(0.039, 0.133, 0.251)); // #0a2240
  rObserve[3] = srgbToLin(vec3(0.063, 0.208, 0.376)); // #103560
  rObserve[4] = srgbToLin(vec3(0.114, 0.353, 0.541)); // #1d5a8a
  rObserve[5] = srgbToLin(vec3(0.435, 0.659, 0.839)); // #6fa8d6

  vec3 rDetect[6];
  rDetect[0] = srgbToLin(vec3(0.024, 0.024, 0.102)); // #06061a
  rDetect[1] = srgbToLin(vec3(0.051, 0.051, 0.169)); // #0d0d2b
  rDetect[2] = srgbToLin(vec3(0.102, 0.090, 0.271)); // #1a1745
  rDetect[3] = srgbToLin(vec3(0.173, 0.165, 0.416)); // #2c2a6a
  rDetect[4] = srgbToLin(vec3(0.290, 0.282, 0.565)); // #4a4890
  rDetect[5] = srgbToLin(vec3(0.545, 0.533, 0.784)); // #8b88c8

  vec3 rAuroraSky[6];
  rAuroraSky[0] = srgbToLin(vec3(0.008, 0.020, 0.059)); // #02050f
  rAuroraSky[1] = srgbToLin(vec3(0.020, 0.047, 0.133)); // #050c22
  rAuroraSky[2] = srgbToLin(vec3(0.031, 0.086, 0.200)); // #081633
  rAuroraSky[3] = srgbToLin(vec3(0.047, 0.129, 0.275)); // #0c2146
  rAuroraSky[4] = srgbToLin(vec3(0.071, 0.188, 0.345)); // #123058
  rAuroraSky[5] = srgbToLin(vec3(0.106, 0.271, 0.439)); // #1b4570

  vec3 rDawn[6];
  rDawn[0] = srgbToLin(vec3(0.039, 0.024, 0.063)); // #0a0610
  rDawn[1] = srgbToLin(vec3(0.110, 0.047, 0.094)); // #1c0c18
  rDawn[2] = srgbToLin(vec3(0.227, 0.078, 0.133)); // #3a1422
  rDawn[3] = srgbToLin(vec3(0.478, 0.173, 0.188)); // #7a2c30
  rDawn[4] = srgbToLin(vec3(0.831, 0.376, 0.235)); // #d4603c
  rDawn[5] = srgbToLin(vec3(1.000, 0.690, 0.439)); // #ffb070

  vec3 baseRamp[6];
  for (int i = 0; i < 6; i++) {
    baseRamp[i] = rNight[i];
  }
  mixRamp(baseRamp, rObserve, wObserve);
  mixRamp(baseRamp, rDetect, wStorm);
  mixRamp(baseRamp, rObserve, wControl); // Control uses Observe palette
  mixRamp(baseRamp, rAuroraSky, wAurora);
  mixRamp(baseRamp, rDawn, wDawn);

  vec3 rBeam[6];
  rBeam[0] = srgbToLin(vec3(0.102, 0.078, 0.020)); // #1a1405
  rBeam[1] = srgbToLin(vec3(0.290, 0.227, 0.063)); // #4a3a10
  rBeam[2] = srgbToLin(vec3(0.541, 0.424, 0.110)); // #8a6c1c
  rBeam[3] = srgbToLin(vec3(1.000, 0.851, 0.541)); // #ffd98a
  rBeam[4] = srgbToLin(vec3(1.000, 0.890, 0.627)); // #ffe3a0
  rBeam[5] = srgbToLin(vec3(1.000, 0.953, 0.812)); // #fff3cf

  vec3 rLightning[6];
  rLightning[0] = srgbToLin(vec3(0.102, 0.071, 0.024)); // #1a1206
  rLightning[1] = srgbToLin(vec3(0.290, 0.196, 0.063)); // #4a3210
  rLightning[2] = srgbToLin(vec3(0.541, 0.353, 0.078)); // #8a5a14
  rLightning[3] = srgbToLin(vec3(1.000, 0.690, 0.125)); // #ffb020
  rLightning[4] = srgbToLin(vec3(1.000, 0.851, 0.541)); // #ffd98a
  rLightning[5] = srgbToLin(vec3(1.000, 0.949, 0.812)); // #fff2cf

  vec3 rAuroraMint[6];
  rAuroraMint[0] = srgbToLin(vec3(0.016, 0.075, 0.102)); // #04131a
  rAuroraMint[1] = srgbToLin(vec3(0.039, 0.227, 0.227)); // #0a3a3a
  rAuroraMint[2] = srgbToLin(vec3(0.071, 0.447, 0.416)); // #12726a
  rAuroraMint[3] = srgbToLin(vec3(0.180, 0.820, 0.643)); // #2ed1a4
  rAuroraMint[4] = srgbToLin(vec3(0.561, 0.941, 0.800)); // #8ff0cc
  rAuroraMint[5] = srgbToLin(vec3(0.847, 1.000, 0.941)); // #d8fff0

  vec3 rAuroraViolet[6];
  rAuroraViolet[0] = srgbToLin(vec3(0.020, 0.024, 0.078));
  rAuroraViolet[1] = srgbToLin(vec3(0.071, 0.039, 0.165)); // #120a2a
  rAuroraViolet[2] = srgbToLin(vec3(0.165, 0.082, 0.376)); // #2a1560
  rAuroraViolet[3] = srgbToLin(vec3(0.353, 0.184, 0.659)); // #5a2fa8
  rAuroraViolet[4] = srgbToLin(vec3(0.627, 0.400, 1.000)); // #a066ff
  rAuroraViolet[5] = srgbToLin(vec3(0.820, 0.680, 1.000));

  vec2 par = u_mouse * vec2(0.012, 0.008);
  float horizonY = 0.22;
  bool isSky = uv.y >= horizonY;
  float skyH = clamp((uv.y - horizonY) / (1.0 - horizonY), 0.0, 1.0);
  vec2 pSky = vec2((uv.x - 0.5) * aspect, uv.y);

  float mobileScale = smoothstep(0.55, 0.95, aspect);
  vec2 moonPos = vec2(mix(0.34, 0.38, mobileScale) * aspect, mix(0.91, 0.84, mobileScale)) + par * 0.45;
  vec2 sunCenter = vec2(-0.16 * aspect, horizonY + mix(-0.012, 0.062, wDawn));

  // Smooth 3-octave FBM cloud banks (large soft tonal fields)
  float cloudCoverage = mix(0.42, 0.74, wStorm);
  cloudCoverage = mix(cloudCoverage, 0.40, wDawn) + 0.06 * wObserve;

  vec2 cUV1 = vec2(uv.x * aspect * 1.65 + u_time * 0.010, uv.y * 2.4) + par;
  vec2 cUV2 = vec2(uv.x * aspect * 2.9 - u_time * 0.007, uv.y * 3.8) + par * 0.6;
  float nCloud1 = fbm(cUV1 + vec2(fbm(cUV1 + vec2(1.7, 9.2)), fbm(cUV1 + vec2(8.3, 2.8))));
  float nCloud2 = fbm(cUV2 + vec2(3.1, 5.4));
  float cloudCombined = mix(nCloud1, nCloud2, 0.35);
  float cloudMask = smoothstep(1.0 - cloudCoverage, 1.0 - cloudCoverage + 0.38, cloudCombined);
  cloudMask *= smoothstep(0.0, 0.14, skyH);

  float tone = 0.25;
  float beamMask = 0.0;
  float lightningMask = 0.0;
  float auroraMask = 0.0;
  float auroraVioletT = 0.0;
  float starMask = 0.0;
  float moonDiscMask = 0.0;
  float sunDiscMask = 0.0;
  float lhMask = 0.0;
  float lhStripe = 0.0;
  float lampMask = 0.0;
  float shipMask = 0.0;
  float shipSailMask = 0.0;
  float shipAlertMask = 0.0;
  float shipWinMask = 0.0;

  if (isSky) {
    // Keep sky tone mostly in 0.58..0.79 (3rd to 5th ramp entries, never hitting entry 5 in normal sky)
    float baseGrad = mix(0.75, 0.58, pow(skyH, 0.72));
    baseGrad += 0.03 * wObserve * pow(1.0 - skyH, 1.15);
    baseGrad += 0.02 * wControl * pow(1.0 - skyH, 1.20);
    baseGrad = mix(baseGrad, mix(0.68, 0.20, pow(skyH, 0.75)), wDawn);
    tone = baseGrad;

    // Cloud banks stay soft in mid-tones, reserving entry 5 for moon/lamp/beam/aurora/sun
    float cloudBright = mix(0.75, 0.54, wDawn) + 0.01 * wObserve + 0.02 * wStorm;
    tone = mix(tone, max(tone, cloudBright), cloudMask * (1.0 - 0.45 * wAurora));
    tone = min(tone, 0.75);

    // Stars: single bright pixel blocks + a few 5-block '+' shapes, slow twinkle
    float starVis = (1.0 - cloudMask * 0.85) * (1.0 - wDawn * 0.92) * smoothstep(0.04, 0.20, skyH);
    vec2 starGrid = floor(blockCoord / 20.0);
    float sRand = hash12(starGrid);
    if (sRand > 0.925 && starVis > 0.05) {
      vec2 starBlock = starGrid * 20.0 + floor(vec2(hash12(starGrid + 1.3), hash12(starGrid + 7.9)) * 16.0) + 2.0;
      vec2 dB = abs(blockCoord - starBlock);
      float period = mix(3.0, 7.0, fract(sRand * 23.1));
      float twinkle = 0.55 + 0.45 * sin(u_time * (6.28318 / period) + sRand * 62.8);
      if (sRand > 0.990) {
        if (dB.x + dB.y <= 1.0) {
          starMask = twinkle * starVis;
          tone = max(tone, 0.72 + 0.25 * starMask);
        }
      } else {
        if (dB.x < 0.5 && dB.y < 0.5) {
          starMask = 0.85 * twinkle * starVis;
          tone = max(tone, 0.65 + 0.28 * starMask);
        }
      }
    }

    // Crescent moon at pixel-block resolution + soft dithered halo
    float moonVis = 1.0 - smoothstep(4.8, 5.5, u_scene);
    if (moonVis > 0.01) {
      float dMoon = length(pSky - moonPos);
      float moonHalo = exp(-dMoon * mix(16.0, 11.0, mobileScale)) * mix(0.20, 0.34, mobileScale) * (1.0 - cloudMask * 0.35);
      tone += moonHalo * moonVis;

      float dCut = length(pSky - (moonPos + vec2(0.020, 0.010)));
      if (dMoon <= 0.030 && dCut >= 0.025) {
        moonDiscMask = moonVis;
        tone = max(tone, 0.96);
      }
    }

    // Sunrise (First light composition preserved, quantized into Dawn ramp)
    if (wDawn > 0.01) {
      float dSun = length(pSky - sunCenter);
      float sunHalo = exp(-dSun * 7.5) * 0.44;
      float horizonGlow = exp(-pow(skyH / 0.14, 1.5)) * 0.30;
      tone += (sunHalo + horizonGlow) * wDawn;
      if (dSun <= 0.025) {
        sunDiscMask = wDawn;
        tone = max(tone, 0.96);
      }
    }

    // Aurora curtains (composition preserved, quantized into Mint/Violet ramps)
    if (wAurora > 0.01) {
      float waveY = 0.38 + 0.055 * sin(uv.x * 5.0 + u_time * 0.22) + 0.045 * fbm(vec2(uv.x * 2.2 + u_time * 0.05, 1.3));
      float dy = uv.y - waveY;
      float lowerEdge = smoothstep(-0.025, 0.025, dy);
      float verticalDecay = exp(-max(0.0, dy) * 2.1);
      float striation = smoothstep(0.28, 0.78, fbm(vec2(uv.x * 44.0 + u_time * 0.04, uv.y * 0.35 - u_time * 0.08)));
      float slowMod = 0.55 + 0.45 * fbm(vec2(uv.x * 3.0 - u_time * 0.06, 4.1));
      float coreRibbon = exp(-abs(dy - 0.01) * 26.0) * 0.55;
      float curtain = clamp((coreRibbon + verticalDecay * striation * 0.85) * lowerEdge * slowMod * wAurora, 0.0, 0.95);

      tone = mix(tone, max(tone, 0.35 + curtain * 0.65), curtain);
      auroraMask = curtain;
      auroraVioletT = smoothstep(0.14, 0.42, dy);
    }

    // Storm rain & amber lightning (Detect)
    if (wStorm > 0.01) {
      vec2 rainUV = vec2((uv.x + uv.y * 0.18) * 110.0, uv.y * 30.0 + u_time * 9.0);
      float rain = smoothstep(0.92, 0.99, noise(rainUV)) * wStorm * 0.16;
      tone += rain;

      float lPhase = fract(u_time * 0.28);
      float flash = exp(-lPhase * 18.0) * smoothstep(0.26, 0.20, lPhase) * wStorm;
      tone += flash * 0.22;

      vec2 boltTop = vec2(0.24 * aspect, 0.88);
      vec2 boltMid = vec2(0.20 * aspect + 0.03 * sin(floor(u_time * 0.28) * 7.0), 0.56);
      vec2 boltBot = vec2(0.26 * aspect, horizonY);
      float dBolt = min(sdSegment(pSky, boltTop, boltMid), sdSegment(pSky, boltMid, boltBot));
      float dBranch = sdSegment(pSky, boltMid, boltMid + vec2(-0.08, -0.14));
      float boltMask = smoothstep(0.008, 0.0015, min(dBolt, dBranch)) * flash;
      tone += boltMask * 0.85;
      lightningMask = clamp(boltMask + flash * 0.35, 0.0, 1.0);
    }
  } else {
    // Sea below horizon: perspective wave bands + shimmer + reflection column
    float seaD = clamp((horizonY - uv.y) / horizonY, 0.0, 1.0);
    float persp = 1.0 / (seaD + 0.08);
    float wave = sin(uv.x * 24.0 + persp * 2.1 + u_time * 1.2) * 0.5 + 0.5;
    float shimmer = sin(uv.x * 58.0 - persp * 1.4 + u_time * 2.1) * 0.5 + 0.5;
    float waveBand = smoothstep(0.42, 0.95, wave) * (0.12 + 0.12 * (1.0 - seaD)) + shimmer * 0.06;
    tone = 0.48 + waveBand * (1.0 + 0.25 * wStorm);

    float horizGlow = exp(-seaD * 12.0) * (0.10 + 0.16 * wDawn);
    tone += horizGlow;

    float reflX = mix(moonPos.x, sunCenter.x, wDawn);
    float reflDist = abs(pSky.x - reflX);
    float reflWidth = 0.028 + seaD * 0.095 + 0.016 * sin(persp * 3.0 + u_time * 1.8);
    float reflCol = exp(-(reflDist * reflDist) / (reflWidth * reflWidth)) * (0.45 + 0.35 * wave);
    float reflVis = mix(1.0 - smoothstep(4.8, 5.5, u_scene), 0.90, wDawn);
    tone += reflCol * reflVis * 0.34;

    if (wAurora > 0.01) {
      float aRefl = fbm(vec2(uv.x * 6.0, seaD * 4.0 - u_time * 0.25)) * (1.0 - seaD * 0.6) * wAurora;
      tone += aRefl * 0.26;
      auroraMask = max(auroraMask, aRefl * 0.55);
    }
    tone = mix(min(tone, 0.55), min(tone, 0.72), wDawn);
  }

  // Continuous lighthouse beam across ALL scenes:
  // Night 1.0, Observe 1.0, Detect 0.8, Control 1.0, Aurora 0.55, Dawn 0.35
  float beamBright = 1.0;
  beamBright = mix(beamBright, 0.80, wStorm);
  beamBright = mix(beamBright, 1.00, wControl);
  beamBright = mix(beamBright, 0.55, wAurora);
  beamBright = mix(beamBright, 0.35, wDawn);

  vec2 lhBase = vec2(0.84, horizonY);
  float towerH = 0.125;
  vec2 lampPos = vec2(lhBase.x, horizonY + towerH);

  // Red alert ship (i == 1) position for lock between u = 2.95 and 3.9
  float ship1X = fract(0.12 + 0.21 + u_time * 0.004);
  float ship1Y = horizonY - 0.024 - 0.038;
  vec2 lockDir = normalize(vec2((ship1X - lampPos.x) * aspect, ship1Y - lampPos.y));
  float sweepAngle = sin(u_time * (6.28318 / 14.0)) * 0.08 - 0.24;
  vec2 sweepDir = normalize(vec2(-0.94, sweepAngle));
  float lockW = smoothstep(2.95, 3.15, u_scene) * (1.0 - smoothstep(3.70, 3.90, u_scene));
  vec2 beamDir = normalize(mix(sweepDir, lockDir, lockW));

  vec2 toPix = vec2((uv.x - lampPos.x) * aspect, uv.y - lampPos.y);
  float proj = dot(toPix, beamDir);
  float perp = length(toPix - beamDir * max(0.0, proj));
  float beamCone = smoothstep(0.0, 0.045, proj) * (1.0 - smoothstep(0.015 + proj * 0.13, 0.048 + proj * 0.24, perp)) * exp(-proj * mix(9.5, 3.2, mobileScale));
  float dLamp = length(toPix);
  float lampGlow = exp(-dLamp * mix(80.0, 36.0, mobileScale));

  beamMask = smoothstep(0.06, 0.75, (beamCone * mix(0.18, 0.48, mobileScale) + lampGlow * mix(0.22, 0.85, mobileScale)) * beamBright) * u_dim;
  tone += (beamCone * mix(0.06, 0.24, mobileScale) + lampGlow * mix(0.10, 0.55, mobileScale)) * beamBright;

  // Lighthouse island & tower evaluated at pixel-block resolution
  float rockNoise = 0.008 * noise(vec2(uv.x * 75.0, 3.1)) + 0.005 * noise(vec2(uv.x * 160.0, 9.4));
  float islandHeight = 0.022 * exp(-pow((uv.x - lhBase.x) / 0.048, 2.0)) + rockNoise * smoothstep(0.075, 0.02, abs(uv.x - lhBase.x));
  if (uv.y >= horizonY - 0.006 && uv.y <= horizonY - 0.006 + islandHeight) {
    lhMask = 1.0;
  }
  float towerY = (uv.y - horizonY) / towerH;
  if (towerY >= 0.0 && towerY <= 1.0) {
    float halfW = mix(0.013, 0.007, towerY);
    if (abs(uv.x - lhBase.x) <= halfW) {
      lhMask = 1.0;
      lhStripe = step(0.5, fract(towerY * 4.0));
    }
  }
  if (dLamp <= 0.0075) {
    lampMask = 1.0;
    tone = max(tone, 0.95);
  }

  // 4 drifting ships at pixel-block resolution
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float sx = fract(0.12 + fi * 0.21 + u_time * (0.003 + fi * 0.001));
    float sy = horizonY - 0.024 - fi * 0.038;
    float scale = 0.72 + fi * 0.16;
    vec2 sp = vec2((uv.x - sx) * aspect, uv.y - sy) / scale;

    float hullHalf = mix(0.010, 0.016, clamp((sp.y + 0.004) / 0.008, 0.0, 1.0));
    bool inHull = sp.y >= -0.004 && sp.y <= 0.004 && abs(sp.x) <= hullHalf;
    float sailW = 0.010 * (1.0 - clamp(sp.y / 0.022, 0.0, 1.0));
    bool inSail = sp.y >= 0.004 && sp.y <= 0.024 && abs(sp.x - 0.002) <= sailW;
    bool inWin = inHull && length(sp - vec2(0.003, 0.0)) <= 0.0026;

    if (inHull) {
      shipMask = 1.0;
      if (i == 1 && wStorm > 0.15) {
        shipAlertMask = (0.55 + 0.45 * sin(u_time * 6.0)) * wStorm;
      }
    }
    if (inSail) {
      shipSailMask = 1.0;
      if (i == 1 && wStorm > 0.15) {
        shipAlertMask = (0.55 + 0.45 * sin(u_time * 6.0)) * wStorm;
      }
    }
    if (inWin) {
      shipWinMask = 1.0;
    }
  }

  // Soft edge vignette & FAQ dimming (u_dim = 0.65 over #faq)
  float vig = 1.0 - 0.10 * dot(uv - 0.5, uv - 0.5);
  tone = clamp(tone * vig * u_dim, 0.06, 1.0);

  // Scene fade-in over first 0.6s
  tone *= u_sceneFade;

  // Blend accent ramps into scene ramp BEFORE dithering
  vec3 activeRamp[6];
  for (int i = 0; i < 6; i++) {
    activeRamp[i] = baseRamp[i];
  }

  if (auroraMask > 0.001) {
    vec3 rAur[6];
    for (int i = 0; i < 6; i++) {
      rAur[i] = mix(rAuroraMint[i], rAuroraViolet[i], auroraVioletT);
    }
    mixRamp(activeRamp, rAur, clamp(auroraMask * 1.15, 0.0, 1.0));
  }

  if (beamMask > 0.001) {
    mixRamp(activeRamp, rBeam, clamp(beamMask, 0.0, 1.0));
  }

  if (lightningMask > 0.001) {
    mixRamp(activeRamp, rLightning, clamp(lightningMask, 0.0, 1.0));
  }

  // Single Bayer 8x8 pixel-block dither pass
  vec3 colLin = ditherRamp(tone, activeRamp, blockCoord);

  // Analytic crisp pixel-block features
  if (starMask > 0.01) {
    vec3 starCol = srgbToLin(vec3(1.000, 0.957, 0.863)); // #fff4dc
    if (starMask > b8(blockCoord)) {
      colLin = starCol;
    }
  }
  if (moonDiscMask > 0.01) {
    colLin = mix(colLin, srgbToLin(vec3(0.95, 0.97, 1.0)), moonDiscMask);
  }
  if (sunDiscMask > 0.01) {
    colLin = mix(colLin, srgbToLin(vec3(1.0, 0.72, 0.52)), sunDiscMask);
  }
  if (lhMask > 0.5) {
    vec3 lhCol = mix(srgbToLin(vec3(0.02, 0.04, 0.09)), srgbToLin(vec3(0.16, 0.24, 0.42)), lhStripe);
    colLin = lhCol;
  }
  if (lampMask > 0.5) {
    colLin = srgbToLin(vec3(1.000, 0.851, 0.541)); // #ffd98a
  }
  if (shipSailMask > 0.5) {
    colLin = mix(srgbToLin(vec3(0.45, 0.60, 0.90)), srgbToLin(vec3(1.0, 0.302, 0.369)), shipAlertMask);
  }
  if (shipMask > 0.5) {
    colLin = mix(srgbToLin(vec3(0.05, 0.09, 0.20)), srgbToLin(vec3(1.0, 0.302, 0.369)), shipAlertMask);
  }
  if (shipWinMask > 0.5) {
    colLin = srgbToLin(vec3(1.000, 0.851, 0.541)); // #ffd98a
  }

  // Wordmark dither-resolve boot (u_text texture sampled in block coords)
  if (u_drawText > 0.5) {
    if (uv.x >= u_textRect.x && uv.x <= u_textRect.z && uv.y >= u_textRect.y && uv.y <= u_textRect.w) {
      float tx = (uv.x - u_textRect.x) / max(u_textRect.z - u_textRect.x, 1e-4);
      float ty = 1.0 - (uv.y - u_textRect.y) / max(u_textRect.w - u_textRect.y, 1e-4);
      float textAlpha = texture(u_text, vec2(tx, ty)).a;
      float localBoot = clamp(u_boot * 1.35 - tx * 0.35, 0.0, 1.0);
      if (textAlpha * localBoot > b8(blockCoord)) {
        colLin = srgbToLin(vec3(0.957, 0.945, 0.918)); // #F4F1EA
      }
    }
  }

  fragColor = vec4(linToSrgb(colLin), 1.0);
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

    let disposed = false;
    let cleanupFn: (() => void) | undefined;

    const init = () => {
      if (disposed) return;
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

      // Wordmark 2D texture setup
      const textTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, textTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 0])
      );

      const uRes = gl.getUniformLocation(program, "u_resolution");
      const uCell = gl.getUniformLocation(program, "u_cellSize");
      const uTime = gl.getUniformLocation(program, "u_time");
      const uScene = gl.getUniformLocation(program, "u_scene");
      const uSceneFade = gl.getUniformLocation(program, "u_sceneFade");
      const uBoot = gl.getUniformLocation(program, "u_boot");
      const uDrawText = gl.getUniformLocation(program, "u_drawText");
      const uTextRect = gl.getUniformLocation(program, "u_textRect");
      const uText = gl.getUniformLocation(program, "u_text");
      const uDim = gl.getUniformLocation(program, "u_dim");
      const uMouse = gl.getUniformLocation(program, "u_mouse");

      const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const params = new URLSearchParams(window.location.search);
      const sceneOverride = params.get("scene");
      const hasOverride =
        sceneOverride !== null && !Number.isNaN(Number(sceneOverride));

      let width = 1;
      let height = 1;
      let dpr = 1;
      let cellCss = window.innerWidth < 700 ? 4 : 3;
      let targetScene = hasOverride ? Number(sceneOverride) : 0;
      let currentScene = targetScene;
      const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
      let rafId = 0;
      let lastActivityMs = performance.now();
      let lastFrameMs = 0;
      let slowFrames = 0;
      const bootStartMs = performance.now();
      let textReady = false;
      let bootCompleted = rm;
      let hoverStartMs = -1;
      let textRectUv: [number, number, number, number] = [0, 0, 0, 0];

      const h1El = document.querySelector<HTMLElement>("[data-hero-wordmark]");
      const heroInnerEl = document.querySelector<HTMLElement>(".hero-inner");

      const updateTextRect = () => {
        if (!h1El) return;
        const r = h1El.getBoundingClientRect();
        const vw = Math.max(window.innerWidth, 1);
        const vh = Math.max(window.innerHeight, 1);
        const u0 = r.left / vw;
        const u1 = r.right / vw;
        const v1 = 1 - r.top / vh;
        const v0 = 1 - r.bottom / vh;
        textRectUv = [u0, v0, u1, v1];
      };

      const uploadWordmarkTexture = () => {
        if (!h1El || rm) return;
        const r = h1El.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        const cs = getComputedStyle(h1El);
        const texDpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const tw = Math.max(1, Math.round(r.width * texDpr));
        const th = Math.max(1, Math.round(r.height * texDpr));

        const off = document.createElement("canvas");
        off.width = tw;
        off.height = th;
        const ctx = off.getContext("2d");
        if (!ctx) return;

        ctx.clearRect(0, 0, tw, th);
        ctx.scale(texDpr, texDpr);
        ctx.fillStyle = "#F4F1EA";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        if ("letterSpacing" in ctx) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
            cs.letterSpacing;
        }
        ctx.fillText("AgentAudit", r.width / 2, r.height / 2);

        gl.bindTexture(gl.TEXTURE_2D, textTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, off);
        updateTextRect();
        textReady = true;
      };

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
          const elTop = el.getBoundingClientRect().top + sy;
          const top = Math.max(0, elTop - vh * 0.25);
          anchors.push({
            scrollY: el.dataset.scene === "0" ? 0 : top,
            scene: startVal,
          });

          if (el.dataset.sceneEnd !== undefined) {
            const endVal = Number(el.dataset.sceneEnd);
            if (!Number.isNaN(endVal)) {
              const endY = Math.max(
                top + 1,
                elTop + el.offsetHeight - vh
              );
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

      const resize = () => {
        dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        cellCss = window.innerWidth < 700 || slowFrames >= 6 ? 4 : 3;
        width = Math.max(1, Math.floor(window.innerWidth * dpr));
        height = Math.max(1, Math.floor(window.innerHeight * dpr));
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
        computeSceneFromScroll();
        updateTextRect();
      };

      const computeDim = (sceneVal: number) => {
        // Ease in over FAQ anchor (5.5) and ease out toward Footer (6.0)
        const sIn = Math.max(0, Math.min(1, (sceneVal - 5.15) / 0.35));
        const sOut = 1 - Math.max(0, Math.min(1, (sceneVal - 5.70) / 0.30));
        const smoothIn = sIn * sIn * (3 - 2 * sIn);
        const smoothOut = sOut * sOut * (3 - 2 * sOut);
        return 1 - 0.35 * smoothIn * smoothOut;
      };

      const renderFrame = (
        timeSec: number,
        boot: number,
        sceneFade: number,
        drawText: boolean
      ) => {
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, textTex);
        gl.uniform1i(uText, 0);
        gl.uniform2f(uRes, width, height);
        gl.uniform1f(uCell, cellCss * dpr);
        gl.uniform1f(uTime, timeSec);
        gl.uniform1f(uScene, currentScene);
        gl.uniform1f(uSceneFade, sceneFade);
        gl.uniform1f(uBoot, boot);
        gl.uniform1f(uDrawText, drawText ? 1 : 0);
        gl.uniform4f(
          uTextRect,
          textRectUv[0],
          textRectUv[1],
          textRectUv[2],
          textRectUv[3]
        );
        gl.uniform1f(uDim, computeDim(currentScene));
        gl.uniform2f(uMouse, mouse.x, mouse.y);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };

      const loop = (ms: number) => {
        if (document.hidden) {
          rafId = 0;
          return;
        }
        rafId = window.requestAnimationFrame(loop);

        const idle = ms - lastActivityMs > 2000;
        if (idle && ms - lastFrameMs < 33) {
          return;
        }
        if (lastFrameMs > 0 && !idle) {
          const dt = ms - lastFrameMs;
          if (dt > 22 && dt < 200) {
            slowFrames++;
            if (slowFrames === 6 && cellCss < 4) {
              cellCss = 4;
            }
          }
        }
        lastFrameMs = ms;

        const bootElapsed = ms - bootStartMs;
        const sceneFade = rm ? 1 : Math.min(1, bootElapsed / 600);

        let boot = 1;
        let drawText = false;

        if (!rm && textReady) {
          if (!bootCompleted) {
            const p = Math.min(1, bootElapsed / 1400);
            boot = 1 - Math.pow(1 - p, 3);
            drawText = true;
            if (p >= 1) {
              bootCompleted = true;
              heroInnerEl?.classList.add("boot-done");
            }
          } else {
            const postElapsed = bootElapsed - 1400;
            if (postElapsed < 200) {
              boot = 1;
              drawText = true;
            } else if (hoverStartMs >= 0) {
              const hp = (ms - hoverStartMs) / 500;
              if (hp < 1) {
                boot = 1 - 0.45 * Math.sin(hp * Math.PI);
                drawText = true;
              } else {
                hoverStartMs = -1;
                heroInnerEl?.classList.remove("re-dither");
              }
            }
          }
        }

        mouse.x += (mouse.tx - mouse.x) * 0.06;
        mouse.y += (mouse.ty - mouse.y) * 0.06;
        currentScene += (targetScene - currentScene) * 0.14;
        renderFrame(ms * 0.001, boot, sceneFade, drawText);
      };

      const onScroll = () => {
        lastActivityMs = performance.now();
        computeSceneFromScroll();
        updateTextRect();
        if (rm) {
          currentScene = targetScene;
          renderFrame(2.0, 1.0, 1.0, false);
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        lastActivityMs = performance.now();
        mouse.tx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        mouse.ty = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      };

      const onResize = () => {
        lastActivityMs = performance.now();
        resize();
        if (textReady && !rm) uploadWordmarkTexture();
        if (rm) {
          currentScene = targetScene;
          renderFrame(2.0, 1.0, 1.0, false);
        }
      };

      const onVisibilityChange = () => {
        if (!document.hidden && !rm && !rafId) {
          lastActivityMs = performance.now();
          rafId = window.requestAnimationFrame(loop);
        }
      };

      const onWordmarkEnter = () => {
        if (rm || !bootCompleted) return;
        lastActivityMs = performance.now();
        hoverStartMs = performance.now();
        heroInnerEl?.classList.add("re-dither");
        if (!textReady) uploadWordmarkTexture();
      };

      resize();
      if (rm) {
        heroInnerEl?.classList.add("boot-done");
      } else {
        document.fonts.ready.then(() => {
          if (!disposed) uploadWordmarkTexture();
        });
      }

      h1El?.addEventListener("pointerenter", onWordmarkEnter);
      window.addEventListener("resize", onResize);
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("visibilitychange", onVisibilityChange);

      if (rm) {
        currentScene = targetScene;
        renderFrame(2.0, 1.0, 1.0, false);
      } else {
        rafId = window.requestAnimationFrame(loop);
      }

      cleanupFn = () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        h1El?.removeEventListener("pointerenter", onWordmarkEnter);
        window.removeEventListener("resize", onResize);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        gl.deleteTexture(textTex);
        gl.deleteBuffer(vbo);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      };
    };

    const timerId = window.setTimeout(init, 0);

    return () => {
      disposed = true;
      window.clearTimeout(timerId);
      cleanupFn?.();
    };
  }, []);

  return <canvas id="bg" ref={canvasRef} aria-hidden="true" />;
}
