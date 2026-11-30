# ARCHITECTURE — 시스템 아키텍처

> 문서 상태: v0.1 · 2026-11-30 · 라이브러리 정보는 2026-11-30 기준 GitHub/npm/PyPI에서 직접 확인함
> 관련: [REQUIREMENTS.md](REQUIREMENTS.md) · [FINGERING.md](FINGERING.md) · [TEST_PLAN.md](TEST_PLAN.md)

## 1. 플랫폼 및 기술 스택 비교

### 1.1 후보

| 기준 | A. 웹(PWA) + TypeScript | B. 웹 + Tauri(데스크톱) / Capacitor(모바일) 래핑 | C. Flutter | D. 네이티브(Swift/Kotlin) | E. Unity |
|---|---|---|---|---|---|
| 악보 렌더링 생태계 | **최상** (OSMD, VexFlow, Verovio WASM) | A와 동일 | 약함 (WebView 경유 필요) | 약함 (iOS는 거의 없음) | 없음 |
| MIDI 파일 파싱 | 다수 (MIT) | A와 동일 | 소수 | 직접 구현 | 플러그인 |
| 오디오 정확도 | Web Audio 클럭으로 샘플 단위 스케줄 가능 | A와 동일 | 플러그인 의존 | 최상 | 양호 |
| 외부 MIDI 입력 | Chrome(**Android 포함**)/Edge/Firefox ✅, Safari ❌ | 래퍼의 네이티브 플러그인으로 iOS 해결 | 플러그인 | ✅ | 플러그인 |
| 배포/개발 속도 | 최상 | 상 | 상 | 하 (2벌) | 중 |
| 운지 엔진 실행 | TS/Web Worker, ML은 ONNX Runtime Web | A와 동일 | Dart 포팅 필요 | 포팅 필요 | C# 포팅 |

### 1.2 결정 (권장)

**A(웹 PWA)로 결정. 주 사용 환경은 Android.** (2026-11-30 오너 확정: 비영리 개인 프로젝트, Android 위주, iOS 지원 불필요)

- 핵심 코드: **TypeScript**, 설치형 PWA (홈 화면 추가, 전체 화면, 오프라인).
- **1차 타깃: Android Chrome** (태블릿 가로 + 폰). Chrome for Android는 Web MIDI를 지원하므로 USB OTG로 디지털 피아노를 연결할 수 있다. 래퍼 없이 외부 MIDI까지 해결된다.
- 2차: 데스크톱 Chrome/Edge (개발·대화면 연습).
- iOS/Safari: **지원 대상 아님.** 가상 건반 기능이 우연히 동작할 수는 있으나 테스트하지 않는다.
- Play 스토어 배포가 필요해지면 TWA(Trusted Web Activity)로 감싼다(선택, 코드 변경 없음).

**Android 고유 리스크**
| 리스크 | 대응 |
|---|---|
| 오디오 출력 지연이 기기마다 큼(대략 20~100ms+, 블루투스는 더 큼) | `AudioContext({ latencyHint: 'interactive' })`, `outputLatency` 반영, 설정에 지연 보정(캘리브레이션) 화면을 P1부터 제공 |
| 중저가 기기 GPU/CPU | 피아노 롤 Canvas 2D 최적화, DPR 상한(최대 2), 성능 예산은 중급 Android 기기 기준으로 측정 |
| 백그라운드 탭 오디오 정지·스로틀 | 연습 화면에서 Wake Lock API로 화면 꺼짐 방지 |
| 터치 입력 | `pointerdown` + 멀티터치, 건반 최소 폭 확보(§DESIGN 반응형) |

**UI 프레임워크: React + Vite + Tailwind CSS** (확정)

설치된 디자인 플러그인을 최대한 활용할 수 있는 조합으로 골랐다.

