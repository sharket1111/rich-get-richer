import { useState } from 'react';
import { POLICIES } from '../sim/policies.js';
import { CHANGES_PER_YEAR } from '../sim/sectors.js';

export default function PolicyPanel({ game, onToggle }) {
  const [openId, setOpenId] = useState(null);
  const active = new Set(game.activePolicies);
  const enacted = new Set(game.enactedThisYear ?? []);
  const repealed = new Set(game.repealedThisYear ?? []);
  const locked = game.status !== 'playing';

  return (
    <div className="policy-panel">
      <div className="policy-head">
        <h2>🃏 정책 카드</h2>
        <div className="changes" aria-label={`이번 해 남은 정책 변경 ${game.changesLeft}회`}>
          남은 변경
          {Array.from({ length: CHANGES_PER_YEAR }, (_, i) => (
            <span key={i} className={`pip ${i < game.changesLeft ? 'on' : ''}`} />
          ))}
        </div>
      </div>

      <ul className="policy-list">
        {POLICIES.map((p) => {
          const isOn = active.has(p.id);
          const undo = enacted.has(p.id) || repealed.has(p.id);
          const disabled = locked || (!undo && game.changesLeft <= 0);
          const open = openId === p.id;
          return (
            <li key={p.id} className={`policy ${isOn ? 'on' : ''} ${disabled ? 'disabled' : ''}`}>
              <button className="policy-main" onClick={() => onToggle(p.id)} disabled={disabled} aria-pressed={isOn}>
                <span className="policy-emoji">{p.emoji}</span>
                <span className="policy-text">
                  <span className="policy-name">
                    {p.name}
                    {enacted.has(p.id) && <em className="tag tag-new">새로 시행</em>}
                    {repealed.has(p.id) && <em className="tag tag-off">폐지 예정</em>}
                  </span>
                  <span className="policy-desc">{p.desc}</span>
                </span>
                <span className={`switch ${isOn ? 'on' : ''}`} aria-hidden="true" />
              </button>
              <button className="policy-more" onClick={() => setOpenId(open ? null : p.id)} aria-expanded={open}>
                {open ? '접기 ▲' : '장단점 ▼'}
              </button>
              {open && (
                <div className="policy-detail">
                  <div>
                    {p.pros.map((x) => (
                      <p key={x} className="pro">
                        👍 {x}
                      </p>
                    ))}
                  </div>
                  <div>
                    {p.cons.map((x) => (
                      <p key={x} className="con">
                        👎 {x}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
