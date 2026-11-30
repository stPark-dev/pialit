/** 운지 편집 단축키 (DESIGN.md §4.1): 물리 키(e.code) 기준이라 한글 입력 상태에서도 동작 */
import type { Finger, Hand } from '../core/fingering/types';

export type EditorKeyAction =
  | { readonly type: 'finger'; readonly finger: Finger }
  | { readonly type: 'clear' }
  | { readonly type: 'hand'; readonly hand: Hand }
  | { readonly type: 'deselect' }
  | { readonly type: 'move'; readonly delta: 1 | -1 };

type KeyLike = Pick<KeyboardEvent, 'code' | 'repeat' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

export function editorKeyAction(e: KeyLike): EditorKeyAction | null {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null;
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)?.[1];
  if (digit === '0') return { type: 'clear' };
  if (digit && Number(digit) <= 5) return { type: 'finger', finger: Number(digit) as Finger };
  switch (e.code) {
    case 'KeyL': return { type: 'hand', hand: 'L' };
    case 'KeyR': return { type: 'hand', hand: 'R' };
    case 'Escape': return { type: 'deselect' };
    case 'Comma': return { type: 'move', delta: -1 };
    case 'Period': return { type: 'move', delta: 1 };
    default: return null;
  }
}
