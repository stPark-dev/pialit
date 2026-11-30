// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fingerSong } from '../core/fingering/song-fingering';

const piano = { started: [] as { note: number; time?: number }[], loadResolve: null as null | (() => void) };
vi.mock('smplr', () => ({
  CacheStorage: class {},
  SplendidGrandPiano: () => ({
    load: new Promise<void>((res) => (piano.loadResolve = res)),
    start: (e: { note: number; time?: number }) => piano.started.push(e),
    stop: () => undefined,
  }),
}));
let audioNow = 0;
class FakeAudioContext {
  state = 'running';
  outputLatency = 0;
  baseLatency = 0;
  get currentTime() {
    return audioNow;
  }
  resume() {
    return Promise.resolve();
  }
}
const workers: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror = null;
  constructor(readonly url: URL | string) {
    workers.push(this);
  }
  postMessage(msg: { notes?: unknown[]; params?: unknown; scoreFingers?: unknown }) {
    if (!String(this.url).includes('fingering')) return;
    setTimeout(() => this.onmessage?.({ data: { ok: true, result: fingerSong(msg.notes as never, msg.params as never, (msg.scoreFingers ?? {}) as never) } }), 0);
  }
  terminate() {}
}
beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('Worker', FakeWorker);
  piano.started = [];
  workers.length = 0;
  audioNow = 0;
});
afterEach(() => vi.unstubAllGlobals());

let dbn = 0;
async function ready() {
  const { PracticeSession } = await import('./practice-session');
  const { IdbLibrary } = await import('../adapters/storage/idb-library');
  const { IdbLearning } = await import('../adapters/storage/idb-learning');
  const learning = new IdbLearning(`modes-learn-${dbn}`);
  const s = new PracticeSession(new IdbLibrary(`modes-lib-${dbn++}`), learning);
  await s.openFile(new File([readFileSync('tests/fixtures/two-hand-scale.mid')], 'two-hand-scale.mid'));
  const p = s.ensureAudio();
  await new Promise((r) => setTimeout(r, 0));
  piano.loadResolve!();
  await p;
  return { s, learning };
}
/** 오디오 시계를 진행하며 타이머 tick */
function run(seconds: number) {
  const ticker = () => workers.find((w) => String(w.url).includes('ticker'));
  const end = audioNow + seconds;
  while (audioNow < end - 1e-9) {
    audioNow = Math.min(end, audioNow + 0.025);
    ticker()?.onmessage?.({ data: 'tick' });
  }
}
const on = (pitch: number) => ({ type: 'noteon' as const, pitch, velocity: 0.7, time: 0, source: 'virtual' as const });

describe('마디 이동·구간 반복·메트로놈 (PRC-13, 14, 34)', () => {
  it('마디 격자(4/4) 생성, 마디 단위 이동', async () => {
    const { s } = await ready();
    expect(s.getSnapshot().song!.measures.map((m) => m.startBeat)).toEqual([0, 4, 8, 12, 16]);
    s.seekMeasure(1);
    expect(s.positionBeats()).toBe(4);
    s.seekMeasure(1);
    s.seekMeasure(-1);
    expect(s.positionBeats()).toBe(4);
    s.seekToMeasure(3);
    expect(s.positionBeats()).toBe(12);
  });
  it('A·B 지점은 마디 단위로 맞춤, 해제', async () => {
    const { s } = await ready();
    s.seekBeat(5);
    s.setLoopA();
    s.seekBeat(9.5);
    s.setLoopB();
    expect(s.getSnapshot().loop).toEqual({ startBeat: 4, endBeat: 12 });
    s.clearLoop();
    expect(s.getSnapshot().loop).toBeNull();
  });
  it('B를 A보다 앞에 찍으면 두 마디를 감싸는 구간으로', async () => {
    const { s } = await ready();
    s.seekBeat(9);
    s.setLoopA();
    s.seekBeat(1);
    s.setLoopB();
    expect(s.getSnapshot().loop).toEqual({ startBeat: 0, endBeat: 12 });
  });
  it('메트로놈을 켜면 클릭이 예약됨', async () => {
    const { s } = await ready();
    s.setMetronome(true);
    await s.togglePlay();
    run(1);
    expect(s.audio.scheduledClicks).toBeGreaterThan(0);
  });
});

