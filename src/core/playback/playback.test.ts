import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { TempoMap } from './tempo-map';
import { Transport, type PlaybackEvent, type ScheduledNote } from './transport';

describe('TempoMap (AU-01)', () => {
  it('일정 템포: 120bpm에서 1박 = 0.5초', () => {
    const tm = new TempoMap([{ beat: 0, bpm: 120 }]);
    expect(tm.secondsAt(4)).toBeCloseTo(2);
    expect(tm.beatAt(2)).toBeCloseTo(4);
  });

  it('템포 변화 구간을 정확히 적분', () => {
    const tm = new TempoMap([
      { beat: 0, bpm: 60 },
      { beat: 4, bpm: 120 },
      { beat: 8, bpm: 30 },
    ]);
    expect(tm.secondsAt(4)).toBeCloseTo(4);
    expect(tm.secondsAt(8)).toBeCloseTo(6);
    expect(tm.secondsAt(9)).toBeCloseTo(8);
  });

  it('beat ↔ sec 왕복 오차 < 1e-9 (속성)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ gap: fc.double({ min: 0.25, max: 16, noNaN: true }), bpm: fc.double({ min: 20, max: 300, noNaN: true }) }), {
          minLength: 1,
          maxLength: 8,
        }),
        fc.double({ min: 0, max: 200, noNaN: true }),
        (segs, beat) => {
          let b = 0;
          const tm = new TempoMap(segs.map((s) => ({ beat: (b += s.gap) - s.gap, bpm: s.bpm })));
          expect(Math.abs(tm.beatAt(tm.secondsAt(beat)) - beat)).toBeLessThan(1e-9);
        },
      ),
    );
  });

  it('잘못된 템포는 거부', () => {
    expect(() => new TempoMap([])).toThrow();
    expect(() => new TempoMap([{ beat: 0, bpm: 0 }])).toThrow();
    expect(() => new TempoMap([{ beat: 1, bpm: 120 }])).toThrow();
  });
});

// ── Transport ──────────────────────────────────────────────

/** 가짜 오디오 시계 + 예약 기록기 */
function harness(events: PlaybackEvent[], bpm = 120) {
  let now = 0;
  let scheduled: ScheduledNote[] = [];
  let cancels = 0;
  const t = new Transport(events, new TempoMap([{ beat: 0, bpm }]), {
    now: () => now,
    schedule: (n) => scheduled.push(n),
    cancelAfter: (time) => {
      cancels++;
      scheduled = scheduled.filter((n) => n.when < time);
    },
  });
  return {
    t,
    get scheduled() {
      return scheduled;
    },
    get cancels() {
      return cancels;
    },
    /** dt초씩 진행하며 매번 tick */
    run(seconds: number, dt = 0.025) {
      const end = now + seconds;
      while (now < end - 1e-12) {
        now = Math.min(end, now + dt);
        t.tick();
      }
    },
    setNow(v: number) {
      now = v;
    },
  };
}

const quarterNotes = (n: number, hand: 'L' | 'R' = 'R'): PlaybackEvent[] =>
  Array.from({ length: n }, (_, i) => ({ id: `e${i}`, beat: i, durationBeats: 1, midi: 60 + (i % 12), velocity: 0.8, hand }));

