/** 악보 표현 데이터 (ARCHITECTURE.md §4.2). 시간 단위: 박 = 4분음표. */
import type { Finger } from '../fingering/types';

export interface NotatedNote {
  readonly id: string;
  readonly midi: number;
  readonly spelling: { readonly step: string; readonly alter: number; readonly octave: number };
  readonly measureIndex: number;
  /** 전체 보표 번호 (1부터). 피아노 대보표: 1 = 높은음, 2 = 낮은음 */
  readonly staff: number;
  readonly voice: string;
  readonly onsetBeats: number;
  readonly durationBeats: number;
  readonly tie?: 'start' | 'stop' | 'both';
  readonly chord: boolean;
  readonly sourceFingering?: Finger;
}

export interface Measure {
  readonly index: number;
  readonly number: string;
  readonly startBeat: number;
  readonly lengthBeats: number;
  readonly timeSig: readonly [number, number];
  readonly keyFifths: number;
}

export interface NotationScore {
  readonly title?: string;
  readonly composer?: string;
  readonly measures: readonly Measure[];
  readonly notes: readonly NotatedNote[];
  readonly tempos: readonly { readonly beat: number; readonly bpm: number }[];
  readonly staves: number;
}
