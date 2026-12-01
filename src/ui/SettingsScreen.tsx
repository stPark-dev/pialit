import { useRef, useState } from 'react';
import { useQuiz, useQuizSnapshot } from './quiz-context';
import { IconCheck, IconChevronRight, PialitMark } from './icons';
import { Segmented } from './motion/Segmented';
import { BottomSheet, ConfirmSheet } from './motion/BottomSheet';
import { getHapticsEnabled, getLatencyResult, getMotionPref, setHapticsEnabled, setMotionPref } from './device-prefs';
import { LatencyTest } from './LatencyTest';
import { haptic } from './haptics';
import { clearStats } from './motion/logic';
import { Capacitor } from '@capacitor/core';

/** 진동을 낼 수 없는 환경(데스크톱 브라우저 등)에서는 햅틱 설정을 보이지 않는다 */
const hapticsSupported = Capacitor.isNativePlatform() || (typeof navigator !== 'undefined' && 'vibrate' in navigator);
import { getThemeMode, setThemeMode, type ThemeMode } from './theme-mode';
import type { NamingSystem } from '../core/quiz/staff';
import type { BackupService } from '../app/backup-service';
import { MAX_BACKUP_BYTES } from '../core/backup/backup';

const THEMES: { id: ThemeMode; label: string }[] = [
  { id: 'system', label: '시스템 설정 따름' },
  { id: 'light', label: '라이트' },
  { id: 'dark', label: '다크' },
];
const NAMING: { id: NamingSystem; label: string }[] = [
  { id: 'solfege', label: '도레미 (고정도)' },
  { id: 'letter', label: 'C D E (영문)' },
  { id: 'german', label: 'C D E · H (독일식)' },
];
const card = 'card p-6';
const btn = 'btn btn-ghost';

