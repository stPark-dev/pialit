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
import { assignHands, buildSong, buildSongFromNotation, type Song } from '../core/model/song';
import { assessPianoFit, pianoFitWarning } from '../core/model/piano-fit';
import { Transport, type Hand, type TransportStatus } from '../core/playback/transport';
import { InputHub } from '../core/input/input-hub';
import type { SongFingering } from '../core/fingering/song-fingering';
import { computeFingering, type FingeringJob } from './fingering-client';
import { PracticeCoach, type CoachView, type PracticeMode } from './practice-coach';
import { metronomeClicks } from '../core/practice/metronome';
import { measureAt } from '../core/model/measures';
import type { LearningRepository } from '../core/learning/learning';
import { clearFinger, clearHands, clearRange, emptyEdits, lockedFingers, setFinger, setHand, withHandOverrides, type UserEdits } from '../core/editing/edits';
import { writeFingerings } from '../adapters/musicxml/write-fingering';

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
  /** 피아노 독주 편곡이 아닐 수 있다는 경고 (합주 MIDI 등). 없으면 null */
  readonly pianoFitWarning: string | null;
  readonly error: string | null;
  readonly mode: PracticeMode;
  readonly metronome: boolean;
  readonly loop: { readonly startBeat: number; readonly endBeat: number } | null;
  /** 연습 모드에서 다른 손을 반주로 들려줄지 (PRC-53) */
  readonly accompaniment: boolean;
  readonly practice: CoachView;
  /** 사용자 수정(번호 고정·손 바꾸기). 곡이 없으면 null */
  readonly edits: UserEdits | null;
  /** 편집 대상으로 선택한 음 */
  readonly selectedId: string | null;
}

const INITIAL: SessionSnapshot = {
  title: null, format: null, notation: null, librarySongId: null, view: 'roll', song: null, fingering: null, fingeringState: 'idle', status: 'stopped', tempoScale: 1,
  hands: { L: true, R: true }, showFingering: true, audioState: 'idle', warnings: [], pianoFitWarning: null, error: null,
  mode: 'listen', metronome: false, loop: null, accompaniment: true, practice: { stats: null, waitingFor: new Set(), lastWrong: null },
  edits: null, selectedId: null,
};

export class PracticeSession {
  readonly audio = new PianoAudio();
  readonly input = new InputHub();
  private compactLayout = false;
  private transport: Transport | null = null;
  private snap: SessionSnapshot = INITIAL;
  private readonly listeners = new Set<() => void>();
  private ticker: Worker | null = null;
  /** 파일 열기 세대 번호 — 늦게 끝난 이전 요청이 최신 상태를 덮어쓰지 않게 (리뷰 MED-2) */
  private openGen = 0;
  private fingeringJob: FingeringJob | null = null;
  private toggling: Promise<void> | null = null;
  private readonly coach: PracticeCoach;
  private loopA: number | null = null;
  private wrongTimer: ReturnType<typeof setTimeout> | null = null;
  /** 손 수정 전 원래 곡 / 악보 원본 번호 */
  private baseSong: Song | null = null;
  private scoreFingers: Readonly<Record<string, Finger>> = {};
  /** 악보 음표 id(붙임줄 뒤쪽 음표 포함) → 곡의 음 id / 이전·다음 이동 순서 */
  private memberToSong = new Map<string, string>();
  private noteOrder: string[] = [];
  private editsSaving: Promise<void> = Promise.resolve();

  constructor(readonly library: LibraryRepository = new IdbLibrary(), learning: Pick<LearningRepository, 'addPracticeLog'> | null = null) {
    this.coach = new PracticeCoach(learning);
    this.input.subscribe((e) => {
      const key = `${e.source}:${e.pitch}`;
      if (e.type !== 'noteon') return this.audio.noteOff(key);
      this.audio.noteOn(key, e.pitch, e.velocity);
      const t = this.transport;
      const active = !!t && (t.status === 'playing' || t.status === 'waiting');
      const r = this.coach.input(e.pitch, this.displaySeconds(), active, this.audio.now());
      if (r.barrier !== undefined) t?.setBarrier(r.barrier);
      this.syncCoach();
      // 틀림 ✕ 표시는 잠깐만
      if (this.coach.current.lastWrong !== null) {
        if (this.wrongTimer) clearTimeout(this.wrongTimer);
        this.wrongTimer = setTimeout(() => (this.coach.clearWrong(), this.syncCoach()), 900);
      }
    });
  }

  private syncCoach() {
    const status = this.transport?.status ?? 'stopped';
    if (this.coach.current !== this.snap.practice || status !== this.snap.status) this.set({ practice: this.coach.current, status });
  }

