// 🌍 시드 기반 지형 생성기 (마인크래프트 시드처럼 같은 시드 = 같은 맵)
// 바다, 해변, 평야, 농지, 숲, 산, 눈 덮인 봉우리, 강, 도시 3곳, 시골 마을을 만듦
// 렌더러(3D)와 엔진(집터 배정) 둘 다 이 결과를 씀

import { createRng } from './random.js';

export const WORLD_SIZE = 128; // 타일 개수 (가로 = 세로)
export const HEIGHT_SCALE = 16; // 고도 1.0 = 3D 공간에서 16칸
export const SEA_LEVEL = 0;

export const BIOME = {
  DEEP_SEA: 0,
  SEA: 1,
  BEACH: 2,
  PLAINS: 3,
  FARM: 4,
  FOREST: 5,
  HILLS: 6,
  MOUNTAIN: 7,
  SNOW: 8,
  RIVER: 9,
  ROAD: 10,
  CITY: 11,
  CONSTRUCTION: 12, // 공사장
  PARK: 13, // 신도시 공원
};

const CITY_NAMES = ['한빛시', '새솔시', '누리시', '가람시', '별빛시', '푸른시', '다온시', '하람시'];

// 문자열 시드 → 숫자 (마크처럼 숫자를 넣으면 그 숫자 그대로, 글자를 넣으면 해시)
export function hashSeed(input) {
  const s = String(input ?? '').trim();
  if (s === '') return Math.floor(Math.random() * 2147483647);
  if (/^-?\d+$/.test(s)) return Math.abs(Number(s)) % 2147483647;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2147483647;
}

// ───────── 노이즈 ─────────

