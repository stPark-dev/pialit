import { useEffect, useState } from 'react';

/** CSS 미디어 쿼리가 맞는지 (창 크기·방향이 바뀌면 다시 그림) */
export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** app.css의 short 변형과 같은 조건: 가로로 눕힌 휴대폰 */
export const SHORT_LANDSCAPE = '(orientation: landscape) and (max-height: 500px)';
