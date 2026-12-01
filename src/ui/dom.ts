import { hasOpenOverlay } from './motion/logic';

/** 단축키를 무시할 대상인지: 텍스트 입력 계열이거나, 바텀시트·다이얼로그가 열려 있을 때. Element가 아니면 false */
export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof Element)) return false;
  if (hasOpenOverlay()) return true;
  if (t.closest('textarea,select,[contenteditable="true"]')) return true;
  const input = t.closest('input');
  return !!input && input.type !== 'range' && input.type !== 'checkbox' && input.type !== 'radio';
}

export function isButtonTarget(t: EventTarget | null): boolean {
  return t instanceof Element && !!t.closest('button');
}