function makeNoise(seed) {
  const hash = (x, y) => {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const value = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    return (a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf) * 2 - 1;
  };
  return (x, y, octaves = 5) => {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += value(x * freq, y * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  };
}

// ───────── 월드 생성 ─────────

const cache = new Map();
export function getWorld(seed) {
  if (!cache.has(seed)) {
    if (cache.size > 4) cache.clear();
    cache.set(seed, generateWorld(seed));
  }
  return cache.get(seed);
}

export function generateWorld(seed) {
  const N = WORLD_SIZE;
  const rng = createRng(seed ^ 0x5eed);
  const elevNoise = makeNoise(seed);
  const moistNoise = makeNoise(seed + 101);
  const ridgeNoise = makeNoise(seed + 202);
  const idx = (x, z) => z * N + x;

  // 1) 고도: 노이즈 + "한쪽은 바다" 기울기 + 산맥
  const coastAngle = rng.range(0, Math.PI * 2);
  const cdx = Math.cos(coastAngle);
  const cdz = Math.sin(coastAngle);
  const height = new Float32Array(N * N);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const nx = x / N - 0.5;
      const nz = z / N - 0.5;
      let e = elevNoise(x / 42, z / 42, 5) * 0.75;
      e += (nx * cdx + nz * cdz) * 1.1 + 0.18; // 해안선 방향
      const ridge = 1 - Math.abs(ridgeNoise(x / 55, z / 55, 4));
      e += Math.max(0, ridge - 0.68) * 1.3 * Math.max(0, e + 0.05); // 육지 위에 산맥
      const edge = Math.max(Math.abs(nx), Math.abs(nz)); // 가장자리는 살짝 낮춤
      if (edge > 0.42) e -= (edge - 0.42) * 2.2;
      height[idx(x, z)] = e;
    }
  }

  // 2) 기본 생물군계
  const biome = new Uint8Array(N * N);
  const moisture = new Float32Array(N * N);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = idx(x, z);
      const e = height[i];
      const m = moistNoise(x / 24, z / 24, 4);
      moisture[i] = m;
      let b;
      if (e < -0.22) b = BIOME.DEEP_SEA;
      else if (e < SEA_LEVEL) b = BIOME.SEA;
      else if (e < 0.04) b = BIOME.BEACH;
      else if (e < 0.38) b = m > 0.22 ? BIOME.FOREST : m < -0.12 ? BIOME.FARM : BIOME.PLAINS;
      else if (e < 0.58) b = m > 0.05 ? BIOME.FOREST : BIOME.HILLS;
      else if (e < 0.85) b = BIOME.MOUNTAIN;
      else b = BIOME.SNOW;
      biome[i] = b;
    }
  }

  // 3) 강: 높은 곳에서 출발해 낮은 곳으로 흘러 바다까지
  const isWater = (i) => biome[i] === BIOME.SEA || biome[i] === BIOME.DEEP_SEA;
  const sources = [];
  for (let tries = 0; tries < 400 && sources.length < 3; tries++) {
    const x = Math.floor(rng.range(10, N - 10));
    const z = Math.floor(rng.range(10, N - 10));
    const e = height[idx(x, z)];
    if (e > 0.4 && sources.every((s) => Math.hypot(s.x - x, s.z - z) > 30)) sources.push({ x, z });
  }
  const riverCells = [];
  for (const src of sources) {
    let { x, z } = src;
    const visited = new Set();
    for (let step = 0; step < 400; step++) {
      const i = idx(x, z);
      if (isWater(i)) break;
      visited.add(i);
      riverCells.push(i);
      // 낮은 이웃으로 이동 (막히면 바다 방향으로 파고 내려감)
      let best = null;
      let bestE = Infinity;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 1 || nz < 1 || nx >= N - 1 || nz >= N - 1) continue;
        const j = idx(nx, nz);
        if (visited.has(j)) continue;
        const score = height[j] - (dx * -cdx + dz * -cdz) * 0.015 + rng.next() * 0.01;
        if (score < bestE) {
          bestE = score;
          best = [nx, nz];
        }
      }
      if (!best) break;
      [x, z] = best;
    }
  }
  for (const i of riverCells) {
    biome[i] = BIOME.RIVER;
    // 강바닥은 주변보다 살짝 낮게
    height[i] = Math.max(SEA_LEVEL + 0.005, height[i] - 0.03);
  }
  // 강 폭 넓히기 (하류일수록)
  for (const i of riverCells) {
    const x = i % N;
    const z = Math.floor(i / N);
    if (height[i] < 0.22) {
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
      ]) {
        const j = idx(Math.min(N - 1, x + dx), Math.min(N - 1, z + dz));
        if (!isWater(j)) {
          biome[j] = BIOME.RIVER;
          height[j] = Math.min(height[j], height[i]);
        }
      }
    }
  }

  // 물까지 거리 (한강뷰·오션뷰 계산용)
  const waterDist = distanceField(N, (i) => isWater(i) || biome[i] === BIOME.RIVER);

  // 4) 도시 위치: 평평한 육지 + 물가 근처 + 서로 멀리
  const cities = [];
  const radii = [18, 12, 10];
  const candidates = [];
  for (let z = 20; z < N - 20; z += 2) {
    for (let x = 20; x < N - 20; x += 2) {
      const i = idx(x, z);
      const e = height[i];
      if (e < 0.05 || e > 0.3 || biome[i] === BIOME.RIVER) continue;
      let land = 0;
      let rough = 0;
      for (let dz = -8; dz <= 8; dz += 2) {
        for (let dx = -8; dx <= 8; dx += 2) {
          const j = idx(x + dx, z + dz);
          if (!isWater(j)) land++;
          rough += Math.abs(height[j] - e);
        }
      }
      const score = land / 81 - rough * 0.05 + (waterDist[i] < 10 ? 0.4 : 0) - waterDist[i] * 0.01 + rng.next() * 0.1;
      candidates.push({ x, z, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const names = [...CITY_NAMES].sort(() => rng.next() - 0.5);
  // 도시끼리 너무 붙지 않게. 자리가 부족하면 간격 조건을 조금씩 풀어줌
  for (let gap = 6; gap >= -6 && cities.length < 3; gap -= 4) {
    for (const c of candidates) {
      if (cities.length >= 3) break;
      const r = radii[cities.length];
      if (cities.every((o) => Math.hypot(o.x - c.x, o.z - c.z) > o.r + r + gap)) {
        cities.push({ x: c.x, z: c.z, r, name: names[cities.length], capital: cities.length === 0 });
      }
    }
  }

  // 5) 도시 땅 평탄화 + 도로 + 집터
  const lots = [];
  const lotAt = new Int32Array(N * N).fill(-1);
  cities.forEach((city, cityId) => {
    const baseE = Math.max(0.06, height[idx(city.x, city.z)]);
    for (let z = city.z - city.r; z <= city.z + city.r; z++) {
      for (let x = city.x - city.r; x <= city.x + city.r; x++) {
        if (x < 1 || z < 1 || x >= N - 1 || z >= N - 1) continue;
        const d = Math.hypot(x - city.x, z - city.z) / city.r;
        if (d > 1) continue;
        const i = idx(x, z);
        if (isWater(i) || biome[i] === BIOME.RIVER || height[i] > 0.55) continue;
        // 가장자리로 갈수록 원래 지형과 자연스럽게 이어지게
        const t = Math.min(1, (1 - d) * 2.2);
        height[i] = height[i] * (1 - t) + baseE * t;
        const road = (x - city.x) % 5 === 0 || (z - city.z) % 5 === 0;
        if (road) {
          biome[i] = BIOME.ROAD;
          continue;
        }
        biome[i] = BIOME.CITY;
        const desir = (1 - d) * (city.capital ? 1 : 0.75) + (waterDist[i] <= 3 ? 0.35 : waterDist[i] <= 6 ? 0.15 : 0) + rng.next() * 0.08;
        lotAt[i] = lots.length;
        lots.push({ x, z, zone: 'city', cityId, desirability: desir });
      }
    }
  });

  // 6) 시골 마을: 평야·농지에 작은 집 무리
  const villages = [];
  const MIN_LOTS = 1250; // 최대 인구 1000명 + 여유
  for (let tries = 0; tries < 4000 && (villages.length < 14 || lots.length < MIN_LOTS); tries++) {
    const x = Math.floor(rng.range(6, N - 6));
    const z = Math.floor(rng.range(6, N - 6));
    const i = idx(x, z);
    if (![BIOME.PLAINS, BIOME.FARM, BIOME.BEACH, BIOME.HILLS].includes(biome[i])) continue;
    if (cities.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 6)) continue;
    if (villages.some((v) => Math.hypot(v.x - x, v.z - z) < (tries < 800 ? 11 : 7))) continue;
    const v = { x, z, fishing: waterDist[i] <= 3 };
    villages.push(v);
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const x = v.x + dx;
        const z = v.z + dz;
        const i = idx(x, z);
        if (lotAt[i] >= 0 || Math.hypot(dx, dz) > 3.2 || rng.next() < 0.35) continue;
        if (![BIOME.PLAINS, BIOME.FARM, BIOME.BEACH, BIOME.HILLS, BIOME.FOREST].includes(biome[i])) continue;
        if (biome[i] === BIOME.FOREST) biome[i] = BIOME.PLAINS;
        lotAt[i] = lots.length;
        lots.push({ x, z, zone: 'rural', cityId: -1, desirability: 0.1 + (waterDist[i] <= 3 ? 0.1 : 0) + rng.next() * 0.1 });
      }
    }
  }

  // 나무 위치 (숲 타일 일부)
  const trees = [];
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = idx(x, z);
      const b = biome[i];
      const p = b === BIOME.FOREST ? 0.65 : b === BIOME.HILLS ? 0.18 : b === BIOME.PLAINS ? 0.04 : b === BIOME.MOUNTAIN ? 0.08 : 0;
      if (p && rng.next() < p) trees.push({ x: x + rng.range(-0.3, 0.3), z: z + rng.range(-0.3, 0.3), s: rng.range(0.7, 1.3), snowy: b === BIOME.MOUNTAIN });
    }
  }

  return { seed, size: N, height, biome, moisture, cities, villages, lots, lotAt, trees, waterDist };
}

