import { useCallback, useEffect, useState } from 'react';
import { createGame, advanceYear, togglePolicy } from './sim/engine.js';
import IntroScreen from './components/IntroScreen.jsx';
import TopBar from './components/TopBar.jsx';
import City3D from './components/City3D.jsx';
import VoicePanel from './components/VoicePanel.jsx';
import StatsPanel from './components/StatsPanel.jsx';
import PolicyPanel from './components/PolicyPanel.jsx';
import EventCard from './components/EventCard.jsx';
import YearReport from './components/YearReport.jsx';
import EndScreen from './components/EndScreen.jsx';

// 전시용: 아무도 안 만지고 이 시간이 지나면 처음 화면으로 돌아감
const IDLE_RESET_MS = 3 * 60 * 1000;

export default function App() {
  const [screen, setScreen] = useState('intro'); // intro | game
  const [game, setGame] = useState(null);
  const [tab, setTab] = useState('city'); // city | stats
  const [showReport, setShowReport] = useState(false);

  const start = (seedInput = '') => {
    setGame(createGame(seedInput));
    setTab('city');
    setShowReport(false);
    setScreen('game');
  };

  const nextYear = () => {
    setGame((g) => advanceYear(g));
    setShowReport(true);
  };

  const goHome = useCallback(() => setScreen('intro'), []);
  useIdleReset(screen === 'game', goHome);

  if (screen === 'intro' || !game) return <IntroScreen onStart={start} />;

  const ended = game.status !== 'playing';

  return (
    <div className="app">
      <TopBar game={game} tab={tab} onTab={setTab} />
      <main className="layout">
        <section className="main-view">
          {/* 3D 도시는 탭을 바꿔도 다시 만들지 않도록 숨기기만 함 */}
          <div hidden={tab !== 'city'}>
            <City3D game={game} />
          </div>
          {tab === 'stats' && <StatsPanel game={game} />}
        </section>
        <aside className="sidebar">
          <EventCard eventId={game.eventId} year={game.year} />
          <VoicePanel game={game} />
          <PolicyPanel game={game} onToggle={(id) => setGame((g) => togglePolicy(g, id))} />
          <button className="btn-primary next-year" onClick={nextYear} disabled={ended}>
            ▶ 1년 진행하기
          </button>
        </aside>
      </main>

      {showReport && game.lastReport && !ended && (
        <YearReport report={game.lastReport} nextEventId={game.eventId} onClose={() => setShowReport(false)} />
      )}
      {ended && <EndScreen game={game} onRestart={() => start(game.seedInput)} onNewWorld={() => start('')} onHome={goHome} />}
    </div>
  );
}

function useIdleReset(enabled, onIdle) {
  useEffect(() => {
    if (!enabled) return undefined;
    let timer = setTimeout(onIdle, IDLE_RESET_MS);
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(onIdle, IDLE_RESET_MS);
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'];
    events.forEach((e) => window.addEventListener(e, reset));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [enabled, onIdle]);
}
