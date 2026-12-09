import PolicyCard from './PolicyCard.jsx';
import { CHANGES_PER_YEAR } from '../sim/sectors.js';

// 🃏 손패: 화면 아래에 부채꼴로 펼쳐진 카드들
export default function CardHand({ game, onOpen, onReroll }) {
  const hand = game.hand;
  const n = hand.length;
  const noChanges = game.changesLeft <= 0;
  const playing = game.status === 'playing';

  return (
    <div className="hand-dock" aria-label="정책 카드 손패">
      <div className="hand-info">
        <span className="changes" aria-label={`이번 해 남은 정책 변경 ${game.changesLeft}회`}>
          남은 변경
          {Array.from({ length: CHANGES_PER_YEAR }, (_, i) => (
            <span key={i} className={`pip ${i < game.changesLeft ? 'on' : ''}`} />
          ))}
        </span>
        <button className="btn-mini" onClick={onReroll} disabled={noChanges || !playing} title="손패를 전부 버리고 새로 뽑아요 (변경 1회 사용)">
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
              <PolicyCard id={id} state={noChanges ? 'dim' : null} onClick={() => onOpen(id, 'hand')} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