describe('연습 모드 (PRC-51, 52, 53)', () => {
  it('따라 치기: 내가 칠 손(오른손)은 소리 내지 않고, 왼손은 반주, 입력을 평가', async () => {
    const { s } = await ready();
    s.setMode('follow');
    s.setHands({ L: false, R: true });
    await s.togglePlay();
    const start = s.audioTimeAtBeat(0);
    audioNow = start;
    run(0.02);
    s.input.emit(on(60));
    run(1.2);
    // 자동 재생(예약 시각 있음)만 — 사용자가 직접 누른 건반 소리는 제외
    const pitches = piano.started.filter((e) => e.time !== undefined).map((e) => e.note);
    expect(pitches.some((p) => p >= 60)).toBe(false);
    expect(pitches.some((p) => p < 60)).toBe(true);
    const st = s.getSnapshot().practice.stats!;
    expect(st.hits).toBe(1);
    expect(st.missed).toBeGreaterThanOrEqual(1);
  });
  it('대기: 다음에 칠 음에서 멈추고, 맞는 음을 치면 이어 재생, 틀린 음은 표시', async () => {
    const { s } = await ready();
    s.setMode('wait');
    s.setHands({ L: false, R: true });
    await s.togglePlay();
    run(0.2);
    expect(s.getSnapshot().status).toBe('waiting');
    expect([...s.getSnapshot().practice.waitingFor]).toEqual([60]);
    s.input.emit(on(61));
    expect(s.getSnapshot().practice.lastWrong).toBe(61);
    s.input.emit(on(60));
    expect(s.getSnapshot().status).toBe('playing');
    run(0.7);
    expect(s.getSnapshot().status).toBe('waiting');
    expect([...s.getSnapshot().practice.waitingFor]).toEqual([62]);
  });
  it('감상 모드에서는 입력을 평가하지 않음', async () => {
    const { s } = await ready();
    await s.togglePlay();
    s.input.emit(on(60));
    expect(s.getSnapshot().practice.stats).toBeNull();
  });
});

describe('연습 기록 (PRC-64, DATA-04)', () => {
  it('정지하면 곡·모드·손·평가 결과·마디별 정확도가 저장됨', async () => {
    const { s, learning } = await ready();
    s.setMode('follow');
    s.setHands({ L: false, R: true });
    await s.togglePlay();
    audioNow = s.audioTimeAtBeat(0);
    run(0.02);
    s.input.emit(on(60));
    run(2.5);
    s.stop();
    await s.flushLogs();
    const logs = await learning.listPracticeLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ mode: 'follow', hands: { L: false, R: true }, songId: s.getSnapshot().librarySongId });
    expect(logs[0]!.stats!.hits).toBe(1);
    expect(logs[0]!.measures[0]).toMatchObject({ expected: expect.any(Number), hits: 1 });
    expect(logs[0]!.activeSec).toBeGreaterThan(0);
  });
});

