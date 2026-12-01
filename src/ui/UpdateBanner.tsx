import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { Capacitor } from '@capacitor/core';
import { shouldRegisterServiceWorker } from './platform';

/** 새 버전이 준비되면 알리고, 사용자가 원할 때 새로고침 (사용 중에 몰래 바꾸지 않음) */
export function UpdateBanner() {
  const [update, setUpdate] = useState<((reload?: boolean) => Promise<void>) | null>(null);
  useEffect(() => {
    if (!shouldRegisterServiceWorker(navigator, Capacitor.isNativePlatform())) return;
    const fn = registerSW({ onNeedRefresh: () => setUpdate(() => fn) });
  }, []);
  if (!update) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-2 text-label" role="status">
      <span>새 버전이 준비되었습니다.</span>
      <button className="h-10 rounded-control bg-accent px-4 font-semibold text-on-accent" onClick={() => void update(true)}>새로고침</button>
    </div>
  );
}
