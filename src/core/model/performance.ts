/** MIDI에서 온 연주 사실 (ARCHITECTURE.md §4.2). 파싱 결과이며 불변. */
export interface PerformanceNote {
  readonly id: string;
  readonly pitch: number;
  readonly onTick: number;
  readonly offTick: number;
  readonly onSec: number;
  readonly offSec: number;
  /** 0~1 */
  readonly velocity: number;
  readonly track: number;
  readonly channel: number;
}

export interface PerformanceData {
  readonly ppq: number;
  readonly notes: readonly PerformanceNote[];
  readonly tempos: readonly { readonly tick: number; readonly bpm: number }[];
  readonly timeSignatures: readonly { readonly tick: number; readonly num: number; readonly den: number }[];
  readonly keySignatures: readonly { readonly tick: number; readonly key: string; readonly mode: 'major' | 'minor' }[];
  readonly pedals: readonly { readonly tick: number; readonly cc: 64 | 66 | 67; readonly value: number }[];
  readonly tracks: readonly {
    readonly index: number;
    readonly name: string;
    readonly channel: number;
    /** GM 악기 번호 0~127 (0~7 = 피아노 계열) */
    readonly program: number;
    readonly noteCount: number;
    readonly isDrum: boolean;
  }[];
  readonly durationSec: number;
}

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T; readonly warnings: readonly string[] }
  | { readonly ok: false; readonly error: string };