| 플러그인/스킬 | 역할 | 이 스택이 맞는 이유 |
|---|---|---|
| Stitch MCP (`mcp__stitch__*`) | 디자인 시스템 등록, 화면 시안 생성, 시안 코드 내보내기 | Stitch는 **HTML + Tailwind** 코드를 내보낸다 → Tailwind 클래스를 그대로 React 컴포넌트로 옮길 수 있음 |
| `taste-design` | Stitch용 디자인 시스템 문서 생성 (색·서체·간격·금지 패턴) | Stitch 입력 → 같은 토큰을 Tailwind 테마로 사용 |
| `vercel-react-best-practices` | React 성능 규칙 (리렌더, 번들, 동적 import) | **React 전용** 규칙 |
| `web-design-guidelines` | 구현된 UI의 접근성·UX 리뷰 | 프레임워크 무관, 구현 후 리뷰 단계에 사용 |

- Next.js는 쓰지 않는다: 서버가 없는 로컬 우선 앱이라 SSR/RSC 이점이 없다. Vite SPA + PWA 플러그인으로 충분하다. (vercel 스킬의 서버 관련 규칙은 해당 없음, 클라이언트·번들·리렌더 규칙만 적용)
- 컴포넌트: Tailwind 위에 직접 작성. 접근성 기본 동작이 필요한 대화상자·메뉴·슬라이더 등은 headless 라이브러리(Radix UI 계열, MIT)를 사용한다. *(버전·라이선스는 착수 시 확인)*
- 디자인 토큰은 Tailwind 테마(CSS 변수)로 한 곳에서 정의하고, 같은 값을 Stitch 디자인 시스템에도 등록해 시안과 코드가 같은 토큰을 쓰게 한다. 작업 흐름은 [DESIGN.md §10](DESIGN.md).
- 도메인 코드(`core/`)는 React와 DOM에 의존하지 않는 순수 TS로 작성한다. 상태 관리는 Zustand(작고 React 외부에서도 구독 가능, 재생 루프에서 리렌더 없이 읽기 가능).

## 2. 라이브러리 조사 결과

### 2.1 채택 후보 (2026-11-30 확인)

| 영역 | 라이브러리 | 라이선스 | 최신 버전 / 날짜 | 상태 | 판단 |
|---|---|---|---|---|---|
| MIDI 파싱 | `@tonejs/midi` | MIT | 2.0.28 / 2022-02 (저장소 마지막 push 2023-07) | 정체되었으나 안정 | **P1 채택, 어댑터 뒤에 격리.** 유지보수가 멈춰 있으므로 문제가 생기면 자체 SMF 파서(~400줄)로 교체. 파서 출력 계약 테스트를 먼저 작성해 교체 비용을 낮춘다 |
| 악보 렌더링 | OpenSheetMusicDisplay (OSMD) | BSD-3-Clause | 3.0.0 / 2026-11-21 | 활발 | **1순위.** MusicXML/MXL 직접 로드, 커서, 음표 색칠, MusicXML `<fingering>` 렌더(옵션 `drawFingerings`, `fingeringPosition`) 지원 |
| 악보 렌더링 | Verovio (WASM) | **LGPL-3.0-only** | 6.4.1 / 2026-11-03 | 활발 | **2순위(대안).** 조판 품질·요소별 `xml:id` 보존이 장점. LGPL이므로 별도 WASM 모듈로 동적 로드하고 교체 가능하게 유지해야 함 |
| 악보 저수준 | VexFlow | MIT | 5.11.0 / 2026-11-24 | 활발 | 레슨용 소형 오선 위젯(음표 1~4개)에 직접 사용 고려. OSMD는 내부에 패치된 VexFlow를 포함 |
| 피아노 샘플 재생 | `smplr` | MIT (package.json 기준, 루트 LICENSE 파일 없음) | 1.2.1 / 2026-11-25 | 활발 | **채택.** 기본 피아노 샘플 SplendidGrandPiano는 **퍼블릭 도메인**, velocity 4레이어 |
| 고품질 샘플(선택) | Salamander Grand Piano | CC-BY-3.0 | 2022-01 | 정적 | 품질 옵션. 앱 내 **저작자 표시 의무** |
| 오디오 프레임워크 | Tone.js | MIT | npm `latest` 15.1.22 (2025-04), `next` 15.5.x 활발 | 활발 | **핵심 의존성으로 채택하지 않음.** 우리 스케줄러는 Web Audio 위에 직접 작성(§5). 메트로놈 음색 등에 필요하면 부분 사용 |
| Web MIDI 래퍼 | webmidi.js | Apache-2.0 | 3.3.1 / 2026-09-15 | 활발 | 선택. Web MIDI API가 단순하므로 직접 사용도 가능 |
| MXL 압축 해제 | fflate | MIT | 0.8.3 / 2026-05 | 유지 | 우리 코드 경로에서 사용. (OSMD는 내부적으로 JSZip 사용: MIT OR GPL-3.0 이중 → MIT 선택) |
| UI 스타일 | Tailwind CSS | MIT | — | 활발 | **채택.** Stitch 내보내기 코드와 호환 *(버전 착수 시 확인)* |
| 로컬 DB | Dexie (IndexedDB) | Apache-2.0 | — | 활발 | Repository 구현체 내부에서만 사용 *(버전 미확인, 착수 시 확인)* |
| 운지 참고 | pianoplayer | MIT | 3.0.2 / 2026-03 | 활발 | Python. 클라이언트에 포함하지 않음. **설계 참고 + 평가 하네스의 비교 기준선**으로 사용 ([FINGERING.md §2](FINGERING.md)) |
| OMR (P4) | Audiveris | AGPL-3.0 | 5.11.0 / 2026-07 | 활발 | 정확도는 가장 성숙. **AGPL → 클라이언트 번들 금지, 네트워크 서비스 제공도 소스 공개 의무 발생.** 사용자 PC에서 별도 실행 후 MusicXML을 가져오는 방식만 안전 |
| OMR (P4) | homr | AGPL-3.0 | 0.7.1 / 2026-11 | 활발 | Audiveris와 동일한 제약 |
| OMR (P4) | oemer | MIT | 0.1.8 / 2024-11 | 저활동 | 라이선스상 사용 가능하나 유지보수 저조. P4 시점 재평가 |
| 오프라인 분석 | music21 | BSD-3-Clause | 10.5.2 / 2026-10 | 활발 | 테스트 픽스처 생성·검증 스크립트(Python)에만 사용 |

