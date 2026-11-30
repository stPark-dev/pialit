import { describe, expect, it, vi } from 'vitest';
import { InputHub } from './input-hub';

const on = (pitch: number, source: 'virtual' | 'webmidi' = 'virtual') => ({ type: 'noteon' as const, pitch, velocity: 0.8, time: 0, source });
const off = (pitch: number, source: 'virtual' | 'webmidi' = 'virtual') => ({ type: 'noteoff' as const, pitch, velocity: 0, time: 0, source });

describe('InputHub (GEN-03)', () => {
  it('구독자에게 이벤트 전달, 해제 후에는 전달 안 됨', () => {
    const hub = new InputHub();
    const cb = vi.fn();
    const unsub = hub.subscribe(cb);
    hub.emit(on(60));
    unsub();
    hub.emit(off(60));
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it('이미 눌린 음의 중복 noteon, 안 눌린 음의 noteoff는 무시 (채터링)', () => {
    const hub = new InputHub();
    const cb = vi.fn();
    hub.subscribe(cb);
    hub.emit(on(60));
    hub.emit(on(60));
    hub.emit(off(61));
    expect(cb).toHaveBeenCalledTimes(1);
    expect([...hub.held()]).toEqual([60]);
  });
  it('입력 소스가 달라도 같은 이벤트 형식 (소스별로 눌림 추적)', () => {
    const hub = new InputHub();
    const cb = vi.fn();
    hub.subscribe(cb);
    hub.emit(on(60, 'virtual'));
    hub.emit(on(60, 'webmidi'));
    expect(cb).toHaveBeenCalledTimes(2);
  });
  it('잘못된 음높이·velocity 거부', () => {
    const hub = new InputHub();
    expect(() => hub.emit(on(128))).toThrow();
    expect(() => hub.emit({ ...on(60), velocity: 2 })).toThrow();
  });
  it('releaseAll: 눌린 음 모두 noteoff', () => {
    const hub = new InputHub();
    const cb = vi.fn();
    hub.emit(on(60));
    hub.emit(on(64));
    hub.subscribe(cb);
    hub.releaseAll('virtual', 0);
    expect(cb.mock.calls.map((c) => c[0].pitch).sort()).toEqual([60, 64]);
    expect(hub.held().size).toBe(0);
  });
});
