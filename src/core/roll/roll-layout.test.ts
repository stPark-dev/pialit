import { describe, expect, it } from 'vitest';
import { hitRollRect, rollRects, fingerLabelY, fingerFontPx, needsChip } from './roll-layout';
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

describe('fingerLabelY (손가락 번호 위치: 막대의 보이는 부분 가운데)', () => {
  it('막대가 다 보이면 막대 가운데', () => {
    expect(fingerLabelY(100, 60, 400)).toBe(130);
  });
  it('긴 음이 화면 위로 넘치면 보이는 부분의 가운데 (번호가 화면 밖으로 나가지 않음)', () => {
    expect(fingerLabelY(-200, 300, 400)).toBe(50); // 0~100이 보임
  });
  it('막대가 건반에 닿아 아래로 넘쳐도 보이는 부분 가운데', () => {
    expect(fingerLabelY(350, 100, 400)).toBe(375);
  });
  it('R/L 표시(막대 위쪽 16px)와 겹치지 않게, 표시가 있을 만큼 큰 막대에서는 그 아래 영역의 가운데', () => {
    expect(fingerLabelY(100, 40, 400, 16)).toBe(128); // 116~140의 가운데
  });
  it('작은 글자(좁은 막대)면 번호 상자 높이만큼만 있으면 그림 — 짧은 음에도 번호', () => {
    expect(fingerLabelY(100, 12, 400, 0, 11)).toBe(106);
    expect(fingerLabelY(100, 10, 400, 0, 11)).toBeNull();
  });
  it('보이는 부분이 번호 상자(16px)보다 작으면 그리지 않음 (화면 끝에서 잘린 번호 방지)', () => {
    expect(fingerLabelY(390, 60, 400)).toBeNull(); // 10px만 보임
    expect(fingerLabelY(-50, 60, 400)).toBeNull();
  });
  it('그릴 때는 번호 상자(±8px)가 항상 화면 안·보이는 부분 안에 들어감', () => {
    for (const [y, hgt] of [[380, 100], [-84, 100], [0, 16], [300, 200]] as const) {
      const ty = fingerLabelY(y, hgt, 400)!;
      expect(ty - 8).toBeGreaterThanOrEqual(Math.max(y, 0));
      expect(ty + 8).toBeLessThanOrEqual(Math.min(y + hgt, 400));
    }
  });
});

describe('fingerFontPx (막대 폭에 맞춘 손가락 번호 글자 크기)', () => {
  it('넉넉한 막대는 14px', () => {
    expect(fingerFontPx(20)).toBe(14);
    expect(fingerFontPx(14)).toBe(14);
  });
  it('좁은 막대(세로 폰·넓은 음역)는 폭에 맞춰 줄이되 최소 9px', () => {
    expect(fingerFontPx(11)).toBe(11);
    expect(fingerFontPx(9)).toBe(9);
    expect(fingerFontPx(7)).toBe(9);
  });
  it('검은 건반 막대처럼 아주 좁아도(3px 이상) 9px로 그림 (바탕 칩을 깔아 막대 밖으로 나가도 읽히게)', () => {
    expect(fingerFontPx(5)).toBe(9);
    expect(fingerFontPx(2)).toBeNull();
  });
});

describe('needsChip (번호가 막대보다 넓으면 바탕 칩)', () => {
  it('글자+여백이 막대보다 2px 넘게 넓을 때만', () => {
    expect(needsChip(12, 8)).toBe(true);
    expect(needsChip(10, 9)).toBe(false);
    expect(needsChip(8, 14)).toBe(false);
  });
});
