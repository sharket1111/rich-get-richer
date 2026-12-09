import { EVENT_MAP } from '../sim/events.js';
import { START_YEAR } from '../sim/sectors.js';

export default function EventCard({ eventId, year, totalYears, intensity = 1 }) {
  const ev = EVENT_MAP[eventId];
  const shownYear = START_YEAR + (totalYears ? Math.min(year, totalYears - 1) : year);
  return (
    <div className="event-card" key={`${eventId}-${year}`}>
      <div className="event-kicker">
        📰 {shownYear}년 올해의 상황
        {intensity > 1 && eventId !== 'calm' && <span className="intensity"> ⚠️ 사건 강도 ×{intensity.toFixed(2)}</span>}
      </div>
      <div className="event-title">
        <span className="event-emoji">{ev.emoji}</span> {ev.title}
      </div>
      <p className="event-text">{ev.text}</p>
    </div>
  );
}
