import { useState } from 'react';
import { useWidth, niceTicks } from './useWidth.js';

// 세로 막대 그래프 (한 가지 데이터). 막대에 마우스를 올리면 값이 나옴
// items: [{ label, value, sub? }]
export default function BarChart({ items, color = 'var(--series-1)', format = (v) => v, height = 210, ariaLabel, highlightLast }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);

  const m = { top: 14, right: 12, bottom: 30, left: 52 };
  const w = width - m.left - m.right;
  const h = height - m.top - m.bottom;
  const values = items.map((d) => d.value);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
  const y0 = ticks[0];
  const y1 = ticks[ticks.length - 1];
  const y = (v) => h - ((v - y0) / (y1 - y0)) * h;
  const slot = w / items.length;
  const barW = Math.min(36, slot - 2); // 막대 사이 2px 이상 간격

  return (
    <div className="chart" ref={ref}>
      <svg width={width} height={height} role="img" aria-label={ariaLabel} onPointerLeave={() => setHover(null)}>
        <g transform={`translate(${m.left},${m.top})`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={0} x2={w} y1={y(t)} y2={y(t)} className={t === 0 ? 'baseline' : 'grid'} />
              <text x={-8} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
                {format(t)}
              </text>
            </g>
          ))}
          {items.map((d, i) => {
            const cx = slot * i + slot / 2;
            const top = y(Math.max(0, d.value));
            const bottom = y(Math.min(0, d.value));
            const bh = Math.max(1, bottom - top);
            const r = Math.min(4, barW / 2, bh);
            const pos = d.value >= 0;
            // 막대 끝(데이터 쪽)만 둥글게
            const path = pos
              ? `M${cx - barW / 2},${bottom} V${top + r} Q${cx - barW / 2},${top} ${cx - barW / 2 + r},${top} H${cx + barW / 2 - r} Q${cx + barW / 2},${top} ${cx + barW / 2},${top + r} V${bottom} Z`
              : `M${cx - barW / 2},${top} V${bottom - r} Q${cx - barW / 2},${bottom} ${cx - barW / 2 + r},${bottom} H${cx + barW / 2 - r} Q${cx + barW / 2},${bottom} ${cx + barW / 2},${bottom - r} V${top} Z`;
            const faded = hover !== null && hover !== i;
            return (
              <g key={d.label} onPointerEnter={() => setHover(i)}>
                <rect x={slot * i} y={0} width={slot} height={h} fill="transparent" />
                <path d={path} fill={d.value < 0 ? 'var(--negative)' : color} opacity={faded ? 0.45 : highlightLast && i !== items.length - 1 && hover === null ? 0.85 : 1} />
                <text x={cx} y={h + 18} className="axis" textAnchor="middle">
                  {d.label}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(m.left + slot * hover + slot / 2, 70), width - 70), top: 4 }}>
          <div className="tip-head">{items[hover].sub ?? items[hover].label}</div>
          <div className="tip-row">
            <b>{format(items[hover].value)}</b>
          </div>
        </div>
      )}
    </div>
  );
}
