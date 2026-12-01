# Design Tokens — 측정표

> 자동 생성 문서: `npx tsx tools/design/gen-tokens-doc.ts`. 원본 값은 `src/styles/app.css`, 기준은 [DESIGN.md §5.1](../DESIGN.md).
> 같은 요구사항을 `tests/design-tokens.test.ts`가 검사하므로, 기준 미달 값은 테스트를 통과할 수 없다.

기준: 텍스트·작은 손가락 번호 4.5:1 (WCAG AA), 필수 비텍스트 그래픽 3:1 (WCAG 1.4.11).

## 토큰

| 토큰 | Light | Dark |
|---|---|---|
| `--bg` | `#F2F4F6` | `#0B0E14` |
| `--surface` | `#FFFFFF` | `#161A22` |
| `--surface-2` | `#EAEDF1` | `#212631` |
| `--ink` | `#191F28` | `#F2F4F6` |
| `--ink-muted` | `#4E5968` | `#A3ADBC` |
| `--line` | `#E5E8EB` | `#2B313C` |
| `--accent` | `#1764F0` | `#5B9BFF` |
| `--on-accent` | `#FFFFFF` | `#0B0E14` |
| `--accent-weak` | `#E8F0FE` | `#15284A` |
| `--on-accent-weak` | `#1454D0` | `#7DB0FF` |
| `--hand-rh` | `#2F6FDB` | `#6FA3FF` |
| `--on-hand-rh` | `#FFFFFF` | `#0D1015` |
| `--hand-lh` | `#C96A14` | `#FFB066` |
| `--on-hand-lh` | `#141820` | `#0D1015` |
| `--hand-lh-ink` | `#A85A10` | `#FFB066` |
| `--ok` | `#2A7F4F` | `#5CC48A` |
| `--err` | `#BF3D35` | `#FF7A70` |
| `--review` | `#8A6A00` | `#E6C04A` |
| `--key-white` | `#FFFFFF` | `#E8E5DE` |
| `--key-label` | `#586170` | `#586170` |
| `--key-held` | `#1459CF` | `#1459CF` |
| `--score-paper` | `#FFFCF6` | `#FFFCF6` |
| `--score-ink` | `#16191F` | `#16191F` |
| `--score-accent` | `#1459CF` | `#1459CF` |
| `--score-review` | `#8A6A00` | `#8A6A00` |
| `--key-black` | `#141820` | `#141820` |
| `--on-key-held` | `#FFFFFF` | `#FFFFFF` |
| `--key-rh` | `#2F6FDB` | `#2F6FDB` |
| `--on-key-rh` | `#FFFFFF` | `#FFFFFF` |
| `--key-lh` | `#C96A14` | `#C96A14` |
| `--on-key-lh` | `#141820` | `#141820` |

## 조합별 대비

