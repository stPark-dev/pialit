// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fingerSong } from '../core/fingering/song-fingering';

// ── 브라우저 API 가짜 ─────────────────────────────────────
const piano = {
  started: [] as { note: number; time?: number; stopId?: string }[],
  stopped: [] as (string | undefined)[],
  loadResolve: null as null | (() => void),
  loadReject: null as null | ((e: Error) => void),
  failNext: false,
};
vi.mock('smplr', () => ({
  CacheStorage: class {},
  SplendidGrandPiano: () => ({
    load: new Promise<void>((res, rej) => {
      piano.loadResolve = res;
      piano.loadReject = rej;
    }),
    start: (e: { note: number; time?: number; stopId?: string }) => piano.started.push(e),
    stop: (t?: { stopId?: string }) => piano.stopped.push(t?.stopId ?? '*'),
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
  static nextFail = false;
  static nextDelayMs = 0;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  terminated = false;
  delayMs = 0;
  fail = false;
  constructor(readonly url: URL | string) {
    workers.push(this);
    if (String(url).includes('fingering')) {
      this.fail = FakeWorker.nextFail;
      this.delayMs = FakeWorker.nextDelayMs;
      FakeWorker.nextFail = false;
      FakeWorker.nextDelayMs = 0;
    }
  }
  postMessage(msg: { notes?: unknown[]; params?: unknown; scoreFingers?: unknown; cmd?: string }) {
    if (!String(this.url).includes('fingering')) return;
    setTimeout(() => {
      if (this.terminated) return;
      if (this.fail) this.onmessage?.({ data: { ok: false, error: 'worker failed' } });
      else this.onmessage?.({ data: { ok: true, result: fingerSong(msg.notes as never, msg.params as never, (msg.scoreFingers ?? {}) as never) } });
    }, this.delayMs);
  }
  terminate() {
    this.terminated = true;
  }
}

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('Worker', FakeWorker);
  piano.started = [];
  piano.stopped = [];
  workers.length = 0;
  audioNow = 0;
});
afterEach(() => vi.unstubAllGlobals());

const midiFile = (name = 'two-hand-scale.mid') => new File([readFileSync(`tests/fixtures/${name}`)], name);
const flush = () => new Promise((r) => setTimeout(r, 5));

let dbn = 0;
async function newSession() {
  const { PracticeSession } = await import('./practice-session');
  const { IdbLibrary } = await import('../adapters/storage/idb-library');
  return new PracticeSession(new IdbLibrary(`session-test-${dbn++}`));
}

describe('PracticeSession (리뷰 HIGH-3, MED-1, 2, 6, 8)', () => {
  it('비피아노 MIDI(현악 합주 트랙)는 경고, 피아노 곡은 경고 없음', async () => {
    const { default: ToneMidi } = await import('@tonejs/midi');
    const m = new ToneMidi.Midi();
    const strings = m.addTrack();
    strings.instrument.number = 48;
    for (let k = 0; k < 8; k++) strings.addNote({ midi: 60 + k, ticks: k * 480, durationTicks: 400 });
    const s = await newSession();
    await s.openFile(new File([new Uint8Array(m.toArray())], 'strings.mid'));
    expect(s.getSnapshot().pianoFitWarning).toMatch(/피아노 독주 편곡이 아닐 수 있습니다/);
    await s.openFile(midiFile());
    expect(s.getSnapshot().pianoFitWarning).toBeNull();
    // 악보함에서 다시 열면 경고가 다시 나오고, MusicXML을 열면 사라진다
    const strId = (await s.library.list()).find((x) => x.title === 'strings')!.id;
    await s.openFromLibrary(strId);
    expect(s.getSnapshot().pianoFitWarning).toMatch(/피아노 독주 편곡이 아닐 수 있습니다/);
    await s.openFile(new File([readFileSync('tests/fixtures/minuet-excerpt.musicxml')], 'minuet-excerpt.musicxml'));
    expect(s.getSnapshot().pianoFitWarning).toBeNull();
  });

  it('정상 파일: 곡과 운지가 준비됨', async () => {
    const s = await newSession();
    await s.openFile(midiFile());
    expect(s.getSnapshot().song).not.toBeNull();
    await s.whenFingeringSettled();
    expect(s.getSnapshot().fingeringState).toBe('ready');
  });

  it('리뷰 높음-4: openFile은 운지 계산을 기다리지 않고 끝남', async () => {
    const s = await newSession();
    FakeWorker.nextDelayMs = 50;
    await s.openFile(midiFile());
    expect(s.getSnapshot().song).not.toBeNull();
    expect(s.getSnapshot().fingeringState).toBe('computing');
    await s.whenFingeringSettled();
    expect(s.getSnapshot().fingeringState).toBe('ready');
  });

  it('HIGH-3: ppq=0 파일 → 예외 없이 화면 오류', async () => {
    const s = await newSession();
    const bad = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0xff, 0x2f, 0]);
    await expect(s.openFile(new File([bad], 'bad.mid'))).resolves.toBeUndefined();
    expect(s.getSnapshot().error).toMatch(/PPQ/);
  });

  it('MED-8: 1MB 초과 파일은 읽기 전에 거부', async () => {
    const s = await newSession();
    const big = new File([new Uint8Array(2 * 1024 * 1024)], 'big.mid');
    const spy = vi.spyOn(big, 'arrayBuffer');
    await s.openFile(big);
    expect(spy).not.toHaveBeenCalled();
    expect(s.getSnapshot().error).toMatch(/MB/);
    const video = new File([new Uint8Array(2 * 1024 * 1024)], 'video.mp4');
    const spy2 = vi.spyOn(video, 'arrayBuffer');
    await s.openFile(video);
    expect(spy2).not.toHaveBeenCalled();
    expect(s.getSnapshot().error).toMatch(/지원하지 않는/);
  });

  it('MED-1: 음원 로딩 중 재생을 두 번 눌러도 로딩이 끝난 뒤 재생 상태, 소리 예약됨', async () => {
    const s = await newSession();
    await s.openFile(midiFile());
    const p1 = s.togglePlay();
    const p2 = s.togglePlay();
    await flush();
    piano.loadResolve!();
    await Promise.all([p1, p2]);
    expect(s.getSnapshot().status).toBe('playing');
    expect(piano.started.length).toBeGreaterThan(0);
  });

  it('MED-1: 음원 다운로드 실패 후 다시 누르면 재시도', async () => {
    const s = await newSession();
    const first = s.ensureAudio();
    await flush();
    piano.loadReject!(new Error('offline'));
    await first;
    expect(s.getSnapshot().audioState).toBe('error');
    const second = s.ensureAudio();
    await flush();
    piano.loadResolve!();
    await second;
    expect(s.getSnapshot().audioState).toBe('ready');
  });

  it('MED-2: 느린 A 다음 빠른 B를 열면 B가 남음', async () => {
    const s = await newSession();
    const buf = readFileSync('tests/fixtures/two-hand-scale.mid');
    const a = new File([buf], 'A.mid');
    let releaseA!: () => void;
    vi.spyOn(a, 'arrayBuffer').mockImplementation(() => new Promise((r) => (releaseA = () => r(new Uint8Array(buf).buffer))));
    const pA = s.openFile(a);
    await s.openFile(midiFile('single-track-mixed.mid'));
    releaseA();
    await pA;
    await flush();
    expect(s.getSnapshot().title).toBe('single-track-mixed');
  });

  it('MED-2: 이전 곡의 운지 실패가 새 곡 상태를 덮어쓰지 않고, 이전 Worker는 종료', async () => {
    const s = await newSession();
    FakeWorker.nextFail = true;
    FakeWorker.nextDelayMs = 30;
    const pA = s.openFile(midiFile());
    await vi.waitFor(() => expect(workers.some((w) => String(w.url).includes('fingering'))).toBe(true));
    const wA = workers.find((w) => String(w.url).includes('fingering'))!;
    await s.openFile(midiFile('single-track-mixed.mid'));
    await pA;
    await new Promise((r) => setTimeout(r, 40));
    await s.whenFingeringSettled();
    expect(s.getSnapshot().fingeringState).toBe('ready');
    expect(s.getSnapshot().error).toBeNull();
    expect(wA.terminated).toBe(true);
  });

  it('MED-6: 일시정지하면 이미 울리고 있는 재생 음도 멈춤 (사용자 건반 음은 유지)', async () => {
    const s = await newSession();
    await s.openFile(midiFile());
    const p = s.togglePlay();
    await flush();
    piano.loadResolve!();
    await p;
    s.input.emit({ type: 'noteon', pitch: 90, velocity: 0.5, time: 0, source: 'virtual' });
    const userStop = piano.started.find((e) => e.note === 90)!.stopId;
    audioNow = 0.3;
    await s.togglePlay();
    const playbackIds = piano.started.filter((e) => e.note !== 90).map((e) => e.stopId);
    for (const id of playbackIds) expect(piano.stopped).toContain(id);
    expect(piano.stopped).not.toContain(userStop);
  });

  it('LOW: 같은 음을 두 입력 소스로 누르고 떼면 각자 정확히 멈춤', async () => {
    const s = await newSession();
    const p = s.ensureAudio();
    await flush();
    piano.loadResolve!();
    await p;
    s.input.emit({ type: 'noteon', pitch: 60, velocity: 0.5, time: 0, source: 'virtual' });
    s.input.emit({ type: 'noteon', pitch: 60, velocity: 0.5, time: 0, source: 'pc-keyboard' });
    const ids = piano.started.filter((e) => e.note === 60).map((e) => e.stopId);
    s.input.emit({ type: 'noteoff', pitch: 60, velocity: 0, time: 0, source: 'virtual' });
    s.input.emit({ type: 'noteoff', pitch: 60, velocity: 0, time: 0, source: 'pc-keyboard' });
    expect(piano.stopped.filter((x) => ids.includes(x))).toHaveLength(2);
  });

  it('LOW: 재생 중 새 파일을 열면 타이머 Worker 종료', async () => {
    const s = await newSession();
    await s.openFile(midiFile());
    const p = s.togglePlay();
    await flush();
    piano.loadResolve!();
    await p;
    const ticker = workers.find((w) => String(w.url).includes('ticker'))!;
    await s.openFile(midiFile('single-track-mixed.mid'));
    expect(ticker.terminated).toBe(true);
  });

});

