// 💾 세이브 슬롯 3개 + 📜 끝난 나라 기록 (브라우저 localStorage에 저장)
import { finalScore } from './sim/engine.js';
import { SECTORS } from './sim/sectors.js';

export const SLOT_COUNT = 3;
const SLOT_KEY = (i) => `rich-get-richer:save:${i}`;
const RECORDS_KEY = 'rich-get-richer:records';
const MAX_RECORDS = 20;
const SECTOR_IDS = Object.keys(SECTORS);

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // 저장 공간이 부족하면 실패
  }
}

// 상태 요약 (슬롯·기록 목록에 보여줄 것)
function summarize(state) {
  const live = state.live ?? state.history[state.history.length - 1];
  return {
    seedInput: state.seedInput,
    year: state.year,
    month: state.month,
    totalYears: state.totalYears,
    population: state.citizens.length,
    gini: live.wealthGini,
    approval: live.approval,
    env: state.env ?? 68,
  };
}

// ───────── 세이브 슬롯 ─────────

export function listSlots() {
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const data = read(SLOT_KEY(i), null);
    return data ? { slot: i, savedAt: data.savedAt, summary: data.summary } : { slot: i, empty: true };
  });
}

export function saveToSlot(slot, state) {
  return write(SLOT_KEY(slot), { savedAt: Date.now(), summary: summarize(state), state });
}

export function loadSlot(slot) {
  return read(SLOT_KEY(slot), null)?.state ?? null;
}

export function deleteSlot(slot) {
  try {
    localStorage.removeItem(SLOT_KEY(slot));
  } catch {
    // 무시
  }
}

// ───────── 나라 기록 ─────────

export function listRecords() {
  return read(RECORDS_KEY, []);
}

// 끝난 나라를 기록에 남김 (마지막 도시 모습까지 압축해서 저장)
export function addRecord(state) {
  const score = finalScore(state);
  const record = {
    id: state.uid ?? `${Date.now()}`,
    endedAt: Date.now(),
    seed: state.seed,
    seedInput: state.seedInput,
    totalYears: state.totalYears,
    yearsPlayed: state.history.length - 1,
    status: state.status,
    grade: score.grade,
    total: score.total,
    liveScore: state.score ?? 0,
    summary: summarize(state),
    history: state.history,
    final: {
      // [id, 집터, 자산, 직업, 외모, 나이, 자가, 기분, 소득]
      citizens: state.citizens.map((c) => [
        c.id,
        c.lot,
        Math.round(c.wealth),
        SECTOR_IDS.indexOf(c.sector),
        c.look,
        Math.floor(c.age),
        c.ownsHome ? 1 : 0,
        Math.round(c.mood),
        Math.round(c.disposable),
        c.crowded ? 1 : 0,
      ]),
      projects: state.projects,
      env: state.env,
      houseIndex: state.houseIndex,
      activePolicies: state.activePolicies,
      policyParams: state.policyParams,
    },
  };
  const records = listRecords().filter((r) => r.id !== record.id);
  records.unshift(record);
  // 저장 공간이 모자라면 오래된 기록부터 지움
  for (let n = Math.min(records.length, MAX_RECORDS); n > 0; n--) {
    if (write(RECORDS_KEY, records.slice(0, n))) return true;
  }
  return false;
}

export function deleteRecord(id) {
  write(
    RECORDS_KEY,
    listRecords().filter((r) => r.id !== id),
  );
}

// 기록 → 화면(3D 도시·그래프)에서 쓸 수 있는 게임 상태 모양으로 되돌리기
export function recordToGame(record) {
  const f = record.final;
  const citizens = f.citizens.map(([id, lot, wealth, sector, look, age, own, mood, disposable, crowded]) => ({
    id,
    lot,
    wealth,
    sector: SECTOR_IDS[sector],
    look,
    age,
    ownsHome: !!own,
    mood,
    disposable,
    crowded: !!crowded,
    income: disposable,
    net: disposable,
    rent: 0,
  }));
  const live = record.history[record.history.length - 1];
  return {
    seed: record.seed,
    seedInput: record.seedInput,
    uid: record.id,
    year: record.yearsPlayed,
    month: 0,
    totalYears: record.totalYears,
    status: record.status,
    citizens,
    history: record.history,
    live,
    projects: f.projects ?? [],
    env: f.env ?? live.env ?? 68,
    houseIndex: f.houseIndex ?? live.houseIndex,
    activePolicies: f.activePolicies ?? [],
    policyParams: f.policyParams ?? {},
    eventId: 'calm',
    hand: [],
    lastReport: null,
    score: record.liveScore ?? 0,
  };
}

export function formatDate(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