### 2.2 렌더러 결정 방식 (Phase 0 스파이크)

> **결정 (2026-11-30, S1): OSMD 3.0.0 채택.** 아래 기준을 데스크톱 Chrome에서 모두 통과(Android 재측정 필요). 매핑 방법: 우리 MusicXML 순회로 만든 음표를 OSMD `GraphicSheet.MeasureList[마디][staff].staffEntries[].graphicalVoiceEntries[].notes[]`와 (마디, staff, 절대 박 위치, MIDI = `halfTone` + 12)로 대응시키고, `VexFlowGraphicalNote.getSVGGElement()`로 SVG 요소를 얻는다. 세부 수치는 [ROADMAP.md Phase 0 결과](ROADMAP.md).

OSMD를 1순위로 두되 아래 항목을 스파이크에서 측정해 확정한다.

| 확인 항목 | 합격 기준 |
|---|---|
| noteId ↔ 렌더된 음표 요소 매핑 | 우리 모델의 모든 `NotatedNote`를 렌더 요소에 1:1 매핑 (테스트 곡 10개, 누락 0) |
| 음표 단위 하이라이트/색 변경 | 재생 중 60fps 유지, 재렌더 없이 처리 |
| 손가락 번호 동적 변경 | 운지 수정 시 전체 재렌더 시간 < 300ms (32마디 피아노곡) |
| 커서 이동 정확도 | 박자 단위로 재생 시간과 동기화 오차 1 프레임 이내 |
| 대보표, 붙임줄, 셋잇단, 다성부 | 테스트 코퍼스 시각 검수 통과 |

> 리스크 ●●: OSMD의 내부 음표 객체와 우리 `noteId`를 연결하는 공식 API가 없다. 문서 순서(마디→staff→voice→onset→pitch) 순회로 결정적 매핑을 만드는 방식을 가정하고 있으며, 이 가정이 깨지면 Verovio(요소 `xml:id` 보존)로 전환한다. 어느 쪽이든 `ScoreRenderer` 인터페이스(§4.4) 뒤에 숨긴다.

## 3. 전체 구조

### 3.1 계층

