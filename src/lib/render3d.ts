/**
 * Studio WebGL2 analytical ray-cast impostor renderer for molecules and Martini 3 beads.
 * Zero external dependencies. Features linear-space PBR GGX shading, per-pixel analytical
 * sphere-to-sphere Ambient Occlusion, ACES Filmic tone mapping, split-color 3D bond cylinders,
 * anti-aliased optical Fresnel glass bead shells, periodic box lines, and a soft studio shadow.
 */
import { familyColour } from "./colours";
import { elementColour, waterColour } from "./scene3d";

export type RGB = [number, number, number];

/** Maximum sphere occluders uploaded for per-pixel analytical Ambient Occlusion. */
export const MAX_OCCLUDERS = 96;

/** Converts a #rrggbb hex string into normalized [0..1] RGB floats. */
export function hexToRgb(hex: string): RGB {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) {
    throw new Error(`expected a #rrggbb color, received "${hex}"`);
  }
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

const STUDIO_CPK: Record<number, [light: string, dark: string]> = {
  1: ["#cbd5e1", "#e2e8f0"],
  6: ["#475569", "#6e7b8f"],
  7: ["#2563eb", "#60a5fa"],
  8: ["#dc2626", "#f87171"],
  9: ["#16a34a", "#4ade80"],
  15: ["#ea580c", "#fb923c"],
  16: ["#ca8a04", "#facc15"],
  17: ["#15803d", "#4ade80"],
  35: ["#9a3412", "#c2410c"],
  53: ["#7e22ce", "#a855f7"],
};

/** Studio CPK palette for single-molecule atoms; falls back to scene3d elementColour for other elements. */
export function studioElementColor(element: number, dark: boolean): string {
  const pair = STUDIO_CPK[element];
  return pair ? pair[dark ? 1 : 0] : elementColour(element, dark);
}

/**
 * Martini 3 bead color: uses familyColour when bead type metadata is available (single-molecule views),
 * otherwise falls back to the standard element/water/lost/molecule color logic.
 */
export function studioBeadColor(
  type: string | undefined,
  element: number,
  water: boolean,
  isLost: boolean,
  carbonHex: string,
  dark: boolean,
): string {
  if (isLost) return dark ? "#b08a5a" : "#b98a50";
  if (water) return waterColour(dark);
  if (type) {
    try {
      const fam = familyColour(type);
      return dark ? fam.fillDark : fam.fill;
    } catch {
      // Unknown bead family: fall through to element coloring.
    }
  }
  return element === 6 || element === 0 ? carbonHex : elementColour(element, dark);
}

export interface ProjectionParams {
  eye: number;
  unit: number;
  fx: number;
  fy: number;
  near: number;
  far: number;
}

/**
 * The zoom a view starts with on a stage of this size: the one that is wanted, unless a system lying across the
 * stage would then be cut at the sides, as on a phone where the stage is taller than wide. Sizes in pixels.
 */
export function fitZoom(wanted: number, width: number, height: number): number {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  // projectParams draws the reach of the system as 0.46 of the shorter side times the zoom; 0.45 of the width leaves a margin
  return Math.min(wanted, (0.45 * safeW) / (0.46 * Math.min(safeW, safeH)));
}

/**
 * Camera projection parameters matching SceneView's turned(yaw, pitch) projection:
 *   grow = eye / (eye - z)
 *   ndcX = fx * x / (eye - z),  ndcY = fy * y / (eye - z)
 */
export function projectParams(
  width: number,
  height: number,
  reach: number,
  zoom: number,
): ProjectionParams {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const safeReach = Math.max(0.05, reach);
  const eye = 6 * safeReach;
  const unit = (0.46 * Math.min(safeW, safeH) * zoom) / safeReach;
  return {
    eye,
    unit,
    fx: (2 * eye * unit) / safeW,
    fy: (2 * eye * unit) / safeH,
    near: 0.25 * safeReach,
    far: 14 * safeReach,
  };
}

