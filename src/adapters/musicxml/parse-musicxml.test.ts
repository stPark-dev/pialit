// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMusicXmlBytes, MAX_MUSICXML_BYTES } from './parse-musicxml';

const bytes = (name: string) => new Uint8Array(readFileSync(`tests/fixtures/${name}`));
const xml = (body: string, attrs = '<attributes><divisions>1</divisions></attributes>') =>
  new TextEncoder().encode(`<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1"><measure number="1">${attrs}${body}</measure></part></score-partwise>`);
const N = (step: string, oct: number, dur = 1, extra = '') => `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration>${extra}</note>`;

describe('parseMusicXmlBytes (LIB-02, 03, MX-01~05)', () => {
  const r = parseMusicXmlBytes(bytes('minuet-excerpt.musicxml'));
  if (!r.ok) throw new Error(r.error);
  const s = r.value.score;

  it('음 수, 보표별 수, 제목·작곡가', () => {
    expect(s.notes).toHaveLength(35);
    expect(s.notes.filter((n) => n.staff === 1)).toHaveLength(26);
    expect(s.notes.filter((n) => n.staff === 2)).toHaveLength(9);
    expect(s.title).toBe('Minuet in G (simplified test arrangement)');
    expect(s.composer).toBe('Christian Petzold (attr.)');
    expect(s.staves).toBe(2);
  });

  it('음높이·박 위치·원본 운지', () => {
    const first = s.notes[0]!;
    expect(first).toMatchObject({ midi: 74, onsetBeats: 0, durationBeats: 1, staff: 1, sourceFingering: 5, measureIndex: 0 });
    expect(s.notes.find((n) => n.midi === 78)).toMatchObject({ spelling: { step: 'F', alter: 1, octave: 5 } });
  });

  it('왼손 첫 마디 화음: 세 음 모두 박 0, 점2분음표(3박)', () => {
    const lh = s.notes.filter((n) => n.staff === 2 && n.measureIndex === 0);
    expect(lh.map((n) => n.midi)).toEqual([55, 59, 62]);
    expect(lh.every((n) => n.onsetBeats === 0 && n.durationBeats === 3)).toBe(true);
    expect(lh.map((n) => n.chord)).toEqual([false, true, true]);
  });

  it('셋잇단: 6마디 둘째 박을 3등분', () => {
    const m6 = s.notes.filter((n) => n.staff === 1 && n.measureIndex === 5).map((n) => n.onsetBeats - 15);
    expect(m6[1]).toBeCloseTo(1);
    expect(m6[2]).toBeCloseTo(1 + 1 / 3);
    expect(m6[3]).toBeCloseTo(1 + 2 / 3);
    expect(m6[4]).toBeCloseTo(2);
  });

  it('붙임줄 start/stop, 마디·박자·조표', () => {
    const ties = s.notes.filter((n) => n.tie);
    expect(ties.map((n) => [n.measureIndex, n.tie])).toEqual([[4, 'start'], [5, 'stop']]);
    expect(s.measures).toHaveLength(6);
    expect(s.measures.map((m) => m.startBeat)).toEqual([0, 3, 6, 9, 12, 15]);
    expect(s.measures[0]).toMatchObject({ timeSig: [3, 4], keyFifths: 1, lengthBeats: 3 });
  });

  it('id는 고유하고 재파싱 시 동일 (DM-01)', () => {
    const again = parseMusicXmlBytes(bytes('minuet-excerpt.musicxml'));
    if (!again.ok) throw new Error(again.error);
    const ids = s.notes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(again.value.score.notes.map((n) => n.id)).toEqual(ids);
  });

  it('렌더러용 XML 문자열을 함께 반환', () => {
    expect(r.value.xml).toContain('<score-partwise');
  });

  it('템포가 없으면 120bpm 가정 + 경고', () => {
    expect(s.tempos).toEqual([{ beat: 0, bpm: 120 }]);
    expect(r.warnings.join(' ')).toMatch(/템포/);
  });

  it('MXL(압축)도 같은 결과', () => {
    const m = parseMusicXmlBytes(bytes('minuet-excerpt.mxl'));
    if (!m.ok) throw new Error(m.error);
    expect(m.value.score.notes.map((n) => [n.id, n.midi, n.onsetBeats])).toEqual(s.notes.map((n) => [n.id, n.midi, n.onsetBeats]));
  });

  it('<sound tempo>와 <metronome>에서 템포 읽기', () => {
    const a = parseMusicXmlBytes(xml(`<direction><sound tempo="90"/></direction>${N('C', 4)}`));
    if (!a.ok) throw new Error(a.error);
    expect(a.value.score.tempos).toEqual([{ beat: 0, bpm: 90 }]);
    const b = parseMusicXmlBytes(xml(`<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>72</per-minute></metronome></direction-type></direction>${N('C', 4)}`));
    if (!b.ok) throw new Error(b.error);
    expect(b.value.score.tempos).toEqual([{ beat: 0, bpm: 72 }]);
  });

  it('쉼표·forward는 시간만 진행, 꾸밈음은 제외 + 경고', () => {
    const r2 = parseMusicXmlBytes(xml(`<note><rest/><duration>1</duration></note><forward><duration>1</duration></forward><note><grace/><pitch><step>D</step><octave>4</octave></pitch></note>${N('C', 4)}`));
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.value.score.notes.map((n) => [n.midi, n.onsetBeats])).toEqual([[60, 2]]);
    expect(r2.warnings.join(' ')).toMatch(/꾸밈음/);
  });

  it('도돌이표는 펼치지 않고 경고', () => {
    const r3 = parseMusicXmlBytes(xml(`${N('C', 4)}<barline><repeat direction="backward"/></barline>`));
    if (!r3.ok) throw new Error(r3.error);
    expect(r3.warnings.join(' ')).toMatch(/도돌이/);
  });

  it('운지 "3-1"(손가락 교체)은 첫 손가락, 범위 밖 번호는 무시', () => {
    const r4 = parseMusicXmlBytes(xml(`${N('C', 4, 1, '<notations><technical><fingering>3-1</fingering></technical></notations>')}${N('D', 4, 1, '<notations><technical><fingering>7</fingering></technical></notations>')}`));
    if (!r4.ok) throw new Error(r4.error);
    expect(r4.value.score.notes.map((n) => n.sourceFingering)).toEqual([3, undefined]);
  });

  it('깨진 XML, timewise 형식, 크기 초과 → 오류 결과', () => {
    expect(parseMusicXmlBytes(new TextEncoder().encode('<score-partwise><part>')).ok).toBe(false);
    const tw = parseMusicXmlBytes(new TextEncoder().encode('<?xml version="1.0"?><score-timewise/>'));
    expect(tw.ok).toBe(false);
    if (!tw.ok) expect(tw.error).toMatch(/timewise/);
    expect(parseMusicXmlBytes(new Uint8Array(MAX_MUSICXML_BYTES + 1)).ok).toBe(false);
  });

  it('잘못된 압축 파일 → 오류 결과', () => {
    const r5 = parseMusicXmlBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]));
    expect(r5.ok).toBe(false);
  });
});
