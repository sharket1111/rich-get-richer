// 경제 시뮬레이션 엔진
// 화면(React)과 완전히 분리된 순수 함수들이라서 node로 단독 테스트도 가능함 (scripts/sim-test.js)
// 금액 단위: 만원, 1턴 = 1년

import { createRng } from './random.js';
import { SECTORS, WORKING_SECTORS, GAME_YEARS, START_YEAR, CHANGES_PER_YEAR, START_POPULATION, MAX_POPULATION, MIN_POPULATION, housingTier } from './sectors.js';
import { getWorld, hashSeed } from './world.js';
import { POLICY_MAP } from './policies.js';
import { EVENT_MAP, pickEvent } from './events.js';
import { gini, topShare, bottomShare, median, deciles } from './stats.js';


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
      lot: -1,
    });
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
  computeIncomes(citizens, sectorIndex, new Set(), START_HOUSE_PRICE);
  citizens.forEach((c) => {
    c.prevNet = c.net;
  });

  const gdp = calcGdp(citizens);
  const state = {
    seed,
    seedInput: String(seedInput).trim() || String(seed),
    rngState: rng.state,
    nextId: citizens.length,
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

// 시골에 살 확률 (직업별)
const RURAL_CHANCE = { chip: 0.04, office: 0.1, factory: 0.3, service: 0.25, gig: 0.1, jobless: 0.2, retired: 0.38 };

// 집터 배정: 도시 사람은 자산이 많을수록 도심·물가(한강뷰) 좋은 자리, 시골 사람은 마을에 삶
function assignLots(citizens, world, rng) {
  const cityLots = world.lots.map((l, i) => ({ ...l, i })).filter((l) => l.zone === 'city');
  const ruralLots = world.lots.map((l, i) => ({ ...l, i })).filter((l) => l.zone === 'rural');
  cityLots.sort((a, b) => b.desirability - a.desirability);
  // 섞어서 마을이 골고루 차게
  ruralLots.sort(() => rng.next() - 0.5);

  const city = [];
  const rural = [];
  for (const c of citizens) {
    if (rural.length < ruralLots.length && rng.chance(RURAL_CHANCE[c.sector])) rural.push(c);
    else city.push(c);
  }
  // 도시: 부자 순서대로 좋은 자리 (약간의 랜덤)
  city.sort((a, b) => Math.log10(Math.max(b.wealth, 100)) + rng.gaussian() * 0.25 - (Math.log10(Math.max(a.wealth, 100)) + rng.gaussian() * 0.25));
  // 도시 자리를 다 쓰지 않도록 좋은 자리부터 띄엄띄엄 → 나중에 이사 올 사람 자리도 남김
  const step = Math.max(1, Math.floor(cityLots.length / Math.max(1, city.length)) - 0.0001);
  city.forEach((c, k) => {
    c.lot = cityLots[Math.min(cityLots.length - 1, Math.floor(k * Math.min(step, 1.6)))].i;
  });
  rural.forEach((c, k) => {
    c.lot = ruralLots[k].i;
  });
  // 혹시 겹친 자리 정리
  const used = new Set();
  for (const c of citizens) {
    if (used.has(c.lot)) c.lot = findFreeLot(world, used, c.lot in world.lots ? world.lots[c.lot].zone : 'city', 0.5, rng);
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

  // 3.5) 인구 변화: 나라 살림·일자리·집값·복지가 좋으면 아이를 낳고 이민 오고, 나쁘면 떠남
  const world = getWorld(prev.seed);
  const lastSnap = prev.history[prev.history.length - 1];
  let popGrowth = -0.006; // 저출생 기본값
  popGrowth += lastSnap.debtRatio < 0.6 ? 0.012 : lastSnap.debtRatio < 1 ? 0 : -0.02;
  popGrowth += lastSnap.unemployment < 0.08 ? 0.01 : lastSnap.unemployment > 0.15 ? -0.012 : 0;
  popGrowth += houseGrowth > 0.08 ? -0.012 : houseGrowth < 0.03 ? 0.006 : 0;
  popGrowth += lastSnap.approval > 0.55 ? 0.006 : lastSnap.approval < 0.3 ? -0.01 : 0;
  if (P.has('publicHousing')) popGrowth += 0.01;
  if (P.has('youthJobs')) popGrowth += 0.006;
  if (P.has('basicIncome')) popGrowth += 0.006;
  if (P.has('targetedWelfare')) popGrowth += 0.004;
  if (P.has('regionalBalance')) popGrowth += 0.004;
  popGrowth = clamp(popGrowth, -0.06, 0.08);
  let popChange = Math.floor(citizens.length * popGrowth + rng.next());
  popChange = clamp(popChange, MIN_POPULATION - citizens.length, MAX_POPULATION - citizens.length);
  let nextId = prev.nextId ?? citizens.length;
  let leavers = 0;
  let newcomers = 0;
  if (popChange < 0) {
    // 가장 불만이 큰 청장년층부터 해외로·다른 나라로 떠남
    const candidates = citizens.filter((c) => c.age < 60).sort((a, b) => a.mood - b.mood);
    const leaving = new Set(candidates.slice(0, -popChange).map((c) => c.id));
    for (let k = citizens.length - 1; k >= 0; k--) if (leaving.has(citizens[k].id)) citizens.splice(k, 1);
    leavers = leaving.size;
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
      const zone = rng.chance(RURAL_CHANCE[sector] + (P.has('regionalBalance') ? 0.12 : 0)) ? 'rural' : 'city';
      // 60%는 이 나라에서 자란 자녀 세대(부모 재산 일부를 받음 = 부모 찬스), 40%는 이민자
      let wealth = 1500 * Math.exp(rng.gaussian() * 0.7);
      const parents = citizens.filter((c) => c.age >= 45 && c.wealth > 0);
      if (parents.length && rng.chance(0.6)) {
        const parent = parents[Math.floor(rng.next() * parents.length)];
        const gift = parent.wealth * 0.12;
        parent.wealth -= gift;
        wealth += gift;
      }
      const tierPos = clamp(Math.log10(Math.max(wealth, 100)) / 6, 0, 1);
      const lot = findFreeLot(world, used, zone, tierPos, rng);
      if (lot < 0) break;
      used.add(lot);
      citizens.push({
        id: nextId++,
        age: Math.round(rng.range(22, 34)),
        sector,
        skill: Math.exp(rng.gaussian() * 0.25),
        wealth,
        income: 0,
        disposable: 0,
        net: 0,
        prevNet: null,
        ownsHome: false,
        mood: 55,
        lot,
        isNew: true,
      });
      newcomers++;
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
  const richCut = [...wealths].sort((a, b) => b - a)[Math.floor(citizens.length * 0.1)];
  const incomeCut = [...citizens.map((c) => c.income)].sort((a, b) => a - b)[Math.floor(citizens.length * 0.3)];
  const debtAnxiety = debtRatio > 0.7 ? -(debtRatio - 0.7) * 70 : 0;
  for (const c of citizens) {
    const ctx = { rich: c.wealth >= richCut, bottom30: c.income <= incomeCut };
    const growth = c.prevNet == null ? 0 : clamp((c.net - c.prevNet) / Math.max(Math.abs(c.prevNet), 1500), -0.5, 0.5);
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
    nextId,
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
    newcomers,
    leavers,
    popGrowth,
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
    population: cs.length,
    ruralShare: cs.filter((c) => c.lot >= 0 && getWorld(state.seed).lots[c.lot].zone === 'rural').length / cs.length,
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
