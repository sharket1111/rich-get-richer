import { useEffect, useMemo, useRef, useState } from 'react';
import { MAP_COLS, MAP_ROWS } from '../sim/engine.js';
import { HOUSING_TIERS, SECTORS, housingTier } from '../sim/sectors.js';
import { formatMoney } from '../sim/stats.js';

// 아이소메트릭(비스듬히 내려다보는) 도시맵
// 시민 1명 = 건물 1채. 자산이 많을수록 높고 화려한 건물.

const TILE_W = 44;
const TILE_H = 22;
const MAX_BUILDING = 150;
const PAD_TOP = 70; // 뒤쪽(위)엔 높은 건물이 거의 없어서 여백을 줄임
const RIVER = 46; // 오른쪽 위 한강 폭
const CANVAS_W = (MAP_COLS + MAP_ROWS) * (TILE_W / 2) + RIVER * 2 + 20;
const CANVAS_H = (MAP_COLS + MAP_ROWS) * (TILE_H / 2) + PAD_TOP + RIVER + 20;
const ORIGIN_X = MAP_ROWS * (TILE_W / 2) + 10;
const ORIGIN_Y = PAD_TOP + RIVER;

// 건물 등급별 색 [윗면, 왼쪽면, 오른쪽면]
const TIER_STYLE = [
  { colors: ['#6b6f7a', '#4a4d56', '#3b3e46'], inset: 0.3, base: 5 }, // 고시원·반지하
  { colors: ['#d7b48c', '#b08a62', '#8f6e4d'], inset: 0.2, base: 16 }, // 빌라
  { colors: ['#a9c7ea', '#7a9cc4', '#5f7fa6'], inset: 0.14, base: 34 }, // 아파트
  { colors: ['#6aa5f0', '#3f78c6', '#2f5e9e'], inset: 0.12, base: 64 }, // 고급 아파트
  { colors: ['#ffd66b', '#d9a72e', '#b0841c'], inset: 0.1, base: 110 }, // 펜트하우스
];

function targetHeight(wealth) {
  const tier = housingTier(wealth);
  const t = HOUSING_TIERS[tier];
  const nextMin = HOUSING_TIERS[tier + 1]?.min ?? t.min * 10;
  const lo = Number.isFinite(t.min) ? t.min : 0;
  // 같은 등급 안에서도 자산에 따라 조금씩 높이가 다름
  const within = Math.min(1, Math.max(0, Math.log(Math.max(wealth, lo + 1) / Math.max(lo, 1)) / Math.log(Math.max(nextMin, 2) / Math.max(lo, 1))));
  const base = TIER_STYLE[tier].base;
  const nextBase = TIER_STYLE[tier + 1]?.base ?? MAX_BUILDING;
  return Math.min(MAX_BUILDING, base + (nextBase - base) * 0.6 * (Number.isFinite(within) ? within : 0));
}

function iso(col, row) {
  return {
    x: ORIGIN_X + (col - row) * (TILE_W / 2),
    y: ORIGIN_Y + (col + row) * (TILE_H / 2),
  };
}