export interface RenderFrameData {
  width: number;
  height: number;
  pixel: number;
  proj: ProjectionParams;
  reach: number;
  dark: boolean;
  bg: RGB;
  /** 0 = solid beads, 1 = atoms with crystal glass bead shells */
  mix: number;
  showShadow: boolean;
  /** flat camera-space sphere arrays: x, y, z, r, cr, cg, cb, gloss (8 floats/instance) */
  opaqueSpheres: Float32Array;
  opaqueSphereCount: number;
  /** flat camera-space cylinder arrays: ax, ay, az, bx, by, bz, r, ar, ag, ab, br, bg, bb (13 floats/instance) */
  cylinders: Float32Array;
  cylinderCount: number;
  /** back-to-front sorted glass bead spheres: x, y, z, r, cr, cg, cb, alpha (8 floats/instance) */
  glassBeads: Float32Array;
  glassBeadCount: number;
  /** optional periodic box line endpoints: pairs of camera-space xyz (6 floats per segment) */
  boxSegments: Float32Array;
  boxSegmentCount: number;
  /** optional camera-space occluder spheres (x, y, z, r) for analytical Ambient Occlusion */
  occluders?: Float32Array;
  occluderCount?: number;
}

const SHADOW_VS = `#version 300 es
precision highp float;
in vec2 aCorner;
out vec2 vNdc;
void main() {
  vNdc = aCorner;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}
`;

const SHADOW_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform float uDark;
uniform float uZoom;
out vec4 fragColor;
void main() {
  float scale = clamp(0.88 + 0.14 * uZoom, 0.72, 1.35);
  vec2 p = vec2(vNdc.x / (0.62 * scale), (vNdc.y + 0.70) / (0.11 * scale));
  float d2 = dot(p, p);
  if (d2 > 1.0) discard;
  float falloff = pow(1.0 - d2, 2.2);
  float peak = mix(0.065, 0.24, uDark);
  float alpha = peak * falloff;
  vec3 col = mix(vec3(0.05, 0.08, 0.14), vec3(0.0, 0.0, 0.0), uDark);
  fragColor = vec4(col * alpha, alpha);
}
`;

const LINE_VS = `#version 300 es
precision highp float;
in vec3 aPos;
uniform float uEye;
uniform float uFx;
uniform float uFy;
uniform float uNear;
uniform float uFar;
void main() {
  float d = max(uNear, uEye - aPos.z);
  vec2 ndc = vec2(aPos.x * uFx / d, aPos.y * uFy / d);
  float z = clamp((d - uNear) / (uFar - uNear), 0.0, 1.0) * 2.0 - 1.0;
  gl_Position = vec4(ndc, z, 1.0);
}
`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec3 uColor;
uniform float uAlpha;
out vec4 fragColor;
void main() {
  fragColor = vec4(uColor * uAlpha, uAlpha);
}
`;

const SPHERE_VS = `#version 300 es
precision highp float;
in vec2 aCorner;
in vec3 aCenter;
in float aRadius;
in vec3 aColor;
in float aParam;

uniform float uEye;
uniform float uFx;
uniform float uFy;
uniform float uNear;

out vec2 vNdc;
flat out vec3 vCenter;
flat out float vRadius;
flat out vec3 vColor;
flat out float vParam;

void main() {
  float d = uEye - aCenter.z;
  float dMin = d - aRadius;
  if (dMin <= uNear * 0.5 || aRadius <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float dSafe = max(uNear, d);
  float dMinSafe = max(uNear, dMin);
  vec2 centerNdc = vec2(aCenter.x * uFx / dSafe, aCenter.y * uFy / dSafe);
  float padX = (aRadius + abs(aCenter.x) * aRadius / dSafe) * uFx / dMinSafe * 1.12;
  float padY = (aRadius + abs(aCenter.y) * aRadius / dSafe) * uFy / dMinSafe * 1.12;
  vec2 ndc = centerNdc + aCorner * vec2(padX, padY);
  vNdc = ndc;
  vCenter = aCenter;
  vRadius = aRadius;
  vColor = aColor;
  vParam = aParam;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const PBR_COMMON = `
const float PI = 3.14159265;
const int MAX_OCCL = ${MAX_OCCLUDERS};

