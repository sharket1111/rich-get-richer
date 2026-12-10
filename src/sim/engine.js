// 경제 시뮬레이션 엔진
// 화면(React)과 완전히 분리된 순수 함수들이라서 node로 단독 테스트도 가능함 (scripts/sim-test.js)
// 금액 단위: 만원, 1틱 = 1달 (12틱 = 1년). 비율은 모두 "1년 기준"으로 적고 매달 1/12씩 적용함

import { createRng } from './random.js';
import { SECTORS, WORKING_SECTORS, GAME_YEARS, START_YEAR, CHANGES_PER_YEAR, REROLLS_PER_YEAR, START_POPULATION, MAX_POPULATION, MIN_POPULATION, HAND_SIZE, housingTier } from './sectors.js';
import { getWorld, getEffectiveWorld, findNewTownSite, hashSeed } from './world.js';
import { POLICIES, POLICY_MAP, defaultParams } from './policies.js';
import { EVENT_MAP, pickEvent } from './events.js';

// 프로젝트(재개발·신도시)가 반영된 지금의 월드
export const worldOf = (state) => getEffectiveWorld(state.seed, state.projects);

// 그 해의 사건: 시드와 연도만으로 정해짐 → 같은 시드면 정책을 다르게 해도, 무한 모드여도 같은 사건
export function eventFor(seed, year) {
  if (year === 0) return 'calm';
  return pickEvent(createRng((seed ^ 0xe7e7) + year * 7919), year);
}
import { gini, topShare, bottomShare, median, deciles } from './stats.js';

const START_HOUSE_PRICE = 50000; // 평균 집값 5억
const LIVING_COST = 1600; // 1년 최소 생활비
const BASE_PENSION = 1000;
const BASE_JOBLESS_SUPPORT = 400;
const MONTH = 1 / 12;
const MOOD_RATE = 1 - Math.pow(0.45, MONTH); // 1년이면 예전 1년 단위 반영 속도와 같아짐

// 실업급여·연금 말고 나라 운영에 드는 기본 지출 (GDP 대비)
const BASE_GOV_SPENDING = 0.13;

const STARTING_WEALTH_MEDIAN = {
  chip: 45000,
  office: 26000,
  factory: 17000,
  service: 12000,
  gig: 3500,
  jobless: 2500,
  retired: 32000,
};

// 시골에 살 확률 (직업별)
const RURAL_CHANCE = { chip: 0.04, office: 0.1, factory: 0.3, service: 0.25, gig: 0.1, jobless: 0.2, retired: 0.38 };

// 1년 확률 → 1달 확률
const monthly = (p) => 1 - Math.pow(1 - clamp(p, 0, 0.999), MONTH);

// ───────────────────────── 정책 수치 읽기 ─────────────────────────

// 켜진 정책의 수치를 쉽게 읽는 도우미
// L.on(id): 켜져 있나? / L.v(id, key): 수치 / L.k(id): 기본값 대비 강도 (꺼져 있으면 0) / L.s(id): √강도 (예산형: 많이 쓸수록 효율 감소)
function levels(state) {
  const active = new Set(state.activePolicies);
  const params = state.policyParams ?? {};
  const v = (id, key) => (active.has(id) ? (params[id]?.[key] ?? defaultParams(id)[key]) : 0);
  const k = (id) => {
    if (!active.has(id)) return 0;
    const main = POLICY_MAP[id].params[0];
    return v(id, main.key) / main.default;
  };
  return { on: (id) => active.has(id), v, k, s: (id) => Math.sqrt(k(id)), active };
}

// ───────────────────────── 게임 생성 ─────────────────────────

// seedInput: 마크처럼 숫자나 글자 아무거나. 비우면 랜덤
// years: 임기 (5·10·15·20년), null이면 무한 모드
export function createGame(seedInput = '', { years = GAME_YEARS } = {}) {
  const seed = hashSeed(seedInput);
  const world = getWorld(seed);
  const rng = createRng(seed);
  const POPULATION = START_POPULATION;
  const citizens = [];

  // 직업 비율대로 인원 배정
  const sectorList = [];
  for (const [id, s] of Object.entries(SECTORS)) {
    const count = Math.round(s.share * POPULATION);
    for (let i = 0; i < count; i++) sectorList.push(id);
  }
  while (sectorList.length < POPULATION) sectorList.push('service');
  sectorList.length = POPULATION;

  sectorList.forEach((sector, id) => {
    let age;
    if (sector === 'retired') age = rng.range(65, 79);
    else if (sector === 'jobless') age = rng.chance(0.55) ? rng.range(20, 34) : rng.range(35, 62);
    else age = rng.range(22, 62);

    const ageFactor = 0.4 + Math.min(1.4, (age - 20) / 30);
    const wealth = STARTING_WEALTH_MEDIAN[sector] * ageFactor * Math.exp(rng.gaussian() * 0.8);
    citizens.push(newCitizen(id, { age, sector, skill: Math.exp(rng.gaussian() * 0.25), wealth, look: Math.floor(rng.next() * 1e6) }));
  });

  // 금수저 몇 명 (건물주·대주주)
  for (let i = 0; i < 10; i++) {
    const c = citizens[Math.floor(rng.next() * POPULATION)];
    c.wealth = rng.range(300000, 1500000);
  }
  citizens.forEach((c) => {
    c.ownsHome = c.wealth >= START_HOUSE_PRICE * 0.5;
  });

  assignLots(citizens, world, rng);

  const sectorIndex = Object.fromEntries(Object.keys(SECTORS).map((s) => [s, 1]));
  computeIncomes(citizens, sectorIndex, levels({ activePolicies: [] }), START_HOUSE_PRICE);
  citizens.forEach((c) => {
    c.netHist = Array(12).fill(c.net);
  });


  const gdp = calcGdp(citizens);
  const state = {
    seed,
    seedInput: String(seedInput).trim() || String(seed),
    rngState: rng.state,
    nextId: citizens.length,
    year: 0,
    month: 0,
    citizens,
    sectorIndex,
    houseIndex: START_HOUSE_PRICE,
    debt: gdp * 0.47,
    gdp,
    activePolicies: [],
    policyParams: {},
    hand: [],
    rerolls: 0,
    rerollsLeft: REROLLS_PER_YEAR,
    changesLeft: CHANGES_PER_YEAR,
    enactedThisYear: [],
    repealedThisYear: [],
    modifiedThisYear: [],
    totalYears: years, // null = 무한 모드
    eventId: eventFor(seed, 0),
    env: 68, // 🌳 환경 청결도 (0~100)
    projects: [], // 🏗️ 재개발·신도시
    doneCount: 0,
    news: [], // 🔔 알림
    newsSeq: 0,
    lowApprovalYears: 0,
    status: 'playing', // playing | won | impeached | bankrupt
    score: 0, // 🏆 실시간 누적 국정 점수
    scoreGain: 0,
    history: [],
    yearStats: emptyYearStats(),
    lastReport: null,
  };
  state.hand = drawHand(state);
  const snap = snapshot(state, { gdpGrowth: 0, deficit: 0, revenue: 0, spending: 0 });
  state.history.push(snap);
  state.live = snap;
  return state;
}

function newCitizen(id, fields) {
  return {
    id,
    age: 30,
    sector: 'jobless',
    skill: 1,
    wealth: 0,
    income: 0,
    disposable: 0,
    net: 0,
    rent: 0,
    saving: 0,
    ownsHome: false,
    mood: 50,
    lot: -1,
    joblessMonths: 0,
    netHist: null,
    look: id * 7919,
    ...fields,
  };
}

