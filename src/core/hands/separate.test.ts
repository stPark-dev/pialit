import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { separateHands, type HandNote } from './separate';

const n = (id: string, midi: number, on: number, len = 0.45): HandNote => ({ id, midi, onSec: on, offSec: on + len });
const handsOf = (r: ReturnType<typeof separateHands>, ids: string[]) => ids.map((id) => r.hand[id]);

describe('separateHands — 비용 기반 손 분리 (FINGERING.md §6.2, FNG-10)', () => {
  it('선율 + 아래 화음 반주: 선율은 오른손, 반주는 왼손', () => {
    const notes = [
      ...[72, 74, 76, 77].map((m, i) => n(`m${i}`, m, i * 0.5)),
      ...[0, 1].flatMap((b) => [48, 52, 55].map((m, j) => n(`c${b}${j}`, m, b * 1, 0.95))),
    ];
    const r = separateHands(notes);
    expect(handsOf(r, ['m0', 'm1', 'm2', 'm3'])).toEqual(['R', 'R', 'R', 'R']);
    expect(handsOf(r, ['c00', 'c01', 'c02', 'c10', 'c11', 'c12'])).toEqual(['L', 'L', 'L', 'L', 'L', 'L']);
  });

  it('오른손 선율이 가운데 도 아래로 내려가도 오른손 유지 (가운데 도 고정 분할이 틀리는 경우)', () => {
    const mel = [64, 62, 60, 59, 57, 59, 60, 62];
    const notes = [...mel.map((m, i) => n(`m${i}`, m, i * 0.5)), ...[0, 1, 2, 3].map((b) => n(`b${b}`, 41 - (b % 2) * 5, b, 0.95))];
    const r = separateHands(notes);
    expect(handsOf(r, mel.map((_, i) => `m${i}`))).toEqual(mel.map(() => 'R'));
    expect(handsOf(r, ['b0', 'b1', 'b2', 'b3'])).toEqual(['L', 'L', 'L', 'L']);
  });

  it('왼손 분산화음이 가운데 도 위로 올라가도 왼손 유지', () => {
    const lh = [48, 52, 55, 60, 64, 60, 55, 52];
    const notes = [...lh.map((m, i) => n(`l${i}`, m, i * 0.25, 0.24)), n('r0', 79, 0, 0.95), n('r1', 81, 1, 0.95)];
    const r = separateHands(notes);
    expect(handsOf(r, lh.map((_, i) => `l${i}`))).toEqual(lh.map(() => 'L'));
    expect(handsOf(r, ['r0', 'r1'])).toEqual(['R', 'R']);
  });

  it('한 손에 들어가지 않는 넓은 화음은 두 손으로 나눔 (손 폭 한계, 한 손 최대 5음)', () => {
    const wide = [48, 52, 55, 72, 76, 79];
    const r = separateHands(wide.map((m, i) => n(`w${i}`, m, 0)));
    expect(handsOf(r, wide.map((_, i) => `w${i}`))).toEqual(['L', 'L', 'L', 'R', 'R', 'R']);
    const cluster = [60, 62, 64, 65, 67, 69];
    const r2 = separateHands(cluster.map((m, i) => n(`k${i}`, m, 0)));
    const right = cluster.filter((_, i) => r2.hand[`k${i}`] === 'R').length;
    expect(right).toBeGreaterThan(0);
    expect(right).toBeLessThan(6);
  });

  it('같은 순간 두 손은 교차하지 않음: 왼손 음은 모두 오른손 음보다 낮다', () => {
    fc.assert(
      fc.property(fc.array(fc.array(fc.integer({ min: 36, max: 90 }), { minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 12 }), (slices) => {
        const notes = slices.flatMap((ms, t) => [...new Set(ms)].map((m) => n(`${t}-${m}`, m, t * 0.4, 0.35)));
        const r = separateHands(notes);
        expect(Object.keys(r.hand)).toHaveLength(notes.length);
        for (let t = 0; t < slices.length; t++) {
          const here = notes.filter((x) => x.onSec === t * 0.4);
          const lMax = Math.max(-Infinity, ...here.filter((x) => r.hand[x.id] === 'L').map((x) => x.midi));
          const rMin = Math.min(Infinity, ...here.filter((x) => r.hand[x.id] === 'R').map((x) => x.midi));
          expect(lMax).toBeLessThan(rMin);
        }
      }),
      { numRuns: 60 },
    );
  });

  it('잠금(사용자가 정한 손)은 하드 제약', () => {
    const notes = [n('a', 72, 0), n('b', 74, 0.5), n('c', 76, 1)];
    const r = separateHands(notes, { locked: { b: 'L' } });
    expect(r.hand.b).toBe('L');
    // 자연스러운 배정과 반대인 잠금도 지킨다 (높은 음을 왼손으로)
    expect(separateHands([n('x', 84, 0)], { locked: { x: 'L' } }).hand.x).toBe('L');
    expect(separateHands([n('y', 36, 0)], { locked: { y: 'R' } }).hand.y).toBe('R');
  });

  it('빈 입력, 결정적 결과', () => {
    expect(separateHands([])).toEqual({ hand: {}, needsReview: [] });
    const notes = [60, 64, 67, 48].map((m, i) => n(`x${i}`, m, i * 0.3));
    expect(separateHands(notes)).toEqual(separateHands(notes));
  });

  it('한 손 폭을 넘는 화음을 피할 수 없으면(잠금 충돌) 검토 필요', () => {
    const r = separateHands([n('a', 48, 0), n('b', 72, 0)], { locked: { a: 'R', b: 'R' } });
    expect([...r.needsReview].sort()).toEqual(['a', 'b']);
  });

  it('리뷰 L5: 같은 음높이가 동시에 두 번 있어도 두 손에 나뉘지 않음', () => {
    const r = separateHands([46, 59, 59, 60, 68].map((m, i) => n(`d${i}`, m, 0)));
    expect(r.hand.d1).toBe(r.hand.d2);
  });

  it('리뷰 L6: 음높이 순서와 맞지 않는 잠금으로 같은 순간 손이 교차하면 검토 필요', () => {
    const r = separateHands([n('a', 60, 0), n('b', 62, 0), n('c', 64, 0)], { locked: { a: 'R', c: 'L' } });
    expect(r.hand.a).toBe('R');
    expect(r.hand.c).toBe('L');
    expect(r.needsReview).toEqual(expect.arrayContaining(['a', 'c']));
  });

  it('리뷰 M4: 끝까지 지속되는 음이 많아도 시간이 거의 선형 (4,000음 < 300ms)', () => {
    const notes = Array.from({ length: 4000 }, (_, i) => ({ id: `s${i}`, midi: 40 + (i % 40), onSec: i * 0.1, offSec: 1e4 }));
    const t0 = performance.now();
    separateHands(notes);
    expect(performance.now() - t0).toBeLessThan(300);
  });
});
