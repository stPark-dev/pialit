import { describe, expect, it } from 'vitest';
import { parsePigFile, spelledToMidi, skyline } from './pig';
import { matchRates } from './metrics';

// PIG 형식 (README 기준, 실제 파일로 재확인 필요):
// noteID onset offset spelledPitch onsetVel offsetVel channel(0=RH,1=LH) finger(RH 양수, LH 음수, 교체는 "a_b")
const SAMPLE = `//Version: PianoFingering_v170101
0	0.000000	0.500000	C4	64	80	0	1
1	0.500000	1.000000	D4	64	80	0	2
2	0.500000	1.500000	C3	64	80	1	-5
3	1.000000	1.500000	Eb4	64	80	0	3_1
4	1.000000	1.500000	G4	64	80	0	5
`;

describe('PIG 파서', () => {
  it('철자 음높이 → MIDI', () => {
    expect(spelledToMidi('C4')).toBe(60);
    expect(spelledToMidi('C#4')).toBe(61);
    expect(spelledToMidi('Eb4')).toBe(63);
    expect(spelledToMidi('B#3')).toBe(60);
    expect(spelledToMidi('Cb4')).toBe(59);
    expect(spelledToMidi('F##5')).toBe(79);
    expect(spelledToMidi('A0')).toBe(21);
  });

  it('잘못된 음높이는 거부', () => {
    expect(() => spelledToMidi('H4')).toThrow();
    expect(() => spelledToMidi('C')).toThrow();
  });

  it('줄 단위 파싱: 손, 손가락, 손가락 교체(첫 손가락 사용)', () => {
    const notes = parsePigFile(SAMPLE);
    expect(notes).toHaveLength(5);
    expect(notes[0]).toMatchObject({ id: '0', midi: 60, hand: 'R', finger: 1, onSec: 0, offSec: 0.5 });
    expect(notes[2]).toMatchObject({ hand: 'L', finger: 5, midi: 48 });
    expect(notes[3]).toMatchObject({ midi: 63, finger: 3, substitution: [3, 1] });
  });

  it('형식이 깨진 줄은 줄 번호와 함께 오류', () => {
    expect(() => parsePigFile('0\t0\t1\tC4\t64\t80\t0\n')).toThrow(/1번째 줄/);
  });

  it('skyline: 손별로 같은 시작 시각 중 오른손은 최고음, 왼손은 최저음만', () => {
    const notes = parsePigFile(SAMPLE);
    expect(skyline(notes, 'R').map((n) => n.id)).toEqual(['0', '1', '4']);
    expect(skyline(notes, 'L').map((n) => n.id)).toEqual(['2']);
  });
});

describe('일치율 지표 (Nakamura et al. 2020)', () => {
  const est = { a: 1, b: 2, c: 3, d: 4 } as const;
  const gts = [
    { a: 1, b: 2, c: 3, d: 5 },
    { a: 1, b: 3, c: 3, d: 4 },
  ];

  it('M_gen = 정답별 일치율 평균, M_high = 최대, M_soft = 하나라도 일치', () => {
    const r = matchRates(est, gts);
    expect(r.gen).toBeCloseTo((3 / 4 + 3 / 4) / 2);
    expect(r.high).toBeCloseTo(3 / 4);
    expect(r.soft).toBeCloseTo(1);
    expect(r.notes).toBe(4);
  });

  it('추정값이 없는 음은 불일치로 계산', () => {
    const r = matchRates({ a: 1 }, [{ a: 1, b: 2 }]);
    expect(r.gen).toBeCloseTo(0.5);
  });

  it('정답이 없으면 오류', () => {
    expect(() => matchRates(est, [])).toThrow();
  });
});

describe('리뷰 Med-2: 주석자가 라벨하지 않은 음은 그 주석자 계산에서 제외', () => {
  it('다른 손으로 분류한 음은 불일치로 세지 않음', () => {
    const r = matchRates({ a: 1, b: 2 }, [{ a: 1, b: 2 }, { a: 1 }]);
    expect(r.gen).toBeCloseTo(1);
    expect(r.coverage).toBeCloseTo(3 / 4);
  });
  it('평가할 음이 없으면 오류 (NaN 방지)', () => {
    expect(() => matchRates({}, [{}])).toThrow();
  });
});