describe('MusicXML·악보함·보기 (LIB-01~03, 05, PRC-40)', () => {
  const xmlFile = (name = 'minuet-excerpt.musicxml') => new File([readFileSync(`tests/fixtures/${name}`)], name);

  it('세로 폰(좁은 화면)에서는 악보가 있는 곡도 기본 보기 = 롤, 넓은 화면은 함께', async () => {
    const s = await newSession();
    s.setCompactLayout(true);
    await s.openFile(xmlFile());
    expect(s.getSnapshot().view).toBe('roll');
    s.setCompactLayout(false);
    await s.openFile(xmlFile());
    expect(s.getSnapshot().view).toBe('split');
  });

  it('MusicXML 열기: 악보·곡(보표 기준 손)·원본 운지 보존, 기본 보기 = 함께', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    await s.whenFingeringSettled();
    const snap = s.getSnapshot();
    expect(snap.format).toBe('musicxml');
    expect(snap.notation?.score.notes).toHaveLength(35);
    expect(snap.song?.handMethod).toBe('staves');
    expect(snap.title).toBe('Minuet in G (simplified test arrangement)');
    expect(snap.fingering?.fingers['x0-m0-n0']).toBe(5);
    expect(snap.fingering?.fromScore).toContain('x0-m0-n0');
    expect(snap.view).toBe('split');
  });

  it('MXL도 열림', async () => {
    const s = await newSession();
    await s.openFile(xmlFile('minuet-excerpt.mxl'));
    expect(s.getSnapshot().format).toBe('mxl');
    expect(s.getSnapshot().notation).not.toBeNull();
  });

  it('MIDI는 악보 보기 없음, 기본 보기 = 롤', async () => {
    const s = await newSession();
    await s.openFile(midiFile());
    expect(s.getSnapshot().notation).toBeNull();
    expect(s.getSnapshot().view).toBe('roll');
    s.setView('sheet');
    expect(s.getSnapshot().view).toBe('roll');
  });

  it('지원하지 않는 형식은 오류', async () => {
    const s = await newSession();
    await s.openFile(new File([new Uint8Array([1, 2, 3])], 'song.pdf'));
    expect(s.getSnapshot().error).toMatch(/지원하지 않는/);
  });

  it('열린 파일은 악보함에 원본 그대로 등록되고, 악보함에서 다시 열 수 있음', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    const list = await s.library.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ format: 'musicxml', title: 'Minuet in G (simplified test arrangement)', composer: 'Christian Petzold (attr.)' });
    expect(await s.library.getSource(list[0]!.id)).toEqual(new Uint8Array(readFileSync('tests/fixtures/minuet-excerpt.musicxml')));
    await s.openFile(midiFile());
    await s.openFromLibrary(list[0]!.id);
    expect(s.getSnapshot().format).toBe('musicxml');
    expect(s.getSnapshot().librarySongId).toBe(list[0]!.id);
    expect((await s.library.list())[0]!.lastOpenedAt).toBeGreaterThan(0);
  });

  it('보기를 바꿔도 재생 상태(위치·속도)는 유지 (PRC-40)', async () => {
    const s = await newSession();
    await s.openFile(xmlFile());
    s.setTempoScale(0.7);
    s.seekBeat(6);
    s.setView('roll');
    s.setView('sheet');
    expect(s.getSnapshot().tempoScale).toBe(0.7);
    expect(s.positionBeats()).toBe(6);
  });

  it('리뷰 중간-1: 시간 정보가 깨진 곡은 열지 않고 악보함에도 저장하지 않음', async () => {
    const s = await newSession();
    const bad = '<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1"><measure number="1"><direction><sound tempo="1e-320"/></direction><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note></measure></part></score-partwise>';
    await s.openFile(new File([bad], 'bad.musicxml'));
    expect(s.getSnapshot().error).toMatch(/시간 정보/);
    expect(await s.library.list()).toEqual([]);
  });
});
