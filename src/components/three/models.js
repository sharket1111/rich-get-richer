// 🏢🧍 건물 디자인 & 사람 모델
// 모든 모델은 몇 가지 기본 도형(상자, 원기둥, 지붕, 뿔)을 조합해서 만들고,
// 같은 도형끼리 InstancedMesh 하나로 그려서 1000명이 있어도 가볍게 돌아감

import * as THREE from 'three';

// ───────── 기본 도형 ─────────

// 바닥이 y=0에 있는 1×1×1 상자
export function unitBox() {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
}

// 바닥이 y=0에 있는 원기둥 (지름 1, 높이 1)
export function unitCylinder() {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  g.translate(0, 0.5, 0);
  return g;
}

// 박공지붕 (삼각기둥): 바닥 1×1, 높이 1, 용마루는 x축 방향
export function unitRoof() {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0);
  s.lineTo(0.5, 0);
  s.lineTo(0, 1);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

// 뾰족탑
export function unitCone() {
  const g = new THREE.ConeGeometry(0.5, 1, 4);
  g.translate(0, 0.5, 0);
  return g;
}

export const PART_TYPES = ['win', 'plain', 'cyl', 'roof', 'cone'];

// ───────── 건물 디자인 (등급별 3종) ─────────
// 반환: [{ type, x, y, z, sx, sy, sz, color }]  (x, z는 집터 중심 기준, y는 땅 기준)

const P = (type, x, y, z, sx, sy, sz, color) => ({ type, x, y, z, sx, sy, sz, color });

export const DESIGN_NAMES = [
  ['컨테이너 집', '판잣집', '반지하'],
  ['빨간 지붕 빌라', '갈색 지붕 빌라', '옥상 물탱크 빌라'],
  ['판상형 아파트', '계단식 아파트', '원통형 아파트'],
  ['왕관 타워', '쌍둥이 타워', '원통 타워'],
  ['황금 첨탑 빌딩', '3단 마천루', '링 타워'],
];

export function buildingParts(tier, variant, s, h) {
  switch (tier) {
    case 0:
      if (variant === 0) return [P('plain', 0, 0, 0, s * 0.95, h, s * 0.6, '#5f7a8c')];
      if (variant === 1) return [P('plain', 0, 0, 0, s, h * 0.7, s * 0.8, '#8a7f72'), P('roof', 0, h * 0.7, 0, s * 1.05, h * 0.45, s * 0.85, '#7c4a32')];
      return [P('plain', 0, 0, 0, s * 0.9, h, s * 0.9, '#6d717c'), P('plain', 0, h, 0, s * 0.95, 0.04, s * 0.95, '#4a4d55')];
    case 1:
      if (variant === 0) return [P('win', 0, 0, 0, s, h * 0.72, s, '#e2c29c'), P('roof', 0, h * 0.72, 0, s * 1.08, h * 0.34, s * 1.08, '#b5523b')];
      if (variant === 1) return [P('win', 0, 0, 0, s, h * 0.72, s, '#ece3d4'), P('roof', 0, h * 0.72, 0, s * 1.08, h * 0.34, s * 1.08, '#6b4a3a')];
      return [
        P('win', 0, 0, 0, s, h, s, '#cfa77f'),
        P('plain', 0, h, 0, s * 1.04, 0.05, s * 1.04, '#8f6e4d'),
        P('cyl', s * 0.2, h + 0.05, s * 0.15, s * 0.28, 0.22, s * 0.28, '#3e7fc2'),
      ];
    case 2:
      if (variant === 0) return [P('win', 0, 0, 0, s, h, s * 0.75, '#b4cdee'), P('plain', 0, h, 0, s * 1.02, 0.08, s * 0.78, '#8ea4c2')];
      if (variant === 1) return [P('win', 0, 0, 0, s, h * 0.7, s, '#c9d6e3'), P('win', 0, h * 0.7, 0, s * 0.72, h * 0.3, s * 0.72, '#c9d6e3')];
      return [P('cyl', 0, 0, 0, s, h, s, '#a9c4e0'), P('cyl', 0, h, 0, s * 1.06, 0.08, s * 1.06, '#7f97b5')];
    case 3:
      if (variant === 0) return [P('win', 0, 0, 0, s, h, s, '#5d9cf0'), P('plain', 0, h, 0, s * 1.1, 0.22, s * 1.1, '#2f5e9e'), P('plain', 0, h + 0.22, 0, s * 0.5, 0.25, s * 0.5, '#2f5e9e')];
      if (variant === 1) return [P('win', -s * 0.27, 0, 0, s * 0.46, h, s * 0.9, '#4f86d6'), P('win', s * 0.27, 0, 0, s * 0.46, h * 0.8, s * 0.9, '#4f86d6')];
      return [P('cyl', 0, 0, 0, s, h, s, '#6aa8f2'), P('cone', 0, h, 0, s * 0.45, 0.7, s * 0.45, '#2f5e9e')];
    default:
      if (variant === 0) return [P('win', 0, 0, 0, s, h, s, '#ffd15c'), P('cone', 0, h, 0, s * 0.3, 1.8, s * 0.3, '#fff3b0')];
      if (variant === 1)
        return [
          P('win', 0, 0, 0, s, h * 0.55, s, '#f4c04e'),
          P('win', 0, h * 0.55, 0, s * 0.78, h * 0.3, s * 0.78, '#f4c04e'),
          P('win', 0, h * 0.85, 0, s * 0.55, h * 0.15, s * 0.55, '#f4c04e'),
          P('cone', 0, h, 0, s * 0.2, 1.4, s * 0.2, '#fff3b0'),
        ];
      return [P('cyl', 0, 0, 0, s, h, s, '#ffd877'), P('cyl', 0, h * 0.66, 0, s * 1.18, 0.16, s * 1.18, '#b0841c'), P('cone', 0, h, 0, s * 0.3, 2, s * 0.3, '#fff3b0')];
  }
}

