export interface TempoPoint {
  readonly beat: number;
  readonly bpm: number;
}

interface Segment extends TempoPoint {
  readonly sec: number;
}

/** 박(4분음표 단위) ↔ 초 변환. 템포 변화 구간을 정확히 적분한다. */
export class TempoMap {
  private readonly segs: readonly Segment[];

  constructor(points: readonly TempoPoint[]) {
    if (points.length === 0) throw new Error('템포 정보가 비어 있습니다');
    if (points.some((p) => !Number.isFinite(p.beat))) throw new Error('템포 위치(박)는 유한한 수여야 합니다');
    const sorted = [...points].sort((a, b) => a.beat - b.beat);
    if (sorted[0]!.beat !== 0) throw new Error('첫 템포는 0박에서 시작해야 합니다');
    const segs: Segment[] = [];
    for (const p of sorted) {
      if (!(Number.isFinite(p.bpm) && p.bpm > 0)) throw new Error(`잘못된 템포 값: ${p.bpm}`);
      const prev = segs[segs.length - 1];
      const sec = prev ? prev.sec + ((p.beat - prev.beat) * 60) / prev.bpm : 0;
      segs.push({ beat: p.beat, bpm: p.bpm, sec });
    }
    this.segs = segs;
  }

  secondsAt(beat: number): number {
    const s = this.findBy((x) => x.beat <= beat);
    return s.sec + ((beat - s.beat) * 60) / s.bpm;
  }

  beatAt(sec: number): number {
    const s = this.findBy((x) => x.sec <= sec);
    return s.beat + ((sec - s.sec) * s.bpm) / 60;
  }

  /** 조건을 만족하는 마지막 구간 (이진 탐색, 없으면 첫 구간) */
  private findBy(pred: (s: Segment) => boolean): Segment {
    let lo = 0;
    let hi = this.segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pred(this.segs[mid]!)) lo = mid;
      else hi = mid - 1;
    }
    return this.segs[lo]!;
  }
}
