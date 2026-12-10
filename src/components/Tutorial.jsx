import { useEffect, useState } from 'react';

// 🎓 튜토리얼: 화면의 한 부분에 스포트라이트를 비추면서 하나씩 설명
export const TUTORIAL_KEY = 'rich-get-richer:tutorialDone';

const STEPS = [
  { target: null, title: '🇰🇷 취임을 축하해요, 대통령님!', text: '1분만 투자하면 이 나라를 운영하는 법을 알려드릴게요. 화면을 하나씩 비춰볼게요.' },
  { target: '.city3d-wrap', title: '🏙️ 여러분의 나라', text: '건물 하나가 시민 한 명이에요. 부자일수록 높고 화려한 건물에 살아요. 드래그로 이동, 휠(두 손가락)로 확대할 수 있고, 건물을 누르면 그 시민의 사정이 보여요.' },
  { target: '.voice-panel', title: '📢 국민의 목소리', text: '국민들이 지금 무엇 때문에 힘든지, 어떤 정책이 필요한지 알려줘요. 도시 위 💭 생각풍선도 같은 힌트예요. 막막하면 여기부터 보세요!' },
  { target: '.hand', title: '🃏 정책 카드', text: '매년 카드 6장을 뽑아요. 카드를 누르면 세율·지원금 같은 수치를 정할 수 있어요. 모든 정책에는 장점과 부작용이 있어요.' },
  { target: '.hand-info', title: '🔁 1년에 쓸 수 있는 기회', text: '정책 변경(카드 내기·폐지·수치 변경)은 1년에 2번, 패 다시 뽑기도 1년에 2번이에요. 아껴 쓰세요!' },
  { target: '.kpis', title: '📊 나라 상태', text: '격차(지니계수), 지지율, 나라 빚, 실업, 인구, 환경이에요. 옆의 ? 를 누르면 무슨 뜻인지, 실제 한국은 어떤지 알려줘요.' },
  { target: '.score-box', title: '🏆 국정 점수', text: '나라 상태가 좋을수록 매달 점수가 빨리 쌓여요. 친구와 같은 시드로 점수 대결을 해보세요!' },
  { target: '.time-controls', title: '⏯️ 시간', text: '지금은 멈춰 있어요. 카드를 고른 다음 ▶를 누르면 시간이 흘러요. 2x, 4x로 빨리 감기도 돼요. (Space = 일시정지)' },
  { target: null, title: '⚠️ 꼭 알아둘 것', text: '카드를 내면 🏛️ 국회 표결을 해요. 지지율이 낮으면 부결될 수도 있어요! 지지율 20% 미만이 2년이면 탄핵, 나라 빚 150%가 넘으면 국가부도예요. 행운을 빌어요! 🍀' },
];

export default function Tutorial({ onClose }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const step = STEPS[i];

  // 비출 곳의 위치를 계속 따라감 (창 크기가 바뀌어도)
  useEffect(() => {
    let raf;
    const update = () => {
      const el = step.target ? document.querySelector(step.target) : null;
      const r = el?.getBoundingClientRect();
      setRect((prev) => {
        if (!r) return prev === null ? prev : null;
        if (prev && Math.abs(prev.top - r.top) < 1 && Math.abs(prev.left - r.left) < 1 && Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1) return prev;
        return { top: r.top, left: r.left, width: r.width, height: r.height };
      });
      raf = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(raf);
  }, [step.target]);

  const finish = () => {
    try {
      localStorage.setItem(TUTORIAL_KEY, '1');
    } catch {
      // 무시
    }
    onClose();
  };
  const next = () => (i < STEPS.length - 1 ? setI(i + 1) : finish());

  // 설명 상자 위치: 비춘 곳 아래에 자리가 있으면 아래, 없으면 위
  const pad = 8;
  const boxStyle = {};
  if (rect) {
    const below = rect.top + rect.height + 220 < window.innerHeight;
    boxStyle.left = Math.max(12, Math.min(window.innerWidth - 352, rect.left + rect.width / 2 - 170));
    if (below) boxStyle.top = rect.top + rect.height + pad + 10;
    else boxStyle.top = Math.max(12, rect.top - pad - 210);
  }

  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-labelledby="tut-title">
      {rect ? (
        <div className="tut-spot" style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      ) : (
        <div className="tut-dim" />
      )}
      <div className={`tut-box ${rect ? '' : 'center'}`} style={boxStyle} key={i}>
        <div className="tut-step">
          {i + 1} / {STEPS.length}
        </div>
        <h3 id="tut-title">{step.title}</h3>
        <p>{step.text}</p>
        <div className="tut-actions">
          <button className="btn-ghost" onClick={finish}>
            건너뛰기
          </button>
          {i > 0 && (
            <button className="btn-ghost" onClick={() => setI(i - 1)}>
              ← 이전
            </button>
          )}
          <button className="btn-primary" onClick={next} autoFocus>
            {i < STEPS.length - 1 ? '다음 →' : '시작하기! 🚀'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function tutorialSeen() {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return true;
  }
}