function emptyYearStats() {
  return { automated: 0, disasterVictims: 0, fraudVictims: 0, newcomers: 0, leavers: 0, deficit: 0, revenue: 0, spending: 0 };
}

// 집터 배정: 도시 사람은 자산이 많을수록 도심·물가(한강뷰) 좋은 자리, 시골 사람은 마을에 삶
function assignLots(citizens, world, rng) {
  const cityLots = world.lots.map((l, i) => ({ ...l, i })).filter((l) => l.zone === 'city');
  const ruralLots = world.lots.map((l, i) => ({ ...l, i })).filter((l) => l.zone === 'rural');
  cityLots.sort((a, b) => b.desirability - a.desirability);
  ruralLots.sort(() => rng.next() - 0.5);

  const city = [];
  const rural = [];
  for (const c of citizens) {
    if (rural.length < ruralLots.length && rng.chance(RURAL_CHANCE[c.sector])) rural.push(c);
    else city.push(c);
  }
  city.sort((a, b) => Math.log10(Math.max(b.wealth, 100)) + rng.gaussian() * 0.25 - (Math.log10(Math.max(a.wealth, 100)) + rng.gaussian() * 0.25));
  // 좋은 자리부터 띄엄띄엄 → 나중에 이사 올 사람 자리도 남김
  const step = Math.min(1.6, Math.max(1, cityLots.length / Math.max(1, city.length)));
  city.forEach((c, k) => {
    c.lot = cityLots[Math.min(cityLots.length - 1, Math.floor(k * step))].i;
  });
  rural.forEach((c, k) => {
    c.lot = ruralLots[k].i;
  });
  const used = new Set();
  for (const c of citizens) {
    if (used.has(c.lot)) c.lot = findFreeLot(world, used, 'city', 0.5, rng);
    used.add(c.lot);
  }
}

// 빈 집터 찾기. tier: 0(가장 싼 자리) ~ 1(가장 좋은 자리)
function findFreeLot(world, used, zone, tier, rng) {
  let free = [];
  world.lots.forEach((l, i) => {
    if (!used.has(i) && !l.blocked && l.zone === zone) free.push(i);
  });
  if (free.length === 0) {
    world.lots.forEach((l, i) => {
      if (!used.has(i) && !l.blocked) free.push(i);
    });
  }
  if (free.length === 0) return -1;
  free.sort((a, b) => world.lots[a].desirability - world.lots[b].desirability);
  const pos = Math.floor(Math.min(0.999, Math.max(0, tier + rng.gaussian() * 0.1)) * free.length);
  return free[pos];
}

// ───────────────────────── 🃏 카드 ─────────────────────────

// 덱에서 HAND_SIZE장 뽑기. 시드 + 연도 + 다시뽑기 횟수로 정해짐
// 시행 중인 정책도 덱에 들어 있음 → 그 카드가 손패에 뜨면 수치를 바꿀 수 있음
function drawHand(state, exclude = []) {
  const rng = createRng((state.seed ^ (state.year * 7919 + 101)) + state.rerolls * 104729);
  const skip = new Set([...exclude, ...(state.repealedThisYear ?? []), ...(state.rejectedThisYear ?? [])]);
  let deck = POLICIES.map((p) => p.id).filter((id) => !skip.has(id));
  if (deck.length < HAND_SIZE) deck = POLICIES.map((p) => p.id).filter((id) => !(state.repealedThisYear ?? []).includes(id));
  const hand = [];
  while (hand.length < HAND_SIZE && deck.length) {
    const i = Math.floor(rng.next() * deck.length);
    hand.push(deck.splice(i, 1)[0]);
  }
  return hand;
}

const canAct = (state) => state.status === 'playing';

function pushNews(state, emoji, text) {
  const seq = (state.newsSeq ?? 0) + 1;
  return { ...state, newsSeq: seq, news: [...(state.news ?? []).slice(-15), { id: seq, emoji, text }] };
}

const PROJECT_MONTHS = { redevelopment: 12, newTown: 18 };

// ═════════════ 🏛️ 국회·여론 ═════════════
export const SEATS = 300;
const PASS_LINE = 151; // 과반
const AMEND_LINE = 130; // 130~150석이면 야당 요구로 수치를 낮춰서 통과

// 📊 여론: 이 정책(이 수치)을 좋아하는 국민 비율
export function policySupport(state, id, params = defaultParams(id)) {
  const p = POLICY_MAP[id];
  if (p.project) {
    // 개발 사업은 집이 부족할수록 찬성이 많음
    const occ = state.live?.occupancy ?? 0.5;
    return clamp((id === 'newTown' ? 0.45 : 0.35) + Math.max(0, occ - 0.6) * 0.8 - (id === 'newTown' ? (68 - (state.env ?? 68)) / 200 : 0), 0.1, 0.9);
  }
  const main = p.params[0];
  const k = params[main.key] / main.default;
  const world = worldOf(state);
  const ws = state.citizens.map((c) => c.wealth).sort((a, b) => b - a);
  const richCut = ws[Math.floor(ws.length * 0.1)] ?? Infinity;
  const incomes = state.citizens.map((c) => c.income).sort((a, b) => a - b);
  const incomeCut = incomes[Math.floor(incomes.length * 0.3)] ?? 0;
  let score = 0;
  for (const c of state.citizens) {
    const f = p.feel({ ...c, zone: world.lots[c.lot]?.zone }, { rich: c.wealth >= richCut, bottom30: c.income <= incomeCut }, k);
    score += f > 1 ? 1 : f < -1.5 ? 0 : 0.5; // 살짝 아쉬운 정도는 중립
  }
  // 💸 돈이 많이 드는 정책일수록, 나라 빚이 많을수록 "세금 낭비" 반대
  const debtRatio = (state.live ?? state.history[state.history.length - 1]).debtRatio;
  const cost = estimateCost(state, id, params) ?? 0;
  const waste = cost * 4 * (1 + Math.max(0, debtRatio - 0.6) * 2);
  return clamp(score / Math.max(1, state.citizens.length) - waste, 0.02, 0.98);
}

// 🗳️ 예상 찬성 의석 (운 요소 빼고)
export function expectedYes(state, id, params) {
  const p = POLICY_MAP[id];
  const approval = (state.live ?? state.history[state.history.length - 1]).approval;
  const support = policySupport(state, id, params);
  // 수치를 기본보다 너무 세게 잡으면 반대가 늘어남
  const main = p.params[0];
  const k = params[main.key] / main.default;
  const extreme = Math.max(0, Math.abs(k - 1) - 0.5) * 0.1;
  const share = 0.3 + 0.5 * approval + 0.4 * (support - 0.5) - extreme;
  return { yes: Math.round(SEATS * clamp(share, 0.05, 0.95)), support };
}

// 실제 표결 (같은 시드·같은 상황이면 같은 결과)
function holdVote(state, id, params) {
  const { yes: expected, support } = expectedYes(state, id, params);
  const rng = createRng((state.seed ^ 0x7075) + state.year * 977 + state.month * 31 + id.length * 7 + (state.voteSeq ?? 0) * 13);
  const yes = clamp(Math.round(expected + rng.gaussian() * 12), 0, SEATS);
  const result = yes >= PASS_LINE ? 'passed' : yes >= AMEND_LINE ? 'amended' : 'rejected';
  let finalParams = params;
  if (result === 'amended') {
    // 야당 요구: 대표 수치를 기본값 쪽으로 절반 낮춤 (기본값이면 더 약하게)
    const main = POLICY_MAP[id].params[0];
    const v = params[main.key];
    let next = v > main.default ? main.default + (v - main.default) * 0.5 : v - (main.default - main.min) * 0.25;
    next = Math.max(main.min, Math.round(next / main.step) * main.step);
    finalParams = { ...params, [main.key]: Number(next.toFixed(4)) };
  }
  return { id, yes, no: SEATS - yes, result, support, params: finalParams, asked: params };
}

