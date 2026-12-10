// 🏅 업적: 한 번 달성하면 이 브라우저에 영원히 남음
const live = (g) => g.live ?? g.history[g.history.length - 1];
const hist = (g) => g.history;

export const ACHIEVEMENTS = [
  { id: 'firstCard', emoji: '🃏', name: '첫 결재', desc: '정책을 처음으로 시행했다', check: (g) => g.activePolicies.length >= 1 },
  { id: 'five', emoji: '🗂️', name: '바쁜 대통령', desc: '정책 5개를 동시에 시행', check: (g) => g.activePolicies.length >= 5 },
  { id: 'ten', emoji: '📚', name: '정책 백화점', desc: '정책 10개를 동시에 시행', check: (g) => g.activePolicies.length >= 10 },
  { id: 'rejected', emoji: '🙅', name: '국회의 벽', desc: '법안이 국회에서 처음 부결됐다', check: (g) => g.lastVote?.result === 'rejected' },
  { id: 'amended', emoji: '🤝', name: '협치의 달인', desc: '야당과 타협해서 수정 가결', check: (g) => g.lastVote?.result === 'amended' },
  { id: 'newTown', emoji: '🌆', name: '도시의 아버지', desc: '신도시를 완공했다', check: (g) => (g.projects ?? []).some((p) => p.done && p.type === 'newTown') },
  { id: 'redevelop', emoji: '🏗️', name: '천지개벽', desc: '재개발을 완공했다', check: (g) => (g.projects ?? []).some((p) => p.done && p.type === 'redevelopment') },
  { id: 'pop1000', emoji: '👶', name: '베이비붐', desc: '인구 1,000명 돌파', check: (g) => g.citizens.length >= 1000 },
  { id: 'pop2000', emoji: '🏙️', name: '메가시티', desc: '인구 2,000명 돌파', check: (g) => g.citizens.length >= 2000 },
  { id: 'noDebt', emoji: '🧾', name: '빚 없는 나라', desc: '빚더미 시민 0명 (2년차 이후)', check: (g) => g.year >= 1 && live(g).inDebt === 0 },
  { id: 'giniDown', emoji: '📉', name: '격차 줄이기', desc: '자산 지니계수를 처음보다 0.03 낮췄다', check: (g) => live(g).wealthGini <= hist(g)[0].wealthGini - 0.03 },
  { id: 'gini60', emoji: '⚖️', name: '평등한 나라', desc: '자산 지니계수 0.60 미만', check: (g) => live(g).wealthGini < 0.6 },
  { id: 'approval70', emoji: '😍', name: '국민 영웅', desc: '지지율 70% 달성', check: (g) => live(g).approval >= 0.7 },
  { id: 'clean90', emoji: '🌳', name: '맑은 하늘', desc: '환경 청결도 90 달성', check: (g) => (g.env ?? 0) >= 90 },
  { id: 'crowdFix', emoji: '🏠', name: '집 걱정 끝', desc: '과밀 100명 이상을 0명으로 해결', check: (g) => live(g).crowded === 0 && hist(g).some((h) => (h.crowded ?? 0) >= 100) },
  { id: 'comeback', emoji: '🔥', name: '기적의 부활', desc: '지지율 20% 아래에서 50% 이상으로 회복', check: (g) => live(g).approval >= 0.5 && hist(g).some((h) => h.approval < 0.2) },
  { id: 'score10k', emoji: '🏆', name: '국정 점수 1만', desc: '국정 점수 10,000점', check: (g) => (g.score ?? 0) >= 10000 },
  { id: 'score100k', emoji: '👑', name: '국정 점수 10만', desc: '국정 점수 100,000점', check: (g) => (g.score ?? 0) >= 100000 },
  { id: 'long20', emoji: '🗓️', name: '장기 집권', desc: '20년 동안 나라를 운영', check: (g) => g.year >= 20 },
  { id: 'gradeS', emoji: '🌟', name: '역사에 남을 대통령', desc: 'S등급으로 임기를 마쳤다', check: (g, s) => g.status !== 'playing' && s?.grade === 'S' },
  { id: 'impeached', emoji: '🙈', name: '그래도 경험은 남았다', desc: '탄핵당했다', check: (g) => g.status === 'impeached' },
  { id: 'bankrupt', emoji: '💸', name: 'IMF 재현', desc: '국가부도를 냈다', check: (g) => g.status === 'bankrupt' },
];

const KEY = 'rich-get-richer:achievements';

export function loadUnlocked() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

// 새로 달성한 업적 목록을 돌려주고 저장함
export function checkAchievements(game, score) {
  const unlocked = loadUnlocked();
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (unlocked[a.id]) continue;
    let ok = false;
    try {
      ok = a.check(game, score);
    } catch {
      ok = false;
    }
    if (ok) {
      unlocked[a.id] = Date.now();
      fresh.push(a);
    }
  }
  if (fresh.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(unlocked));
    } catch {
      // 저장 실패해도 게임은 계속
    }
  }
  return fresh;
}