  /** 모드·손·곡이 바뀌면 코치를 다시 준비하고 Transport 소리 손·장벽을 맞춘다 */
  private reconfigure() {
    const t = this.transport;
    this.coach.setAccompaniment(this.snap.accompaniment);
    const barrier = this.coach.configure(this.snap.song, this.snap.mode, this.snap.hands, this.positionBeats(), this.snap.loop);
    // 장벽을 먼저 정해야 장벽 박의 반주가 사용자가 치기 전에 예약되지 않는다
    t?.setBarrier(this.snap.mode === 'wait' ? barrier : null);
    t?.setActiveHands(this.coach.soundHands());
    this.syncCoach();
  }

  /** 지금까지의 연습을 기록하고, 재생 중이면 새 기록을 이어서 시작 */
  private rollLog() {
    void this.coach.save({ songId: this.snap.librarySongId, tempoScale: this.snap.tempoScale, loop: this.snap.loop }, this.audio.now());
    const st = this.transport?.status;
    if (st === 'playing' || st === 'waiting') this.coach.playStarted(this.audio.now());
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
    await this.openBytes(gen, entry.fileName, entry.format, bytes, { id, sourceHash: entry.sourceHash });
  }

  private async openBytes(
    gen: number,
    fileName: string,
    format: SongFormat,
    bytes: Uint8Array,
    stored: { readonly id: string; readonly sourceHash: string } | null,
  ): Promise<void> {
    let song: Song;
    let notation: MusicXmlParseValue | null = null;
    let warnings: readonly string[];
    let pianoFit: string | null = null;
    let title = titleFromFileName(fileName);
    let composer: string | undefined;
    try {
      if (format === 'midi') {
        const r = parseMidi(bytes);
        if (!r.ok) return this.set({ error: r.error });
        song = buildSong(r.value, assignHands(r.value));
        warnings = r.warnings;
        pianoFit = pianoFitWarning(assessPianoFit(r.value));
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

    let saved = stored;
    if (!saved) {
      try {
        const added = await this.library.addFile(fileName, bytes, { title, composer, format, durationSec });
        saved = { id: added.id, sourceHash: added.sourceHash };
      } catch (e) {
        warnings = [...warnings, `악보함에 저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`];
      }
    }
    let edits: UserEdits | null = null;
    if (saved) {
      // 최근 연 날짜 기록 실패는 연습에 지장이 없으므로 조용히 넘어간다
      await this.library.update(saved.id, { lastOpenedAt: Date.now() }).catch(() => undefined);
      await this.editsSaving; // 대기 중인 저장이 끝난 뒤 읽어야 마지막 수정이 보인다 (리뷰 M4)
      edits = await this.library.getEdits(saved.id).catch(() => null);
      if (edits && edits.basedOnSourceHash !== saved.sourceHash) edits = null; // 다른 원본 기준 수정은 쓰지 않음
    }
    if (gen !== this.openGen) return;
    edits ??= emptyEdits(saved?.id ?? '', saved?.sourceHash ?? '', Date.now());

    this.stop();
    this.baseSong = song;
    this.memberToSong = new Map(song.notes.flatMap((n) => (n.memberIds ?? [n.id]).map((m) => [m, n.id] as const)));
    this.noteOrder = [...song.notes].sort((a, b) => a.beat - b.beat || a.midi - b.midi).map((n) => n.id);
    const effective = withHandOverrides(song, edits);
    this.buildTransport(effective);
    this.loopA = null;
    this.set({
      title, format, notation, librarySongId: saved?.id ?? null, song: effective, warnings, pianoFitWarning: pianoFit, edits, selectedId: null,
      // 세로 폰처럼 좁은 화면에서는 악보가 있어도 롤 한 가지로 (DESIGN.md §4.2 — 함께 보기는 둘 다 너무 좁아짐)
      view: notation && !this.compactLayout ? 'split' : 'roll',
      fingering: null, fingeringState: 'computing', error: null, status: 'stopped', loop: null,
    });
    this.reconfigure();

    const scoreFingers: Record<string, Finger> = {};
    for (const n of notation?.score.notes ?? []) if (n.sourceFingering) scoreFingers[n.id] = n.sourceFingering;
    this.scoreFingers = scoreFingers;
    // 운지는 기다리지 않는다: 곡이 준비되면 바로 연습 화면으로 (리뷰 높음-4)
    this.recompute();
  }

  private buildTransport(song: Song): void {
    this.transport = new Transport(song.notes, song.tempoMap, this.audio);
    this.transport.setTempoScale(this.snap.tempoScale);
    this.transport.setClicks(metronomeClicks(song.measures));
    this.transport.setMetronome(this.snap.metronome);
    this.transport.setLoop(this.snap.loop);
  }

  /** 현재 곡·수정 기준으로 운지 다시 계산 (이전 계산은 취소, 계산 중에도 이전 결과는 그대로 표시) */
  private recompute(): void {
    const song = this.snap.song;
    if (!song) return;
    this.fingeringJob?.cancel();
    const gen = this.openGen;
    const job = computeFingering(song.notes, this.scoreFingers, lockedFingers(this.snap.edits));
    this.fingeringJob = job;
    this.set({ fingeringState: 'computing' });
    job.promise.then(
      (fingering) => gen === this.openGen && job === this.fingeringJob && this.set({ fingering, fingeringState: 'ready' }),
      (e: unknown) => gen === this.openGen && job === this.fingeringJob && this.set({ fingeringState: 'error', error: e instanceof Error ? e.message : String(e) }),
    );
  }

  // ── 운지 편집 (LIB-08·09, FNG-05·07·08) ─────────────────────────────

  /** 음 선택. 붙임줄 뒤쪽 음표 id는 곡의 그 음(첫 음표 id)으로 바꾼다 (리뷰 M1) */
  select(id: string | null): void {
    if (id === null) return this.set({ selectedId: null });
    const songId = this.memberToSong.get(id);
    if (songId) this.set({ selectedId: songId });
  }

  /** 이전·다음 음 선택 (시간 순, 같은 시각은 낮은 음부터). 선택이 없으면 첫 음 */
  selectAdjacent(delta: 1 | -1): void {
    const order = this.noteOrder;
    if (!order.length) return;
    const i = this.snap.selectedId ? order.indexOf(this.snap.selectedId) : -1;
    const next = i < 0 ? 0 : Math.max(0, Math.min(order.length - 1, i + delta));
    this.set({ selectedId: order[next]! });
  }

  private hasNote(id: string): boolean {
    return this.memberToSong.get(id) === id;
  }

  setFinger(id: string, finger: Finger): void {
    const e = this.snap.edits;
    if (!e || !this.hasNote(id)) return;
    this.applyEdits(setFinger(e, id, finger, Date.now()), false);
  }

  clearFinger(id: string): void {
    const e = this.snap.edits;
    if (!e || !(id in e.fingering)) return;
    this.applyEdits(clearFinger(e, id, Date.now()), false);
  }

  /** 손 바꾸기: 원래 손과 같으면 수정 기록을 지운다 */
  setHand(ids: readonly string[], hand: Hand): void {
    const e = this.snap.edits;
    const base = this.baseSong;
    if (!e || !base) return;
    const known = new Map(base.notes.map((n) => [n.id, n.hand]));
    const valid = ids.filter((id) => known.has(id));
    if (valid.length === 0) return;
    const now = Date.now();
    const back = valid.filter((id) => known.get(id) === hand);
    this.applyEdits(setHand(clearHands(e, back, now), valid.filter((id) => known.get(id) !== hand), hand, now), true);
  }

  /** 이 마디의 내 수정(번호·손)을 지우고 다시 계산 */
  recomputeMeasure(measureIndex: number): void {
    const e = this.snap.edits;
    const base = this.baseSong;
    const m = base?.measures[measureIndex];
    if (!e || !base || !m) return;
    const ids = base.notes.filter((n) => n.beat >= m.startBeat - 1e-9 && n.beat < m.startBeat + m.lengthBeats - 1e-9).map((n) => n.id);
    const handChanged = ids.some((id) => id in e.hand);
    this.applyEdits(clearRange(e, ids, Date.now()), handChanged);
  }

  /** 내 수정 전부 되돌리기 */
  resetEdits(): void {
    const e = this.snap.edits;
    if (!e) return;
    this.applyEdits({ ...e, fingering: {}, hand: {}, updatedAt: Date.now() }, Object.keys(e.hand).length > 0);
  }

  private applyEdits(next: UserEdits, handsChanged: boolean): void {
    this.set({ edits: next });
    if (handsChanged && this.baseSong) this.replaceSong(withHandOverrides(this.baseSong, next));
    if (next.songId) {
      this.editsSaving = this.editsSaving
        .then(() => this.library.putEdits(next))
        .catch((e: unknown) => {
          // 다른 곡으로 넘어간 뒤의 실패는 그 곡 화면에 띄우지 않는다 (리뷰 L3)
          if (next.songId === this.snap.librarySongId) this.set({ error: `수정을 저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}` });
        });
    }
    this.recompute();
  }

  /** 손 할당이 바뀐 곡으로 교체: 재생은 멈추고 위치는 유지 */
  private replaceSong(song: Song): void {
    const pos = this.positionBeats();
    const t = this.transport;
    const wasStopped = !t || t.status === 'stopped';
    if (t && (t.status === 'playing' || t.status === 'waiting')) {
      t.pause();
      this.audio.stopPlayback();
      this.stopTicker();
      this.coach.playStopped(this.audio.now());
    }
    this.buildTransport(song);
    this.set({ song, status: 'paused' });
    this.reconfigure();
    this.seekBeat(pos);
    this.set({ status: wasStopped ? 'stopped' : 'paused' });
  }

  /** 테스트용: 수정 저장이 끝날 때까지 */
  whenEditsSaved(): Promise<void> {
    return this.editsSaving;
  }

  /**
   * 최종 번호를 넣은 MusicXML (악보 원본이 있는 곡만).
   * - 고정한 번호는 다시 계산이 끝나기 전에도 반영 (리뷰 M2)
   * - 손을 바꾼 음은 보표 이동을 아직 못 하므로 번호를 넣지 않고 skipped로 알린다 (리뷰 M3)
   */
  exportMusicXml(): { fileName: string; xml: string; skipped: string[] } | null {
    const { notation, fingering, title, edits } = this.snap;
    if (!notation || !fingering) return null;
    const moved = edits?.hand ?? {};
    const all = { ...fingering.fingers, ...(edits?.fingering ?? {}) };
    const fingers = Object.fromEntries(Object.entries(all).filter(([id]) => !(id in moved)));
    const skipped = Object.keys(moved);
    const safe = (title ?? 'score').replace(/[\u0000-\u001f\\/:*?"<>|]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 100) || 'score';
    return { fileName: `${safe}.fingered.musicxml`, xml: writeFingerings(notation.xml, fingers), skipped };
  }

  /** 테스트용: 진행 중인 운지 계산이 끝날 때까지 */
  async whenFingeringSettled(): Promise<void> {
    await this.fingeringJob?.promise.catch(() => undefined);
  }

  /** 화면이 좁은지(세로 폰) — 곡을 열 때 기본 보기를 정한다. 이미 연 곡의 보기는 바꾸지 않는다 */
  setCompactLayout(compact: boolean): void {
    this.compactLayout = compact;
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
    this.baseSong = null;
    this.scoreFingers = {};
    this.memberToSong = new Map();
    this.noteOrder = [];
    this.set({
      ...INITIAL, audioState: this.snap.audioState, tempoScale: this.snap.tempoScale, hands: this.snap.hands, showFingering: this.snap.showFingering,
      mode: this.snap.mode, metronome: this.snap.metronome,
    });
  }

  /** 진행 중인 토글이 있으면 그것을 기다린다 (로딩 중 연타 대응, 리뷰 MED-1) */
  togglePlay(): Promise<void> {
    if (!this.toggling) this.toggling = this.doToggle().finally(() => (this.toggling = null));
    return this.toggling;
  }

  private async doToggle(): Promise<void> {
    const t = this.transport;
    if (!t) return;
    if (t.status === 'playing' || t.status === 'waiting') {
      t.pause();
      this.audio.stopPlayback();
      this.stopTicker();
      this.coach.playStopped(this.audio.now());
    } else {
      await this.ensureAudio();
      if (this.audio.state !== 'ready' || t !== this.transport) return;
      t.play();
      this.coach.playStarted(this.audio.now());
      this.startTicker();
    }
    this.set({ status: t.status });
  }

  /** 정지: 처음으로 돌아가고, 지금까지의 연습을 기록 */
  stop(): void {
    void this.coach.save({ songId: this.snap.librarySongId, tempoScale: this.snap.tempoScale, loop: this.snap.loop }, this.audio.now());
    this.transport?.pause();
    this.transport?.seek(this.snap.loop?.startBeat ?? 0);
    this.audio.stopPlayback();
    this.stopTicker();
    const barrier = this.coach.seek(this.positionBeats());
    if (this.snap.mode === 'wait') this.transport?.setBarrier(barrier);
    this.set({ status: this.transport?.status === 'waiting' ? 'paused' : 'stopped', practice: this.coach.current });
  }

  /** 테스트용: 연습 기록 저장이 끝날 때까지 */
  flushLogs(): Promise<void> {
    return this.coach.flush();
  }

  seekBeat(beat: number): void {
    const t = this.transport;
    if (!t) return;
    this.audio.stopPlayback();
    // 새 위치 기준 장벽을 먼저 정한 뒤 이동 (지난 장벽으로 되돌아가거나 반주가 먼저 울리지 않게)
    const barrier = this.coach.seek(t.resolveSeek(beat));
    if (this.snap.mode === 'wait') t.setBarrier(barrier);
    t.seek(beat);
    this.syncCoach();
  }

  /** 마디 단위 이동: +1 다음 마디, -1 이전 마디(마디 중간이면 그 마디 처음) */
  seekMeasure(delta: number): void {
    const ms = this.snap.song?.measures;
    if (!ms?.length) return;
    const pos = this.positionBeats();
    let idx = measureAt(ms, pos);
    if (delta < 0 && pos > ms[idx]!.startBeat + 0.5) idx += delta + 1;
    else idx += delta;
    this.seekToMeasure(Math.max(0, Math.min(ms.length - 1, idx)));
  }

  seekToMeasure(index: number): void {
    const m = this.snap.song?.measures[index];
    if (m) this.seekBeat(m.startBeat);
  }

  /** 구간 반복 A 지점: 지금 마디 처음 */
  setLoopA(): void {
    const ms = this.snap.song?.measures;
    if (!ms?.length) return;
    this.loopA = measureAt(ms, this.positionBeats());
    if (this.snap.loop) this.applyLoop(this.loopA, measureAt(ms, this.snap.loop.endBeat - 1e-6));
  }

  /** 구간 반복 B 지점: 지금 마디 끝 (A보다 앞이면 두 마디를 감싸는 구간) */
  setLoopB(): void {
    const ms = this.snap.song?.measures;
    if (!ms?.length) return;
    const b = measureAt(ms, this.positionBeats());
    this.applyLoop(this.loopA ?? b, b);
  }

  private applyLoop(a: number, b: number): void {
    const ms = this.snap.song!.measures;
    const lo = ms[Math.min(a, b)]!;
    const hi = ms[Math.max(a, b)]!;
    const loop = { startBeat: lo.startBeat, endBeat: hi.startBeat + hi.lengthBeats };
    this.transport?.setLoop(loop);
    this.set({ loop });
    this.reconfigure();
  }

  clearLoop(): void {
    this.loopA = null;
    this.transport?.setLoop(null);
    this.set({ loop: null });
    this.reconfigure();
  }

  setAccompaniment(on: boolean): void {
    this.set({ accompaniment: on });
    this.reconfigure();
  }

  /** 앱이 백그라운드로 가면 일시정지하고 연습을 기록 (안드로이드에서 앱이 종료될 수 있음) */
  async onBackground(): Promise<void> {
    const st = this.transport?.status;
    if (st === 'playing' || st === 'waiting') await this.togglePlay();
    void this.coach.save({ songId: this.snap.librarySongId, tempoScale: this.snap.tempoScale, loop: this.snap.loop }, this.audio.now());
  }

  setMetronome(on: boolean): void {
    this.transport?.setMetronome(on);
    this.set({ metronome: on });
  }

  setMode(mode: PracticeMode): void {
    if (mode === this.snap.mode) return;
    this.rollLog();
    this.set({ mode });
    this.reconfigure();
  }

  /** 테스트·화면 동기화용: 박 → 오디오 시각 */
  audioTimeAtBeat(beat: number): number {
    return this.transport?.audioTimeAt(beat) ?? 0;
  }

  setTempoScale(scale: number): void {
    this.transport?.setTempoScale(scale);
    this.coach.setTempoScale(scale);
    this.set({ tempoScale: scale });
  }

  /** 감상: 소리 낼 손 / 따라 치기·대기: 내가 칠 손 (나머지 손은 반주) */
  setHands(hands: Record<Hand, boolean>): void {
    if (!hands.L && !hands.R) return; // 두 손을 모두 끌 수는 없음
    if (hands.L === this.snap.hands.L && hands.R === this.snap.hands.R) return;
    this.rollLog();
    this.set({ hands });
    this.reconfigure();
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
      const t = this.transport;
      if (!t) return;
      t.tick();
      const r = this.coach.tick(t.positionBeats(), this.displaySeconds(), this.audio.now(), t.status);
      if (r.barrier !== undefined) t.setBarrier(r.barrier);
      this.syncCoach();
      // 대기(waiting) 중에는 타이머를 유지해야 장벽이 풀린 뒤 재생이 이어진다
      if (t.status === 'stopped' || t.status === 'paused') {
        this.coach.playStopped(this.audio.now());
        this.stopTicker();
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
