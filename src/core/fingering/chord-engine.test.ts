import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { fingerPolyphonic } from './chord-engine';
import { DEFAULT_PARAMS } from './cost';
import type { Finger, FingeringNote, Hand } from './types';

const n = (id: string, midi: number, on: number, off = on + 0.45): FingeringNote => ({ id, midi, onSec: on, offSec: off });
const run = (hand: Hand, notes: FingeringNote[], constraints: Record<string, Finger> = {}) =>
  fingerPolyphonic({ hand, notes, constraints, params: DEFAULT_PARAMS });

describe('fingerPolyphonic — 화음·다성부 운지 (FINGERING.md §5.1)', () => {
  it('C장조 3화음: 오른손 1-3-5, 왼손 5-3-1', () => {
    const tri = [n('c', 60, 0), n('e', 64, 0), n('g', 67, 0)];
    const r = run('R', tri);
    expect([r.fingers.c, r.fingers.e, r.fingers.g]).toEqual([1, 3, 5]);
    const l = run('L', [n('c', 48, 0), n('e', 52, 0), n('g', 55, 0)]);
    expect([l.fingers.c, l.fingers.e, l.fingers.g]).toEqual([5, 3, 1]);
    expect(r.infeasible).toEqual([]);
  });

  it('옥타브: 오른손 1-5, 왼손 5-1', () => {
    expect(run('R', [n('a', 60, 0), n('b', 72, 0)]).fingers).toEqual({ a: 1, b: 5 });
    expect(run('L', [n('a', 36, 0), n('b', 48, 0)]).fingers).toEqual({ a: 5, b: 1 });
  });

  it('지속음 위 선율: 누르고 있는 손가락은 다른 음에 쓰지 않고, 선율은 그보다 높은 번호 (오른손)', () => {
    const notes = [n('held', 60, 0, 2), n('m0', 64, 0.5, 0.95), n('m1', 65, 1.0, 1.45), n('m2', 67, 1.5, 1.95)];
    const r = run('R', notes);
    const h = r.fingers.held!;
    for (const id of ['m0', 'm1', 'm2']) {
      expect(r.fingers[id]).toBeGreaterThan(h);
    }
    expect(r.infeasible).toEqual([]);
  });

  it('지속 베이스 아래 + 위 성부 이동 (왼손): 베이스는 5번 쪽, 위 성부는 베이스보다 작은 번호', () => {
    const notes = [n('bass', 48, 0, 3), ...[55, 53, 52, 50, 52, 53].map((m, i) => n(`u${i}`, m, i * 0.4 + 0.2, i * 0.4 + 0.55))];
    const r = run('L', notes);
    for (let i = 0; i < 6; i++) expect(r.fingers[`u${i}`]).toBeLessThan(r.fingers.bass!);
    expect(r.infeasible).toEqual([]);
  });

  it('3화음 진행 (I–IV–V–I): 모든 화음에 번호, 화음 안에서 번호가 음높이 순', () => {
    const chords = [[60, 64, 67], [60, 65, 69], [59, 62, 67], [60, 64, 67]];
    const notes = chords.flatMap((c, t) => c.map((m, j) => n(`t${t}-${j}`, m, t * 0.6, t * 0.6 + 0.55)));
    const r = run('R', notes);
    chords.forEach((c, t) => {
      const fs = c.map((_, j) => r.fingers[`t${t}-${j}`]!);
      expect(fs.every(Boolean)).toBe(true);
      expect([...fs].sort((a, b) => a - b)).toEqual(fs);
      expect(new Set(fs).size).toBe(fs.length);
    });
  });

  it('손이 닿지 않는 넓은 화음(16반음)은 불가능 표시', () => {
    const r = run('R', [n('a', 60, 0), n('b', 76, 0)]);
    expect([...r.infeasible].sort()).toEqual(['a', 'b']);
  });

  it('한 손 6음 이상은 번호를 넣지 않고 unassigned', () => {
    const r = run('R', [60, 62, 64, 65, 67, 69].map((m, i) => n(`k${i}`, m, 0)));
    expect(r.unassigned).toHaveLength(6);
    expect(Object.keys(r.fingers)).toHaveLength(0);
  });

  it('고정 번호(악보·사용자)는 제약', () => {
    const r = run('R', [n('c', 60, 0), n('e', 64, 0), n('g', 67, 0)], { e: 2 });
    expect(r.fingers.e).toBe(2);
    expect(r.fingers.c).toBe(1);
  });

  it('속성: 같은 순간 울리는 음들의 번호는 서로 다르고 음높이 순서를 따른다 (오른손 증가, 왼손 감소)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<Hand>('R', 'L'),
        fc.array(fc.uniqueArray(fc.integer({ min: 0, max: 9 }), { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 8 }),
        (hand, slices) => {
          const base = hand === 'R' ? 60 : 48;
          const notes = slices.flatMap((ms, t) => ms.map((d) => n(`${t}-${d}`, base + d, t * 0.5, t * 0.5 + 0.45)));
          const r = run(hand, notes);
          slices.forEach((ms, t) => {
            const sorted = [...ms].sort((a, b) => a - b).map((d) => r.fingers[`${t}-${d}`]!);
            expect(new Set(sorted).size).toBe(sorted.length);
            const want = [...sorted].sort((a, b) => (hand === 'R' ? a - b : b - a));
            expect(sorted).toEqual(want);
          });
        },
      ),
      { numRuns: 80 },
    );
  });

  it('빈 입력', () => {
    expect(run('R', [])).toEqual({ fingers: {}, infeasible: [], needsReview: [], unassigned: [] });
  });
});

