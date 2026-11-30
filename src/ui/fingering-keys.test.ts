import { describe, expect, it } from 'vitest';
import { editorKeyAction } from './fingering-keys';

const k = (code: string, extra: Partial<KeyboardEvent> = {}) => ({ code, key: '', repeat: false, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...extra });

describe('editorKeyAction (LIB-08, DESIGN §4.1)', () => {
  it('숫자 1~5 (상단·숫자패드) = 번호 고정, 0 = 해제', () => {
    expect(editorKeyAction(k('Digit3'))).toEqual({ type: 'finger', finger: 3 });
    expect(editorKeyAction(k('Numpad5'))).toEqual({ type: 'finger', finger: 5 });
    expect(editorKeyAction(k('Digit0'))).toEqual({ type: 'clear' });
    expect(editorKeyAction(k('Numpad0'))).toEqual({ type: 'clear' });
    expect(editorKeyAction(k('Digit6'))).toBeNull();
  });
  it('L/R = 손 (물리 키 기준: 한글 입력 상태에서도), Esc = 선택 해제, ,/. = 이전·다음 음', () => {
    expect(editorKeyAction(k('KeyL'))).toEqual({ type: 'hand', hand: 'L' });
    expect(editorKeyAction(k('KeyR'))).toEqual({ type: 'hand', hand: 'R' });
    expect(editorKeyAction(k('Escape'))).toEqual({ type: 'deselect' });
    expect(editorKeyAction(k('Comma'))).toEqual({ type: 'move', delta: -1 });
    expect(editorKeyAction(k('Period'))).toEqual({ type: 'move', delta: 1 });
  });
  it('보조키·반복 입력은 무시 (Shift+F 운지 표시 등 다른 단축키와 충돌 없음)', () => {
    expect(editorKeyAction(k('Digit1', { ctrlKey: true }))).toBeNull();
    expect(editorKeyAction(k('Digit1', { repeat: true }))).toBeNull();
    expect(editorKeyAction(k('KeyL', { shiftKey: true }))).toBeNull();
    expect(editorKeyAction(k('KeyA'))).toBeNull();
  });
});
