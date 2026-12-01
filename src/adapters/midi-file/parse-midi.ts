/**
 * MIDI 파서 어댑터 — @tonejs/midi(MIT)를 감싸 PerformanceData로 변환한다.
 * 라이브러리는 2023년 이후 정체 상태라 이 파일 밖으로 타입이 새지 않게 격리한다 (ARCHITECTURE.md §2.1).
 */
import ToneMidi from '@tonejs/midi';
import type { ParseResult, PerformanceData, PerformanceNote } from '../../core/model/performance';

const { Midi } = ToneMidi;

export const MAX_MIDI_BYTES = 1024 * 1024;
const DRUM_CHANNEL = 9;
const PEDAL_CCS = [64, 66, 67] as const;

export function parseMidi(bytes: Uint8Array): ParseResult<PerformanceData> {
  if (bytes.byteLength > MAX_MIDI_BYTES) {
    return { ok: false, error: `MIDI 파일이 너무 큽니다 (최대 ${MAX_MIDI_BYTES / 1024 / 1024}MB)` };
  }
  if (bytes.byteLength >= 14 && bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64) {
    const division = (bytes[12]! << 8) | bytes[13]!;
    if (division & 0x8000) return { ok: false, error: 'SMPTE 타임코드 기반 MIDI 파일은 아직 지원하지 않습니다' };
    if (division === 0) return { ok: false, error: 'MIDI 헤더의 박 분해능(PPQ)이 0입니다' };
  }
  let midi: InstanceType<typeof Midi>;
  try {
    midi = new Midi(bytes);
  } catch (e) {
    return { ok: false, error: `MIDI 파일을 읽을 수 없습니다: ${e instanceof Error ? e.message : String(e)}` };
  }

  const warnings: string[] = [];
  const notes: Omit<PerformanceNote, 'id'>[] = [];
  const pedals: { tick: number; cc: 64 | 66 | 67; value: number }[] = [];
  const tracks = midi.tracks.map((t, index) => {
    const isDrum = t.channel === DRUM_CHANNEL || t.instrument.percussion;
    if (isDrum && t.notes.length > 0) warnings.push(`트랙 ${index + 1}은 드럼 채널이라 제외했습니다`);
    if (!isDrum) {
      for (const n of t.notes) {
        if (!Number.isFinite(n.time) || !Number.isFinite(n.duration)) continue;
        notes.push({
          pitch: n.midi,
          onTick: n.ticks,
          offTick: n.ticks + n.durationTicks,
          onSec: n.time,
          offSec: n.time + n.duration,
          velocity: Math.min(1, Math.max(0, n.velocity)),
          track: index,
          channel: t.channel,
        });
      }
      for (const cc of PEDAL_CCS) {
        for (const c of t.controlChanges[cc] ?? []) pedals.push({ tick: c.ticks, cc, value: c.value });
      }
    }
    return { index, name: t.name, channel: t.channel, program: t.instrument.number, noteCount: t.notes.length, isDrum };
  });

  notes.sort((a, b) => a.onTick - b.onTick || a.pitch - b.pitch || a.track - b.track);
  const counters = new Map<number, number>();
  const withIds: PerformanceNote[] = notes.map((n) => {
    const k = counters.get(n.track) ?? 0;
    counters.set(n.track, k + 1);
    return { ...n, id: `p${n.track}-${k}` };
  });

  if (!(Number.isInteger(midi.header.ppq) && midi.header.ppq > 0)) {
    return { ok: false, error: `MIDI 헤더의 박 분해능(PPQ)이 올바르지 않습니다: ${midi.header.ppq}` };
  }
  const rawTempos = midi.header.tempos.map((t) => ({ tick: t.ticks, bpm: t.bpm }));
  let tempos = rawTempos.filter((t) => Number.isFinite(t.bpm) && t.bpm > 0 && t.bpm < 2000);
  if (tempos.length < rawTempos.length) warnings.push(`올바르지 않은 템포 ${rawTempos.length - tempos.length}개를 무시했습니다`);
  const outside = withIds.filter((n) => n.pitch < 21 || n.pitch > 108).length;
  if (outside > 0) warnings.push(`88건반 범위 밖의 음 ${outside}개는 소리만 나고 건반·롤에는 표시되지 않습니다`);
  if (tempos.length === 0 || tempos[0]!.tick > 0) {
    warnings.push('시작 템포 정보가 없어 120bpm으로 가정했습니다');
    tempos = [{ tick: 0, bpm: 120 }, ...tempos];
  }
  if (withIds.length === 0) warnings.push('연주할 음이 없습니다');

  return {
    ok: true,
    warnings,
    value: {
      ppq: midi.header.ppq,
      notes: withIds,
      tempos,
      timeSignatures: midi.header.timeSignatures.map((t) => ({
        tick: t.ticks,
        num: t.timeSignature[0] ?? 4,
        den: t.timeSignature[1] ?? 4,
      })),
      keySignatures: midi.header.keySignatures.flatMap((k) => {
        if (!k.key) {
          warnings.push(`${k.ticks}틱의 조표 값이 올바르지 않아 무시했습니다`);
          return [];
        }
        return [{ tick: k.ticks, key: k.key, mode: k.scale === 'minor' ? ('minor' as const) : ('major' as const) }];
      }),
      pedals: pedals.sort((a, b) => a.tick - b.tick),
      tracks,
      durationSec: withIds.reduce((m, n) => Math.max(m, n.offSec), 0),
    },
  };
}
