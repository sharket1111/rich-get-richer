import { finalScore } from '../sim/engine.js';
import { formatPct } from '../sim/stats.js';
import LineChart from './charts/LineChart.jsx';
import { closestCountry } from '../sim/countries.js';

const HEADLINES = {
  impeached: { emoji: '⚖️', title: '대통령 탄핵!', text: '지지율 20% 미만이 2년 연속 이어졌어요. 국민의 마음을 얻지 못하면 어떤 좋은 정책도 이어갈 수 없어요.' },
  bankrupt: { emoji: '💸', title: '국가부도 위기!', text: '나라 빚이 GDP의 150%를 넘었어요. 돈을 퍼주기만 하면 결국 모두가 힘들어져요. 세금(재원)도 같이 생각해야 해요!' },
};

const GRADE_TEXT = {
  S: '역사에 남을 대통령! 격차도 줄이고 경제도 지켰어요 👑',
  A: '훌륭해요! 양극화를 확실히 줄였어요 🎉',
  B: '나쁘지 않아요. 하지만 격차는 여전해요 🤔',
  C: '아쉬워요. 부자는 더 부자가, 가난한 사람은 더 가난해졌어요 😥',
  F: '나라가 흔들렸어요... 다시 도전해보세요 💀',
};

export default function EndScreen({ game, onRestart, onNewWorld, onHome }) {
  const s = finalScore(game);
  const fail = HEADLINES[game.status];
  const years = game.history.map((h) => h.year);
  const giniDiff = s.last.wealthGini - s.origin.wealthGini;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="end-title">
      <div className="modal end">
        {fail ? (
          <>
            <div className="end-emoji">{fail.emoji}</div>
            <h2 id="end-title">{fail.title}</h2>
            <p className="end-text">{fail.text}</p>
          </>
        ) : (
          <>
            <div className="end-kicker">
              {game.history.length - 1}년 임기 종료{game.status === 'retired' ? ' (무한 모드)' : ''} · 📜 기록에 저장됐어요
            </div>
            <h2 id="end-title">
              최종 등급 <span className={`grade grade-${s.grade}`}>{s.grade}</span>
            </h2>
            <p className="end-text">{GRADE_TEXT[s.grade]}</p>
          </>
        )}

        <div className="end-scores">
          <Score
            label="격차 해소"
            value={s.giniPts}
            sub={s.infinite ? `최근 ${s.span}년 ${s.first.wealthGini.toFixed(3)} → ${s.last.wealthGini.toFixed(3)} · 지금 수준도 반영` : `자산 지니 ${s.first.wealthGini.toFixed(3)} → ${s.last.wealthGini.toFixed(3)}`}
          />
          <Score label="민심" value={s.approvalPts} sub={`최종 지지율 ${formatPct(s.last.approval, 0)}`} />
          <Score label="나라 살림" value={s.debtPts} sub={`채무비율 ${formatPct(s.last.debtRatio, 0)}`} />
          <Score label="경제 성장" value={s.growthPts} sub={`1인당 연평균 ${formatPct(s.avgGrowth)}${s.infinite ? ` (최근 ${s.span}년)` : ''}`} />
          <Score label="환경" value={s.envPts} sub={`청결도 ${Math.round(s.last.env ?? 0)}`} />
        </div>
        <div className="end-total">
          종합 점수 <b>{s.total}</b>점 · 🏆 누적 국정 점수 <b>{Math.round(game.score ?? 0).toLocaleString('ko-KR')}</b>
          <div className="muted end-sub">
            👥 인구 {s.origin.population}명 → {s.last.population}명 · 🌍 시드 <code>{game.seedInput}</code>
            {s.infinite && <div>♾️ 무한 모드는 최근 {s.span}년 성적으로 평가해요</div>}
          </div>
        </div>

        <div className="end-chart">
          <LineChart
            labels={years}
            series={[{ name: '자산 지니계수', color: 'var(--series-1)', values: game.history.map((h) => h.wealthGini) }]}
            format={(v) => v.toFixed(2)}
            height={150}
            ariaLabel="임기 동안 자산 지니계수 변화"
          />
          <p className="muted">
            임기 동안 자산 불평등이 <b className={giniDiff < 0 ? 'good' : 'bad'}>{giniDiff < 0 ? '줄었어요' : '커졌어요'}</b> ({giniDiff > 0 ? '+' : ''}
            {giniDiff.toFixed(3)})
          </p>
        </div>

        <div className="end-country">
          🌏 우리 나라의 소득 격차는 <b>{closestCountry('incomeGini', s.last.incomeGini).flag} {closestCountry('incomeGini', s.last.incomeGini).name}</b>, 나라 빚은{' '}
          <b>
            {closestCountry('debtRatio', s.last.debtRatio).flag} {closestCountry('debtRatio', s.last.debtRatio).name}
          </b>
          과(와) 비슷해요!
        </div>

        <div className="end-fact">
          <b>💡 실제 한국은?</b>
          <p>
            2026년 조사에서 많은 국민이 경제 양극화를 핵심 위기로 꼽았어요. 반도체는 호황인데 다른 산업은 부진한 <b>K자형 양극화</b>, 일도
            공부도 안 하는 <b>&lsquo;쉬었음&rsquo; 청년 약 70만 명</b>, 오르는 집값이 대표적인 문제예요. 정답이 하나인 문제는 아니라서, 여러
            정책의 장단점을 같이 따져봐야 해요.
          </p>
        </div>

        <div className="end-actions">
          <button className="btn-primary" onClick={onRestart}>
            🔄 같은 시드로 다시
          </button>
          <button className="btn-ghost" onClick={onNewWorld}>
            🌍 새 월드
          </button>
          <button className="btn-ghost" onClick={onHome}>
            🏠 처음으로
          </button>
        </div>
      </div>
    </div>
  );
}

function Score({ label, value, sub }) {
  return (
    <div className="score">
      <div className="score-top">
        <span>{label}</span>
        <b>{Math.round(value)}</b>
      </div>
      <div className="score-bar" role="meter" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <i style={{ width: `${value}%` }} />
      </div>
      <div className="score-sub">{sub}</div>
    </div>
  );
}
