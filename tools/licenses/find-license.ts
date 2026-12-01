import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const LICENSE_NAME = /^(licen[cs]e|copying)(\.|$)/i;

/** 패키지 폴더에서 라이선스 파일 경로 (최상위 → dist/ 순). 없으면 null */
export function findLicenseFile(dir: string): string | null {
  for (const d of [dir, join(dir, 'dist')]) {
    if (!existsSync(d)) continue;
    const f = readdirSync(d).find((name) => LICENSE_NAME.test(name));
    if (f) return join(d, f);
  }
  return null;
}
