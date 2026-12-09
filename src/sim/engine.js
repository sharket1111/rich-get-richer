// 경제 시뮬레이션 엔진
// 화면(React)과 완전히 분리된 순수 함수들이라서 node로 단독 테스트도 가능함 (scripts/sim-test.js)
// 금액 단위: 만원, 1틱 = 1달 (12틱 = 1년). 비율은 모두 "1년 기준"으로 적고 매달 1/12씩 적용함

import { createRng } from './random.js';
import { SECTORS, WORKING_SECTORS, GAME_YEARS, START_YEAR, CHANGES_PER_YEAR, START_POPULATION, MAX_POPULATION, MIN_POPULATION, HAND_SIZE, housingTier } from './sectors.js';
import { getWorld, hashSeed } from './world.js';
import { POLICIES, POLICY_MAP, defaultParams } from './policies.js';
import { EVENT_MAP, pickEvent } from './events.js';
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
export function createGame(seedInput = '') {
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

  // 10년 동안의 사건은 시드로 미리 정해둠 → 같은 시드면 정책을 다르게 해도 같은 사건이 옴
  const eventRng = createRng(seed ^ 0xe7e7);
  const eventPlan = Array.from({ length: GAME_YEARS }, (_, y) => pickEvent(eventRng, y));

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
    changesLeft: CHANGES_PER_YEAR,
    enactedThisYear: [],
    repealedThisYear: [],
    modifiedThisYear: [],
    eventPlan,
    eventId: eventPlan[0],
    lowApprovalYears: 0,
    status: 'playing', // playing | won | impeached | bankrupt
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
    if (!used.has(i) && l.zone === zone) free.push(i);
  });
  if (free.length === 0) {
    world.lots.forEach((l, i) => {
      if (!used.has(i)) free.push(i);
    });
  }
  if (free.length === 0) return -1;
  free.sort((a, b) => world.lots[a].desirability - world.lots[b].desirability);
  const pos = Math.floor(Math.min(0.999, Math.max(0, tier + rng.gaussian() * 0.1)) * free.length);
  return free[pos];
}

// ───────────────────────── 🃏 카드 ─────────────────────────

// 덱(시행 중이 아닌 정책)에서 HAND_SIZE장 뽑기. 시드 + 연도 + 다시뽑기 횟수로 정해짐
function drawHand(state, exclude = []) {
  const rng = createRng((state.seed ^ (state.year * 7919 + 101)) + state.rerolls * 104729);
  const active = new Set(state.activePolicies);
  const skip = new Set([...exclude, ...(state.repealedThisYear ?? [])]);
  let deck = POLICIES.map((p) => p.id).filter((id) => !active.has(id) && !skip.has(id));
  if (deck.length < HAND_SIZE) deck = POLICIES.map((p) => p.id).filter((id) => !active.has(id));
  const hand = [];
  while (hand.length < HAND_SIZE && deck.length) {
    const i = Math.floor(rng.next() * deck.length);
    hand.push(deck.splice(i, 1)[0]);
  }
  return hand;
}

const canAct = (state) => state.status === 'playing';

