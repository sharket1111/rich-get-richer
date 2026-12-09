// 경제 시뮬레이션 엔진
// 화면(React)과 완전히 분리된 순수 함수들이라서 node로 단독 테스트도 가능함 (scripts/sim-test.js)
// 금액 단위: 만원, 1턴 = 1년

import { createRng } from './random.js';
import { SECTORS, WORKING_SECTORS, GAME_YEARS, START_YEAR, CHANGES_PER_YEAR, POPULATION, housingTier } from './sectors.js';
import { POLICY_MAP } from './policies.js';
import { EVENT_MAP, pickEvent } from './events.js';
import { gini, topShare, bottomShare, median, deciles } from './stats.js';

export const MAP_COLS = 20;
export const MAP_ROWS = 10;

const START_HOUSE_PRICE = 50000; // 평균 집값 5억
const LIVING_COST = 1600; // 1년 최소 생활비
const BASE_PENSION = 1000;
const BASE_JOBLESS_SUPPORT = 400;

// 실업급여·연금 말고 나라 운영에 드는 기본 지출 (GDP 대비)
const BASE_GOV_SPENDING = 0.13;

// 정책별 연간 운영비 (GDP 대비) — 현금 지급형(기본소득 등)은 따로 계산
const PROGRAM_COST = {
  youthJobs: 0.004,
  retraining: 0.006,
  publicHousing: 0.01,
  chipSupport: 0.008,
  regionalBalance: 0.01,
};

const STARTING_WEALTH_MEDIAN = {
  chip: 45000,
  office: 26000,
  factory: 17000,
  service: 12000,
  gig: 3500,
  jobless: 2500,
  retired: 32000,
};

// ───────────────────────── 게임 생성 ─────────────────────────

export function createGame(seed = Math.floor(Math.random() * 1e9)) {
  const rng = createRng(seed);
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
    if (sector === 'retired') age = Math.round(rng.range(65, 79));
    else if (sector === 'jobless') age = Math.round(rng.chance(0.55) ? rng.range(20, 34) : rng.range(35, 62));
    else age = Math.round(rng.range(22, 62));

    const ageFactor = 0.4 + Math.min(1.4, (age - 20) / 30);
    const wealth = STARTING_WEALTH_MEDIAN[sector] * ageFactor * Math.exp(rng.gaussian() * 0.8);

    citizens.push({
      id,
      age,
      sector,
      skill: Math.exp(rng.gaussian() * 0.25),
      wealth,
      income: 0,
      disposable: 0,
      net: 0,
      ownsHome: false,
      mood: 50,
      lot: null,
    });
  });

  // 금수저 몇 명 (건물주·대주주)
  for (let i = 0; i < 4; i++) {
    const c = citizens[Math.floor(rng.next() * POPULATION)];
    c.wealth = rng.range(300000, 1500000);
  }

  citizens.forEach((c) => {
    c.ownsHome = c.wealth >= START_HOUSE_PRICE * 0.5;
  });

  assignLots(citizens, rng);

  const sectorIndex = Object.fromEntries(Object.keys(SECTORS).map((s) => [s, 1]));
  computeIncomes(citizens, sectorIndex, new Set(), START_HOUSE_PRICE);
  citizens.forEach((c) => {
    c.prevNet = c.net;
  });

  const gdp = calcGdp(citizens);
  const state = {
    seed,
    rngState: rng.state,
    year: 0,
    citizens,
    sectorIndex,
    houseIndex: START_HOUSE_PRICE,
    debt: gdp * 0.47,
    gdp,
    activePolicies: [],
    changesLeft: CHANGES_PER_YEAR,
    eventId: 'calm',
    lowApprovalYears: 0,
    status: 'playing', // playing | won | impeached | bankrupt
    history: [],
    lastReport: null,
  };
  state.history.push(snapshot(state, { gdpGrowth: 0, deficit: 0, revenue: 0, spending: 0 }));
  return state;
}

// 도시맵 자리 배정: 자산이 많을수록 강변(오른쪽 위) 좋은 동네에 살게 됨
function assignLots(citizens, rng) {
  const lots = [];
  for (let row = 0; row < MAP_ROWS; row++) {
    for (let col = 0; col < MAP_COLS; col++) {
      // 오른쪽 위가 "강남", 왼쪽 아래가 "외곽"
      const desirability = col / MAP_COLS + (1 - row / MAP_ROWS) * 0.6 + rng.gaussian() * 0.15;
      lots.push({ col, row, desirability });
    }
  }
  lots.sort((a, b) => b.desirability - a.desirability);
  const ranked = [...citizens].sort(
    (a, b) => Math.log10(Math.max(b.wealth, 100)) + rng.gaussian() * 0.3 - (Math.log10(Math.max(a.wealth, 100)) + rng.gaussian() * 0.3),
  );
  ranked.forEach((c, i) => {
    c.lot = { col: lots[i].col, row: lots[i].row };
  });
}

