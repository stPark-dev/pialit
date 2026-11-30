// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMusicXmlBytes } from './parse-musicxml';
import { writeFingerings } from './write-fingering';

const xml = readFileSync('tests/fixtures/minuet-excerpt.musicxml', 'utf8');
const parse = (text: string) => {
  const r = parseMusicXmlBytes(new TextEncoder().encode(text));
  if (!r.ok) throw new Error(r.error);
  return r.value.score;
};

describe('MusicXML 손가락 번호 쓰기 (LIB-10, MX-06 왕복)', () => {
  it('지정한 번호를 넣고, 다시 읽으면 같은 번호 (기존 번호는 교체)', () => {
    const score = parse(xml);
    const ids = score.notes.map((n) => n.id);
    const fingers = { [ids[0]!]: 2, [ids[3]!]: 4, [ids[10]!]: 1 } as const;
    const out = writeFingerings(xml, fingers);
    const again = parse(out);
    expect(again.notes.map((n) => n.id)).toEqual(ids);
    expect(again.notes.find((n) => n.id === ids[0])!.sourceFingering).toBe(2);
    expect(again.notes.find((n) => n.id === ids[3])!.sourceFingering).toBe(4);
    expect(again.notes.find((n) => n.id === ids[10])!.sourceFingering).toBe(1);
    expect(again.notes.map((n) => [n.midi, n.onsetBeats])).toEqual(score.notes.map((n) => [n.midi, n.onsetBeats]));
  });
  it('번호가 없는 음의 기존 원본 번호는 그대로', () => {
    const score = parse(xml);
    const original = score.notes.filter((n) => n.sourceFingering).map((n) => [n.id, n.sourceFingering]);
    const again = parse(writeFingerings(xml, {}));
    expect(again.notes.filter((n) => n.sourceFingering).map((n) => [n.id, n.sourceFingering])).toEqual(original);
  });
  it('XML 선언·루트 형식 유지, 잘못된 XML은 오류', () => {
    const out = writeFingerings(xml, {});
    expect(out.startsWith('<?xml')).toBe(true);
    expect(out).toContain('<score-partwise');
    expect(() => writeFingerings('<broken', {})).toThrow();
  });
});
