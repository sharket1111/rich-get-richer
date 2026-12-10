import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { getWorld, BIOME, HEIGHT_SCALE, SEA_LEVEL, WORLD_SIZE, projectKey } from '../sim/world.js';
import { worldOf } from '../sim/engine.js';
import { setMusicMood } from '../audio.js';
import { HOUSING_TIERS, SECTORS, housingTier, DISPLAY_LIMIT } from '../sim/sectors.js';
import { citizenThought, thoughtContext } from '../sim/thoughts.js';
import { POLICY_MAP } from '../sim/policies.js';
import { formatMoney } from '../sim/stats.js';
import {
  unitBox,
  unitCylinder,
  unitRoof,
  unitCone,
  PART_TYPES,
  buildingParts,
  designVariant,
  makeWindowMaterial,
  DESIGN_NAMES,
  PERSON_PARTS,
  personColors,
  partMatrix,
  personBase,
  sharedUniforms,
} from './three/models.js';

// 🎥 3D 도시
// 조작: 왼쪽 드래그 = 이동, 오른쪽 드래그 = 회전, 휠 = 줌, WASD/방향키 = 이동, Q/E = 회전

const N = WORLD_SIZE;
const HALF = N / 2;
const MAX_CITIZENS = DISPLAY_LIMIT; // 3D로 걸어다니는 사람 최대 수
const MAX_LOTS = 3000; // 건물(집터) 최대 수 (신도시를 많이 지어도 충분하게)
const MAX_BUBBLES = 12;

// 타일 좌표 → 3D 좌표
const wx = (x) => x - HALF + 0.5;
const wz = (z) => z - HALF + 0.5;

// 건물 등급별: 범례 색, 바닥 크기, 기본 높이
const TIER_LOOK = [
  { color: '#6d717c', size: 0.5, h: 0.4 }, // 고시원·반지하
  { color: '#e2c29c', size: 0.66, h: 0.95 }, // 빌라
  { color: '#b4cdee', size: 0.76, h: 2.3 }, // 아파트
  { color: '#5d9cf0', size: 0.82, h: 4.6 }, // 고급 아파트
  { color: '#ffd15c', size: 0.86, h: 9 }, // 펜트하우스
];

// 직업별 사람 색 (그래프 팔레트와 같은 순서)
export const SECTOR_COLORS = {
  chip: '#338ced',
  office: '#e76624',
  factory: '#00a888',
  service: '#d28e05',
  gig: '#e24d8b',
  jobless: '#9ca3af',
  retired: '#9887ef',
};

const BIOME_COLORS = {
  [BIOME.DEEP_SEA]: '#173b63',
  [BIOME.SEA]: '#24598c',
  [BIOME.BEACH]: '#e3d29c',
  [BIOME.PLAINS]: '#7fb256',
  [BIOME.FARM]: '#b8b45a',
  [BIOME.FOREST]: '#4e8a3e',
  [BIOME.HILLS]: '#6f9a4c',
  [BIOME.MOUNTAIN]: '#8a7f72',
  [BIOME.SNOW]: '#f2f4f7',
  [BIOME.RIVER]: '#3d86c6',
  [BIOME.ROAD]: '#4a4d55',
  [BIOME.CITY]: '#8f9298',
  [BIOME.CONSTRUCTION]: '#9a7550',
  [BIOME.PARK]: '#5fae4a',
};

function buildingHeight(wealth) {
  const tier = housingTier(wealth);
  const lo = Math.max(1, Number.isFinite(HOUSING_TIERS[tier].min) ? HOUSING_TIERS[tier].min : 1);
  const hi = HOUSING_TIERS[tier + 1]?.min ?? lo * 10;
  const t = Math.min(1, Math.max(0, Math.log(Math.max(wealth, lo) / lo) / Math.log(hi / lo)));
  const base = TIER_LOOK[tier].h;
  const next = TIER_LOOK[tier + 1]?.h ?? base * 1.6;
  return base + (next - base) * 0.55 * t;
}

