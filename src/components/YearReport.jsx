import { EVENT_MAP } from '../sim/events.js';
import { POLICY_MAP, formatParam } from '../sim/policies.js';
import { formatMoney, formatPct } from '../sim/stats.js';
import { useMemo } from 'react';
import { makeNewspaper } from '../sim/newspaper.js';

// 1년이 끝난 뒤 보여주는 결과 보고서
export default function YearReport({ report, nextEventId, onClose }) {
  const ev = EVENT_MAP[report.eventId];
  const next = EVENT_MAP[nextEventId];
  const b = report.before;
  const a = report.after;

  const rows = [
    { label: '자산 지니계수', from: b.wealthGini.toFixed(3), to: a.wealthGini.toFixed(3), d: a.wealthGini - b.wealthGini, good: 'down' },
    { label: '상위 10% 자산 비중', from: formatPct(b.top10), to: formatPct(a.top10), d: a.top10 - b.top10, good: 'down' },
    { label: '빚더미 시민', from: formatPct(b.inDebt, 0), to: formatPct(a.inDebt, 0), d: a.inDebt - b.inDebt, good: 'down' },
    { label: '실업률', from: formatPct(b.unemployment), to: formatPct(a.unemployment), d: a.unemployment - b.unemployment, good: 'down' },
    { label: '1인당 경제 성장률', from: '', to: formatPct(a.perCapitaGrowth ?? a.gdpGrowth), d: a.perCapitaGrowth ?? a.gdpGrowth, good: 'up', single: true },
    { label: '국가채무비율', from: formatPct(b.debtRatio, 0), to: formatPct(a.debtRatio, 0), d: a.debtRatio - b.debtRatio, good: 'down' },
    { label: '평균 집값', from: formatMoney(b.houseIndex), to: formatMoney(a.houseIndex), d: a.houseIndex - b.houseIndex, good: 'down' },
    { label: '환경 청결도', from: `${Math.round(b.env ?? 68)}`, to: `${Math.round(a.env ?? 68)}`, d: (a.env ?? 68) - (b.env ?? 68), good: 'up' },
    { label: '인구', from: `${b.population}명`, to: `${a.population}명`, d: a.population - b.population, good: 'up' },
    { label: '지지율', from: formatPct(b.approval, 0), to: formatPct(a.approval, 0), d: a.approval - b.approval, good: 'up' },
  ];

  const notes = [];
  if (report.newcomers > 0) notes.push(`👶 아기가 태어나고 이민자가 와서 ${report.newcomers}명이 늘었어요.`);
  if (report.leavers > 0) notes.push(`🧳 살기 힘들다며 ${report.leavers}명이 나라를 떠났어요. (불만이 큰 사람부터 떠나요)`);
  if (report.automated > 0) notes.push(`🤖 AI 자동화로 ${report.automated}명이 일자리를 잃었어요.`);
  if (report.disasterVictims > 0) notes.push(`🔥 폭염·재난으로 ${report.disasterVictims}명이 피해를 입었어요. 대부분 세입자·저소득층이에요.`);
  if (report.fraudVictims > 0) notes.push(`🕳️ 전세사기로 ${report.fraudVictims}명이 보증금을 날렸어요.`);
  const chip = report.sectorGrowth.chip;
  const service = report.sectorGrowth.service;
  if (chip - service > 0.06) notes.push(`📈📉 반도체·IT 소득 ${formatPct(chip)} vs 자영업 ${formatPct(service)} → 전형적인 K자형 양극화!`);
  if (a.approval < 0.2) notes.push('🚨 지지율이 20% 아래예요! 내년에도 이러면 탄핵당해요.');
  if (a.debtRatio > 1.2) notes.push('🚨 나라 빚이 위험 수준이에요! 150%를 넘으면 국가부도예요.');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="modal report">
        <Newspaper report={report} />
        <div className="report-kicker">
          {ev.emoji} {report.year}년 · {ev.title}
        </div>
        <h2 id="report-title">{report.year}년 국정 결과 보고서</h2>

        <div className="report-policies">
          {report.policies.length === 0 ? (
            <span className="muted">시행한 정책 없음</span>
          ) : (
            report.policies.map((id) => (
              <span key={id} className="chip static">
                {POLICY_MAP[id].emoji} {POLICY_MAP[id].name}
                {report.policyParams?.[id] && (
                  <small className="muted"> ({POLICY_MAP[id].params.map((pr) => formatParam(pr, report.policyParams[id][pr.key])).join(', ')})</small>
                )}
              </span>
            ))
          )}
        </div>

        <table className="report-table">
          <tbody>
            {rows.map((r) => {
              const better = r.good === 'down' ? r.d < -1e-4 : r.d > 1e-4;
              const worse = r.good === 'down' ? r.d > 1e-4 : r.d < -1e-4;
              return (
                <tr key={r.label}>
                  <th>{r.label}</th>
                  <td className="muted">{r.from}</td>
                  <td>{r.single ? '' : '→'}</td>
                  <td>
                    <b>{r.to}</b>
                  </td>
                  <td className={better ? 'good' : worse ? 'bad' : 'muted'}>{better ? '▲ 좋아짐' : worse ? '▼ 나빠짐' : '• 그대로'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {notes.length > 0 && (
          <ul className="report-notes">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}

        <div className="report-next">
          <span>다음 해 전망:</span> {next.emoji} <b>{next.title}</b>
        </div>
        <p className="muted small">🃏 새 손패 6장을 뽑았어요. 확인하면 일시정지 상태로 넘어가니까, 카드를 고르고 ▶를 눌러주세요!</p>
        <button className="btn-primary" onClick={onClose} autoFocus>
          확인했어요 👍
        </button>
      </div>
    </div>
  );
}

// 📰 부익부일보 1면
function Newspaper({ report }) {
  const paper = useMemo(() => makeNewspaper(report), [report]);
  return (
    <article className="paper" aria-label="신문 1면">
      <header className="paper-head">
        <span className="paper-mast">{paper.masthead}</span>
        <span className="paper-date">{paper.date} · 제{report.year - 2026}호</span>
      </header>
      <div className="paper-main">
        <span className="paper-tag">{paper.main.tag}</span>
        <h3>{paper.main.head}</h3>
        <p>{paper.main.sub}</p>
      </div>
      <div className="paper-cols">
        {paper.side.map((st) => (
          <div key={st.head} className="paper-side">
            <span className="paper-tag">{st.tag}</span>
            <b>{st.head}</b>
            <p>{st.sub}</p>
          </div>
        ))}
        <div className="paper-poll">
          <span className="paper-tag">여론조사</span>
          <b>대통령 지지율 {Math.round(paper.poll.approval * 100)}%</b>
          <p>
            {paper.poll.delta >= 0 ? '▲' : '▼'} {Math.abs(paper.poll.delta * 100).toFixed(1)}%p · {paper.poll.comment}
          </p>
        </div>
      </div>
    </article>
  );
}
