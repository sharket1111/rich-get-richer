// 밸런스 테스트: 전략별로 10년 돌려보고 결과 비교
// 실행: npm run sim:test
// 카드 규칙: 매년 손패 5장 중에서 원하는 카드를 냄. 원하는 카드가 없으면 패를 다시 뽑기도 함
import { createGame, advanceMonth, playCard, rerollHand, finalScore, eventFor } from '../src/sim/engine.js';
import { hashSeed } from '../src/sim/world.js';

const STRATEGIES = {
  '아무것도 안 함': [],
  '성장 올인': ['chipSupport', 'corpTaxCut', 'lowRate'],
  '복지 올인': ['basicIncome', 'targetedWelfare', 'publicHousing', 'minWage'],
  '복지 올인 (기본소득 최대치)': [['basicIncome', { amount: 1200 }], 'targetedWelfare', 'publicHousing'],
  '균형 (세금+맞춤복지+재교육)': ['progressiveTax', 'wealthTax', 'targetedWelfare', 'retraining'],
  '균형2 (+청년+주거)': ['progressiveTax', 'wealthTax', 'targetedWelfare', 'retraining', 'youthJobs', 'publicHousing'],
  '고수 (+상속세+지역균형)': ['wealthTax', 'targetedWelfare', 'retraining', 'inheritanceTax', 'youthJobs', 'publicHousing', 'regionalBalance', 'progressiveTax'],
  '집값 잡기 (공급+대출규제+금리인상+신도시)': ['supplyHousing', 'loanLimit', 'interestUp', 'newTown', 'targetedWelfare'],
  '환경 올인': ['carbonTax', 'renewable', 'publicTransit', 'recycling', 'greenBelt'],
  '만렙 (격차+환경+주거)': [['wealthTax', { rate: 4, threshold: 5 }], ['targetedWelfare', { amount: 1500 }], 'retraining', 'inheritanceTax', 'renewable', 'carbonTax', 'supplyHousing', 'newTown', 'childSupport', 'publicTransit'],
  '고수 + 수치 강화': [['wealthTax', { rate: 4, threshold: 5 }], ['targetedWelfare', { amount: 1500, target: 30 }], 'retraining', ['inheritanceTax', { rate: 70 }], 'youthJobs', 'publicHousing', 'progressiveTax'],
};

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const pct = (x) => (x * 100).toFixed(1).padStart(5);

function play(seed, plan) {
  let s = createGame(String(seed));
  const want = plan.map((p) => (Array.isArray(p) ? p : [p, undefined]));
  while (s.status === 'playing') {
    if (s.month === 0) {
      // 손패에서 원하는 카드 내기
      for (let tries = 0; tries < 3; tries++) {
        const pending = want.filter(([id]) => !s.activePolicies.includes(id));
        for (const [id, params] of pending) if (s.changesLeft > 0 && s.hand.includes(id)) s = playCard(s, id, params);
        const stillPending = want.filter(([id]) => !s.activePolicies.includes(id));
        if (s.changesLeft >= 2 && stillPending.length && !stillPending.some(([id]) => s.hand.includes(id))) s = rerollHand(s);
        else break;
      }
    }
    s = advanceMonth(s);
  }
  return s;
}

for (const [name, plan] of Object.entries(STRATEGIES)) {
  const agg = { g0: 0, g1: 0, top10: 0, appr: 0, debt: 0, growth: 0, score: 0, unemp: 0, inDebt: 0, pop: 0, enacted: 0, env: 0, house: 0 };
  const grades = {};
  const statuses = {};
  for (const seed of SEEDS) {
    const s = play(seed, plan);
    const f = finalScore(s);
    agg.g0 += f.first.wealthGini; agg.g1 += f.last.wealthGini; agg.top10 += f.last.top10;
    agg.appr += f.last.approval; agg.debt += f.last.debtRatio; agg.growth += f.avgGrowth;
    agg.score += f.total; agg.unemp += f.last.unemployment; agg.inDebt += f.last.inDebt; agg.pop += f.last.population;
    agg.enacted += s.activePolicies.length + s.projects.length;
    agg.env += f.last.env;
    agg.house += f.last.houseIndex / f.first.houseIndex - 1;
    grades[f.grade] = (grades[f.grade] ?? 0) + 1;
    statuses[s.status] = (statuses[s.status] ?? 0) + 1;
  }
  const n = SEEDS.length;
  console.log(`\n■ ${name}`);
  console.log(`  자산지니 ${pct(agg.g0 / n)} → ${pct(agg.g1 / n)} | 상위10% ${pct(agg.top10 / n)} | 지지율 ${pct(agg.appr / n)} | 부채비율 ${pct(agg.debt / n)} | 성장 ${pct(agg.growth / n)} | 실업 ${pct(agg.unemp / n)} | 빚진사람 ${pct(agg.inDebt / n)} | 인구 ${Math.round(agg.pop / n)} | 시행정책 ${(agg.enacted / n).toFixed(1)}개 | 환경 ${(agg.env / n).toFixed(0)} | 집값 ${pct(agg.house / n)}`);
  console.log(`  점수 ${(agg.score / n).toFixed(0)} 등급 ${JSON.stringify(grades)} 결과 ${JSON.stringify(statuses)}`);
}

// 같은 시드 = 같은 사건 확인
const plan = (seed) => Array.from({ length: 12 }, (_, y) => eventFor(hashSeed(seed), y)).join(',');
console.log('\n[시드 재현성] 사건 동일:', plan('bexco') === plan('bexco'), plan('bexco'));

// 무한 모드: 25년 돌려도 안 터지는지
let inf = createGame('infinite', { years: null });
for (let m = 0; m < 25 * 12 && inf.status === 'playing'; m++) inf = advanceMonth(inf);
console.log('[무한 모드] 25년 후 상태:', inf.status, '연도', inf.year, '인구', inf.citizens.length, '환경', inf.env.toFixed(0));
