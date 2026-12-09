import { EVENT_MAP } from '../sim/events.js';
import { START_YEAR } from '../sim/sectors.js';

export default function EventCard({ eventId, year }) {
  const ev = EVENT_MAP[eventId];
  return (
    <div className="event-card" key={`${eventId}-${year}`}>
      <div className="event-kicker">📰 {START_YEAR + Math.min(year, 9)}년 올해의 상황</div>
      <div className="event-title">
        <span className="event-emoji">{ev.emoji}</span> {ev.title}
      </div>
      <p className="event-text">{ev.text}</p>
    </div>
  );
}
