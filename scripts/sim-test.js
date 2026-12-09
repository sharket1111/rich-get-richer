// 밸런스 테스트: 전략별로 10년 돌려보고 결과 비교
// 실행: npm run sim:test
import { createGame, advanceYear, togglePolicy, finalScore } from '../src/sim/engine.js';

const STRATEGIES = {
  '아무것도 안 함': [],
  '성장 올인': ['chipSupport', 'corpTaxCut', 'lowRate'],
  '복지 올인': ['basicIncome', 'targetedWelfare', 'publicHousing', 'minWage'],
  '균형 (세금+맞춤복지+재교육)': ['progressiveTax', 'wealthTax', 'targetedWelfare', 'retraining'],
  '균형2 (+청년+주거)': ['progressiveTax', 'wealthTax', 'targetedWelfare', 'retraining', 'youthJobs', 'publicHousing'],
  '고수 (+상속세+지역균형)': ['wealthTax', 'targetedWelfare', 'retraining', 'inheritanceTax', 'youthJobs', 'publicHousing', 'regionalBalance', 'progressiveTax'],
};

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const pct = (x) => (x * 100).toFixed(1).padStart(5);

for (const [name, plan] of Object.entries(STRATEGIES)) {
  const agg = { g0: 0, g1: 0, top10: 0, appr: 0, debt: 0, growth: 0, score: 0, unemp: 0, inDebt: 0 };
  const grades = {};
  const statuses = {};
  for (const seed of SEEDS) {
    let s = createGame(String(seed));
    const queue = [...plan];
    while (s.status === 'playing') {
      while (s.changesLeft > 0 && queue.length) s = togglePolicy(s, queue.shift());
      s = advanceYear(s);
    }
    const f = finalScore(s);
    agg.g0 += f.first.wealthGini; agg.g1 += f.last.wealthGini; agg.top10 += f.last.top10;
    agg.appr += f.last.approval; agg.debt += f.last.debtRatio; agg.growth += f.avgGrowth;
    agg.score += f.total; agg.pop = (agg.pop ?? 0) + f.last.population; agg.unemp += f.last.unemployment; agg.inDebt += f.last.inDebt;
    grades[f.grade] = (grades[f.grade] ?? 0) + 1;
    statuses[s.status] = (statuses[s.status] ?? 0) + 1;
  }
  const n = SEEDS.length;
  console.log(`\n■ ${name}`);
  console.log(`  자산지니 ${pct(agg.g0 / n)} → ${pct(agg.g1 / n)} | 상위10% ${pct(agg.top10 / n)} | 지지율 ${pct(agg.appr / n)} | 부채비율 ${pct(agg.debt / n)} | 성장 ${pct(agg.growth / n)} | 실업 ${pct(agg.unemp / n)} | 빚진사람 ${pct(agg.inDebt / n)} | 인구 ${Math.round(agg.pop / n)}`);
  console.log(`  점수 ${(agg.score / n).toFixed(0)} 등급 ${JSON.stringify(grades)} 결과 ${JSON.stringify(statuses)}`);
}

// 첫해 상태 상세
const s0 = createGame('1');
const h = s0.history[0];
console.log('\n[초기 상태 seed=1]', {
  wealthGini: h.wealthGini.toFixed(3), incomeGini: h.incomeGini.toFixed(3), top10: h.top10.toFixed(3),
  medianWealth: Math.round(h.medianWealth), unemployment: h.unemployment.toFixed(3), homeOwn: h.homeOwnership.toFixed(2), approval: h.approval.toFixed(2), tiers: h.tierCounts,
});
let s = s0;
for (let i = 0; i < 3; i++) s = advanceYear(s);
const r = s.lastReport;
console.log('[3년 후 아무것도 안 함]', { deficit: Math.round(r.after.deficit), revenue: Math.round(r.after.revenue), spending: Math.round(r.after.spending), gdp: Math.round(r.after.gdp), debtRatio: r.after.debtRatio.toFixed(2), approval: r.after.approval.toFixed(2) });
