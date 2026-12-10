import { useEffect, useRef, useState } from 'react';
import { sfx } from '../audio.js';

// 🔔 알림: 공사 시작·완공 같은 소식이 오른쪽 위에 잠깐 떴다 사라짐
export default function Toasts({ news }) {
  const [items, setItems] = useState([]);
  const seen = useRef(news.length ? news[news.length - 1].id : 0);

  useEffect(() => {
    const fresh = news.filter((n) => n.id > seen.current);
    if (!fresh.length) return;
    seen.current = fresh[fresh.length - 1].id;
    sfx('news');
    setItems((cur) => [...cur, ...fresh].slice(-4));
    fresh.forEach((n) => {
      setTimeout(() => setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, leaving: true } : x))), 4200);
      setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== n.id)), 4700);
    });
  }, [news]);

  return (
    <div className="toasts" aria-live="polite">
      {items.map((n) => (
        <div key={n.id} className={`toast ${n.leaving ? 'leaving' : ''}`}>
          <span className="toast-emoji">{n.emoji}</span>
          <span>{n.text}</span>
        </div>
      ))}
    </div>
  );
}
