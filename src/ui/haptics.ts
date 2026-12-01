/**
 * 햅틱 (DESIGN.md §5.4.3): 선택·정답·완료처럼 의미 있는 행동에만. 오답·건반 입력에는 쓰지 않는다.
 * 안드로이드 앱은 Capacitor Haptics, 웹은 navigator.vibrate(지원 시). 실패는 삼킨다.
 */
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { getHapticsEnabled } from './device-prefs';

export type HapticKind = 'selection' | 'correct' | 'complete';

interface HapticsPlugin {
  selectionStart(): Promise<void>;
  selectionChanged(): Promise<void>;
  selectionEnd(): Promise<void>;
  impact(o: { style: 'LIGHT' | ImpactStyle }): Promise<void>;
  notification(o: { type: 'SUCCESS' | NotificationType }): Promise<void>;
}

export function createHaptics(d: {
  isNative: () => boolean;
  plugin: HapticsPlugin;
  vibrate: ((pattern: number | number[]) => boolean) | undefined;
  enabled: () => boolean;
}) {
  return async (kind: HapticKind): Promise<void> => {
    if (!d.enabled()) return;
    try {
      if (d.isNative()) {
        if (kind === 'selection') {
          // 안드로이드 구현은 selectionStart를 먼저 불러야 selectionChanged가 진동한다
          await d.plugin.selectionStart();
          await d.plugin.selectionChanged();
          await d.plugin.selectionEnd();
        }
        else if (kind === 'correct') await d.plugin.impact({ style: 'LIGHT' });
        else await d.plugin.notification({ type: 'SUCCESS' });
        return;
      }
      d.vibrate?.(kind === 'complete' ? [12, 60, 18] : kind === 'correct' ? 10 : 6);
    } catch {
      /* 햅틱 실패는 무시 — 시각 피드백이 항상 함께 있음 */
    }
  };
}

export const haptic = createHaptics({
  isNative: () => Capacitor.isNativePlatform(),
  plugin: Haptics as unknown as HapticsPlugin,
  vibrate: typeof navigator !== 'undefined' && 'vibrate' in navigator ? (p) => navigator.vibrate(p) : undefined,
  enabled: getHapticsEnabled,
});
