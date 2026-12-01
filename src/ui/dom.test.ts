// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { isTypingTarget } from './dom';
import { closeTopOverlay, pushOverlay } from './motion/logic';

describe('isTypingTarget (단축키를 무시할 대상)', () => {
  afterEach(() => {
    while (closeTopOverlay());
    document.body.innerHTML = '';
  });
  it('텍스트 입력·select는 무시, 버튼·체크박스는 단축키 허용', () => {
    document.body.innerHTML = '<input id="t" type="text"><select id="s"></select><button id="b"></button><input id="c" type="checkbox">';
    expect(isTypingTarget(document.getElementById('t'))).toBe(true);
    expect(isTypingTarget(document.getElementById('s'))).toBe(true);
    expect(isTypingTarget(document.getElementById('b'))).toBe(false);
    expect(isTypingTarget(document.getElementById('c'))).toBe(false);
  });
  it('바텀시트·다이얼로그가 열려 있으면 연습 단축키(Space·숫자 등)를 무시', () => {
    document.body.innerHTML = '<button id="b"></button>';
    const pop = pushOverlay(() => {});
    expect(isTypingTarget(document.getElementById('b'))).toBe(true);
    pop();
    expect(isTypingTarget(document.getElementById('b'))).toBe(false);
  });
});
