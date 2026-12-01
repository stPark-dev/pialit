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

/** 마지막으로 잰 터치→소리 지연 (기기마다 다름) */
export interface LatencyResult {
  readonly ms: number;
  readonly at: number;
  /** 소리 경로: 웹(Web Audio) 또는 네이티브(AAudio, 시험) */
  readonly path?: 'web' | 'native';
  /** 네이티브 시험일 때 스트림 정보 (독점 모드·버퍼·시계 맞춤 왕복) */
  readonly native?: { readonly exclusive: boolean; readonly bufferFrames: number; readonly rttMs: number };
}
const LATENCY_KEY = 'pialit-latency';
export function getLatencyResult(): LatencyResult | null {
  try {
    const v = JSON.parse(read(LATENCY_KEY) ?? 'null') as LatencyResult | null;
    return v && Number.isFinite(v.ms) && Number.isFinite(v.at) ? v : null;
  } catch {
    return null;
  }
}
export const setLatencyResult = (r: LatencyResult): void => write(LATENCY_KEY, JSON.stringify(r));
