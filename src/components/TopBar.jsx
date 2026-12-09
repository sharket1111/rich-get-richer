import { GAME_YEARS, START_YEAR } from '../sim/sectors.js';
import { formatPct } from '../sim/stats.js';

export default function TopBar({ game, tab, onTab }) {
  const h = game.history;
  const now = h[h.length - 1];
  const first = h[0];

  const kpis = [
    { label: '자산 지니계수', value: now.wealthGini.toFixed(3), delta: now.wealthGini - first.wealthGini, goodWhen: 'down', digits: 3 },
    { label: '지지율', value: formatPct(now.approval, 0), delta: now.approval - first.approval, goodWhen: 'up', pct: true, danger: now.approval < 0.2 },
    { label: '국가채무비율', value: formatPct(now.debtRatio, 0), delta: now.debtRatio - first.debtRatio, goodWhen: 'down', pct: true, danger: now.debtRatio > 1.2 },
    { label: '실업률', value: formatPct(now.unemployment, 1), delta: now.unemployment - first.unemployment, goodWhen: 'down', pct: true },
    { label: '인구', value: `${now.population}명`, delta: now.population - first.population, goodWhen: 'up', count: true },
  ];

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-title">부익부 빈익빈</span>
        <span className="year-badge">
          {START_YEAR + Math.min(game.year, GAME_YEARS - 1)}년 <small>({Math.min(game.year + 1, GAME_YEARS)}/{GAME_YEARS}년차)</small>
        </span>
        <button
          className="seed-badge"
          title="시드 복사하기"
          onClick={() => navigator.clipboard?.writeText(game.seedInput).catch(() => {})}
        >
          🌍 시드: {game.seedInput} 📋
        </button>
      </div>

      <div className="kpis">
        {kpis.map((k) => {
          const better = k.goodWhen === 'down' ? k.delta < -1e-4 : k.delta > 1e-4;
          const worse = k.goodWhen === 'down' ? k.delta > 1e-4 : k.delta < -1e-4;
          const deltaText = k.count ? `${k.delta >= 0 ? '+' : ''}${k.delta}명` : k.pct ? `${k.delta >= 0 ? '+' : ''}${(k.delta * 100).toFixed(1)}%p` : `${k.delta >= 0 ? '+' : ''}${k.delta.toFixed(k.digits)}`;
          return (
            <div key={k.label} className={`kpi ${k.danger ? 'kpi-danger' : ''}`}>
              <span className="kpi-label">
                {k.danger && '⚠️ '}
                {k.label}
              </span>
              <span className="kpi-value">{k.value}</span>
              {game.year > 0 && (
                <span className={`kpi-delta ${better ? 'good' : worse ? 'bad' : ''}`}>
                  {better ? '▲' : worse ? '▼' : '•'} {deltaText}
                  <span className="sr-only">{better ? ' (좋아짐)' : worse ? ' (나빠짐)' : ''}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>

      <nav className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'city'} className={tab === 'city' ? 'active' : ''} onClick={() => onTab('city')}>
          🏙️ 도시
        </button>
        <button role="tab" aria-selected={tab === 'stats'} className={tab === 'stats' ? 'active' : ''} onClick={() => onTab('stats')}>
          📊 통계
        </button>
      </nav>
    </header>
  );
}
