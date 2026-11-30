/**
 * Phase 0 S1 스파이크: OSMD 렌더 음표 ↔ 우리 noteId 1:1 매핑 검증. 버려도 되는 코드.
 */
import { OpenSheetMusicDisplay, type VexFlowGraphicalNote } from 'opensheetmusicdisplay';
import xml from '../tests/fixtures/minuet-excerpt.musicxml?raw';

interface MiniNote { id: string; measureIndex: number; staff: number; onsetQ: number; midi: number }

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 스파이크용 최소 MusicXML 순회: 문서 순서로 id 부여 */
function parseMini(src: string): MiniNote[] {
  const doc = new DOMParser().parseFromString(src, 'application/xml');
  const out: MiniNote[] = [];
  let divisions = 1;
  let measureStart = 0;
  doc.querySelectorAll('part').forEach((part) => {
    part.querySelectorAll(':scope > measure').forEach((m, mi) => {
      let pos = 0;
      let lastOnset = 0;
      let measureLen = 0;
      for (const el of Array.from(m.children)) {
        if (el.tagName === 'attributes') {
          const d = el.querySelector('divisions');
          if (d) divisions = Number(d.textContent);
        } else if (el.tagName === 'backup') {
          pos -= Number(el.querySelector('duration')!.textContent);
        } else if (el.tagName === 'forward') {
          pos += Number(el.querySelector('duration')!.textContent);
        } else if (el.tagName === 'note') {
          const dur = Number(el.querySelector('duration')?.textContent ?? 0);
          const isChord = !!el.querySelector('chord');
          const onset = isChord ? lastOnset : pos;
          const p = el.querySelector('pitch');
          if (p) {
            const midi = (Number(p.querySelector('octave')!.textContent) + 1) * 12 +
              STEP[p.querySelector('step')!.textContent!]! + Number(p.querySelector('alter')?.textContent ?? 0);
            const staff = Number(el.querySelector('staff')?.textContent ?? 1);
            out.push({ id: `m${mi}-s${staff}-n${out.length}`, measureIndex: mi, staff, onsetQ: measureStart + onset / divisions, midi });
          }
          if (!isChord) { lastOnset = pos; pos += dur; }
          measureLen = Math.max(measureLen, pos);
        }
      }
      measureStart += measureLen / divisions;
    });
  });
  return out;
}

const key = (m: number, s: number, q: number, midi: number) => `${m}|${s}|${q.toFixed(4)}|${midi}`;

/** 같은 곡을 n번 반복한 MusicXML (렌더 시간 측정용) */
function repeated(src: string, times: number): string {
  const doc = new DOMParser().parseFromString(src, 'application/xml');
  const part = doc.querySelector('part')!;
  const original = Array.from(part.querySelectorAll(':scope > measure'));
  for (let t = 1; t < times; t++) {
    original.forEach((m) => {
      const c = m.cloneNode(true) as Element;
      c.querySelector('attributes')?.remove();
      part.appendChild(c);
    });
  }
  part.querySelectorAll(':scope > measure').forEach((m, i) => m.setAttribute('number', String(i + 1)));
  return new XMLSerializer().serializeToString(doc);
}

async function run() {
  const ours = parseMini(xml);
  const osmd = new OpenSheetMusicDisplay(document.getElementById('score')!, { autoResize: false, backend: 'svg', drawFingerings: true, drawTitle: true });
  await osmd.load(xml);
  const t0 = performance.now();
  osmd.render();
  const renderMs = performance.now() - t0;

  // OSMD 음표 수집 + halfTone→MIDI 오프셋 추정
  const graphical: { gn: VexFlowGraphicalNote; m: number; s: number; q: number; half: number }[] = [];
  osmd.GraphicSheet.MeasureList.forEach((staves, m) => staves.forEach((gm, s) => gm?.staffEntries.forEach((se) => {
    const q = se.getAbsoluteTimestamp().RealValue * 4;
    se.graphicalVoiceEntries.forEach((gve) => gve.notes.forEach((gn) => {
      if (gn.sourceNote.isRest()) return;
      graphical.push({ gn: gn as VexFlowGraphicalNote, m, s: s + 1, q, half: gn.sourceNote.halfTone });
    }));
  })));
  const offset = ours[0]!.midi - graphical.find((g) => g.m === 0 && g.s === ours[0]!.staff && Math.abs(g.q - ours[0]!.onsetQ) < 1e-6)!.half;

  const byKey = new Map<string, string[]>();
  ours.forEach((n) => byKey.set(key(n.measureIndex, n.staff, n.onsetQ, n.midi), [...(byKey.get(key(n.measureIndex, n.staff, n.onsetQ, n.midi)) ?? []), n.id]));
  const idToSvg = new Map<string, SVGGElement>();
  const unmatchedOsmd: string[] = [];
  for (const g of graphical) {
    const ids = byKey.get(key(g.m, g.s, g.q, g.half + offset));
    const id = ids?.shift();
    if (!id) { unmatchedOsmd.push(key(g.m, g.s, g.q, g.half + offset)); continue; }
    idToSvg.set(id, g.gn.getSVGGElement());
  }
  const unmatchedOurs = ours.filter((n) => !idToSvg.has(n.id)).map((n) => n.id);
  const svgMissing = [...idToSvg.values()].filter((e) => !e).length;

  // 하이라이트 비용: 매 프레임 전체 음표 색 변경 120회
  const t1 = performance.now();
  for (let k = 0; k < 120; k++) {
    let i = 0;
    for (const el of idToSvg.values()) {
      el?.querySelectorAll('path').forEach((p) => p.setAttribute('fill', (i + k) % 7 === 0 ? '#4057D6' : '#1A1A1C'));
      i++;
    }
  }
  const highlightMsPerFrame = (performance.now() - t1) / 120;

  // 커서 위치 vs 우리 onset 집합
  osmd.cursor.show();
  const cursorOnsets: number[] = [];
  while (!osmd.cursor.Iterator.EndReached) {
    cursorOnsets.push(osmd.cursor.Iterator.currentTimeStamp.RealValue * 4);
    osmd.cursor.next();
  }
  const ourOnsets = [...new Set(ours.map((n) => n.onsetQ.toFixed(4)))].map(Number).sort((a, b) => a - b);
  const cursorMatches = JSON.stringify(cursorOnsets.map((x) => x.toFixed(4))) === JSON.stringify(ourOnsets.map((x) => x.toFixed(4)));
  osmd.cursor.reset();

  // 36마디로 반복한 곡: 전체 렌더 시간 + 운지 변경 후 재렌더 시간
  const big = new OpenSheetMusicDisplay(document.getElementById('big')!, { autoResize: false, backend: 'svg', drawFingerings: true });
  await big.load(repeated(xml, 6));
  const t2 = performance.now();
  big.render();
  const bigRenderMs = performance.now() - t2;
  const t3 = performance.now();
  big.render();
  const bigRerenderMs = performance.now() - t3;

  (window as unknown as { __result: unknown }).__result = {
    oursCount: ours.length, osmdCount: graphical.length, halfToneOffset: offset,
    unmatchedOurs, unmatchedOsmd, svgMissing, renderMs, highlightMsPerFrame,
    cursorSteps: cursorOnsets.length, ourOnsetCount: ourOnsets.length, cursorMatches,
    bigMeasures: big.GraphicSheet.MeasureList.length, bigNotes: big.GraphicSheet.MeasureList.flat().reduce((n, gm) => n + (gm?.staffEntries.length ?? 0), 0), bigRenderMs, bigRerenderMs,
  };
}

run().catch((e) => ((window as unknown as { __error: string }).__error = String(e?.stack ?? e)));
