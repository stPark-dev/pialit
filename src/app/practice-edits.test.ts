// @vitest-environment jsdom
/** 운지 편집 (LIB-06·08·09·10, FNG-05·07·08): 세션 편집 API */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fingerSong } from '../core/fingering/song-fingering';
import { parseMusicXmlBytes } from '../adapters/musicxml/parse-musicxml';

vi.mock('smplr', () => ({
  CacheStorage: class {},
  SplendidGrandPiano: () => ({ load: Promise.resolve(), start: () => undefined, stop: () => undefined }),
}));

class FakeAudioContext {
  state = 'running';
  outputLatency = 0;
  baseLatency = 0;
  currentTime = 0;
  resume() {
    return Promise.resolve();
  }
}
const jobs: { scoreFingers: unknown; userFingers: unknown }[] = [];
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  terminated = false;
  constructor(readonly url: URL | string) {}
  postMessage(msg: { notes?: unknown[]; params?: unknown; scoreFingers?: unknown; userFingers?: unknown }) {
    if (!String(this.url).includes('fingering')) return;
    jobs.push({ scoreFingers: msg.scoreFingers, userFingers: msg.userFingers });
    setTimeout(() => {
      if (this.terminated) return;
      this.onmessage?.({ data: { ok: true, result: fingerSong(msg.notes as never, msg.params as never, (msg.scoreFingers ?? {}) as never, (msg.userFingers ?? {}) as never) } });
    }, 1);
  }
  terminate() {
    this.terminated = true;
  }
}

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('Worker', FakeWorker);
  jobs.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

const xmlFile = (name = 'minuet-excerpt.musicxml') => new File([readFileSync(`tests/fixtures/${name}`)], name);
const midiFile = () => new File([readFileSync('tests/fixtures/two-hand-scale.mid')], 'two-hand-scale.mid');

let dbn = 0;
async function newSession() {
  const { PracticeSession } = await import('./practice-session');
  const { IdbLibrary } = await import('../adapters/storage/idb-library');
  return new PracticeSession(new IdbLibrary(`edit-test-${dbn++}`));
}
async function settled(s: Awaited<ReturnType<typeof newSession>>) {
  await s.whenEditsSaved();
  await s.whenFingeringSettled();
}

