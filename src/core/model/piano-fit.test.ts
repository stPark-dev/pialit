import { describe, expect, it } from 'vitest';
import { assessPianoFit, pianoFitWarning } from './piano-fit';
import type { PerformanceData, PerformanceNote } from './performance';

type Track = { program: number; isDrum?: boolean };
const note = (track: number, k: number, pitch: number, onSec: number): PerformanceNote => ({
  id: `p${track}-${k}`, pitch, onTick: Math.round(onSec * 960), offTick: Math.round(onSec * 960) + 480, onSec, offSec: onSec + 0.5, velocity: 0.8, track, channel: track,
});
const perf = (tracks: Track[], notes: PerformanceNote[]): PerformanceData => ({
  ppq: 480, notes, tempos: [{ tick: 0, bpm: 120 }], timeSignatures: [], keySignatures: [], pedals: [], durationSec: 10,
  tracks: tracks.map((t, i) => ({ index: i, name: '', channel: i, program: t.program, isDrum: !!t.isDrum, noteCount: notes.filter((n) => n.track === i).length })),
});
/** track마다 n음 단선율 */
const line = (track: number, n: number, base = 60) => Array.from({ length: n }, (_, k) => note(track, k, base + (k % 12), k * 0.5));

describe('assessPianoFit (비피아노 MIDI 경고)', () => {
  it('피아노 계열(GM 0~7) 2트랙 곡은 경고 없음', () => {
    const fit = assessPianoFit(perf([{ program: 0 }, { program: 1 }], [...line(0, 40, 64), ...line(1, 40, 40)]));
    expect(fit.likelyNotPiano).toBe(false);
    expect(fit.nonPianoShare).toBe(0);
    expect(pianoFitWarning(fit)).toBeNull();
  });

  it('피아노가 아닌 악기 트랙의 음이 20% 이상이면 경고하고 비율을 알려 준다', () => {
    const fit = assessPianoFit(perf([{ program: 0 }, { program: 48 }], [...line(0, 60), ...line(1, 40, 72)]));
    expect(fit.nonPianoShare).toBeCloseTo(0.4);
    expect(fit.likelyNotPiano).toBe(true);
    expect(pianoFitWarning(fit)).toMatch(/피아노 독주 편곡이 아닐 수 있습니다.*피아노가 아닌 악기 트랙.*40%/);
  });

  it('비피아노 음이 20% 미만(가벼운 장식)이면 경고하지 않는다', () => {
    const fit = assessPianoFit(perf([{ program: 0 }, { program: 40 }], [...line(0, 90), ...line(1, 10, 80)]));
    expect(fit.likelyNotPiano).toBe(false);
  });

  it('드럼 트랙은 비율 계산에서 뺀다 (음은 이미 제외됨)', () => {
    const fit = assessPianoFit(perf([{ program: 0 }, { program: 0, isDrum: true }], line(0, 50)));
    expect(fit.nonPianoShare).toBe(0);
    expect(fit.likelyNotPiano).toBe(false);
  });

  it('11음 이상이 동시에 시작하는 곳이 3곳 이상이면 (두 손으로 불가능) 악기와 무관하게 경고', () => {
    const chord = (at: number, k0: number) => Array.from({ length: 11 }, (_, i) => note(0, k0 + i, 40 + i * 3, at + i * 0.002));
    const notes = [...chord(0, 0), ...chord(1, 11), ...chord(2, 22)];
    const fit = assessPianoFit(perf([{ program: 0 }], notes));
    expect(fit.overloadedOnsets).toBe(3);
    expect(fit.likelyNotPiano).toBe(true);
    expect(pianoFitWarning(fit)).toMatch(/두 손으로 칠 수 없는 동시 화음 3곳/);
  });

  it('11음 동시 시작이 1~2곳뿐이면 경고하지 않는다 (편곡 실수·글리산도 등)', () => {
    const chord = Array.from({ length: 11 }, (_, i) => note(0, i, 40 + i * 3, 0));
    const fit = assessPianoFit(perf([{ program: 0 }], [...chord, ...line(0, 30).map((n, k) => ({ ...n, id: `x${k}`, onSec: n.onSec + 1 }))]));
    expect(fit.overloadedOnsets).toBe(1);
    expect(fit.likelyNotPiano).toBe(false);
  });

  it('같은 순간 같은 음높이(두 트랙이 겹쳐 친 음)는 한 번만 센다', () => {
    // 서로 다른 음 6개를 두 트랙이 똑같이 친 화음(12음) × 3곳 → 실제로는 6건반이라 칠 수 있음
    const doubled = (at: number, k0: number) => [0, 1].flatMap((t) => Array.from({ length: 6 }, (_, i) => note(t, k0 + i, 48 + i * 4, at)));
    const fit = assessPianoFit(perf([{ program: 0 }, { program: 0 }], [...doubled(0, 0), ...doubled(1, 6), ...doubled(2, 12)]));
    expect(fit.overloadedOnsets).toBe(0);
    expect(fit.likelyNotPiano).toBe(false);
  });

  it('음이 없으면 경고 없음', () => {
    expect(assessPianoFit(perf([{ program: 48 }], [])).likelyNotPiano).toBe(false);
  });
});