```
┌──────────────────────────────────────────────────────────────────────┐
│ UI (React)  screens/  components/                                    │
│   Today · Learn · Quiz · Practice · Library · Settings               │
├──────────────────────────────────────────────────────────────────────┤
│ Application (use cases, 상태 스토어)                                  │
│   PracticeSessionManager · QuizSession · ImportPipeline · LessonRunner│
├──────────────────────────────────────────────────────────────────────┤
│ Domain (순수 TS, DOM/React 의존 금지, Node에서 단위 테스트)             │
│   MusicModel · TempoMap · HandSeparation · Fingering · Quantizer      │
│   QuizEngine · AdaptiveScheduler · PerformanceEvaluator               │
├──────────────────────────────────────────────────────────────────────┤
│ Adapters (인터페이스 구현체 — 교체 가능)                                │
│   MidiFileParser(@tonejs/midi) · MusicXmlParser · MusicXmlWriter      │
│   ScoreRenderer(OSMD|Verovio) · PianoRollRenderer(Canvas2D)           │
│   AudioEngine(WebAudio+smplr) · MidiInputPort(WebMIDI|Virtual)        │
│   Repository(IndexedDB/Dexie) · Worker RPC                            │
└──────────────────────────────────────────────────────────────────────┘
```

의존 규칙: 위 계층 → 아래 계층만. Domain은 Adapters를 모른다(인터페이스만 정의). 이 규칙은 ESLint `import/no-restricted-paths`로 강제한다.

### 3.2 모듈 목록과 책임

| 모듈 | 계층 | 책임 | 주요 인터페이스 |
|---|---|---|---|
| MIDI Parser | Adapter | SMF → `PerformanceData` | `parseMidi(bytes): ParseResult<PerformanceData>` |
| MusicXML Parser | Adapter | MusicXML/MXL → `NotationScore` (+ 기존 운지 추출) | `parseMusicXml(bytes): ParseResult<NotationScore>` |
| MusicXML Writer | Adapter | `NotationScore` + `UserEdits` → MusicXML | `writeMusicXml(score, edits): string` |
| Music Data Model | Domain | 공통 타입, noteId, 시간 변환 | §4 |
| Quantizer (MIDI→악보) | Domain | 양자화, 조성 추정, 마디 구성, 성부 | `toNotation(perf, opts): NotationScore` |
| Score Rendering Engine | Adapter | 오선보 렌더, 커서, 음표 강조, 운지 표시 | `ScoreRenderer` |
| Piano Roll Renderer | Adapter | Canvas 낙하 노트, 건반 정렬 | `PianoRollRenderer` |
| Playback Engine | Domain+Adapter | 트랜스포트, 시크, 속도, 루프, 손별 음소거, 대기 모드 게이트 | `Transport` |
| Audio Engine | Adapter | 샘플 로딩, 정확한 시각에 note on/off, 페달 | `AudioEngine` |
| MIDI Input Handler | Adapter | 장치 열거, 입력 이벤트 정규화 | `MidiInputPort` |
| Hand Separation Engine | Domain (Worker) | 음 → 손 할당 | `HandSeparator` |
| Fingering Recommendation Engine | Domain (Worker) | 손가락 번호 추천 + 신뢰도 + 대안 | `FingeringEngine` |
| Quiz Engine | Domain | 아이템 정의, 문제 생성, 채점 | `QuizGenerator`, `grade()` |
| Adaptive Learning Engine | Domain | 아이템 스케줄링, 숙련도, 다음 할 일 추천 | `Scheduler`, `Recommender` |
| Practice Session Manager | Application | 연습 모드 상태 기계, 입력↔기대음 비교, 기록 | `PracticeSession` |
| Local Storage Repository | Adapter | 영속화 (곡, 원본 파일, 편집 레이어, 학습 기록) | `Repository<T>` |

## 4. 공통 음악 데이터 모델

### 4.1 4개 레이어 분리

```
① SourceFile        원본 바이트 (불변, sha256)            ── 절대 수정하지 않음
② PerformanceData   MIDI에서 온 연주 사실 (초·tick·velocity) ── 파싱 결과, 불변
③ NotationScore     악보 표현 (마디, 박, 성부, staff)       ── MusicXML 파싱 or MIDI 변환 결과
④ UserEdits         사용자 수정: 운지, 손 할당, 잠금,        ── 버전 관리, 원본과 별도 저장
                    양자화 보정
─────────────────────────────────────────────────────────
⑤ PlaybackState     재생 상태 (영속화하지 않음, 세션 메모리)
```