// 시민마다 고정된 디자인 번호 (등급이 바뀌면 그 등급 안에서 다시 정해짐)
export function designVariant(look, tier) {
  let h = (look * 2654435761 + tier * 40503) >>> 0;
  h ^= h >>> 15;
  return h % 3;
}

// 모든 창문 재질이 같이 쓰는 값: uNight (0=낮, 1=밤) → 밤에는 창문 불이 켜짐
export const sharedUniforms = { uNight: { value: 0 } };

// 건물 재질: 셰이더로 창문 무늬를 그려줌 (높이가 바뀌어도 창문 크기는 그대로)
export function makeWindowMaterial(withWindows) {
  const mat = new THREE.MeshLambertMaterial();
  if (!withWindows) return mat;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = sharedUniforms.uNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying float vSide;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 wPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wPos = instanceMatrix * wPos;
        #endif
        vWPos = (modelMatrix * wPos).xyz;
        vSide = 1.0 - abs(normal.y);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying float vSide;\nuniform float uNight;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.8, 0.45) * litWin * uNight * 1.2;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float fy = fract(vWPos.y * 2.4);
        float fx = fract((vWPos.x + vWPos.z) * 3.2);
        float win = step(0.3, fy) * step(fy, 0.72) * step(0.25, fx) * step(fx, 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.22, 0.32), win * step(0.5, vSide) * 0.72);
        // 창문마다 랜덤으로 불이 켜짐 (밤)
        vec2 cell = floor(vec2((vWPos.x + vWPos.z) * 3.2, vWPos.y * 2.4));
        float rnd = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        float litWin = win * step(0.5, vSide) * step(0.42, rnd);`,
      );
  };
  return mat;
}

// ───────── 사람 (복셀 스타일) ─────────

const SKIN = ['#f5d0b0', '#e8b894', '#d29a72', '#b07a55', '#8a5a3c'];
const HAIR = ['#1f1a17', '#3b2a20', '#5a3d27', '#8a6a3d', '#c9a265', '#2b2b33'];
const PANTS = ['#2f3b52', '#3f4a5e', '#252a33', '#4b5a3a', '#5d4a3a', '#7a8597'];
const HAT_SECTORS = { gig: '#e24d8b', factory: '#f2c14e' };

const pick = (arr, n) => arr[Math.abs(n) % arr.length];

// 사람 한 명의 부위별 색
export function personColors(look, sector, sectorColor, age) {
  return {
    skin: pick(SKIN, look),
    hair: age >= 62 ? (look % 2 ? '#d9d9de' : '#b8b8c0') : pick(HAIR, look >> 3),
    shirt: sectorColor,
    pants: pick(PANTS, look >> 6),
    hat: HAT_SECTORS[sector] ?? null, // 배달 헬멧, 공장 안전모
  };
}

// 부위 정의: [이름, 피벗(x,y,z), 크기(w,h,d), 색 키, 흔들림 종류]
// 팔·다리는 위쪽(어깨·엉덩이)을 축으로 앞뒤로 흔들림
export const PERSON_PARTS = [
  ['legL', [-0.035, 0.17, 0], [0.055, 0.17, 0.06], 'pants', 'leg+'],
  ['legR', [0.035, 0.17, 0], [0.055, 0.17, 0.06], 'pants', 'leg-'],
  ['torso', [0, 0.17, 0], [0.14, 0.17, 0.08], 'shirt', null],
  ['armL', [-0.095, 0.33, 0], [0.045, 0.15, 0.05], 'shirt', 'arm-'],
  ['armR', [0.095, 0.33, 0], [0.045, 0.15, 0.05], 'shirt', 'arm+'],
  ['head', [0, 0.34, 0], [0.12, 0.12, 0.12], 'skin', null],
  ['hair', [0, 0.44, -0.005], [0.13, 0.04, 0.13], 'hair', null],
];

const tmpA = new THREE.Matrix4();
const tmpB = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);

// 한 부위의 최종 행렬 = 몸 위치·방향 × 피벗 이동 × 흔들림 회전 × 크기
// 팔·다리는 피벗(위쪽)에서 아래로 매달린 모양, 나머지는 피벗에서 위로 쌓임
export function partMatrix(out, base, part, swing, scale = 1) {
  const [, pivot, size, , kind] = part;
  out.copy(base);
  tmpA.makeTranslation(pivot[0] * scale, pivot[1] * scale, pivot[2] * scale);
  out.multiply(tmpA);
  if (kind) {
    const sign = kind.endsWith('+') ? 1 : -1;
    const amp = kind.startsWith('arm') ? 0.8 : 1;
    tmpQ.setFromAxisAngle(AXIS_X, swing * sign * amp);
    tmpA.makeRotationFromQuaternion(tmpQ);
    out.multiply(tmpA);
    tmpB.makeTranslation(0, -size[1] * scale, 0);
    out.multiply(tmpB);
  }
  tmpA.makeScale(size[0] * scale, size[1] * scale, size[2] * scale);
  return out.multiply(tmpA);
}

export function personBase(out, x, y, z, yaw, bob = 0) {
  tmpQ.setFromAxisAngle(AXIS_Y, yaw);
  return out.compose(new THREE.Vector3(x, y + bob, z), tmpQ, new THREE.Vector3(1, 1, 1));
}