float sphereAO(vec3 P, vec3 N, vec3 selfCenter, float isSphere, int occlCount, vec4 occl[MAX_OCCL]) {
  if (occlCount <= 0) return 1.0;
  float occ = 0.0;
  for (int i = 0; i < MAX_OCCL; i++) {
    if (i >= occlCount) break;
    vec3 sc = occl[i].xyz;
    if (isSphere > 0.5 && dot(sc - selfCenter, sc - selfCenter) < 1e-7) continue;
    vec3 di = sc - P;
    float l2 = dot(di, di);
    if (l2 > 0.24 || l2 < 1e-7) continue;
    float l = sqrt(l2);
    float r = occl[i].w;
    float nl = dot(N, di / l);
    float h = l / max(r, 1e-4);
    float solid = max(0.0, nl) / max(h * h, 1.0);
    occ += solid;
  }
  return clamp(1.0 - occ * 0.72, 0.24, 1.0);
}

float D_GGX(float NdotH, float alpha) {
  float a2 = alpha * alpha;
  float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 1e-5);
}

float V_SmithGGX(float NdotV, float NdotL, float alpha) {
  float a2 = alpha * alpha;
  float gv = NdotL * sqrt(NdotV * NdotV * (1.0 - a2) + a2);
  float gl = NdotV * sqrt(NdotL * NdotL * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-5);
}

vec3 F_Schlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 evalStudioPBR(vec3 srgbBase, vec3 N, vec3 V, float ao, float gloss, float uDark) {
  vec3 albedo = pow(max(srgbBase, vec3(0.0)), vec3(2.2));
  float roughness = mix(0.40, 0.24, clamp(gloss, 0.0, 1.0));
  float alpha = roughness * roughness;
  vec3 F0 = vec3(0.045);
  float NdotV = max(dot(N, V), 1e-4);

  // Soft studio hemisphere ambient bounce (occluded in crevices)
  float hemi = 0.5 + 0.5 * N.y;
  vec3 ambLo = mix(vec3(0.14, 0.16, 0.20), vec3(0.09, 0.11, 0.16), uDark);
  vec3 ambHi = mix(vec3(0.44, 0.47, 0.52), vec3(0.32, 0.36, 0.44), uDark);
  vec3 color = albedo * mix(ambLo, ambHi, hemi) * ao;

  // Key softbox (warm top-left front)
  vec3 L1 = normalize(vec3(-0.55, 0.72, 0.65));
  vec3 H1 = normalize(L1 + V);
  float NdotL1 = max(dot(N, L1), 0.0);
  if (NdotL1 > 0.0) {
    float NdotH1 = max(dot(N, H1), 0.0);
    float VdotH1 = max(dot(V, H1), 0.0);
    vec3 F1 = F_Schlick(VdotH1, F0);
    vec3 spec1 = D_GGX(NdotH1, alpha) * V_SmithGGX(NdotV, NdotL1, alpha) * F1 * gloss;
    vec3 kD1 = (vec3(1.0) - F1);
    vec3 light1 = vec3(1.00, 0.975, 0.935) * 2.25;
    color += (kD1 * albedo / PI * ao + spec1) * light1 * NdotL1;
  }

  // Fill softbox (cool right)
  vec3 L2 = normalize(vec3(0.76, 0.22, 0.36));
  vec3 H2 = normalize(L2 + V);
  float NdotL2 = max(dot(N, L2), 0.0);
  if (NdotL2 > 0.0) {
    float NdotH2 = max(dot(N, H2), 0.0);
    float VdotH2 = max(dot(V, H2), 0.0);
    vec3 F2 = F_Schlick(VdotH2, F0);
    vec3 spec2 = D_GGX(NdotH2, max(alpha * 1.45, 0.08)) * V_SmithGGX(NdotV, NdotL2, max(alpha * 1.45, 0.08)) * F2 * gloss * 0.6;
    vec3 kD2 = (vec3(1.0) - F2);
    vec3 light2 = vec3(0.78, 0.88, 1.00) * 1.05;
    color += (kD2 * albedo / PI * ao + spec2) * light2 * NdotL2;
  }

  // Subtle rim lift so dark titanium-graphite carbons separate cleanly from dark obsidian
  float rim = pow(1.0 - NdotV, 3.2);
  vec3 rimCol = mix(vec3(0.65, 0.72, 0.84), vec3(0.55, 0.70, 0.92), uDark);
  color += rimCol * rim * mix(0.08, 0.22, uDark) * (0.45 + 0.55 * ao);

  return color;
}

