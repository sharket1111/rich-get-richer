import { useState } from 'react';
import LineChart from './charts/LineChart.jsx';
import BarChart from './charts/BarChart.jsx';
import { SECTORS } from '../sim/sectors.js';
import { formatMoney, formatPct } from '../sim/stats.js';
import InfoTip from './InfoTip.jsx';
import CountryCompare from './CountryCompare.jsx';

const pct0 = (v) => `${Math.round(v * 100)}%`;

export default function StatsPanel({ game }) {
  const [view, setView] = useState('charts'); // charts | table
  const h = game.history;
  const years = h.map((s) => s.year);
  const now = game.live ?? h[h.length - 1];
  // 변동률은 "작년 대비": 해가 막 바뀐 순간(1월)이면 작년 말과 재작년 말을 비교
  const fresh = game.month === 0 || !game.live;
  const prev = fresh ? h[h.length - 2] : h[h.length - 1];
  const hasPrev = !!prev;
  const first = prev ?? now;

  const tiles = [
    { label: '자산 지니계수', info: 'wealthGini', value: now.wealthGini.toFixed(3), d: now.wealthGini - first.wealthGini, good: 'down', fmt: (d) => d.toFixed(3), hint: '0=완전 평등, 1=한 명이 독차지' },
    { label: '소득 지니계수', info: 'incomeGini', value: now.incomeGini.toFixed(3), d: now.incomeGini - first.incomeGini, good: 'down', fmt: (d) => d.toFixed(3), hint: '세금·복지 반영 후 소득' },
    { label: '상위 10% 자산 비중', info: 'top10', value: formatPct(now.top10), d: now.top10 - first.top10, good: 'down', fmt: (d) => `${(d * 100).toFixed(1)}%p`, hint: '부자 10%가 가진 몫' },
    { label: '하위 50% 자산 비중', info: 'bottom50', value: formatPct(now.bottom50), d: now.bottom50 - first.bottom50, good: 'up', fmt: (d) => `${(d * 100).toFixed(1)}%p`, hint: '절반의 국민이 가진 몫' },
    { label: '빚더미 시민', info: 'inDebt', value: formatPct(now.inDebt, 0), d: now.inDebt - first.inDebt, good: 'down', fmt: (d) => `${(d * 100).toFixed(0)}%p`, hint: '순자산이 마이너스' },
    { label: '내 집 보유율', info: 'homeOwnership', value: formatPct(now.homeOwnership, 0), d: now.homeOwnership - first.homeOwnership, good: 'up', fmt: (d) => `${(d * 100).toFixed(0)}%p`, hint: '자가 거주 비율' },
    { label: '평균 집값', info: 'houseIndex', value: formatMoney(now.houseIndex), d: now.houseIndex / first.houseIndex - 1, good: 'down', fmt: (d) => `${(d * 100).toFixed(1)}%`, hint: '작년 대비 변화율' },
    { label: '인구', info: 'population', value: `${now.population}명`, d: now.population - first.population, good: 'up', fmt: (d) => `${Math.round(d)}명`, hint: '상한 없음 (집이 모자라면 과밀)' },
    { label: '환경 청결도', info: 'env', value: `${Math.round(now.env ?? 68)}`, d: (now.env ?? 68) - (first.env ?? 68), good: 'up', fmt: (d) => d.toFixed(1), hint: '0~100, 높을수록 깨끗' },
    { label: '1인당 경제 성장률', info: 'perCapitaGrowth', value: formatPct(now.perCapitaGrowth ?? now.gdpGrowth), d: null, hint: '1인당 GDP 증가율 (인구가 늘어난 효과는 뺌)' },
  ];

  return (
    <div className="stats">
      <div className="stats-head">
        <h2>
          📊 대한민국 경제 리포트 <small className="muted">· 변동은 작년 대비</small>
        </h2>
        <div className="seg" role="tablist">
          <button className={view === 'charts' ? 'active' : ''} onClick={() => setView('charts')}>
            그래프
          </button>
          <button className={view === 'table' ? 'active' : ''} onClick={() => setView('table')}>
            표로 보기
          </button>
        </div>
      </div>

      <div className="score-banner">
        <span>
          🏆 국정 점수 <b>{Math.round(game.score ?? 0).toLocaleString('ko-KR')}</b>
          <InfoTip id="score" />
        </span>
        <span className="muted small">
          지금 나라 상태 {Math.round(game.rating ?? 0)}점 → 매달 +{game.scoreGain ?? 0}점씩 쌓이는 중
        </span>
      </div>

      <div className="tiles">
        {tiles.map((t) => {
          const better = t.d === null ? null : t.good === 'down' ? t.d < -1e-4 : t.d > 1e-4;
          const worse = t.d === null ? null : t.good === 'down' ? t.d > 1e-4 : t.d < -1e-4;
          return (
            <div key={t.label} className="tile" title={t.hint}>
              <span className="tile-label">
                {t.label}
                <InfoTip id={t.info} />
              </span>
              <span className="tile-value">{t.value}</span>
              <span className={`tile-delta ${better ? 'good' : worse ? 'bad' : ''}`}>
                {t.d === null ? t.hint : !hasPrev ? '시작 시점 (작년 기록 없음)' : `${better ? '▲ 좋아짐' : worse ? '▼ 나빠짐' : '• 그대로'} (작년 대비 ${t.d > 0 ? '+' : ''}${t.fmt(t.d)})`}
              </span>
            </div>
          );
        })}
      </div>

      {view === 'charts' ? (
        <div className="chart-grid">
          <CountryCompare now={now} />
          <ChartCard title="불평등 지수 (지니계수)" info="wealthGini" note="낮을수록 평등해요">
            <LineChart
              labels={years}
              series={[
                { name: '자산', color: 'var(--series-1)', values: h.map((s) => s.wealthGini) },
                { name: '소득', color: 'var(--series-2)', values: h.map((s) => s.incomeGini) },
              ]}
              format={(v) => v.toFixed(2)}
              ariaLabel="연도별 자산·소득 지니계수"
            />
          </ChartCard>

          <ChartCard title="누가 나라의 부를 가졌나" info="top10" note="전체 자산 중 비중">
            <LineChart
              labels={years}
              series={[
                { name: '상위10%', color: 'var(--series-1)', values: h.map((s) => s.top10) },
                { name: '하위50%', color: 'var(--series-2)', values: h.map((s) => s.bottom50) },
              ]}
              format={pct0}
              minY={0}
              ariaLabel="상위 10%와 하위 50%의 자산 비중"
            />
          </ChartCard>

          <ChartCard title="10분위별 평균 자산 (올해)" info="deciles" note="1분위 = 가장 가난한 10%">
            <BarChart
              items={now.wealthDeciles.map((v, i) => ({ label: `${i + 1}`, sub: `${i + 1}분위 평균 자산`, value: v }))}
              format={formatMoney}
              ariaLabel="자산 10분위별 평균"
            />
          </ChartCard>

          <ChartCard title="직업 구성 (올해)" info="sectors" note="명">
            <BarChart
              items={Object.entries(SECTORS).map(([id, s]) => ({ label: s.emoji, sub: s.name, value: now.sectorCounts[id] }))}
              format={(v) => `${Math.round(v)}명`}
              ariaLabel="직업별 인원"
            />
          </ChartCard>

          <ChartCard title="인구" info="population" note="나라 살림·일자리·집값·복지에 따라 변해요">
            <LineChart labels={years} series={[{ name: '인구', color: 'var(--series-1)', values: h.map((s) => s.population) }]} format={(v) => `${Math.round(v)}명`} minY={0} ariaLabel="연도별 인구" />
          </ChartCard>

          <ChartCard title="지지율" info="approval" note="20% 아래로 2년 연속이면 탄핵">
            <LineChart labels={years} series={[{ name: '지지율', color: 'var(--series-1)', values: h.map((s) => s.approval) }]} format={pct0} minY={0} maxY={1} refLine={{ value: 0.2, label: '탄핵 위험선' }} ariaLabel="연도별 지지율" />
          </ChartCard>

          <ChartCard title="국가채무비율" info="debtRatio" note="150% 넘으면 국가부도">
            <LineChart
              labels={years}
              series={[{ name: '국가채무비율', color: 'var(--series-1)', values: h.map((s) => s.debtRatio) }]}
              format={pct0}
              minY={0}
              refLine={{ value: 1.5, label: '국가부도선' }}
              ariaLabel="연도별 국가채무비율"
            />
          </ChartCard>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>연도</th>
                <th>자산 지니</th>
                <th>소득 지니</th>
                <th>상위10%</th>
                <th>하위50%</th>
                <th>실업률</th>
                <th>성장률</th>
                <th>채무비율</th>
                <th>지지율</th>
                <th>집값</th>
                <th>인구</th>
              </tr>
            </thead>
            <tbody>
              {h.map((s, i) => (
                <tr key={s.year}>
                  <td>{i === 0 ? `${s.year} (취임 전)` : s.year}</td>
                  <td>{s.wealthGini.toFixed(3)}</td>
                  <td>{s.incomeGini.toFixed(3)}</td>
                  <td>{formatPct(s.top10)}</td>
                  <td>{formatPct(s.bottom50)}</td>
                  <td>{formatPct(s.unemployment)}</td>
                  <td>{i === 0 ? '-' : formatPct(s.gdpGrowth)}</td>
                  <td>{formatPct(s.debtRatio, 0)}</td>
                  <td>{formatPct(s.approval, 0)}</td>
                  <td>{formatMoney(s.houseIndex)}</td>
                  <td>{s.population}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ChartCard({ title, note, info, children }) {
  return (
    <div className="chart-card">
      <div className="chart-title">
        <h3>
          {title}
          {info && <InfoTip id={info} />}
        </h3>
        <span>{note}</span>
      </div>
      {children}
    </div>
  );
}