function withVote(state, vote) {
  const seq = (state.voteSeq ?? 0) + 1;
  return { ...state, voteSeq: seq, lastVote: { ...vote, seq } };
}

// 손패에서 카드 내기 (수치 포함) → 국회 표결을 거침
export function playCard(state, id, params = defaultParams(id), { skipVote = false } = {}) {
  if (!canAct(state) || !state.hand.includes(id) || state.changesLeft <= 0 || state.activePolicies.includes(id)) return state;
  params = { ...defaultParams(id), ...params };
  if (!skipVote) {
    const vote = holdVote(state, id, params);
    if (vote.result === 'rejected') {
      // 부결: 변경 기회는 쓰고, 카드는 버려짐
      return withVote({ ...state, hand: state.hand.filter((h) => h !== id), changesLeft: state.changesLeft - 1, rejectedThisYear: [...(state.rejectedThisYear ?? []), id] }, vote);
    }
    params = vote.params;
    state = withVote(state, vote);
  }
  if (POLICY_MAP[id].project) return startProject(state, id, params);
  return {
    ...state,
    hand: state.hand.filter((h) => h !== id),
    activePolicies: [...state.activePolicies, id],
    policyParams: { ...state.policyParams, [id]: { ...params } },
    enactedThisYear: [...state.enactedThisYear, id],
    changesLeft: state.changesLeft - 1,
  };
}

// 🏗️ 개발 프로젝트 시작: 부지를 고르고 공사를 시작함. 카드는 쓰고 나면 사라짐
function startProject(state, id, params) {
  const world = worldOf(state);
  const r = params.radius;
  let site = null;
  let cityId = null;
  if (id === 'newTown') {
    site = findNewTownSite(world, state.projects, r);
  } else {
    // 가장 가난한 사람이 몰려 있는 도시 동네를 찾음
    const busy = state.projects.filter((p) => !p.done);
    let bestScore = -1;
    const poorLots = state.citizens.filter((c) => c.lot >= 0 && world.lots[c.lot].zone === 'city' && housingTier(c.wealth) <= 1).map((c) => world.lots[c.lot]);
    for (const center of poorLots) {
      if (busy.some((p) => Math.hypot(p.x - center.x, p.z - center.z) < p.r + r)) continue;
      const score = poorLots.filter((l) => Math.hypot(l.x - center.x, l.z - center.z) <= r).length;
      if (score > bestScore) {
        bestScore = score;
        site = { x: center.x, z: center.z };
        cityId = center.cityId;
      }
    }
  }
  if (!site) return pushNews(state, '⚠️', `${POLICY_MAP[id].name}: 공사할 부지를 찾지 못했어요. 카드는 그대로 남아 있어요.`);

  const months = PROJECT_MONTHS[id];
  const scale = id === 'newTown' ? 0.03 * (r / 9) ** 2 : 0.012 * (r / 5) ** 2 * (1 + params.publicRatio / 100);
  const project = {
    uid: `${id}-${state.year}-${state.month}-${state.projects.length}`,
    type: id,
    x: site.x,
    z: site.z,
    r,
    cityId,
    green: params.green ?? 0,
    publicRatio: params.publicRatio ?? 0,
    months,
    elapsed: 0,
    totalCost: scale, // GDP 대비, 공사 기간 동안 나눠서 냄
    done: false,
    displaced: [],
  };
  let next = {
    ...state,
    hand: state.hand.filter((h) => h !== id),
    projects: [...state.projects, project],
    changesLeft: state.changesLeft - 1,
    enactedThisYear: [...state.enactedThisYear, `project:${project.uid}`],
  };

  // 재개발: 구역 안 주민은 다른 곳으로 이사 (철거민)
  if (id === 'redevelopment') {
    const newWorld = worldOf(next);
    const used = new Set(next.citizens.map((c) => c.lot));
    const rng = createRng(state.seed + state.year * 31 + state.month);
    const displaced = [];
    next.citizens = next.citizens.map((c) => {
      const lot = newWorld.lots[c.lot];
      if (!lot?.blocked) return c;
      used.delete(c.lot);
      let to = findFreeLot(newWorld, used, rng.chance(0.3) ? 'rural' : 'city', 0.15, rng);
      const crowded = to < 0;
      if (crowded) to = crowdLot(next.citizens, newWorld, rng);
      if (to < 0) return c;
      used.add(to);
      displaced.push(c.id);
      return { ...c, lot: to, crowded, mood: Math.max(0, c.mood - 15), displacedMonths: 12 };
    });
    next.projects = next.projects.map((p) => (p.uid === project.uid ? { ...p, displaced } : p));
    next = pushNews(next, '🏗️', `재개발 시작! ${displaced.length}명이 공사 기간 동안 다른 동네로 이사했어요.`);
  } else {
    next = pushNews(next, '🏗️', '신도시 공사 시작! 1년 6개월 뒤에 완공돼요.');
  }
  return next;
}

// 시행 중인 정책 폐지. 올해 낸 카드면 손패로 돌려받고 변경 횟수도 돌려받음 (실수 취소)
export function repealPolicy(state, id) {
  if (!canAct(state) || !state.activePolicies.includes(id)) return state;
  const params = { ...state.policyParams };
  delete params[id];
  if (state.enactedThisYear.includes(id)) {
    return {
      ...state,
      activePolicies: state.activePolicies.filter((p) => p !== id),
      policyParams: params,
      hand: [...state.hand, id],
      enactedThisYear: state.enactedThisYear.filter((p) => p !== id),
      changesLeft: state.changesLeft + 1,
    };
  }
  if (state.changesLeft <= 0) return state;
  return {
    ...state,
    activePolicies: state.activePolicies.filter((p) => p !== id),
    policyParams: params,
    repealedThisYear: [...state.repealedThisYear, id],
    changesLeft: state.changesLeft - 1,
  };
}

// 시행 중인 정책 수치 수정: 그 정책 카드가 손패에 떴을 때만 가능 (변경 1회 사용, 카드는 패에서 빠짐)
export function canEditParams(state, id) {
  return canAct(state) && state.activePolicies.includes(id) && state.hand.includes(id) && state.changesLeft > 0;
}

export function updatePolicyParams(state, id, params, { skipVote = false } = {}) {
  if (!canEditParams(state, id)) return state;
  if (!skipVote) {
    const vote = holdVote(state, id, params);
    if (vote.result === 'rejected') {
      return withVote({ ...state, hand: state.hand.filter((h) => h !== id), changesLeft: state.changesLeft - 1 }, vote);
    }
    params = vote.params;
    state = withVote(state, vote);
  }
  return {
    ...state,
    hand: state.hand.filter((h) => h !== id),
    policyParams: { ...state.policyParams, [id]: { ...params } },
    modifiedThisYear: [...state.modifiedThisYear, id],
    changesLeft: state.changesLeft - 1,
  };
}

// 손패 전부 바꾸기 (정책 변경과 따로, 1년에 REROLLS_PER_YEAR번)
export function rerollHand(state) {
  const left = state.rerollsLeft ?? REROLLS_PER_YEAR;
  if (!canAct(state) || left <= 0) return state;
  const next = { ...state, rerolls: state.rerolls + 1, rerollsLeft: left - 1 };
  next.hand = drawHand(next, state.hand);
  return next;
}

