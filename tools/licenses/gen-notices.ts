/**
 * 배포 번들에 포함되는 서드파티 패키지의 라이선스 고지 생성: npx tsx tools/licenses/gen-notices.ts
 * (devDependencies 제외, 전이 의존성 포함). 의존성이 바뀌면 다시 실행한다.
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dirs = execSync('npm ls --omit=dev --all --parseable', { encoding: 'utf8' }).trim().split('\n').slice(1);
const seen = new Set<string>();
const entries: { name: string; version: string; license: string; repo: string; text: string }[] = [];
for (const d of dirs) {
  const pkg = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
  const id = `${pkg.name}@${pkg.version}`;
  if (seen.has(id) || pkg.name.startsWith('@types/')) continue;
  seen.add(id);
  const file = readdirSync(d).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  const repo = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository?.url ?? '');
  entries.push({
    name: pkg.name,
    version: pkg.version,
    license: typeof pkg.license === 'string' ? pkg.license : JSON.stringify(pkg.license ?? pkg.licenses),
    repo: repo.replace(/^git\+/, '').replace(/\.git$/, ''),
    text: file && existsSync(join(d, file)) ? readFileSync(join(d, file), 'utf8').trim() : '(패키지에 라이선스 파일이 없음 — package.json의 license 필드 기준)',
  });
}
entries.sort((a, b) => a.name.localeCompare(b.name));

const out = [
  '# Third-Party Notices',
  '',
  'PIALIT 배포 번들에 포함되는 서드파티 소프트웨어와 그 라이선스입니다. `tools/licenses/gen-notices.ts`로 생성했습니다.',
  '',
  '- 이중 라이선스 패키지(`jszip`: MIT OR GPL-3.0-or-later)는 **MIT** 조건을 선택해 사용합니다.',
  '- `opensheetmusicdisplay`(BSD-3-Clause)는 내부에 수정된 VexFlow(MIT)를 포함합니다.',
  '- 피아노 음원(smplr의 SplendidGrandPiano 샘플, 퍼블릭 도메인)은 번들에 포함되지 않고 실행 중에 내려받습니다.',
  '- 개발·테스트 전용 도구(devDependencies)는 배포물에 포함되지 않아 여기에 적지 않았습니다.',
  '',
  '| 패키지 | 버전 | 라이선스 | 저장소 |',
  '|---|---|---|---|',
  ...entries.map((e) => `| ${e.name} | ${e.version} | ${e.license} | ${e.repo} |`),
  '',
  ...entries.flatMap((e) => ['---', '', `## ${e.name} ${e.version} — ${e.license}`, '', '```text', e.text, '```', '']),
];
writeFileSync('THIRD_PARTY_NOTICES.md', out.join('\n'));
process.stdout.write(`${entries.length}개 패키지\n`);
