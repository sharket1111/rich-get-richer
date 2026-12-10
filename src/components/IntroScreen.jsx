import { useState } from 'react';

const SAMPLE_SEEDS = ['bexco', '2027', '42', '부산', 'K자형'];
const TERMS = [
  { years: 5, label: '5년', sub: '짧게' },
  { years: 10, label: '10년', sub: '기본' },
  { years: 15, label: '15년', sub: '길게' },
  { years: 20, label: '20년', sub: '장기 집권' },
  { years: null, label: '♾️ 무한', sub: '원할 때까지' },
];

export default function IntroScreen({ onStart, onLoad, onRecords, onAchievements, recordCount }) {
  const [seed, setSeed] = useState('');
  const [years, setYears] = useState(10);
  return (
    <div className="intro">
      <div className="intro-card">
        <div className="intro-skyline" aria-hidden="true">
          🏚️🏚️🏘️🏢🏙️🌆
        </div>
        <h1>
          부익부 빈익빈
          <span className="intro-en">Rich Get Richer</span>
        </h1>
        <p className="intro-lead">
          반도체는 역대급 호황인데, 동네 가게는 문을 닫는다.
          <br />
          <strong>K자형 양극화</strong>의 한국, 당신이 대통령이라면 어떻게 하겠습니까?
        </p>

        <ol className="intro-steps">
          <li>
            <span>🏛️</span>
            <div>
              <b>대통령이 되어 원하는 기간(5~20년 또는 무한) 동안 나라를 운영</b>
              <p>시간은 실시간으로 흘러요. ⏸ 일시정지, 1x·2x·4x 배속을 쓸 수 있어요.</p>
              <p>바다·강·산·시골·도시가 있는 3D 나라를 돌아다니며 국민의 목소리를 들어보세요.</p>
            </div>
          </li>
          <li>
            <span>🃏</span>
            <div>
              <b>매년 정책 카드 6장을 뽑아서, 2번까지 낼 수 있어요 (총 36종)</b>
              <p>카드를 낼 때 세율·지원금 같은 수치를 직접 정해요. 모든 정책엔 장단점이 있어요.</p>
            </div>
          </li>
          <li>
            <span>👶</span>
            <div>
              <b>인구 500명에서 시작해서 끝없이 늘 수 있어요 · 🏚️ 집이 모자라면 과밀!</b>
              <p>살기 좋으면 아이가 태어나고 이민 와요. 집터가 다 차면 과밀이 되니까 신도시·재개발로 집을 늘려야 해요. 🌳 환경도 지켜야 해요!</p>
            </div>
          </li>
          <li>
            <span>🎲</span>
            <div>
              <b>매년 예상 못 한 사건이 터져요</b>
              <p>반도체 호황, AI 자동화, 폭염, 전세사기...</p>
            </div>
          </li>
          <li>
            <span>🎯</span>
            <div>
              <b>목표: 격차는 줄이고, 국민은 늘리고, 나라는 망하지 않게!</b>
              <p>지지율 20% 미만이 2년 이어지면 탄핵, 국가채무비율 150% 넘으면 국가부도 💀</p>
            </div>
          </li>
        </ol>

        <form
          className="seed-form"
          onSubmit={(e) => {
            e.preventDefault();
            onStart(seed, years);
          }}
        >
          <span className="form-label">🗓️ 임기</span>
          <div className="term-row" role="radiogroup" aria-label="임기 선택">
            {TERMS.map((t) => (
              <button
                type="button"
                key={t.label}
                role="radio"
                aria-checked={years === t.years}
                className={`term ${years === t.years ? 'active' : ''}`}
                onClick={() => setYears(t.years)}
              >
                <b>{t.label}</b>
                <small>{t.sub}</small>
              </button>
            ))}
          </div>
          <label htmlFor="seed">🌍 월드 시드</label>
          <div className="seed-row">
            <input id="seed" value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="비워두면 랜덤 맵" maxLength={40} autoComplete="off" />
            <button type="button" className="btn-ghost" onClick={() => setSeed(String(Math.floor(Math.random() * 1e9)))} title="랜덤 시드">
              🎲
            </button>
          </div>
          <div className="seed-samples">
            추천 시드:
            {SAMPLE_SEEDS.map((s) => (
              <button type="button" key={s} className="chip" onClick={() => setSeed(s)}>
                {s}
              </button>
            ))}
          </div>
          <p className="seed-note">마인크래프트처럼 같은 시드를 넣으면 친구와 똑같은 지형·사건으로 플레이할 수 있어요!</p>
          <button type="submit" className="btn-primary btn-big">
            대통령 취임하기 🇰🇷
          </button>
          <div className="intro-secondary">
            <button type="button" className="btn-ghost" onClick={onLoad}>
              📂 불러오기
            </button>
            <button type="button" className="btn-ghost" onClick={onRecords}>
              📜 나의 나라 기록 {recordCount > 0 && <span className="count-badge">{recordCount}</span>}
            </button>
            <button type="button" className="btn-ghost" onClick={onAchievements}>
              🏅 업적
            </button>
          </div>
        </form>
        <p className="intro-note">※ 실제 경제를 아주 단순하게 만든 교육용 시뮬레이션이에요. 숫자는 가상의 값입니다.</p>
      </div>
    </div>
  );
}
