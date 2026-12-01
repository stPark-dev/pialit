import { describe, expect, it } from 'vitest';
import { clockOffsetMs } from './clock-sync';

describe('clockOffsetMs (네이티브 시계 ↔ 웹 시계 맞추기)', () => {
  it('왕복 시간이 가장 짧은 샘플의 중간 시각으로 차이를 잰다', () => {
    // 실제 차이 1000ms: 네이티브 = 웹 + 1000
    const samples = [
      { sent: 0, received: 20, nativeMs: 1015 }, // 왕복 20ms, 중간 10 → 1005 (부정확)
      { sent: 100, received: 104, nativeMs: 1102 }, // 왕복 4ms, 중간 102 → 1000
      { sent: 200, received: 230, nativeMs: 1205 },
    ];
    expect(clockOffsetMs(samples)).toEqual({ offsetMs: 1000, rttMs: 4 });
  });
  it('왕복 시간이 같은 샘플이 여럿이면 처음 것 (오차 범위 = 왕복 시간)', () => {
    const r = clockOffsetMs([
      { sent: 0, received: 2, nativeMs: 501 },
      { sent: 10, received: 12, nativeMs: 520 },
    ]);
    expect(r).toEqual({ offsetMs: 500, rttMs: 2 });
  });
  it('샘플이 없으면 오류', () => {
    expect(() => clockOffsetMs([])).toThrow();
  });
});
