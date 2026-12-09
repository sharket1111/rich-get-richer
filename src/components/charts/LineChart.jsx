import { useState } from 'react';
import { useWidth, niceTicks } from './useWidth.js';

// 선 그래프: 마우스를 올리면 세로선 + 툴팁으로 그 해의 값을 보여줌
// series: [{ name, color, values }], labels: x축 값(연도)
export default function LineChart({ series, labels, format = (v) => v, height = 200, refLine, minY, maxY, ariaLabel }) {
  const [ref, width] = useWidth();
  const [hoverIdx, setHoverIdx] = useState(null);

  const m = { top: 14, right: series.length > 1 ? 70 : 16, bottom: 26, left: 48 };
  const w = width - m.left - m.right;
  const h = height - m.top - m.bottom;

  const all = series.flatMap((s) => s.values);
  if (refLine) all.push(refLine.value);
  const ticks = niceTicks(minY ?? Math.min(...all), maxY ?? Math.max(...all), 4);
  const y0 = ticks[0];
  const y1 = ticks[ticks.length - 1];
  const n = labels.length;
  const x = (i) => (n <= 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v) => h - ((v - y0) / (y1 - y0)) * h;

  const labelStep = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 60))));

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left - m.left;
    const i = n <= 1 ? 0 : Math.round((px / w) * (n - 1));
    setHoverIdx(Math.max(0, Math.min(n - 1, i)));
  };

  // 오른쪽 끝 이름표가 겹치지 않게 살짝 밀어냄
  const endLabels = series
    .map((s) => ({ name: s.name, color: s.color, y: y(s.values[s.values.length - 1]) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i++) {
    if (endLabels[i].y - endLabels[i - 1].y < 14) endLabels[i].y = endLabels[i - 1].y + 14;
  }

  const tipLeft = hoverIdx !== null ? m.left + x(hoverIdx) : 0;

  return (
    <div className="chart" ref={ref}>
      {series.length > 1 && (
        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.name} className="legend-item">
              <i className="swatch-line" style={{ background: s.color }} /> {s.name}
            </span>
          ))}
        </div>
      )}
      <svg width={width} height={height} role="img" aria-label={ariaLabel} onPointerMove={onMove} onPointerLeave={() => setHoverIdx(null)}>
        <g transform={`translate(${m.left},${m.top})`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={0} x2={w} y1={y(t)} y2={y(t)} className="grid" />
              <text x={-8} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
                {format(t)}
              </text>
            </g>
          ))}
          {labels.map((l, i) =>
            // 연도가 많으면 최대 8개 정도만 띄엄띄엄 (마지막 연도는 항상 표시, 바로 앞 라벨과 겹치면 생략)
            (i % labelStep === 0 && (i === n - 1 || n - 1 - i >= labelStep * 0.6)) || i === n - 1 ? (
              <text key={l} x={x(i)} y={h + 18} className="axis" textAnchor="middle">
                {l}
              </text>
            ) : null,
          )}

          {refLine && (
            <g>
              <line x1={0} x2={w} y1={y(refLine.value)} y2={y(refLine.value)} className="ref-line" />
              <text x={4} y={y(refLine.value) - 5} className="ref-label">
                {refLine.label}
              </text>
            </g>
          )}

          {series.map((s) => (
            <g key={s.name}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
              />
              <circle cx={x(s.values.length - 1)} cy={y(s.values[s.values.length - 1])} r={4} fill={s.color} stroke="var(--surface-1)" strokeWidth={2} />
            </g>
          ))}

          {series.length > 1 &&
            endLabels.map((l) => (
              <text key={l.name} x={w + 8} y={l.y} className="end-label" dominantBaseline="middle">
                {l.name}
              </text>
            ))}

          {hoverIdx !== null && (
            <g pointerEvents="none">
              <line x1={x(hoverIdx)} x2={x(hoverIdx)} y1={0} y2={h} className="crosshair" />
              {series.map((s) => (
                <circle key={s.name} cx={x(hoverIdx)} cy={y(s.values[hoverIdx])} r={4.5} fill={s.color} stroke="var(--surface-1)" strokeWidth={2} />
              ))}
            </g>
          )}
          <rect x={0} y={0} width={w} height={h} fill="transparent" />
        </g>
      </svg>
      {hoverIdx !== null && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(tipLeft, 70), width - 70), top: 4 }}>
          <div className="tip-head">{labels[hoverIdx]}년</div>
          {series.map((s) => (
            <div key={s.name} className="tip-row">
              <span>
                <i className="swatch-line" style={{ background: s.color }} /> {s.name}
              </span>
              <b>{format(s.values[hoverIdx])}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
