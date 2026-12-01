import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ToneMidi from '@tonejs/midi';
import { parseMidi, MAX_MIDI_BYTES } from './parse-midi';

const load = (name: string) => new Uint8Array(readFileSync(`tests/fixtures/${name}`));

describe('parseMidi (PRC-01, 02, 04, 05, 06)', () => {
  it('2트랙 양손 파일: 음 수, 음높이, tick/초, velocity, 트랙', () => {
    const r = parseMidi(load('two-hand-scale.mid'));
    if (!r.ok) throw new Error(r.error);
    const v = r.value;
    expect(v.tracks.filter((t) => t.noteCount > 0)).toHaveLength(2);
    expect(v.notes).toHaveLength(15 + 9);
    const first = v.notes.find((n) => n.track === 0)!;
    expect(first).toMatchObject({ pitch: 60, onTick: 0, onSec: 0 });
    expect(first.velocity).toBeGreaterThan(0.6);
    expect(first.velocity).toBeLessThanOrEqual(1);
    const second = v.notes.filter((n) => n.track === 0)[1]!;
    expect(second.onTick).toBe(v.ppq);
    expect(second.onSec).toBeCloseTo(0.5);
  });

  it('템포, 박자표, 조표, 서스테인 페달', () => {
    const r = parseMidi(load('two-hand-scale.mid'));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.tempos[0]).toMatchObject({ tick: 0 });
    expect(r.value.tempos[0]!.bpm).toBeCloseTo(120);
    expect(r.value.timeSignatures[0]).toMatchObject({ num: 4, den: 4 });
    expect(r.value.keySignatures[0]).toMatchObject({ key: 'C', mode: 'major' });
    expect(r.value.pedals.filter((p) => p.cc === 64).map((p) => p.value)).toEqual([1, 0]);
  });

  it('템포 변화가 초 단위 시간에 반영됨', () => {
    const r = parseMidi(load('single-track-mixed.mid'));
    if (!r.ok) throw new Error(r.error);
    const lows = r.value.notes.filter((n) => n.pitch < 60 && n.track === 0);
    // 0~4박 90bpm(0.667초/박), 이후 60bpm(1초/박)
    expect(lows[4]!.onSec).toBeCloseTo(4 * (60 / 90), 3);
    expect(lows[5]!.onSec).toBeCloseTo(4 * (60 / 90) + 1, 3);
  });

  it('트랙마다 GM 악기 번호(program)를 남긴다 — 피아노 독주 여부 판단용', () => {
    const m = new ToneMidi.Midi();
    m.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 100 });
    const strings = m.addTrack();
    strings.instrument.number = 48; // String Ensemble 1
    strings.addNote({ midi: 64, ticks: 0, durationTicks: 100 });
    const r = parseMidi(new Uint8Array(m.toArray()));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.tracks.map((t) => t.program)).toEqual([0, 48]);
  });

  it('format 0(한 트랙에 여러 채널) MIDI도 채널별 악기 번호가 트랙으로 나뉘어 남는다', () => {
    // MThd: format 0, 트랙 1개, 480 ppq / MTrk: ch0 program 0, ch1 program 48, 두 채널에 음 하나씩
    const events = [
      0x00, 0xc0, 0x00, 0x00, 0xc1, 0x30,
      0x00, 0x90, 60, 100, 0x00, 0x91, 64, 100,
      0x83, 0x60, 0x80, 60, 0, 0x00, 0x81, 64, 0,
      0x00, 0xff, 0x2f, 0x00,
    ];
    const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
    const track = [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, events.length, ...events];
    const r = parseMidi(new Uint8Array([...header, ...track]));
    if (!r.ok) throw new Error(r.error);
    const used = r.value.tracks.filter((t) => t.noteCount > 0);
    expect(used.map((t) => [t.channel, t.program]).sort()).toEqual([[0, 0], [1, 48]]);
  });

  it('드럼 채널(10번) 음은 제외하고 경고', () => {
    const r = parseMidi(load('single-track-mixed.mid'));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.notes.every((n) => n.channel !== 9)).toBe(true);
    expect(r.value.tracks.some((t) => t.isDrum)).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/드럼/);
  });

  it('같은 음 겹침도 각각 별개의 음으로 보존', () => {
    const r = parseMidi(load('single-track-mixed.mid'));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.notes.filter((n) => n.pitch === 64)).toHaveLength(2);
  });

  it('음은 시작 시각 → 음높이 순으로 정렬, id는 고유하고 재파싱 시 동일 (DM-01)', () => {
    const a = parseMidi(load('two-hand-scale.mid'));
    const b = parseMidi(load('two-hand-scale.mid'));
    if (!a.ok || !b.ok) throw new Error('parse');
    const ids = a.value.notes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(b.value.notes.map((n) => n.id));
    for (let i = 1; i < a.value.notes.length; i++) {
      const [p, c] = [a.value.notes[i - 1]!, a.value.notes[i]!];
      expect(p.onTick < c.onTick || (p.onTick === c.onTick && p.pitch <= c.pitch)).toBe(true);
    }
  });

  it('곡 길이(초)', () => {
    const r = parseMidi(load('two-hand-scale.mid'));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.durationSec).toBeCloseTo(9, 1);
  });

  it('MIDI가 아닌 데이터 → 크래시 없이 오류 결과 (MD-07)', () => {
    const r = parseMidi(new TextEncoder().encode('not a midi file'));
    expect(r.ok).toBe(false);
  });

  it('바이트 변조 파일 100개 → 예외 없이 ParseResult 반환', () => {
    const base = load('two-hand-scale.mid');
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let k = 0; k < 100; k++) {
      const bytes = base.slice();
      for (let j = 0; j < 8; j++) bytes[Math.floor(rand() * bytes.length)] = Math.floor(rand() * 256);
      expect(() => parseMidi(bytes)).not.toThrow();
    }
  });

  it('크기 상한 초과 거부 (NFR-05)', () => {
    const r = parseMidi(new Uint8Array(MAX_MIDI_BYTES + 1));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/MB/);
  });

  it('잘못된 조표 값은 무시하고 경고 (@tonejs/midi 인코더 버그로 만든 파일)', () => {
    const m = new ToneMidi.Midi();
    m.header.keySignatures.push({ ticks: 0, key: 'C', scale: 'major' });
    m.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 100 });
    const r = parseMidi(m.toArray());
    if (!r.ok) throw new Error(r.error);
    expect(r.value.keySignatures).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/조표/);
  });
});