// 카드에 보여줄 예상 비용 (GDP 대비 %)
export function estimateCost(state, id, params) {
  const gdp = state.gdp;
  const pop = state.citizens.length;
  switch (id) {
    case 'basicIncome':
      return (params.amount * pop) / gdp;
    case 'targetedWelfare':
      return (params.amount * pop * (params.target / 100)) / gdp;
    case 'youthJobs':
    case 'retraining':
    case 'chipSupport':
    case 'regionalBalance':
    case 'supplyHousing':
    case 'renewable':
    case 'publicTransit':
    case 'recycling':
    case 'healthcare':
    case 'eduSupport':
    case 'smeSupport':
    case 'tourism':
    case 'startupSupport':
      return params.budget / 100;
    case 'childSupport':
      return (params.amount * pop * 0.25) / gdp;
    case 'pensionUp':
      return (params.amount * state.citizens.filter((c) => c.sector === 'retired').length) / gdp;
    case 'newTown':
      return 0.03 * (params.radius / 9) ** 2; // 공사 기간 전체 비용
    case 'redevelopment':
      return 0.012 * (params.radius / 5) ** 2 * (1 + params.publicRatio / 100);
    case 'publicHousing':
      return 0.01 * Math.pow(params.relief / 40, 1.2);
    case 'corpTaxCut':
      return 0.06 * (params.cut / 100);
    default:
      return null; // 세금 정책은 돈을 버는 쪽
  }
}

// ───────────────────────── ⏱️ 1달 진행 ─────────────────────────

