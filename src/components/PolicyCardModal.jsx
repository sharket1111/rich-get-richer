import { useState } from 'react';
import PolicyCard from './PolicyCard.jsx';
import { POLICY_MAP, defaultParams, formatParam } from '../sim/policies.js';
import { canEditParams, estimateCost, expectedYes } from '../sim/engine.js';

// 카드 상세: 수치 슬라이더 + 시행 / 수정 / 폐지
export default function PolicyCardModal({ game, id, from, onPlay, onUpdate, onRepeal, onClose }) {
  const p = POLICY_MAP[id];
  const isActive = game.activePolicies.includes(id);
  const [params, setParams] = useState(() => ({ ...(game.policyParams[id] ?? defaultParams(id)) }));
  const original = game.policyParams[id];
  const changed = isActive && p.params.some((pr) => original?.[pr.key] !== params[pr.key]);
  const enactedThisYear = game.enactedThisYear.includes(id);
  const cost = estimateCost(game, id, params);
  const playing = game.status === 'playing';
  const canPlay = playing && !isActive && game.changesLeft > 0 && game.hand.includes(id);
  // 시행 중인 정책은 그 카드가 손패에 떴을 때만 수치를 바꿀 수 있음
  const editable = isActive ? canEditParams(game, id) : playing;
  const inHand = game.hand.includes(id);
  const canUpdate = editable && changed;
  const canRepeal = playing && isActive && (enactedThisYear || game.changesLeft > 0);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="card-title" onClick={onClose}>
      <div className="modal card-modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-modal-body">
          <PolicyCard id={id} params={params} size="lg" />
          <div className="card-modal-side">
            <h2 id="card-title">
              {p.emoji} {p.name}
            </h2>
            <p className="muted">{p.desc}</p>

            <div className="param-list">
              {p.params.map((pr) => (
                <label key={pr.key} className="param-row">
                  <span className="param-label">
                    {pr.label} <b>{formatParam(pr, params[pr.key])}</b>
                  </span>
                  <input
                    type="range"
                    min={pr.min}
                    max={pr.max}
                    step={pr.step}
                    value={params[pr.key]}
                    disabled={!editable}
                    onChange={(e) => setParams({ ...params, [pr.key]: Number(e.target.value) })}
                  />
                  <span className="param-scale">
                    <span>{formatParam(pr, pr.min)}</span>
                    <span>기본 {formatParam(pr, pr.default)}</span>
                    <span>{formatParam(pr, pr.max)}</span>
                  </span>
                </label>
              ))}
            </div>

            <VotePreview game={game} id={id} params={params} />

            <div className="card-cost">
              {p.project ? (
                <span>
                  🏗️ 공사비: 공사 기간 동안 총 <b>GDP의 {(cost * 100).toFixed(1)}%</b> · 카드는 한 번 쓰면 사라져요
                </span>
              ) : cost === null ? (
                <span>💰 세금 정책: 나라 수입이 늘어나요</span>
              ) : (
                <span>
                  💸 예상 비용: 매년 <b>GDP의 {(cost * 100).toFixed(1)}%</b>
                  {cost > 0.03 && <em className="bad"> (나라 빚 주의!)</em>}
                </span>
              )}
            </div>

            <div className="policy-detail big">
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
          </div>
        </div>

        <div className="card-actions">
          {!isActive && (
            <button className="btn-primary" disabled={!canPlay} onClick={() => onPlay(id, params)}>
              {p.project ? '🏗️ 공사 시작하기 (변경 1회)' : '🃏 이 카드 내기 (변경 1회)'}
            </button>
          )}
          {isActive && (
            <button className="btn-primary" disabled={!canUpdate} onClick={() => onUpdate(id, params)}>
              ✏️ 수치 변경 (변경 1회)
            </button>
          )}
          {isActive && (
            <button className="btn-danger" disabled={!canRepeal} onClick={() => onRepeal(id)}>
              {enactedThisYear ? '↩️ 손패로 되돌리기 (무료)' : '🗑️ 정책 폐지 (변경 1회)'}
            </button>
          )}
          <button className="btn-ghost" onClick={onClose}>
            닫기
          </button>
        </div>
        {!isActive && game.changesLeft <= 0 && <p className="muted small center">이번 해 변경 횟수를 다 썼어요. 내년에 낼 수 있어요.</p>}
        {isActive && !inHand && (
          <p className="edit-lock small center">🔒 수치를 바꾸려면 이 카드가 손패에 다시 떠야 해요. (매년 뽑기 · 🔄 다시 뽑기로 노려보세요!)</p>
        )}
        {isActive && inHand && game.changesLeft <= 0 && <p className="muted small center">이번 해 변경 횟수를 다 써서 수치를 바꿀 수 없어요.</p>}
        {from === 'hand' && !isActive && <p className="muted small center">💡 손패에 남은 카드는 해가 바뀌면 버려지고 새로 6장을 뽑아요.</p>}
      </div>
    </div>
  );
}

// 📊 여론 + 🏛️ 예상 의석 미리보기
function VotePreview({ game, id, params }) {
  const { yes, support } = expectedYes(game, id, params);
  const verdict = yes >= 165 ? ['good', '무난히 통과할 듯'] : yes >= 151 ? ['warn', '아슬아슬하게 통과할 듯'] : yes >= 130 ? ['warn', '수치가 깎여서 통과될 수도'] : ['bad', '부결될 가능성이 높아요'];
  return (
    <div className="vote-preview">
      <div>
        📊 여론 <b>{Math.round(support * 100)}%</b> 찬성
        <span className="vote-bar">
          <i style={{ width: `${support * 100}%` }} />
        </span>
      </div>
      <div>
        🏛️ 예상 찬성 <b>약 {yes}석</b> / 300석 <span className={`verdict ${verdict[0]}`}>→ {verdict[1]}</span>
      </div>
      <small className="muted">지지율이 높을수록, 국민이 좋아할수록, 돈이 덜 들수록, 수치가 무난할수록 잘 통과돼요. (운도 조금 있어요)</small>
    </div>
  );
}
