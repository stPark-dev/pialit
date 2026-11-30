/** 백그라운드 탭에서도 덜 스로틀되는 Worker 타이머 (ARCHITECTURE.md §5.1) */
let id: ReturnType<typeof setInterval> | null = null;
self.onmessage = (e: MessageEvent<{ cmd: 'start' | 'stop'; intervalMs?: number }>) => {
  if (id) clearInterval(id);
  id = null;
  if (e.data.cmd === 'start') id = setInterval(() => self.postMessage('tick'), e.data.intervalMs ?? 25);
};