export function advanceMonth(prev) {
  if (prev.status !== 'playing') return prev;

  const rng = createRng(prev.rngState);
  const L = levels(prev);
  const ev = scaleEvent(EVENT_MAP[prev.eventId].mods, eventIntensity(prev));
  const world = worldOf(prev);
  const citizens = prev.citizens.map((c) => ({ ...c }));
  const building = prev.projects.filter((p) => !p.done);
  const townsBuilding = building.filter((p) => p.type === 'newTown').length;
  const loanStrict = L.on('loanLimit') ? (70 - L.v('loanLimit', 'ltv')) / 30 : 0;
  const up = L.k('interestUp');
  const ys = { ...prev.yearStats };

  // 1) 산업별 성장 → K자형: 반도체는 쭉쭉, 자영업은 뒷걸음
  const sectorIndex = { ...prev.sectorIndex };
  const sectorGrowth = {};
  const corp = L.k('corpTaxCut');
  const rate = L.k('lowRate');
  for (const s of WORKING_SECTORS) {
    let g = SECTORS[s].growth + (ev.sectorGrowth?.[s] ?? 0);
    if (s === 'chip') g -= 0.0005 * L.v('progressiveTax', 'rate');
    g += (s === 'chip' ? 0.02 : 0.01) * corp;
    if (s === 'service' || s === 'gig') g += L.v('minWage', 'raise') / 100;
    g += (s === 'chip' ? 0.04 : s === 'office' ? 0.005 : 0) * L.s('chipSupport');
    if (s === 'factory' || s === 'service') g += 0.025 * L.s('regionalBalance');
    g += 0.008 * rate - 0.008 * up;
    if (s === 'factory') g -= 0.012 * L.k('carbonTax');
    if (s === 'chip') g -= 0.004 * L.k('carbonTax') + 0.006 * L.k('robotTax');
    if (s === 'factory' || s === 'chip') g += 0.004 * L.s('renewable');
    if (s === 'service') g += 0.02 * L.s('smeSupport') + 0.02 * L.s('tourism');
    if (s === 'gig') g += (L.v('gigProtection', 'raise') / 100) * 0.2 + 0.01 * L.s('tourism');
    if (s === 'chip') g += 0.01 * L.s('startupSupport');
    if (s === 'office') g += 0.005 * L.s('startupSupport');
    g -= 0.012 * L.k('fourDayWeek');
    if (s === 'factory') g += 0.01 * townsBuilding; // 신도시 공사 특수
    sectorGrowth[s] = g;
    sectorIndex[s] *= Math.pow(1 + g, MONTH);
  }

  // 2) 집값 = 수요와 공급: 도시 집터가 사람으로 꽉 찰수록 오르고, 남을수록 내림
  const occupancy = cityOccupancy(prev.citizens, world);
  let houseGrowth = 0.04 + 0.15 * (occupancy - 0.42) + (ev.houseGrowth ?? 0);
  houseGrowth += 0.25 * Math.max(0, occupancy - 0.9); // 🏚️ 과밀: 집이 모자라면 집값 폭등
  houseGrowth += 0.05 * rate - 0.035 * up;
  houseGrowth -= 0.0125 * L.v('wealthTax', 'rate');
  houseGrowth -= 0.02 * L.k('publicHousing');
  houseGrowth -= 0.025 * L.s('supplyHousing');
  houseGrowth -= 0.025 * loanStrict;
  houseGrowth -= 0.0005 * L.v('speculationTax', 'rate');
  houseGrowth = clamp(houseGrowth, -0.06, 0.2); // 한 해에 6% 넘게 폭락하거나 20% 넘게 폭등하진 않음
  if (L.on('rentCap')) houseGrowth += 0.005;
  houseGrowth += 0.01 * L.k('greenBelt');
  const houseIndex = Math.max(15000, prev.houseIndex * Math.pow(1 + houseGrowth, MONTH));

  // 3) 일자리 이동 (나이 들기, 해고, 자동화, 취업, 재교육, 세대교체)
  const recession = (ev.layoff ?? 0) > 0;
  const retrain = Math.min(1.4, L.s('retraining'));
  const inheritRate = L.on('inheritanceTax') ? L.v('inheritanceTax', 'rate') / 100 : 0.25;
  let inheritanceTaxRevenue = 0;
  for (const c of citizens) {
    c.age += MONTH;
    // 세대교체: 82세가 되면 자녀 세대(22세)로 바뀌고 재산을 상속받음 → 금수저/흙수저가 대물림됨
    if (c.age >= 82) {
      const inherited = Math.max(0, c.wealth);
      const tax = Math.max(0, inherited - 50000) * inheritRate;
      inheritanceTaxRevenue += tax;
      c.wealth = inherited - tax;
      c.age = 22;
      c.skill = Math.exp(rng.gaussian() * 0.25) * (inherited > 100000 ? 1.15 : 1) * (1 + 0.12 * L.s('eduSupport')); // 좋은 교육의 효과
      c.mood = 50;
      c.look = Math.floor(rng.next() * 1e6);
      c.sector = inherited > 200000 && rng.chance(0.5) ? 'office' : 'jobless';
      continue;
    }
    if (c.sector !== 'retired' && c.age >= 65) {
      c.sector = 'retired';
      continue;
    }
    if (c.sector === 'retired') continue;

    if (c.sector === 'jobless') {
      c.joblessMonths += 1;
      let findP = 0.3;
      if (c.age < 35) findP += 0.3 * Math.min(1.6, L.s('youthJobs')) + 0.05 * L.s('eduSupport') + 0.1 * L.s('startupSupport');
      findP += 0.08 * retrain + 0.06 * townsBuilding;
      if (recession) findP -= 0.08;
      if (rng.chance(monthly(findP))) {
        c.sector = rng.weighted([
          { value: 'service', weight: 0.35 },
          { value: 'gig', weight: 0.3 },
          { value: 'factory', weight: 0.2 },
          { value: 'office', weight: 0.15 + 0.2 * retrain + (c.age < 35 ? 0.1 * L.s('startupSupport') : 0) },
          { value: 'chip', weight: 0.01 + 0.05 * retrain + (c.age < 35 ? 0.05 * L.s('startupSupport') : 0) },
        ]);
        c.joblessMonths = 0;
      }
      continue;
    }

    if ((c.sector === 'office' || c.sector === 'factory') && rng.chance(monthly((ev.automation ?? 0) * (1 - 0.65 * Math.min(1, retrain)) * (1 - 0.5 * Math.min(1, L.k('robotTax')))))) {
      c.sector = 'jobless';
      c.joblessMonths = 0;
      ys.automated++;
      continue;
    }

    let layoffP = 0.022 + (ev.layoff ?? 0);
    if (c.sector === 'service' || c.sector === 'gig') layoffP += 0.025 * Math.pow(L.k('minWage'), 1.5);
    if (c.sector === 'service') layoffP -= 0.012 * L.s('smeSupport');
    if (c.sector === 'gig') layoffP += 0.01 * L.k('gigProtection');
    layoffP = Math.max(0.005, layoffP);
    if (rng.chance(monthly(layoffP))) {
      c.sector = 'jobless';
      c.joblessMonths = 0;
      continue;
    }

    if (retrain > 0) {
      if (['factory', 'gig', 'service'].includes(c.sector) && rng.chance(monthly(0.06 * retrain))) c.sector = 'office';
      else if (c.sector === 'office' && rng.chance(monthly(0.025 * retrain))) c.sector = 'chip';
    }
  }

  // 3.5) 인구 변화: 나라 살림·일자리·집값·복지가 좋으면 아이를 낳고 이민 오고, 나쁘면 떠남
  const lastSnap = prev.live ?? prev.history[prev.history.length - 1];
  let popGrowth = -0.006; // 저출생 기본값
  popGrowth += lastSnap.debtRatio < 0.6 ? 0.012 : lastSnap.debtRatio < 1 ? 0 : -0.02;
  popGrowth += lastSnap.unemployment < 0.08 ? 0.01 : lastSnap.unemployment > 0.15 ? -0.012 : 0;
  popGrowth += houseGrowth > 0.08 ? -0.012 : houseGrowth < 0.03 ? 0.006 : 0;
  popGrowth += lastSnap.approval > 0.55 ? 0.006 : lastSnap.approval < 0.3 ? -0.01 : 0;
  popGrowth += 0.01 * L.s('publicHousing') + 0.006 * L.s('youthJobs') + 0.006 * L.s('basicIncome') + 0.004 * L.s('targetedWelfare') + 0.004 * L.s('regionalBalance');
  popGrowth += 0.012 * L.s('childSupport') + 0.005 * L.s('healthcare') + 0.005 * L.s('supplyHousing');
  popGrowth += ((prev.env ?? 68) - 60) / 2000; // 깨끗한 나라에 사람이 모임
  // 🏚️ 집보다 사람이 많으면(과밀) 아이를 덜 낳고 떠나는 사람이 늘어남
  const openLots = world.lots.filter((l) => !l.blocked).length;
  const crowding = citizens.length / Math.max(1, openLots);
  popGrowth -= 0.08 * Math.max(0, crowding - 0.9);
  popGrowth = clamp(popGrowth, -0.08, 0.08);
  let popChange = Math.floor(citizens.length * popGrowth * MONTH + rng.next());
  popChange = clamp(popChange, MIN_POPULATION - citizens.length, MAX_POPULATION - citizens.length);
  let nextId = prev.nextId;
  if (popChange < 0) {
    // 가장 불만이 큰 청장년층부터 다른 나라로 떠남
    const candidates = citizens.filter((c) => c.age < 60).sort((a, b) => a.mood - b.mood);
    const leaving = new Set(candidates.slice(0, -popChange).map((c) => c.id));
    for (let k = citizens.length - 1; k >= 0; k--) if (leaving.has(citizens[k].id)) citizens.splice(k, 1);
    ys.leavers += leaving.size;
  } else if (popChange > 0) {
    const used = new Set(citizens.map((c) => c.lot));
    const parents = citizens.filter((c) => c.age >= 45 && c.wealth > 0);
    for (let k = 0; k < popChange; k++) {
      const sector = rng.chance(0.4)
        ? 'jobless'
        : rng.weighted([
            { value: 'service', weight: 0.3 },
            { value: 'gig', weight: 0.25 },
            { value: 'factory', weight: 0.2 },
            { value: 'office', weight: 0.2 },
            { value: 'chip', weight: 0.05 },
          ]);
      const zone = rng.chance(RURAL_CHANCE[sector] + 0.12 * Math.min(1.4, L.s('regionalBalance'))) ? 'rural' : 'city';
      // 60%는 이 나라에서 자란 자녀 세대(부모 재산 일부를 받음 = 부모 찬스), 40%는 이민자
      let wealth = 1500 * Math.exp(rng.gaussian() * 0.7);
      if (parents.length && rng.chance(0.7)) {
        const parent = parents[Math.floor(rng.next() * parents.length)];
        const gift = parent.wealth * 0.2;
        parent.wealth -= gift;
        wealth += gift;
      }
      let lot = findFreeLot(world, used, zone, clamp(Math.log10(Math.max(wealth, 100)) / 6, 0, 1), rng);
      // 빈 집이 없으면 이미 사람이 사는 집에 끼어 삶 (과밀)
      const crowded = lot < 0;
      if (crowded) lot = crowdLot(citizens, world, rng);
      if (lot < 0) break;
      used.add(lot);
      citizens.push(newCitizen(nextId++, { age: rng.range(22, 34), sector, skill: Math.exp(rng.gaussian() * 0.25) * (1 + 0.12 * L.s('eduSupport')), wealth, mood: 55, lot, crowded, isNew: true, look: Math.floor(rng.next() * 1e6) }));
      ys.newcomers++;
    }
  }

  // 3.6) 과밀 시민은 빈 집이 생기면 바로 이사감 (신도시·재개발이 해결책)
  if (citizens.some((c) => c.crowded)) {
    const used = new Set(citizens.filter((c) => !c.crowded).map((c) => c.lot));
    for (const c of citizens) {
      if (!c.crowded) continue;
      const to = findFreeLot(world, used, 'city', 0.2, rng);
      if (to < 0) break;
      used.add(to);
      c.lot = to;
      c.crowded = false;
    }
  }

  // 4) 소득·세금·복지 (1년 기준 금액)
  const fiscal = computeIncomes(citizens, sectorIndex, L, houseIndex);

  // 5) 자산 변화 (저축 + 투자수익 + 집값 - 세금 - 재난) 의 1/12
  const stockBoom = ev.stockBoom ?? 0;
  const wealthTaxRate = L.v('wealthTax', 'rate') / 100;
  const wealthTaxLine = L.v('wealthTax', 'threshold') * 10000;
  const relief = L.v('publicHousing', 'relief') / 100;
  let wealthTaxRevenue = 0;
  let financialTaxRevenue = 0;
  let disasterVictims = 0;
  const envDamage = 1 + Math.max(0, 60 - (prev.env ?? 68)) / 80; // 환경이 나쁘면 재난 피해가 커짐
  for (const c of citizens) {
    const w = c.wealth;
    let gain = c.saving;

    if (w > 0) {
      const housePart = c.ownsHome ? Math.min(w, prev.houseIndex) : 0;
      const fin = w - housePart;
      gain += housePart * houseGrowth;
      // 돈이 많을수록 투자수익률이 높음 → "부익부"의 핵심 원리
      const richness = clamp((Math.log10(Math.max(fin, 1)) - 4) / 2.3, 0, 1);
      const richPart = (0.045 + stockBoom + 0.015 * rate + 0.01 * corp) * richness * fin;
      const finTax = Math.max(0, richPart) * (L.v('financialTax', 'rate') / 100) * 0.6;
      financialTaxRevenue += finTax;
      gain += fin * (0.015 + 0.005 * up) + richPart - finTax;
    } else {
      // 빚은 이자가 붙음 → "빈익빈"
      gain += w * Math.max(0.03, 0.07 - 0.02 * rate + 0.02 * up);
    }

    if (wealthTaxRate > 0 && w > wealthTaxLine) {
      const t = (w - wealthTaxLine) * wealthTaxRate;
      wealthTaxRevenue += t;
      gain -= t;
    }
    if (ev.disaster && (!c.ownsHome || w < 30000)) {
      gain -= ev.disaster * (1 - relief) * envDamage;
      disasterVictims++;
    }

    let next = w + gain * MONTH;
    if (ev.fraud && !c.ownsHome && w > 3000 && w < 40000 && rng.chance(monthly(ev.fraud * 2.5))) {
      next -= w * 0.6;
      ys.fraudVictims++;
    }
    c.wealth = next;

    // 내 집 마련 / 집 잃기
    if (!c.ownsHome && c.wealth >= houseIndex * (0.4 + 0.25 * loanStrict)) c.ownsHome = true;
    else if (c.ownsHome && c.wealth < houseIndex * 0.12) c.ownsHome = false;
  }
  ys.disasterVictims = Math.max(ys.disasterVictims, disasterVictims);

  // 6) 나라 살림 (1년 기준으로 계산하고 1/12만 반영)
  const gdp = calcGdp(citizens);
  const corpTax = gdp * 0.06 * (1 - L.v('corpTaxCut', 'cut') / 100);
  const greenTax = gdp * (0.003 * L.k('carbonTax') + 0.002 * L.k('robotTax') + 0.0015 * L.k('speculationTax'));
  const revenue = fiscal.incomeTax + fiscal.vat + wealthTaxRevenue + financialTaxRevenue + corpTax + greenTax + inheritanceTaxRevenue / MONTH;
  let programCost = 0;
  for (const id of BUDGET_POLICIES) programCost += (L.v(id, 'budget') / 100) * gdp;
  for (const p of building) programCost += ((p.totalCost * gdp) / p.months) * 12; // 공사비 (연 환산)
  if (L.on('publicHousing')) programCost += 0.01 * Math.pow(L.k('publicHousing'), 1.2) * gdp;
  const interest = prev.debt * 0.03;
  const spending = gdp * BASE_GOV_SPENDING + fiscal.transfers + programCost + interest;
  const deficit = spending - revenue;
  const debt = Math.max(0, prev.debt + deficit * MONTH); // 흑자는 빚을 갚는 데 씀
  const debtRatio = debt / gdp;
  ys.deficit += deficit * MONTH;
  ys.revenue += revenue * MONTH;
  ys.spending += spending * MONTH;

  // 7) 민심 (지지율): 1년 전보다 살림이 나아졌는지 + 정책에 대한 느낌
  const wealths = citizens.map((c) => c.wealth);
  const richCut = [...wealths].sort((a, b) => b - a)[Math.floor(citizens.length * 0.1)];
  const incomeCut = [...citizens.map((c) => c.income)].sort((a, b) => a - b)[Math.floor(citizens.length * 0.3)];
  const debtAnxiety = debtRatio > 0.7 ? -(debtRatio - 0.7) * 70 : 0;

  // 🌳 환경 청결도: 공장·반도체·사람·관광·공사가 오염시키고, 환경 정책이 깨끗하게 함
  const n = citizens.length;
  const share = (sec) => citizens.filter((c) => c.sector === sec).length / n;
  let pollution = 25 * (share('factory') / 0.18) * (1 + Math.max(0, sectorIndex.factory - 1)) + 10 * (share('chip') / 0.08) + 12 * (n / 500);
  pollution += 4 * L.s('tourism') + 5 * townsBuilding + 2 * rate;
  pollution += 3 * prev.projects.filter((p) => p.type === 'newTown' && p.done).reduce((sum, p) => sum + (1 - p.green / 100), 0);
  const cleanup = 12 * L.k('carbonTax') + 12 * L.s('renewable') + 8 * L.s('publicTransit') + 6 * L.s('recycling') + 6 * L.k('greenBelt') + 3 * L.k('fourDayWeek');
  const envTarget = clamp(115 - pollution + cleanup, 3, 100);
  const env = clamp((prev.env ?? 68) + (envTarget - (prev.env ?? 68)) * 0.06, 0, 100);
  const envFeel = (env - 60) * 0.2;

  for (const c of citizens) {
    if (!c.netHist) c.netHist = Array(12).fill(c.net);
    const yearAgo = c.netHist[0];
    c.netHist = [...c.netHist.slice(1), c.net];
    const zone = world.lots[c.lot]?.zone;
    const ctx = { rich: c.wealth >= richCut, bottom30: c.income <= incomeCut };
    const growth = clamp((c.net - yearAgo) / Math.max(Math.abs(yearAgo), 1500), -0.5, 0.5);
    let feel = 0;
    for (const id of L.active) feel += POLICY_MAP[id].feel({ ...c, zone }, ctx, L.k(id));
    let target = 48 + 120 * growth + feel + debtAnxiety + envFeel;
    if (c.crowded) target -= 14; // 단칸방에 여러 명이 끼어 삶
    if (c.displacedMonths > 0) {
      target -= 15;
      c.displacedMonths -= 1;
    }
    if (c.sector === 'jobless') target -= 12;
    if (c.sector === 'jobless' && c.joblessMonths < 12) target -= 10;
    if (c.wealth < 0) target -= 10;
    c.mood = clamp(c.mood + (target - c.mood) * MOOD_RATE, 0, 100);
  }

  let next = {
    ...prev,
    rngState: rng.state,
    nextId,
    month: prev.month + 1,
    citizens,
    sectorIndex,
    houseIndex,
    debt,
    gdp,
    yearStats: ys,
    sectorGrowth,
    houseGrowth,
    env,
    envTarget,
  };
  next = progressProjects(next, rng);
  const lastYearSnap = prev.history[prev.history.length - 1];
  next.live = snapshot(next, { gdpGrowth: gdp / lastYearSnap.gdp - 1, perCapitaGrowth: gdp / citizens.length / perCapita(lastYearSnap) - 1 });

  // 🏆 실시간 국정 점수: 매달 "지금 나라 상태"만큼 점수가 쌓임 (잘할수록 빨리, 끝없이 오름)
  const rating = liveRating(next.live);
  next.scoreGain = Math.round((rating * rating) / 100);
  next.score = (prev.score ?? 0) + next.scoreGain;
  next.rating = rating;

  if (next.month >= 12) next = endYear(next, prev);
  return next;
}

