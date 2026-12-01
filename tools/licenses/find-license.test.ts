import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { findLicenseFile } from './find-license';

const pkg = (files: Record<string, string>) => {
  const d = mkdtempSync(join(tmpdir(), 'lic-'));
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(join(d, f, '..'), { recursive: true });
    writeFileSync(join(d, f), text);
  }
  return d;
};

describe('findLicenseFile', () => {
  it('패키지 최상위의 LICENSE / LICENSE.md / COPYING', () => {
    expect(findLicenseFile(pkg({ 'LICENSE.md': 'MIT' }))).toMatch(/LICENSE\.md$/);
    expect(findLicenseFile(pkg({ COPYING: 'GPL' }))).toMatch(/COPYING$/);
  });
  it('최상위에 없으면 dist/ 안에서 찾는다 (예: pretendard의 dist/LICENSE.txt, OFL 전문 필요)', () => {
    expect(findLicenseFile(pkg({ 'dist/LICENSE.txt': 'OFL' }))).toMatch(/dist[/\\]LICENSE\.txt$/);
  });
  it('어디에도 없으면 null', () => {
    expect(findLicenseFile(pkg({ 'README.md': 'x' }))).toBeNull();
  });
});
