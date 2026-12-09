export default function IntroScreen({ onStart }) {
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
              <b>대통령이 되어 10년(2027~2036) 동안 나라를 운영</b>
              <p>시민 200명이 사는 도시를 직접 보면서 정책을 고르세요.</p>
            </div>
          </li>
          <li>
            <span>🃏</span>
            <div>
              <b>매년 정책을 2개까지 바꿀 수 있어요</b>
              <p>세금, 복지, 일자리, 주거, 산업... 모든 정책엔 장단점이 있어요.</p>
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
              <b>목표: 격차는 줄이고, 나라는 망하지 않게!</b>
              <p>지지율 20% 미만이 2년 이어지면 탄핵, 국가채무비율 150% 넘으면 국가부도 💀</p>
            </div>
          </li>
        </ol>

        <button className="btn-primary btn-big" onClick={onStart}>
          대통령 취임하기 🇰🇷
        </button>
        <p className="intro-note">※ 실제 경제를 아주 단순하게 만든 교육용 시뮬레이션이에요. 숫자는 가상의 값입니다.</p>
      </div>
    </div>
  );
}
