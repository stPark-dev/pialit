/**
 * 시간 구간 질의 인덱스 — 매 프레임 전체 음을 훑지 않기 위해 사용 (리뷰 MED-7).
 * 짧은 음은 시작 시각 정렬 + 최대 길이 한도로 이진 탐색, 긴 음(드묾)은 따로 선형 검사.
 */
interface Timed {
  readonly onSec: number;
  readonly offSec: number;
}

const LONG_NOTE_SEC = 4;

export class NoteTimeIndex<T extends Timed> {
  private readonly short: readonly T[];
  private readonly long: readonly T[];
  private readonly maxShort: number;
  /** 마지막 질의에서 검사한 음 수 (테스트·성능 확인용) */
  lastVisited = 0;

  constructor(notes: readonly T[]) {
    const sorted = [...notes].sort((a, b) => a.onSec - b.onSec);
    this.short = sorted.filter((n) => n.offSec - n.onSec <= LONG_NOTE_SEC);
    this.long = sorted.filter((n) => n.offSec - n.onSec > LONG_NOTE_SEC);
    this.maxShort = this.short.reduce((m, n) => Math.max(m, n.offSec - n.onSec), 0);
  }

  /** [a, b] 구간과 겹치는 음 (offSec >= a && onSec <= b), 시작 시각 순 */
  overlapping(a: number, b: number): T[] {
    const out: T[] = [];
    let visited = 0;
    for (const n of this.long) {
      visited++;
      if (n.offSec >= a && n.onSec <= b) out.push(n);
    }
    for (let i = this.lowerBound(a - this.maxShort); i < this.short.length; i++) {
      const n = this.short[i]!;
      visited++;
      if (n.onSec > b) break;
      if (n.offSec >= a) out.push(n);
    }
    this.lastVisited = visited;
    return out.sort((x, y) => x.onSec - y.onSec);
  }

  /** t 순간 울리고 있는 음 (onSec <= t < offSec) */
  sounding(t: number): T[] {
    return this.overlapping(t, t).filter((n) => n.onSec <= t && t < n.offSec);
  }

  private lowerBound(sec: number): number {
    let lo = 0;
    let hi = this.short.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.short[mid]!.onSec < sec) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}
