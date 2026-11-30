import { describe, expect, it } from 'vitest';
import { rollRects } from './roll-layout';
import { keyboardLayout, keyRect } from '../keyboard/layout';
import type { SongNote } from '../model/song';

const n = (id: string, midi: number, onSec: number, offSec: number): SongNote => ({
  id, midi, onSec, offSec, beat: onSec * 2, durationBeats: (offSec - onSec) * 2, velocity: 0.7, hand: 'R',
});
const layout = keyboardLayout(48, 84, 700);

describe('rollRects (PRC-20, 21)', () => {
  it('현재 시각에 시작하는 음의 아랫변 = 롤 바닥, 길이 = 지속시간 × pxPerSec', () => {
    const [r] = rollRects([n('a', 60, 2, 2.5)], layout, 2, { heightPx: 400, pxPerSec: 100 });
    expect(r!.y + r!.h).toBeCloseTo(400);
    expect(r!.h).toBeCloseTo(50);
  });
  it('x 위치·폭이 건반과 정확히 일치 (오차 ≤ 0.5px)', () => {
    for (const m of [48, 49, 60, 61, 66, 84]) {
      const [r] = rollRects([n('a', m, 0, 1)], layout, 0, { heightPx: 400, pxPerSec: 100 });
      const k = keyRect(layout, m)!;
      expect(Math.abs(r!.x - k.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(r!.w - k.width)).toBeLessThanOrEqual(0.5);
    }
  });
  it('화면 밖(이미 지나감 / 아직 먼 미래 / 건반 범위 밖) 음은 제외', () => {
    const notes = [n('past', 60, 0, 1), n('now', 60, 4.5, 5.5), n('far', 60, 20, 21), n('out', 30, 5, 6)];
    const ids = rollRects(notes, layout, 5, { heightPx: 400, pxPerSec: 100 }).map((r) => r.id);
    expect(ids).toEqual(['now']);
  });
  it('미래 음은 위에, 이미 눌린 음은 바닥 아래로 일부 지나감', () => {
    const [r] = rollRects([n('a', 60, 3, 4)], layout, 2, { heightPx: 400, pxPerSec: 100 });
    expect(r!.y + r!.h).toBeCloseTo(300);
  });
});

describe('rollRects + NoteTimeIndex', () => {
  it('인덱스를 넘겨도 배열과 같은 결과', async () => {
    const { NoteTimeIndex } = await import('../model/time-index');
    const notes = Array.from({ length: 200 }, (_, i) => n(`n${i}`, 48 + (i % 30), i * 0.2, i * 0.2 + 0.3));
    const a = rollRects(notes, layout, 10, { heightPx: 400, pxPerSec: 100 }).map((r) => r.id);
    const b = rollRects(new NoteTimeIndex(notes), layout, 10, { heightPx: 400, pxPerSec: 100 }).map((r) => r.id);
    expect(b).toEqual(a);
  });
});
