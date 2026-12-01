# Piano Self-Study (가칭)

악보를 **스스로 읽고**, **적절한 손가락으로** 치며, 결국 **새 곡을 혼자 연습할 수 있게** 돕는 피아노 독학 애플리케이션.

낙하형 노트만 따라 누르는 리듬 게임이 아니라, 악보 교육(Learn) · 적응형 반복 학습(Quiz) · MIDI/오선보 연습(Practice) · 자동 운지 추천이 붙은 개인 악보함(Library)을 하나로 묶는다.

## 현재 상태

> **Phase 2 기능 구현 완료 (2026-11-30).** 화면: 오늘 · 레슨 · 퀴즈 · 악보함 · 설정 (+ 곡 연습)
> 동작·테스트가 확인된 것: 기초 레슨 12개(직접 해보기·미니 퀴즈), 악보 읽기 퀴즈(적응형 복습·숙련도), 악보함(MIDI·MusicXML·MXL) → 연습(악보·롤·건반, 원본·추천 운지), 백업·복원, 오프라인 실행, 테마, 첫 실행 안내.
> Phase 3 진행 중: 구간 반복·메트로놈·연습 모드(감상·따라 치기·대기), **운지 편집**(번호 고정·손 바꾸기·다른 선택지와 이유·마디 다시 계산, 원본과 따로 저장, 번호를 넣은 MusicXML 내보내기).
> **화음·다성부 운지**(지속음 포함)와 **비용 기반 손 분리**(MIDI 자동 추정)도 들어감.
> 아직 없음: MIDI→악보 변환, 외부 MIDI 기기, 박자·조표 레슨. 운지·손 분리 정확도는 소규모 확인만 (PIG·대보표 평가 세트 필요).
> 상세: [ROADMAP.md](ROADMAP.md)

```bash
npm install
npm test            # 단위·속성 테스트 (Vitest)
npm run e2e         # 브라우저 스파이크 테스트 (Playwright, 시스템 Chrome 사용)
npm run eval:pig    # PIG 운지 평가 (data/pig/ 에 데이터 필요)
npm run dev         # 앱: http://localhost:5173 · 스파이크: /spikes/osmd.html, /spikes/audio-timing.html
```

### 안드로이드 앱 (Capacitor)

웹 빌드(`dist/`)를 APK에 넣어 서버 없이 실행한다. 필요: JDK 21, Android SDK(`ANDROID_HOME`), USB 디버깅을 켠 폰.

```bash
npm run android:apk      # 웹 빌드 → android/ 동기화 → 디버그 APK (android/app/build/outputs/apk/debug/)
npm run android:install  # 연결된 폰에 설치 (adb)
```

- 앱 안에서는 서비스 워커를 등록하지 않는다(업데이트는 APK 교체). 피아노 음원은 처음 한 번 인터넷에서 받아 캐시한다.
- 휴대폰 뒤로 가기: 연습 화면 → 악보함, 그 밖에는 앱 안의 이전 화면, 첫 화면에서는 앱 종료 (`src/ui/platform.ts`).
- 상태바 아이콘 색은 앱 테마(설정의 라이트/다크)를 따른다.
- APK를 다시 설치·배포할 때는 `android/app/build.gradle`의 `versionCode`를 올린다.
- APK에는 웹 의존성(THIRD_PARTY_NOTICES.md) 외에 Capacitor Android(MIT)와 AndroidX 라이브러리(Apache-2.0)가 들어간다. 스토어 배포 전 고지 추가 필요.
- 스토어용 서명 APK/AAB는 아직 없음(서명 키 필요).

## 문서

| 문서 | 내용 |
|---|---|
| [REQUIREMENTS.md](REQUIREMENTS.md) | 기능별 상세 요구사항 (ID, Phase, 우선순위, 검증 기준), 명시적 비지원 사항 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 플랫폼·기술 스택 비교, 라이브러리 조사(라이선스/유지보수), 모듈 구조, 공통 데이터 모델, 재생 엔진, 데이터 흐름, 저장소 |
| [FINGERING.md](FINGERING.md) | 자동 운지 추천: 기존 연구·오픈소스 검토, 비용 모델, Viterbi/화음 엔진, 손 분리, 신뢰도, 한계 |
| [DESIGN.md](DESIGN.md) | UI/UX 원칙, 정보 구조, 사용자 흐름, 화면 레이아웃, 디자인 토큰 |
| [ROADMAP.md](ROADMAP.md) | Phase 0~4 구현 순서와 종료 기준 |
| [TEST_PLAN.md](TEST_PLAN.md) | 단위·속성·통합·오디오·E2E·평가 테스트 계획, 운지 골든 케이스 |

