import { describe, expect, it } from 'vitest';
import { metronomeClicks } from './metronome';
import { FollowEvaluator } from './evaluator';
import { WaitController, waitGroups } from './wait';
import { measuresFromTimeSignatures } from '../model/measures';

describe('메트로놈 (PRC-13)', () => {
  it('박자표 분모 단위로 클릭, 마디 첫 박 강조', () => {
    const c = metronomeClicks(measuresFromTimeSignatures([{ beat: 0, num: 3, den: 4 }], 6));
    expect(c.map((x) => [x.beat, x.accent])).toEqual([[0, true], [1, false], [2, false], [3, true], [4, false], [5, false]]);
    const e = metronomeClicks(measuresFromTimeSignatures([{ beat: 0, num: 6, den: 8 }], 3));
    expect(e.map((x) => x.beat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
  });
});

const n = (id: string, midi: number, onSec: number, beat = onSec * 2) => ({ id, midi, onSec, beat });

describe('따라 치기 평가 (PRC-61)', () => {
  it('같은 음을 허용 오차 안에 치면 맞힘(타이밍 오차 기록), 없는 음은 틀림, 지나간 음은 놓침', () => {
    const ev = new FollowEvaluator([n('a', 60, 1.0), n('b', 64, 1.0), n('c', 67, 2.0), n('d', 72, 3.0)], 0.15);
    expect(ev.input(60, 1.05)).toMatchObject({ kind: 'hit', id: 'a', errorMs: 50 });
    expect(ev.input(64, 0.92)).toMatchObject({ kind: 'hit', id: 'b', errorMs: -80 });
    expect(ev.input(66, 2.0)).toMatchObject({ kind: 'wrong' });
    expect(ev.input(67, 2.5)).toMatchObject({ kind: 'wrong' });
    ev.finalize(3.5);
    const s = ev.stats();
    expect(s).toMatchObject({ hits: 2, wrong: 2, missed: 2, expected: 4 });
    expect(s.meanAbsErrorMs).toBe(65);
    expect(s.completion).toBeCloseTo(0.5);
  });
  it('이미 맞힌 음을 또 치면 틀림, 같은 음 연속은 가장 가까운 미처리 음에 매칭', () => {
    const ev = new FollowEvaluator([n('a', 60, 1.0), n('b', 60, 1.5)], 0.2);
    expect(ev.input(60, 1.0)).toMatchObject({ id: 'a' });
    expect(ev.input(60, 1.45)).toMatchObject({ id: 'b' });
    expect(ev.input(60, 1.5).kind).toBe('wrong');
  });
  it('seek 이후 구간만 평가 (reset)', () => {
    const ev = new FollowEvaluator([n('a', 60, 1.0), n('b', 62, 5.0)], 0.15);
    ev.reset(4.0);
    ev.finalize(6);
    expect(ev.stats()).toMatchObject({ expected: 1, missed: 1 });
  });
});

describe('대기 모드 (PRC-52)', () => {
  const notes = [n('a', 60, 0, 0), n('b', 64, 0, 0), n('c', 62, 0.5, 1), n('d', 65, 1, 2)];
  it('같은 박의 음을 묶음(화음)으로', () => {
    expect(waitGroups(notes).map((g) => [g.beat, [...g.pitches].sort()])).toEqual([[0, [60, 64]], [1, [62]], [2, [65]]]);
  });
  it('화음은 구성음을 모두 눌러야 다음, 틀린 음은 알려 주고 대기 유지', () => {
    const w = new WaitController(waitGroups(notes));
    expect(w.barrier()).toBe(0);
    expect(w.press(60)).toMatchObject({ status: 'progress' });
    expect(w.press(63)).toMatchObject({ status: 'wrong', midi: 63 });
    expect(w.press(64)).toMatchObject({ status: 'advance' });
    expect(w.barrier()).toBe(1);
    w.press(62);
    w.press(65);
    expect(w.barrier()).toBeNull();
    expect(w.done).toBe(true);
  });
  it('시크하면 그 위치 이후 첫 묶음부터', () => {
    const w = new WaitController(waitGroups(notes));
    w.seek(0.5);
    expect(w.barrier()).toBe(1);
    w.seek(0);
    expect(w.barrier()).toBe(0);
  });
});

describe('리뷰 3차-1: 평가·대기 보완', () => {
  it('H3: reset 직후에는 평가 대상이 없음 (시크만 해도 부풀지 않음), 확정된 음(맞힘+놓침)만 분모', () => {
    const ev = new FollowEvaluator([n('a', 60, 1.0), n('b', 62, 2.0)], 0.15);
    ev.reset(1.0);
    expect(ev.stats().expected).toBe(0);
    ev.input(60, 1.0);
    ev.finalize(1.5);
    expect(ev.stats()).toMatchObject({ expected: 1, hits: 1, completion: 1 });
  });
  it('H4: 평가 범위 끝(toSec) 이후 음은 대상 아님', () => {
    const ev = new FollowEvaluator([n('a', 60, 1.0), n('b', 62, 2.0), n('c', 64, 3.0)], 0.15);
    ev.reset(0, 2.0);
    ev.finalize(10);
    expect(ev.stats()).toMatchObject({ expected: 1, missed: 1 });
  });
  it('M1: 속도 배율에 따라 허용 오차·오차 표시가 실제 시간 기준', () => {
    const ev = new FollowEvaluator([n('a', 60, 1.0)], 0.15);
    ev.setTempoScale(0.5);
    // 곡 시간 0.1초 늦음 = 실제 0.2초 늦음 → 허용 오차(실제 150ms) 밖
    expect(ev.input(60, 1.1).kind).toBe('wrong');
    const ev2 = new FollowEvaluator([n('a', 60, 1.0)], 0.15);
    ev2.setTempoScale(0.5);
    expect(ev2.input(60, 1.05)).toMatchObject({ kind: 'hit', errorMs: 100 });
  });
  it('H2: 구간이 있으면 대기는 구간 안 묶음만, 끝나면 멈추지 않고 구간 처음에서 다시', () => {
    const notes = [0, 1, 2, 3, 4, 5].map((b) => n(`x${b}`, 60 + b, b / 2, b));
    const w = new WaitController(waitGroups(notes), { startBeat: 0, endBeat: 4 });
    for (const m of [60, 61, 62, 63]) w.press(m);
    expect(w.barrier()).toBeNull();
    w.seek(0);
    expect(w.barrier()).toBe(0);
  });
});
