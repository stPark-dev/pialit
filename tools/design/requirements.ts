/** 실제 화면에서 함께 쓰이는 색 조합과 최소 대비 — 테스트(tests/design-tokens.test.ts)와 측정표(design/tokens.md)가 공유 */
export type Req = [fg: string, bg: string, min: number, why: string];
/** 실제 화면에서 함께 쓰이는 조합 (코드 위치 기준) */
export const REQS: Req[] = [
  // 텍스트 4.5:1
  ['ink', 'bg', 4.5, '본문'], ['ink', 'surface', 4.5, '카드 본문'], ['ink', 'surface-2', 4.5, '컨트롤 바 텍스트'],
  ['ink-muted', 'bg', 4.5, '상태 줄'], ['ink-muted', 'surface', 4.5, '카드 보조 텍스트'], ['ink-muted', 'surface-2', 4.5, '시간 표시'],
  ['on-accent', 'accent', 4.5, '주요 버튼·선택된 보기'], ['on-accent', 'err', 4.5, '삭제·초기화 확인 버튼'],
  ['on-accent-weak', 'accent-weak', 4.5, '보조 버튼(옅은 파랑 바탕) 텍스트'], ['accent', 'surface', 4.5, '파란 링크·강조 텍스트'],
  ['err', 'bg', 4.5, '오류 메시지'], ['err', 'surface-2', 4.5, '보조 버튼의 빨간 글자(초기화·다시 시도)'], ['ok', 'surface', 4.5, '정답 텍스트'], ['review', 'bg', 4.5, '상태 줄 검토 필요'],
  ['review', 'surface', 4.5, '롤 검토 배지(surface 바탕)'], ['hand-lh-ink', 'surface', 4.5, '왼손 텍스트'],
  ['on-hand-rh', 'hand-rh', 4.5, '롤 오른손 노트 손가락 번호'], ['on-hand-lh', 'hand-lh', 4.5, '롤 왼손 노트 손가락 번호'],
  ['on-hand-rh', 'hand-rh', 4.5, '손 토글 버튼 텍스트'],
  ['score-ink', 'score-paper', 4.5, '악보 기호·손가락 번호'], ['score-review', 'score-paper', 4.5, '악보 검토 필요 번호'],
  ['on-key-rh', 'key-rh', 4.5, '건반 위 오른손 손가락 번호'], ['on-key-lh', 'key-lh', 4.5, '건반 위 왼손 손가락 번호'],
  ['key-label', 'key-white', 4.5, '건반 C 표기'],
  // 비텍스트 3:1
  ['hand-rh', 'surface', 3, '롤 오른손 노트'], ['hand-lh', 'surface', 3, '롤 왼손 노트'],
  ['accent', 'surface', 3, '포커스·즐겨찾기·슬라이더'], ['accent', 'bg', 3, '포커스 링'],
  ['score-accent', 'score-paper', 3, '악보 현재 음 강조·커서'],
  ['key-rh', 'key-white', 3, '건반 오른손 강조'], ['key-lh', 'key-white', 3, '건반 왼손 강조'],
  ['key-black', 'key-white', 3, '검은/흰 건반 구분'], ['key-held', 'key-white', 3, '누른 흰 건반'],
  ['on-key-held', 'key-held', 4.5, '강조 건반 위 라벨·운지 번호'],
];

