/**
 * 안드로이드 앱에서만: 화면 배율을 1로 고정한다. 웹뷰는 회전할 때 이전 폭을 기준으로 배율을 다시 잡아
 * 화면이 조금 커지고(한 화면에 안 들어옴) 그 상태가 남는다. 웹 브라우저에서는 접근성을 위해 확대를 막지 않는다.
 */
export function lockViewportScale(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) return;
  const parts = meta.content
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && !/^(minimum-scale|maximum-scale|user-scalable)=/.test(p));
  meta.content = [...parts, 'minimum-scale=1', 'maximum-scale=1', 'user-scalable=no'].join(', ');
}
