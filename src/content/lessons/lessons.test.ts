import { describe, expect, it } from 'vitest';
import { loadLessons } from './index';
import { midiOf } from '../../core/quiz/staff';

describe('레슨 콘텐츠 (LRN-01, LRN §3.2)', () => {
  const { lessons, errors } = loadLessons();
  it('모든 레슨이 스키마 검증을 통과 (형식 오류 시 이 테스트가 실패해 배포 차단)', () => {
    expect(errors).toEqual([]);
  });
  it('P2 기초 범위: 악보 읽기 5, 건반 이해 4, 운지법 3', () => {
    const count = (c: string) => lessons.filter((l) => l.course === c).length;
    expect([count('reading'), count('keyboard'), count('fingering')]).toEqual([5, 4, 3]);
  });
  it('직접 해보기의 악보 그림과 기대 음이 일치 (그림을 보고 치는 단계)', () => {
    for (const l of lessons) {
      for (const s of l.steps) {
        if (s.kind !== 'try' || s.visual?.kind !== 'staff') continue;
        const shown = s.visual.notes.map(midiOf);
        if (s.expect.mode === 'sequence') expect([l.id, shown]).toEqual([l.id, [...s.expect.notes]]);
        else for (const m of s.expect.notes) expect([l.id, shown.includes(m)]).toEqual([l.id, true]);
      }
    }
  });
  it('운지 레슨의 직접 해보기는 "손가락은 확인하지 않음"을 알림 (LRN §3.2, PRC-63)', () => {
    for (const l of lessons.filter((x) => x.course === 'fingering')) {
      for (const s of l.steps) if (s.kind === 'try') expect([l.id, s.hint ?? '']).toEqual([l.id, expect.stringContaining('손가락')]);
    }
  });
  it('계이름 라벨이 실제 음과 맞음 (도레미 라벨이 붙은 악보 그림)', () => {
    const SOL: Record<string, string> = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' };
    for (const l of lessons) {
      for (const s of l.steps) {
        if (s.kind === 'quiz' || s.kind === 'checklist' || !s.visual || s.visual.kind !== 'staff') continue;
        for (const n of s.visual.notes) if (n.label && Object.values(SOL).includes(n.label)) expect([l.id, n.label]).toEqual([l.id, SOL[n.step]]);
      }
    }
  });
  it('건반 그림의 계이름 라벨이 실제 건반과 맞음', () => {
    const PC: Record<string, number> = { 도: 0, 레: 2, 미: 4, 파: 5, 솔: 7, 라: 9, 시: 11 };
    for (const l of lessons) {
      for (const s of l.steps) {
        if (s.kind === 'quiz' || s.kind === 'checklist' || s.visual?.kind !== 'keyboard') continue;
        for (const h of s.visual.highlight ?? []) {
          const name = h.label?.replace(/\d+$/, '');
          if (name && name in PC) expect([l.id, h.midi % 12]).toEqual([l.id, PC[name]]);
          const oct = h.label?.match(/(\d+)$/)?.[1];
          if (name && name in PC && oct) expect([l.id, Math.floor(h.midi / 12) - 1]).toEqual([l.id, Number(oct)]);
        }
      }
    }
  });
});

describe('설명 문구의 음악적 사실 확인', () => {
  it('같은 오선 위치에서 낮은음자리표 이름 = 높은음자리표 이름의 3도 위 (reading-3 설명과 일치)', async () => {
    const { noteAtPosition } = await import('../../core/quiz/staff');
    const ORDER = 'CDEFGAB';
    for (let pos = 0; pos <= 8; pos++) {
      const t = noteAtPosition(pos, 'treble').step;
      const b = noteAtPosition(pos, 'bass').step;
      expect(ORDER[(ORDER.indexOf(t) + 2) % 7]).toBe(b);
    }
    const { lessons } = loadLessons();
    const text = JSON.stringify(lessons.find((l) => l.id === 'reading-3'));
    expect(text).toContain('3도 위');
    expect(text).not.toContain('3도 아래');
  });
});
