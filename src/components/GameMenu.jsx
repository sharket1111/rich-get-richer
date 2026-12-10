// ☰ 게임 메뉴
export default function GameMenu({ game, onSave, onLoad, onRetire, onHome, onClose, onAchievements, onTutorial }) {
  const infinite = !game.totalYears;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="menu-title" onClick={onClose}>
      <div className="modal menu" onClick={(e) => e.stopPropagation()}>
        <h2 id="menu-title">☰ 메뉴</h2>
        <div className="menu-list">
          <button className="menu-item" onClick={onSave}>
            💾 저장하기 <small>슬롯 3개 중에 골라서 저장</small>
          </button>
          <button className="menu-item" onClick={onLoad}>
            📂 불러오기 <small>저장한 나라 이어하기</small>
          </button>
          <button className="menu-item" onClick={onTutorial}>
            🎓 튜토리얼 다시 보기 <small>게임 방법을 처음부터 다시 봐요</small>
          </button>
          <button className="menu-item" onClick={onAchievements}>
            🏅 업적 <small>지금까지 달성한 업적 보기</small>
          </button>
          {infinite && (
            <button className="menu-item" onClick={onRetire}>
              🏁 임기 마치기 <small>무한 모드를 끝내고 최종 평가를 받아요</small>
            </button>
          )}
          <button
            className="menu-item danger"
            onClick={() => {
              if (window.confirm('처음 화면으로 갈까요? 저장하지 않은 진행은 사라져요.')) onHome();
            }}
          >
            🏠 처음으로
          </button>
        </div>
        <div className="end-actions">
          <button className="btn-primary" onClick={onClose} autoFocus>
            계속하기
          </button>
        </div>
      </div>
    </div>
  );
}