export function SettingsScreen({ backup, onDataChanged }: { backup: BackupService; onDataChanged: () => void }) {
  const quiz = useQuiz();
  const snap = useQuizSnapshot();
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [namingOpen, setNamingOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | 'reset' | { file: File }>(null);
  const [reduceMotion, setReduceMotion] = useState(() => getMotionPref() === 'reduce');
  const [haptics, setHaptics] = useState(getHapticsEnabled);
  const [latencyOpen, setLatencyOpen] = useState(false);
  const [latency, setLatency] = useState(() => {
    const r = getLatencyResult();
    return r ? { ms: r.ms, path: r.path ?? 'web' } : null;
  });

  const run = async (what: string, fn: () => Promise<void>) => {
    try {
      await fn();
      setStatus({ ok: true, text: `${what} 완료` });
      onDataChanged();
    } catch (e) {
      setStatus({ ok: false, text: `${what} 실패: ${e instanceof Error ? e.message : String(e)}` });
    }
  };

  const exportBackup = () =>
    run('백업 내보내기', async () => {
      const text = await backup.exportJson();
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `pialit-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 pb-8 sm:px-6">
      <h1 className="px-1 pt-6 pb-2 text-screen font-bold">설정</h1>
      <section className={card} aria-labelledby="set-display">
        <h2 id="set-display" className="section-title">표시</h2>
        <fieldset className="mt-3">
          <legend className="text-label font-medium text-ink-muted">테마</legend>
          <Segmented
            className="mt-2"
            name="theme"
            ariaLabel="테마"
            options={THEMES}
            value={theme}
            onChange={(t) => (setTheme(t), setThemeMode(t))}
          />
        </fieldset>
        {/* 선택은 바텀시트 (DESIGN.md §1.1: 간단한 선택은 시트로 점진 공개) */}
        <button type="button" className="mt-4 -mx-2 flex w-[calc(100%+16px)] items-center gap-3 rounded-control px-2 py-2.5 text-left transition-colors focus-visible:outline-offset-[-2px] active:bg-surface-2" onClick={() => setNamingOpen(true)} aria-haspopup="dialog" data-testid="naming-open">
          <span className="flex-1 text-body font-medium">계이름 표기</span>
          <span className="text-body font-semibold text-accent">{NAMING.find((n) => n.id === snap.settings.naming)?.label}</span>
          <IconChevronRight size={20} className="text-ink-muted" />
        </button>
        <label className="mt-2 flex items-center justify-between gap-4">
          <span>
            <span className="block text-body font-medium">동작 줄이기</span>
            <span className="block text-label text-ink-muted" data-oneline>화면 전환과 움직임을 줄여요</span>
            <span className="block text-label text-ink-muted" data-oneline>기기 설정이 켜져 있으면 함께 따라요</span>
          </span>
          <input type="checkbox" className="switch" checked={reduceMotion} onChange={(e) => (setReduceMotion(e.target.checked), setMotionPref(e.target.checked ? 'reduce' : 'system'))} />
        </label>
        {hapticsSupported && (
        <label className="mt-4 flex items-center justify-between gap-4">
          <span>
            <span className="block text-body font-medium">햅틱</span>
            <span className="block text-label text-ink-muted" data-oneline>선택·정답·완료 때 가볍게 진동</span>
            <span className="block text-label text-ink-muted" data-oneline>건반 연주에는 쓰지 않아요</span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={haptics}
            onChange={(e) => {
              setHaptics(e.target.checked);
              setHapticsEnabled(e.target.checked);
              if (e.target.checked) void haptic('selection');
            }}
          />
        </label>
        )}
      </section>
      <section className={card} aria-labelledby="set-sound">
        <h2 id="set-sound" className="section-title">소리</h2>
        <button type="button" className="mt-3 -mx-2 flex w-[calc(100%+16px)] items-center gap-3 rounded-control px-2 py-2.5 text-left transition-colors focus-visible:outline-offset-[-2px] active:bg-surface-2" onClick={() => setLatencyOpen(true)} aria-haspopup="dialog" data-testid="latency-open">
          <span className="flex-1">
            <span className="block text-body font-medium">소리 지연 측정</span>
            <span className="block text-label text-ink-muted" data-oneline>건반을 누르고 소리가 나기까지</span>
          </span>
          <span className="text-body font-semibold text-accent">{latency === null ? '재기' : `${latency.ms}ms${latency.path === 'native' ? ' (네이티브)' : ''}`}</span>
          <IconChevronRight size={20} className="text-ink-muted" />
        </button>
      </section>
      <section className={card} aria-labelledby="set-quiz">
        <h2 id="set-quiz" className="section-title">퀴즈</h2>
        <label className="mt-3 flex items-center justify-between gap-4">
          <span>
            <span className="block text-body font-medium">정답 후 자동 진행</span>
            <span className="block text-label text-ink-muted" data-oneline>끄면 "다음"을 눌러 넘어가요</span>
            <span className="block text-label text-ink-muted" data-oneline>스크린리더를 쓰면 꺼 두세요</span>
          </span>
          <input type="checkbox" className="switch" checked={snap.settings.autoAdvance} onChange={(e) => void quiz.updateSettings({ autoAdvance: e.target.checked })} />
        </label>
      </section>
      <section className={card} aria-labelledby="set-data">
        <h2 id="set-data" className="section-title">데이터</h2>
        <p className="mt-1 text-label text-ink-muted" data-oneline>모든 데이터는 이 기기에만 저장돼요</p>
        <p className="text-label text-ink-muted" data-oneline>기기 변경·데이터 삭제 전에 백업하세요</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button className={btn} onClick={() => void exportBackup()} data-testid="backup-export">백업 내보내기</button>
          <button className={btn} onClick={() => fileRef.current?.click()}>백업 가져오기</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="backup-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              if (f.size > MAX_BACKUP_BYTES) {
                setStatus({ ok: false, text: `백업 파일이 너무 큽니다 (최대 ${MAX_BACKUP_BYTES / 1024 / 1024}MB)` });
                return;
              }
              setConfirm({ file: f });
            }}
          />
          <button
            className="btn btn-plain col-span-2 text-err"
            onClick={() => setConfirm('reset')}
          >
            전체 초기화
          </button>
        </div>
        <div className="min-h-6" aria-live="polite">
          {status && <p className={`mt-2 text-label ${status.ok ? 'text-ok' : 'text-err'}`}>{status.ok ? '✓' : '✕'} {status.text}</p>}
        </div>
      </section>
      <section className={card} aria-labelledby="set-about">
        <div className="flex items-center gap-2">
          <PialitMark size={22} className="text-ink" />
          <h2 id="set-about" className="section-title">정보</h2>
        </div>
        <ul className="mt-2 flex flex-col gap-1 text-label text-ink-muted">
          <li data-oneline>운지 번호는 자동 추천이에요 (정답 아님)</li>
          <li data-oneline>MIDI로는 누른 손가락을 채점하지 않아요</li>
          <li data-oneline>소스 코드 MIT · PIALIT 이름·로고 제외</li>
        </ul>
      </section>
      <BottomSheet open={namingOpen} onClose={() => setNamingOpen(false)} title="계이름 표기" description="퀴즈·레슨·건반에 쓰는 음 이름" testId="naming-sheet">
        {/* 네이티브 라디오: 방향키로 선택(값 즉시 반영), 누르거나 Enter면 닫힘 (리뷰 M3) */}
        <div className="flex flex-col pb-2" role="radiogroup" aria-label="계이름 표기">
          {NAMING.map((n) => {
            const on = snap.settings.naming === n.id;
            return (
              <label key={n.id} className="relative flex h-14 cursor-pointer items-center gap-3 rounded-control px-3 text-body font-medium transition-colors active:bg-surface-2 has-[:checked]:font-bold has-[:checked]:text-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
                <input
                  type="radio"
                  name="naming"
                  className="absolute inset-0 z-10 cursor-pointer opacity-0"
                  checked={on}
                  {...(on ? { 'data-autofocus': true } : {})}
                  onChange={() => {
                    void haptic('selection');
                    void quiz.updateSettings({ naming: n.id });
                  }}
                  onClick={(e) => e.detail > 0 && setNamingOpen(false)}
                  onKeyDown={(e) => e.key === 'Enter' && setNamingOpen(false)}
                />
                <span className="flex-1">{n.label}</span>
                {on && <IconCheck size={22} />}
              </label>
            );
          })}
        </div>
      </BottomSheet>
      <BottomSheet open={latencyOpen} onClose={() => setLatencyOpen(false)} title="소리 지연 측정" testId="latency-sheet">
        <LatencyTest onSaved={(ms, path) => setLatency({ ms, path })} />
      </BottomSheet>
      <ConfirmSheet
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        destructive
        testId="settings-confirm"
        title={confirm === 'reset' ? '모든 데이터를 지울까요?' : '백업으로 바꿀까요?'}
        description={confirm === 'reset' ? '악보함·학습 기록·레슨 진행·설정을 모두 지웁니다. 되돌릴 수 없습니다.' : '현재 기기의 악보함·학습 기록·레슨 진행을 백업 내용으로 대체합니다. 되돌릴 수 없습니다.'}
        confirmLabel={confirm === 'reset' ? '전체 초기화' : '가져오기'}
        onConfirm={() => {
          const c = confirm;
          if (c === 'reset') void run('전체 초기화', async () => (await backup.resetAll(), clearStats()));
          else if (c) void run('백업 가져오기', async () => (await backup.importJson(await c.file.text()), clearStats()));
        }}
      />
    </div>
  );
}