export default function CityMap({ game }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const heightsRef = useRef(new Map());
  const pathsRef = useRef([]);
  const [hover, setHover] = useState(null); // { id, x, y }
  const [focusSector, setFocusSector] = useState(null);

  const citizens = game.citizens;
  const byId = useMemo(() => new Map(citizens.map((c) => [c.id, c])), [citizens]);

  // 그리기 순서: 뒤(위쪽)부터 앞(아래쪽)으로
  const order = useMemo(
    () => [...citizens].sort((a, b) => a.lot.col + a.lot.row - (b.lot.col + b.lot.row) || a.lot.col - b.lot.col),
    [citizens],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let frame;
    const heights = heightsRef.current;

    const draw = () => {
      let moving = false;
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      drawGround(ctx);

      const paths = [];
      for (const c of order) {
        const target = targetHeight(c.wealth);
        const cur = heights.get(c.id) ?? 2;
        const nextH = Math.abs(target - cur) < 0.5 ? target : cur + (target - cur) * 0.12;
        if (nextH !== target) moving = true;
        heights.set(c.id, nextH);

        const dim = focusSector && c.sector !== focusSector;
        const path = drawBuilding(ctx, c, nextH, dim, hover?.id === c.id);
        paths.push({ id: c.id, path });
      }
      pathsRef.current = paths;
      if (moving) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [order, focusSector, hover?.id]);

  const onMove = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const sy = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    const ctx = canvas.getContext('2d');
    // isPointInPath는 실제 픽셀 좌표를 받으므로 화면 배율(dpr)을 곱해줌
    const dpr = window.devicePixelRatio || 1;
    let found = null;
    // 앞에 있는 건물부터 검사
    for (let i = pathsRef.current.length - 1; i >= 0; i--) {
      if (ctx.isPointInPath(pathsRef.current[i].path, sx * dpr, sy * dpr)) {
        found = pathsRef.current[i].id;
        break;
      }
    }
    if (found === null) {
      if (hover) setHover(null);
      return;
    }
    const wrapRect = wrapRef.current.getBoundingClientRect();
    setHover({ id: found, x: e.clientX - wrapRect.left, y: e.clientY - wrapRect.top });
  };

  const hovered = hover ? byId.get(hover.id) : null;
  const now = game.history[game.history.length - 1];
  const sectorCounts = now.sectorCounts;

  return (
    <div className="city">
      <div className="city-canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="city-canvas"
          style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={`시민 200명의 도시. ${HOUSING_TIERS.map((t, i) => `${t.name} ${now.tierCounts[i]}명`).join(', ')}`}
        />
        <div className="river-label">🌊 한강뷰</div>
        <div className="outskirts-label">🏚️ 외곽</div>
        {hovered && <CitizenTooltip c={hovered} x={hover.x} y={hover.y} wrap={wrapRef.current} />}
      </div>

      <div className="city-legend">
        <div className="legend-row">
          <span className="legend-title">🏠 주거 (자산 기준)</span>
          {HOUSING_TIERS.map((t, i) => (
            <span key={t.name} className="legend-item">
              <i className="swatch" style={{ background: TIER_STYLE[i].colors[0] }} />
              {t.name} <b>{now.tierCounts[i]}</b>
            </span>
          ))}
          <span className="legend-item">
            <i className="debt-dot" /> 빚더미 <b>{Math.round(now.inDebt * 200)}</b>
          </span>
        </div>
        <div className="legend-row">
          <span className="legend-title">👷 직업별로 보기</span>
          {Object.entries(SECTORS).map(([id, s]) => (
            <button
              key={id}
              className={`chip ${focusSector === id ? 'active' : ''}`}
              onClick={() => setFocusSector(focusSector === id ? null : id)}
              aria-pressed={focusSector === id}
            >
              {s.emoji} {s.name} <b>{sectorCounts[id]}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function CitizenTooltip({ c, x, y, wrap }) {
  const tier = housingTier(c.wealth);
  const s = SECTORS[c.sector];
  const width = 220;
  const maxX = (wrap?.clientWidth ?? 600) - width - 8;
  const left = Math.min(maxX, x + 14);
  const top = Math.max(8, y - 130);
  return (
    <div className="citizen-tip" style={{ left, top, width }}>
      <div className="tip-head">
        {s.emoji} {s.name} · {c.age}세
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
        <span>기분</span>
        <b>{c.mood >= 65 ? '😄' : c.mood >= 50 ? '🙂' : c.mood >= 35 ? '😐' : c.mood >= 20 ? '😟' : '😡'} {Math.round(c.mood)}</b>
      </div>
    </div>
  );
}

// ───────────── 그리기 함수 ─────────────

function drawGround(ctx) {
  // 한강 (오른쪽 위 가장자리)
  const a = iso(0, 0);
  const b = iso(MAP_COLS, 0);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(b.x + RIVER, b.y - RIVER / 2);
  ctx.lineTo(a.x + RIVER, a.y - RIVER / 2);
  ctx.closePath();
  const grad = ctx.createLinearGradient(a.x, a.y, a.x + RIVER, a.y - RIVER / 2);
  grad.addColorStop(0, '#1f4f7a');
  grad.addColorStop(1, '#2e6fa3');
  ctx.fillStyle = grad;
  ctx.fill();

  // 땅
  for (let row = 0; row < MAP_ROWS; row++) {
    for (let col = 0; col < MAP_COLS; col++) {
      const p = iso(col, row);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + TILE_W / 2, p.y + TILE_H / 2);
      ctx.lineTo(p.x, p.y + TILE_H);
      ctx.lineTo(p.x - TILE_W / 2, p.y + TILE_H / 2);
      ctx.closePath();
      ctx.fillStyle = (col + row) % 2 ? '#283028' : '#2b342b';
      ctx.fill();
      ctx.strokeStyle = '#1e241e';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

function drawBuilding(ctx, c, h, dim, highlighted) {
  const tier = housingTier(c.wealth);
  const style = TIER_STYLE[tier];
  const p = iso(c.lot.col, c.lot.row);
  const hw = (TILE_W / 2) * (1 - style.inset * 2);
  const hh = (TILE_H / 2) * (1 - style.inset * 2);
  const cx = p.x;
  const cy = p.y + TILE_H / 2; // 타일 중심

  // 바닥 마름모의 네 꼭짓점
  const top = { x: cx, y: cy - hh };
  const right = { x: cx + hw, y: cy };
  const bottom = { x: cx, y: cy + hh };
  const left = { x: cx - hw, y: cy };

  ctx.save();
  ctx.globalAlpha = dim ? 0.18 : 1;

  // 왼쪽 면
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(bottom.x, bottom.y - h);
  ctx.lineTo(left.x, left.y - h);
  ctx.closePath();
  ctx.fillStyle = style.colors[1];
  ctx.fill();

  // 오른쪽 면
  ctx.beginPath();
  ctx.moveTo(bottom.x, bottom.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(right.x, right.y - h);
  ctx.lineTo(bottom.x, bottom.y - h);
  ctx.closePath();
  ctx.fillStyle = style.colors[2];
  ctx.fill();

  // 창문 (아파트 이상)
  if (tier >= 2 && h > 20) {
    ctx.fillStyle = tier === 4 ? 'rgba(255,250,220,0.7)' : 'rgba(255,240,180,0.45)';
    for (let fy = 8; fy < h - 4; fy += 7) {
      for (const t of [0.3, 0.7]) {
        const wx = left.x + (bottom.x - left.x) * t;
        const wy = left.y + (bottom.y - left.y) * t - fy;
        ctx.fillRect(wx - 1, wy - 2, 2, 3);
        const rx = bottom.x + (right.x - bottom.x) * t;
        const ry = bottom.y + (right.y - bottom.y) * t - fy;
        ctx.fillRect(rx - 1, ry - 2, 2, 3);
      }
    }
  }

  // 윗면 (지붕)
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - h);
  ctx.lineTo(right.x, right.y - h);
  ctx.lineTo(bottom.x, bottom.y - h);
  ctx.lineTo(left.x, left.y - h);
  ctx.closePath();
  ctx.fillStyle = style.colors[0];
  ctx.fill();

  if (highlighted) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // 빚더미 표시: 빨간 점
  if (c.wealth < 0) {
    ctx.beginPath();
    ctx.arc(cx, top.y - h - 6, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ff5a5f';
    ctx.fill();
    ctx.strokeStyle = '#1a1d25';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();

  // 마우스 감지용 외곽선 (건물 전체 실루엣 + 여유)
  const hit = new Path2D();
  hit.moveTo(left.x - 2, left.y + 2);
  hit.lineTo(bottom.x, bottom.y + 3);
  hit.lineTo(right.x + 2, right.y + 2);
  hit.lineTo(right.x + 2, right.y - h - 2);
  hit.lineTo(top.x, top.y - h - 10);
  hit.lineTo(left.x - 2, left.y - h - 2);
  hit.closePath();
  return hit;
}
