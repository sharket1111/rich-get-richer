// 시드가 있는 난수 생성기: 같은 시드면 항상 같은 결과가 나와서 테스트하기 편함
export function createRng(seed = Date.now()) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    // 정규분포 난수 (Box-Muller)
    gaussian() {
      const u = Math.max(next(), 1e-9);
      const v = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    range(min, max) {
      return min + (max - min) * next();
    },
    chance(p) {
      return next() < p;
    },
    // [{ value, weight }] 중에서 가중치대로 하나 뽑기
    weighted(items) {
      const total = items.reduce((s, it) => s + it.weight, 0);
      let r = next() * total;
      for (const it of items) {
        r -= it.weight;
        if (r <= 0) return it.value;
      }
      return items[items.length - 1].value;
    },
    // 상태 저장용: 현재 내부 값
    get state() {
      return a;
    },
  };
}
