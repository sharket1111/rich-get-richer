// 🌏 실제 나라 비교용 데이터 (대략적인 값, 2026년 12월 조사)
// 출처마다 연도·기준이 조금씩 달라서 "약"으로 보여줌

export const COUNTRY_DATA = {
  incomeGini: {
    label: '소득 지니계수',
    note: '세금·복지 반영 후 소득 기준 (OECD, 2021~2024년 자료)',
    key: 'incomeGini',
    fmt: (v) => v.toFixed(3),
    lowerIsBetter: true,
    countries: [
      { name: '스웨덴', flag: '🇸🇪', value: 0.289 },
      { name: '독일', flag: '🇩🇪', value: 0.307 },
      { name: '한국', flag: '🇰🇷', value: 0.323 },
      { name: '일본', flag: '🇯🇵', value: 0.338 },
      { name: '미국', flag: '🇺🇸', value: 0.394 },
    ],
    sources: [
      { label: 'OECD Society at a Glance 2024', url: 'https://www.oecd.org/en/publications/society-at-a-glance-2024_918d8db3-en/full-report/income-and-wealth-inequalities_7ac4178f.html' },
      { label: 'Wikipedia: 나라별 지니계수 (OECD 자료 정리)', url: 'https://en.wikipedia.org/wiki/Countries_by_Gini' },
    ],
  },
  debtRatio: {
    label: '국가채무비율',
    note: 'GDP 대비 일반정부 부채 (IMF, 2025년 전후 추정치)',
    key: 'debtRatio',
    fmt: (v) => `${Math.round(v * 100)}%`,
    lowerIsBetter: true,
    countries: [
      { name: '스웨덴', flag: '🇸🇪', value: 0.34 },
      { name: '한국', flag: '🇰🇷', value: 0.53 },
      { name: '프랑스', flag: '🇫🇷', value: 1.17 },
      { name: '미국', flag: '🇺🇸', value: 1.24 },
      { name: '이탈리아', flag: '🇮🇹', value: 1.37 },
      { name: '일본', flag: '🇯🇵', value: 2.07 },
    ],
    sources: [
      { label: 'IMF Fiscal Monitor (2026년 4월)', url: 'https://www.imf.org/en/Publications/FM/Issues/2026/04/15/fiscal-monitor-april-2026' },
      { label: '아시아경제: IMF 한국 국가채무 전망', url: 'https://www.asiae.co.kr/en/article/2025101611205098430' },
    ],
  },
};

// 우리 나라 값과 가장 비슷한 실제 나라
export function closestCountry(kind, value) {
  const d = COUNTRY_DATA[kind];
  return [...d.countries].sort((a, b) => Math.abs(a.value - value) - Math.abs(b.value - value))[0];
}