// 1년 진행 (테스트·호환용): 12달 돌리기
export function advanceYear(state) {
  let s = state;
  const y = s.year;
  while (s.status === 'playing' && s.year === y) s = advanceMonth(s);
  return s;
}

// 한 해 마무리: 결과 보고서, 게임 오버 체크, 다음 해 사건·손패
function endYear(next, prev) {
  const before = next.history[next.history.length - 1];
  const ys = next.yearStats;
  const state = { ...next, year: next.year + 1, month: 0 };
  const snap = snapshot(state, {
    gdpGrowth: state.gdp / before.gdp - 1,
    perCapitaGrowth: state.gdp / state.citizens.length / perCapita(before) - 1,
    deficit: ys.deficit,
    revenue: ys.revenue,
    spending: ys.spending,
  });
  state.history = [...next.history, snap];
  state.live = snap;

  state.lowApprovalYears = snap.approval < 0.2 ? next.lowApprovalYears + 1 : 0;
  if (snap.debtRatio > 1.5) state.status = 'bankrupt';
  else if (state.lowApprovalYears >= 2) state.status = 'impeached';
  else if (state.totalYears && state.year >= state.totalYears) state.status = 'won';

  state.lastReport = {
    year: START_YEAR + next.year,
    eventId: next.eventId,
    policies: [...next.activePolicies],
    policyParams: { ...next.policyParams },
    enacted: (next.enactedThisYear ?? []).filter((x) => !String(x).startsWith('project:')),
    repealed: [...(next.repealedThisYear ?? [])],
    rejected: [...(next.rejectedThisYear ?? [])],
    projectsStarted: (next.enactedThisYear ?? []).filter((x) => String(x).startsWith('project:')).length,
    crowded: next.live?.crowded ?? 0,
    ...ys,
    sectorGrowth: next.sectorGrowth,
    houseGrowth: next.houseGrowth,
    before,
    after: snap,
  };

  state.eventId = state.status === 'playing' ? eventFor(state.seed, state.year) : 'calm';
  state.yearStats = emptyYearStats();
  state.changesLeft = CHANGES_PER_YEAR;
  state.enactedThisYear = [];
  state.repealedThisYear = [];
  state.modifiedThisYear = [];
  state.rerolls = 0;
  state.rerollsLeft = REROLLS_PER_YEAR;
  state.rejectedThisYear = [];
  state.hand = state.status === 'playing' ? drawHand(state) : [];
  state.citizens = state.citizens.map((c) => (c.isNew ? { ...c, isNew: false } : c));
  if (state.status !== 'playing') return state;
  const ev = EVENT_MAP[state.eventId];
  let out = pushNews(state, ev.emoji, `${START_YEAR + state.year}년 올해의 상황: ${ev.title}`);
  if (snap.env < 40 && before.env >= 40) out = pushNews(out, '😷', '환경 청결도가 40 아래로 떨어졌어요! 국민 건강과 기분이 나빠져요.');
  const milestone = Math.floor(snap.population / 100) * 100;
  if (milestone > Math.floor(before.population / 100) * 100) out = pushNews(out, '👶', `인구 ${milestone}명 돌파!`);
  return out;
}

