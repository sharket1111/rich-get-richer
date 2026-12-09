import { useMemo } from 'react';
import { worldOf } from '../sim/engine.js';
import { topNeeds } from '../sim/thoughts.js';

// 📢 국민의 목소리: 시민들 생각을 모아서 "지금 가장 필요한 정책" 힌트를 줌
export default function VoicePanel({ game }) {
  const needs = useMemo(() => topNeeds(game, worldOf(game), 3), [game]);
  if (needs.length === 0) return null;
  return (
    <div className="voice-panel">
      <div className="voice-head">📢 국민의 목소리</div>
      <ul>
        {needs.map((n) => (
          <li key={n.key}>
            <div className="voice-quote">
              {n.sample.emoji} &ldquo;{n.sample.text}&rdquo;
            </div>
            <div className="voice-meta">
              <span className="voice-bar" aria-hidden="true">
                <i style={{ width: `${Math.min(100, n.share * 250)}%` }} />
              </span>
              <span>
                국민 <b>{Math.round(n.share * 100)}%</b>
                {n.policy ? ` · 💡 ${n.policy.emoji} ${n.policy.name}` : ' · 😊 특별한 불만 없음'}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
