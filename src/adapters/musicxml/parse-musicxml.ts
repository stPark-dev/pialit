/**
 * MusicXML(.musicxml/.xml) / MXL(압축) 파서 → NotationScore.
 * 브라우저 DOMParser 사용 (외부 엔티티를 불러오지 않음, NFR-06). partwise 형식만 지원.
 *
 * 2단계 처리:
 *  1) part마다 마디 안 상대 위치(박 단위)로 음을 모은다 — divisions가 마디 중간에 바뀌어도 정확
 *  2) 모든 part를 보고 마디별 공통 길이(최댓값, 비어 있으면 박자표 길이)를 정해 절대 위치를 계산
 * 단순화: 도돌이표·볼타는 펼치지 않고 적힌 순서대로, 꾸밈음·cue 음은 제외 (경고로 알림).
 */
import { unzipSync } from 'fflate';
import type { ParseResult } from '../../core/model/performance';
import type { Measure, NotatedNote, NotationScore } from '../../core/model/notation';
import type { Finger } from '../../core/fingering/types';

export const MAX_MUSICXML_BYTES = 10 * 1024 * 1024;
/** MXL 압축 해제 후 악보 크기 상한 (압축 폭탄 방지) */
export const MAX_UNZIPPED_BYTES = 30 * 1024 * 1024;
const MAX_CONTAINER_BYTES = 64 * 1024;

const STEP: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const BEAT_UNIT_QUARTERS: Readonly<Record<string, number>> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };

export interface MusicXmlParseValue {
  readonly score: NotationScore;
  /** 렌더러(OSMD)에 넘길 XML 문자열 */
  readonly xml: string;
}

function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const decl = /^﻿?<\?xml[^>]*encoding=["']([\w.:-]+)["']/i.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 200)));
  const label = decl?.[1]?.toLowerCase();
  if (label && label !== 'utf-8' && label !== 'utf8') {
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      /* 알 수 없는 인코딩 이름 → UTF-8로 시도 */
    }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function extractMxl(bytes: Uint8Array): string {
  const meta = unzipSync(bytes, { filter: (f) => f.name === 'META-INF/container.xml' && f.originalSize <= MAX_CONTAINER_BYTES });
  let path: string | undefined;
  const container = meta['META-INF/container.xml'];
  if (container) {
    const doc = new DOMParser().parseFromString(decodeText(container), 'application/xml');
    path = doc.querySelector('rootfile')?.getAttribute('full-path') ?? undefined;
  }
  if (!path) {
    const names: string[] = [];
    unzipSync(bytes, { filter: (f) => (names.push(f.name), false) });
    path = names.find((f) => !f.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(f));
  }
  if (!path) throw new Error('압축 파일 안에서 MusicXML 악보를 찾지 못했습니다');
  let declared = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (f.name !== path) return false;
      declared = f.originalSize;
      return f.originalSize <= MAX_UNZIPPED_BYTES;
    },
  });
  const file = files[path];
  if (declared > MAX_UNZIPPED_BYTES || (file && file.byteLength > MAX_UNZIPPED_BYTES)) {
    throw new Error(`압축을 푼 악보가 너무 큽니다 (최대 ${MAX_UNZIPPED_BYTES / 1024 / 1024}MB)`);
  }
  if (!file) throw new Error('압축 파일 안에서 MusicXML 악보를 찾지 못했습니다');
  return decodeText(file);
}

const text = (el: Element | null | undefined, sel: string) => el?.querySelector(sel)?.textContent?.trim();
const num = (el: Element | null | undefined, sel: string): number | undefined => {
  const t = text(el, sel);
  return t == null || t === '' ? undefined : Number(t);
};

function parseFingering(note: Element): Finger | undefined {
  const raw = text(note, 'notations technical fingering');
  const f = raw ? Number(raw.split(/[-,\s]/)[0]) : NaN;
  return f >= 1 && f <= 5 ? (f as Finger) : undefined;
}