describe('운지 편집 세션', () => {
  it('번호 고정: 엔진에 사용자 번호로 전달, 결과에 반영·표시(fromUser), 저장 후 다시 열면 복원', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const id = s.getSnapshot().song!.notes.find((n) => n.hand === 'R' && !s.getSnapshot().fingering!.fromScore.includes(n.id))!.id;
    const before = s.getSnapshot().fingering!.fingers[id];
    const f = before === 3 ? 2 : 3;
    s.setFinger(id, f);
    expect(s.getSnapshot().edits?.fingering[id]).toBe(f);
    await settled(s);
    expect(jobs.at(-1)!.userFingers).toEqual({ [id]: f });
    expect(s.getSnapshot().fingering!.fingers[id]).toBe(f);
    expect(s.getSnapshot().fingering!.fromUser).toContain(id);

    const songId = s.getSnapshot().librarySongId!;
    await s.openFile(midiFile());
    expect(s.getSnapshot().edits?.fingering ?? {}).toEqual({});
    await s.openFromLibrary(songId);
    await settled(s);
    expect(s.getSnapshot().edits?.fingering[id]).toBe(f);
    expect(s.getSnapshot().fingering!.fingers[id]).toBe(f);
  });

  it('0(해제): 고정 번호를 지우고 다시 계산', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const id = s.getSnapshot().song!.notes[3]!.id;
    s.setFinger(id, 1);
    s.clearFinger(id);
    await settled(s);
    expect(s.getSnapshot().edits?.fingering[id]).toBeUndefined();
    expect(s.getSnapshot().fingering!.fromUser).not.toContain(id);
    expect(await s.library.getEdits(s.getSnapshot().librarySongId!)).toMatchObject({ fingering: {} });
  });

  it('빠른 연속 수정: 마지막 상태가 화면·저장소에 남고 이전 계산은 취소', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const ids = s.getSnapshot().song!.notes.slice(0, 3).map((n) => n.id);
    s.setFinger(ids[0]!, 1);
    s.setFinger(ids[1]!, 2);
    s.setFinger(ids[2]!, 3);
    await settled(s);
    const fp = s.getSnapshot().fingering!;
    expect([fp.fingers[ids[0]!], fp.fingers[ids[1]!], fp.fingers[ids[2]!]]).toEqual([1, 2, 3]);
    expect((await s.library.getEdits(s.getSnapshot().librarySongId!))?.fingering).toEqual({ [ids[0]!]: 1, [ids[1]!]: 2, [ids[2]!]: 3 });
  });

  it('손 바꾸기: 곡의 손 할당이 바뀌고 저장되며, 재생 위치는 유지', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const n = s.getSnapshot().song!.notes.find((x) => x.hand === 'R')!;
    s.seekBeat(4);
    s.setHand([n.id], 'L');
    expect(s.getSnapshot().song!.notes.find((x) => x.id === n.id)!.hand).toBe('L');
    expect(s.positionBeats()).toBe(4);
    await settled(s);
    expect((await s.library.getEdits(s.getSnapshot().librarySongId!))?.hand).toEqual({ [n.id]: 'L' });
    s.setHand([n.id], 'R');
    await settled(s);
    expect(s.getSnapshot().song!.notes.find((x) => x.id === n.id)!.hand).toBe('R');
  });

  it('이 마디 다시 계산: 해당 마디의 수정만 지움 / 전체 되돌리기', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const song = s.getSnapshot().song!;
    const m0 = song.notes.find((n) => n.beat < song.measures[1]!.startBeat)!;
    const m1 = song.notes.find((n) => n.beat >= song.measures[1]!.startBeat && n.beat < song.measures[2]!.startBeat)!;
    s.setFinger(m0.id, 1);
    s.setFinger(m1.id, 2);
    s.recomputeMeasure(0);
    await settled(s);
    expect(s.getSnapshot().edits!.fingering).toEqual({ [m1.id]: 2 });
    s.resetEdits();
    await settled(s);
    expect(s.getSnapshot().edits!.fingering).toEqual({});
    expect(s.getSnapshot().fingering!.fromUser).toEqual([]);
  });

  it('MusicXML 내보내기: 최종 번호가 들어간 악보, 다시 읽으면 같은 번호 (왕복)', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const id = s.getSnapshot().song!.notes[5]!.id;
    s.setFinger(id, 4);
    await settled(s);
    const out = s.exportMusicXml();
    expect(out?.fileName).toMatch(/\.musicxml$/);
    const re = parseMusicXmlBytes(new TextEncoder().encode(out!.xml));
    if (!re.ok) throw new Error(re.error);
    const fp = s.getSnapshot().fingering!;
    for (const n of re.value.score.notes) if (fp.fingers[n.id]) expect(n.sourceFingering).toBe(fp.fingers[n.id]);
    expect(re.value.score.notes.find((n) => n.id === id)!.sourceFingering).toBe(4);
  });

  it('MXL도 내보낼 수 있고, MIDI 곡은 내보내기 없음(null)', async () => {
    const s = await newSession();
    await s.openFile(xmlFile('minuet-excerpt.mxl'));
    await settled(s);
    expect(s.exportMusicXml()?.xml).toContain('<fingering>');
    await s.openFile(midiFile());
    await settled(s);
    expect(s.exportMusicXml()).toBeNull();
  });

  it('곡이 없거나 모르는 음 id는 무시', async () => {
    const s = await newSession();
    s.setFinger('nope', 1);
    expect(s.getSnapshot().edits).toBeNull();
    await s.openFile(xmlFile());
    await settled(s);
    s.setFinger('nope', 1);
    s.setHand(['nope'], 'L');
    expect(s.getSnapshot().edits!.fingering).toEqual({});
    expect(s.getSnapshot().edits!.hand).toEqual({});
  });

  it('선택: 음 선택·해제, 곡을 닫으면 선택도 사라짐', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    const id = s.getSnapshot().song!.notes[0]!.id;
    s.select(id);
    expect(s.getSnapshot().selectedId).toBe(id);
    s.select(null);
    expect(s.getSnapshot().selectedId).toBeNull();
    s.select(id);
    s.close();
    expect(s.getSnapshot().selectedId).toBeNull();
    expect(s.getSnapshot().edits).toBeNull();
  });

  it('이전·다음 음 선택: 시간 순(같은 시각은 낮은 음부터), 끝에서 멈춤, 선택 없으면 첫 음', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    const order = [...s.getSnapshot().song!.notes].sort((a, b) => a.beat - b.beat || a.midi - b.midi).map((n) => n.id);
    s.selectAdjacent(1);
    expect(s.getSnapshot().selectedId).toBe(order[0]);
    s.selectAdjacent(1);
    expect(s.getSnapshot().selectedId).toBe(order[1]);
    s.selectAdjacent(-1);
    s.selectAdjacent(-1);
    expect(s.getSnapshot().selectedId).toBe(order[0]);
    s.select(order.at(-1)!);
    s.selectAdjacent(1);
    expect(s.getSnapshot().selectedId).toBe(order.at(-1));
  });

  it('리뷰 M1: 붙임줄 뒤쪽 음표 id로 선택해도 곡의 그 음(첫 음표 id)이 선택됨', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    const tied = s.getSnapshot().song!.notes.find((n) => (n.memberIds?.length ?? 0) > 1)!;
    expect(tied).toBeTruthy();
    s.select(tied.memberIds![1]!);
    expect(s.getSnapshot().selectedId).toBe(tied.id);
  });

  it('리뷰 M2: 다시 계산이 끝나기 전에 내보내도 방금 고정한 번호가 들어감', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const id = s.getSnapshot().song!.notes.find((n) => s.getSnapshot().fingering!.fingers[n.id] !== 5 && !s.getSnapshot().fingering!.fromScore.includes(n.id))!.id;
    s.setFinger(id, 5);
    expect(s.getSnapshot().fingeringState).toBe('computing');
    const re = parseMusicXmlBytes(new TextEncoder().encode(s.exportMusicXml()!.xml));
    if (!re.ok) throw new Error(re.error);
    expect(re.value.score.notes.find((n) => n.id === id)!.sourceFingering).toBe(5);
  });

  it('리뷰 M3: 손을 바꾼 음의 번호는 원래 보표에 내보내지 않음 (보표 이동 미지원)', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const n = s.getSnapshot().song!.notes.find((x) => x.hand === 'R' && !s.getSnapshot().fingering!.fromScore.includes(x.id))!;
    s.setHand([n.id], 'L');
    await settled(s);
    const out = s.exportMusicXml()!;
    expect(out.skipped).toEqual([n.id]);
    const re = parseMusicXmlBytes(new TextEncoder().encode(out.xml));
    if (!re.ok) throw new Error(re.error);
    expect(re.value.score.notes.find((x) => x.id === n.id)!.sourceFingering).toBeUndefined();
  });

  it('리뷰 M4: 저장이 끝나기 전에 같은 곡을 다시 열어도 마지막 수정이 읽힘', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const songId = s.getSnapshot().librarySongId!;
    const ids = s.getSnapshot().song!.notes.slice(0, 3).map((n) => n.id);
    s.setFinger(ids[0]!, 1);
    s.setFinger(ids[1]!, 2);
    s.setFinger(ids[2]!, 3);
    await s.openFromLibrary(songId);
    expect(s.getSnapshot().edits!.fingering).toEqual({ [ids[0]!]: 1, [ids[1]!]: 2, [ids[2]!]: 3 });
  });

  it('리뷰 L1: 일시정지 상태에서 손을 바꿔도 상태는 일시정지 유지', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    await s.togglePlay();
    await s.togglePlay();
    expect(s.getSnapshot().status).toBe('paused');
    s.setHand([s.getSnapshot().song!.notes[0]!.id], 'L');
    expect(s.getSnapshot().status).toBe('paused');
  });

  it('리뷰 L3: 이전 곡의 저장 실패는 다른 곡 화면에 오류로 뜨지 않음', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await settled(s);
    const lib = s.library as unknown as { putEdits: (e: unknown) => Promise<void> };
    let fail!: (e: Error) => void;
    lib.putEdits = () => new Promise((_, rej) => (fail = rej));
    s.setFinger(s.getSnapshot().song!.notes[0]!.id, 1);
    await new Promise((r) => setTimeout(r, 0));
    s.close();
    fail(new Error('disk full'));
    await s.whenEditsSaved();
    expect(s.getSnapshot().error).toBeNull();
  });
});
