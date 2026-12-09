import { useMemo, useState } from 'react';
import { listRecords, deleteRecord, recordToGame, formatDate } from '../storage.js';
import City3D from './City3D.jsx';
import StatsPanel from './StatsPanel.jsx';

const STATUS_TEXT = { won: '임기 완료', retired: '임기 마침 (무한 모드)', impeached: '탄핵', bankrupt: '국가부도' };

// 📜 내가 관리했던 나라들
export default function RecordsScreen({ settings, onBack }) {
  const [records, setRecords] = useState(listRecords);
  const [openId, setOpenId] = useState(null);
  const open = records.find((r) => r.id === openId);

  if (open) return <RecordView record={open} settings={settings} onBack={() => setOpenId(null)} />;

  return (
    <div className="records">
      <div className="records-head">
        <button className="btn-ghost" onClick={onBack}>
          ← 처음으로
        </button>
        <h1>📜 나의 나라 기록</h1>
      </div>
      {records.length === 0 ? (
        <p className="muted center records-empty">아직 끝까지 운영한 나라가 없어요. 첫 임기를 마치면 여기에 남아요!</p>
      ) : (
        <div className="record-grid">
          {records.map((r, i) => (
            <div key={r.id} className="record-card" style={{ '--i': i }}>
              <button className="record-main" onClick={() => setOpenId(r.id)}>
                <span className={`grade grade-${r.grade}`}>{r.grade}</span>
                <span className="record-info">
                  <b>🌍 {r.seedInput}</b>
                  <span>
                    {r.yearsPlayed}년 운영 · {STATUS_TEXT[r.status] ?? r.status} · {r.total}점
                  </span>
                  {r.liveScore != null && <span>🏆 국정 점수 {Math.round(r.liveScore).toLocaleString('ko-KR')}</span>}
                  <span className="muted small">
                    👥 {r.summary.population}명 · 지니 {r.summary.gini.toFixed(3)} · 🌳 {Math.round(r.summary.env)}
                  </span>
                  <span className="muted small">{formatDate(r.endedAt)}</span>
                </span>
              </button>
              <button
                className="slot-del"
                title="기록 지우기"
                onClick={() => {
                  if (window.confirm('이 기록을 지울까요?')) {
                    deleteRecord(r.id);
                    setRecords(listRecords());
                  }
                }}
              >
                🗑️
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RecordView({ record, settings, onBack }) {
  const game = useMemo(() => recordToGame(record), [record]);
  const [tab, setTab] = useState('city');
  return (
    <div className="app">
      <header className="topbar">
        <button className="btn-ghost" onClick={onBack}>
          ← 기록 목록
        </button>
        <div className="brand">
          <span className="brand-title">
            🌍 {record.seedInput} · <span className={`grade grade-${record.grade} grade-sm`}>{record.grade}</span> {record.total}점
          </span>
          <span className="muted small">
            {record.yearsPlayed}년 운영 · {STATUS_TEXT[record.status] ?? record.status} · {formatDate(record.endedAt)}
          </span>
        </div>
        <nav className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'city'} className={tab === 'city' ? 'active' : ''} onClick={() => setTab('city')}>
            🏙️ 마지막 도시
          </button>
          <button role="tab" aria-selected={tab === 'stats'} className={tab === 'stats' ? 'active' : ''} onClick={() => setTab('stats')}>
            📊 통계
          </button>
        </nav>
      </header>
      <main className="layout record-layout">
        <section className="main-view">
          <div hidden={tab !== 'city'}>
            <City3D game={game} settings={settings} speed={1} paused={false} />
          </div>
          {tab === 'stats' && <StatsPanel game={game} />}
        </section>
      </main>
    </div>
  );
}
