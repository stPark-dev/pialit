/**
 * PIG 평가 실행: npx tsx tools/eval/run-pig.ts [PIG 폴더=data/pig] [첫곡=1] [끝곡=30]
 * 각 곡의 손별 skyline(단선율 부분집합)에 엔진을 돌려 주석자별 운지와 비교한다.
 * 같은 곡의 여러 주석 파일은 (시작 시각, 음높이)로 음을 맞춘다.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recommendFingering, ENGINE_ID } from '../../src/core/fingering/engine';
import { DEFAULT_PARAMS } from '../../src/core/fingering/cost';
import type { Hand } from '../../src/core/fingering/types';
import { matchRates, type MatchRates } from './metrics';
import { parsePigFile, skyline, type PigNote } from './pig';

const [root = 'data/pig', from = '1', to = '30'] = process.argv.slice(2);
const dir = readdirSync(root).includes('FingeringFiles') ? join(root, 'FingeringFiles') : root;
const files = readdirSync(dir).filter((f) => /^\d{3}-\d+_fingering\.txt$/.test(f));
if (files.length === 0) throw new Error(`${dir}에서 PIG 운지 파일(NNN-K_fingering.txt)을 찾지 못했습니다`);

const pieces = new Map<number, string[]>();
for (const f of files) {
  const id = Number(f.slice(0, 3));
  if (id >= Number(from) && id <= Number(to)) pieces.set(id, [...(pieces.get(id) ?? []), f]);
}

const key = (n: PigNote) => `${n.onSec.toFixed(4)}|${n.midi}`;
const rows: { piece: number; hand: Hand; annotators: number; r: MatchRates }[] = [];

for (const [piece, fs] of [...pieces].sort((a, b) => a[0] - b[0])) {
  const annotations = fs.sort().map((f) => parsePigFile(readFileSync(join(dir, f), 'utf8')));
  for (const hand of ['R', 'L'] as const) {
    const line = skyline(annotations[0]!, hand);
    if (line.length === 0) continue;
    const res = recommendFingering({
      hand,
      notes: line.map((n) => ({ id: key(n), midi: n.midi, onSec: n.onSec, offSec: n.offSec })),
      constraints: {},
      params: DEFAULT_PARAMS,
    });
    const wanted = new Set(line.map(key));
    const gts = annotations.map((ann) => Object.fromEntries(ann.filter((n) => n.hand === hand && wanted.has(key(n))).map((n) => [key(n), n.finger])));
    rows.push({ piece, hand, annotators: annotations.length, r: matchRates(res.fingers, gts) });
  }
}

if (rows.length === 0) throw new Error(`곡 ${from}~${to} 범위에 평가할 데이터가 없습니다`);
const weighted = (k: keyof Omit<MatchRates, 'notes'>) =>
  rows.reduce((s, x) => s + x.r[k] * x.r.notes, 0) / rows.reduce((s, x) => s + x.r.notes, 0);
const pct = (v: number) => (v * 100).toFixed(1);
const lines = [
  `# PIG 평가 — ${ENGINE_ID} — ${new Date().toISOString().slice(0, 10)}`,
  '',
  `대상: 곡 ${from}~${to} (${pieces.size}곡), 손별 skyline 단선율 부분집합, 음 수 가중 평균`,
  '',
  `| 지표 | 값(%) |`,
  `|---|---|`,
  `| M_gen | ${pct(weighted('gen'))} |`,
  `| M_high | ${pct(weighted('high'))} |`,
  `| M_soft | ${pct(weighted('soft'))} |`,
  '',
  '| 곡 | 손 | 주석자 | 음 | M_gen | M_high | M_soft | 라벨 커버리지 |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map((x) => `| ${x.piece} | ${x.hand} | ${x.annotators} | ${x.r.notes} | ${pct(x.r.gen)} | ${pct(x.r.high)} | ${pct(x.r.soft)} | ${pct(x.r.coverage)} |`),
  '',
  '> 주의: skyline 부분집합(같은 시작 시각을 정확히 일치로 묶음 — PIG 시각이 연주 기반이면 허용 오차 필요, 실데이터로 확인)이므로 논문 수치(전체 음 기준)와 직접 비교할 수 없다. M_rec 미구현.',
];
const outDir = 'tools/eval/reports';
mkdirSync(outDir, { recursive: true });
const out = join(outDir, `pig-${new Date().toISOString().slice(0, 10)}.md`);
writeFileSync(out, lines.join('\n') + '\n');
process.stdout.write(lines.slice(0, 10).join('\n') + `\n\n보고서: ${out}\n`);
