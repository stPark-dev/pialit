import { useRef, useState } from 'react';
import { useQuiz, useQuizSnapshot } from './quiz-context';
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
const card = 'rounded-card border border-line bg-surface p-5 shadow-card';
const btn = 'h-12 rounded-control border border-line px-5 text-body font-medium';

export function SettingsScreen({ backup, onDataChanged }: { backup: BackupService; onDataChanged: () => void }) {
  const quiz = useQuiz();
  const snap = useQuizSnapshot();
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
      <h1 className="text-screen font-semibold">설정</h1>
      <section className={card} aria-labelledby="set-display">
        <h2 id="set-display" className="text-title font-semibold">표시</h2>
        <fieldset className="mt-3">
          <legend className="text-label text-ink-muted">테마</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {THEMES.map((t) => (
              <label key={t.id} className="flex h-11 items-center gap-2 rounded-control border border-line px-3">
                <input type="radio" name="theme" className="h-5 w-5 accent-[var(--accent)]" checked={theme === t.id} onChange={() => (setTheme(t.id), setThemeMode(t.id))} />
                {t.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-4 flex flex-wrap items-center gap-3">
          <span className="text-label text-ink-muted">계이름 표기</span>
          <select className="h-11 rounded-control border border-line bg-surface px-2" value={snap.settings.naming} onChange={(e) => void quiz.updateSettings({ naming: e.target.value as NamingSystem })}>
            {NAMING.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
      </section>
      <section className={card} aria-labelledby="set-quiz">
        <h2 id="set-quiz" className="text-title font-semibold">퀴즈</h2>
        <label className="mt-3 flex h-11 items-center gap-2">
          <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={snap.settings.autoAdvance} onChange={(e) => void quiz.updateSettings({ autoAdvance: e.target.checked })} />
          정답 후 자동 진행 (끄면 "다음"을 눌러 넘어갑니다. 스크린리더 사용 시 권장)
        </label>
      </section>
      <section className={card} aria-labelledby="set-data">
        <h2 id="set-data" className="text-title font-semibold">데이터</h2>
        <p className="mt-1 text-label text-ink-muted">악보함의 원본 파일, 학습 기록, 레슨 진행, 설정은 이 기기에만 저장됩니다. 기기를 바꾸거나 정리하기 전에 백업해 두세요.</p>
        <div className="mt-3 flex flex-wrap gap-2">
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
              if (!window.confirm('현재 기기의 악보함·학습 기록·레슨 진행을 백업 내용으로 대체할까요? 이 작업은 되돌릴 수 없습니다.')) return;
              void run('백업 가져오기', async () => backup.importJson(await f.text()));
            }}
          />
          <button
            className={`${btn} text-err`}
            onClick={() => {
              if (window.confirm('악보함·학습 기록·레슨 진행·설정을 모두 지울까요? 이 작업은 되돌릴 수 없습니다.')) void run('전체 초기화', () => backup.resetAll());
            }}
          >
            전체 초기화
          </button>
        </div>
        <div className="min-h-6" aria-live="polite">
          {status && <p className={`mt-2 text-label ${status.ok ? 'text-ok' : 'text-err'}`}>{status.ok ? '✓' : '✕'} {status.text}</p>}
        </div>
      </section>
      <section className={card} aria-labelledby="set-about">
        <h2 id="set-about" className="text-title font-semibold">정보</h2>
        <p className="mt-1 text-label text-ink-muted">PIALIT — 소스 코드는 MIT 라이선스(브랜드 이름·로고 제외). 운지 번호는 자동 추천이며 정답이 아닙니다. MIDI 입력으로는 사용한 손가락을 채점하지 않습니다.</p>
      </section>
    </div>
  );
}
