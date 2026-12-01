import { useEffect, useState } from 'react';
import { m } from 'motion/react';
import { ConfirmSheet } from './motion/BottomSheet';
import { bezier, cssDuration } from './motion/tokens';
import { useMotionReady } from './motion/MotionRoot';
import { IconClose, IconNext, IconPrev } from './icons';
import { useSession } from './session-context';
import { editorKeyAction } from './fingering-keys';
import { isTypingTarget } from './dom';
import { measureAt } from '../core/model/measures';
import { FINGERS, type Finger } from '../core/fingering/types';
import type { SessionSnapshot } from '../app/practice-session';

const btn = 'seg';

/** 운지 편집 (LIB-08·09, FNG-05·07·08): 선택한 음의 번호 고정·해제, 손 바꾸기, 다른 선택지와 이유, 마디 다시 계산 */
export function FingeringPanel({ snap, naming }: { snap: SessionSnapshot; naming: (midi: number) => string }) {
  const session = useSession();
  const id = snap.selectedId;
  const note = id ? snap.song?.notes.find((n) => n.id === id) : undefined;

  // 단축키: ,/. 이전·다음 음(선택이 없으면 첫 음 — 키보드만으로 편집 시작, 리뷰 M6)
  // 음을 선택했을 때만: 1~5 고정, 0 해제, L/R 손, Esc 닫기
  const hasSong = !!snap.song;
  const [confirmReset, setConfirmReset] = useState(false);
  const ready = useMotionReady();
  useEffect(() => {
    if (!hasSong) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const a = editorKeyAction(e);
      if (!a) return;
      if (a.type === 'move') {
        e.preventDefault();
        return session.selectAdjacent(a.delta);
      }
      if (!id) return;
      e.preventDefault();
      if (a.type === 'finger') session.setFinger(id, a.finger);
      else if (a.type === 'clear') session.clearFinger(id);
      else if (a.type === 'hand') session.setHand([id], a.hand);
      else session.select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id, hasSong, session]);

  if (!id || !note || !snap.song) return null;
  const f = snap.fingering;
  const locked = snap.edits?.fingering[id];
  const finger = locked ?? f?.fingers[id]; // 다시 계산 중에도 고정값 (리뷰 M7)
  const source = locked ? '내 수정' : f?.fromScore.includes(id) ? '악보 원본' : finger ? '추천' : '번호 없음';
  const review = !!f && (f.needsReview.includes(id) || f.infeasible.includes(id));
  const unsupported = !!f?.unsupported.includes(id);
  const alternatives = locked ? [] : (f?.alternatives[id] ?? []);
  const measure = measureAt(snap.song.measures, note.beat);
  const editedCount = Object.keys(snap.edits?.fingering ?? {}).length + Object.keys(snap.edits?.hand ?? {}).length;

  return (
    <m.section
      initial={ready ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: cssDuration('quick'), ease: bezier('enter') }}
      className="max-h-[34dvh] shrink-0 overflow-y-auto overscroll-contain rounded-t-card bg-surface px-3 py-3 shadow-bar sm:px-4" aria-label="손가락 번호 고치기" data-testid="fingering-panel">
      <div className="flex flex-wrap items-center gap-2">
        <button className={btn} onClick={() => session.selectAdjacent(-1)} aria-label="이전 음 (,)"><IconPrev size={20} /></button>
        {/* 두 줄로 나눠 정리: 음·번호(굵게) / 손·마디·출처(작게) — 한 문장이 꺾이지 않게 */}
        <div className="min-w-0 flex-1" data-testid="edit-selected">
          <div aria-live="polite">
            <p className="text-body" data-oneline>
              <strong>{naming(note.midi)}</strong> · {finger ? <strong>{finger}번</strong> : '—'}
              {review && !locked && (
                <span className="ml-1.5 text-label font-semibold text-review">
                  <span aria-hidden="true">?</span> 확인 필요
                </span>
              )}
            </p>
            <p className="text-caption text-ink-muted" data-oneline>
              {note.hand === 'R' ? '오른손' : '왼손'} · {measure + 1}마디 ·{' '}
              {/* 다시 계산 중에는 출처 자리에 짧게 (스크린리더가 줄 전체를 다시 읽지 않게 숨김) */}
              {snap.fingeringState === 'computing' ? <span aria-hidden="true">계산 중…</span> : source}
            </p>
            {unsupported && <p className="sr-only">한 손 6음 이상이 동시에 시작해 자동 추천 없음</p>}
          </div>
        </div>
        <button className={btn} onClick={() => session.selectAdjacent(1)} aria-label="다음 음 (.)"><IconNext size={20} /></button>
        <button className={btn} onClick={() => session.select(null)} aria-label="닫기 (Esc)"><IconClose size={20} /></button>
      </div>

      {unsupported && <p className="mt-1 text-label text-ink-muted" aria-hidden="true">한 손 6음 이상이 동시에 시작해 자동 추천 없음</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="group" aria-label="손가락 번호 고정 (1~5)">
          {FINGERS.map((n: Finger) => (
            <button key={n} className={btn} aria-pressed={locked === n} onClick={() => session.setFinger(id, n)} data-testid={`edit-finger-${n}`}>
              {n}
            </button>
          ))}
          <button className={btn} disabled={!locked} onClick={() => session.clearFinger(id)} title="고정 해제 (0)" data-testid="edit-clear">
            해제
          </button>
        </div>
        <div className="flex gap-1" role="group" aria-label="손 (L/R)">
          <button className={btn} aria-pressed={note.hand === 'L'} onClick={() => session.setHand([id], 'L')} data-testid="edit-hand-L">왼손 L</button>
          <button className={btn} aria-pressed={note.hand === 'R'} onClick={() => session.setHand([id], 'R')} data-testid="edit-hand-R">오른손 R</button>
        </div>
      </div>

      {alternatives.length > 0 && (
        <ul className="mt-2 space-y-1 text-label" aria-label="다른 선택지" data-testid="edit-alternatives">
          {alternatives.map((a) => (
            <li key={a.finger} className="flex flex-wrap items-center gap-2">
              <button className={btn} onClick={() => session.setFinger(id, a.finger)}>{a.finger}번으로</button>
              <span className="text-ink-muted">{a.reasons.join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          className={btn}
          onClick={(e) => {
            e.currentTarget.blur(); // Space(재생)가 이 버튼을 다시 누르지 않게 (리뷰 M5)
            session.recomputeMeasure(measure);
          }}
          data-testid="edit-recompute-measure"
        >
          {measure + 1}마디 다시 계산
        </button>
        <button
          className={btn}
          disabled={editedCount === 0}
          onClick={(e) => {
            e.currentTarget.blur();
            setConfirmReset(true);
          }}
          data-testid="edit-reset"
        >
          내 수정 모두 되돌리기{editedCount ? ` (${editedCount})` : ''}
        </button>
        <Legend />
      </div>
      <ConfirmSheet
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        destructive
        testId="edit-reset-confirm"
        title="내 수정을 모두 되돌릴까요?"
        description={`이 곡에서 고친 번호·손 ${editedCount}개를 지우고 추천 운지로 돌아갑니다.`}
        confirmLabel="되돌리기"
        onConfirm={() => session.resetEdits()}
      />
    </m.section>
  );
}

/** 번호 모양 범례: 악보·롤과 같은 표기 */
function Legend() {
  return (
    <p className="ml-auto flex flex-wrap items-center gap-3 text-caption text-ink-muted" aria-label="번호 표기">
      <span><b className="font-bold text-ink">3</b> 악보 원본</span>
      <span><span className="font-medium text-ink">3</span> 추천</span>
      <span><b className="font-bold text-accent underline">3</b> 내 수정</span>
      <span><span className="text-review underline decoration-dashed">3?</span> 확인 필요</span>
    </p>
  );
}
