import { useState } from 'react';
import { useQuiz } from './quiz-context';

type Level = 'new' | 'some' | 'practicing';
const LEVELS: { id: Level; label: string; desc: string }[] = [
  { id: 'new', label: '악보를 처음 봐요', desc: '오선과 음자리표부터 차근차근' },
  { id: 'some', label: '조금 읽을 수 있어요', desc: '퀴즈로 실력을 확인하고 약한 음을 복습' },
  { id: 'practicing', label: '곡을 연습하고 있어요', desc: '내 악보를 가져와 운지 추천과 함께 연습' },
];

/** 첫 실행 안내 (3단계, 언제든 건너뛰기 가능) */
export function Onboarding({ go }: { go: (to: 'learn' | 'quiz' | 'library', lessonId?: string) => void }) {
  const quiz = useQuiz();
  const [step, setStep] = useState(0);
  const [level, setLevel] = useState<Level | null>(null);
  const finish = async (to?: 'learn' | 'quiz' | 'library') => {
    await quiz.updateSettings({ onboarded: true, level });
    if (to) go(to, to === 'learn' ? 'reading-1' : undefined);
  };
  const card = 'rounded-card border border-line bg-surface p-5 shadow-card';
  return (
    <section className={`${card} flex flex-col gap-4`} aria-labelledby="onb-title" data-testid="onboarding">
      <div className="flex items-center justify-between">
        <p className="tabular text-label text-ink-muted">{step + 1} / 3</p>
        <button className="h-11 rounded-control px-3 text-label text-ink-muted hover:bg-surface-2" onClick={() => void finish()}>건너뛰기</button>
      </div>
      {step === 0 && (
        <>
          <h2 id="onb-title" className="text-title font-semibold">피아노 경험이 어느 정도인가요?</h2>
          <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby="onb-title">
            {LEVELS.map((l) => (
              <button key={l.id} role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)} className="rounded-control border border-line p-3 text-left aria-checked:border-accent aria-checked:bg-surface-2">
                <span className="block text-body font-semibold">{level === l.id ? '● ' : ''}{l.label}</span>
                <span className="block text-label text-ink-muted">{l.desc}</span>
              </button>
            ))}
          </div>
          <button className="h-12 self-end rounded-control bg-accent px-6 font-semibold text-on-accent disabled:opacity-40" disabled={!level} onClick={() => setStep(1)}>다음</button>
        </>
      )}
      {step === 1 && (
        <>
          <h2 id="onb-title" className="text-title font-semibold">연습 방법</h2>
          <p className="text-body">화면 건반(터치·마우스)과 PC 키보드(A~K 키 = 가운데 도부터 한 옥타브, W·E·T·Y·U = 검은 건반)로 연습합니다.</p>
          <p className="text-label text-ink-muted">디지털 피아노(USB·블루투스 MIDI) 연결은 아직 준비 중입니다. 운지 번호는 자동 추천이며, MIDI로는 어떤 손가락을 썼는지 알 수 없어 채점하지 않습니다.</p>
          <button className="h-12 self-end rounded-control bg-accent px-6 font-semibold text-on-accent" onClick={() => setStep(2)}>다음</button>
        </>
      )}
      {step === 2 && (
        <>
          <h2 id="onb-title" className="text-title font-semibold">이렇게 시작해 보세요</h2>
          {level === 'new' && <><p className="text-body">첫 레슨 「오선과 음자리표」부터 시작합니다.</p><button className="h-12 self-start rounded-control bg-accent px-6 font-semibold text-on-accent" onClick={() => void finish('learn')}>첫 레슨 시작</button></>}
          {level === 'some' && <><p className="text-body">악보 읽기 퀴즈로 지금 실력을 확인해 보세요. 틀린 음은 자동으로 복습에 들어갑니다.</p><button className="h-12 self-start rounded-control bg-accent px-6 font-semibold text-on-accent" onClick={() => void finish('quiz')}>퀴즈 시작</button></>}
          {level === 'practicing' && <><p className="text-body">연습할 곡의 MIDI나 MusicXML 파일을 악보함에 추가해 보세요.</p><button className="h-12 self-start rounded-control bg-accent px-6 font-semibold text-on-accent" onClick={() => void finish('library')}>악보함 열기</button></>}
        </>
      )}
    </section>
  );
}
