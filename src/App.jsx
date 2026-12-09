import { useCallback, useEffect, useRef, useState } from 'react';
import { createGame, advanceMonth, playCard, repealPolicy, updatePolicyParams, rerollHand, retireGame, eventIntensity } from './sim/engine.js';
import { addRecord, listRecords } from './storage.js';
import { useSettings } from './settings.js';
import IntroScreen from './components/IntroScreen.jsx';
import TopBar from './components/TopBar.jsx';
import City3D from './components/City3D.jsx';
import VoicePanel from './components/VoicePanel.jsx';
import StatsPanel from './components/StatsPanel.jsx';
import EventCard from './components/EventCard.jsx';
import ActivePolicies from './components/ActivePolicies.jsx';
import CardHand from './components/CardHand.jsx';
import PolicyCardModal from './components/PolicyCardModal.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import YearReport from './components/YearReport.jsx';
import EndScreen from './components/EndScreen.jsx';
import GameMenu from './components/GameMenu.jsx';
import SaveSlotsModal from './components/SaveSlotsModal.jsx';
import RecordsScreen from './components/RecordsScreen.jsx';
import Toasts from './components/Toasts.jsx';
import ProjectsPanel from './components/ProjectsPanel.jsx';

// 전시용: 아무도 안 만지고 이 시간이 지나면 처음 화면으로 돌아감
const IDLE_RESET_MS = 3 * 60 * 1000;
export const SPEEDS = [1, 2, 4];