describe('Transport (AU-02~05, 07)', () => {
  it('AU-02 모든 음이 정확히 한 번, 기대 시각에 예약됨', () => {
    const h = harness(quarterNotes(16));
    h.t.play();
    h.run(10);
    expect(h.scheduled.map((s) => s.id)).toEqual(quarterNotes(16).map((e) => e.id));
    const start = h.scheduled[0]!.when;
    h.scheduled.forEach((s, i) => expect(s.when - start).toBeCloseTo(i * 0.5, 9));
    expect(h.scheduled[0]!.duration).toBeCloseTo(0.5);
  });

  it('예약은 룩어헤드 창 안의 음만 (미리 전부 예약하지 않음)', () => {
    const h = harness(quarterNotes(16));
    h.t.play();
    h.run(0.05);
    const max = Math.max(...h.scheduled.map((s) => s.when));
    expect(max).toBeLessThan(0.05 + 0.2);
    expect(h.scheduled.length).toBeLessThan(3);
  });

  it('AU-03 메인 스레드 100ms 지연이 끼어도 누락·중복 없음', () => {
    const h = harness(quarterNotes(40), 240); // 16분음표 간격 0.25초
    h.t.play();
    for (let k = 0; k < 60; k++) h.run(k % 7 === 0 ? 0.1 : 0.025, k % 7 === 0 ? 0.1 : 0.025);
    h.run(20);
    const ids = h.scheduled.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(40);
    const start = h.scheduled[0]!.when;
    h.scheduled.forEach((s, i) => expect(s.when - start).toBeCloseTo(i * 0.25, 9));
  });

  it('AU-04 재생 중 속도 50%로 바꾸면 이후 음 간격이 2배, 미래 예약은 취소 후 재예약', () => {
    const h = harness(quarterNotes(16));
    h.t.play();
    h.run(2);
    const cancelsBefore = h.cancels;
    h.t.setTempoScale(0.5);
    expect(h.cancels).toBe(cancelsBefore + 1);
    h.run(20);
    const ids = h.scheduled.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(16);
    const late = h.scheduled.slice(-4);
    for (let i = 1; i < late.length; i++) expect(late[i]!.when - late[i - 1]!.when).toBeCloseTo(1.0, 9);
    expect(late[0]!.duration).toBeCloseTo(1.0);
  });

  it('속도 범위 밖은 거부 (0.25~1.5)', () => {
    const h = harness(quarterNotes(1));
    expect(() => h.t.setTempoScale(0.1)).toThrow();
    expect(() => h.t.setTempoScale(2)).toThrow();
  });

  it('AU-05 루프: 경계 근처 음이 빠지거나 중복되지 않음', () => {
    const h = harness(quarterNotes(16));
    h.t.setLoop({ startBeat: 4, endBeat: 8 });
    h.t.seek(4);
    h.t.play();
    h.run(2 * 3 + 0.01); // 4박(2초) × 3회
    const ids = h.scheduled.filter((s) => s.when < h.scheduled[0]!.when + 6 - 1e-9).map((s) => s.id);
    expect(ids).toEqual(['e4', 'e5', 'e6', 'e7', 'e4', 'e5', 'e6', 'e7', 'e4', 'e5', 'e6', 'e7']);
    const start = h.scheduled[0]!.when;
    h.scheduled.slice(0, 12).forEach((s, i) => expect(s.when - start).toBeCloseTo(i * 0.5, 9));
  });

  it('루프 중 재생 위치는 루프 구간 안에 머무름', () => {
    const h = harness(quarterNotes(16));
    h.t.setLoop({ startBeat: 4, endBeat: 8 });
    h.t.seek(4);
    h.t.play();
    for (let k = 0; k < 400; k++) {
      h.run(0.025);
      const pos = h.t.positionBeats();
      expect(pos).toBeGreaterThanOrEqual(4 - 1e-9);
      expect(pos).toBeLessThan(8 + 1e-9);
    }
  });

  it('잘못된 루프 구간은 거부', () => {
    const h = harness(quarterNotes(4));
    expect(() => h.t.setLoop({ startBeat: 4, endBeat: 4 })).toThrow();
  });

  it('시크: 미래 예약 취소, 새 위치부터 예약', () => {
    const h = harness(quarterNotes(16));
    h.t.play();
    h.run(1);
    h.t.seek(10);
    h.run(1);
    const after = h.scheduled.filter((s) => s.id === 'e10' || s.id === 'e11');
    expect(after.map((s) => s.id)).toEqual(['e10', 'e11']);
    expect(h.t.positionBeats()).toBeGreaterThan(10);
  });

  it('일시정지: 위치 유지, 예약 중단 → 재개 시 이어서', () => {
    const h = harness(quarterNotes(16));
    h.t.play();
    h.run(1.5);
    h.t.pause();
    const pos = h.t.positionBeats();
    const count = h.scheduled.length;
    h.run(3);
    expect(h.t.positionBeats()).toBeCloseTo(pos);
    expect(h.scheduled.length).toBe(count);
    expect(h.t.status).toBe('paused');
    h.t.play();
    h.run(10);
    expect(new Set(h.scheduled.map((s) => s.id)).size).toBe(16);
  });

  it('AU-07 손별 음소거: 비활성 손의 음은 예약 0건', () => {
    const events = [...quarterNotes(8, 'R'), ...quarterNotes(8, 'L').map((e) => ({ ...e, id: `l${e.id}` }))];
    const h = harness(events.sort((a, b) => a.beat - b.beat));
    h.t.setActiveHands({ L: false, R: true });
    h.t.play();
    h.run(10);
    expect(h.scheduled.every((s) => s.hand === 'R')).toBe(true);
    expect(h.scheduled.length).toBe(8);
  });

  it('곡 끝에 도달하면 stopped', () => {
    const h = harness(quarterNotes(4));
    h.t.play();
    h.run(5);
    expect(h.t.status).toBe('stopped');
  });

  it('위치 → 오디오 시각 변환: 시작 지연 이후 위치가 박 단위로 증가', () => {
    const h = harness(quarterNotes(16));
    h.t.play();
    const start = h.t.audioTimeAt(0);
    h.setNow(start + 1);
    expect(h.t.positionBeats()).toBeCloseTo(2);
  });
});
