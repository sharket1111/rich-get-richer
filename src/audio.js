// 🔊 효과음 + 🎵 배경음악: 소리 파일 없이 Web Audio로 직접 합성 (저작권 걱정 없음, 용량 0)
// 브라우저는 사용자가 한 번 클릭해야 소리를 낼 수 있어서, 첫 클릭 때 시작함

let ctx = null;
let master = null;
let sfxBus = null;
let musicBus = null;
let settings = { muted: false, sfxVolume: 0.7, musicVolume: 0.4 };
let mood = 'day'; // day | night
let musicTimer = null;
let nextBeat = 0;
let step = 0;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus = ctx.createGain();
  // 배경음악은 살짝 뭉개서 부드럽게
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400;
  musicBus.connect(lp);
  lp.connect(master);
  applyVolumes();
  return ctx;
}

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(settings.muted ? 0 : 1, t, 0.05);
  sfxBus.gain.setTargetAtTime(settings.sfxVolume, t, 0.05);
  musicBus.gain.setTargetAtTime(settings.musicVolume * 0.5, t, 0.3);
}

export function setAudioSettings(next) {
  settings = { ...settings, ...next };
  applyVolumes();
  if (settings.musicVolume > 0 && !settings.muted) startMusic();
}

// 첫 사용자 입력에서 오디오를 깨움
export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  startMusic();
}

// ───────── 효과음 ─────────

function tone({ freq = 440, to, type = 'sine', dur = 0.15, vol = 0.3, delay = 0, attack = 0.005 }) {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(sfxBus);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise({ dur = 0.15, vol = 0.2, delay = 0, from = 2000, to = 500 }) {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime + delay;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(sfxBus);
  src.start(t);
}

const SOUNDS = {
  click: () => tone({ freq: 660, dur: 0.06, vol: 0.12, type: 'triangle' }),
  open: () => tone({ freq: 520, to: 780, dur: 0.12, vol: 0.15, type: 'triangle' }),
  deal: () => [0, 1, 2, 3, 4, 5].forEach((i) => noise({ dur: 0.07, vol: 0.12, delay: i * 0.08, from: 3000, to: 1200 })),
  play: () => {
    noise({ dur: 0.18, vol: 0.25, from: 1500, to: 300 });
    tone({ freq: 220, to: 110, dur: 0.25, vol: 0.35, type: 'sine', delay: 0.05 });
  },
  passed: () => [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.25, vol: 0.18, type: 'triangle', delay: i * 0.09 })),
  amended: () => [523, 659, 587].forEach((f, i) => tone({ freq: f, dur: 0.25, vol: 0.18, type: 'triangle', delay: i * 0.1 })),
  rejected: () => {
    tone({ freq: 196, to: 98, dur: 0.5, vol: 0.25, type: 'sawtooth' });
    tone({ freq: 185, to: 92, dur: 0.5, vol: 0.15, type: 'square', delay: 0.02 });
  },
  tick: () => tone({ freq: 1200, dur: 0.02, vol: 0.05, type: 'square' }),
  fanfare: () => {
    [392, 523, 659, 784].forEach((f, i) => tone({ freq: f, dur: 0.35, vol: 0.18, type: 'triangle', delay: i * 0.12 }));
    tone({ freq: 1047, dur: 0.7, vol: 0.15, type: 'triangle', delay: 0.5 });
  },
  achievement: () => [784, 988, 1175, 1568].forEach((f, i) => tone({ freq: f, dur: 0.4, vol: 0.14, type: 'sine', delay: i * 0.07 })),
  news: () => [880, 1320].forEach((f, i) => tone({ freq: f, dur: 0.18, vol: 0.1, type: 'sine', delay: i * 0.1 })),
  bad: () => [330, 262].forEach((f, i) => tone({ freq: f, dur: 0.3, vol: 0.16, type: 'triangle', delay: i * 0.15 })),
};

export function sfx(name) {
  if (settings.muted || !ctx) return;
  SOUNDS[name]?.();
}

// ───────── 🎵 배경음악 (자동 작곡) ─────────
// 낮: 밝은 장조 진행 + 통통 튀는 아르페지오 / 밤: 느린 단조 패드

const PROGRESSIONS = {
  day: [
    [261.63, 329.63, 392.0], // C
    [220.0, 261.63, 329.63], // Am
    [174.61, 220.0, 261.63], // F
    [196.0, 246.94, 293.66], // G
  ],
  night: [
    [220.0, 261.63, 329.63], // Am
    [174.61, 220.0, 261.63], // F
    [261.63, 329.63, 392.0], // C
    [196.0, 246.94, 293.66], // G
  ],
};

function pad(freqs, t, dur) {
  for (const f of freqs) {
    for (const detune of [-6, 6]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = f / 2;
      osc.detune.value = detune;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.025, t + dur * 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(musicBus);
      osc.start(t);
      osc.stop(t + dur + 0.1);
    }
  }
}

function pluck(f, t, vol = 0.06) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = f;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
  osc.connect(g);
  g.connect(musicBus);
  osc.start(t);
  osc.stop(t + 0.45);
}

function scheduleMusic() {
  if (!ctx) return;
  const beat = mood === 'night' ? 0.75 : 0.42; // 한 박 길이(초)
  while (nextBeat < ctx.currentTime + 1.2) {
    const prog = PROGRESSIONS[mood];
    const chord = prog[Math.floor(step / 8) % prog.length];
    if (step % 8 === 0) pad(chord, nextBeat, beat * 8);
    if (mood === 'day') {
      const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
      if (step % 8 !== 5) pluck(chord[pattern[step % 8]] * 2, nextBeat, 0.05);
    } else if (step % 4 === 0) {
      pluck(chord[(step / 4) % 3] * 2, nextBeat, 0.035);
    }
    nextBeat += beat;
    step++;
  }
}

function startMusic() {
  if (!ctx || musicTimer || settings.musicVolume <= 0) return;
  nextBeat = ctx.currentTime + 0.1;
  musicTimer = setInterval(scheduleMusic, 300);
}

export function setMusicMood(next) {
  mood = next === 'night' ? 'night' : 'day';
}
