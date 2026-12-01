/** 모션 컴포넌트의 순수 로직 (테스트 가능하게 분리) */

/** 바텀시트를 놓았을 때 닫을지: 시트 높이의 30% 또는 120px 이상 내렸거나, 아래로 빠르게(>600px/s) 밀었을 때 */
export function sheetShouldDismiss({ offsetY, velocityY, height }: { offsetY: number; velocityY: number; height: number }): boolean {
  if (offsetY <= 0) return false;
  return offsetY >= Math.min(120, height * 0.3) || velocityY > 600;
}

const stack: (() => void)[] = [];

/** 열린 시트·다이얼로그를 등록. 반환 함수로 스스로 닫힐 때 빠진다 */
export function pushOverlay(close: () => void): () => void {
  stack.push(close);
  return () => {
    const i = stack.lastIndexOf(close);
    if (i >= 0) stack.splice(i, 1);
  };
}

export const hasOpenOverlay = () => stack.length > 0;

/** 가장 위 오버레이를 닫는다 (안드로이드 뒤로 가기). 닫은 게 있으면 true */
export function closeTopOverlay(): boolean {
  const close = stack.pop();
  if (!close) return false;
  close();
  return true;
}

/** 통계 숫자를 어디서부터 보간할지: 지난번에 보여 준 값(없으면 지금 값). 읽기만 한다 (렌더 중 호출 가능) */
export function readStat(key: string, value: number): number {
  try {
    const raw = localStorage.getItem(`pialit-stat-${key}`);
    const prev = raw === null ? NaN : Number(raw);
    return Number.isFinite(prev) ? prev : value;
  } catch {
    return value;
  }
}

/** 이번에 보여 준 값을 기억 (effect에서 호출) */
export function saveStat(key: string, value: number): void {
  try {
    localStorage.setItem(`pialit-stat-${key}`, String(value));
  } catch {
    /* 저장 불가 — 다음에도 보간 없이 */
  }
}

/** 기억한 통계 값을 모두 지운다 (전체 초기화·백업 복원 뒤) */
export function clearStats(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('pialit-stat-')) localStorage.removeItem(k);
  } catch {
    /* 저장소 접근 불가 */
  }
}
