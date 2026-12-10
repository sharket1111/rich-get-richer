import { START_YEAR } from '../sim/sectors.js';
import { formatPct } from '../sim/stats.js';
import InfoTip from './InfoTip.jsx';

const SPEEDS = [1, 2, 4];

export default function TopBar({ game, tab, onTab, paused, speed, onPause, onSpeed, onSettings, onMenu, muted, onMute }) {
  const now = game.live ?? game.history[game.history.length - 1];
  const first = game.history[0];
  const total = game.totalYears;
  const year = START_YEAR + (total ? Math.min(game.year, total - 1) : game.year);
  const month = game.status === 'playing' ? game.month + 1 : 12;

  const kpis = [
    { label: '자산 지니계수', info: 'wealthGini', value: now.wealthGini.toFixed(3), delta: now.wealthGini - first.wealthGini, goodWhen: 'down', digits: 3 },
    { label: '지지율', info: 'approval', value: formatPct(now.approval, 0), delta: now.approval - first.approval, goodWhen: 'up', pct: true, danger: now.approval < 0.2 },
    { label: '국가채무비율', info: 'debtRatio', value: formatPct(now.debtRatio, 0), delta: now.debtRatio - first.debtRatio, goodWhen: 'down', pct: true, danger: now.debtRatio > 1.2 },
    { label: '실업률', info: 'unemployment', value: formatPct(now.unemployment, 1), delta: now.unemployment - first.unemployment, goodWhen: 'down', pct: true },
    { label: '인구', info: 'population', value: `${now.population}명`, delta: now.population - first.population, goodWhen: 'up', count: true },
    { label: '환경 청결도', info: 'env', align: 'right', value: `${Math.round(game.env ?? 68)}`, delta: Math.round(game.env ?? 68) - Math.round(first.env ?? 68), goodWhen: 'up', count: true, unit: '', danger: (game.env ?? 68) < 35, icon: (game.env ?? 68) >= 70 ? '🌳' : (game.env ?? 68) >= 45 ? '🌫️' : '😷' },
  ];
  const started = game.year > 0 || game.month > 0;

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-title">부익부 빈익빈</span>
        <span className="year-badge">
          {year}년 {month}월 <small>{total ? `(${Math.min(game.year + 1, total)}/${total}년차)` : `(${game.year + 1}년차 · ♾️)`}</small>
        </span>
        <div className="year-progress" aria-hidden="true">
          <i style={{ width: `${(game.month / 12) * 100}%` }} />
        </div>
        <button className="seed-badge" title="시드 복사하기" onClick={() => navigator.clipboard?.writeText(game.seedInput).catch(() => {})}>
          🌍 시드: {game.seedInput} 📋
        </button>
      </div>

      <div className="time-controls" role="group" aria-label="시간 조작">
        <button className={`tc-btn ${paused ? 'tc-paused' : ''}`} onClick={onPause} aria-pressed={paused} title="일시정지 (Space)">
          {paused ? '▶' : '⏸'}
        </button>
        {SPEEDS.map((s, i) => (
          <button key={s} className={`tc-btn ${!paused && speed === s ? 'active' : ''}`} onClick={() => onSpeed(s)} title={`${s}배속 (${i + 1})`}>
            {s}x
          </button>
        ))}
        <span className="tc-status">{paused ? '⏸ 일시정지' : `▶ ${speed}배속`}</span>
      </div>

      <div className="score-box" title="실시간 누적 국정 점수">
        <span className="kpi-label">
          🏆 국정 점수
          <InfoTip id="score" />
        </span>
        <span className="score-value" key={Math.floor((game.score ?? 0) / 100)}>
          {Math.round(game.score ?? 0).toLocaleString('ko-KR')}
        </span>
        <span className={`score-gain ${game.scoreGain >= 49 ? 'hot' : game.scoreGain < 16 ? 'cold' : ''}`}>
          +{game.scoreGain ?? 0}/월 {game.scoreGain >= 64 ? '🔥' : game.scoreGain < 16 ? '🥶' : ''}
        </span>
      </div>

      <div className="kpis">
        {kpis.map((k) => {
          const better = k.goodWhen === 'down' ? k.delta < -1e-4 : k.delta > 1e-4;
          const worse = k.goodWhen === 'down' ? k.delta > 1e-4 : k.delta < -1e-4;
          const deltaText = k.count ? `${k.delta >= 0 ? '+' : ''}${k.delta}${k.unit ?? '명'}` : k.pct ? `${k.delta >= 0 ? '+' : ''}${(k.delta * 100).toFixed(1)}%p` : `${k.delta >= 0 ? '+' : ''}${k.delta.toFixed(k.digits)}`;
          return (
            <div key={k.label} className={`kpi ${k.danger ? 'kpi-danger' : ''}`}>
              <span className="kpi-label">
                {k.danger && '⚠️ '}
                {k.icon && `${k.icon} `}
                {k.label}
                <InfoTip id={k.info} align={k.align} />
              </span>
              <span className="kpi-value" key={k.value}>
                {k.value}
              </span>
              {started && (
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
        <button className="settings-btn" onClick={onMute} title={muted ? '소리 켜기' : '소리 끄기'} aria-pressed={muted}>
          {muted ? '🔇' : '🔊'}
        </button>
        <button className="settings-btn" onClick={onSettings} title="설정">
          ⚙️
        </button>
        <button className="settings-btn" onClick={onMenu} title="메뉴 (저장·불러오기)">
          ☰
        </button>
      </nav>
    </header>
  );
}