화면에 쓰이는 "현재 곡"은 `ResolvedSong = merge(③, ④)` 로 계산한 **읽기 전용 뷰**다. 원본(①②③)은 편집으로 바뀌지 않는다(LIB-05, LIB-06).

### 4.2 핵심 타입 (초안)

```ts
type NoteId = string;          // 곡 내 고유·안정 식별자
type Hand = 'L' | 'R';
type Finger = 1 | 2 | 3 | 4 | 5;

/** 음악 시간: 4분음표 = 1, 유리수로 표현해 셋잇단 오차 방지 */
interface Rational { n: number; d: number }

interface PerformanceNote {
  id: NoteId;                  // 'p:' + 트랙 + 순번 기반
  pitch: number;               // MIDI 0~127
  onTick: number; offTick: number;
  onSec: number;  offSec: number;   // tempo map 적용
  velocity: number;            // 0~1
  track: number; channel: number;
}

interface PerformanceData {
  ppq: number;
  notes: readonly PerformanceNote[];
  tempos: readonly { tick: number; bpm: number }[];
  timeSignatures: readonly { tick: number; num: number; den: number }[];
  keySignatures: readonly { tick: number; fifths: number; mode: 'major' | 'minor' }[];
  pedals: readonly { tick: number; cc: 64 | 66 | 67; value: number }[];
  tracks: readonly { index: number; name?: string; program?: number; channel?: number }[];
  warnings: readonly string[];
}

interface NotatedNote {
  id: NoteId;                  // MIDI 유래 시 performanceNoteId와 동일 값 사용
  performanceNoteId?: NoteId;
  midi: number;
  spelling: { step: 'C'|'D'|'E'|'F'|'G'|'A'|'B'; alter: -2|-1|0|1|2; octave: number };
  measureIndex: number;
  staff: 1 | 2;                // 대보표 기준
  voice: number;
  onset: Rational;             // 곡 시작부터 4분음표 단위
  duration: Rational;
  tie?: 'start' | 'stop' | 'both';
  chordGroupId?: string;       // 동시 발음 묶음
  sourceFingering?: Finger;    // 원본 악보에 있던 번호
  sourceHand?: Hand;           // 원본에서 유추된 손(staff/트랙)
  isGrace?: boolean;
}

interface NotationScore {
  measures: readonly { index: number; start: Rational; length: Rational;
                       timeSig: [number, number]; keyFifths: number }[];
  notes: readonly NotatedNote[];
  tempoMap: TempoMap;          // onset(beats) ↔ seconds
  origin: 'musicxml' | 'midi-quantized';
}

interface FingeringMark {
  finger: Finger;
  source: 'score' | 'auto' | 'user';
  locked: boolean;
  confidence?: number;         // 0~1, auto일 때
  alternatives?: Finger[];     // 대안 (QZ-T10, 편집기 툴팁)
}

interface UserEdits {
  songId: string;
  version: number;
  basedOnSourceHash: string;
  hand: Readonly<Record<NoteId, { hand: Hand; locked: boolean }>>;
  fingering: Readonly<Record<NoteId, FingeringMark>>;
  quantization?: QuantizationOptions;
  updatedAt: number;
}

interface PlaybackState {
  status: 'stopped' | 'playing' | 'paused' | 'waiting';
  positionBeats: number;       // 단일 진실 원천 (초는 tempoMap으로 파생)
  tempoScale: number;          // 0.25~1.5
  loop?: { startBeat: number; endBeat: number };
  activeHands: { L: boolean; R: boolean };
  mode: 'listen' | 'follow' | 'wait';
  view: 'roll' | 'sheet' | 'split';
}
```

불변성: 모든 도메인 객체는 `readonly`, 수정은 새 객체 생성(예: `applyFingering(edits, patch): UserEdits`).

### 4.3 noteId 설계