describe('성능 (FNG-14)', () => {
  it('3화음 1,000개 + 지속 베이스가 섞인 곡을 한 손 기준 500ms 안에 계산', () => {
    const notes: FingeringNote[] = [];
    for (let t = 0; t < 1000; t++) {
      const root = 60 + ((t * 5) % 12);
      [0, 4, 7].forEach((d, j) => notes.push(n(`c${t}-${j}`, root + d, t * 0.3, t * 0.3 + 0.28)));
      if (t % 4 === 0) notes.push(n(`h${t}`, root - 1, t * 0.3 + 0.1, t * 0.3 + 1.1));
    }
    const t0 = performance.now();
    const r = run('R', notes);
    const ms = performance.now() - t0;
    console.log(`화음 엔진 ${notes.length}음: ${ms.toFixed(0)}ms`);
    expect(Object.keys(r.fingers).length + r.unassigned.length).toBe(notes.length);
    expect(ms).toBeLessThan(500);
  });
});

describe('리뷰 지적 (화음 엔진)', () => {
  it('M1: 지속음 아래로 새 음이 들어와 같은 손가락이 두 번 쓰이면 불가능 표시', () => {
    const r = run('R', [n('held', 60, 0, 3), n('b', 59, 0.5, 0.9), n('a', 57, 1.0, 1.4)], { held: 1 });
    expect(r.fingers.held).toBe(1);
    // 지속음(1번)이 울리는 동안 그 아래 음은 어떤 번호든 순서가 맞지 않는다
    expect(r.infeasible).toEqual(expect.arrayContaining(['b', 'a']));
  });
  it('M2: 같은 음높이가 한 순간에 두 번(두 성부 공유 음)이면 같은 번호, 다른 음에 영향 없음', () => {
    const r = run('R', [n('x', 60, 0), n('y', 60, 0), n('z', 64, 0), n('w', 67, 0)]);
    expect(r.fingers.x).toBe(r.fingers.y);
    expect([r.fingers.x, r.fingers.z, r.fingers.w]).toEqual([1, 3, 5]);
    expect(r.infeasible).toEqual([]);
    const triple = run('R', [n('p', 64, 0), n('q', 64, 0), n('s', 64, 0)]);
    expect(triple.infeasible).toEqual([]);
    expect(new Set(Object.values(triple.fingers)).size).toBe(1);
  });
  it('L8: 지속음+새 음이 6개 이상이면 먼저 끝나는 지속음부터 필요한 만큼만 뗀다', () => {
    // h0(높은 음)이 가장 먼저 끝나므로 h0만 뗀 것으로 보고, h1·h2를 누른 채 위로 3음 (1·2 + 3·4·5)
    const held = [n('h0', 72, 0, 1.0), n('h1', 48, 0, 3), n('h2', 52, 0, 3)];
    const fresh = [55, 57, 59].map((m, i) => n(`f${i}`, m, 0.5, 0.9));
    const r = run('R', [...held, ...fresh]);
    expect(r.needsReview).toEqual(['f0', 'f1', 'f2']);
    // h1·h2는 계속 눌려 있으므로 새 음과 손가락이 겹치지 않는다
    for (const f of ['f0', 'f1', 'f2']) expect([r.fingers.h1, r.fingers.h2]).not.toContain(r.fingers[f]);
  });
});