// ♾️ 무한 모드: 10년이 지나면 나쁜 사건이 해마다 5%씩 세짐 (최대 2배)
export function eventIntensity(state) {
  if (state.totalYears || state.year < 10) return 1;
  return Math.min(2, 1 + (state.year - 9) * 0.05);
}

// 사건의 나쁜 효과만 강도만큼 키움
function scaleEvent(mods, k) {
  if (k === 1) return mods;
  const out = { ...mods };
  if (mods.sectorGrowth) out.sectorGrowth = Object.fromEntries(Object.entries(mods.sectorGrowth).map(([s, g]) => [s, g < 0 ? g * k : g]));
  for (const key of ['layoff', 'automation', 'disaster', 'fraud']) if (mods[key]) out[key] = mods[key] * k;
  if (mods.houseGrowth > 0) out.houseGrowth = mods.houseGrowth * k;
  if (mods.stockBoom > 0) out.stockBoom = mods.stockBoom * k; // 부자만 더 버는 것도 나쁜 효과
  return out;
}

// 무한 모드에서 "여기까지 하고 은퇴" → 최종 평가
export function retireGame(state) {
  if (state.status !== 'playing') return state;
  return { ...state, status: 'retired' };
}

// 공사 진행 + 완공 처리
function progressProjects(state, rng) {
  if (!state.projects.some((p) => !p.done)) return state;
  let next = state;
  let doneCount = state.doneCount ?? 0;
  const projects = state.projects.map((p) => {
    if (p.done) return p;
    const elapsed = p.elapsed + 1;
    if (elapsed < p.months) return { ...p, elapsed };
    return { ...p, elapsed, done: true, doneSeq: doneCount++ };
  });
  const finished = projects.filter((p, i) => p.done && !state.projects[i].done);
  next = { ...next, projects, doneCount };
  for (const p of finished) {
    if (p.type === 'newTown') {
      const w = worldOf(next);
      next = pushNews(next, '🌆', `${w.cities[w.cities.length - 1]?.name ?? '신도시'} 완공! 새 집터 ${w.lots.filter((l) => l.cityId === w.cities.length - 1).length}곳이 생겼어요.`);
    } else {
      // 공공임대 비율만큼 철거민이 새 동네로 돌아옴
      const w = worldOf(next);
      const used = new Set(next.citizens.map((c) => c.lot));
      const area = w.lots.map((l, i) => ({ l, i })).filter(({ l, i }) => l.redeveloped && !used.has(i) && Math.hypot(l.x - p.x, l.z - p.z) <= p.r + 1);
      const back = new Set(p.displaced.slice(0, Math.round(p.displaced.length * (p.publicRatio / 100))));
      let k = 0;
      next = {
        ...next,
        citizens: next.citizens.map((c) => {
          if (!back.has(c.id) || k >= area.length) return c;
          const to = area[k++].i;
          return { ...c, lot: to, mood: Math.min(100, c.mood + 10), displacedMonths: 0 };
        }),
      };
      next = pushNews(next, '🏙️', `재개발 완공! 새 집터가 생겼고, 철거민 ${k}명이 공공임대로 돌아왔어요.`);
    }
  }
  return next;
}

// 과밀: 이미 사람이 사는 집 중 하나에 끼어 살기 (주로 싼 동네)
function crowdLot(citizens, world, rng) {
  const homes = citizens.filter((c) => c.lot >= 0 && !c.crowded && !world.lots[c.lot]?.blocked && world.lots[c.lot]?.zone === 'city');
  if (homes.length === 0) return -1;
  homes.sort((a, b) => world.lots[a.lot].desirability - world.lots[b.lot].desirability);
  return homes[Math.floor(Math.pow(rng.next(), 2) * homes.length)].lot;
}

// 도시 집터가 얼마나 찼는지 (집값 수요·공급 계산용). 과밀이면 1을 넘음
function cityOccupancy(citizens, world) {
  let cityLots = 0;
  for (const l of world.lots) if (l.zone === 'city' && !l.blocked) cityLots++;
  let cityPeople = 0;
  for (const c of citizens) if (world.lots[c.lot]?.zone === 'city') cityPeople++;
  return cityPeople / Math.max(1, cityLots);
}

const BUDGET_POLICIES = ['youthJobs', 'retraining', 'chipSupport', 'regionalBalance', 'supplyHousing', 'renewable', 'publicTransit', 'recycling', 'healthcare', 'eduSupport', 'smeSupport', 'tourism', 'startupSupport'];

// ───────────────────────── 내부 계산 ─────────────────────────

