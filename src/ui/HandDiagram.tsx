/** 손가락 번호 그림: 손등 쪽에서 본 손, 엄지 1 ~ 새끼 5 (왼손은 좌우 반전) */
export function HandDiagram({ hand }: { hand: 'L' | 'R' }) {
  // 오른손: 엄지가 왼쪽. [x, 손가락 길이, 번호]
  const fingers: [number, number, number][] = [[28, 46, 1], [62, 80, 2], [92, 90, 3], [122, 82, 4], [150, 64, 5]];
  const flip = hand === 'L';
  return (
    <figure className="flex flex-col items-center gap-1" data-testid="hand-diagram">
      <svg viewBox="0 0 180 170" className="h-40 w-40" role="img" aria-label={`${hand === 'R' ? '오른손' : '왼손'}: 엄지 1, 검지 2, 중지 3, 약지 4, 새끼손가락 5`}>
        <g transform={flip ? 'translate(180 0) scale(-1 1)' : undefined}>
          <rect x="44" y="96" width="122" height="64" rx="26" className="fill-surface-2 stroke-line" strokeWidth="2" />
          {fingers.map(([x, len, n]) => {
            // 엄지는 비스듬히 그리되 숫자는 똑바로 (엄지 끝 위치를 회전 계산으로 구함)
            const [tx, ty] = n === 1 ? [17, 92] : [x + 11, 110 - len + 18];
            return (
              <g key={n}>
                <rect x={x} y={110 - len} width="22" height={len + 10} rx="11" className="fill-surface-2 stroke-line" strokeWidth="2" transform={n === 1 ? `rotate(-35 ${x + 10} 120)` : undefined} />
                <text x={tx} y={ty} textAnchor="middle" className="fill-ink" fontSize="14" fontWeight="700" transform={flip ? `translate(${2 * tx} 0) scale(-1 1)` : undefined}>
                  {n}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <figcaption className="text-label text-ink-muted">{hand === 'R' ? '오른손' : '왼손'} (손등 쪽)</figcaption>
    </figure>
  );
}
