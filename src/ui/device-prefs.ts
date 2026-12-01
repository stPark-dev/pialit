/**
 * 기기별 표시 설정 (테마처럼 localStorage): 동작 줄이기, 햅틱. 저장소가 막혀도 기본값으로 동작한다.
 * 동작 줄이기 'reduce'면 html에 .reduce-motion — CSS(motion-ok 변형)와 Motion(MotionConfig)이 함께 읽는다.
 */
export type MotionPref = 'system' | 'reduce';
const MOTION_KEY = 'pialit-motion';
const HAPTICS_KEY = 'pialit-haptics';

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* 저장 불가 — 이번 실행에만 적용 */
  }
};

export const getMotionPref = (): MotionPref => (read(MOTION_KEY) === 'reduce' ? 'reduce' : 'system');

export function applyMotionPref(pref: MotionPref): void {
  document.documentElement.classList.toggle('reduce-motion', pref === 'reduce');
}

export function setMotionPref(pref: MotionPref): void {
  write(MOTION_KEY, pref === 'reduce' ? 'reduce' : null);
  applyMotionPref(pref);
  window.dispatchEvent(new Event('pialit-motion'));
}

export const getHapticsEnabled = (): boolean => read(HAPTICS_KEY) !== 'off';
export const setHapticsEnabled = (on: boolean): void => write(HAPTICS_KEY, on ? null : 'off');
