import { DEFAULT_PARAMS } from '../core/fingering/cost';
import type { SongFingering } from '../core/fingering/song-fingering';
import type { SongNote } from '../core/model/song';
import type { Finger } from '../core/fingering/types';

export interface FingeringJob {
  readonly promise: Promise<SongFingering>;
  /** Worker를 종료한다. promise는 더 이상 settle되지 않는다 */
  cancel(): void;
}

/** 운지 계산을 Web Worker에서 실행 (FNG-14) */
export function computeFingering(
  notes: readonly SongNote[],
  scoreFingers: Readonly<Record<string, Finger>> = {},
  userFingers: Readonly<Record<string, Finger>> = {},
): FingeringJob {
  const w = new Worker(new URL('../workers/fingering.worker.ts', import.meta.url), { type: 'module' });
  const promise = new Promise<SongFingering>((resolve, reject) => {
    w.onmessage = (e: MessageEvent<{ ok: boolean; result?: SongFingering; error?: string }>) => {
      w.terminate();
      if (e.data.ok && e.data.result) resolve(e.data.result);
      else reject(new Error(e.data.error ?? '운지 계산 실패'));
    };
    w.onerror = (e) => {
      w.terminate();
      reject(new Error(`운지 계산 Worker 오류: ${e.message}`));
    };
  });
  w.postMessage({ notes, params: DEFAULT_PARAMS, scoreFingers, userFingers });
  return { promise, cancel: () => w.terminate() };
}