## 핵심 결정 요약

| 항목 | 결정 (권장) | 근거 |
|---|---|---|
| 플랫폼 | 웹 PWA(TypeScript), **주 사용 환경 Android Chrome** (태블릿·폰). iOS는 지원 대상 아님 | 악보 렌더링 생태계가 웹에 집중, Chrome for Android는 Web MIDI(USB OTG) 지원 |
| UI | **React + Vite + Tailwind CSS**, 도메인 로직은 프레임워크 독립 순수 TS | 설치된 디자인 플러그인 활용: Stitch(HTML+Tailwind 시안), taste-design(디자인 시스템), vercel-react-best-practices(React 규칙), web-design-guidelines(UI 리뷰) |
| 악보 렌더링 | OpenSheetMusicDisplay(BSD-3) 1순위, Verovio(LGPL-3.0) 대안 — Phase 0에서 확정 | noteId 매핑 가능 여부가 결정 기준 |
| MIDI 파싱 | `@tonejs/midi`(MIT)를 어댑터 뒤에 격리, 필요 시 자체 파서로 교체 | 라이브러리가 2023년 이후 정체 |
| 오디오 | Web Audio 룩어헤드 스케줄러(자체) + smplr(MIT) / 퍼블릭 도메인 피아노 샘플 | 샘플 단위 타이밍, 음높이 유지 속도 변경 |
| 자동 운지 | 자체 구현: 물리 건반 좌표 기반 규칙 비용 + 2차 Viterbi, 신뢰도(현재 국소 치환 근사, 목표 forward-backward). 장기적으로 ML(ONNX) 하이브리드 | 브라우저 실행, 잠금 제약, 설명 가능, 라이선스 리스크 없음 |
| 저장 | IndexedDB, Repository 인터페이스 | 로컬 우선, 추후 동기화 |

## 기술적으로 어려운 지점 (요약)

1. **운지 추천 품질** — 전문가끼리도 음 단위로 약 71%만 일치(PIG 논문). 목표는 "정답"이 아니라 "납득 가능한 추천 + 애매한 곳 표시". 수치는 구현 후 측정해서 공개한다.
2. **MIDI → 악보 변환** — 실제 연주 MIDI의 양자화·이명동음·성부·손 분리는 본질적으로 모호. 결과는 초안이며 수정 UI 필수.
3. **손 분리** — 손 교차, 같은 음역에서 얽히는 곡은 자동 처리 불가.
4. **Android 오디오 지연·성능 편차** — 기기마다 출력 지연과 렌더 성능이 크게 다름. 실기기 측정 + 지연 보정 기능 제공.
5. **운지 채점 불가** — MIDI에는 손가락 정보가 없다. 운지 채점은 제공하지 않는다.

## 확정된 사항 (2026-11-30)

1. **비영리 개인 프로젝트** — PIG 운지 데이터셋을 평가·가중치 튜닝에 사용 (인용 표기, 원본은 저장소에 커밋하지 않음).
2. **주 사용 환경 Android** — iOS 지원 불필요. Android 실기기 측정을 Phase 0·1 종료 기준에 포함.
3. **UI 프레임워크** — React + Vite + Tailwind CSS. 디자인 작업 흐름은 [DESIGN.md §10](DESIGN.md).

## 라이선스

- 소스 코드와 문서: [MIT](LICENSE)
- PIALIT 이름·로고·아이콘(`design/brand/`, `public/icon*`): MIT 적용 대상 아님 — [이용 조건](design/brand/LICENSE.md)
- 서드파티 라이브러리: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (`npm run licenses`로 갱신)
- PIG 운지 데이터셋은 저장소에 포함하지 않음 (비영리·학술 이용 조건, 직접 받아 `data/pig/`에 둠)

### 라이선스 유의사항

- 번들 라이브러리는 허용적 라이선스(MIT, BSD, Apache, 퍼블릭 도메인, 고지 조건부 CC-BY)를 우선한다.
- AGPL(Audiveris, homr)은 클라이언트에 번들하지 않는다. ThumbSet(라이선스 미표기)과 이를 사용한 사전학습 가중치는 쓰지 않는다.
- PIG는 비영리 범위에서만 사용하며, 상업화하게 되면 재검토한다.
- 테스트용 악보·음원은 자체 제작 또는 퍼블릭 도메인/허용 라이선스 자료만 사용한다.
