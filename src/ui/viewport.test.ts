// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { lockViewportScale } from './viewport';

describe('lockViewportScale (안드로이드 앱: 화면 배율 1로 고정)', () => {
  beforeEach(() => {
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">';
  });
  const content = () => document.querySelector('meta[name="viewport"]')!.getAttribute('content')!;
  it('최소·최대 배율 1과 확대 금지를 더하고 기존 값은 유지', () => {
    lockViewportScale();
    expect(content()).toBe('width=device-width, initial-scale=1, viewport-fit=cover, minimum-scale=1, maximum-scale=1, user-scalable=no');
  });
  it('이미 있던 배율·확대 값은 고정값으로 바꿈', () => {
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, maximum-scale=5, user-scalable=yes">';
    lockViewportScale();
    expect(content()).toBe('width=device-width, minimum-scale=1, maximum-scale=1, user-scalable=no');
  });
  it('viewport 메타가 없으면 아무것도 하지 않음', () => {
    document.head.innerHTML = '';
    expect(() => lockViewportScale()).not.toThrow();
  });
  it('두 번 불러도 중복되지 않음', () => {
    lockViewportScale();
    lockViewportScale();
    expect(content().match(/maximum-scale/g)).toHaveLength(1);
  });
});