// BFS 거리장
function distanceField(N, isSource) {
  const dist = new Int16Array(N * N).fill(999);
  const queue = [];
  for (let i = 0; i < N * N; i++) {
    if (isSource(i)) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    const x = i % N;
    const z = Math.floor(i / N);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const j = nz * N + nx;
      if (dist[j] > dist[i] + 1) {
        dist[j] = dist[i] + 1;
        queue.push(j);
      }
    }
  }
  return dist;
}

// 타일 고도 → 3D 높이 (바다는 해수면에 맞춤)
export function tileY(world, x, z) {
  const N = world.size;
  const xi = Math.max(0, Math.min(N - 1, Math.round(x)));
  const zi = Math.max(0, Math.min(N - 1, Math.round(z)));
  return Math.max(SEA_LEVEL, world.height[zi * N + xi]) * HEIGHT_SCALE;
}


// ═════════════ 🏗️ 개발 프로젝트가 반영된 월드 ═════════════
// 기본 지형(시드)은 그대로 두고, 재개발·신도시 공사 상태만 덧입혀서 새 월드를 만듦
// 새로 생기는 집터는 "완공된 순서대로" 맨 뒤에 붙음 → 기존 집터 번호가 절대 안 바뀜

const NEW_TOWN_NAMES = ['햇살', '미래', '푸름', '한울', '새봄', '은하', '나래', '온누리'];

