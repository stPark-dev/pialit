/**
 * E2E 공용 fixture: 피아노 음원(smpldsnds.github.io) 요청을 로컬 캐시로 대신한다.
 * 테스트마다 외부 서버에서 음원을 다시 받으면 요청 과다(429)로 서버에 부담을 주고 테스트도 흔들린다.
 * 처음 한 번만 내려받아 .cache/e2e-samples에 저장 (저장소에 커밋하지 않음, 음원은 퍼블릭 도메인).
 */
import { test as base, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = '.cache/e2e-samples';

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route('https://smpldsnds.github.io/**', async (route) => {
      try {
        await serve(route);
      } catch {
        // 테스트가 끝나 페이지가 닫힌 뒤 도착한 응답 — 무시
      }
    });
    await use(page);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  },
});

async function serve(route: import('@playwright/test').Route) {
      const url = route.request().url();
      const key = createHash('sha256').update(url).digest('hex');
      const body = join(DIR, key);
      const meta = `${body}.json`;
      if (existsSync(body) && existsSync(meta)) {
        const { status, contentType } = JSON.parse(readFileSync(meta, 'utf8'));
        return route.fulfill({ status, contentType, body: readFileSync(body) });
      }
      const res = await route.fetch();
      const buf = await res.body();
      if (res.ok()) {
        mkdirSync(DIR, { recursive: true });
        writeFileSync(body, buf);
        writeFileSync(meta, JSON.stringify({ status: res.status(), contentType: res.headers()['content-type'] ?? 'application/octet-stream' }));
      }
      return route.fulfill({ response: res, body: buf });
}

export { expect };
export type { Page } from '@playwright/test';
