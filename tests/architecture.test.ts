import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [];
  });
}

describe('계층 규칙 (ARCHITECTURE.md §3.1)', () => {
  it('core는 React·DOM·adapters·ui·외부 라이브러리를 import하지 않음', () => {
    const bad: string[] = [];
    for (const f of files('src/core')) {
      const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      for (const m of src.matchAll(/from\s+'([^']+)'/g)) {
        const spec = m[1]!;
        if (!spec.startsWith('.') || /\/(adapters|ui|app|workers)\//.test(spec)) bad.push(`${f}: ${spec}`);
      }
      if (/\b(window|document|AudioContext|navigator)\./.test(src)) bad.push(`${f}: DOM/브라우저 API`);
    }
    expect(bad).toEqual([]);
  });
});
