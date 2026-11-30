import { describe, expect, it } from 'vitest';
import { NoteTimeIndex } from './time-index';
import type { SongNote } from './song';

const n = (id: string, onSec: number, offSec: number): SongNote => ({ id, midi: 60, onSec, offSec, beat: 0, durationBeats: 1, velocity: 1, hand: 'R' });

describe('리뷰 MED-7: 시간 구간 인덱스', () => {
  const notes = [n('long', 0, 100), ...Array.from({ length: 1000 }, (_, i) => n(`s${i}`, i * 0.1, i * 0.1 + 0.05))];
  const idx = new NoteTimeIndex(notes);
  it('구간과 겹치는 음 = 전수 검사 결과와 동일 (오래 전에 시작한 긴 음 포함)', () => {
    for (const [a, b] of [[0, 1], [50, 52.5], [99.9, 120], [-5, -1]] as const) {
      const naive = notes.filter((x) => x.offSec >= a && x.onSec <= b).map((x) => x.id).sort();
      expect(idx.overlapping(a, b).map((x) => x.id).sort()).toEqual(naive);
    }
  });
  it('sounding(t): 그 순간 울리는 음', () => {
    expect(idx.sounding(50.02).map((x) => x.id).sort()).toEqual(['long', 's500']);
  });
  it('검사하는 음 수가 전체보다 훨씬 적음', () => {
    idx.overlapping(50, 52);
    expect(idx.lastVisited).toBeLessThan(100);
  });
});
