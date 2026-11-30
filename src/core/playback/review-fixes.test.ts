import { describe, expect, it } from 'vitest';
import { TempoMap } from './tempo-map';
import { Transport, type PlaybackEvent, type ScheduledNote } from './transport';

function harness(n: number, opts = {}) {
  let now = 0;
  let scheduled: (ScheduledNote & { at: number })[] = [];
  const events: PlaybackEvent[] = Array.from({ length: n }, (_, i) => ({ id: `e${i}`, beat: i, durationBeats: 1, midi: 60, velocity: 1, hand: 'R' }));
  const t = new Transport(events, new TempoMap([{ beat: 0, bpm: 120 }]), {
    now: () => now,
    schedule: (s) => scheduled.push({ ...s, at: now }),
    cancelAfter: (time) => (scheduled = scheduled.filter((s) => s.when < time)),
  }, opts);
  return {
    t,
    get scheduled() { return scheduled; },
    set now(v: number) { now = v; },
    get now() { return now; },
    run(sec: number) { const end = now + sec; while (now < end - 1e-12) { now = Math.min(end, now + 0.025); t.tick(); } },
  };
}

describe('리뷰 High-1: 루프 끝 이후로 시크/재생', () => {
  it('재생 중 루프 밖(뒤)으로 시크 → 루프 시작으로, 과거 예약 없음', () => {
    const h = harness(64);
    h.t.setLoop({ startBeat: 0, endBeat: 4 });
    h.t.play();
    h.run(0.5);
    h.t.seek(40);
    h.run(0.1);
    expect(h.scheduled.filter((s) => s.when < s.at - 1e-9)).toEqual([]);
    expect(h.t.positionBeats()).toBeGreaterThanOrEqual(0);
    expect(h.t.positionBeats()).toBeLessThan(4);
  });
  it('정지 중 루프 뒤 위치에서 재생 → 루프 시작부터, 과거 예약 없음', () => {
    const h = harness(64);
    h.t.seek(30);
    h.t.setLoop({ startBeat: 0, endBeat: 2 });
    h.t.play();
    h.run(0.1);
    expect(h.scheduled.filter((s) => s.when < s.at - 1e-9)).toEqual([]);
    expect(h.scheduled[0]!.id).toBe('e0');
  });
  it('루프 시작 이전 위치에서는 그대로 진행해 루프로 들어감', () => {
    const h = harness(64);
    h.t.setLoop({ startBeat: 4, endBeat: 8 });
    h.t.seek(2);
    h.t.play();
    h.run(0.2);
    expect(h.scheduled[0]!.id).toBe('e2');
  });
});

describe('리뷰 Low-3/4/5/6', () => {
  it('Low-3 audioTimeAt: 루프 감기 직전에도 현재 회차 기준', () => {
    const h = harness(16);
    h.t.setLoop({ startBeat: 0, endBeat: 2 });
    h.t.play();
    const start = h.t.audioTimeAt(0);
    h.now = 0;
    while (h.now < start + 0.925) { h.now = h.now + 0.025; h.t.tick(); }
    expect(h.t.audioTimeAt(1.8)).toBeCloseTo(start + 0.9, 6);
  });
  it('Low-4 lookahead < startDelay여도 시크 지점 앞의 음을 예약하지 않음', () => {
    const h = harness(16, { lookaheadSec: 0.02, startDelaySec: 0.1 });
    h.t.seek(4.5);
    h.t.play();
    h.run(1);
    expect(h.scheduled.map((s) => s.id)).not.toContain('e4');
  });
  it('Low-5 너무 짧은 루프(1/16박 미만) 거부', () => {
    const h = harness(4);
    expect(() => h.t.setLoop({ startBeat: 0, endBeat: 1e-6 })).toThrow();
  });
  it('Low-6 유한하지 않은 템포 박 위치 거부', () => {
    expect(() => new TempoMap([{ beat: 0, bpm: 120 }, { beat: NaN, bpm: 60 }])).toThrow();
    expect(() => new TempoMap([{ beat: 0, bpm: 120 }, { beat: Infinity, bpm: 60 }])).toThrow();
  });
});

describe('positionBeats(at): 출력 지연 보정용 임의 시각 위치', () => {
  it('at을 주면 그 오디오 시각 기준 위치', () => {
    const h = harness(16);
    h.t.play();
    const start = h.t.audioTimeAt(0);
    h.now = start + 1;
    expect(h.t.positionBeats(start + 0.5)).toBeCloseTo(1);
    expect(h.t.positionBeats()).toBeCloseTo(2);
  });
});