export default function City3D({ game, settings, speed = 1, paused = false }) {
  const baseWorld = useMemo(() => getWorld(game.seed), [game.seed]);
  const pKey = projectKey(game.projects);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const world = useMemo(() => worldOf(game), [game.seed, pKey]);
  const clockRef = useRef(null);
  const mountRef = useRef(null);
  const bubbleLayerRef = useRef(null);
  const labelLayerRef = useRef(null);
  const engineRef = useRef(null);
  const [hover, setHover] = useState(null); // { id, x, y }
  const [focusSector, setFocusSector] = useState(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showBubbles, setShowBubbles] = useState(true);

  // 3D 장면은 시드가 바뀔 때만 새로 만듦
  useEffect(() => {
    const engine = createScene(mountRef.current, bubbleLayerRef.current, labelLayerRef.current, clockRef.current, baseWorld, setHover);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [baseWorld]);

  // 재개발·신도시로 지형이 바뀌면 지형만 다시 그림 (카메라는 그대로)
  useEffect(() => {
    engineRef.current?.setWorld(world, game.projects);
  }, [world, baseWorld, game.projects]);

  // 게임 상태가 바뀌면 건물·사람·생각풍선 갱신
  useEffect(() => {
    engineRef.current?.setCitizens(game.citizens, thoughtContext(game, world), game.env ?? 68);
  }, [game, world]);

  useEffect(() => {
    engineRef.current?.setOptions({ focusSector, autoRotate, showBubbles, timeScale: paused ? 0 : Math.min(speed, 2.5), ...settings });
  }, [focusSector, autoRotate, showBubbles, world, settings, speed, paused]);

  const byId = useMemo(() => new Map(game.citizens.map((c) => [c.id, c])), [game.citizens]);
  const hovered = hover ? byId.get(hover.id) : null;
  const now = game.live ?? game.history[game.history.length - 1];
  const tierCounts = now.tierCounts;
  const pop = game.citizens.length;
  const rural = Math.round(now.ruralShare * pop);

  return (
    <div className="city">
      <div className="city3d-wrap">
        <div className="city3d" ref={mountRef} />
        <div className="label-layer" ref={labelLayerRef} aria-hidden="true" />
        <div className="bubble-layer" ref={bubbleLayerRef} aria-hidden="true" />
        {hovered && <CitizenTooltip c={hovered} world={world} game={game} x={hover.x} y={hover.y} wrap={mountRef.current} />}

        <div className="cam-hud">
          <button onClick={() => engineRef.current?.flyTo('capital')} title="수도로 이동">
            🏙️ 수도
          </button>
          <button onClick={() => engineRef.current?.flyTo('overview')} title="전체 지도 보기">
            🗺️ 전체
          </button>
          <button className={autoRotate ? 'on' : ''} onClick={() => setAutoRotate((v) => !v)} aria-pressed={autoRotate} title="자동 회전 (전시용)">
            🔄 자동회전
          </button>
          <button className={showBubbles ? 'on' : ''} onClick={() => setShowBubbles((v) => !v)} aria-pressed={showBubbles} title="생각풍선 켜기/끄기">
            💭 생각
          </button>
        </div>
        <div className="cam-pad" aria-label="카메라 버튼">
          <button onClick={() => engineRef.current?.zoomBy(0.75)} aria-label="확대">
            ➕
          </button>
          <button onClick={() => engineRef.current?.zoomBy(1.33)} aria-label="축소">
            ➖
          </button>
          <button onClick={() => engineRef.current?.rotateBy(0.5)} aria-label="왼쪽으로 회전">
            ↺
          </button>
          <button onClick={() => engineRef.current?.rotateBy(-0.5)} aria-label="오른쪽으로 회전">
            ↻
          </button>
        </div>
        <div className="day-clock" ref={clockRef} aria-live="off">
          ☀️ 낮
        </div>
        <div className="cam-help cam-help-desktop">🖱️ 왼쪽 드래그 이동 · 오른쪽 드래그 회전 · 휠 줌 · ⌨️ WASD 이동 · Q/E 회전 · 건물에 마우스 올리기</div>
        <div className="cam-help cam-help-touch">👆 한 손가락 이동 · ✌️ 두 손가락 확대·회전 · 건물을 톡 누르면 정보</div>
      </div>

      <div className="city-legend">
        <div className="legend-row">
          <span className="legend-title">
            👥 인구 {pop.toLocaleString('ko-KR')}명 <small className="muted">(도시 {pop - rural} · 시골 {rural})</small>
            {now.crowded > 0 && (
              <small className="crowd-warn">
                {' '}
                🏚️ 과밀 {now.crowded}명 (집 {now.housingCapacity}채 부족!)
              </small>
            )}
            {pop > DISPLAY_LIMIT && <small className="muted"> · 🚶 3D에는 {DISPLAY_LIMIT}명만 걸어다녀요</small>}
          </span>
        </div>
        <div className="legend-row">
          <span className="legend-title">🏠 건물 = 시민 1명의 자산</span>
          {HOUSING_TIERS.map((t, i) => (
            <span key={t.name} className="legend-item">
              <i className="swatch" style={{ background: TIER_LOOK[i].color }} />
              {t.name} <b>{tierCounts[i]}</b>
            </span>
          ))}
        </div>
        <div className="legend-row">
          <span className="legend-title">🚶 사람 색 = 직업 (눌러서 강조)</span>
          {Object.entries(SECTORS).map(([id, s]) => (
            <button key={id} className={`chip ${focusSector === id ? 'active' : ''}`} onClick={() => setFocusSector(focusSector === id ? null : id)} aria-pressed={focusSector === id}>
              <i className="dot" style={{ background: SECTOR_COLORS[id] }} />
              {s.name} <b>{now.sectorCounts[id]}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function CitizenTooltip({ c, world, game, x, y, wrap }) {
  const tier = housingTier(c.wealth);
  const s = SECTORS[c.sector];
  const lot = world.lots[c.lot];
  const place = lot?.zone === 'rural' ? '시골 마을' : (world.cities[lot?.cityId]?.name ?? '도시');
  const thought = citizenThought({ ...c, zone: lot?.zone }, thoughtContext(game, world), 0);
  const design = DESIGN_NAMES[tier][designVariant(c.look ?? c.id, tier)];
  const mates = game.citizens.filter((o) => o.lot === c.lot).length;
  const width = 240;
  const maxX = (wrap?.clientWidth ?? 600) - width - 8;
  return (
    <div className="citizen-tip" style={{ left: Math.max(8, Math.min(maxX, x + 16)), top: Math.max(8, y - 170), width }}>
      <div className="tip-head">
        {s.emoji} {s.name} · {Math.floor(c.age)}세 <span className="muted">({place})</span>
      </div>
      <div className="tip-row">
        <span>자산</span>
        <b className={c.wealth < 0 ? 'bad' : ''}>{formatMoney(c.wealth)}</b>
      </div>
      <div className="tip-row">
        <span>연소득(세후)</span>
        <b>{formatMoney(c.disposable)}</b>
      </div>
      <div className="tip-row">
        <span>집</span>
        <b>
          {HOUSING_TIERS[tier].name}
          {c.ownsHome ? ' (자가)' : ' (세입자)'}
        </b>
      </div>
      <div className="tip-row">
        <span>건물</span>
        <b>{design}</b>
      </div>
      {mates > 1 && (
        <div className="tip-row">
          <span>🏚️ 과밀</span>
          <b className="bad">{mates}명이 같이 살아요</b>
        </div>
      )}
      <div className="tip-row">
        <span>기분</span>
        <b>
          {c.mood >= 65 ? '😄' : c.mood >= 50 ? '🙂' : c.mood >= 35 ? '😐' : c.mood >= 20 ? '😟' : '😡'} {Math.round(c.mood)}
        </b>
      </div>
      <div className="tip-thought">
        💭 {thought.emoji} {thought.text}
        {thought.hint && <div className="tip-hint">💡 필요한 정책: {POLICY_MAP[thought.hint].name}</div>}
      </div>
    </div>
  );
}

// ═════════════════════════ Three.js 장면 ═════════════════════════

function createScene(mount, bubbleLayer, labelLayer, clockEl, world0, onHover) {
  let world = world0;
  let projects = [];
  let env = 68;
  const width = mount.clientWidth || 800;
  const height = mount.clientHeight || 500;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9cc9ee');
  scene.fog = new THREE.Fog('#9cc9ee', 170, 420);

  const camera = new THREE.PerspectiveCamera(50, width / height, 0.5, 600);

  // 조명: 하늘빛 + 햇빛(그림자) + 달빛
  const hemi = new THREE.HemisphereLight('#dbeeff', '#4a5a3a', 1.1);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight('#8aa4ff', 0);
  moon.position.set(60, 80, -40);
  scene.add(moon);
  const sun = new THREE.DirectionalLight('#fff4dd', 1.6);
  sun.position.set(-60, 90, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -HALF;
  sc.right = HALF;
  sc.top = HALF;
  sc.bottom = -HALF;
  sc.near = 10;
  sc.far = 260;
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const disposables = [];
  const track = (o) => {
    disposables.push(o);
    return o;
  };

  // ── 지형 (재개발·신도시로 바뀌면 다시 만듦) ──
  let terrain = buildTerrain(world);
  terrain.receiveShadow = true;
  scene.add(terrain);

  // ── 바다 ──
  const waterGeo = track(new THREE.PlaneGeometry(N * 3, N * 3));
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = track(new THREE.MeshPhongMaterial({ color: '#2a78c2', transparent: true, opacity: 0.82, shininess: 90, specular: '#cfe8ff' }));
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = SEA_LEVEL * HEIGHT_SCALE + 0.12;
  water.receiveShadow = true;
  scene.add(water);

  // ── 나무 ──
  const treeGeo = track(new THREE.ConeGeometry(0.38, 1.3, 6));
  treeGeo.translate(0, 0.65, 0);
  const treeMat = track(new THREE.MeshLambertMaterial({ flatShading: true }));
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, world.trees.length);
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  const placeTrees = () => {
    world.trees.forEach((t, i) => {
      const y = groundY(world, t.x, t.z);
      m4.makeScale(t.s, t.s, t.s).setPosition(wx(t.x), y, wz(t.z));
      trees.setMatrixAt(i, m4);
      trees.setColorAt(i, col.set(t.snowy ? '#5f7a5a' : i % 3 ? '#2f6b34' : '#3c7d3a'));
    });
    trees.count = world.trees.length;
    trees.instanceMatrix.needsUpdate = true;
    if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
    trees.computeBoundingSphere();
  };
  placeTrees();
  trees.castShadow = true;
  scene.add(trees);

  // ── 🏗️ 공사장 크레인 ──
  const craneGeo = track(unitBox());
  const craneMat = track(new THREE.MeshLambertMaterial({ color: '#f2b705' }));
  const cranes = new THREE.InstancedMesh(craneGeo, craneMat, 200);
  cranes.count = 0;
  cranes.castShadow = true;
  scene.add(cranes);
  const placeCranes = () => {
    let k = 0;
    for (const p of projects) {
      if (p.done) continue;
      const n = p.type === 'newTown' ? 5 : 2;
      for (let i = 0; i < n && k < 196; i++) {
        const a = (i / n) * Math.PI * 2 + p.x;
        const cx = p.x + Math.cos(a) * p.r * 0.5;
        const cz = p.z + Math.sin(a) * p.r * 0.5;
        const y = groundY(world, cx, cz);
        const h = 7 + (i % 3);
        m4.makeScale(0.35, h, 0.35).setPosition(wx(cx), y, wz(cz)); // 기둥
        cranes.setMatrixAt(k++, m4);
        m4.makeScale(5, 0.3, 0.3).setPosition(wx(cx) + 1.6, y + h, wz(cz)); // 팔
        cranes.setMatrixAt(k++, m4);
      }
    }
    cranes.count = k;
    cranes.instanceMatrix.needsUpdate = true;
    cranes.computeBoundingSphere();
  };

  // ── 건물: 도형 종류별 인스턴스 메시 (창문 상자, 일반 상자, 원기둥, 지붕, 뾰족탑) ──
  const MAX_PARTS = MAX_LOTS * 4;
  const partGeos = { win: unitBox(), plain: unitBox(), cyl: unitCylinder(), roof: unitRoof(), cone: unitCone() };
  const partMeshes = {};
  for (const type of PART_TYPES) {
    track(partGeos[type]);
    const mat = track(type === 'win' || type === 'cyl' ? makeWindowMaterial(true) : new THREE.MeshLambertMaterial({ flatShading: type === 'roof' || type === 'cone' }));
    const mesh = new THREE.InstancedMesh(partGeos[type], mat, MAX_PARTS);
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    partMeshes[type] = mesh;
  }
  const buildingMeshes = Object.values(partMeshes);
  // 빚더미 표시 (빨간 공)
  const debtGeo = track(new THREE.SphereGeometry(0.16, 8, 6));
  const debtMat = track(new THREE.MeshBasicMaterial({ color: '#ff4d4f' }));
  const debtMarks = new THREE.InstancedMesh(debtGeo, debtMat, MAX_LOTS);
  debtMarks.count = 0;
  scene.add(debtMarks);

  // ── 사람: 복셀 스타일 7부위 (다리2, 몸통, 팔2, 머리, 머리카락/모자) ──
  const personGeo = track(unitBox());
  const personMat = track(new THREE.MeshLambertMaterial());
  const people = new THREE.InstancedMesh(personGeo, personMat, (MAX_CITIZENS + 200) * PERSON_PARTS.length);
  people.count = 0;
  people.castShadow = true;
  people.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(people);

  // ── 카메라 조작 ──
  const controls = new MapControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 6;
  controls.maxDistance = 170;
  controls.maxPolarAngle = Math.PI * 0.44;
  controls.screenSpacePanning = false;
  controls.autoRotateSpeed = 0.6;

  const capital = world.cities[0] ?? { x: HALF, z: HALF, r: 10 };
  const capitalTarget = new THREE.Vector3(wx(capital.x), groundY(world, capital.x, capital.z), wz(capital.z));
  const views = {
    capital: { target: capitalTarget.clone(), pos: capitalTarget.clone().add(new THREE.Vector3(26, 30, 30)) },
    overview: { target: new THREE.Vector3(0, 0, 0), pos: new THREE.Vector3(0, 120, 105) },
  };
  camera.position.copy(views.capital.pos);
  controls.target.copy(views.capital.target);
  controls.update();

  // ➕➖↺↻ 버튼용 (폰에서 두 손가락이 불편할 때)
  const zoomBy = (factor) => {
    flight = null;
    const offset = camera.position.clone().sub(controls.target);
    const len = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(offset.setLength(len));
  };
  const rotateBy = (angle) => {
    flight = null;
    const offset = camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    camera.position.copy(controls.target).add(offset);
  };

  let flight = null;
  const flyTo = (name) => {
    const v = views[name];
    flight = { fromPos: camera.position.clone(), fromTarget: controls.target.clone(), toPos: v.pos.clone(), toTarget: v.target.clone(), t: 0 };
  };

  // 키보드: WASD 이동, Q/E 회전
  const keys = new Set();
  const onKeyDown = (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      keys.add(k);
      if (k.startsWith('arrow')) e.preventDefault();
    }
  };
  const onKeyUp = (e) => keys.delete(e.key.toLowerCase());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // ── 도시 이름표 ──
  let labels = [];
  const buildLabels = () => {
    labels.forEach((l) => l.el.remove());
    labels = world.cities.map((c) => {
      const el = document.createElement('div');
      el.className = `city-label ${c.newTown ? 'new-town' : ''}`;
      el.textContent = `${c.capital ? '⭐ ' : c.newTown ? '🌆 ' : ''}${c.name}`;
      labelLayer.appendChild(el);
      return { el, pos: new THREE.Vector3(wx(c.x), groundY(world, c.x, c.z) + 12, wz(c.z)) };
    });
    for (const p of projects) {
      if (p.done) continue;
      const el = document.createElement('div');
      el.className = 'city-label construction';
      el.textContent = `🏗️ ${p.type === 'newTown' ? '신도시' : '재개발'} 공사 중 ${Math.round((p.elapsed / p.months) * 100)}%`;
      labelLayer.appendChild(el);
      labels.push({ el, pos: new THREE.Vector3(wx(p.x), groundY(world, p.x, p.z) + 10, wz(p.z)) });
    }
  };
  buildLabels();

  // 지형이 바뀌었을 때 (프로젝트 시작·완공)
  const setWorld = (w, projs) => {
    projects = projs ?? [];
    if (w !== world) {
      world = w;
      scene.remove(terrain);
      terrain.geometry.dispose();
      terrain.material.dispose();
      terrain = buildTerrain(world);
      terrain.receiveShadow = true;
      scene.add(terrain);
      placeTrees();
      rebuildBlocked();
      buildingsDirty = true;
    }
    placeCranes();
    buildLabels();
  };

  // ── 생각풍선 DOM 풀 ──
  const bubbles = Array.from({ length: MAX_BUBBLES }, () => {
    const el = document.createElement('div');
    el.className = 'thought-bubble';
    el.style.display = 'none';
    bubbleLayer.appendChild(el);
    return { el, walker: null };
  });

  // ── 상태 ──
  let citizens = [];
  let thoughtCtx = null;
  let options = { focusSector: null, autoRotate: false, showBubbles: true, timeScale: 1, rotateSpeed: 1, moveSpeed: 1, zoomSpeed: 1, bubbleCount: 7, shadows: true, lowQuality: false, dayNight: true, dayLength: 90 };
  const heights = new Map(); // id → 현재 건물 높이 (애니메이션용)
  const walkers = new Map(); // id → { pos, target, speed, home }
  let slotToCitizen = {};
  let buildingsDirty = true;
  let bubbleTick = 0;
  let lastBubblePick = -999;

  // 🚧 사람이 못 지나가는 칸: 건물이 있는 집터, 공사장, 물, 산
  let blocked = new Uint8Array(N * N);
  const rebuildBlocked = () => {
    blocked = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) {
      const b = world.biome[i];
      if (b === BIOME.SEA || b === BIOME.DEEP_SEA || b === BIOME.RIVER || b === BIOME.MOUNTAIN || b === BIOME.SNOW || b === BIOME.CONSTRUCTION) blocked[i] = 1;
    }
    for (const c of citizens) {
      const lot = world.lots[c.lot];
      if (lot) blocked[lot.z * N + lot.x] = 1;
    }
  };
  const free = (x, z) => x > 0 && z > 0 && x < N - 1 && z < N - 1 && !blocked[z * N + x];

  // 집 앞 빈 칸(현관) 찾기
  const findDoor = (hx, hz) => {
    for (let r = 1; r <= 3; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          if (free(hx + dx, hz + dz)) return [hx + dx, hz + dz];
        }
      }
    }
    return null;
  };

  let shown = [];
  let lotOwner = new Map();
  const setCitizens = (list, ctx, envValue) => {
    citizens = list;
    thoughtCtx = ctx;
    env = envValue ?? env;
    rebuildBlocked();
    // 걸어다니는 사람은 최대 MAX_CITIZENS명 (번호 순으로 고정 → 매달 바뀌지 않음)
    shown = list.length > MAX_CITIZENS ? [...list].sort((a, b) => a.id - b.id).slice(0, MAX_CITIZENS) : list;
    // 건물은 집터마다 1채: 과밀로 끼어 사는 사람은 건물을 따로 안 그림
    lotOwner = new Map();
    for (const c of list) {
      if (c.lot < 0) continue;
      const cur = lotOwner.get(c.lot);
      if (!cur || (cur.crowded && !c.crowded)) lotOwner.set(c.lot, c);
    }
    const alive = new Set(shown.map((c) => c.id));
    for (const id of [...walkers.keys()]) if (!alive.has(id)) walkers.delete(id);
    for (const c of shown) {
      const w = walkers.get(c.id);
      if (c.lot < 0) continue;
      if (w && w.lot === c.lot) continue;
      // 새로 온 사람이거나 이사한 사람 → 새 집 현관에서 시작
      const lot = world.lots[c.lot];
      const door = findDoor(lot.x, lot.z);
      walkers.set(c.id, {
        lot: c.lot,
        home: [lot.x, lot.z],
        hidden: !door, // 나갈 곳이 없으면 집 안에 있음
        tile: door ?? [lot.x, lot.z],
        next: door ?? [lot.x, lot.z],
        dir: [0, 0],
        t: 1,
        offset: (Math.random() - 0.5) * 0.5,
        speed: 0.7 + Math.random() * 0.5,
        wait: Math.random() * 3,
        yaw: Math.random() * Math.PI * 2,
        phase: Math.random() * 6,
        swing: 0,
        // 처음엔 집 앞에 서 있음 (밤이라 집에 있거나, 나갈 곳이 없어도 생각풍선은 집 위에 뜸)
        pos: { x: (door ?? [lot.x, lot.z])[0], y: (door ?? [lot.x, lot.z])[1] },
        world: new THREE.Vector3(wx((door ?? [lot.x, lot.z])[0]), groundY(world, lot.x, lot.z) + (door ? 0 : 1.2), wz((door ?? [lot.x, lot.z])[1])),
      });
    }
    buildingsDirty = true;
  };

  // 다음 칸 고르기: 집 근처 6칸 안에서, 막히지 않은 칸으로. 되도록 가던 방향 유지
  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const chooseNext = (w) => {
    const [x, z] = w.tile;
    const options = DIRS.filter(([dx, dz]) => {
      const nx = x + dx;
      const nz = z + dz;
      return free(nx, nz) && Math.max(Math.abs(nx - w.home[0]), Math.abs(nz - w.home[1])) <= 6;
    });
    if (options.length === 0) return null;
    const forward = options.find(([dx, dz]) => dx === w.dir[0] && dz === w.dir[1]);
    const notBack = options.filter(([dx, dz]) => !(dx === -w.dir[0] && dz === -w.dir[1]));
    if (forward && Math.random() < 0.7) return forward;
    const pool = notBack.length ? notBack : options;
    return pool[Math.floor(Math.random() * pool.length)];
  };

  const setOptions = (o) => {
    const prevShadows = options.shadows;
    const prevLow = options.lowQuality;
    options = { ...options, ...o };
    controls.autoRotate = options.autoRotate;
    controls.rotateSpeed = 0.8 * options.rotateSpeed;
    controls.panSpeed = options.moveSpeed;
    controls.zoomSpeed = options.zoomSpeed;
    if (prevShadows !== options.shadows) sun.castShadow = options.shadows;
    if (prevLow !== options.lowQuality) {
      renderer.setPixelRatio(options.lowQuality ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    }
    buildingsDirty = true;
    lastBubblePick = -999;
  };

  // 건물 인스턴스 갱신: 시민마다 등급별 디자인을 골라 도형들을 배치
  const dimColor = new THREE.Color('#2a2e36');
  const updateBuildings = () => {
    const counts = Object.fromEntries(PART_TYPES.map((t) => [t, 0]));
    slotToCitizen = Object.fromEntries(PART_TYPES.map((t) => [t, []]));
    let debtCount = 0;
    let moving = false;
    for (const c of lotOwner.values()) {
      if (c.lot < 0) continue;
      const lot = world.lots[c.lot];
      const tier = housingTier(c.wealth);
      const target = buildingHeight(c.wealth);
      const cur = heights.get(c.id) ?? 0.05;
      const h = Math.abs(target - cur) < 0.01 ? target : cur + (target - cur) * 0.1;
      if (h !== target) moving = true;
      heights.set(c.id, h);
      const x = wx(lot.x);
      const z = wz(lot.z);
      const y = groundY(world, lot.x, lot.z);
      const dim = options.focusSector && c.sector !== options.focusSector;
      const parts = buildingParts(tier, designVariant(c.look ?? c.id, tier), TIER_LOOK[tier].size, h);
      let top = 0;
      for (const p of parts) {
        const mesh = partMeshes[p.type];
        const slot = counts[p.type]++;
        if (slot >= MAX_PARTS) continue;
        m4.makeScale(p.sx, p.sy, p.sz).setPosition(x + p.x, y + p.y, z + p.z);
        mesh.setMatrixAt(slot, m4);
        col.set(p.color);
        if (dim) col.lerp(dimColor, 0.75);
        mesh.setColorAt(slot, col);
        slotToCitizen[p.type][slot] = c.id;
        top = Math.max(top, p.y + p.sy);
      }
      if (c.wealth < 0) {
        m4.makeTranslation(x, y + top + 0.3, z);
        debtMarks.setMatrixAt(debtCount++, m4);
      }
    }
    for (const type of PART_TYPES) {
      const mesh = partMeshes[type];
      mesh.count = Math.min(MAX_PARTS, counts[type]);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    debtMarks.count = debtCount;
    debtMarks.instanceMatrix.needsUpdate = true;
    return moving;
  };

  // 사람 움직이기 + 걷는 애니메이션
  const peopleIds = [];
  const baseM = new THREE.Matrix4();
  const partM = new THREE.Matrix4();
  const updatePeople = (dt) => {
    const ts = options.timeScale;
    const night = nightAmount;
    let k = 0;
    peopleIds.length = 0;
    for (const c of shown) {
      const w = walkers.get(c.id);
      if (!w) continue;
      const elderly = c.age >= 70 ? 0.6 : 1;
      // 🌙 밤에는 사람들 대부분이 집에 들어감
      const asleep = night > 0.5 && (c.id * 37) % 100 < night * 85;
      if (w.hidden || asleep) continue;
      let movingNow = false;
      if (ts > 0) {
        if (w.wait > 0) w.wait -= dt * ts;
        else {
          if (w.t >= 1) {
            // 다음 칸으로 출발 (막힌 칸은 절대 안 감 → 건물 관통 없음)
            w.tile = w.next;
            const d = chooseNext(w);
            if (!d || Math.random() < 0.04) {
              w.wait = 1 + Math.random() * 3;
              w.next = w.tile;
            } else {
              w.dir = d;
              w.next = [w.tile[0] + d[0], w.tile[1] + d[1]];
              w.t = 0;
            }
          }
          if (w.t < 1 && (w.next[0] !== w.tile[0] || w.next[1] !== w.tile[1])) {
            // 다음 칸이 그새 막혔으면 (새 건물) 되돌아감
            if (!free(w.next[0], w.next[1])) {
              w.next = w.tile;
              w.t = 1;
            } else {
              const step = w.speed * elderly * dt * ts;
              w.t = Math.min(1, w.t + step);
              w.yaw = Math.atan2(w.dir[0], w.dir[1]);
              w.phase += step * 22;
              movingNow = true;
            }
          }
        }
      }
      const tt = Math.min(1, w.t);
      // 칸 중심을 잇는 길 위에서, 사람마다 살짝 옆으로 비켜서 걸음
      const px = w.tile[0] + (w.next[0] - w.tile[0]) * tt + w.dir[1] * w.offset;
      const pz = w.tile[1] + (w.next[1] - w.tile[1]) * tt - w.dir[0] * w.offset;
      w.pos = { x: px, y: pz };
      // 멈추면 팔다리를 천천히 제자리로
      w.swing = movingNow ? Math.sin(w.phase) * 0.7 : w.swing * 0.85;
      const y = groundY(world, w.pos.x, w.pos.y);
      w.world.set(wx(w.pos.x), y, wz(w.pos.y));

      if (!w.colors || w.colorKey !== `${c.sector}|${Math.floor(c.age / 62)}|${c.look}`) {
        const pc = personColors(c.look ?? c.id, c.sector, SECTOR_COLORS[c.sector], c.age);
        w.colors = { skin: new THREE.Color(pc.skin), hair: new THREE.Color(pc.hat ?? pc.hair), shirt: new THREE.Color(pc.shirt), pants: new THREE.Color(pc.pants) };
        w.colorKey = `${c.sector}|${Math.floor(c.age / 62)}|${c.look}`;
      }
      const dim = options.focusSector && c.sector !== options.focusSector;
      const bob = movingNow ? Math.abs(Math.sin(w.phase)) * 0.015 : 0;
      personBase(baseM, w.world.x, y, w.world.z, w.yaw, bob);
      for (const part of PERSON_PARTS) {
        partMatrix(partM, baseM, part, w.swing, c.age < 30 ? 0.95 : 1);
        people.setMatrixAt(k, partM);
        col.copy(w.colors[part[3]]);
        if (dim) col.lerp(dimColor, 0.8);
        people.setColorAt(k, col);
        k++;
      }
      peopleIds.push(c.id);
    }
    people.count = k;
    people.instanceMatrix.needsUpdate = true;
    if (people.instanceColor) people.instanceColor.needsUpdate = true;
    people.computeBoundingSphere();
  };

  // 생각풍선: 화면 안에 있고 카메라에 가까운 사람 몇 명을 골라서 보여줌
  const v3 = new THREE.Vector3();
  const pickBubbles = () => {
    if (!thoughtCtx) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const candidates = [];
    for (const c of shown) {
      if (options.focusSector && c.sector !== options.focusSector) continue;
      const w = walkers.get(c.id);
      if (!w?.world || !w.pos) continue;
      const dist = w.world.distanceTo(camera.position);
      if (dist > 75) continue;
      v3.copy(w.world).project(camera);
      if (Math.abs(v3.x) > 0.85 || Math.abs(v3.y) > 0.8 || v3.z > 1) continue;
      // 힌트(필요한 정책)가 있는 생각을 우선으로 보여줌
      const lot = world.lots[c.lot];
      const t = citizenThought({ ...c, zone: lot?.zone }, thoughtCtx, bubbleTick + 1);
      candidates.push({ c, w, score: dist + Math.random() * 25 - (t.hint ? 30 : 0) });
    }
    candidates.sort((a, b) => a.score - b.score);
    // 너무 겹치지 않게 화면 위치가 떨어진 사람 위주로
    const chosen = [];
    for (const cand of candidates) {
      if (chosen.length >= options.bubbleCount) break;
      v3.copy(cand.w.world).project(camera);
      const sx = ((v3.x + 1) / 2) * rect.width;
      const sy = ((1 - v3.y) / 2) * rect.height;
      if (chosen.some((o) => Math.abs(o.sx - sx) < 150 && Math.abs(o.sy - sy) < 60)) continue;
      chosen.push({ ...cand, sx, sy });
    }
    bubbleTick++;
    bubbles.forEach((b, i) => {
      const ch = chosen[i];
      if (!ch || !options.showBubbles || i >= options.bubbleCount) {
        b.el.style.display = 'none';
        b.walker = null;
        return;
      }
      const lot = world.lots[ch.c.lot];
      const t = citizenThought({ ...ch.c, zone: lot?.zone }, thoughtCtx, bubbleTick);
      b.el.innerHTML = '';
      const main = document.createElement('div');
      main.textContent = `${t.emoji} ${t.text}`;
      b.el.appendChild(main);
      if (t.hint) {
        const hint = document.createElement('div');
        hint.className = 'bubble-hint';
        hint.textContent = `💡 ${POLICY_MAP[t.hint].name}`;
        b.el.appendChild(hint);
      }
      b.el.style.display = 'block';
      b.el.classList.remove('pop');
      void b.el.offsetWidth; // 애니메이션 다시 시작
      b.el.classList.add('pop');
      b.walker = ch.w;
    });
  };

  const placeOverlays = () => {
    const w = renderer.domElement.clientWidth;
    const h = renderer.domElement.clientHeight;
    // 너무 멀리서 볼 때는 생각풍선이 겹쳐 보여서 숨김
    const zoomedOut = camera.position.distanceTo(controls.target) > 90;
    for (const b of bubbles) {
      if (!b.walker) continue;
      if (zoomedOut) {
        b.el.style.visibility = 'hidden';
        continue;
      }
      v3.copy(b.walker.world);
      v3.y += 0.9;
      v3.project(camera);
      if (v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) {
        b.el.style.visibility = 'hidden';
        continue;
      }
      b.el.style.visibility = 'visible';
      b.el.style.transform = `translate(${((v3.x + 1) / 2) * w}px, ${((1 - v3.y) / 2) * h}px) translate(-50%, -100%)`;
    }
    for (const l of labels) {
      v3.copy(l.pos).project(camera);
      const dist = l.pos.distanceTo(camera.position);
      const visible = v3.z < 1 && Math.abs(v3.x) < 1 && Math.abs(v3.y) < 1 && dist > 25;
      l.el.style.display = visible ? 'block' : 'none';
      if (visible) l.el.style.transform = `translate(${((v3.x + 1) / 2) * w}px, ${((1 - v3.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  };

  // ── 마우스 오버 (건물 정보) ──
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDown = false;
  let lastPick = 0;
  // 화면 좌표에 있는 건물 찾기 (마우스 올리기 + 📱 톡 누르기 둘 다 씀)
  const pickAt = (clientX, clientY) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(buildingMeshes, false);
    if (hits.length && hits[0].instanceId != null) {
      const type = PART_TYPES.find((t) => partMeshes[t] === hits[0].object);
      const id = slotToCitizen[type]?.[hits[0].instanceId];
      if (id != null) return { id, x: clientX - rect.left, y: clientY - rect.top };
    }
    return null;
  };
  let downAt = null;
  const onPointerMove = (e) => {
    if (pointerDown || e.pointerType === 'touch') return;
    const now = performance.now();
    if (now - lastPick < 50) return;
    lastPick = now;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(buildingMeshes, false);
    if (hits.length && hits[0].instanceId != null) {
      const type = PART_TYPES.find((t) => partMeshes[t] === hits[0].object);
      const id = slotToCitizen[type]?.[hits[0].instanceId];
      if (id != null) {
        onHover({ id, x: e.clientX - rect.left, y: e.clientY - rect.top });
        return;
      }
    }
    onHover(null);
  };
  const onPointerDown = (e) => {
    pointerDown = true;
    downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    onHover(null);
  };
  const onPointerUp = (e) => {
    pointerDown = false;
    // 📱 거의 안 움직이고 짧게 눌렀으면 "톡" → 그 건물 정보 보여주기
    if (downAt && e.pointerType === 'touch' && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 8 && performance.now() - downAt.t < 350) {
      onHover(pickAt(e.clientX, e.clientY));
    }
    downAt = null;
  };
  // 폰에서는 손가락을 떼면 pointerleave가 바로 따라와서, 터치일 땐 정보창을 닫지 않음
  const onLeave = (e) => {
    if (e.pointerType !== 'touch') onHover(null);
  };
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onLeave);
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

  // ── 크기 변경 ──
  const ro = new ResizeObserver(() => {
    const w = mount.clientWidth;
    const h = mount.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  ro.observe(mount);

  // ── 🌗 밤낮 + 😷 환경 ──
  let dayTime = 0.32; // 0~1 (0.25 해 뜸, 0.5 정오, 0.75 해 짐)
  let nightAmount = 0;
  let clockLabel = '';
  const skyDay = new THREE.Color('#9cc9ee');
  const skyNight = new THREE.Color('#0b1230');
  const skySunset = new THREE.Color('#f39a5b');
  const smog = new THREE.Color('#a8a08a');
  const sunWarm = new THREE.Color('#ffb36b');
  const sunWhite = new THREE.Color('#fff4dd');
  const waterClean = new THREE.Color('#2a78c2');
  const waterDirty = new THREE.Color('#4f6a5a');
  const tmpC = new THREE.Color();
  const updateSky = (dt) => {
    if (options.dayNight) dayTime = (dayTime + (dt * options.timeScale) / options.dayLength) % 1;
    else dayTime = 0.35;
    const elev = Math.sin((dayTime - 0.25) * Math.PI * 2); // 해 높이 (-1~1)
    const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.25);
    nightAmount = 1 - day;
    const sunsetAmt = Math.max(0, 1 - Math.abs(elev) / 0.25) * 0.8;
    const az = (dayTime - 0.25) * Math.PI * 2;
    sun.position.set(Math.cos(az) * -110, Math.max(0.08, elev) * 120 + 8, 40);
    sun.intensity = 1.7 * day;
    sun.color.copy(sunWhite).lerp(sunWarm, sunsetAmt);
    moon.intensity = 0.45 * nightAmount;
    hemi.intensity = 0.22 + 0.88 * day;
    sharedUniforms.uNight.value = nightAmount;

    // 하늘색: 낮 ↔ 밤, 노을, 그리고 환경이 나쁘면 누렇게 뿌옘
    const haze = Math.max(0, (60 - env) / 60);
    tmpC.copy(skyNight).lerp(skyDay, day).lerp(skySunset, sunsetAmt * day * 0.7).lerp(smog, haze * 0.7 * (0.3 + 0.7 * day));
    scene.background.copy(tmpC);
    scene.fog.color.copy(tmpC);
    scene.fog.near = 170 - haze * 130;
    scene.fog.far = 420 - haze * 260;
    waterMat.color.copy(waterClean).lerp(waterDirty, haze).multiplyScalar(0.35 + 0.65 * day);

    const label = !options.dayNight ? '☀️ 낮 (고정)' : elev > 0.25 ? '☀️ 낮' : elev > -0.05 ? (dayTime < 0.5 ? '🌅 아침' : '🌇 저녁') : '🌙 밤';
    const full = `${label}${haze > 0.15 ? ' · 😷 미세먼지' : ''}`;
    if (clockEl && full !== clockLabel) {
      clockLabel = full;
      clockEl.textContent = full;
      setMusicMood(label.includes('밤') ? 'night' : 'day'); // 🎵 밤엔 잔잔한 음악
    }
  };

  // ── 메인 루프 ──
  let last = performance.now();
  let elapsed = 0;
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  let raf;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const nowMs = performance.now();
    const dt = Math.min(0.05, (nowMs - last) / 1000);
    last = nowMs;
    elapsed += dt;

    // 키보드 이동
    if (keys.size) {
      flight = null;
      const dist = camera.position.distanceTo(controls.target);
      const speed = Math.max(8, dist * 0.9) * dt * options.moveSpeed;
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      right.crossVectors(forward, camera.up).normalize();
      const move = new THREE.Vector3();
      if (keys.has('w') || keys.has('arrowup')) move.add(forward);
      if (keys.has('s') || keys.has('arrowdown')) move.sub(forward);
      if (keys.has('d') || keys.has('arrowright')) move.add(right);
      if (keys.has('a') || keys.has('arrowleft')) move.sub(right);
      move.multiplyScalar(speed);
      camera.position.add(move);
      controls.target.add(move);
      if (keys.has('q') || keys.has('e')) {
        const angle = (keys.has('q') ? 1 : -1) * dt * 1.2 * options.rotateSpeed;
        const offset = camera.position.clone().sub(controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        camera.position.copy(controls.target).add(offset);
      }
    }

    // 부드러운 카메라 이동 (수도/전체 버튼)
    if (flight) {
      flight.t = Math.min(1, flight.t + dt * 1.2);
      const e = 1 - Math.pow(1 - flight.t, 3);
      camera.position.lerpVectors(flight.fromPos, flight.toPos, e);
      controls.target.lerpVectors(flight.fromTarget, flight.toTarget, e);
      if (flight.t >= 1) flight = null;
    }

    // 맵 밖으로 못 나가게
    const lim = HALF - 2;
    const clampedX = Math.max(-lim, Math.min(lim, controls.target.x));
    const clampedZ = Math.max(-lim, Math.min(lim, controls.target.z));
    if (clampedX !== controls.target.x || clampedZ !== controls.target.z) {
      camera.position.x += clampedX - controls.target.x;
      camera.position.z += clampedZ - controls.target.z;
      controls.target.x = clampedX;
      controls.target.z = clampedZ;
    }
    controls.update();

    updateSky(dt);
    if (buildingsDirty) buildingsDirty = updateBuildings();
    updatePeople(dt);

    if (elapsed - lastBubblePick > 4.5) {
      lastBubblePick = elapsed;
      pickBubbles();
    }
    placeOverlays();

    renderer.render(scene, camera);
  };
  loop();

  return {
    setCitizens,
    setOptions,
    setWorld,
    flyTo,
    zoomBy,
    rotateBy,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onPointerUp);
      disposables.forEach((d) => d.dispose());
      [...buildingMeshes, debtMarks, people, trees, cranes].forEach((m) => m.dispose());
      terrain.geometry.dispose();
      terrain.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labels.forEach((l) => l.el.remove());
      bubbles.forEach((b) => b.el.remove());
    },
  };
}

// ── 보조 함수들 ──

function tileHeight(world, x, z) {
  const xi = Math.max(0, Math.min(N - 1, Math.round(x)));
  const zi = Math.max(0, Math.min(N - 1, Math.round(z)));
  return world.height[zi * N + xi];
}

// 땅 높이 (바다면 해수면)
function groundY(world, x, z) {
  const xi = Math.max(0, Math.min(N - 1, Math.round(x)));
  const zi = Math.max(0, Math.min(N - 1, Math.round(z)));
  const b = world.biome[zi * N + xi];
  const e = tileHeight(world, x, z);
  if (b === BIOME.RIVER) return Math.max(SEA_LEVEL, e) * HEIGHT_SCALE + 0.05;
  return Math.max(SEA_LEVEL, e) * HEIGHT_SCALE;
}


// 지형 메시: 타일마다 평평한 사각형 (복셀 느낌) + 높이 차이는 옆면으로
function buildTerrain(world) {
  const positions = [];
  const colors = [];
  const c = new THREE.Color();
  const side = new THREE.Color();
  const H = (x, z) => {
    if (x < 0 || z < 0 || x >= N || z >= N) return -0.4 * HEIGHT_SCALE;
    const e = world.height[z * N + x];
    const b = world.biome[z * N + x];
    if (b === BIOME.SEA || b === BIOME.DEEP_SEA) return e * HEIGHT_SCALE * 0.6;
    if (b === BIOME.RIVER) return Math.max(SEA_LEVEL, e) * HEIGHT_SCALE + 0.05;
    return Math.max(SEA_LEVEL + 0.01, e) * HEIGHT_SCALE;
  };
  const quad = (a, b, c2, d, color) => {
    positions.push(...a, ...b, ...c2, ...a, ...c2, ...d);
    for (let i = 0; i < 6; i++) colors.push(color.r, color.g, color.b);
  };

  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = z * N + x;
      const b = world.biome[i];
      const h = H(x, z);
      c.set(BIOME_COLORS[b]);
      // 같은 생물군계 안에서도 살짝 얼룩덜룩하게
      const n = (world.moisture[i] + 1) * 0.5;
      c.offsetHSL(0, 0, (n - 0.5) * 0.06 + ((x * 7 + z * 13) % 5) * 0.004);
      if (b === BIOME.FARM && (x + z) % 4 < 2) c.offsetHSL(0.03, 0, -0.04); // 밭고랑
      const x0 = wx(x) - 0.5;
      const x1 = x0 + 1;
      const z0 = wz(z) - 0.5;
      const z1 = z0 + 1;
      quad([x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0], c);

      // 옆 타일보다 높으면 절벽 옆면 추가
      side.copy(c).offsetHSL(0, -0.05, -0.12);
      const hx = H(x + 1, z);
      if (hx < h) quad([x1, h, z0], [x1, h, z1], [x1, hx, z1], [x1, hx, z0], side);
      const hxm = H(x - 1, z);
      if (hxm < h) quad([x0, h, z1], [x0, h, z0], [x0, hxm, z0], [x0, hxm, z1], side);
      const hz = H(x, z + 1);
      if (hz < h) quad([x1, h, z1], [x0, h, z1], [x0, hz, z1], [x1, hz, z1], side);
      const hzm = H(x, z - 1);
      if (hzm < h) quad([x0, h, z0], [x1, h, z0], [x1, hzm, z0], [x0, hzm, z0], side);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  return new THREE.Mesh(geo, mat);
}