/** 최소 SMF Format 0 바이트 생성 (헤더 division, 트랙 이벤트 직접 지정) */
function smf(division: number, events: number[]): Uint8Array {
  const track = [...events, 0x00, 0xff, 0x2f, 0x00];
  const len = track.length;
  return new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (division >> 8) & 0xff, division & 0xff,
    0x4d, 0x54, 0x72, 0x6b, (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff, ...track,
  ]);
}
const NOTE = [0x00, 0x90, 60, 64, 0x60, 0x80, 60, 0];

describe('리뷰 HIGH-3: 비정상 헤더·템포', () => {
  it('ppq = 0 → 오류 결과', () => {
    const r = parseMidi(smf(0, NOTE));
    expect(r.ok).toBe(false);
  });
  it('SMPTE 타임코드 division → 지원하지 않는다는 오류 결과', () => {
    const r = parseMidi(smf(0xe728, NOTE));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/SMPTE|타임코드/);
  });
  it('0µs 템포 → 해당 템포 무시 + 경고, 유효한 결과', () => {
    const r = parseMidi(smf(480, [0x00, 0xff, 0x51, 0x03, 0, 0, 0, ...NOTE]));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.tempos.every((t) => Number.isFinite(t.bpm) && t.bpm > 0)).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/템포/);
  });
  it('88건반 밖 음 → 경고', () => {
    const r = parseMidi(smf(480, [0x00, 0x90, 10, 64, 0x60, 0x80, 10, 0]));
    if (!r.ok) throw new Error(r.error);
    expect(r.warnings.join(' ')).toMatch(/88/);
  });
});
