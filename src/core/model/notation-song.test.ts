// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMusicXmlBytes } from '../../adapters/musicxml/parse-musicxml';
import { buildSongFromNotation } from './song';

const score = (() => {
  const r = parseMusicXmlBytes(new Uint8Array(readFileSync('tests/fixtures/minuet-excerpt.musicxml')));
  if (!r.ok) throw new Error(r.error);
  return r.value.score;
})();

describe('buildSongFromNotation', () => {
  const song = buildSongFromNotation(score);
  it('붙임줄 음은 하나의 소리로 합침 (35 → 34음), 길이 합산, 구성 id 보존', () => {
    expect(song.notes).toHaveLength(34);
    const a3 = song.notes.find((n) => n.midi === 57)!;
    expect(a3.beat).toBe(12);
    expect(a3.durationBeats).toBe(4);
    expect(a3.memberIds).toEqual(score.notes.filter((x) => x.tie).map((x) => x.id));
    expect(a3.memberIds).toHaveLength(2);
  });
  it('보표 1 = 오른손, 보표 2 = 왼손, 방식 staves', () => {
    expect(song.handMethod).toBe('staves');
    expect(song.notes.filter((n) => n.hand === 'R')).toHaveLength(26);
    expect(song.notes.filter((n) => n.hand === 'L')).toHaveLength(8);
  });
  it('초 단위 시간 = 템포 맵(120bpm)', () => {
    const last = song.notes.at(-1)!;
    expect(last.onSec).toBeCloseTo(song.tempoMap.secondsAt(last.beat));
    expect(song.durationBeats).toBe(18);
  });
});
