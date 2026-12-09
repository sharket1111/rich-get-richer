// 직업군(산업) 설정. 금액 단위는 모두 "만원"
// growth: 아무 정책도 없을 때 매년 소득이 오르는 비율 → K자형 양극화의 원인
export const SECTORS = {
  chip: { name: '반도체·IT', emoji: '💻', baseIncome: 9000, share: 0.08, growth: 0.08 },
  office: { name: '사무직', emoji: '🗂️', baseIncome: 5000, share: 0.17, growth: 0.025 },
  factory: { name: '제조업', emoji: '🏭', baseIncome: 4200, share: 0.18, growth: 0.01 },
  service: { name: '자영업·서비스', emoji: '🍜', baseIncome: 3000, share: 0.22, growth: -0.005 },
  gig: { name: '플랫폼 노동', emoji: '🛵', baseIncome: 2400, share: 0.1, growth: 0.005 },
  jobless: { name: '쉬었음·실업', emoji: '🛋️', baseIncome: 0, share: 0.12, growth: 0 },
  retired: { name: '은퇴', emoji: '👴', baseIncome: 0, share: 0.13, growth: 0 },
};

export const WORKING_SECTORS = ['chip', 'office', 'factory', 'service', 'gig'];

// 주거 등급: 자산이 많을수록 높은 건물에 삶 (도시맵에 그대로 보임)
export const HOUSING_TIERS = [
  { name: '고시원·반지하', min: -Infinity },
  { name: '빌라 월세', min: 5000 },
  { name: '아파트', min: 30000 },
  { name: '고급 아파트', min: 150000 },
  { name: '초고층 펜트하우스', min: 1000000 },
];

export function housingTier(wealth) {
  let tier = 0;
  HOUSING_TIERS.forEach((t, i) => {
    if (wealth >= t.min) tier = i;
  });
  return tier;
}

export const GAME_YEARS = 10;
export const START_YEAR = 2027;
export const CHANGES_PER_YEAR = 2;
export const HAND_SIZE = 6; // 매년 뽑는 카드 수
export const REROLLS_PER_YEAR = 2; // 1년에 패 다시 뽑기 횟수 (정책 변경 횟수와 따로)
export const START_POPULATION = 500;
export const MAX_POPULATION = 20000; // 숫자상 상한은 사실상 없음 (컴퓨터가 버틸 수 있게 안전장치만)
export const DISPLAY_LIMIT = 1000; // 3D로 걸어다니는 사람은 최대 1000명
export const MIN_POPULATION = 250;
