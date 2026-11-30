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

describe('메트로놈 클릭 (PRC-13)', () => {
  it('켜면 클릭 예약(손 음소거와 무관), 끄면 예약 안 함', () => {
    const scheduled: ScheduledNote[] = [];
    let now = 0;
    const t = new Transport([{ id: 'e0', beat: 0, durationBeats: 4, midi: 60, velocity: 1, hand: 'R' }], new TempoMap([{ beat: 0, bpm: 120 }]), {
      now: () => now, schedule: (s) => scheduled.push(s), cancelAfter: () => undefined,
    });
    t.setClicks([{ beat: 0, accent: true }, { beat: 1, accent: false }, { beat: 2, accent: false }, { beat: 3, accent: false }]);
    t.setActiveHands({ L: false, R: false });
    t.setMetronome(true);
    t.play();
    for (let i = 0; i < 100; i++) (now += 0.025), t.tick();
    expect(scheduled.filter((s) => s.kind === 'click').map((s) => s.accent)).toEqual([true, false, false, false]);
    expect(scheduled.filter((s) => s.kind !== 'click')).toHaveLength(0);
  });
});

describe('장벽: 지정 박에서 멈추고 풀면 이어서 (대기 모드)', () => {
  it('장벽 이후 음은 예약 안 함, 위치는 장벽에서 멈추고 waiting, 풀면 다음 음부터 이어짐', () => {
    const h = harness(16);
    h.t.setBarrier(4);
    h.t.play();
    h.run(4);
    expect(h.scheduled.map((s) => s.id)).toEqual(['e0', 'e1', 'e2', 'e3']);
    expect(h.t.positionBeats()).toBeCloseTo(4);
    expect(h.t.status).toBe('waiting');
    const t0 = h.now;
    h.t.setBarrier(6);
    expect(h.t.status).toBe('playing');
    h.run(2);
    const e4 = h.scheduled.find((s) => s.id === 'e4')!;
    expect(e4.when).toBeGreaterThanOrEqual(t0);
    expect(e4.when - t0).toBeLessThan(0.1);
    expect(h.scheduled.map((s) => s.id)).toContain('e5');
    expect(h.scheduled.map((s) => s.id)).not.toContain('e6');
  });
  it('장벽을 없애면 끝까지', () => {
    const h = harness(6);
    h.t.setBarrier(2);
    h.t.play();
    h.run(2);
    h.t.setBarrier(null);
    h.run(5);
    expect(h.scheduled).toHaveLength(6);
  });
});

describe('리뷰 3차-1: 장벽 + 시크/설정', () => {
  it('H1: 대기 중 앞으로 시크하면 지난 장벽으로 되돌아가지 않음', () => {
    const h = harness(16);
    h.t.setBarrier(1);
    h.t.play();
    h.run(1);
    expect(h.t.status).toBe('waiting');
    h.t.setBarrier(null);
    h.t.setBarrier(1); // 지난 장벽이 남아 있는 상태
    h.t.seek(4);
    h.run(0.1);
    expect(h.t.positionBeats()).toBeGreaterThanOrEqual(4);
    expect(h.t.status).toBe('playing');
  });
  it('M2: 재생 중 장벽을 정하면 이미 예약된 장벽 이후 음은 취소', () => {
    const h = harness(16);
    h.t.play();
    h.run(0.96); // 시작 지연 0.05 + 룩어헤드 0.12 → 2박(e2, 1.05초)이 이미 예약된 상태
    const before = h.scheduled.map((s) => s.id);
    expect(before).toContain('e2');
    h.t.setBarrier(2);
    h.run(0.5);
    expect(h.scheduled.map((s) => s.id).filter((id) => ['e2', 'e3'].includes(id))).toEqual([]);
  });
});