// ───────────────────────── 정책 바꾸기 ─────────────────────────

export function togglePolicy(state, policyId) {
  if (state.status !== 'playing') return state;
  const active = state.activePolicies.includes(policyId);
  // 이번 해에 켰던 걸 다시 끄면 기회를 돌려줌 (실수 취소)
  const enactedThisYear = state.enactedThisYear ?? [];
  const repealedThisYear = state.repealedThisYear ?? [];

  if (active) {
    if (enactedThisYear.includes(policyId)) {
      return {
        ...state,
        activePolicies: state.activePolicies.filter((p) => p !== policyId),
        enactedThisYear: enactedThisYear.filter((p) => p !== policyId),
        changesLeft: state.changesLeft + 1,
      };
    }
    if (state.changesLeft <= 0) return state;
    return {
      ...state,
      activePolicies: state.activePolicies.filter((p) => p !== policyId),
      repealedThisYear: [...repealedThisYear, policyId],
      changesLeft: state.changesLeft - 1,
    };
  }

  if (repealedThisYear.includes(policyId)) {
    return {
      ...state,
      activePolicies: [...state.activePolicies, policyId],
      repealedThisYear: repealedThisYear.filter((p) => p !== policyId),
      changesLeft: state.changesLeft + 1,
    };
  }
  if (state.changesLeft <= 0) return state;
  return {
    ...state,
    activePolicies: [...state.activePolicies, policyId],
    enactedThisYear: [...enactedThisYear, policyId],
    changesLeft: state.changesLeft - 1,
  };
}

// ───────────────────────── 1년 진행 ─────────────────────────