// 손패에서 카드 내기 (수치 포함)
export function playCard(state, id, params = defaultParams(id)) {
  if (!canAct(state) || !state.hand.includes(id) || state.changesLeft <= 0) return state;
  return {
    ...state,
    hand: state.hand.filter((h) => h !== id),
    activePolicies: [...state.activePolicies, id],
    policyParams: { ...state.policyParams, [id]: { ...params } },
    enactedThisYear: [...state.enactedThisYear, id],
    changesLeft: state.changesLeft - 1,
  };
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

// 시행 중인 정책 수치 수정. 올해 낸 카드거나 올해 이미 한 번 수정한 카드면 공짜
export function updatePolicyParams(state, id, params) {
  if (!canAct(state) || !state.activePolicies.includes(id)) return state;
  const free = state.enactedThisYear.includes(id) || state.modifiedThisYear.includes(id);
  if (!free && state.changesLeft <= 0) return state;
  return {
    ...state,
    policyParams: { ...state.policyParams, [id]: { ...params } },
    modifiedThisYear: free ? state.modifiedThisYear : [...state.modifiedThisYear, id],
    changesLeft: free ? state.changesLeft : state.changesLeft - 1,
  };
}

export function editCost(state, id) {
  return state.enactedThisYear.includes(id) || state.modifiedThisYear.includes(id) ? 0 : 1;
}

// 손패 전부 바꾸기 (변경 1회 사용)
export function rerollHand(state) {
  if (!canAct(state) || state.changesLeft <= 0) return state;
  const next = { ...state, rerolls: state.rerolls + 1, changesLeft: state.changesLeft - 1 };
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
      return params.budget / 100;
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
  const ev = EVENT_MAP[prev.eventId].mods;
  const world = getWorld(prev.seed);
  const citizens = prev.citizens.map((c) => ({ ...c }));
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
    g += 0.008 * rate;
    sectorGrowth[s] = g;
    sectorIndex[s] *= Math.pow(1 + g, MONTH);
  }

  // 2) 집값
  let houseGrowth = 0.04 + (ev.houseGrowth ?? 0);
  houseGrowth += 0.05 * rate;
  houseGrowth -= 0.0125 * L.v('wealthTax', 'rate');
  houseGrowth -= 0.02 * L.k('publicHousing');
  const houseIndex = prev.houseIndex * Math.pow(1 + houseGrowth, MONTH);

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
      c.skill = Math.exp(rng.gaussian() * 0.25) * (inherited > 100000 ? 1.15 : 1); // 좋은 교육의 효과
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
      if (c.age < 35) findP += 0.3 * Math.min(1.6, L.s('youthJobs'));
      findP += 0.08 * retrain;
      if (recession) findP -= 0.08;
      if (rng.chance(monthly(findP))) {
        c.sector = rng.weighted([
          { value: 'service', weight: 0.35 },
          { value: 'gig', weight: 0.3 },
          { value: 'factory', weight: 0.2 },
          { value: 'office', weight: 0.15 + 0.2 * retrain },
          { value: 'chip', weight: 0.01 + 0.05 * retrain },
        ]);
        c.joblessMonths = 0;
      }
      continue;
    }

    if ((c.sector === 'office' || c.sector === 'factory') && rng.chance(monthly((ev.automation ?? 0) * (1 - 0.65 * Math.min(1, retrain))))) {
      c.sector = 'jobless';
      c.joblessMonths = 0;
      ys.automated++;
      continue;
    }

    let layoffP = 0.022 + (ev.layoff ?? 0);
    if (c.sector === 'service' || c.sector === 'gig') layoffP += 0.025 * Math.pow(L.k('minWage'), 1.5);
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
  popGrowth = clamp(popGrowth, -0.06, 0.08);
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
      const parents = citizens.filter((c) => c.age >= 45 && c.wealth > 0);
      if (parents.length && rng.chance(0.6)) {
        const parent = parents[Math.floor(rng.next() * parents.length)];
        const gift = parent.wealth * 0.12;
        parent.wealth -= gift;
        wealth += gift;
      }
      const lot = findFreeLot(world, used, zone, clamp(Math.log10(Math.max(wealth, 100)) / 6, 0, 1), rng);
      if (lot < 0) break;
      used.add(lot);
      citizens.push(newCitizen(nextId++, { age: rng.range(22, 34), sector, skill: Math.exp(rng.gaussian() * 0.25), wealth, mood: 55, lot, isNew: true, look: Math.floor(rng.next() * 1e6) }));
      ys.newcomers++;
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
  let disasterVictims = 0;
  for (const c of citizens) {
    const w = c.wealth;
    let gain = c.saving;

    if (w > 0) {
      const housePart = c.ownsHome ? Math.min(w, prev.houseIndex) : 0;
      const fin = w - housePart;
      gain += housePart * houseGrowth;
      // 돈이 많을수록 투자수익률이 높음 → "부익부"의 핵심 원리
      const richness = clamp((Math.log10(Math.max(fin, 1)) - 4) / 2.3, 0, 1);
      const r = 0.015 + (0.045 + stockBoom + 0.015 * rate + 0.01 * corp) * richness;
      gain += fin * r;
    } else {
      // 빚은 이자가 붙음 → "빈익빈"
      gain += w * Math.max(0.03, 0.07 - 0.02 * rate);
    }

    if (wealthTaxRate > 0 && w > wealthTaxLine) {
      const t = (w - wealthTaxLine) * wealthTaxRate;
      wealthTaxRevenue += t;
      gain -= t;
    }
    if (ev.disaster && (!c.ownsHome || w < 30000)) {
      gain -= ev.disaster * (1 - relief);
      disasterVictims++;
    }

    let next = w + gain * MONTH;
    if (ev.fraud && !c.ownsHome && w > 3000 && w < 40000 && rng.chance(monthly(ev.fraud * 2.5))) {
      next -= w * 0.6;
      ys.fraudVictims++;
    }
    c.wealth = next;

    // 내 집 마련 / 집 잃기
    if (!c.ownsHome && c.wealth >= houseIndex * 0.4) c.ownsHome = true;
    else if (c.ownsHome && c.wealth < houseIndex * 0.12) c.ownsHome = false;
  }
  ys.disasterVictims = Math.max(ys.disasterVictims, disasterVictims);

  // 6) 나라 살림 (1년 기준으로 계산하고 1/12만 반영)
  const gdp = calcGdp(citizens);
  const corpTax = gdp * 0.06 * (1 - L.v('corpTaxCut', 'cut') / 100);
  const revenue = fiscal.incomeTax + fiscal.vat + wealthTaxRevenue + corpTax + inheritanceTaxRevenue / MONTH;
  let programCost = 0;
  for (const id of ['youthJobs', 'retraining', 'chipSupport', 'regionalBalance']) programCost += (L.v(id, 'budget') / 100) * gdp;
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
  for (const c of citizens) {
    if (!c.netHist) c.netHist = Array(12).fill(c.net);
    const yearAgo = c.netHist[0];
    c.netHist = [...c.netHist.slice(1), c.net];
    const zone = world.lots[c.lot]?.zone;
    const ctx = { rich: c.wealth >= richCut, bottom30: c.income <= incomeCut };
    const growth = clamp((c.net - yearAgo) / Math.max(Math.abs(yearAgo), 1500), -0.5, 0.5);
    let feel = 0;
    for (const id of L.active) feel += POLICY_MAP[id].feel({ ...c, zone }, ctx, L.k(id));
    let target = 48 + 120 * growth + feel + debtAnxiety;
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
  };
  next.live = snapshot(next, { gdpGrowth: gdp / prev.history[prev.history.length - 1].gdp - 1 });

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
  const snap = snapshot(state, { gdpGrowth: state.gdp / before.gdp - 1, deficit: ys.deficit, revenue: ys.revenue, spending: ys.spending });
  state.history = [...next.history, snap];
  state.live = snap;

  state.lowApprovalYears = snap.approval < 0.2 ? next.lowApprovalYears + 1 : 0;
  if (snap.debtRatio > 1.5) state.status = 'bankrupt';
  else if (state.lowApprovalYears >= 2) state.status = 'impeached';
  else if (state.year >= GAME_YEARS) state.status = 'won';

  state.lastReport = {
    year: START_YEAR + next.year,
    eventId: next.eventId,
    policies: [...next.activePolicies],
    policyParams: { ...next.policyParams },
    ...ys,
    sectorGrowth: next.sectorGrowth,
    houseGrowth: next.houseGrowth,
    before,
    after: snap,
  };

  state.eventId = state.status === 'playing' ? state.eventPlan[state.year] : 'calm';
  state.yearStats = emptyYearStats();
  state.changesLeft = CHANGES_PER_YEAR;
  state.enactedThisYear = [];
  state.repealedThisYear = [];
  state.modifiedThisYear = [];
  state.rerolls = 0;
  state.hand = state.status === 'playing' ? drawHand(state) : [];
  state.citizens = state.citizens.map((c) => (c.isNew ? { ...c, isNew: false } : c));
  return state;
}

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

  for (const c of citizens) {
    const tax = c.sector === 'retired' ? 0 : progressiveTax(c.income, extraTop);
    let benefit = c.sector === 'jobless' ? BASE_JOBLESS_SUPPORT : 0;
    benefit += basic;
    if (targeted && c.income <= incomeCut) benefit += targeted;

    // 소득이 낮을수록 더 싸고 좁은 집에 삶 (반지하·고시원)
    const rent = c.ownsHome ? 0 : houseIndex * 0.035 * clamp(c.income / 6000, 0.3, 1) * (1 - relief);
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
  const world = getWorld(state.seed);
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
    ...extra,
  };
}

// ───────────────────────── 최종 평가 ─────────────────────────

export function finalScore(state) {
  const h = state.history;
  const first = h[0];
  const last = h[h.length - 1];
  const years = Math.max(1, h.length - 1);
  const avgGrowth = Math.pow(last.gdp / first.gdp, 1 / years) - 1;

  const giniPts = clamp(50 + (first.wealthGini - last.wealthGini) * 600, 0, 100);
  const approvalPts = clamp(last.approval * 100 * 1.4, 0, 100);
  const debtPts = clamp(100 - Math.max(0, last.debtRatio - 0.5) * 120, 0, 100);
  const growthPts = clamp(50 + (avgGrowth - 0.02) * 1000, 0, 100);

  let total = giniPts * 0.45 + approvalPts * 0.25 + debtPts * 0.15 + growthPts * 0.15;
  if (state.status === 'impeached' || state.status === 'bankrupt') total = Math.min(total, 30);

  const grade = total >= 80 ? 'S' : total >= 68 ? 'A' : total >= 55 ? 'B' : total >= 40 ? 'C' : 'F';
  return { total: Math.round(total), grade, giniPts, approvalPts, debtPts, growthPts, avgGrowth, first, last };
}
