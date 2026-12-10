import { useEffect, useState } from 'react';
import { POLICY_MAP, formatParam } from '../sim/policies.js';
import { SEATS } from '../sim/engine.js';
import { sfx } from '../audio.js';

const RESULT = {
  passed: { stamp: '가결', emoji: '✅', text: '국회를 통과했어요! 바로 시행돼요.' },
  amended: { stamp: '수정 가결', emoji: '✏️', text: '아슬아슬! 야당 요구로 수치를 낮춰서 통과됐어요.' },
  rejected: { stamp: '부결', emoji: '❌', text: '국회에서 막혔어요. 변경 기회는 쓰였고, 카드는 버려졌어요. 지지율을 올리거나 수치를 낮춰서 다시 도전해보세요!' },
};

// 🏛️ 국회 표결 결과: 찬성 의석이 하나씩 채워지는 애니메이션
export default function VoteModal({ vote, onClose }) {
  const p = POLICY_MAP[vote.id];
  const r = RESULT[vote.result];
  const [shown, setShown] = useState(0);
  const done = shown >= SEATS;

  useEffect(() => {
    if (done) {
      sfx(vote.result);
      return undefined;
    }
    if (shown % 48 === 0) sfx('tick');
    const t = setTimeout(() => setShown((n) => Math.min(SEATS, n + 12)), 30);
    return () => clearTimeout(t);
  }, [shown, done]);

  const yesShown = Math.min(vote.yes, shown);
  const noShown = Math.max(0, shown - vote.yes);
  const main = p.params[0];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vote-title">
      <div className="modal vote">
        <div className="report-kicker">🏛️ 국회 본회의 표결</div>
        <h2 id="vote-title">
          {p.emoji} {p.name}
        </h2>
        <div className="seats" aria-hidden="true">
          {Array.from({ length: SEATS }, (_, i) => (
            <i key={i} className={i < yesShown ? 'yes' : i >= vote.yes && i < vote.yes + noShown ? 'no' : ''} />
          ))}
        </div>
        <div className="vote-count">
          <span className="good">찬성 {yesShown}</span>
          <span className="muted">과반 151석</span>
          <span className="bad">반대 {noShown}</span>
        </div>
        <div className="vote-support">📊 이 정책을 좋아하는 국민: {Math.round(vote.support * 100)}%</div>
        {done && (
          <div className={`vote-result vote-${vote.result}`}>
            <span className="vote-stamp">
              {r.emoji} {r.stamp}
            </span>
            <p>{r.text}</p>
            {vote.result === 'amended' && (
              <p className="muted small">
                {main.label}: {formatParam(main, vote.asked[main.key])} → <b>{formatParam(main, vote.params[main.key])}</b>
              </p>
            )}
          </div>
        )}
        <button className="btn-primary" onClick={onClose} disabled={!done} autoFocus>
          {done ? '확인' : '표결 중...'}
        </button>
      </div>
    </div>
  );
}
