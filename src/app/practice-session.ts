/**
 * 연습 세션: 곡 + Transport + 오디오 + 운지 + 입력을 묶는 애플리케이션 계층.
 * React는 subscribe/getSnapshot으로 상태만 구독하고, 재생 중 위치는 rAF에서 직접 읽는다(리렌더 없음).
 */
import { parseMidi, MAX_MIDI_BYTES } from '../adapters/midi-file/parse-midi';
import { parseMusicXmlBytes, MAX_MUSICXML_BYTES, type MusicXmlParseValue } from '../adapters/musicxml/parse-musicxml';
import { IdbLibrary } from '../adapters/storage/idb-library';
import type { LibraryRepository, SongFormat } from '../core/library/library';
import { titleFromFileName } from '../core/library/library';
import type { Finger } from '../core/fingering/types';
import { PianoAudio } from '../adapters/audio/piano-audio';
import { assignHandsProvisional, buildSong, buildSongFromNotation, type Song } from '../core/model/song';
import { Transport, type Hand, type TransportStatus } from '../core/playback/transport';
import { InputHub } from '../core/input/input-hub';
import type { SongFingering } from '../core/fingering/song-fingering';
import { computeFingering, type FingeringJob } from './fingering-client';

export type PracticeView = 'roll' | 'sheet' | 'split';

export interface SessionSnapshot {
  readonly title: string | null;
  readonly format: SongFormat | null;
  readonly notation: MusicXmlParseValue | null;
  readonly librarySongId: string | null;
  readonly view: PracticeView;
  readonly song: Song | null;
  readonly fingering: SongFingering | null;
  readonly fingeringState: 'idle' | 'computing' | 'ready' | 'error';
  readonly status: TransportStatus;
  readonly tempoScale: number;
  readonly hands: Readonly<Record<Hand, boolean>>;
  readonly showFingering: boolean;
  readonly audioState: PianoAudio['state'];
  readonly warnings: readonly string[];
  readonly error: string | null;
}

const INITIAL: SessionSnapshot = {
  title: null, format: null, notation: null, librarySongId: null, view: 'roll', song: null, fingering: null, fingeringState: 'idle', status: 'stopped', tempoScale: 1,
  hands: { L: true, R: true }, showFingering: true, audioState: 'idle', warnings: [], error: null,
};

export class PracticeSession {
  readonly audio = new PianoAudio();
  readonly input = new InputHub();
  private transport: Transport | null = null;
  private snap: SessionSnapshot = INITIAL;
  private readonly listeners = new Set<() => void>();
  private ticker: Worker | null = null;
  /** 파일 열기 세대 번호 — 늦게 끝난 이전 요청이 최신 상태를 덮어쓰지 않게 (리뷰 MED-2) */
  private openGen = 0;
  private fingeringJob: FingeringJob | null = null;
  private toggling: Promise<void> | null = null;

