import { describe, expect, it } from 'vitest';
import { hitRollRect, rollRects } from './roll-layout';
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

describe('hitRollRect (LIB-08: 롤에서 음 선택)', () => {
  it('점이 들어간 사각형의 음, 없으면 null', () => {
    const rects = rollRects([n('a', 60, 0, 1), n('b', 64, 0, 1)], layout, 0, { heightPx: 400, pxPerSec: 100 });
    const a = rects.find((r) => r.id === 'a')!;
    expect(hitRollRect(rects, a.x + a.w / 2, a.y + a.h / 2)?.id).toBe('a');
    expect(hitRollRect(rects, a.x + a.w / 2, a.y - 5)).toBeNull();
  });
  it('겹치면 폭이 좁은(검은 건반) 음 우선, 같으면 나중에 그린 음', () => {
    const rects = rollRects([n('w', 60, 0, 1), n('k', 61, 0, 1)], layout, 0, { heightPx: 400, pxPerSec: 100 });
    const k = rects.find((r) => r.id === 'k')!;
    expect(hitRollRect(rects, k.x + 1, k.y + 10)?.id).toBe('k');
    const twins = rollRects([n('x', 60, 0, 1), n('y', 60, 0, 1)], layout, 0, { heightPx: 400, pxPerSec: 100 });
    expect(hitRollRect(twins, twins[0]!.x + 2, twins[0]!.y + 2)?.id).toBe('y');
  });
});