export default function App() {
  const [screen, setScreen] = useState('intro'); // intro | game | records
  const [showMenu, setShowMenu] = useState(false);
  const [slotMode, setSlotMode] = useState(null); // 'save' | 'load' | null
  const recorded = useRef(new Set());
  const [game, setGame] = useState(null);
  const [tab, setTab] = useState('city'); // city | stats
  const [showReport, setShowReport] = useState(false);
  const [openCard, setOpenCard] = useState(null); // { id, from }
  const [showSettings, setShowSettings] = useState(false);
  const [paused, setPaused] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [settings, setSettings] = useSettings();
  const lastYear = useRef(0);

  const begin = (g) => {
    lastYear.current = g.year;
    setGame(g);
    setShowMenu(false);
    setSlotMode(null);
    setTab('city');
    setShowReport(false);
    setOpenCard(null);
    setPaused(true); // 첫 해는 카드를 고를 시간을 주기 위해 멈춘 상태로 시작
    setScreen('game');
    window.scrollTo(0, 0); // 시작 화면에서 스크롤한 위치가 남지 않게
  };
  const start = (seedInput = '', years = 10) => {
    const g = createGame(seedInput, { years });
    begin({ ...g, uid: `${g.seed}-${Date.now()}` });
  };
  const loadState = (state) => begin({ ...state, uid: state.uid ?? `${state.seed}-${Date.now()}` });

  const ended = game?.status !== 'playing';
  // 창이 열려 있으면 시간이 멈춤
  const modalOpen = showReport || !!openCard || showSettings || showMenu || !!slotMode;
  const running = screen === 'game' && game && !paused && !modalOpen && !ended;

  // ⏱️ 실시간 진행: 1달씩
  useEffect(() => {
    if (!running) return undefined;
    const monthMs = (settings.yearSeconds * 1000) / 12 / speed;
    const timer = setInterval(() => setGame((g) => advanceMonth(g)), monthMs);
    return () => clearInterval(timer);
  }, [running, speed, settings.yearSeconds]);

  // 해가 바뀌면 결과 보고서 띄우고 일시정지
  useEffect(() => {
    if (!game) return;
    if (game.year > lastYear.current) {
      lastYear.current = game.year;
      if (game.status === 'playing') setShowReport(true);
    }
  }, [game]);

  // ⌨️ 단축키: Space 일시정지, 1/2/3 배속
  useEffect(() => {
    if (screen !== 'game') return undefined;
    const onKey = (e) => {
      // 슬라이더·입력칸을 조작 중일 때는 단축키 무시
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (['1', '2', '3'].includes(e.key)) {
        setSpeed(SPEEDS[Number(e.key) - 1]);
        setPaused(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen]);

  // 🏁 나라 운영이 끝나면 기록에 남김 (한 판에 한 번)
  useEffect(() => {
    if (!game || game.status === 'playing' || recorded.current.has(game.uid)) return;
    recorded.current.add(game.uid);
    addRecord(game);
  }, [game]);

  const goHome = useCallback(() => setScreen('intro'), []);
  useIdleReset(screen === 'game', goHome);

  if (screen === 'records') return <RecordsScreen settings={settings} onBack={goHome} />;
  if (screen === 'intro' || !game)
    return (
      <>
        <IntroScreen onStart={start} onLoad={() => setSlotMode('load')} onRecords={() => setScreen('records')} recordCount={listRecords().length} />
        {slotMode === 'load' && <SaveSlotsModal mode="load" onLoaded={loadState} onClose={() => setSlotMode(null)} />}
      </>
    );

  return (
    <div className="app">
      <TopBar
        game={game}
        tab={tab}
        onTab={setTab}
        paused={paused || modalOpen}
        speed={speed}
        onPause={() => setPaused((p) => !p)}
        onSpeed={(s) => {
          setSpeed(s);
          setPaused(false);
        }}
        onSettings={() => setShowSettings(true)}
        onMenu={() => setShowMenu(true)}
      />
      <Toasts news={game.news ?? []} />
      <main className="layout">
        <section className="main-view">
          {/* 3D 도시는 탭을 바꿔도 다시 만들지 않도록 숨기기만 함 */}
          <div hidden={tab !== 'city'}>
            <City3D game={game} settings={settings} speed={speed} paused={paused || modalOpen} />
          </div>
          {tab === 'stats' && (
            <div className="fade-in">
              <StatsPanel game={game} />
            </div>
          )}
        </section>
        <aside className="sidebar">
          <EventCard eventId={game.eventId} year={game.year} totalYears={game.totalYears} intensity={eventIntensity(game)} />
          <VoicePanel game={game} />
          <ActivePolicies game={game} onOpen={(id, from) => setOpenCard({ id, from })} />
          <ProjectsPanel game={game} />
        </aside>
      </main>

      {!ended && <CardHand game={game} onOpen={(id, from) => setOpenCard({ id, from })} onReroll={() => setGame((g) => rerollHand(g))} />}

      {openCard && (
        <PolicyCardModal
          key={openCard.id}
          game={game}
          id={openCard.id}
          from={openCard.from}
          onClose={() => setOpenCard(null)}
          onPlay={(id, params) => {
            setGame((g) => playCard(g, id, params));
            setOpenCard(null);
          }}
          onUpdate={(id, params) => {
            setGame((g) => updatePolicyParams(g, id, params));
            setOpenCard(null);
          }}
          onRepeal={(id) => {
            setGame((g) => repealPolicy(g, id));
            setOpenCard(null);
          }}
        />
      )}
      {showSettings && <SettingsModal settings={settings} onChange={setSettings} onClose={() => setShowSettings(false)} />}
      {showMenu && (
        <GameMenu
          game={game}
          onClose={() => setShowMenu(false)}
          onSave={() => {
            setShowMenu(false);
            setSlotMode('save');
          }}
          onLoad={() => {
            setShowMenu(false);
            setSlotMode('load');
          }}
          onRetire={() => {
            setShowMenu(false);
            setGame((g) => retireGame(g));
          }}
          onHome={() => {
            setShowMenu(false);
            goHome();
          }}
        />
      )}
      {slotMode && <SaveSlotsModal mode={slotMode} game={game} onLoaded={loadState} onClose={() => setSlotMode(null)} />}
      {showReport && game.lastReport && !ended && (
        <YearReport
          report={game.lastReport}
          nextEventId={game.eventId}
          onClose={() => {
            setShowReport(false);
            setPaused(true); // 새 손패를 볼 시간을 줌
          }}
        />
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