export function advanceYear(prev) {
  if (prev.status !== 'playing') return prev;

  const rng = createRng(prev.rngState);
  const P = new Set(prev.activePolicies);
  const ev = EVENT_MAP[prev.eventId].mods;
  const citizens = prev.citizens.map((c) => ({ ...c, prevNet: c.net, prevWealth: c.wealth, prevSector: c.sector }));

  // 1) 산업별 성장 → K자형: 반도체는 쭉쭉, 자영업은 뒷걸음
  const sectorIndex = { ...prev.sectorIndex };
  const sectorGrowth = {};
  for (const s of WORKING_SECTORS) {
    let g = SECTORS[s].growth + (ev.sectorGrowth?.[s] ?? 0);
    if (P.has('progressiveTax') && s === 'chip') g -= 0.005;
    if (P.has('corpTaxCut')) g += s === 'chip' ? 0.02 : 0.01;
    if (P.has('minWage') && (s === 'service' || s === 'gig')) g += 0.04;
    if (P.has('chipSupport')) g += s === 'chip' ? 0.04 : s === 'office' ? 0.005 : 0;
    if (P.has('regionalBalance') && (s === 'factory' || s === 'service')) g += 0.025;
    if (P.has('lowRate')) g += 0.008;
    sectorGrowth[s] = g;
    sectorIndex[s] *= 1 + g;
  }

  // 2) 집값
  let houseGrowth = 0.04 + (ev.houseGrowth ?? 0);
  if (P.has('lowRate')) houseGrowth += 0.05;
  if (P.has('wealthTax')) houseGrowth -= 0.025;
  if (P.has('publicHousing')) houseGrowth -= 0.02;
  const houseIndex = prev.houseIndex * (1 + houseGrowth);

  // 3) 일자리 이동 (나이 들기, 해고, 자동화, 취업, 재교육)
  const recession = (ev.layoff ?? 0) > 0;
  let automated = 0;
  let inheritanceTaxRevenue = 0;
  for (const c of citizens) {
    c.age += 1;
    // 세대교체: 82세가 되면 자녀 세대(22세)로 바뀌고 재산을 상속받음 → 금수저/흙수저가 대물림됨
    if (c.age >= 82) {
      const inherited = Math.max(0, c.wealth);
      const taxable = Math.max(0, inherited - 50000);
      const tax = taxable * (P.has('inheritanceTax') ? 0.5 : 0.25);
      inheritanceTaxRevenue += tax;
      c.wealth = inherited - tax;
      c.age = 22;
      c.skill = Math.exp(rng.gaussian() * 0.25) * (inherited > 100000 ? 1.15 : 1); // 좋은 교육의 효과
      c.mood = 50;
      c.sector = inherited > 200000 && rng.chance(0.5) ? 'office' : 'jobless';
      continue;
    }
    if (c.sector !== 'retired' && c.age >= 65) {
      c.sector = 'retired';
      continue;
    }
    if (c.sector === 'retired') continue;

    if (c.sector === 'jobless') {
      let findP = 0.3;
      if (P.has('youthJobs') && c.age < 35) findP += 0.3;
      if (P.has('retraining')) findP += 0.08;
      if (recession) findP -= 0.08;
      if (rng.chance(findP)) {
        c.sector = rng.weighted([
          { value: 'service', weight: 0.35 },
          { value: 'gig', weight: 0.3 },
          { value: 'factory', weight: 0.2 },
          { value: 'office', weight: P.has('retraining') ? 0.35 : 0.15 },
          { value: 'chip', weight: P.has('retraining') ? 0.06 : 0.01 },
        ]);
      }
      continue;
    }

    if ((c.sector === 'office' || c.sector === 'factory') && rng.chance((ev.automation ?? 0) * (P.has('retraining') ? 0.35 : 1))) {
      c.sector = 'jobless';
      automated++;
      continue;
    }

    let layoffP = 0.022 + (ev.layoff ?? 0);
    if (P.has('minWage') && (c.sector === 'service' || c.sector === 'gig')) layoffP += 0.025;
    if (rng.chance(layoffP)) {
      c.sector = 'jobless';
      continue;
    }

    if (P.has('retraining')) {
      if (['factory', 'gig', 'service'].includes(c.sector) && rng.chance(0.06)) c.sector = 'office';
      else if (c.sector === 'office' && rng.chance(0.025)) c.sector = 'chip';
    }
  }

  // 4) 소득·세금·복지
  const fiscal = computeIncomes(citizens, sectorIndex, P, houseIndex);

  // 5) 자산 변화 (저축 + 투자수익 + 집값 - 세금 - 재난)
  const stockBoom = ev.stockBoom ?? 0;
  let wealthTaxRevenue = 0;
  let disasterVictims = 0;
  let fraudVictims = 0;
  for (const c of citizens) {
    let w = c.wealth;
    let gain = c.saving;

    if (w > 0) {
      const housePart = c.ownsHome ? Math.min(w, prev.houseIndex) : 0;
      const fin = w - housePart;
      gain += housePart * houseGrowth;
      // 돈이 많을수록 투자수익률이 높음 → "부익부"의 핵심 원리
      const richness = clamp((Math.log10(Math.max(fin, 1)) - 4) / 2.3, 0, 1);
      let r = 0.015 + 0.045 * richness + stockBoom * richness;
      if (P.has('lowRate')) r += 0.015 * richness;
      if (P.has('corpTaxCut')) r += 0.01 * richness;
      gain += fin * r;
    } else {
      // 빚은 이자가 붙음 → "빈익빈"
      gain += w * (P.has('lowRate') ? 0.04 : 0.07);
    }

    if (P.has('wealthTax') && w > 100000) {
      const t = (w - 100000) * 0.02;
      wealthTaxRevenue += t;
      gain -= t;
    }

    if (ev.disaster && (!c.ownsHome || w < 30000)) {
      gain -= ev.disaster * (P.has('publicHousing') ? 0.6 : 1);
      disasterVictims++;
    }
    if (ev.fraud && !c.ownsHome && w > 3000 && w < 40000 && rng.chance(ev.fraud * 2.5)) {
      gain -= w * 0.6;
      fraudVictims++;
    }

    c.wealth = w + gain;

    // 내 집 마련 / 집 잃기
    if (!c.ownsHome && c.wealth >= houseIndex * 0.4) c.ownsHome = true;
    else if (c.ownsHome && c.wealth < houseIndex * 0.12) c.ownsHome = false;
  }

  // 6) 나라 살림
  const gdp = calcGdp(citizens);
  const gdpGrowth = gdp / prev.gdp - 1;
  const corpTax = gdp * 0.06 * (P.has('corpTaxCut') ? 0.7 : 1);
  const revenue = fiscal.incomeTax + fiscal.vat + wealthTaxRevenue + corpTax + inheritanceTaxRevenue;
  let programCost = 0;
  for (const [id, share] of Object.entries(PROGRAM_COST)) if (P.has(id)) programCost += share * gdp;
  if (P.has('lowRate')) programCost += 0; // 금리는 돈이 안 듦 (대신 자산 거품)
  const interest = prev.debt * 0.03;
  const spending = gdp * BASE_GOV_SPENDING + fiscal.transfers + programCost + interest;
  const deficit = spending - revenue;
  const debt = Math.max(0, prev.debt + deficit); // 흑자는 빚을 갚는 데 씀
  const debtRatio = debt / gdp;

  // 7) 민심 (지지율)
  const wealths = citizens.map((c) => c.wealth);
  const richCut = [...wealths].sort((a, b) => b - a)[Math.floor(POPULATION * 0.1)];
  const incomeCut = [...citizens.map((c) => c.income)].sort((a, b) => a - b)[Math.floor(POPULATION * 0.3)];
  const debtAnxiety = debtRatio > 0.7 ? -(debtRatio - 0.7) * 70 : 0;
  for (const c of citizens) {
    const ctx = { rich: c.wealth >= richCut, bottom30: c.income <= incomeCut };
    const growth = clamp((c.net - c.prevNet) / Math.max(Math.abs(c.prevNet), 1500), -0.5, 0.5);
    let feel = 0;
    for (const id of P) feel += POLICY_MAP[id].feel(c, ctx);
    let target = 48 + 120 * growth + feel + debtAnxiety;
    if (c.sector === 'jobless') target -= 12;
    if (c.wealth < 0) target -= 10;
    if (c.prevSector !== 'jobless' && c.sector === 'jobless') target -= 10;
    c.mood = clamp(c.mood * 0.45 + target * 0.55, 0, 100);
  }

  const next = {
    ...prev,
    rngState: rng.state,
    year: prev.year + 1,
    citizens,
    sectorIndex,
    houseIndex,
    debt,
    gdp,
    enactedThisYear: [],
    repealedThisYear: [],
    changesLeft: CHANGES_PER_YEAR,
  };

  const snap = snapshot(next, { gdpGrowth, deficit, revenue, spending });
  next.history = [...prev.history, snap];

  // 8) 게임 오버 체크
  next.lowApprovalYears = snap.approval < 0.2 ? prev.lowApprovalYears + 1 : 0;
  if (snap.debtRatio > 1.5) next.status = 'bankrupt';
  else if (next.lowApprovalYears >= 2) next.status = 'impeached';
  else if (next.year >= GAME_YEARS) next.status = 'won';

  next.lastReport = {
    year: START_YEAR + prev.year,
    eventId: prev.eventId,
    policies: [...prev.activePolicies],
    automated,
    disasterVictims,
    fraudVictims,
    sectorGrowth,
    houseGrowth,
    before: prev.history[prev.history.length - 1],
    after: snap,
  };

  next.eventId = next.status === 'playing' ? pickEvent(rng, next.year) : 'calm';
  next.rngState = rng.state;
  return next;
}

