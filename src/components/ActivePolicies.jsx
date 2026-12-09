import PolicyCard from './PolicyCard.jsx';

// 🏛️ 테이블: 지금 시행 중인 정책 카드들
export default function ActivePolicies({ game, onOpen }) {
  const enacted = new Set(game.enactedThisYear);
  const modified = new Set(game.modifiedThisYear);
  return (
    <div className="active-panel">
      <div className="active-head">
        <h2>🏛️ 시행 중인 정책</h2>
        <span className="muted">{game.activePolicies.length}개</span>
      </div>
      {game.activePolicies.length === 0 ? (
        <p className="muted small active-empty">아래 손패에서 카드를 눌러 정책을 시행해보세요 👇</p>
      ) : (
        <div className="active-grid">
          {game.activePolicies.map((id) => (
            <div key={id} className="active-item">
              <PolicyCard id={id} params={game.policyParams[id]} size="sm" onClick={() => onOpen(id, 'table')} />
              {enacted.has(id) && <em className="tag tag-new">올해 시행</em>}
              {!enacted.has(id) && modified.has(id) && <em className="tag tag-mod">수정됨</em>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
