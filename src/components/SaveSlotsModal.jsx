import { useState } from 'react';
import { listSlots, saveToSlot, loadSlot, deleteSlot, formatDate } from '../storage.js';
import { START_YEAR } from '../sim/sectors.js';

// 💾 세이브 슬롯 3개: 저장 / 불러오기
export default function SaveSlotsModal({ mode, game, onLoaded, onClose }) {
  const [slots, setSlots] = useState(listSlots);
  const [message, setMessage] = useState('');
  const refresh = () => setSlots(listSlots());

  const onPick = (slot) => {
    if (mode === 'save') {
      if (!slot.empty && !window.confirm(`슬롯 ${slot.slot + 1}에 있는 저장을 덮어쓸까요?`)) return;
      const ok = saveToSlot(slot.slot, game);
      setMessage(ok ? `✅ 슬롯 ${slot.slot + 1}에 저장했어요!` : '⚠️ 저장 공간이 부족해서 저장하지 못했어요. 다른 슬롯이나 기록을 지워주세요.');
      refresh();
    } else if (!slot.empty) {
      const state = loadSlot(slot.slot);
      if (state) onLoaded(state);
      else setMessage('⚠️ 이 저장을 불러오지 못했어요.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="slots-title" onClick={onClose}>
      <div className="modal slots" onClick={(e) => e.stopPropagation()}>
        <h2 id="slots-title">{mode === 'save' ? '💾 저장하기' : '📂 불러오기'}</h2>
        <div className="slot-list">
          {slots.map((slot, i) => (
            <div key={slot.slot} className={`slot ${slot.empty ? 'empty' : ''}`} style={{ '--i': i }}>
              <button className="slot-main" onClick={() => onPick(slot)} disabled={mode === 'load' && slot.empty}>
                <span className="slot-num">슬롯 {slot.slot + 1}</span>
                {slot.empty ? (
                  <span className="muted">비어 있음</span>
                ) : (
                  <span className="slot-info">
                    <b>
                      🌍 {slot.summary.seedInput} · {START_YEAR + slot.summary.year}년 {slot.summary.month + 1}월
                    </b>
                    <span className="muted small">
                      {slot.summary.totalYears ? `${slot.summary.totalYears}년 임기` : '♾️ 무한 모드'} · 👥 {slot.summary.population}명 · 지니 {slot.summary.gini.toFixed(3)} · 🌳 {Math.round(slot.summary.env)}
                    </span>
                    <span className="muted small">{formatDate(slot.savedAt)} 저장</span>
                  </span>
                )}
              </button>
              {!slot.empty && (
                <button
                  className="slot-del"
                  title="이 저장 지우기"
                  onClick={() => {
                    if (window.confirm(`슬롯 ${slot.slot + 1}을 지울까요?`)) {
                      deleteSlot(slot.slot);
                      refresh();
                    }
                  }}
                >
                  🗑️
                </button>
              )}
            </div>
          ))}
        </div>
        {message && <p className="slot-msg">{message}</p>}
        <div className="end-actions">
          <button className="btn-ghost" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
