// 💭 시민 생각풍선: 지금 이 사람이 뭐가 힘든지(=어떤 정책이 필요한지) 보여주는 힌트 시스템
// 각 생각은 { emoji, text, hint } 형태. hint는 도움이 될 만한 정책 id (없으면 null)

import { POLICY_MAP } from './policies.js';

// 이 시민이 할 수 있는 생각 목록 (중요한 것부터)
function candidateThoughts(c, ctx) {
  const P = ctx.policies;
  const out = [];
  const add = (emoji, text, hint = null) => out.push({ emoji, text, hint: hint && !P.has(hint) ? hint : null });

  // 😣 힘든 사람들
  if (c.crowded) add('🏚️', '단칸방에 다섯 명이 살아요... 집이 너무 부족해요', ['newTown', 'supplyHousing', 'redevelopment'][c.id % 3]);
  if (c.displacedMonths > 0) add('🏚️', '재개발 때문에 살던 동네에서 쫓겨났어요', 'publicHousing');
  if (c.wealth < 0) add('💸', '빚 이자 때문에 숨이 막혀요...', 'targetedWelfare');
  if (ctx.env < 40) add('😷', '미세먼지 때문에 숨쉬기가 힘들어요', ['renewable', 'carbonTax', 'publicTransit'][c.id % 3]);
  if (!c.ownsHome && c.age < 45 && ctx.houseIndex > 70000) add('🏠', '집값이 너무 비싸서 평생 내 집은 못 살 것 같아요', ['supplyHousing', 'loanLimit', 'speculationTax'][c.id % 3]);
  if (c.sector === 'retired' && c.wealth < 15000) add('👵', '연금이 너무 적어요', 'pensionUp');
  if (c.age >= 26 && c.age < 38 && !c.ownsHome && c.look % 3 === 0) add('👶', '아이를 낳고 싶은데 키울 돈이 없어요', 'childSupport');
  if (c.sector === 'jobless' && c.age < 35) add('🧑‍💼', '이력서 50번 냈는데 다 떨어졌어요', 'youthJobs');
  else if (c.sector === 'jobless') add('🛋️', '일자리가 없어요... 뭘 배워야 하죠?', 'retraining');
  if (!c.ownsHome && c.rent > c.disposable * 0.38) add('🏠', '월세가 월급의 반이에요', c.id % 2 ? 'publicHousing' : 'rentCap');
  if (ctx.eventId === 'heatwave' && (c.sector === 'gig' || !c.ownsHome)) add('🥵', '폭염인데 에어컨 켤 돈이 없어요', 'targetedWelfare');
  if (ctx.eventId === 'aiShock' && (c.sector === 'office' || c.sector === 'factory')) add('🤖', 'AI가 내 일을 뺏을까 봐 무서워요', 'retraining');
  if (ctx.eventId === 'jeonseFraud' && !c.ownsHome) add('🕳️', '전세 보증금 떼일까 봐 잠이 안 와요', 'publicHousing');
  if (c.sector === 'service' && (ctx.sectorGrowth.service ?? 0) < 0.01) add('🍜', '가게에 손님이 너무 없어요', c.id % 2 ? 'smeSupport' : 'regionalBalance');
  if (c.sector === 'gig') add('🛵', '배달 단가가 너무 낮아요', c.id % 2 ? 'gigProtection' : 'minWage');
  if (c.sector === 'retired' && c.wealth < 15000) add('👴', '연금만으로는 생활이 안 돼요', 'basicIncome');
  if (c.zone === 'rural' && c.sector !== 'retired') add('🌾', '시골엔 일자리도 병원도 없어요', c.id % 2 ? 'healthcare' : 'regionalBalance');
  if (c.isNew) add('👶', '새로 이사 왔어요! 여기서 잘 살고 싶어요');
  if (ctx.debtRatio > 1) add('📉', '나라 빚이 너무 많아서 불안해요');

  // 😎 잘 사는 사람들
  if (ctx.rich && P.has('wealthTax')) add('😤', '부유세 너무한 거 아니야?');
  if (ctx.rich && P.has('inheritanceTax')) add('👑', '자식한테 물려줄 게 줄었네...');
  if (ctx.rich && !P.has('wealthTax')) add('😎', '요즘 주식이랑 집값이 쏠쏠하네~');
  if (c.sector === 'chip') add('💰', '올해 성과급 대박났어요!');
  if (c.ownsHome && (ctx.houseGrowth ?? 0) > 0.06) add('🏘️', '우리 집값 또 올랐대!');

  // 🙂 평범
  if (ctx.env >= 85) add('🌳', '공기가 맑아서 산책할 맛이 나요!');
  if (c.mood >= 65) add('😊', '요즘 살 만해요!');
  if (out.length === 0) add('🛒', c.mood < 40 ? '물가가 너무 올랐어요' : '오늘 저녁 뭐 먹지?');
  return out;
}

// 시민 한 명의 현재 생각 (시간에 따라 앞쪽 생각 2개 중에서 번갈아 보여줌)
export function citizenThought(c, ctx, tick = 0) {
  const list = candidateThoughts(c, { ...ctx, rich: c.wealth >= ctx.richCut });
  const top = list.slice(0, 2);
  return top[(c.id + tick) % top.length];
}

// 게임 상태에서 생각 계산용 공통 정보 만들기
export function thoughtContext(game, world) {
  const ws = game.citizens.map((c) => c.wealth).sort((a, b) => b - a);
  const live = game.live ?? game.history[game.history.length - 1];
  return {
    policies: new Set(game.activePolicies),
    eventId: game.eventId,
    sectorGrowth: game.sectorGrowth ?? game.lastReport?.sectorGrowth ?? {},
    houseGrowth: game.houseGrowth ?? 0,
    debtRatio: live.debtRatio,
    env: game.env ?? 68,
    houseIndex: game.houseIndex,
    richCut: ws[Math.floor(ws.length * 0.1)] ?? Infinity,
    zoneOf: (c) => world.lots[c.lot]?.zone ?? 'city',
  };
}

// 📢 국민의 목소리: 전체 시민 중에서 가장 많이 나온 "필요한 정책" 순위
export function topNeeds(game, world, limit = 3) {
  const ctx = thoughtContext(game, world);
  const counts = new Map();
  for (const c of game.citizens) {
    const list = candidateThoughts({ ...c, zone: ctx.zoneOf(c) }, { ...ctx, rich: c.wealth >= ctx.richCut });
    // 필요한 정책이 있는 생각을 우선으로, 없으면 지금 가장 많이 하는 생각 그대로
    const first = list.find((t) => t.hint) ?? list[0];
    if (!first) continue;
    const key = first.hint ?? `text:${first.text}`;
    const cur = counts.get(key) ?? { key, hint: first.hint, count: 0, sample: first };
    cur.count++;
    counts.set(key, cur);
  }
  // 필요한 정책이 있는 목소리를 먼저, 그다음 가장 흔한 생각
  return [...counts.values()]
    .sort((a, b) => (b.hint ? 1 : 0) - (a.hint ? 1 : 0) || b.count - a.count)
    .slice(0, limit)
    .map((n) => ({ ...n, share: n.count / game.citizens.length, policy: n.hint ? POLICY_MAP[n.hint] : null }));
}
