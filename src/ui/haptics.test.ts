import { describe, expect, it, vi } from 'vitest';
import { createHaptics } from './haptics';

const deps = (over: Partial<Parameters<typeof createHaptics>[0]> = {}) => {
  const calls: string[] = [];
  const rec = (n: string) => vi.fn(async () => void calls.push(n));
  const plugin = { selectionStart: rec('start'), selectionChanged: rec('changed'), selectionEnd: rec('end'), impact: vi.fn(async () => {}), notification: vi.fn(async () => {}) };
  const vibrate = vi.fn(() => true);
  return { plugin, calls, vibrate, h: createHaptics({ isNative: () => true, plugin, vibrate, enabled: () => true, ...over }) };
};

describe('햅틱 (DESIGN.md §5.4.3: 의미 있는 행동에만, 설정·지원 확인)', () => {
  it('안드로이드 앱: 선택·정답·완료를 네이티브 햅틱으로', async () => {
    const { plugin, calls, h } = deps();
    await h('selection');
    await h('correct');
    await h('complete');
    // 안드로이드 구현은 selectionStart 없이 selectionChanged만 부르면 진동하지 않는다 (리뷰 H3)
    expect(calls).toEqual(['start', 'changed', 'end']);
    expect(plugin.impact).toHaveBeenCalledWith({ style: 'LIGHT' });
    expect(plugin.notification).toHaveBeenCalledWith({ type: 'SUCCESS' });
  });
  it('웹: navigator.vibrate로 짧게', async () => {
    const { vibrate, plugin, h } = deps({ isNative: () => false });
    await h('correct');
    expect(vibrate).toHaveBeenCalledWith(10);
    expect(plugin.impact).not.toHaveBeenCalled();
  });
  it('웹에서 진동을 지원하지 않으면 아무것도 하지 않음 (시각 피드백이 대신)', async () => {
    const { h } = deps({ isNative: () => false, vibrate: undefined });
    await expect(h('complete')).resolves.toBeUndefined();
  });
  it('설정에서 끄면 진동하지 않음', async () => {
    const { plugin, vibrate, h } = deps({ enabled: () => false });
    await h('complete');
    expect(plugin.notification).not.toHaveBeenCalled();
    expect(vibrate).not.toHaveBeenCalled();
  });
  it('플러그인 오류는 삼킨다 (햅틱 실패가 학습 흐름을 막지 않음)', async () => {
    const { h } = deps({ plugin: { selectionStart: async () => {}, selectionChanged: async () => { throw new Error('x'); }, selectionEnd: async () => {}, impact: async () => {}, notification: async () => {} } });
    await expect(h('selection')).resolves.toBeUndefined();
  });
});