- **MIDI 원본**: `PerformanceNote.id = hash(sourceHash, track, 순번)`. MIDI를 악보로 다시 변환(재양자화)해도 `NotatedNote.id = performanceNoteId` 이므로 사용자 편집이 유지된다.
- **MusicXML 원본**: 문서 순회 순서(part → measure → staff → voice → note 순번) 기반 + 음높이로 생성. MusicXML 4.0의 `<note id="">` 속성이 있으면 우선 사용.
- 붙임줄로 이어진 음은 각각 id를 가지되 `tie` 체인으로 연결, 운지는 체인 첫 음에만 지정.
- 렌더러/롤/건반/운지 표시는 모두 `NoteId → 표시 요소` 맵으로 대응 (PRC-41).
- 원본 파일이 바뀌면(`basedOnSourceHash` 불일치) 편집 레이어를 (measure, onset, pitch) 기준으로 재매칭하고, 실패한 항목은 사용자에게 보고한다.

### 4.4 핵심 인터페이스

```ts
interface ScoreRenderer {
  load(score: ResolvedSong, opts: { showFingering: boolean; showNoteNames: boolean }): Promise<void>;
  setCursor(beat: number): void;
  highlight(ids: readonly NoteId[], kind: 'current' | 'correct' | 'wrong'): void;
  updateFingering(changes: Readonly<Record<NoteId, Finger | null>>): Promise<void>;
  hitTest(x: number, y: number): NoteId | null;
  measureBounds(index: number): DOMRect;
  dispose(): void;
}

interface FingeringEngine {
  readonly id: string;         // 'dp-rules@1' 등, 결과에 기록
  recommend(req: FingeringRequest): Promise<FingeringResult>;
}

interface MidiInputPort {
  listDevices(): Promise<MidiDeviceInfo[]>;
  open(deviceId: string): Promise<void>;
  onEvent(cb: (e: NoteInputEvent) => void): Unsubscribe;
}

interface NoteInputEvent {
  type: 'noteon' | 'noteoff' | 'pedal';
  pitch: number; velocity: number;
  time: number;                // performance.now() 기준 ms, 소스별 보정 적용
  source: 'virtual' | 'pc-keyboard' | 'webmidi';
}
```

## 5. 재생·오디오 엔진

### 5.1 스케줄링 방식

`setTimeout`/rAF로 직접 소리를 내면 메인 스레드 지연(GC, 렌더링)에 따라 10~50ms 흔들린다. 따라서 **"두 개의 시계" 룩어헤드 방식**을 사용한다.

```
메인 스레드 타이머 (25ms 주기, Worker 타이머로 백그라운드 탭 스로틀 회피)
  └─ 현재 AudioContext.currentTime 기준 [now, now + 120ms) 구간의 이벤트 조회
       └─ 각 이벤트를 audioCtx 시각으로 변환 → source.start(when) 예약
           (예약은 오디오 스레드가 샘플 단위로 정확히 실행)
```

- 시간 변환: `audioTime = anchorAudioTime + (secondsAt(beat) - secondsAt(anchorBeat)) / tempoScale`
- **속도 변경**: 샘플을 재생 속도로 늘리는 것이 아니라 음 시작 시각만 바꾸므로 **음높이가 그대로 유지**된다 (PRC-12).
- 시크·속도 변경·루프 경계: 예약된 미래 노드를 모두 취소(`stop(0)` + gain 램프 5ms로 클릭 방지)하고 새 앵커에서 재예약.
- 시각 동기화: 렌더러는 rAF마다 `audioCtx.getOutputTimestamp()`(지원 시)로 실제 출력 시각을 보정해 현재 beat를 계산한다. `outputLatency`를 반영하지 않으면 소리와 화면이 어긋난다.
- 대기 모드: Transport가 다음 기대 음 집합 직전에 `waiting` 상태로 정지 → 입력이 기대 집합을 모두 만족하면 재개.
- 손별 음소거: 이벤트 조회 시 `activeHands` 필터.

### 5.2 샘플

- 기본: smplr `SplendidGrandPiano` (퍼블릭 도메인, 4 velocity 레이어). 최초 사용 시 필요한 음역만 지연 로딩 후 Cache Storage에 저장.
- 고품질 옵션: Salamander (CC-BY-3.0, 크레딧 화면에 표시).
- 서스테인: CC64 on 동안 note-off를 지연. 하프 페달은 미지원(P4 검토).
- 오디오 출력 지연: 장치에 따라 10~40ms(블루투스 헤드폰은 150ms+). 설정에서 보정값 제공.

