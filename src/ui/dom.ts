/** 이벤트 대상이 텍스트 입력 계열인지 (단축키 무시용). Element가 아니면 false */
export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof Element)) return false;
  if (t.closest('textarea,select,[contenteditable="true"]')) return true;
  const input = t.closest('input');
  return !!input && input.type !== 'range' && input.type !== 'checkbox' && input.type !== 'radio';
}

export function isButtonTarget(t: EventTarget | null): boolean {
  return t instanceof Element && !!t.closest('button');
}
