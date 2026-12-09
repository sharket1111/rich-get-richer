// 매년 하나씩 터지는 랜덤 사건. mods 값들이 그 해 시뮬레이션에 더해짐
// sectorGrowth: 산업별 성장률 보정, houseGrowth: 집값 상승률 보정,
// layoff: 실직 확률 추가, automation: 사무직·제조업 중 AI로 대체되는 비율,
// disaster: 저소득층 자산 손실(만원), stockBoom: 자산가 투자수익률 보정

export const EVENTS = [
  {
    id: 'calm',
    title: '평범한 한 해',
    emoji: '☕',
    text: '큰 사건 없이 조용한 한 해가 예상됩니다. 정책 효과를 확인하기 좋은 타이밍!',
    weight: 3,
    mods: {},
  },
  {
    id: 'chipBoom',
    title: '반도체 슈퍼사이클',
    emoji: '🚀',
    text: 'AI 서버 수요 폭발로 반도체 수출이 역대 최고! 근데 그 돈은 누구 주머니로 갈까?',
    weight: 2,
    mods: { sectorGrowth: { chip: 0.12, office: 0.01 }, stockBoom: 0.06 },
  },
  {
    id: 'housingBoom',
    title: '부동산 폭등',
    emoji: '🏚️',
    text: '집값이 미친 듯이 오릅니다. 집 있는 사람은 웃고, 없는 사람은 월세가 오릅니다.',
    weight: 2,
    mods: { houseGrowth: 0.14 },
  },
  {
    id: 'recession',
    title: '글로벌 경기침체',
    emoji: '📉',
    text: '세계 경제가 얼어붙었습니다. 수출이 줄고 해고가 늘어납니다.',
    weight: 2,
    mods: {
      sectorGrowth: { chip: -0.06, office: -0.03, factory: -0.06, service: -0.05, gig: -0.03 },
      layoff: 0.07,
      houseGrowth: -0.06,
      stockBoom: -0.08,
    },
  },
  {
    id: 'aiShock',
    title: 'AI 자동화 쇼크',
    emoji: '🤖',
    text: 'AI가 사무직과 공장 일을 대체하기 시작했습니다. 재교육이 안 된 노동자가 일자리를 잃습니다.',
    weight: 2,
    mods: { automation: 0.12, sectorGrowth: { chip: 0.05 } },
  },
  {
    id: 'heatwave',
    title: '기록적 폭염·기후재난',
    emoji: '🔥',
    text: '42도 폭염과 극한 호우! 야외 노동자와 반지하 거주자가 가장 큰 피해를 입습니다.',
    weight: 2,
    mods: { disaster: 700, sectorGrowth: { gig: -0.04, service: -0.03 } },
  },
  {
    id: 'exportBoom',
    title: '수출 호황',
    emoji: '🚢',
    text: '조선·자동차 수출이 대박! 제조업에 훈풍이 붑니다.',
    weight: 2,
    mods: { sectorGrowth: { factory: 0.07, office: 0.02 } },
  },
  {
    id: 'jeonseFraud',
    title: '전세사기 확산',
    emoji: '🕳️',
    text: '전세 보증금을 떼먹는 사기가 퍼졌습니다. 무주택 청년들의 자산이 증발합니다.',
    weight: 1.5,
    mods: { fraud: 0.12 },
  },
  {
    id: 'pandemic',
    title: '감염병 유행',
    emoji: '😷',
    text: '새로운 감염병으로 사람들이 밖에 안 나갑니다. 자영업자 직격탄, 배달은 호황.',
    weight: 1,
    mods: { sectorGrowth: { service: -0.12, gig: 0.06, chip: 0.03 }, layoff: 0.04 },
  },
];

export const EVENT_MAP = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

export function pickEvent(rng, year) {
  // 첫해는 연습 삼아 평범하게
  if (year === 0) return 'calm';
  return rng.weighted(EVENTS.map((e) => ({ value: e.id, weight: e.weight })));
}