## 6. 입력 시스템

```
VirtualKeyboard(pointerdown) ─┐
PcKeyboard(keydown)          ─┼─▶ InputHub ──▶ NoteInputEvent ──▶ ┬─ AudioEngine (즉시 소리)
WebMidiPort                  ─┤    (정규화, 시각 보정,            ├─ PracticeSession (기대음 비교)
(향후 BLE MIDI 등)            ─┘     중복/채터링 제거)              └─ QuizSession / LessonRunner
```

- 기기 시각(`MIDIMessageEvent.timeStamp`)과 `performance.now()`를 같은 기준으로 맞추고, 소스별 지연 보정값을 더한다.
- 화음 입력 판정: 기대 화음의 구성음이 **허용 윈도우(기본 80ms, 설정 가능)** 안에 모두 들어오면 정답.

## 7. 데이터 흐름

### 7.1 가져오기 파이프라인

```
File ──sha256──▶ SourceFile 저장
  │
  ├─ .mid/.midi ─▶ MidiParser ─▶ PerformanceData
  │                                 │
  │                                 ├─▶ HandSeparator (트랙 정보 우선, 없으면 비용 기반) ─┐
  │                                 └─▶ Quantizer ─▶ NotationScore(origin: midi-quantized) │
  │                                                                                        │
  └─ .musicxml/.xml/.mxl ─▶ (fflate unzip) ─▶ MusicXmlParser ─▶ NotationScore(+ sourceFingering, staff→hand)
                                                                                           │
                                         ┌─────────────────────────────────────────────────┘
                                         ▼
                           FingeringEngine (Worker) ── 잠금/원본 운지 = 제약
                                         ▼
                                 UserEdits v1 저장 ──▶ Library
```

### 7.2 연습 중 흐름

```
PlaybackState(store) ──구독──▶ ScoreRenderer.setCursor / highlight
        │              └────▶ PianoRollRenderer.draw(beat)
        │              └────▶ VirtualKeyboard 강조
        ▼
   Transport ──예약──▶ AudioEngine
        ▲
        │ wait 게이트 해제
PracticeSession ◀── NoteInputEvent ◀── InputHub
        │
        └─▶ 평가 결과(정확도, 타이밍) ─▶ Repository(연습 기록)
```

모드 전환(Roll↔Sheet)은 렌더러만 교체하고 `PlaybackState`, `ResolvedSong`은 유지된다(PRC-40).

## 8. 저장소 설계

`Repository` 인터페이스(사용자 규칙의 표준 패턴) 뒤에 IndexedDB 구현.

| 스토어 | 키 | 내용 |
|---|---|---|
| `sourceFiles` | sha256 | 원본 바이트, MIME, 원본 파일명 |
| `songs` | songId | 메타데이터(제목, 작곡가, 난이도, 태그, 즐겨찾기, 길이), sourceHash, 파싱 캐시 버전 |
| `userEdits` | songId | 최신 `UserEdits` (+ 직전 N개 버전 히스토리) |
| `practiceLogs` | auto | songId, 날짜, 구간, 모드, 정확도, 타이밍 통계, 시간 |
| `quizItems` | itemKey | 아이템 통계 및 스케줄 상태 |
| `quizEvents` | auto | 응답 이벤트 원본 로그 (재계산·알고리즘 교체 대비) |
| `lessonProgress` | lessonId | 스텝 진행 |
| `settings` | key | 사용자 설정, 운지 개인화 파라미터 |

- 파생 데이터(파싱 결과 등)는 캐시일 뿐이며 원본에서 언제든 재생성 가능해야 한다.
- 스키마 버전 + 마이그레이션 함수 테스트.
- 동기화(P4) 대비: 모든 레코드에 `updatedAt`, `deviceId`. 이벤트 로그는 append-only라 병합이 쉽다.

## 9. 성능·스레드 배치