vec3 acesToneMap(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
`;

const OPAQUE_SPHERE_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
flat in vec3 vCenter;
flat in float vRadius;
flat in vec3 vColor;
flat in float vParam; // gloss

uniform float uEye;
uniform float uFx;
uniform float uFy;
uniform float uNear;
uniform float uFar;
uniform float uReach;
uniform float uDark;
uniform vec3 uBg;
uniform float uUseA2C;
uniform int uOcclCount;
uniform vec4 uOccl[${MAX_OCCLUDERS}];

out vec4 fragColor;

${PBR_COMMON}

void main() {
  vec3 ro = vec3(0.0, 0.0, uEye);
  vec3 rd = normalize(vec3(vNdc.x / uFx, vNdc.y / uFy, -1.0));
  vec3 oc = ro - vCenter;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - vRadius * vRadius;
  float h = b * b - c;
  if (h < 0.0) discard;
  float dist = sqrt(h);
  float t = -b - dist;
  if (t <= 0.0) discard;

  vec3 P = ro + rd * t;
  float d = uEye - P.z;
  gl_FragDepth = clamp((d - uNear) / (uFar - uNear), 0.0, 1.0);

  vec3 N = normalize(P - vCenter);
  vec3 V = -rd;
  float ao = sphereAO(P, N, vCenter, 1.0, uOcclCount, uOccl);
  vec3 linCol = evalStudioPBR(vColor, N, V, ao, vParam, uDark);

  // Subtle linear depth fog toward canvas background
  vec3 bgLin = pow(max(uBg, vec3(0.0)), vec3(2.2));
  float fogT = 1.0 - clamp((P.z + uReach) / (2.0 * uReach), 0.0, 1.0);
  linCol = mix(linCol, bgLin, fogT * mix(0.10, 0.14, uDark));

  // ACES Filmic tone mapping + gamma encoding
  vec3 srgb = pow(acesToneMap(linCol), vec3(1.0 / 2.2));

  float cov = 1.0;
  if (uUseA2C > 0.5) {
    float w = max(fwidth(dist), 1e-4) * 1.25;
    cov = smoothstep(0.0, w, dist);
  }
  fragColor = vec4(clamp(srgb, 0.0, 1.0), cov);
}
`;

const GLASS_BEAD_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
flat in vec3 vCenter;
flat in float vRadius;
flat in vec3 vColor;
flat in float vParam; // opacity multiplier

uniform float uEye;
uniform float uFx;
uniform float uFy;
uniform float uNear;
uniform float uFar;
uniform float uDark;

out vec4 fragColor;

void main() {
  vec3 ro = vec3(0.0, 0.0, uEye);
  vec3 rd = normalize(vec3(vNdc.x / uFx, vNdc.y / uFy, -1.0));
  vec3 oc = ro - vCenter;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - vRadius * vRadius;
  float h = b * b - c;
  if (h < 0.0) discard;
  float dist = sqrt(h);
  float t = -b - dist;
  if (t <= 0.0) discard;

  vec3 P = ro + rd * t;
  float d = uEye - P.z;
  gl_FragDepth = clamp((d - uNear) / (uFar - uNear), 0.0, 1.0);

  vec3 N = normalize(P - vCenter);
  vec3 V = -rd;
  vec3 L1 = normalize(vec3(-0.55, 0.72, 0.65));
  vec3 L2 = normalize(vec3(0.76, 0.22, 0.36));
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);

  float ndotv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndotv, 2.1);
  float rimLine = pow(1.0 - ndotv, 5.6);
  float specKey = pow(max(dot(N, H1), 0.0), 128.0);
  float specSoft = pow(max(dot(N, H1), 0.0), 22.0);
  float specRim = pow(max(dot(N, H2), 0.0), 72.0);

  // Ultra-clear optical center so atoms inside stay razor-sharp
  float centerAlpha = mix(0.042, 0.032, uDark);
  float rimAlpha = mix(0.46, 0.42, uDark) * fresnel;
  float edgeAlpha = mix(0.50, 0.38, uDark) * rimLine;
  float specAlpha = specKey * 0.62 + specSoft * 0.07 + specRim * 0.16;

  // Analytical sub-pixel silhouette anti-aliasing (zero stair-stepping)
  float edgeW = max(fwidth(dist), 1e-4) * 1.45;
  float edgeAA = smoothstep(0.0, edgeW, dist);

  float outAlpha = clamp((centerAlpha + rimAlpha + edgeAlpha + specAlpha) * vParam, 0.0, 0.88) * edgeAA;

  float lightShade = 0.80 + 0.20 * max(dot(N, L1), 0.0);
  vec3 baseTint = vColor * lightShade;
  vec3 rimTint = mix(vColor * 0.52, mix(vColor, vec3(1.0), 0.46), uDark);
  vec3 bodyColor = mix(baseTint, rimTint, clamp(rimLine * 0.92 + fresnel * 0.38, 0.0, 1.0));
  vec3 glint = vec3(1.0, 0.995, 0.985) * (specKey * 0.96 + specSoft * 0.16) + vec3(0.84, 0.92, 1.0) * specRim * 0.55;
  vec3 finalColor = clamp(bodyColor + glint * (1.0 - bodyColor * 0.35), 0.0, 1.0);

  vec3 premul = min(finalColor * outAlpha, vec3(outAlpha));
  fragColor = vec4(premul, outAlpha);
}
`;

const CYLINDER_VS = `#version 300 es
precision highp float;
in vec2 aCorner;
in vec3 aPosA;
in vec3 aPosB;
in float aRadius;
in vec3 aColorA;
in vec3 aColorB;