const effCache = new Map();
export function projectKey(projects) {
  return (projects ?? []).map((p) => `${p.type}:${p.x},${p.z},${p.r},${p.green ?? 0}:${p.done ? `d${p.doneSeq}` : 'w'}`).join('|');
}

export function getEffectiveWorld(seed, projects) {
  const base = getWorld(seed);
  if (!projects || projects.length === 0) return base;
  const key = `${seed}#${projectKey(projects)}`;
  if (!effCache.has(key)) {
    if (effCache.size > 12) effCache.clear();
    effCache.set(key, buildEffectiveWorld(base, projects));
  }
  return effCache.get(key);
}

function buildEffectiveWorld(base, projects) {
  const N = base.size;
  const idx = (x, z) => z * N + x;
  const height = Float32Array.from(base.height);
  const biome = Uint8Array.from(base.biome);
  const lotAt = Int32Array.from(base.lotAt);
  const lots = base.lots.slice();
  const cities = base.cities.slice();
  const isWater = (i) => biome[i] === BIOME.SEA || biome[i] === BIOME.DEEP_SEA || biome[i] === BIOME.RIVER;
  const inArea = (p, x, z) => Math.hypot(x - p.x, z - p.z) <= p.r;
  const each = (p, fn) => {
    for (let z = Math.max(1, p.z - p.r); z <= Math.min(N - 2, p.z + p.r); z++)
      for (let x = Math.max(1, p.x - p.r); x <= Math.min(N - 2, p.x + p.r); x++) if (inArea(p, x, z)) fn(x, z, idx(x, z));
  };

  // 1) 공사 중인 곳: 갈색 공사장 + 재개발 구역 집터는 막힘
  for (const p of projects) {
    if (p.done) continue;
    each(p, (x, z, i) => {
      if (isWater(i)) return;
      if (p.type === 'newTown') {
        if (lotAt[i] >= 0 || height[i] > 0.6) return;
        biome[i] = BIOME.CONSTRUCTION;
      } else if (lotAt[i] >= 0 && lots[lotAt[i]].zone === 'city') {
        lots[lotAt[i]] = { ...lots[lotAt[i]], blocked: true };
        biome[i] = BIOME.CONSTRUCTION;
      }
    });
  }

  // 2) 완공된 곳: 완공 순서대로 새 집터 추가
  const doneList = projects.filter((p) => p.done).sort((a, b) => a.doneSeq - b.doneSeq);
  for (const p of doneList) {
    const rng = createRng((base.seed ^ 0xb11d) + p.x * 131 + p.z * 977 + p.doneSeq * 7);
    if (p.type === 'newTown') {
      const cityId = cities.length;
      const baseE = Math.max(0.06, height[idx(p.x, p.z)]);
      cities.push({ x: p.x, z: p.z, r: p.r, name: `${NEW_TOWN_NAMES[p.doneSeq % NEW_TOWN_NAMES.length]}신도시`, capital: false, newTown: true });
      each(p, (x, z, i) => {
        if (isWater(i) || lotAt[i] >= 0 || height[i] > 0.6) return;
        const d = Math.hypot(x - p.x, z - p.z) / p.r;
        const t = Math.min(1, (1 - d) * 2.2);
        height[i] = height[i] * (1 - t) + baseE * t;
        if ((x - p.x) % 5 === 0 || (z - p.z) % 5 === 0) {
          biome[i] = BIOME.ROAD;
          return;
        }
        if (rng.next() < (p.green ?? 0) / 100) {
          biome[i] = BIOME.PARK;
          return;
        }
        biome[i] = BIOME.CITY;
        lotAt[i] = lots.length;
        lots.push({ x, z, zone: 'city', cityId, desirability: (1 - d) * 0.7 + (base.waterDist[i] <= 3 ? 0.3 : 0) + rng.next() * 0.08 + 0.1 });
      });
    } else {
      // 재개발: 구역 집터가 좋아지고, 골목길 일부를 집터로 바꿔서 더 촘촘해짐
      each(p, (x, z, i) => {
        if (lotAt[i] >= 0 && lots[lotAt[i]].zone === 'city') {
          lots[lotAt[i]] = { ...lots[lotAt[i]], blocked: false, desirability: lots[lotAt[i]].desirability + 0.25, redeveloped: true };
          biome[i] = BIOME.CITY;
        } else if (biome[i] === BIOME.ROAD && (x + z) % 2 === 0 && !(x % 10 === 0 || z % 10 === 0)) {
          biome[i] = BIOME.CITY;
          lotAt[i] = lots.length;
          lots.push({ x, z, zone: 'city', cityId: p.cityId ?? 0, desirability: 0.55 + rng.next() * 0.1, redeveloped: true });
        }
      });
    }
  }

  // 공사장·신도시 자리의 나무는 베어짐
  const trees = base.trees.filter((t) => !projects.some((p) => p.type === 'newTown' && Math.hypot(t.x - p.x, t.z - p.z) <= p.r));
  return { ...base, height, biome, lotAt, lots, cities, trees, projectsKey: projectKey(projects) };
}

// 신도시 부지 찾기: 넓고 평평한 빈 땅, 기존 도시·다른 공사와 떨어진 곳
export function findNewTownSite(world, projects, r) {
  const N = world.size;
  let best = null;
  for (let z = r + 2; z < N - r - 2; z += 2) {
    for (let x = r + 2; x < N - r - 2; x += 2) {
      if (world.cities.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + 3)) continue;
      if ((projects ?? []).some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r + 3)) continue;
      let good = 0;
      let bad = 0;
      for (let dz = -r; dz <= r; dz += 2) {
        for (let dx = -r; dx <= r; dx += 2) {
          if (Math.hypot(dx, dz) > r) continue;
          const i = (z + dz) * N + (x + dx);
          const b = world.biome[i];
          const e = world.height[i];
          if ([BIOME.PLAINS, BIOME.FARM, BIOME.BEACH, BIOME.FOREST, BIOME.HILLS].includes(b) && e < 0.45 && world.lotAt[i] < 0) good++;
          else bad++;
        }
      }
      const score = good - bad * 2 + (world.waterDist[z * N + x] < 8 ? 3 : 0);
      if (good > bad * 3 && (!best || score > best.score)) best = { x, z, score };
    }
  }
  return best;
}
