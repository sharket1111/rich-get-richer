import { useEffect, useState } from 'react';
import { ACHIEVEMENTS, loadUnlocked } from '../sim/achievements.js';
import { formatDate } from '../storage.js';

// 🏅 업적 목록
export function AchievementsModal({ onClose }) {
  const unlocked = loadUnlocked();
  const count = ACHIEVEMENTS.filter((a) => unlocked[a.id]).length;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ach-title" onClick={onClose}>
      <div className="modal achievements" onClick={(e) => e.stopPropagation()}>
        <h2 id="ach-title">
          🏅 업적 <small className="muted">
            {count} / {ACHIEVEMENTS.length}
          </small>
        </h2>
        <div className="ach-progress">
          <i style={{ width: `${(count / ACHIEVEMENTS.length) * 100}%` }} />
        </div>
        <div className="ach-grid">
          {ACHIEVEMENTS.map((a, i) => (
            <div key={a.id} className={`ach ${unlocked[a.id] ? 'on' : ''}`} style={{ '--i': i }}>
              <span className="ach-emoji">{unlocked[a.id] ? a.emoji : '🔒'}</span>
              <span>
                <b>{a.name}</b>
                <small>{a.desc}</small>
                {unlocked[a.id] && <small className="muted">{formatDate(unlocked[a.id])}</small>}
              </span>
            </div>
          ))}
        </div>
        <div className="end-actions">
          <button className="btn-primary" onClick={onClose} autoFocus>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

// 업적 달성 팝업 (화면 위쪽 가운데)
export function AchievementPopup({ items, onDone }) {
  const [current, setCurrent] = useState(null);
  useEffect(() => {
    if (current || items.length === 0) return undefined;
    setCurrent(items[0]);
    const t = setTimeout(() => {
      setCurrent(null);
      onDone(items[0].id);
    }, 3200);
    return () => clearTimeout(t);
  }, [items, current, onDone]);
  if (!current) return null;
  return (
    <div className="ach-popup" role="status" key={current.id}>
      <span className="ach-popup-emoji">{current.emoji}</span>
      <span>
        <small>🏅 업적 달성!</small>
        <b>{current.name}</b>
        <small>{current.desc}</small>
      </span>
    </div>
  );
}
