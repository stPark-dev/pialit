import { describe, expect, it } from 'vitest';
import { hitRollRect, rollRects, fingerLabelY, fingerFontPx } from './roll-layout';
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

describe('fingerLabelY (손가락 번호 위치: 막대의 보이는 부분 아래쪽 끝 바로 위 — 레퍼런스 디자인)', () => {
  it('막대가 다 보이면 아래 끝에서 상자 반 높이 + 3px 위', () => {
    expect(fingerLabelY(100, 60, 400, 0, 16)).toBe(149); // 160 - 8 - 3
  });
  it('막대가 건반 쪽으로 넘쳐도 보이는 부분(캔버스 아래 끝) 기준', () => {
    expect(fingerLabelY(350, 100, 400, 0, 16)).toBe(389);
  });
  it('긴 음이 화면 위로 넘쳐도 아래 끝 기준 (번호는 늘 연주할 순간 쪽에)', () => {
    expect(fingerLabelY(-200, 300, 400, 0, 16)).toBe(89);
  });
  it('짧은 막대는 상자가 들어갈 만큼만 있으면 막대 안에 맞춤', () => {
    expect(fingerLabelY(100, 18, 400, 0, 16)).toBe(108); // 위 끝 + 8 이상 유지
  });
  it('글자보다 짧은 막대(짧은 음)도 막대 가운데에 — 외곽선 덕에 막대 밖으로 나가도 읽힘. 8px 미만이면 생략 (번호끼리 겹침은 그릴 때 건너뜀)', () => {
    expect(fingerLabelY(100, 13, 400, 0, 16)).toBe(106.5);
    expect(fingerLabelY(100, 9, 400, 0, 16)).toBe(104.5);
    expect(fingerLabelY(100, 7, 400, 0, 16)).toBeNull();
  });
  it('그릴 때는 번호 상자가 항상 캔버스 안 (짧은 막대가 건반 쪽·위쪽 끝에 걸려도 잘리지 않게)', () => {
    for (const [y, hgt] of [[386, 40], [-30, 44], [0, 16], [380, 100], [-84, 100], [300, 200]] as const) {
      const ty = fingerLabelY(y, hgt, 400, 0, 16);
      if (ty === null) continue;
      expect(ty - 8).toBeGreaterThanOrEqual(0);
      expect(ty + 8).toBeLessThanOrEqual(400);
    }
    expect(fingerLabelY(386, 40, 400, 0, 16)).toBe(392); // 보이는 386~400 → 가운데 393을 캔버스 안으로
  });
  it('R/L 표시 영역(위쪽 16px)과는 겹치지 않음 (실제로 R/L을 그리는 34px 이상 막대)', () => {
    expect(fingerLabelY(100, 34, 400, 16, 17)).toBe(124.5); // 134-8.5-3 ≥ 116+8.5
    expect(fingerLabelY(100, 40, 400, 16, 17)).toBe(128.5);
  });
});

describe('fingerFontPx (손가락 번호 글자 크기)', () => {
  it('보통 15px, 아주 좁은 막대(세로 폰·검은 건반)는 조금 작게(최소 12px) — 외곽선이 있어 막대 밖으로 나가도 읽힘', () => {
    expect(fingerFontPx(20)).toBe(15);
    expect(fingerFontPx(12)).toBe(14);
    expect(fingerFontPx(5)).toBe(12);
  });
  it('3px 미만 막대에는 그리지 않음', () => {
    expect(fingerFontPx(2)).toBeNull();
  });
});
