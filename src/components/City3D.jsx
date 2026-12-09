import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { getWorld, BIOME, HEIGHT_SCALE, SEA_LEVEL, WORLD_SIZE } from '../sim/world.js';
import { HOUSING_TIERS, SECTORS, housingTier } from '../sim/sectors.js';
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
} from './three/models.js';

// 🎥 3D 도시
// 조작: 왼쪽 드래그 = 이동, 오른쪽 드래그 = 회전, 휠 = 줌, WASD/방향키 = 이동, Q/E = 회전

const N = WORLD_SIZE;
const HALF = N / 2;
const MAX_CITIZENS = 1000;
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
  const world = useMemo(() => getWorld(game.seed), [game.seed]);
  const mountRef = useRef(null);
  const bubbleLayerRef = useRef(null);
  const labelLayerRef = useRef(null);
  const engineRef = useRef(null);
  const [hover, setHover] = useState(null); // { id, x, y }
  const [focusSector, setFocusSector] = useState(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showBubbles, setShowBubbles] = useState(true);

  // 3D 장면은 월드(시드)가 바뀔 때만 새로 만듦
  useEffect(() => {
    const engine = createScene(mountRef.current, bubbleLayerRef.current, labelLayerRef.current, world, setHover);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [world]);

  // 게임 상태가 바뀌면 건물·사람·생각풍선 갱신
  useEffect(() => {
    engineRef.current?.setCitizens(game.citizens, thoughtContext(game, world));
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
        <div className="cam-help">🖱️ 왼쪽 드래그 이동 · 오른쪽 드래그 회전 · 휠 줌 · ⌨️ WASD 이동 · Q/E 회전</div>
      </div>

      <div className="city-legend">
        <div className="legend-row">
          <span className="legend-title">
            👥 인구 {pop.toLocaleString('ko-KR')}명 <small className="muted">(도시 {pop - rural} · 시골 {rural})</small>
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

function createScene(mount, bubbleLayer, labelLayer, world, onHover) {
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

  // 조명: 하늘빛 + 햇빛(그림자)
  scene.add(new THREE.HemisphereLight('#dbeeff', '#4a5a3a', 1.1));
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

  // ── 지형 ──
  const terrain = buildTerrain(world);
  track(terrain.geometry);
  track(terrain.material);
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
  world.trees.forEach((t, i) => {
    const y = groundY(world, t.x, t.z);
    m4.makeScale(t.s, t.s, t.s).setPosition(wx(t.x), y, wz(t.z));
    trees.setMatrixAt(i, m4);
    trees.setColorAt(i, col.set(t.snowy ? '#5f7a5a' : i % 3 ? '#2f6b34' : '#3c7d3a'));
  });
  trees.castShadow = true;
  scene.add(trees);

  // ── 건물: 도형 종류별 인스턴스 메시 (창문 상자, 일반 상자, 원기둥, 지붕, 뾰족탑) ──
  const MAX_PARTS = (MAX_CITIZENS + 200) * 4;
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
  const debtMarks = new THREE.InstancedMesh(debtGeo, debtMat, MAX_CITIZENS + 200);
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
  const labels = world.cities.map((c) => {
    const el = document.createElement('div');
    el.className = 'city-label';
    el.textContent = `${c.capital ? '⭐ ' : ''}${c.name}`;
    labelLayer.appendChild(el);
    return { el, pos: new THREE.Vector3(wx(c.x), groundY(world, c.x, c.z) + 12, wz(c.z)) };
  });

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
  let options = { focusSector: null, autoRotate: false, showBubbles: true, timeScale: 1, rotateSpeed: 1, moveSpeed: 1, zoomSpeed: 1, bubbleCount: 7, shadows: true, lowQuality: false };
  const heights = new Map(); // id → 현재 건물 높이 (애니메이션용)
  const walkers = new Map(); // id → { pos, target, speed, home }
  let slotToCitizen = {};
  let buildingsDirty = true;
  let bubbleTick = 0;
  let lastBubblePick = -999;

  const setCitizens = (list, ctx) => {
    citizens = list;
    thoughtCtx = ctx;
    const alive = new Set(list.map((c) => c.id));
    for (const id of [...walkers.keys()]) if (!alive.has(id)) walkers.delete(id);
    for (const c of list) {
      if (!walkers.has(c.id) && c.lot >= 0) {
        const lot = world.lots[c.lot];
        const home = new THREE.Vector2(lot.x, lot.z);
        walkers.set(c.id, {
          pos: home.clone().add(new THREE.Vector2(Math.random() - 0.5, Math.random() - 0.5)),
          target: home.clone(),
          home,
          speed: 0.45 + Math.random() * 0.4,
          wait: Math.random() * 3,
          yaw: Math.random() * Math.PI * 2,
          phase: Math.random() * 6,
          swing: 0,
        });
      }
    }
    buildingsDirty = true;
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
    for (const c of citizens) {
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
    let k = 0;
    peopleIds.length = 0;
    for (const c of citizens) {
      const w = walkers.get(c.id);
      if (!w) continue;
      const elderly = c.age >= 70 ? 0.6 : 1;
      let movingNow = false;
      if (ts > 0) {
        if (w.wait > 0) w.wait -= dt * ts;
        else {
          const dx = w.target.x - w.pos.x;
          const dz = w.target.y - w.pos.y;
          const d = Math.hypot(dx, dz);
          if (d < 0.05) {
            // 집 근처에서 다음 목적지 고르기 (물·산 위는 안 감)
            for (let tries = 0; tries < 6; tries++) {
              const tx = w.home.x + (Math.random() - 0.5) * 7;
              const tz = w.home.y + (Math.random() - 0.5) * 7;
              if (walkable(world, tx, tz)) {
                w.target.set(tx, tz);
                break;
              }
            }
            w.wait = Math.random() * 3;
          } else {
            const step = Math.min(d, w.speed * elderly * dt * ts);
            w.pos.x += (dx / d) * step;
            w.pos.y += (dz / d) * step;
            w.yaw = Math.atan2(dx, dz);
            w.phase += step * 22;
            movingNow = true;
          }
        }
      }
      // 멈추면 팔다리를 천천히 제자리로
      w.swing = movingNow ? Math.sin(w.phase) * 0.7 : w.swing * 0.85;
      const y = groundY(world, w.pos.x, w.pos.y);
      w.world = w.world ?? new THREE.Vector3();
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
    for (const c of citizens) {
      if (options.focusSector && c.sector !== options.focusSector) continue;
      const w = walkers.get(c.id);
      if (!w?.world) continue;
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
  const onPointerMove = (e) => {
    if (pointerDown) return;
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
  const onPointerDown = () => {
    pointerDown = true;
    onHover(null);
  };
  const onPointerUp = () => {
    pointerDown = false;
  };
  const onLeave = () => onHover(null);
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
    flyTo,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onPointerUp);
      disposables.forEach((d) => d.dispose());
      [...buildingMeshes, debtMarks, people, trees].forEach((m) => m.dispose());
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

function walkable(world, x, z) {
  if (x < 1 || z < 1 || x > N - 2 || z > N - 2) return false;
  const b = world.biome[Math.round(z) * N + Math.round(x)];
  return b !== BIOME.SEA && b !== BIOME.DEEP_SEA && b !== BIOME.RIVER && b !== BIOME.MOUNTAIN && b !== BIOME.SNOW;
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