function computeIncomes(citizens, sectorIndex, L, houseIndex) {
  let incomeTax = 0;
  let vat = 0;
  let transfers = 0;

  for (const c of citizens) {
    if (c.sector === 'retired') c.income = BASE_PENSION;
    else if (c.sector === 'jobless') c.income = 0;
    else c.income = SECTORS[c.sector].baseIncome * c.skill * sectorIndex[c.sector];
  }

  const targetShare = L.on('targetedWelfare') ? L.v('targetedWelfare', 'target') / 100 : 0;
  const sortedIncome = citizens.map((c) => c.income).sort((a, b) => a - b);
  const incomeCut = targetShare ? sortedIncome[Math.min(sortedIncome.length - 1, Math.floor(citizens.length * targetShare))] : -Infinity;
  const extraTop = L.v('progressiveTax', 'rate') / 100;
  const basic = L.v('basicIncome', 'amount');
  const targeted = L.v('targetedWelfare', 'amount');
  const relief = L.v('publicHousing', 'relief') / 100;
  const pensionUp = L.v('pensionUp', 'amount');
  const child = L.v('childSupport', 'amount');
  const rentCut = L.on('rentCap') ? ((10 - L.v('rentCap', 'cap')) / 10) * 0.3 : 0;

  for (const c of citizens) {
    const tax = c.sector === 'retired' ? 0 : progressiveTax(c.income, extraTop);
    let benefit = c.sector === 'jobless' ? BASE_JOBLESS_SUPPORT : 0;
    benefit += basic;
    if (targeted && c.income <= incomeCut) benefit += targeted;
    if (c.sector === 'retired') benefit += pensionUp;
    if (child && c.age >= 25 && c.age < 42 && c.look % 5 < 2) benefit += child; // 아이 키우는 집 (약 40%)

    // 소득이 낮을수록 더 싸고 좁은 집에 삶 (반지하·고시원)
    const rent = c.ownsHome ? 0 : houseIndex * 0.035 * clamp(c.income / 6000, 0.3, 1) * (1 - relief) * (1 - rentCut);
    c.disposable = c.income - tax + benefit;
    c.net = c.disposable - rent;
    const consumption = Math.min(Math.max(c.net, 0), LIVING_COST) + 0.55 * Math.max(0, c.net - LIVING_COST);
    // 최소 생활비는 빚을 내서라도 씀
    const spent = Math.max(consumption, LIVING_COST * 0.85);
    c.saving = c.net - spent;
    c.rent = rent;

    incomeTax += tax;
    vat += spent * 0.08;
    transfers += benefit + (c.sector === 'retired' ? BASE_PENSION : 0);
  }
  return { incomeTax, vat, transfers };
}

// 대한민국 소득세 구간을 단순화한 것. extraTop: 고소득 구간 추가 세율
function progressiveTax(income, extraTop) {
  const brackets = [
    [1400, 0.06],
    [5000, 0.15],
    [8800, 0.24],
    [15000, 0.35 + extraTop],
    [Infinity, 0.4 + extraTop],
  ];
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of brackets) {
    if (income <= lower) break;
    tax += (Math.min(income, upper) - lower) * rate;
    lower = upper;
  }
  // 각종 공제를 대충 반영해서 실효세율을 낮춤
  return tax * 0.6;
}

function calcGdp(citizens) {
  // 노동소득이 GDP의 60% 정도라고 가정
  const labor = citizens.reduce((s, c) => s + (c.sector === 'retired' ? 0 : c.income), 0);
  return labor / 0.6;
}

function clamp(x, lo, hi) {
  return Math.min(hi, Math.max(lo, x));
}

// 통계 요약 (그래프·상단 지표용)
function snapshot(state, extra) {
  const cs = state.citizens;
  const world = worldOf(state);
  const wealths = cs.map((c) => c.wealth);
  const nets = cs.map((c) => c.disposable);
  const labor = cs.filter((c) => c.sector !== 'retired');
  const jobless = labor.filter((c) => c.sector === 'jobless').length;
  const sectorCounts = Object.fromEntries(Object.keys(SECTORS).map((s) => [s, 0]));
  cs.forEach((c) => sectorCounts[c.sector]++);
  const tierCounts = [0, 0, 0, 0, 0];
  cs.forEach((c) => tierCounts[housingTier(c.wealth)]++);

  return {
    year: START_YEAR + state.year - 1, // 0번째 = 취임 직전 상태
    population: cs.length,
    ruralShare: cs.filter((c) => c.lot >= 0 && world.lots[c.lot].zone === 'rural').length / cs.length,
    wealthGini: gini(wealths),
    incomeGini: gini(nets),
    top10: topShare(wealths, 0.1),
    bottom50: bottomShare(wealths, 0.5),
    medianWealth: median(wealths),
    medianIncome: median(nets),
    inDebt: cs.filter((c) => c.wealth < 0).length / cs.length,
    unemployment: jobless / Math.max(1, labor.length),
    homeOwnership: cs.filter((c) => c.ownsHome).length / cs.length,
    gdp: state.gdp,
    debtRatio: state.debt / state.gdp,
    houseIndex: state.houseIndex,
    approval: cs.reduce((s, c) => s + c.mood, 0) / cs.length / 100,
    wealthDeciles: deciles(wealths),
    sectorCounts,
    tierCounts,
    policies: [...state.activePolicies],
    env: state.env ?? 68,
    occupancy: cityOccupancy(cs, world),
    crowded: cs.filter((c) => c.crowded).length,
    housingCapacity: world.lots.filter((l) => !l.blocked).length,
    gdpPerCapita: state.gdp / Math.max(1, cs.length),
    ...extra,
  };
}

// ───────────────────────── 최종 평가 ─────────────────────────

// 지금 이 순간의 나라 상태 (0~100). 최종 평가와 같은 기준이지만 "변화"가 아니라 "지금 수준"을 봄
export function liveRating(snap) {
  const giniPts = clamp((0.78 - snap.wealthGini) * 350, 0, 100);
  const approvalPts = clamp(snap.approval * 140, 0, 100);
  const debtPts = clamp(100 - Math.max(0, snap.debtRatio - 0.5) * 120, 0, 100);
  const growthPts = clamp(50 + ((snap.perCapitaGrowth ?? 0.02) - 0.02) * 1000, 0, 100);
  const envPts = clamp((snap.env ?? 60) * 1.15, 0, 100);
  return giniPts * 0.4 + approvalPts * 0.2 + debtPts * 0.15 + growthPts * 0.1 + envPts * 0.15;
}

// 1인당 GDP (예전 기록에는 값이 없어서 계산)
export function perCapita(snap) {
  return snap.gdpPerCapita ?? snap.gdp / (snap.population ?? START_POPULATION);
}

// 최종 평가
// - 경제 성장은 1인당 GDP 기준 (인구가 늘어서 커진 건 빼고)
// - ♾️ 무한 모드는 "최근 10년" 기준 + 격차는 지금 지니가 얼마나 낮은지도 반영
export function finalScore(state) {
  const h = state.history;
  const infinite = !state.totalYears;
  const span = infinite ? Math.min(10, h.length - 1) : h.length - 1;
  const origin = h[0];
  const first = h[h.length - 1 - span] ?? origin;
  const last = h[h.length - 1];
  const years = Math.max(1, span);
  const avgGrowth = Math.pow(perCapita(last) / perCapita(first), 1 / years) - 1;

  const changePts = clamp(50 + (first.wealthGini - last.wealthGini) * 600, 0, 100);
  const levelPts = clamp((0.78 - last.wealthGini) * 350, 0, 100);
  const giniPts = infinite ? (changePts + levelPts) / 2 : changePts;
  const approvalPts = clamp(last.approval * 100 * 1.4, 0, 100);
  const debtPts = clamp(100 - Math.max(0, last.debtRatio - 0.5) * 120, 0, 100);
  const growthPts = clamp(50 + (avgGrowth - 0.02) * 1000, 0, 100);
  const envPts = clamp((last.env ?? 60) * 1.15, 0, 100);

  let total = giniPts * 0.4 + approvalPts * 0.2 + debtPts * 0.15 + growthPts * 0.1 + envPts * 0.15;
  if (state.status === 'impeached' || state.status === 'bankrupt') total = Math.min(total, 30);

  const grade = total >= 80 ? 'S' : total >= 68 ? 'A' : total >= 55 ? 'B' : total >= 40 ? 'C' : 'F';
  return { total: Math.round(total), grade, giniPts, approvalPts, debtPts, growthPts, envPts, avgGrowth, first, last, origin, infinite, span };
}
