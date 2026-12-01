/**
 * 재생·표시용 곡 모델: PerformanceData + 손 할당 → 박/초 시간을 모두 가진 음 목록.
 * (Phase 1: MIDI 원본만. MusicXML 경로와 NotationScore 연결은 이후 단계)
 */
import { TempoMap } from '../playback/tempo-map';
import type { PlaybackEvent, Hand } from '../playback/transport';
import type { PerformanceData } from './performance';
import type { NotationScore } from './notation';
import { NoteTimeIndex } from './time-index';
import { measuresFromTimeSignatures, type SongMeasure } from './measures';
import { separateHands } from '../hands/separate';

export interface SongNote extends PlaybackEvent {
  readonly onSec: number;
  readonly offSec: number;
  /** 악보 유래: 붙임줄로 합친 경우 구성 음표 id들 (첫 번째 = 이 음의 id) */
  readonly memberIds?: readonly string[];
}

export interface HandAssignment {
  /** tracks: 2트랙 곡의 트랙 기반 / estimated: 비용 기반 손 분리(자동 추정) / staves: 악보 보표 기준 */
  readonly method: 'tracks' | 'estimated' | 'staves';
  readonly hand: Readonly<Record<string, Hand>>;
}

export interface Song {
  readonly notes: readonly SongNote[];
  readonly tempoMap: TempoMap;
  readonly lowest: number;
  readonly highest: number;
  readonly durationBeats: number;
  readonly handMethod: HandAssignment['method'];
  /** 시간 구간 질의용 인덱스 (매 프레임 전체 음 순회 방지) */
  readonly index: NoteTimeIndex<SongNote>;
  /** 마디 격자 (MIDI는 박자표로 생성, 악보는 악보 마디) */
  readonly measures: readonly SongMeasure[];
}

const quantile = (xs: readonly number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};

/**
 * MIDI 손 할당 (FINGERING.md §6.1): 음이 있는 트랙이 2개이고 음역이 위아래로 나뉘면 트랙 기준,
 * 그 밖에는 비용 기반 손 분리(§6.2, 자동 추정).
 */
export function assignHands(perf: PerformanceData): HandAssignment {
  const used = perf.tracks.filter((t) => !t.isDrum && perf.notes.some((n) => n.track === t.index));
  if (used.length === 2) {
    const pitches = (track: number) => perf.notes.filter((n) => n.track === track).map((n) => n.pitch);
    const [a, b] = [pitches(used[0]!.index), pitches(used[1]!.index)];
    const aHigh = quantile(a, 0.5) >= quantile(b, 0.5);
    const [hi, lo] = aHigh ? [a, b] : [b, a];
    // 높은 트랙의 아래쪽 1/4이 낮은 트랙의 위쪽 1/4보다 높아야 "위아래로 나뉜" 것으로 본다
    if (quantile(hi, 0.25) > quantile(lo, 0.75)) {
      const rTrack = aHigh ? used[0]!.index : used[1]!.index;
      return { method: 'tracks', hand: Object.fromEntries(perf.notes.map((n) => [n.id, n.track === rTrack ? 'R' : 'L'])) };
    }
  }
  const sep = separateHands(perf.notes.map((n) => ({ id: n.id, midi: n.pitch, onSec: n.onSec, offSec: n.offSec })));
  return { method: 'estimated', hand: sep.hand };
}

export function buildSong(perf: PerformanceData, hands: HandAssignment): Song {
  const tempoMap = new TempoMap(perf.tempos.map((t) => ({ beat: t.tick / perf.ppq, bpm: t.bpm })));
  const notes: SongNote[] = perf.notes.map((n) => {
    const hand = hands.hand[n.id];
    if (!hand) throw new Error(`음 ${n.id}의 손 할당이 없습니다`);
    const beat = n.onTick / perf.ppq;
    const durationBeats = (n.offTick - n.onTick) / perf.ppq;
    return {
      id: n.id,
      midi: n.pitch,
      beat,
      durationBeats,
      velocity: n.velocity,
      hand,
      onSec: tempoMap.secondsAt(beat),
      offSec: tempoMap.secondsAt(beat + durationBeats),
    };
  });
  const end = notes.reduce((m, n) => Math.max(m, n.beat + n.durationBeats), 0);
  const measures = measuresFromTimeSignatures(perf.timeSignatures.map((t) => ({ beat: t.tick / perf.ppq, num: t.num, den: t.den })), end);
  return finishSong(notes, tempoMap, hands.method, measures);
}

const DEFAULT_SCORE_VELOCITY = 0.7;

/** 악보 → 곡: 붙임줄 음은 하나의 소리로 합치고, 보표 1 = 오른손 / 나머지 = 왼손 */
export function buildSongFromNotation(score: NotationScore): Song {
  const tempoMap = new TempoMap(score.tempos);
  const out: { id: string; midi: number; beat: number; end: number; hand: Hand; members: string[] }[] = [];
  const open = new Map<string, (typeof out)[number]>();
  for (const n of score.notes) {
    // 같은 보표·같은 성부·같은 음이고, 앞 음이 끝나는 바로 그 위치에서 시작할 때만 이어 붙인다
    const key = `${n.staff}|${n.voice}|${n.midi}`;
    const prev = open.get(key);
    const continuing = (n.tie === 'stop' || n.tie === 'both') && prev && Math.abs(n.onsetBeats - prev.end) < 1e-6 ? prev : null;
    if (prev && !continuing && n.onsetBeats >= prev.end - 1e-6) open.delete(key);
    if (continuing) {
      continuing.end = Math.max(continuing.end, n.onsetBeats + n.durationBeats);
      continuing.members.push(n.id);
      if (n.tie === 'stop') open.delete(key);
      continue;
    }
    const item = { id: n.id, midi: n.midi, beat: n.onsetBeats, end: n.onsetBeats + n.durationBeats, hand: (n.staff === 1 ? 'R' : 'L') as Hand, members: [n.id] };
    out.push(item);
    if (n.tie === 'start' || n.tie === 'both') open.set(key, item);
  }
  const notes: SongNote[] = out.map((x) => ({
    id: x.id,
    midi: x.midi,
    beat: x.beat,
    durationBeats: x.end - x.beat,
    velocity: DEFAULT_SCORE_VELOCITY,
    hand: x.hand,
    onSec: tempoMap.secondsAt(x.beat),
    offSec: tempoMap.secondsAt(x.end),
    memberIds: x.members,
  }));
  const measures = score.measures.map((m) => ({ index: m.index, number: m.number, startBeat: m.startBeat, lengthBeats: m.lengthBeats, timeSig: m.timeSig }));
  return finishSong(notes, tempoMap, 'staves', measures.length ? measures : measuresFromTimeSignatures([], 0));
}

function finishSong(notes: SongNote[], tempoMap: TempoMap, method: HandAssignment['method'], measures: readonly SongMeasure[]): Song {
  const pitches = notes.map((n) => n.midi);
  return {
    notes,
    tempoMap,
    lowest: pitches.length ? Math.min(...pitches) : 60,
    highest: pitches.length ? Math.max(...pitches) : 72,
    durationBeats: notes.reduce((m, n) => Math.max(m, n.beat + n.durationBeats), 0),
    handMethod: method,
    index: new NoteTimeIndex(notes),
    measures,
  };
}
