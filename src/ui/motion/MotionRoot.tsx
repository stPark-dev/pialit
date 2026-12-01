/**
 * 앱 전체 모션 설정: 시스템 '동작 줄이기' 또는 앱 설정이 켜지면 Motion의 transform·layout 애니메이션을 끈다
 * (opacity 페이드만 남음, DESIGN.md §5.4.5).
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { LazyMotion, MotionConfig, useReducedMotion } from 'motion/react';

let featuresPromise: Promise<typeof import('./features').default> | null = null;
// 못 받으면 영원히 기다리는 약속을 돌려 LazyMotion 쪽 처리되지 않은 오류를 막는다 (화면은 정적으로 그대로 동작)
const loadFeatures = () =>
  (featuresPromise ??= import('./features').then(
    (r) => r.default,
    () => new Promise<never>(() => {}),
  ));

/** 애니메이션 기능 조각을 받았는지. 받기 전(또는 실패)에는 모든 모션 컴포넌트가 최종 모습으로 바로 그려진다 (리뷰 H1) */
const MotionReady = createContext(false);
export const useMotionReady = () => useContext(MotionReady);
import { getMotionPref, type MotionPref } from '../device-prefs';

function useMotionPref(): MotionPref {
  const [pref, setPref] = useState<MotionPref>(getMotionPref);
  useEffect(() => {
    const on = () => setPref(getMotionPref());
    window.addEventListener('pialit-motion', on);
    return () => window.removeEventListener('pialit-motion', on);
  }, []);
  return pref;
}

/** 시스템 설정 또는 앱 설정으로 모션을 줄여야 하는지 (숫자 보간·그래프 성장 등 JS 모션에서 사용) */
export function useReducedMotionPref(): boolean {
  const system = useReducedMotion();
  return useMotionPref() === 'reduce' || !!system;
}

export function MotionRoot({ children }: { children: ReactNode }) {
  const pref = useMotionPref();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    loadFeatures().then(
      () => {
        if (!alive) return;
        document.documentElement.dataset.motion = 'ready'; // 디버깅·E2E용 표시
        setReady(true);
      },
      () => undefined, // 못 받으면 정적 화면 그대로 (기능은 모두 동작)
    );
    return () => {
      alive = false;
    };
  }, []);
  // LazyMotion + m 컴포넌트: 애니메이션 기능(domMax)은 첫 화면 뒤 별도 조각으로 불러온다(그 전엔 정적으로 그려짐). strict — 실수로 motion.*을 쓰면 오류
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion={pref === 'reduce' ? 'always' : 'user'}>
        <MotionReady.Provider value={ready}>{children}</MotionReady.Provider>
      </MotionConfig>
    </LazyMotion>
  );
}
