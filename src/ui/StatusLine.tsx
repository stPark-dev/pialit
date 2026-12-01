import { useSnapshot } from './session-context';

export function StatusLine() {
  const snap = useSnapshot();
  const parts: { text: string; tone?: 'review' | 'muted' }[] = [];
  if (snap.audioState === 'loading') parts.push({ text: '피아노 음원 불러오는 중…' });
  if (snap.audioState === 'error') parts.push({ text: '피아노 음원을 불러오지 못했습니다', tone: 'review' });
  if (snap.pianoFitWarning) parts.push({ text: snap.pianoFitWarning, tone: 'review' });
  if (snap.song?.handMethod === 'estimated') parts.push({ text: '손 구분: 자동 추정 (틀린 곳은 음을 눌러 L/R로 고칠 수 있음)', tone: 'review' });
  if (snap.song?.handMethod === 'tracks') parts.push({ text: '손 구분: 트랙 기준 자동 추정', tone: 'muted' });
  if (snap.song?.handMethod === 'staves') parts.push({ text: '손 구분: 악보 보표 기준', tone: 'muted' });
  if (snap.fingeringState === 'computing') parts.push({ text: '추천 운지 계산 중…' });
  if (snap.fingering) {
    const u = snap.fingering.unsupported.length;
    const r = new Set([...snap.fingering.needsReview, ...snap.fingering.infeasible]).size;
    const s = snap.fingering.fromScore.length;
    parts.push({
      text: `추천 운지${s ? ` · 악보 원래 번호 ${s}개 유지` : ''}${u ? ` · 한 손 6음 이상 동시 ${u}음은 운지 미지원` : ''}${r ? ` · 검토 필요 ${r}음` : ''}`,
      tone: 'muted',
    });
  }
  for (const w of snap.warnings) parts.push({ text: w, tone: 'muted' });
  if (!parts.length) return null;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 bg-surface px-4 pb-2 text-caption font-medium" data-testid="status">
      {parts.map((p, i) => (
        <span key={i} className={p.tone === 'review' ? 'text-review' : 'text-ink-muted'}>
          {p.tone === 'review' ? '? ' : ''}
          {p.text}
        </span>
      ))}
    </div>
  );
}