describe('리뷰 3차-1: 연습 모드 상호작용', () => {
  it('H1: 대기 모드 재생 중 다음 마디로 이동하면 그 마디의 첫 음을 기다림', async () => {
    const { s } = await ready();
    s.setMode('wait');
    s.setHands({ L: false, R: true });
    await s.togglePlay();
    run(0.2);
    s.input.emit(on(60));
    run(0.1);
    s.seekMeasure(1);
    run(0.2);
    expect(s.positionBeats()).toBeGreaterThanOrEqual(4);
    expect([...s.getSnapshot().practice.waitingFor]).toEqual([67]);
  });
  it('H2: 구간 반복 + 대기: 두 번째 회차에도 구간 첫 음에서 기다림', async () => {
    const { s } = await ready();
    s.setMode('wait');
    s.setHands({ L: false, R: true });
    s.setLoopA();
    s.setLoopB(); // 1마디(0~4박)
    await s.togglePlay();
    for (const m of [60, 62, 64, 65]) {
      run(0.6);
      s.input.emit(on(m));
      s.input.emit({ ...on(m), type: 'noteoff' });
    }
    run(1.2);
    expect(s.getSnapshot().status).toBe('waiting');
    expect([...s.getSnapshot().practice.waitingFor]).toEqual([60]);
  });
  it('H3: 마디 이동을 여러 번 해도 평가 대상이 부풀지 않음', async () => {
    const { s, learning } = await ready();
    s.setMode('follow');
    s.setHands({ L: false, R: true });
    for (let i = 0; i < 5; i++) (s.seekMeasure(1), s.seekMeasure(-1));
    expect(s.getSnapshot().practice.stats!.expected).toBe(0);
    await s.togglePlay();
    audioNow = s.audioTimeAtBeat(0);
    run(0.02);
    s.input.emit(on(60));
    run(1); // 0.5초 미만 연습은 기록하지 않음
    s.stop();
    await s.flushLogs();
    const [log] = await learning.listPracticeLogs();
    expect(log!.stats!.expected).toBe(log!.measures.reduce((a, m) => a + m.expected, 0));
  });
  it('H4: 구간 반복 따라 치기는 구간 밖 음을 놓침으로 세지 않음', async () => {
    const { s, learning } = await ready();
    s.setMode('follow');
    s.setHands({ L: false, R: true });
    s.setLoopA();
    s.setLoopB();
    await s.togglePlay();
    run(4.5); // 2회차까지, 아무것도 안 침
    s.stop();
    await s.flushLogs();
    const [log] = await learning.listPracticeLogs();
    expect(log!.measures.map((m) => m.index)).toEqual([0]);
  });
  it('H5: 손을 바꾸면 그때까지의 평가가 그 손 기준으로 기록됨', async () => {
    const { s, learning } = await ready();
    s.setMode('follow');
    s.setHands({ L: false, R: true });
    await s.togglePlay();
    audioNow = s.audioTimeAtBeat(0);
    run(0.02);
    s.input.emit(on(60));
    run(0.8);
    s.setHands({ L: true, R: true });
    run(0.3);
    s.stop();
    await s.flushLogs();
    const logs = await learning.listPracticeLogs();
    expect(logs[0]).toMatchObject({ hands: { L: false, R: true } });
    expect(logs[0]!.stats!.hits).toBe(1);
  });
  it('M3: 대기 중 입력 없이 오래 있으면 그 시간은 연습 시간에 넣지 않음 (최대 10초)', async () => {
    const { s, learning } = await ready();
    s.setMode('wait');
    s.setHands({ L: false, R: true });
    await s.togglePlay();
    run(60);
    s.stop();
    await s.flushLogs();
    const [log] = await learning.listPracticeLogs();
    expect(log!.activeSec).toBeLessThanOrEqual(11);
  });
  it('M5: 반주를 끄면 연습 모드에서 다른 손도 소리 내지 않음', async () => {
    const { s } = await ready();
    s.setMode('follow');
    s.setHands({ L: false, R: true });
    s.setAccompaniment(false);
    await s.togglePlay();
    run(2);
    expect(piano.started.filter((e) => e.time !== undefined)).toHaveLength(0);
  });
  it('M6: 두 손을 모두 끌 수는 없음', async () => {
    const { s } = await ready();
    s.setHands({ L: false, R: true });
    s.setHands({ L: false, R: false });
    expect(s.getSnapshot().hands).toEqual({ L: false, R: true });
  });
  it('M3: 앱이 백그라운드로 가면 일시정지하고 기록 저장', async () => {
    const { s, learning } = await ready();
    s.setMode('follow');
    await s.togglePlay();
    run(2);
    await s.onBackground();
    expect(s.getSnapshot().status).toBe('paused');
    await s.flushLogs();
    expect(await learning.listPracticeLogs()).toHaveLength(1);
  });
});
