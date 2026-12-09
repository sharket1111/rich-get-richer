// 🃏 정책 카드 목록
// params: 카드를 낼 때 슬라이더로 정하는 수치. 첫 번째 값이 "강도"의 기준이 됨
// feel: 이 정책이 켜져 있을 때 시민 한 명이 느끼는 만족도 변화 (k = 기본값 대비 강도, 1이면 기본)
// rich = 자산 상위 10% 여부
// 실제 효과 계산은 engine.js에서 policyLevel()로 읽어서 적용함

export const CATEGORY_STYLE = {
  세금: { color: '#e76624', icon: '🧾' },
  복지: { color: '#00a888', icon: '🤝' },
  노동: { color: '#338ced', icon: '👷' },
  주거: { color: '#9887ef', icon: '🏠' },
  산업: { color: '#d28e05', icon: '🏭' },
  금융: { color: '#e24d8b', icon: '💹' },
};

export const POLICIES = [
  {
    id: 'progressiveTax',
    name: '소득세 누진 강화',
    emoji: '🧾',
    category: '세금',
    desc: '연봉 8,800만원 넘는 구간의 세율을 올림',
    params: [{ key: 'rate', label: '고소득 구간 추가 세율', min: 3, max: 20, step: 1, default: 10, unit: '%p' }],
    pros: ['세금 수입 증가', '소득 격차 감소'],
    cons: ['고소득자 반발', '반도체·IT 성장 소폭 둔화'],
    feel: (c, ctx, k) => (c.income > 8800 ? -18 * k : ctx.rich ? -6 * k : 2),
  },
  {
    id: 'wealthTax',
    name: '부유세(보유세 강화)',
    emoji: '🏰',
    category: '세금',
    desc: '순자산이 기준을 넘는 부분에 매년 세금',
    params: [
      { key: 'rate', label: '세율', min: 0.5, max: 4, step: 0.5, default: 2, unit: '%' },
      { key: 'threshold', label: '과세 기준 (순자산)', min: 5, max: 50, step: 5, default: 10, unit: '억' },
    ],
    pros: ['자산 격차 직접 감소', '집값 상승 억제'],
    cons: ['부자들 엄청 반발', '자산가 투자 수익 감소'],
    feel: (c, ctx, k) => (ctx.rich ? -25 * k : 3),
  },
  {
    id: 'inheritanceTax',
    name: '상속세 강화',
    emoji: '👑',
    category: '세금',
    desc: '5억 넘는 상속 재산에 높은 세율 (기존 25%)',
    params: [{ key: 'rate', label: '상속세율', min: 30, max: 70, step: 5, default: 50, unit: '%' }],
    pros: ['금수저 대물림 완화', '세금 수입 증가'],
    cons: ['효과가 세대교체 때만 나타남', '자산가 반발'],
    feel: (c, ctx, k) => (ctx.rich ? -12 * k : c.age > 60 && c.wealth > 50000 ? -8 * k : 2),
  },
  {
    id: 'corpTaxCut',
    name: '법인세 인하',
    emoji: '🏢',
    category: '세금',
    desc: '기업 세금을 깎아서 투자를 늘림',
    params: [{ key: 'cut', label: '법인세 인하폭', min: 10, max: 50, step: 5, default: 30, unit: '%' }],
    pros: ['전체 성장률 상승', '주가 상승'],
    cons: ['세금 수입 감소', '주식 가진 부자가 더 이득'],
    feel: (c, ctx, k) => (ctx.rich ? 10 * k : c.sector === 'chip' ? 4 * k : -2 * k),
  },
  {
    id: 'minWage',
    name: '최저임금 인상',
    emoji: '💵',
    category: '노동',
    desc: '자영업·서비스·플랫폼 노동자 임금을 매년 올림',
    params: [{ key: 'raise', label: '매년 인상률', min: 1, max: 10, step: 0.5, default: 4, unit: '%' }],
    pros: ['저임금 노동자 소득 상승'],
    cons: ['많이 올릴수록 자영업 일자리 감소'],
    feel: (c, ctx, k) => (c.sector === 'service' || c.sector === 'gig' ? 8 * Math.sqrt(k) : 0),
  },
  {
    id: 'basicIncome',
    name: '기본소득',
    emoji: '🎁',
    category: '복지',
    desc: '모든 국민에게 매년 같은 돈을 지급',
    params: [{ key: 'amount', label: '1인당 연 지급액', min: 120, max: 1200, step: 60, default: 600, unit: '만원' }],
    pros: ['빈곤 확 감소', '모두가 받아서 인기 많음'],
    cons: ['돈이 엄청 많이 듦 → 나라 빚 증가'],
    feel: (c, ctx, k) => 9 * Math.sqrt(k),
  },
  {
    id: 'targetedWelfare',
    name: '저소득층 맞춤 복지',
    emoji: '🤝',
    category: '복지',
    desc: '소득이 낮은 사람에게만 집중 지원',
    params: [
      { key: 'amount', label: '1인당 연 지원액', min: 300, max: 1800, step: 100, default: 900, unit: '만원' },
      { key: 'target', label: '지원 대상 (소득 하위)', min: 10, max: 50, step: 5, default: 30, unit: '%' },
    ],
    pros: ['기본소득보다 훨씬 쌈', '빈곤 감소 효과 큼'],
    cons: ['못 받는 중산층은 불만'],
    feel: (c, ctx, k) => (ctx.bottom30 ? 14 * Math.sqrt(k) : -2),
  },
  {
    id: 'youthJobs',
    name: '청년 일자리 지원',
    emoji: '🧑‍💼',
    category: '노동',
    desc: '35세 미만 쉬었음 청년의 취업을 도움',
    params: [{ key: 'budget', label: '예산 (GDP 대비)', min: 0.2, max: 1.2, step: 0.1, default: 0.4, unit: '%' }],
    pros: ['청년 실업 감소', '출산·인구 증가에 도움'],
    cons: ['청년 아니면 체감 없음'],
    feel: (c, ctx, k) => (c.age < 35 ? 8 * Math.sqrt(k) : 0),
  },
  {
    id: 'retraining',
    name: 'AI 시대 직업 재교육',
    emoji: '🎓',
    category: '노동',
    desc: '제조·서비스·플랫폼 노동자를 사무직·IT로 전환 교육',
    params: [{ key: 'budget', label: '예산 (GDP 대비)', min: 0.2, max: 1.5, step: 0.1, default: 0.6, unit: '%' }],
    pros: ['좋은 일자리로 이동', 'AI 자동화 피해 방어'],
    cons: ['효과가 천천히 나타남'],
    feel: (c, ctx, k) => (['factory', 'gig', 'service', 'jobless'].includes(c.sector) ? 4 * Math.sqrt(k) : 0),
  },
  {
    id: 'publicHousing',
    name: '공공임대주택',
    emoji: '🏘️',
    category: '주거',
    desc: '무주택자의 월세 부담을 줄이고 집값 상승을 늦춤',
    params: [{ key: 'relief', label: '월세 감면율', min: 10, max: 70, step: 5, default: 40, unit: '%' }],
    pros: ['무주택자 생활비 감소', '출산·인구 증가에 도움'],
    cons: ['감면을 크게 할수록 비용 증가', '집주인은 아쉬움'],
    feel: (c, ctx, k) => (c.ownsHome ? -3 * k : 10 * Math.sqrt(k)),
  },
  {
    id: 'chipSupport',
    name: '반도체 집중 투자',
    emoji: '🔬',
    category: '산업',
    desc: '반도체·IT 산업에 정부 지원금 투입',
    params: [{ key: 'budget', label: '예산 (GDP 대비)', min: 0.2, max: 2, step: 0.1, default: 0.8, unit: '%' }],
    pros: ['경제 성장률 크게 상승'],
    cons: ['반도체 종사자만 더 부자 → K자 양극화 심화'],
    feel: (c, ctx, k) => (c.sector === 'chip' ? 12 * Math.sqrt(k) : 1),
  },
  {
    id: 'regionalBalance',
    name: '지역균형발전',
    emoji: '🗺️',
    category: '산업',
    desc: '지방 제조업·자영업·시골 경기 살리기',
    params: [{ key: 'budget', label: '예산 (GDP 대비)', min: 0.3, max: 2, step: 0.1, default: 1, unit: '%' }],
    pros: ['제조업·자영업 소득 상승', '시골 인구 증가'],
    cons: ['효과 대비 비용이 꽤 큼'],
    feel: (c, ctx, k) => (c.sector === 'factory' || c.sector === 'service' || c.zone === 'rural' ? 7 * Math.sqrt(k) : 0),
  },
  {
    id: 'lowRate',
    name: '저금리 정책',
    emoji: '📉',
    category: '금융',
    desc: '금리를 낮춰 돈을 풀어 경기 부양',
    params: [{ key: 'cut', label: '기준금리 인하폭', min: 0.25, max: 3, step: 0.25, default: 1.5, unit: '%p' }],
    pros: ['경기 활성화', '빚 있는 사람 이자 부담 감소'],
    cons: ['집값·주식 폭등 → 자산가만 더 부자'],
    feel: (c, ctx, k) => (ctx.rich || c.ownsHome ? 8 * k : 2),
  },
];

export const POLICY_MAP = Object.fromEntries(POLICIES.map((p) => [p.id, p]));

export function defaultParams(id) {
  return Object.fromEntries(POLICY_MAP[id].params.map((p) => [p.key, p.default]));
}

// 수치를 보기 좋게: 1.5 → "1.5%"
export function formatParam(param, value) {
  const v = Number.isInteger(param.step) ? value : value.toFixed(param.step < 0.5 ? 2 : 1).replace(/\.?0+$/, '');
  return `${param.unit === '만원' ? Number(v).toLocaleString('ko-KR') : v}${param.unit}`;
}
