/**
 * 피아노 독주 편곡인지 판단 (비피아노 MIDI 경고).
 * 합주·관현악 MIDI를 두 손에 억지로 나누면 손 구분·운지가 크게 틀리므로 미리 알린다.
 * 근거 두 가지 (어느 하나면 경고):
 *  - 피아노 계열이 아닌 악기(GM 8번 이상) 트랙의 음이 전체의 20% 이상
 *  - 두 손(최대 10음)으로 칠 수 없는 동시 시작(30ms 안 11음 이상)이 3곳 이상
 * 악기 번호를 비워 둔(0번) 합주 파일은 두 번째 근거로만 잡힌다.
 */
import type { PerformanceData } from './performance';

export interface PianoFit {
  /** 드럼을 뺀 음 중 피아노 계열이 아닌 악기 트랙의 음 비율 (0~1) */
  readonly nonPianoShare: number;
  /** 11음 이상이 동시에 시작하는 곳의 수 */
  readonly overloadedOnsets: number;
  readonly likelyNotPiano: boolean;
}

const PIANO_PROGRAMS_MAX = 7;
const NON_PIANO_SHARE = 0.2;
const TWO_HANDS_MAX = 10;
const OVERLOADED_MIN = 3;
const CHORD_WINDOW_SEC = 0.03;

export function assessPianoFit(perf: PerformanceData): PianoFit {
  const program = new Map(perf.tracks.map((t) => [t.index, t.program]));
  const notes = perf.notes;
  if (notes.length === 0) return { nonPianoShare: 0, overloadedOnsets: 0, likelyNotPiano: false };
  const nonPiano = notes.filter((n) => (program.get(n.track) ?? 0) > PIANO_PROGRAMS_MAX).length;
  const nonPianoShare = nonPiano / notes.length;
  const overloadedOnsets = countOverloaded(notes);
  return {
    nonPianoShare,
    overloadedOnsets,
    likelyNotPiano: nonPianoShare >= NON_PIANO_SHARE || overloadedOnsets >= OVERLOADED_MIN,
  };
}

/** 시작 시각을 30ms 묶음으로 자르고, 서로 다른 음높이가 11개 이상인 묶음 수 (두 트랙이 겹쳐 친 같은 음은 한 건반) */
function countOverloaded(notes: readonly { readonly onSec: number; readonly pitch: number }[]): number {
  const sorted = [...notes].sort((a, b) => a.onSec - b.onSec);
  let count = 0;
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j]!.onSec - sorted[i]!.onSec <= CHORD_WINDOW_SEC) j++;
    if (new Set(sorted.slice(i, j).map((n) => n.pitch)).size > TWO_HANDS_MAX) count++;
    i = j;
  }
  return count;
}

export function pianoFitWarning(fit: PianoFit): string | null {
  if (!fit.likelyNotPiano) return null;
  const reasons: string[] = [];
  if (fit.nonPianoShare >= NON_PIANO_SHARE) reasons.push(`피아노가 아닌 악기 트랙이 섞여 있음 (음의 ${Math.round(fit.nonPianoShare * 100)}%)`);
  if (fit.overloadedOnsets >= OVERLOADED_MIN) reasons.push(`두 손으로 칠 수 없는 동시 화음 ${fit.overloadedOnsets}곳`);
  return `피아노 독주 편곡이 아닐 수 있습니다: ${reasons.join(', ')} — 손 구분·운지가 부정확할 수 있어요`;
}
