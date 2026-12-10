import { COUNTRY_DATA, closestCountry } from '../sim/countries.js';
import InfoTip from './InfoTip.jsx';

// 🌏 우리 나라 vs 실제 나라
export default function CountryCompare({ now }) {
  return (
    <div className="chart-card country">
      <div className="chart-title">
        <h3>
          🌏 실제 나라와 비교
          <InfoTip id="countries" />
        </h3>
        <span>게임 숫자는 단순화한 값이라 재미로 비교해요</span>
      </div>
      <div className="country-grid">
        {Object.entries(COUNTRY_DATA).map(([kind, d]) => {
          const mine = now[d.key];
          const rows = [...d.countries, { name: '우리 나라', flag: '🎮', value: mine, mine: true }].sort((a, b) => a.value - b.value);
          const max = Math.max(...rows.map((r) => r.value)) * 1.08;
          const near = closestCountry(kind, mine);
          return (
            <div key={kind} className="country-block">
              <b>{d.label}</b>
              <small className="muted">{d.note}</small>
              <ul>
                {rows.map((r) => (
                  <li key={r.name} className={r.mine ? 'mine' : ''}>
                    <span className="country-name">
                      {r.flag} {r.name}
                    </span>
                    <span className="country-bar">
                      <i style={{ width: `${(r.value / max) * 100}%` }} />
                    </span>
                    <span className="country-val">{d.fmt(r.value)}</span>
                  </li>
                ))}
              </ul>
              <p className="country-near">
                👉 우리 나라는 <b>{near.flag} {near.name}</b>과(와) 비슷해요
              </p>
              <small className="country-src">
                출처:{' '}
                {d.sources.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && ', '}
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.label}
                    </a>
                  </span>
                ))}
              </small>
            </div>
          );
        })}
      </div>
    </div>
  );
}
