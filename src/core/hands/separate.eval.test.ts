// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { separateHands } from './separate';

describe('평가: 대보표 악보에서 보표 정보를 지우고 분리 (FINGERING.md §6.3, 목표 ≥ 95%)', () => {
  it.each(['minuet-excerpt.musicxml', 'review-two-part.musicxml'])('%s', async (file) => {
    const { parseMusicXmlBytes } = await import('../../adapters/musicxml/parse-musicxml');
    const { buildSongFromNotation } = await import('../model/song');
    const r = parseMusicXmlBytes(new Uint8Array(readFileSync(`tests/fixtures/${file}`)));
    if (!r.ok) throw new Error(r.error);
    const song = buildSongFromNotation(r.value.score);
    const sep = separateHands(song.notes.map((x) => ({ id: x.id, midi: x.midi, onSec: x.onSec, offSec: x.offSec })));
    const correct = song.notes.filter((x) => sep.hand[x.id] === x.hand).length;
    const acc = correct / song.notes.length;
    console.log(`손 분리 정확도 ${file}: ${(acc * 100).toFixed(1)}% (${correct}/${song.notes.length})`);
    expect(acc).toBeGreaterThanOrEqual(0.95);
  });
});
