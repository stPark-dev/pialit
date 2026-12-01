import { describe, expect, it } from 'vitest';
import { assignHands, buildSong } from './song';
import type { PerformanceData, PerformanceNote } from './performance';

const note = (id: string, pitch: number, beat: number, track = 0, len = 1): PerformanceNote => ({
  id, pitch, onTick: beat * 480, offTick: (beat + len) * 480, onSec: beat * 0.5, offSec: (beat + len) * 0.5, velocity: 0.7, track, channel: track,
});
const perf = (notes: PerformanceNote[], tracks = 1): PerformanceData => ({
  ppq: 480, notes, tempos: [{ tick: 0, bpm: 120 }], timeSignatures: [], keySignatures: [], pedals: [],
  tracks: Array.from({ length: tracks }, (_, i) => ({ index: i, name: '', channel: i, program: 0, isDrum: false, noteCount: notes.filter((n) => n.track === i).length })),
  durationSec: Math.max(0, ...notes.map((n) => n.offSec)),
});

describe('assignHands', () => {
  it('음이 있는 트랙이 정확히 2개면 평균 음높이가 높은 트랙 = 오른손', () => {
    const p = perf([note('a', 48, 0, 0), note('b', 72, 0, 1), note('c', 50, 1, 0)], 2);
    const h = assignHands(p);
    expect(h.method).toBe('tracks');
    expect(h.hand).toEqual({ a: 'L', b: 'R', c: 'L' });
  });
  it('그 외에는 비용 기반 손 분리(자동 추정): 가운데 도 아래로 내려간 선율도 오른손', () => {
    const mel = [64, 62, 60, 59, 57].map((m, i) => note(`m${i}`, m, i));
    const bass = [0, 2, 4].map((b) => note(`b${b}`, 40, b, 0, 2));
    const h = assignHands(perf([...mel, ...bass]));
    expect(h.method).toBe('estimated');
    expect(mel.map((x) => h.hand[x.id])).toEqual(['R', 'R', 'R', 'R', 'R']);
    expect(bass.map((x) => h.hand[x.id])).toEqual(['L', 'L', 'L']);
  });
  it('2트랙이라도 두 트랙 음역이 크게 겹치면 트랙 대신 자동 추정', () => {
    const p = perf([note('a', 60, 0, 0), note('b', 62, 1, 1), note('c', 64, 2, 0), note('d', 65, 3, 1)], 2);
    expect(assignHands(p).method).toBe('estimated');
  });
});

describe('buildSong', () => {
  it('박 = tick/ppq, 초는 템포 맵으로, 음역과 길이', () => {
    const p = perf([note('a', 60, 0), note('b', 64, 2, 0, 2)]);
    const s = buildSong(p, assignHands(p));
    expect(s.notes.map((n) => [n.id, n.beat, n.durationBeats, n.hand])).toEqual([['a', 0, 1, 'R'], ['b', 2, 2, 'R']]);
    expect(s.notes[1]!.onSec).toBeCloseTo(1);
    expect(s.notes[1]!.offSec).toBeCloseTo(2);
    expect(s.lowest).toBe(60);
    expect(s.highest).toBe(64);
    expect(s.durationBeats).toBe(4);
    expect(s.tempoMap.secondsAt(2)).toBeCloseTo(1);
  });
  it('손 할당에 없는 음은 거부', () => {
    const p = perf([note('a', 60, 0)]);
    expect(() => buildSong(p, { method: 'tracks', hand: {} })).toThrow();
  });
});