// ───────────────────────── 내부 계산 ─────────────────────────

function computeIncomes(citizens, sectorIndex, P, houseIndex) {
  let incomeTax = 0;
  let vat = 0;
  let transfers = 0;

  for (const c of citizens) {
    if (c.sector === 'retired') c.income = BASE_PENSION;
    else if (c.sector === 'jobless') c.income = 0;
    else c.income = SECTORS[c.sector].baseIncome * c.skill * sectorIndex[c.sector];
  }

  const incomeCut = [...citizens.map((c) => c.income)].sort((a, b) => a - b)[Math.floor(citizens.length * 0.3)];

  for (const c of citizens) {
    const tax = c.sector === 'retired' ? 0 : progressiveTax(c.income, P.has('progressiveTax'));
    let benefit = c.sector === 'jobless' ? BASE_JOBLESS_SUPPORT : 0;
    if (c.sector === 'retired') benefit = 0; // 연금은 income에 이미 포함, 지출로는 아래에서 계산
    if (P.has('basicIncome')) benefit += 600;
    if (P.has('targetedWelfare') && c.income <= incomeCut) benefit += 900;

    // 소득이 낮을수록 더 싸고 좁은 집에 삶 (반지하·고시원)
    const rent = c.ownsHome ? 0 : houseIndex * 0.035 * clamp(c.income / 6000, 0.3, 1) * (P.has('publicHousing') ? 0.6 : 1);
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

// 대한민국 소득세 구간을 단순화한 것
function progressiveTax(income, strong) {
  const brackets = [
    [1400, 0.06],
    [5000, 0.15],
    [8800, 0.24],
    [15000, strong ? 0.45 : 0.35],
    [Infinity, strong ? 0.5 : 0.4],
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

// 한 해의 통계 요약 (그래프용)
function snapshot(state, extra) {
  const cs = state.citizens;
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
