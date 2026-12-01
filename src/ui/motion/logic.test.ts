// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closeTopOverlay, pushOverlay, sheetShouldDismiss, readStat, saveStat, clearStats, hasOpenOverlay } from './logic';

describe('바텀시트 드래그 닫기 판단', () => {
  it('충분히 끌어내리거나(시트 높이의 30% 또는 120px) 빠르게 내리면 닫힘', () => {
    expect(sheetShouldDismiss({ offsetY: 130, velocityY: 0, height: 600 })).toBe(true);
    expect(sheetShouldDismiss({ offsetY: 100, velocityY: 0, height: 300 })).toBe(true); // 30% 넘음
    expect(sheetShouldDismiss({ offsetY: 20, velocityY: 900, height: 600 })).toBe(true);
  });
  it('조금 끌었다 놓거나 위로 밀면 제자리로', () => {
    expect(sheetShouldDismiss({ offsetY: 40, velocityY: 100, height: 600 })).toBe(false);
    expect(sheetShouldDismiss({ offsetY: -50, velocityY: -900, height: 600 })).toBe(false);
  });
});

describe('오버레이 스택 (안드로이드 뒤로 가기는 가장 위 시트부터 닫음)', () => {
  beforeEach(() => {
    while (closeTopOverlay());
  });
  it('열린 순서의 역순으로 닫고, 없으면 false', () => {
    const a = vi.fn();
    const b = vi.fn();
    pushOverlay(a);
    pushOverlay(b);
    expect(hasOpenOverlay()).toBe(true);
    expect(closeTopOverlay()).toBe(true);
    expect(b).toHaveBeenCalledOnce();
    expect(a).not.toHaveBeenCalled();
    expect(closeTopOverlay()).toBe(true);
    expect(a).toHaveBeenCalledOnce();
    expect(closeTopOverlay()).toBe(false);
  });
  it('시트가 스스로 닫히면 스택에서 빠짐', () => {
    const a = vi.fn();
    const pop = pushOverlay(a);
    pop();
    expect(hasOpenOverlay()).toBe(false);
    expect(closeTopOverlay()).toBe(false);
    expect(a).not.toHaveBeenCalled();
  });
});

describe('통계 숫자 보간 시작값 (DESIGN.md §5.4.2: 실제 값이 바뀔 때만, 재진입마다 재생하지 않음)', () => {
  beforeEach(() => localStorage.clear());
  it('처음 본 값은 보간 없이 그 값에서 시작', () => {
    expect(readStat('week', 12)).toBe(12);
  });
  it('저장한 값과 같으면 보간 없음, 바뀌면 지난번 값에서 시작 (읽기는 저장하지 않음 — 렌더 중 호출해도 안전)', () => {
    saveStat('week', 12);
    expect(readStat('week', 12)).toBe(12);
    expect(readStat('week', 20)).toBe(12);
    expect(readStat('week', 20)).toBe(12);
    saveStat('week', 20);
    expect(readStat('week', 20)).toBe(20);
  });
  it('전체 초기화 뒤에는 기억한 값을 지워 예전 값에서 보간하지 않음', () => {
    saveStat('week-count', 30);
    localStorage.setItem('other', 'x');
    clearStats();
    expect(readStat('week-count', 3)).toBe(3);
    expect(localStorage.getItem('other')).toBe('x');
  });
});
