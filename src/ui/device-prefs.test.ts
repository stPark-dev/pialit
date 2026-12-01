// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyMotionPref, getHapticsEnabled, getMotionPref, setHapticsEnabled, setMotionPref } from './device-prefs';

describe('기기별 설정: 동작 줄이기·햅틱 (DESIGN.md §5.4.5, §8)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
  });
  it('기본값: 동작 줄이기는 시스템 설정 따름, 햅틱 켬', () => {
    expect(getMotionPref()).toBe('system');
    expect(getHapticsEnabled()).toBe(true);
  });
  it('동작 줄이기를 켜면 저장되고 html에 reduce-motion 클래스', () => {
    setMotionPref('reduce');
    expect(getMotionPref()).toBe('reduce');
    expect(document.documentElement.classList.contains('reduce-motion')).toBe(true);
    setMotionPref('system');
    expect(getMotionPref()).toBe('system');
    expect(document.documentElement.classList.contains('reduce-motion')).toBe(false);
  });
  it('저장된 값으로 다시 적용', () => {
    localStorage.setItem('pialit-motion', 'reduce');
    applyMotionPref(getMotionPref());
    expect(document.documentElement.classList.contains('reduce-motion')).toBe(true);
  });
  it('햅틱 끄기 저장', () => {
    setHapticsEnabled(false);
    expect(getHapticsEnabled()).toBe(false);
    setHapticsEnabled(true);
    expect(getHapticsEnabled()).toBe(true);
  });
  it('저장소 접근이 막혀도 기본값으로 동작', () => {
    const orig = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new Error('blocked'); };
    try {
      expect(getMotionPref()).toBe('system');
      expect(getHapticsEnabled()).toBe(true);
    } finally {
      Storage.prototype.getItem = orig;
    }
  });
});
