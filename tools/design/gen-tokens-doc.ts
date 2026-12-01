/** design/tokens.md 측정표 생성: npx tsx tools/design/gen-tokens-doc.ts (토큰을 바꾸면 다시 실행) */
import { readFileSync, writeFileSync } from 'node:fs';
import { contrast, readTokens } from './contrast';
import { REQS } from './requirements';
import { DURATION, EASE, PRESS_SCALE, SPRING } from '../../src/ui/motion/tokens';

const css = readFileSync('src/styles/app.css', 'utf8');
const light = readTokens(css, /:root\s*\{/);
const dark = readTokens(css, /:root\.dark\s*\{/);
const names = [...new Set([...Object.keys(light), ...Object.keys(dark)])];
const row = ([fg, bg, min, why]: (typeof REQS)[number]) => {
  const cl = contrast(light[fg]!, light[bg]!);
  const cd = contrast(dark[fg]!, dark[bg]!);
  const mark = (c: number) => `${c.toFixed(2)}${c >= min ? '' : ' ✗'}`;
  return `| \`${fg}\` / \`${bg}\` | ${min}:1 | ${mark(cl)} | ${mark(cd)} | ${why} |`;
};
const md = [
  '# Design Tokens — 측정표',
  '',
  '> 자동 생성 문서: `npx tsx tools/design/gen-tokens-doc.ts`. 원본 값은 `src/styles/app.css`, 기준은 [DESIGN.md §5.1](../DESIGN.md).',
  '> 같은 요구사항을 `tests/design-tokens.test.ts`가 검사하므로, 기준 미달 값은 테스트를 통과할 수 없다.',
  '',
  '기준: 텍스트·작은 손가락 번호 4.5:1 (WCAG AA), 필수 비텍스트 그래픽 3:1 (WCAG 1.4.11).',
  '',
  '## 토큰',
  '',
  '| 토큰 | Light | Dark |',
  '|---|---|---|',
  ...names.map((n) => `| \`--${n}\` | \`${light[n] ?? '—'}\` | \`${dark[n] ?? '—'}\` |`),
  '',
  '## 조합별 대비',
  '',
  '| 전경 / 배경 | 기준 | Light | Dark | 쓰이는 곳 |',
  '|---|---|---|---|---|',
  ...REQS.map(row),
  '',
  '## 모션 토큰 (DESIGN.md §5.4.1)',
  '',
  '원본: `src/ui/motion/tokens.ts` (CSS 변수와 같은 값인지 `src/ui/motion/tokens.test.ts`가 검사).',
  '',
  '| 토큰 | 값 |',
  '|---|---|',
  ...Object.entries(DURATION).map(([k, v]) => `| \`--motion-${k}\` | ${v}ms |`),
  ...Object.entries(EASE).map(([k, v]) => `| \`--ease-${k}\` | \`cubic-bezier(${v.join(', ')})\` |`),
  `| \`--press-scale\` | ${PRESS_SCALE} |`,
  '',
  '| Spring | stiffness | damping | mass | 감쇠비 |',
  '|---|---|---|---|---|',
  ...Object.entries(SPRING).map(([k, v]) => `| \`${k}\` | ${v.stiffness} | ${v.damping} | ${v.mass} | ${(v.damping / (2 * Math.sqrt(v.stiffness * v.mass))).toFixed(2)} |`),
  '',
  '## 브랜드 값에서 바꾼 것',
  '',
  '| 토큰 | DESIGN.md 초안 | 적용 값 | 이유 |',
  '|---|---|---|---|',
  '| `--err` (Light) | `#C8433A` | `#BF3D35` | 새 배경 `#F7F5F0` 위에서 4.46:1로 기준 미달 → 4.90:1 |',
  '',
  '## 추가한 토큰 (DESIGN.md §5.1 보완)',
  '',
  '- `--score-accent`, `--score-review`: 다크 모드에서도 악보는 밝은 종이(`--score-paper`)를 유지하므로, 악보 위 강조·검토 표시는 테마와 무관하게 라이트 값 사용.',
  '- `--key-white`, `--key-black`, `--key-rh`, `--key-lh`, `--on-key-rh`, `--on-key-lh`, `--key-label`, `--key-held`: 가상 건반은 실제 건반처럼 흰 건반은 밝게, 검은 건반은 어둡게 유지 (이전에는 다크 모드에서 검은 건반이 `--ink`(아이보리)로 반전되던 문제).',
  '',
  '## 측정하지 않은 것 (수동 확인)',
  '',
  '- `--line`(구분선): 장식용으로 보고 대비 기준을 적용하지 않음. 흰 건반 경계는 검은 건반 배치로도 구분됨.',
  '- 반투명 표현(롤 노트의 `R`/`L` 미세 레이블 70% 불투명도, 왼손 사선 패턴, 비활성 손 30% 흐림): 보조 정보로, 손 구분은 색 + 패턴 + 레이블의 중복 인코딩으로 전달.',
  '- OSMD 커서(악보 위 `--score-accent` 35% 불투명도) 위의 악보 기호 가독성.',
  '',
];
writeFileSync('design/tokens.md', md.join('\n'));
process.stdout.write(`토큰 ${names.length}개, 조합 ${REQS.length}개\n`);
