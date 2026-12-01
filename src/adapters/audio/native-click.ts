/**
 * 지연 측정 시험용 네이티브 저지연 딸깍 소리 (android/app/src/main/cpp/lowlatency.c, AAudio).
 * 네이티브 시계(CLOCK_MONOTONIC ns)를 웹 시계(performance.now ms)로 옮겨, 웹 경로와 같은 방식으로 지연을 잰다.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { clockOffsetMs, type ClockSample } from '../../core/latency/clock-sync';

interface LowLatencyClick {
  start(): Promise<{ info: string }>;
  now(): Promise<{ nanos: string }>;
  scheduleClicks(o: { count: number; periodMs: number; leadMs: number }): Promise<{ clickNanos: string[] }>;
  cancel(): Promise<void>;
  latency(): Promise<{ outputMs: number }>;
  stop(): Promise<void>;
}

const plugin = registerPlugin<LowLatencyClick>('LowLatencyClick');

export const nativeClickAvailable = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LowLatencyClick');

/** ns 문자열 → ms (정밀도 손실 없이) */
const nsToMs = (ns: string) => {
  const b = BigInt(ns);
  return Number(b / 1_000_000n) + Number(b % 1_000_000n) / 1e6;
};

export interface NativeStreamInfo {
  readonly exclusive: boolean;
  readonly lowLatency: boolean;
  readonly bufferFrames: number;
  readonly sampleRate: number;
  readonly xruns: number;
}

export interface NativeProbe {
  /** 각 딸깍 소리를 렌더링에 넣는 시각 (performance.now 기준 ms) */
  readonly clicks: number[];
  readonly info: NativeStreamInfo;
  /** 시계 맞춤 왕복 시간 — 결과의 오차 범위(최대 절반) */
  readonly rttMs: number;
}

export async function nativeProbeClicks(count: number, periodSec: number): Promise<NativeProbe> {
  const { info: raw } = await plugin.start();
  const parsed = JSON.parse(raw) as Partial<NativeStreamInfo> & { error?: string };
  if (parsed.error) throw new Error(`네이티브 소리를 켜지 못했습니다 (${parsed.error})`);
  const info = parsed as NativeStreamInfo;
  const samples: ClockSample[] = [];
  for (let i = 0; i < 15; i++) {
    const sent = performance.now();
    const { nanos } = await plugin.now();
    samples.push({ sent, received: performance.now(), nativeMs: nsToMs(nanos) });
  }
  const { offsetMs, rttMs } = clockOffsetMs(samples);
  if (rttMs > 8) throw new Error(`시계 맞춤이 부정확합니다 (왕복 ${rttMs.toFixed(1)}ms)`);
  const { clickNanos } = await plugin.scheduleClicks({ count, periodMs: periodSec * 1000, leadMs: 600 });
  return { clicks: clickNanos.map((n) => nsToMs(n) - offsetMs), info, rttMs };
}

/** AAudio가 추정한 출력 지연(ms). 아직 알 수 없으면 null (스트림을 연 직후 등) */
export async function nativeOutputMs(): Promise<number | null> {
  const { outputMs } = await plugin.latency();
  return outputMs >= 0 ? Math.round(outputMs) : null;
}

export const cancelNativeClicks = () => plugin.cancel().catch(() => undefined);
/** 측정이 끝나면 스트림을 닫는다 */
export const stopNativeClicks = () => plugin.stop().catch(() => undefined);
