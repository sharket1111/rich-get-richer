import { DEFAULT_SETTINGS } from '../settings.js';

const SLIDERS = [
  { key: 'rotateSpeed', label: '🎥 카메라 회전 감도', min: 0.2, max: 3, step: 0.1, fmt: (v) => `${v.toFixed(1)}배` },
  { key: 'moveSpeed', label: '🏃 카메라 이동 속도', min: 0.2, max: 3, step: 0.1, fmt: (v) => `${v.toFixed(1)}배`, hint: '마우스 드래그·WASD 이동 둘 다 적용' },
  { key: 'zoomSpeed', label: '🔍 줌 속도', min: 0.2, max: 3, step: 0.1, fmt: (v) => `${v.toFixed(1)}배` },
  { key: 'bubbleCount', label: '💭 생각풍선 개수', min: 0, max: 12, step: 1, fmt: (v) => (v === 0 ? '끔' : `최대 ${v}개`) },
  { key: 'yearSeconds', label: '⏱️ 1배속 1년 길이', min: 15, max: 120, step: 5, fmt: (v) => `${v}초` },
  { key: 'musicVolume', label: '🎵 배경음악', min: 0, max: 1, step: 0.05, fmt: (v) => (v === 0 ? '끔' : `${Math.round(v * 100)}%`) },
  { key: 'sfxVolume', label: '🔊 효과음', min: 0, max: 1, step: 0.05, fmt: (v) => (v === 0 ? '끔' : `${Math.round(v * 100)}%`) },
  { key: 'dayLength', label: '🌗 하루(밤낮) 길이', min: 30, max: 300, step: 10, fmt: (v) => `${v}초` },
];

export default function SettingsModal({ settings, onChange, onClose }) {
  const set = (key, value) => onChange({ ...settings, [key]: value });
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={onClose}>
      <div className="modal settings" onClick={(e) => e.stopPropagation()}>
        <h2 id="settings-title">⚙️ 설정</h2>
        <p className="muted small">설정을 여는 동안 게임은 잠깐 멈춰요. 설정은 이 컴퓨터에 저장돼요.</p>

        <div className="settings-list">
          {SLIDERS.map((s) => (
            <label key={s.key} className="setting-row">
              <span className="setting-label">
                {s.label}
                {s.hint && <small className="muted">{s.hint}</small>}
              </span>
              <input type="range" min={s.min} max={s.max} step={s.step} value={settings[s.key]} onChange={(e) => set(s.key, Number(e.target.value))} />
              <b className="setting-value">{s.fmt(settings[s.key])}</b>
            </label>
          ))}
          <label className="setting-row check">
            <span className="setting-label">🌙 밤낮 변화</span>
            <input type="checkbox" checked={settings.dayNight} onChange={(e) => set('dayNight', e.target.checked)} />
          </label>
          <label className="setting-row check">
            <span className="setting-label">🌤️ 그림자</span>
            <input type="checkbox" checked={settings.shadows} onChange={(e) => set('shadows', e.target.checked)} />
          </label>
          <label className="setting-row check">
            <span className="setting-label">
              🐢 저사양 모드<small className="muted">화면이 버벅이면 켜세요 (해상도를 낮춤)</small>
            </span>
            <input type="checkbox" checked={settings.lowQuality} onChange={(e) => set('lowQuality', e.target.checked)} />
          </label>
        </div>

        <div className="settings-keys">
          <b>⌨️ 단축키</b>
          <span>Space 일시정지 · 1/2/3 배속 · WASD 이동 · Q/E 회전</span>
        </div>

        <div className="end-actions">
          <button className="btn-ghost" onClick={() => onChange(DEFAULT_SETTINGS)}>
            기본값으로
          </button>
          <button className="btn-primary" onClick={onClose} autoFocus>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
