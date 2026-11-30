import { expect, it } from 'vitest';
import { buildPool } from './items';
import { LeitnerScheduler } from './scheduler';
import { QuizSession } from './session';
const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
it('시드 200개: 간격 규칙·재출제 범위·문제 수', () => {
  const pool = buildPool({ types: ['T01', 'T02'], clefs: ['treble', 'bass'], includeLedger: true });
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed);
    const q = new QuizSession(pool, {}, new LeitnerScheduler(), { length: 25, now: () => 0, rng: rng(seed * 31) });
    const keys: string[] = [];
    const wrongAt = new Map<string, number>();
    for (let item = q.next(); item; item = q.next()) {
      const i = keys.length;
      keys.push(item.key);
      const reask = wrongAt.get(item.key);
      if (reask !== undefined) {
        expect(i - reask).toBeGreaterThanOrEqual(2);
        expect(i - reask).toBeLessThanOrEqual(25);
        wrongAt.delete(item.key);
      } else if (i > 0) {
        for (let j = 1; j <= 3 && i - j >= 0; j++) if (keys[i - j] === item.key) throw new Error(`seed ${seed}: 간격 위반 ${i}`);
      }
      const ok = r() > 0.3;
      if (!ok) wrongAt.set(item.key, i);
      q.answer(ok, 1000 + r() * 3000);
    }
    expect(keys).toHaveLength(25);
  }
});
