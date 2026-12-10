import { useEffect, useState } from 'react';

// ⚙️ 설정 (브라우저에 저장돼서 다음에 켜도 유지됨)
export const DEFAULT_SETTINGS = {
  rotateSpeed: 1, // 카메라 회전 감도
  moveSpeed: 1, // 카메라 이동 속도
  zoomSpeed: 1, // 줌 속도
  bubbleCount: 7, // 생각풍선 최대 개수
  shadows: true, // 그림자
  lowQuality: false, // 저사양 모드 (해상도 낮춤)
  yearSeconds: 40, // 1배속일 때 1년 길이(초)
  dayNight: true, // 밤낮 변화
  dayLength: 90, // 1배속일 때 하루 길이(초)
  muted: false, // 🔇 음소거
  sfxVolume: 0.7, // 효과음 크기
  musicVolume: 0.4, // 배경음악 크기
};

const KEY = 'rich-get-richer:settings';

// 📱 폰·태블릿이면 처음부터 가볍게
const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const TOUCH_DEFAULTS = isTouch ? { lowQuality: true, shadows: false, bubbleCount: 4 } : {};

export function useSettings() {
  const [settings, setSettings] = useState(() => {
    try {
      return { ...DEFAULT_SETTINGS, ...TOUCH_DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // 저장 못 해도 게임은 계속
    }
  }, [settings]);
  return [settings, setSettings];
}