| 전경 / 배경 | 기준 | Light | Dark | 쓰이는 곳 |
|---|---|---|---|---|
| `ink` / `bg` | 4.5:1 | 15.02 | 17.52 | 본문 |
| `ink` / `surface` | 4.5:1 | 16.56 | 15.81 | 카드 본문 |
| `ink` / `surface-2` | 4.5:1 | 14.10 | 13.74 | 컨트롤 바 텍스트 |
| `ink-muted` / `bg` | 4.5:1 | 6.45 | 8.52 | 상태 줄 |
| `ink-muted` / `surface` | 4.5:1 | 7.11 | 7.69 | 카드 보조 텍스트 |
| `ink-muted` / `surface-2` | 4.5:1 | 6.06 | 6.68 | 시간 표시 |
| `on-accent` / `accent` | 4.5:1 | 5.10 | 6.97 | 주요 버튼·선택된 보기 |
| `on-accent` / `err` | 4.5:1 | 5.34 | 7.61 | 삭제·초기화 확인 버튼 |
| `on-accent-weak` / `accent-weak` | 4.5:1 | 5.71 | 6.64 | 보조 버튼(옅은 파랑 바탕) 텍스트 |
| `accent` / `surface` | 4.5:1 | 5.10 | 6.29 | 파란 링크·강조 텍스트 |
| `err` / `bg` | 4.5:1 | 4.84 | 7.61 | 오류 메시지 |
| `err` / `surface-2` | 4.5:1 | 4.55 | 5.97 | 보조 버튼의 빨간 글자(초기화·다시 시도) |
| `ok` / `surface` | 4.5:1 | 4.94 | 8.06 | 정답 텍스트 |
| `review` / `bg` | 4.5:1 | 4.60 | 11.04 | 상태 줄 검토 필요 |
| `review` / `surface` | 4.5:1 | 5.07 | 9.96 | 롤 검토 배지(surface 바탕) |
| `hand-lh-ink` / `surface` | 4.5:1 | 5.08 | 9.67 | 왼손 텍스트 |
| `on-hand-rh` / `hand-rh` | 4.5:1 | 4.75 | 7.58 | 롤 오른손 노트 손가락 번호 |
| `on-hand-lh` / `hand-lh` | 4.5:1 | 4.70 | 10.57 | 롤 왼손 노트 손가락 번호 |
| `on-hand-rh` / `hand-rh` | 4.5:1 | 4.75 | 7.58 | 손 토글 버튼 텍스트 |
| `score-ink` / `score-paper` | 4.5:1 | 17.19 | 17.19 | 악보 기호·손가락 번호 |
| `score-review` / `score-paper` | 4.5:1 | 4.95 | 4.95 | 악보 검토 필요 번호 |
| `on-key-rh` / `key-rh` | 4.5:1 | 4.75 | 4.75 | 건반 위 오른손 손가락 번호 |
| `on-key-lh` / `key-lh` | 4.5:1 | 4.70 | 4.70 | 건반 위 왼손 손가락 번호 |
| `key-label` / `key-white` | 4.5:1 | 6.25 | 4.97 | 건반 C 표기 |
| `hand-rh` / `surface` | 3:1 | 4.75 | 6.94 | 롤 오른손 노트 |
| `hand-lh` / `surface` | 3:1 | 3.78 | 9.67 | 롤 왼손 노트 |
| `accent` / `surface` | 3:1 | 5.10 | 6.29 | 포커스·즐겨찾기·슬라이더 |
| `accent` / `bg` | 3:1 | 4.63 | 6.97 | 포커스 링 |
| `score-accent` / `score-paper` | 3:1 | 6.10 | 6.10 | 악보 현재 음 강조·커서 |
| `key-rh` / `key-white` | 3:1 | 4.75 | 3.78 | 건반 오른손 강조 |
| `key-lh` / `key-white` | 3:1 | 3.78 | 3.01 | 건반 왼손 강조 |
| `key-black` / `key-white` | 3:1 | 17.78 | 14.13 | 검은/흰 건반 구분 |
| `key-held` / `key-white` | 3:1 | 6.25 | 4.97 | 누른 흰 건반 |
| `on-key-held` / `key-held` | 4.5:1 | 6.25 | 6.25 | 강조 건반 위 라벨·운지 번호 |

## 모션 토큰 (DESIGN.md §5.4.1)

원본: `src/ui/motion/tokens.ts` (CSS 변수와 같은 값인지 `src/ui/motion/tokens.test.ts`가 검사).

| 토큰 | 값 |
|---|---|
| `--motion-instant` | 0ms |
| `--motion-fast` | 100ms |
| `--motion-quick` | 150ms |
| `--motion-normal` | 220ms |
| `--motion-smooth` | 300ms |
| `--motion-slow` | 450ms |
| `--motion-achievement` | 600ms |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` |
| `--ease-enter` | `cubic-bezier(0, 0, 0.2, 1)` |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` |
| `--press-scale` | 0.97 |

| Spring | stiffness | damping | mass | 감쇠비 |
|---|---|---|---|---|
| `snappy` | 500 | 35 | 0.7 | 0.94 |
| `smooth` | 320 | 32 | 1 | 0.89 |
| `gentle` | 180 | 26 | 1 | 0.97 |

## 브랜드 값에서 바꾼 것

| 토큰 | DESIGN.md 초안 | 적용 값 | 이유 |
|---|---|---|---|
| `--err` (Light) | `#C8433A` | `#BF3D35` | 새 배경 `#F7F5F0` 위에서 4.46:1로 기준 미달 → 4.90:1 |

## 추가한 토큰 (DESIGN.md §5.1 보완)

- `--score-accent`, `--score-review`: 다크 모드에서도 악보는 밝은 종이(`--score-paper`)를 유지하므로, 악보 위 강조·검토 표시는 테마와 무관하게 라이트 값 사용.
- `--key-white`, `--key-black`, `--key-rh`, `--key-lh`, `--on-key-rh`, `--on-key-lh`, `--key-label`, `--key-held`: 가상 건반은 실제 건반처럼 흰 건반은 밝게, 검은 건반은 어둡게 유지 (이전에는 다크 모드에서 검은 건반이 `--ink`(아이보리)로 반전되던 문제).

## 측정하지 않은 것 (수동 확인)

- `--line`(구분선): 장식용으로 보고 대비 기준을 적용하지 않음. 흰 건반 경계는 검은 건반 배치로도 구분됨.
- 반투명 표현(롤 노트의 `R`/`L` 미세 레이블 70% 불투명도, 왼손 사선 패턴, 비활성 손 30% 흐림): 보조 정보로, 손 구분은 색 + 패턴 + 레이블의 중복 인코딩으로 전달.
- OSMD 커서(악보 위 `--score-accent` 35% 불투명도) 위의 악보 기호 가독성.