  constructor(readonly library: LibraryRepository = new IdbLibrary()) {
    this.input.subscribe((e) => {
      const key = `${e.source}:${e.pitch}`;
      if (e.type === 'noteon') this.audio.noteOn(key, e.pitch, e.velocity);
      else this.audio.noteOff(key);
    });
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.snap;

  private set(patch: Partial<SessionSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((cb) => cb());
  }

  /** 오디오 잠금 해제 + 피아노 음원 로딩. 동시에 불려도 같은 로딩을 기다리고, 실패 후에는 재시도한다 */
  async ensureAudio(): Promise<void> {
    await this.audio.resume();
    if (this.audio.state === 'ready') return;
    this.set({ audioState: 'loading' });
    try {
      await this.audio.load();
      this.set({ audioState: 'ready', error: null });
    } catch (e) {
      this.set({ audioState: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  }

  /** 파일 선택·끌어놓기: 읽어서 열고 악보함에 등록 */
  async openFile(file: File): Promise<void> {
    const gen = ++this.openGen;
    const format = detectFormat(file.name);
    if (!format) {
      this.set({ error: '지원하지 않는 파일 형식입니다 (MIDI, MusicXML, MXL만 가능)' });
      return;
    }
    const limit = format === 'midi' ? MAX_MIDI_BYTES : MAX_MUSICXML_BYTES;
    if (file.size > limit) {
      this.set({ error: `파일이 너무 큽니다 (최대 ${limit / 1024 / 1024}MB)` });
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (gen !== this.openGen) return;
    await this.openBytes(gen, file.name, format, bytes, null);
  }

  /** 악보함에 저장된 원본으로 열기 */
  async openFromLibrary(id: string): Promise<void> {
    const gen = ++this.openGen;
    let songs: Awaited<ReturnType<LibraryRepository['list']>>;
    let bytes: Uint8Array | null;
    try {
      [songs, bytes] = await Promise.all([this.library.list(), this.library.getSource(id)]);
    } catch (e) {
      this.set({ error: `악보함을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}` });
      return;
    }
    if (gen !== this.openGen) return;
    const entry = songs.find((s) => s.id === id);
    if (!entry || !bytes) {
      this.set({ error: '악보함에서 곡을 찾을 수 없습니다' });
      return;
    }
    await this.openBytes(gen, entry.fileName, entry.format, bytes, id);
  }

  private async openBytes(gen: number, fileName: string, format: SongFormat, bytes: Uint8Array, libraryId: string | null): Promise<void> {
    let song: Song;
    let notation: MusicXmlParseValue | null = null;
    let warnings: readonly string[];
    let title = titleFromFileName(fileName);
    let composer: string | undefined;
    try {
      if (format === 'midi') {
        const r = parseMidi(bytes);
        if (!r.ok) return this.set({ error: r.error });
        song = buildSong(r.value, assignHandsProvisional(r.value));
        warnings = r.warnings;
      } else {
        const r = parseMusicXmlBytes(bytes);
        if (!r.ok) return this.set({ error: r.error });
        notation = r.value;
        song = buildSongFromNotation(r.value.score);
        warnings = r.warnings;
        title = r.value.score.title ?? title;
        composer = r.value.score.composer;
      }
    } catch (e) {
      return this.set({ error: `곡을 준비하지 못했습니다: ${e instanceof Error ? e.message : String(e)}` });
    }
    const durationSec = song.tempoMap.secondsAt(song.durationBeats);
    if (!Number.isFinite(durationSec) || song.notes.some((n) => !Number.isFinite(n.onSec) || !Number.isFinite(n.offSec))) {
      return this.set({ error: '곡의 시간 정보가 올바르지 않아 열 수 없습니다' });
    }

    let librarySongId = libraryId;
    if (!librarySongId) {
      try {
        librarySongId = (await this.library.addFile(fileName, bytes, { title, composer, format, durationSec })).id;
      } catch (e) {
        warnings = [...warnings, `악보함에 저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`];
      }
    }
    if (librarySongId) {
      // 최근 연 날짜 기록 실패는 연습에 지장이 없으므로 조용히 넘어간다
      await this.library.update(librarySongId, { lastOpenedAt: Date.now() }).catch(() => undefined);
    }
    if (gen !== this.openGen) return;

    this.stop();
    this.fingeringJob?.cancel();
    this.transport = new Transport(song.notes, song.tempoMap, this.audio);
    this.transport.setTempoScale(this.snap.tempoScale);
    this.transport.setActiveHands(this.snap.hands);
    this.set({
      title, format, notation, librarySongId, song, warnings,
      view: notation ? 'split' : 'roll',
      fingering: null, fingeringState: 'computing', error: null, status: 'stopped',
    });

    const scoreFingers: Record<string, Finger> = {};
    for (const n of notation?.score.notes ?? []) if (n.sourceFingering) scoreFingers[n.id] = n.sourceFingering;
    const job = computeFingering(song.notes, scoreFingers);
    this.fingeringJob = job;
    // 운지는 기다리지 않는다: 곡이 준비되면 바로 연습 화면으로 (리뷰 높음-4)
    job.promise.then(
      (fingering) => gen === this.openGen && this.set({ fingering, fingeringState: 'ready' }),
      (e: unknown) => gen === this.openGen && this.set({ fingeringState: 'error', error: e instanceof Error ? e.message : String(e) }),
    );
  }

  /** 테스트용: 진행 중인 운지 계산이 끝날 때까지 */
  async whenFingeringSettled(): Promise<void> {
    await this.fingeringJob?.promise.catch(() => undefined);
  }

  /** 보기 전환 (재생 상태는 그대로, PRC-40). 악보가 없는 곡은 롤만 */
  setView(view: PracticeView): void {
    this.set({ view: this.snap.notation ? view : 'roll' });
  }

  /** 악보함 화면으로 돌아갈 때 */
  close(): void {
    this.stop();
    this.fingeringJob?.cancel();
    this.openGen++;
    this.transport = null;
    this.set({ ...INITIAL, audioState: this.snap.audioState, tempoScale: this.snap.tempoScale, hands: this.snap.hands, showFingering: this.snap.showFingering });
  }

  /** 진행 중인 토글이 있으면 그것을 기다린다 (로딩 중 연타 대응, 리뷰 MED-1) */
  togglePlay(): Promise<void> {
    if (!this.toggling) this.toggling = this.doToggle().finally(() => (this.toggling = null));
    return this.toggling;
  }

  private async doToggle(): Promise<void> {
    const t = this.transport;
    if (!t) return;
    if (t.status === 'playing') {
      t.pause();
      this.audio.stopPlayback();
      this.stopTicker();
    } else {
      await this.ensureAudio();
      if (this.audio.state !== 'ready' || t !== this.transport) return;
      t.play();
      this.startTicker();
    }
    this.set({ status: t.status });
  }

  stop(): void {
    this.transport?.pause();
    this.transport?.seek(0);
    this.audio.stopPlayback();
    this.stopTicker();
    this.set({ status: 'stopped' });
  }

  seekBeat(beat: number): void {
    this.audio.stopPlayback();
    this.transport?.seek(beat);
  }

  setTempoScale(scale: number): void {
    this.transport?.setTempoScale(scale);
    this.set({ tempoScale: scale });
  }

  setHands(hands: Record<Hand, boolean>): void {
    this.transport?.setActiveHands(hands);
    this.set({ hands });
  }

  toggleFingering(): void {
    this.set({ showFingering: !this.snap.showFingering });
  }

  /** 화면에 표시할 곡 시간(초): 출력 지연만큼 이전 시각 기준 → 소리와 화면이 맞는다 */
  displaySeconds(): number {
    const t = this.transport;
    const song = this.snap.song;
    if (!t || !song) return 0;
    const at = t.status === 'playing' ? this.audio.now() - this.audio.outputLatency() : undefined;
    return song.tempoMap.secondsAt(Math.max(0, t.positionBeats(at)));
  }

  positionBeats(): number {
    return this.transport?.positionBeats() ?? 0;
  }

  /** 화면 표시 위치(박) — 출력 지연 보정 */
  displayBeats(): number {
    const song = this.snap.song;
    return song ? song.tempoMap.beatAt(this.displaySeconds()) : 0;
  }

  private startTicker() {
    if (this.ticker) return;
    this.ticker = new Worker(new URL('../workers/ticker.worker.ts', import.meta.url), { type: 'module' });
    this.ticker.onmessage = () => {
      this.transport?.tick();
      if (this.transport && this.transport.status !== this.snap.status) {
        this.set({ status: this.transport.status });
        if (this.transport.status !== 'playing') this.stopTicker();
      }
    };
    this.ticker.postMessage({ cmd: 'start', intervalMs: 25 });
  }

  private stopTicker() {
    this.ticker?.terminate();
    this.ticker = null;
  }

  /** E2E·디버그용 */
  debug() {
    return { scheduled: this.audio.scheduledCount, position: this.positionBeats(), status: this.transport?.status ?? 'none', audio: this.audio.state };
  }
}

function detectFormat(name: string): SongFormat | null {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'mid' || ext === 'midi') return 'midi';
  if (ext === 'musicxml' || ext === 'xml') return 'musicxml';
  if (ext === 'mxl') return 'mxl';
  return null;
}
