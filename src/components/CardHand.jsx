import PolicyCard from './PolicyCard.jsx';
import { CHANGES_PER_YEAR, REROLLS_PER_YEAR } from '../sim/sectors.js';

// 🃏 손패: 화면 아래에 부채꼴로 펼쳐진 카드들
export default function CardHand({ game, onOpen, onReroll }) {
  const hand = game.hand;
  const n = hand.length;
  const noChanges = game.changesLeft <= 0;
  const playing = game.status === 'playing';
  const rerollsLeft = game.rerollsLeft ?? REROLLS_PER_YEAR;
  const active = new Set(game.activePolicies);

  return (
    <div className="hand-dock" aria-label="정책 카드 손패">
      <div className="hand-info">
        <span className="changes" aria-label={`이번 해 남은 정책 변경 ${game.changesLeft}회`}>
          남은 변경
          {Array.from({ length: CHANGES_PER_YEAR }, (_, i) => (
            <span key={i} className={`pip ${i < game.changesLeft ? 'on' : ''}`} />
          ))}
        </span>
        <span className="changes" aria-label={`이번 해 남은 다시 뽑기 ${rerollsLeft}회`}>
          다시 뽑기
          {Array.from({ length: REROLLS_PER_YEAR }, (_, i) => (
            <span key={i} className={`pip pip-reroll ${i < rerollsLeft ? 'on' : ''}`} />
          ))}
        </span>
        <button className="btn-mini" onClick={onReroll} disabled={rerollsLeft <= 0 || !playing} title="손패를 전부 버리고 새로 뽑아요 (다시 뽑기 1회 사용, 정책 변경 횟수와는 따로)">
          🔄 패 다시 뽑기
        </button>
      </div>
      <div className="hand" style={{ '--n': n }}>
        {n === 0 && <div className="hand-empty">이번 해 카드를 다 썼어요! 내년에 새로 뽑아요 🃏</div>}
        {hand.map((id, i) => {
          const mid = (n - 1) / 2;
          const angle = (i - mid) * 7;
          const lift = Math.abs(i - mid) * 7;
          return (
            <div key={`${game.year}-${game.rerolls}-${id}`} className="hand-slot" style={{ '--angle': `${angle}deg`, '--lift': `${lift}px`, '--i': i, zIndex: i + 1 }}>
              <PolicyCard
                id={id}
                params={active.has(id) ? game.policyParams[id] : undefined}
                state={noChanges ? 'dim' : active.has(id) ? 'edit' : null}
                badge={active.has(id) ? '✏️ 시행 중 · 수치 변경' : null}
                onClick={() => onOpen(id, 'hand')}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