| 작업 | 위치 | 이유 |
|---|---|---|
| UI, 렌더링, 오디오 예약 | 메인 스레드 | DOM/Web Audio 접근 (재생 중 React 리렌더 없이 rAF에서 스토어 직접 읽기) |
| 오디오 타이머 틱 | Worker 타이머 → 메인 메시지 | 백그라운드 탭 스로틀 완화 |
| 파싱(대용량), 손 분리, 운지 계산, 양자화 | Web Worker (Comlink 류 RPC) | 수백 ms 걸릴 수 있음 |
| 피아노 롤 | Canvas 2D (OffscreenCanvas는 선택) | 1,000 노트까지 충분. 부족 시 WebGL |

## 10. 보안·프라이버시

- 모든 파일 처리 로컬. 네트워크 전송 없음 (샘플 다운로드 제외).
- MusicXML은 `DOMParser`로 파싱(브라우저는 외부 엔티티를 로드하지 않음). DOCTYPE 존재 시 무시. 파일 내 텍스트(제목 등)는 텍스트 노드로만 삽입.
- 파일 크기 상한 검사, 파서 예외는 `ParseResult` 경고로 변환.
- CSP: `script-src 'self' 'wasm-unsafe-eval'` (Verovio 사용 시).

## 11. 디렉터리 구조 (제안)

```
piano/
├─ src/
│  ├─ core/                 # Domain — 순수 TS
│  │  ├─ model/             # 타입, noteId, Rational, TempoMap
│  │  ├─ fingering/         # 비용 모델, DP, 화음 상태, 신뢰도
│  │  ├─ hands/             # 손 분리
│  │  ├─ quantize/          # MIDI → 악보
│  │  ├─ quiz/              # 아이템, 생성기, 채점
│  │  ├─ adaptive/          # 스케줄러, 추천
│  │  └─ practice/          # 평가, 세션 상태 기계
│  ├─ adapters/
│  │  ├─ midi-file/  musicxml/  render-osmd/  render-verovio/
│  │  ├─ pianoroll/  audio/  midi-input/  storage/
│  ├─ app/                  # 유스케이스, 스토어
│  ├─ ui/                   # React 화면·컴포넌트 (Tailwind)
│  ├─ styles/               # Tailwind 테마 = 디자인 토큰 (Stitch 디자인 시스템과 동일 값)
│  ├─ workers/
│  └─ content/lessons/      # 레슨 데이터(JSON)
├─ design/                 # Stitch용 디자인 시스템 문서(taste-design 산출물), 시안 내보내기 원본 — 앱 빌드에 포함 안 함
├─ tests/
│  ├─ fixtures/             # 자체 제작·퍼블릭 도메인 MIDI/MusicXML (출처 표기)
│  ├─ fingering-golden/     # 운지 골든 케이스
│  └─ e2e/                  # Playwright
└─ tools/eval/              # 운지·손 분리 평가 하네스 (Node + 선택적 Python)
```

## 12. 기술 리스크 요약

| 리스크 | 영향 | 수준 | 대응 |
|---|---|---|---|
| OSMD noteId 매핑 불가 | 악보 강조·운지 편집 불가 | ●● | Phase 0 스파이크, Verovio 대안 |
| MIDI→악보 변환 품질 | 연주용 MIDI(표현적 타이밍)는 악보가 지저분해짐 | ●●● | 격자 선택·수정 UI, "초안" 표시, 재생은 원본 타이밍 사용 |
| 운지 추천 품질 | 핵심 차별점 | ●●● | 평가 하네스로 수치 관리, 검토 필요 표시 ([FINGERING.md](FINGERING.md)) |
| Android 오디오 출력 지연 편차 | 가상 건반 반응 체감 저하, 따라 치기 타이밍 채점 왜곡 | ●● | `latencyHint: 'interactive'`, P1부터 캘리브레이션, 타이밍 허용 오차 설정, 실기기 측정 |
| 중저가 Android 성능 | 롤 프레임 드랍 | ●● | Canvas 최적화, DPR 상한, 실기기 성능 예산 측정 |
| `@tonejs/midi` 유지보수 중단 | 버그 수정 불가 | ● | 어댑터 격리, 자체 파서로 교체 가능 |
| 데이터셋 약관 위반 | 법적 리스크 | ● | 비영리 프로젝트이므로 PIG는 인용 표기 후 평가·실험에 사용 가능. PIG 원본은 저장소에 커밋하지 않음(재배포 금지). ThumbSet은 허가 없이 사용 금지. 상업화 시 재검토 |