function tempoOf(el: Element): number | undefined {
  const sound = el.tagName === 'sound' ? el : el.querySelector('sound[tempo]');
  const s = sound?.getAttribute('tempo');
  if (s && Number(s) > 0 && Number.isFinite(Number(s))) return Number(s);
  const perMin = num(el, 'metronome per-minute');
  if (!(perMin && perMin > 0 && Number.isFinite(perMin))) return undefined;
  const unit = text(el, 'metronome beat-unit') ?? 'quarter';
  const dots = el.querySelectorAll('metronome beat-unit-dot').length;
  return perMin * (BEAT_UNIT_QUARTERS[unit] ?? 1) * (dots ? 2 - 0.5 ** dots : 1);
}

type Draft = Omit<NotatedNote, 'onsetBeats'> & { readonly rel: number };

interface PartMeasure {
  readonly number: string;
  readonly filled: number;
  readonly timeSig: readonly [number, number];
  readonly keyFifths: number;
}

export function parseMusicXmlBytes(bytes: Uint8Array): ParseResult<MusicXmlParseValue> {
  if (bytes.byteLength > MAX_MUSICXML_BYTES) {
    return { ok: false, error: `악보 파일이 너무 큽니다 (최대 ${MAX_MUSICXML_BYTES / 1024 / 1024}MB)` };
  }
  let xml: string;
  try {
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    xml = isZip ? extractMxl(bytes) : decodeText(bytes);
  } catch (e) {
    return { ok: false, error: `악보 파일을 열 수 없습니다: ${e instanceof Error ? e.message : String(e)}` };
  }
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) return { ok: false, error: '악보 파일의 XML 형식이 올바르지 않습니다' };
  const root = doc.documentElement;
  if (root.tagName === 'score-timewise') return { ok: false, error: 'score-timewise 형식의 MusicXML은 아직 지원하지 않습니다' };
  if (root.tagName !== 'score-partwise') return { ok: false, error: 'MusicXML 악보(score-partwise)가 아닙니다' };

  const warnings = new Set<string>();
  const drafts: Draft[] = [];
  const tempoDrafts: { measure: number; rel: number; bpm: number }[] = [];
  const partMeasures: PartMeasure[][] = [];
  let graceCount = 0;
  let hasRepeat = false;
  let staffOffset = 0;

  // ── 1단계: part별로 마디 안 상대 위치(박) 수집 ──
  root.querySelectorAll(':scope > part').forEach((part, pi) => {
    let divisions = 1;
    let timeSig: [number, number] = [4, 4];
    let keyFifths = 0;
    let staves = 1;
    let k = 0;
    const measures: PartMeasure[] = [];

    part.querySelectorAll(':scope > measure').forEach((m, mi) => {
      let pos = 0;
      let lastOnset = 0;
      let filled = 0;
      const beatsOf = (el: Element) => {
        const d = num(el, ':scope > duration');
        if (d === undefined) return 0;
        if (!(Number.isFinite(d) && d >= 0)) {
          warnings.add('올바르지 않은 음 길이(duration)를 0으로 처리했습니다');
          return 0;
        }
        return d / divisions;
      };
      for (const el of Array.from(m.children)) {
        switch (el.tagName) {
          case 'attributes': {
            const d = num(el, 'divisions');
            if (d !== undefined) {
              if (Number.isFinite(d) && d > 0) divisions = d;
              else warnings.add(`올바르지 않은 divisions 값(${d})은 무시했습니다`);
            }
            const beats = num(el, 'time > beats');
            const type = num(el, 'time > beat-type');
            if (beats && type && beats > 0 && type > 0) timeSig = [beats, type];
            const fifths = num(el, 'key > fifths');
            if (fifths !== undefined && Number.isFinite(fifths)) keyFifths = fifths;
            const st = num(el, 'staves');
            if (st && st > 0) staves = st;
            break;
          }
          case 'backup':
            pos = Math.max(0, pos - beatsOf(el));
            break;
          case 'forward':
            pos += beatsOf(el);
            filled = Math.max(filled, pos);
            break;
          case 'direction':
          case 'sound': {
            const bpm = tempoOf(el);
            if (bpm) tempoDrafts.push({ measure: mi, rel: pos, bpm });
            break;
          }
          case 'barline':
            if (el.querySelector('repeat, ending')) hasRepeat = true;
            break;
          case 'note': {
            if (el.querySelector(':scope > grace')) {
              graceCount++;
              break;
            }
            const isChord = !!el.querySelector(':scope > chord');
            const dur = beatsOf(el);
            const onset = isChord ? lastOnset : pos;
            const pitch = el.querySelector(':scope > pitch');
            const isCue = !!el.querySelector(':scope > cue');
            if (pitch && !isCue) {
              const step = text(pitch, 'step') ?? 'C';
              const alter = num(pitch, 'alter') ?? 0;
              const octave = num(pitch, 'octave') ?? 4;
              const ties = Array.from(el.querySelectorAll(':scope > tie')).map((t) => t.getAttribute('type'));
              const tie = ties.includes('start') && ties.includes('stop') ? 'both' : ties.includes('start') ? 'start' : ties.includes('stop') ? 'stop' : undefined;
              const finger = parseFingering(el);
              drafts.push({
                id: `x${pi}-m${mi}-n${k++}`,
                midi: (octave + 1) * 12 + (STEP[step] ?? 0) + Math.round(Number.isFinite(alter) ? alter : 0),
                spelling: { step, alter, octave },
                measureIndex: mi,
                staff: staffOffset + (num(el, ':scope > staff') ?? 1),
                voice: text(el, ':scope > voice') ?? '1',
                rel: onset,
                durationBeats: dur,
                chord: isChord,
                ...(tie ? { tie } : {}),
                ...(finger ? { sourceFingering: finger } : {}),
              });
            }
            if (!isChord) {
              lastOnset = pos;
              pos += dur;
            }
            filled = Math.max(filled, pos);
            break;
          }
        }
      }
      measures.push({ number: m.getAttribute('number') ?? String(mi + 1), filled, timeSig, keyFifths });
    });
    partMeasures.push(measures);
    staffOffset += staves;
  });

  // ── 2단계: 마디별 공통 길이 → 절대 위치 ──
  const count = Math.max(0, ...partMeasures.map((p) => p.length));
  const measures: Measure[] = [];
  let start = 0;
  for (let mi = 0; mi < count; mi++) {
    const first = partMeasures.find((p) => p[mi])?.[mi];
    const ts = first?.timeSig ?? [4, 4];
    const filled = Math.max(0, ...partMeasures.map((p) => p[mi]?.filled ?? 0));
    const lengthBeats = filled > 0 ? filled : (ts[0] * 4) / ts[1];
    measures.push({ index: mi, number: first?.number ?? String(mi + 1), startBeat: start, lengthBeats, timeSig: ts, keyFifths: first?.keyFifths ?? 0 });
    start += lengthBeats;
  }
  const notes: NotatedNote[] = drafts
    .map(({ rel, ...d }) => ({ ...d, onsetBeats: measures[d.measureIndex]!.startBeat + rel }))
    .sort((a, b) => a.onsetBeats - b.onsetBeats || a.staff - b.staff || a.midi - b.midi);

  const tempos: { beat: number; bpm: number }[] = [];
  for (const t of tempoDrafts.map((t) => ({ beat: measures[t.measure]!.startBeat + t.rel, bpm: t.bpm })).sort((a, b) => a.beat - b.beat)) {
    if (!tempos.some((x) => Math.abs(x.beat - t.beat) < 1e-9)) tempos.push(t);
  }
  if (tempos.length === 0) {
    warnings.add('악보에 템포가 없어 120bpm으로 가정했습니다');
    tempos.push({ beat: 0, bpm: 120 });
  } else if (tempos[0]!.beat > 0) {
    warnings.add('첫 템포 전 구간은 120bpm으로 가정했습니다');
    tempos.unshift({ beat: 0, bpm: 120 });
  }

  if (notes.length === 0) warnings.add('연주할 음이 없습니다');
  if (staffOffset > 2) warnings.add(`보표가 ${staffOffset}개입니다. 첫 보표는 오른손, 나머지는 왼손으로 가정합니다`);
  if (graceCount > 0) warnings.add(`꾸밈음 ${graceCount}개는 아직 재생·운지에서 제외됩니다`);
  if (hasRepeat) warnings.add('도돌이표·볼타는 아직 펼쳐 재생하지 않습니다 (적힌 순서대로 한 번만 재생)');

  const title = text(root, 'work > work-title') || text(root, 'movement-title') || undefined;
  const composer = text(root, 'identification > creator[type="composer"]') || undefined;

  return {
    ok: true,
    warnings: [...warnings],
    value: { xml, score: { title, composer, measures, notes, tempos, staves: Math.max(1, staffOffset) } },
  };
}
