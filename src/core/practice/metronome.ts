/** 메트로놈 클릭 위치 (PRC-13): 박자표 분모 단위, 마디 첫 박 강조 */
import type { SongMeasure } from '../model/measures';

export interface Click {
  readonly beat: number;
  readonly accent: boolean;
}

export function metronomeClicks(measures: readonly SongMeasure[]): Click[] {
  const out: Click[] = [];
  for (const m of measures) {
    const unit = 4 / m.timeSig[1];
    for (let k = 0; k < m.timeSig[0]; k++) out.push({ beat: m.startBeat + k * unit, accent: k === 0 });
  }
  return out;
}
