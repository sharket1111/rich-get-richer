// 통계 계산 함수 모음

// 지니계수: 0이면 모두 똑같이 가짐, 1이면 한 명이 다 가짐
// 빚(음수 자산)은 0으로 보고 계산
export function gini(values) {
  const xs = values.map((v) => Math.max(0, v)).sort((a, b) => a - b);
  const n = xs.length;
  const total = xs.reduce((s, v) => s + v, 0);
  if (n === 0 || total === 0) return 0;
  let weighted = 0;
  xs.forEach((v, i) => {
    weighted += (i + 1) * v;
  });
  return (2 * weighted) / (n * total) - (n + 1) / n;
}

// 상위 p 비율이 가진 몫 (예: topShare(wealths, 0.1) = 상위 10% 자산 비중)
export function topShare(values, p) {
  const xs = values.map((v) => Math.max(0, v)).sort((a, b) => b - a);
  const total = xs.reduce((s, v) => s + v, 0);
  if (total === 0) return 0;
  const k = Math.max(1, Math.round(xs.length * p));
  return xs.slice(0, k).reduce((s, v) => s + v, 0) / total;
}

export function bottomShare(values, p) {
  const xs = values.map((v) => Math.max(0, v)).sort((a, b) => a - b);
  const total = xs.reduce((s, v) => s + v, 0);
  if (total === 0) return 0;
  const k = Math.max(1, Math.round(xs.length * p));
  return xs.slice(0, k).reduce((s, v) => s + v, 0) / total;
}

export function median(values) {
  const xs = [...values].sort((a, b) => a - b);
  const m = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
}

// 10분위별 평균 (1분위 = 가장 가난한 10%)
export function deciles(values) {
  const xs = [...values].sort((a, b) => a - b);
  const size = xs.length / 10;
  return Array.from({ length: 10 }, (_, i) => {
    const slice = xs.slice(Math.round(i * size), Math.round((i + 1) * size));
    return slice.reduce((s, v) => s + v, 0) / Math.max(1, slice.length);
  });
}

// 금액 보기 좋게: 12345 (만원) → "1.2억"
export function formatMoney(manwon) {
  const sign = manwon < 0 ? '-' : '';
  const v = Math.abs(manwon);
  if (v >= 10000) {
    const eok = v / 10000;
    return `${sign}${eok >= 100 ? Math.round(eok).toLocaleString('ko-KR') : eok.toFixed(1)}억`;
  }
  return `${sign}${Math.round(v).toLocaleString('ko-KR')}만`;
}

export function formatPct(x, digits = 1) {
  return `${(x * 100).toFixed(digits)}%`;
}
