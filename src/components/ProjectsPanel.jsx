// 🏗️ 진행 중인 공사 (재개발·신도시)
export default function ProjectsPanel({ game }) {
  const working = (game.projects ?? []).filter((p) => !p.done);
  const done = (game.projects ?? []).filter((p) => p.done).length;
  if (working.length === 0 && done === 0) return null;
  return (
    <div className="projects-panel">
      <div className="active-head">
        <h2>🏗️ 개발 사업</h2>
        <span className="muted">완공 {done}곳</span>
      </div>
      {working.map((p) => {
        const pct = Math.round((p.elapsed / p.months) * 100);
        return (
          <div key={p.uid} className="project-row">
            <span>
              {p.type === 'newTown' ? '🌆 신도시 개간' : '🏗️ 도시 재개발'} <small className="muted">(반경 {p.r}칸)</small>
            </span>
            <span className="project-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${pct}%` }} />
            </span>
            <small className="muted">
              {pct}% · {p.months - p.elapsed}개월 남음
            </small>
          </div>
        );
      })}
    </div>
  );
}