uniform float uEye;
uniform float uFx;
uniform float uFy;
uniform float uNear;

out vec2 vNdc;
flat out vec3 vPosA;
flat out vec3 vPosB;
flat out float vRadius;
flat out vec3 vColorA;
flat out vec3 vColorB;

void main() {
  float dA = uEye - aPosA.z;
  float dB = uEye - aPosB.z;
  if (dA - aRadius <= uNear * 0.5 || dB - aRadius <= uNear * 0.5 || aRadius <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float dASafe = max(uNear, dA);
  float dBSafe = max(uNear, dB);
  float dAMin = max(uNear, dA - aRadius);
  float dBMin = max(uNear, dB - aRadius);

  vec2 ndcA = vec2(aPosA.x * uFx / dASafe, aPosA.y * uFy / dASafe);
  vec2 ndcB = vec2(aPosB.x * uFx / dBSafe, aPosB.y * uFy / dBSafe);

  float padAX = (aRadius + abs(aPosA.x) * aRadius / dASafe) * uFx / dAMin * 1.14;
  float padAY = (aRadius + abs(aPosA.y) * aRadius / dASafe) * uFy / dAMin * 1.14;
  float padBX = (aRadius + abs(aPosB.x) * aRadius / dBSafe) * uFx / dBMin * 1.14;
  float padBY = (aRadius + abs(aPosB.y) * aRadius / dBSafe) * uFy / dBMin * 1.14;

  vec2 lo = min(ndcA - vec2(padAX, padAY), ndcB - vec2(padBX, padBY));
  vec2 hi = max(ndcA + vec2(padAX, padAY), ndcB + vec2(padBX, padBY));
  vec2 t = aCorner * 0.5 + 0.5;
  vec2 ndc = mix(lo, hi, t);

  vNdc = ndc;
  vPosA = aPosA;
  vPosB = aPosB;
  vRadius = aRadius;
  vColorA = aColorA;
  vColorB = aColorB;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const CYLINDER_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
flat in vec3 vPosA;
flat in vec3 vPosB;
flat in float vRadius;
flat in vec3 vColorA;
flat in vec3 vColorB;

uniform float uEye;
uniform float uFx;
uniform float uFy;
uniform float uNear;
uniform float uFar;
uniform float uReach;
uniform float uDark;
uniform vec3 uBg;
uniform float uUseA2C;
uniform int uOcclCount;
uniform vec4 uOccl[${MAX_OCCLUDERS}];

out vec4 fragColor;

${PBR_COMMON}

void main() {
  vec3 ro = vec3(0.0, 0.0, uEye);
  vec3 rd = normalize(vec3(vNdc.x / uFx, vNdc.y / uFy, -1.0));

  vec3 ba = vPosB - vPosA;
  vec3 oc = ro - vPosA;
  float baba = dot(ba, ba);
  if (baba < 1e-8) discard;
  float bard = dot(ba, rd);
  float baoc = dot(ba, oc);
  float k2 = baba - bard * bard;
  float k1 = baba * dot(oc, rd) - baoc * bard;
  float k0 = baba * dot(oc, oc) - baoc * baoc - vRadius * vRadius * baba;
  float h = k1 * k1 - k2 * k0;
  if (h < 0.0 || abs(k2) < 1e-8) discard;
  float dist = sqrt(h);
  float t = (-k1 - dist) / k2;
  float y = baoc + t * bard;
  float u = y / baba;
  if (t <= 0.0 || u < 0.0 || u > 1.0) discard;

  vec3 P = ro + rd * t;
  float d = uEye - P.z;
  gl_FragDepth = clamp((d - uNear) / (uFar - uNear), 0.0, 1.0);

  vec3 N = normalize(oc + t * rd - ba * u);
  vec3 V = -rd;

  // Split element color sharply at bond midpoint + contact AO near sphere joints
  vec3 base = mix(vColorA, vColorB, smoothstep(0.47, 0.53, u));
  float jointAO = mix(0.62, 1.0, smoothstep(0.0, 0.30, min(u, 1.0 - u)));
  float envAO = sphereAO(P, N, vPosA, 0.0, uOcclCount, uOccl);
  vec3 linCol = evalStudioPBR(base, N, V, jointAO * envAO, 0.68, uDark);

  vec3 bgLin = pow(max(uBg, vec3(0.0)), vec3(2.2));
  float fogT = 1.0 - clamp((P.z + uReach) / (2.0 * uReach), 0.0, 1.0);
  linCol = mix(linCol, bgLin, fogT * mix(0.10, 0.14, uDark));

  vec3 srgb = pow(acesToneMap(linCol), vec3(1.0 / 2.2));

  float cov = 1.0;
  if (uUseA2C > 0.5) {
    float w = max(fwidth(dist), 1e-4) * 1.25;
    cov = smoothstep(0.0, w, dist);
  }
  fragColor = vec4(clamp(srgb, 0.0, 1.0), cov);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("failed to create WebGL2 shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? "unknown shader compile error";
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error("failed to create WebGL2 program");
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) ?? "unknown program link error";
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

export class WebGL2MolecularRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly hasA2C: boolean;
  private readonly quadBuf: WebGLBuffer;
  private readonly sphereBuf: WebGLBuffer;
  private readonly glassBuf: WebGLBuffer;
  private readonly cylBuf: WebGLBuffer;
  private readonly lineBuf: WebGLBuffer;

  private readonly shadowProg: WebGLProgram;
  private readonly lineProg: WebGLProgram;
  private readonly opaqueSphereProg: WebGLProgram;
  private readonly glassSphereProg: WebGLProgram;
  private readonly cylProg: WebGLProgram;

  private readonly shadowVao: WebGLVertexArrayObject;
  private readonly lineVao: WebGLVertexArrayObject;
  private readonly opaqueSphereVao: WebGLVertexArrayObject;
  private readonly glassSphereVao: WebGLVertexArrayObject;
  private readonly cylVao: WebGLVertexArrayObject;

  private readonly occlUpload = new Float32Array(MAX_OCCLUDERS * 4);
  private disposed = false;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    // Enable analytical alpha-to-coverage only when multisampling is active
    this.hasA2C = (gl.getParameter(gl.SAMPLES) as number) > 0;

    this.shadowProg = linkProgram(gl, SHADOW_VS, SHADOW_FS);
    this.lineProg = linkProgram(gl, LINE_VS, LINE_FS);
    this.opaqueSphereProg = linkProgram(gl, SPHERE_VS, OPAQUE_SPHERE_FS);
    this.glassSphereProg = linkProgram(gl, SPHERE_VS, GLASS_BEAD_FS);
    this.cylProg = linkProgram(gl, CYLINDER_VS, CYLINDER_FS);

    this.quadBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.sphereBuf = gl.createBuffer()!;
    this.glassBuf = gl.createBuffer()!;
    this.cylBuf = gl.createBuffer()!;
    this.lineBuf = gl.createBuffer()!;

    // Shadow VAO
    this.shadowVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.shadowVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const shLoc = gl.getAttribLocation(this.shadowProg, "aCorner");
    gl.enableVertexAttribArray(shLoc);
    gl.vertexAttribPointer(shLoc, 2, gl.FLOAT, false, 0, 0);

    // Line VAO
    this.lineVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    const lnLoc = gl.getAttribLocation(this.lineProg, "aPos");
    gl.enableVertexAttribArray(lnLoc);
    gl.vertexAttribPointer(lnLoc, 3, gl.FLOAT, false, 0, 0);

    // Sphere VAOs (shared layout: 8 floats = 32 bytes per instance)
    this.opaqueSphereVao = this.buildSphereVao(this.opaqueSphereProg, this.sphereBuf);
    this.glassSphereVao = this.buildSphereVao(this.glassSphereProg, this.glassBuf);

    // Cylinder VAO (13 floats = 52 bytes per instance)
    this.cylVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.cylVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const ccLoc = gl.getAttribLocation(this.cylProg, "aCorner");
    gl.enableVertexAttribArray(ccLoc);
    gl.vertexAttribPointer(ccLoc, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.cylBuf);
    const stride = 13 * 4;
    const setInst = (name: string, size: number, offsetFloats: number) => {
      const loc = gl.getAttribLocation(this.cylProg, name);
      if (loc < 0) return;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offsetFloats * 4);
      gl.vertexAttribDivisor(loc, 1);
    };
    setInst("aPosA", 3, 0);
    setInst("aPosB", 3, 3);
    setInst("aRadius", 1, 6);
    setInst("aColorA", 3, 7);
    setInst("aColorB", 3, 10);

    gl.bindVertexArray(null);
  }

  private buildSphereVao(prog: WebGLProgram, instanceBuf: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const cornerLoc = gl.getAttribLocation(prog, "aCorner");
    gl.enableVertexAttribArray(cornerLoc);
    gl.vertexAttribPointer(cornerLoc, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuf);
    const stride = 8 * 4;
    const setInst = (name: string, size: number, offsetFloats: number) => {
      const loc = gl.getAttribLocation(prog, name);
      if (loc < 0) return;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offsetFloats * 4);
      gl.vertexAttribDivisor(loc, 1);
    };
    setInst("aCenter", 3, 0);
    setInst("aRadius", 1, 3);
    setInst("aColor", 3, 4);
    setInst("aParam", 1, 7);
    return vao;
  }

  render(frame: RenderFrameData, zoom = 1): void {
    if (this.disposed) return;
    const gl = this.gl;
    const { proj, dark, bg, reach } = frame;

    gl.viewport(0, 0, frame.width, frame.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1.0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Prepare occluder buffer for analytical AO
    const occlCount = Math.min(MAX_OCCLUDERS, frame.occluderCount ?? 0);
    if (occlCount > 0 && frame.occluders) {
      this.occlUpload.set(frame.occluders.subarray(0, occlCount * 4));
    }

    // Pass 0A: Subtle studio contact shadow (single molecule without periodic box)
    if (frame.showShadow) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.shadowProg);
      gl.uniform1f(gl.getUniformLocation(this.shadowProg, "uDark"), dark ? 1 : 0);
      gl.uniform1f(gl.getUniformLocation(this.shadowProg, "uZoom"), zoom);
      gl.bindVertexArray(this.shadowVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Pass 0B: Periodic box wireframe
    if (frame.boxSegmentCount > 0) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.lineProg);
      gl.uniform1f(gl.getUniformLocation(this.lineProg, "uEye"), proj.eye);
      gl.uniform1f(gl.getUniformLocation(this.lineProg, "uFx"), proj.fx);
      gl.uniform1f(gl.getUniformLocation(this.lineProg, "uFy"), proj.fy);
      gl.uniform1f(gl.getUniformLocation(this.lineProg, "uNear"), proj.near);
      gl.uniform1f(gl.getUniformLocation(this.lineProg, "uFar"), proj.far);
      const lineCol = dark ? [0.27, 0.31, 0.38] : [0.78, 0.82, 0.86];
      gl.uniform3f(gl.getUniformLocation(this.lineProg, "uColor"), lineCol[0], lineCol[1], lineCol[2]);
      gl.uniform1f(gl.getUniformLocation(this.lineProg, "uAlpha"), 0.85);
      gl.bindVertexArray(this.lineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, frame.boxSegments, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.LINES, 0, frame.boxSegmentCount * 2);
    }

    // Pass 1A/1B: Opaque PBR ray-cast spheres & split-color cylinders (with analytical A2C AA when MSAA active)
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (this.hasA2C) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);

    if (frame.opaqueSphereCount > 0) {
      gl.useProgram(this.opaqueSphereProg);
      this.setCommonUniforms(this.opaqueSphereProg, proj, reach, dark, bg, occlCount);
      gl.bindVertexArray(this.opaqueSphereVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sphereBuf);
      gl.bufferData(gl.ARRAY_BUFFER, frame.opaqueSpheres, gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frame.opaqueSphereCount);
    }

    if (frame.cylinderCount > 0) {
      gl.useProgram(this.cylProg);
      this.setCommonUniforms(this.cylProg, proj, reach, dark, bg, occlCount);
      gl.bindVertexArray(this.cylVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cylBuf);
      gl.bufferData(gl.ARRAY_BUFFER, frame.cylinders, gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frame.cylinderCount);
    }

    if (this.hasA2C) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

    // Pass 2: Optical anti-aliased Fresnel glass Martini 3 bead shells (sorted back-to-front)
    if (frame.glassBeadCount > 0) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.glassSphereProg);
      gl.uniform1f(gl.getUniformLocation(this.glassSphereProg, "uEye"), proj.eye);
      gl.uniform1f(gl.getUniformLocation(this.glassSphereProg, "uFx"), proj.fx);
      gl.uniform1f(gl.getUniformLocation(this.glassSphereProg, "uFy"), proj.fy);
      gl.uniform1f(gl.getUniformLocation(this.glassSphereProg, "uNear"), proj.near);
      gl.uniform1f(gl.getUniformLocation(this.glassSphereProg, "uFar"), proj.far);
      gl.uniform1f(gl.getUniformLocation(this.glassSphereProg, "uDark"), dark ? 1 : 0);
      gl.bindVertexArray(this.glassSphereVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.glassBuf);
      gl.bufferData(gl.ARRAY_BUFFER, frame.glassBeads, gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frame.glassBeadCount);
    }

    gl.bindVertexArray(null);
    gl.depthMask(true);
  }

  private setCommonUniforms(
    prog: WebGLProgram,
    proj: ProjectionParams,
    reach: number,
    dark: boolean,
    bg: RGB,
    occlCount: number,
  ): void {
    const gl = this.gl;
    gl.uniform1f(gl.getUniformLocation(prog, "uEye"), proj.eye);
    gl.uniform1f(gl.getUniformLocation(prog, "uFx"), proj.fx);
    gl.uniform1f(gl.getUniformLocation(prog, "uFy"), proj.fy);
    gl.uniform1f(gl.getUniformLocation(prog, "uNear"), proj.near);
    gl.uniform1f(gl.getUniformLocation(prog, "uFar"), proj.far);
    gl.uniform1f(gl.getUniformLocation(prog, "uReach"), reach);
    gl.uniform1f(gl.getUniformLocation(prog, "uDark"), dark ? 1 : 0);
    gl.uniform3f(gl.getUniformLocation(prog, "uBg"), bg[0], bg[1], bg[2]);
    gl.uniform1f(gl.getUniformLocation(prog, "uUseA2C"), this.hasA2C ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(prog, "uOcclCount"), occlCount);
    if (occlCount > 0) {
      gl.uniform4fv(gl.getUniformLocation(prog, "uOccl[0]"), this.occlUpload);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    gl.deleteBuffer(this.quadBuf);
    gl.deleteBuffer(this.sphereBuf);
    gl.deleteBuffer(this.glassBuf);
    gl.deleteBuffer(this.cylBuf);
    gl.deleteBuffer(this.lineBuf);
    gl.deleteVertexArray(this.shadowVao);
    gl.deleteVertexArray(this.lineVao);
    gl.deleteVertexArray(this.opaqueSphereVao);
    gl.deleteVertexArray(this.glassSphereVao);
    gl.deleteVertexArray(this.cylVao);
    gl.deleteProgram(this.shadowProg);
    gl.deleteProgram(this.lineProg);
    gl.deleteProgram(this.opaqueSphereProg);
    gl.deleteProgram(this.glassSphereProg);
    gl.deleteProgram(this.cylProg);
  }
}

/** Creates a WebGL2 molecular renderer for the given canvas, or returns null if unavailable. */
export function createWebGLRenderer(canvas: HTMLCanvasElement): WebGL2MolecularRenderer | null {
  try {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      depth: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    return new WebGL2MolecularRenderer(gl);
  } catch {
    return null;
  }
}
