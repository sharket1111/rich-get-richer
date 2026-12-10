// 📰 부익부일보: 한 해의 결과로 신문 1면을 만듦
import { POLICY_MAP } from './policies.js';
import { EVENT_MAP } from './events.js';

const pct = (x) => `${Math.abs(x * 100).toFixed(1)}%`;

// 카테고리별 "정책 시행" 기사
const POLICY_STORY = {
  세금: (p) => [`'${p.name}' 전격 시행… 고소득층 "세금 폭탄" 반발`, '정부 "번 만큼 내는 게 공정" vs 재계 "투자 위축 우려"'],
  복지: (p) => [`'${p.name}' 시작… 서민들 "이제야 숨통 트인다"`, '재정 부담 우려도… 야당 "나라 곳간 거덜날라"'],
  노동: (p) => [`'${p.name}' 시행… 일터에 부는 변화의 바람`, '노동계 "환영" vs 경영계 "현장 부담 커져"'],
  주거: (p) => [`'${p.name}'로 집값 잡는다… 무주택자 기대감`, '부동산 업계 "시장 위축될 것" 경고'],
  산업: (p) => [`'${p.name}' 본격 추진… 경제 활력 기대`, '"혜택이 일부 산업에만 쏠린다" 지적도'],
  금융: (p) => [`한국은행, '${p.name}' 단행… 시장 출렁`, '빚 있는 가계와 자산가, 희비 엇갈려'],
  환경: (p) => [`'${p.name}' 도입… "맑은 하늘 되찾는다"`, '공장 지대 "비용 부담 커져" 하소연'],
};

const EVENT_STORY = {
  chipBoom: ['반도체 슈퍼사이클… 수출 사상 최대', '그런데 동네 가게 사장님은 "우리랑은 상관없는 얘기"'],
  housingBoom: ['집값 미친 듯이 뛰었다… "영끌" 다시 고개', '무주택 청년 "월세만 또 올랐다"'],
  recession: ['글로벌 경기침체 직격탄… 해고 칼바람', '실업급여 신청 창구 북새통'],
  aiShock: ['AI가 일자리 삼켰다… 사무직·공장 "다음은 나?"', '재교육 받은 노동자는 버텼다'],
  heatwave: ['42도 살인 폭염에 극한 호우까지', '반지하·쪽방 주민 피해 집중… "기후재난도 불평등"'],
  exportBoom: ['조선·자동차 수출 대박… 제조업 웃었다', '공단 식당가도 오랜만에 활기'],
  jeonseFraud: ['전세사기 확산… 청년들 보증금 날벼락', '"평생 모은 돈이 하루아침에"'],
  pandemic: ['감염병 유행에 자영업 줄폐업', '배달 기사만 "일감 폭주"'],
};

export function makeNewspaper(report) {
  const a = report.after;
  const b = report.before;
  const stories = []; // { score, head, sub, tag }
  const add = (score, head, sub, tag) => stories.push({ score, head, sub, tag });

  // 국회 부결
  for (const id of report.rejected ?? []) {
    const p = POLICY_MAP[id];
    add(80, `[속보] '${p.name}' 국회 문턱 못 넘어… 대통령 리더십 흔들`, '여당 내부서도 "민심부터 챙겨야" 목소리', '정치');
  }
  // 새 정책
  for (const id of report.enacted ?? []) {
    const p = POLICY_MAP[id];
    const [head, sub] = (POLICY_STORY[p.category] ?? POLICY_STORY.산업)(p);
    add(60 + (id.length % 5), head, sub, p.category);
  }
  for (const id of report.repealed ?? []) {
    add(45, `'${POLICY_MAP[id].name}' 결국 폐지… 정책 방향 바뀌나`, '찬반 양측 모두 "갈팡질팡 행정" 비판', '정치');
  }
  if (report.projectsStarted) add(55, '대규모 개발 착공… 타워크레인 숲 이뤘다', '"집이 늘어난다" 기대 속 철거민 반발도', '개발');

  // 사건
  if (EVENT_STORY[report.eventId]) {
    const [head, sub] = EVENT_STORY[report.eventId];
    add(70, head, sub, '사회');
  }

  // 숫자 변화
  const dg = a.wealthGini - b.wealthGini;
  if (dg <= -0.008) add(75, `빈부격차 줄었다… 자산 지니계수 ${a.wealthGini.toFixed(3)}`, '"부익부 빈익빈 끊어지나" 전문가들 주목', '경제');
  if (dg >= 0.008) add(72, `부자는 더 부자로… 자산 격차 또 벌어졌다`, `상위 10%가 나라 재산의 ${Math.round(a.top10 * 100)}% 차지`, '경제');
  const hg = a.houseIndex / b.houseIndex - 1;
  if (hg >= 0.08) add(68, `집값 1년 새 ${pct(hg)} 폭등… 청년들 "내 집 꿈 포기"`, '전문가 "공급 늘리고 투기 막아야"', '부동산');
  if (hg <= -0.03) add(58, `집값 ${pct(hg)} 하락… 무주택자 "이제 좀 사볼까"`, '대출 끼고 산 집주인들은 울상', '부동산');
  if ((report.crowded ?? 0) > 0) add(74, `집이 모자란다… 단칸방에 ${report.crowded}명 '과밀'`, '"신도시라도 지어달라" 아우성', '사회');
  if ((report.newcomers ?? 0) - (report.leavers ?? 0) >= 15) add(50, `아기 울음소리 늘었다… 인구 ${a.population}명`, '"살기 좋아졌다" 이민 문의도 증가', '사회');
  if ((report.leavers ?? 0) >= 10) add(62, `"이 나라 못 살겠다" ${report.leavers}명 짐 쌌다`, '불만 큰 청년층부터 해외로', '사회');
  if ((a.env ?? 70) < 40) add(66, '미세먼지 "매우 나쁨" 연일 계속… 마스크 품절', '"공장·차량부터 줄여야" 환경단체 목소리', '환경');
  if ((a.env ?? 70) >= 88) add(40, '하늘이 이렇게 파랬나… 환경 청결도 최고 수준', '공원마다 산책 나온 시민들로 북적', '환경');
  if (a.debtRatio > 1.1) add(70, `나라 빚 GDP의 ${Math.round(a.debtRatio * 100)}%… "국가부도 경고등"`, '신용평가사 "재정 건전성 우려"', '경제');
  if (a.unemployment < b.unemployment - 0.02) add(48, '일자리 늘었다… 실업률 뚝', '"쉬었음" 청년도 다시 구직 나서', '경제');

  if (stories.length === 0) add(10, '조용했던 한 해… 시민들 "별일 없는 게 최고"', '정부 "다음 해 정책 준비 중"', '사회');
  stories.sort((x, y) => y.score - x.score);

  const approvalDelta = a.approval - b.approval;
  return {
    masthead: '부익부일보',
    date: `${report.year}년 12월 31일`,
    main: stories[0],
    side: stories.slice(1, 4),
    poll: {
      approval: a.approval,
      delta: approvalDelta,
      comment: approvalDelta > 0.03 ? '민심이 돌아왔다' : approvalDelta < -0.03 ? '민심 이반 가속' : '여론 큰 변화 없어',
    },
  };
}
