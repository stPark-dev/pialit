/**
 * OSMD(OpenSheetMusicDisplay, BSD-3) 악보 렌더러 어댑터 (ARCHITECTURE.md §2.2, §4.4).
 * - 음표 매핑: (마디, 보표, 절대 박 위치, MIDI = halfTone + 12) — Phase 0 S1에서 검증한 방식
 * - 손가락 번호: OSMD 자체 표시는 끄고, 우리 오버레이로 그린다 (원본·자동·검토 필요를 한 방식으로, 재렌더 없이 갱신)
 * - 커서: OSMD 커서를 박 위치에 맞춰 이동, followCursor로 자동 스크롤
 */
import { OpenSheetMusicDisplay, type VexFlowGraphicalNote } from 'opensheetmusicdisplay';
import type { NotationScore } from '../../core/model/notation';

export interface FingerMark {
  readonly finger: number;
  readonly review: boolean;
}

export interface ScoreColors {
  readonly ink: string;
  readonly accent: string;
  readonly review: string;
  readonly current: string;
}

/** 매핑 키: 마디 안 상대 박을 써서 부동소수점 오차가 다음 마디로 번지지 않게 한다 */
const key = (m: number, staff: number, relBeat: number, midi: number) => `${m}|${staff}|${relBeat.toFixed(4)}|${midi}`;

export class OsmdScoreView {
  private osmd: OpenSheetMusicDisplay;
  private readonly host: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private idToEl = new Map<string, SVGGElement>();
  private idToStaff = new Map<string, number>();
  /** 커서 정지점: 박이 처음 커지는 위치만 (도돌이표 펼침 순서 대신 적힌 순서 첫 회차) */
  private stops: { beat: number; step: number }[] = [];
  private cursorStepNow = 0;
  private stopIndex = 0;
  private loaded = false;
  private mappedGrace = 0;
  private highlighted: SVGGElement[] = [];
  private highlightKey = '';
  private marks: ReadonlyMap<string, FingerMark> = new Map();
  /** 렌더된 음표 중 우리 모델과 매칭되지 않은 우리 쪽 id (0이어야 정상) */
  unmatched: string[] = [];

  constructor(
    private readonly container: HTMLElement,
    private colors: ScoreColors,
  ) {
    this.container.style.position = 'relative';
    this.host = document.createElement('div');
    this.overlay = document.createElement('div');
    this.overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    this.container.append(this.host, this.overlay);
    this.osmd = this.create();
  }

  private create(): OpenSheetMusicDisplay {
    return new OpenSheetMusicDisplay(this.host, {
      autoResize: false,
      backend: 'svg',
      drawFingerings: false,
      drawPartNames: false,
      drawTitle: false,
      drawComposer: false,
      followCursor: true,
      defaultColorMusic: this.colors.ink,
      defaultColorLabel: this.colors.ink,
      defaultColorTitle: this.colors.ink,
      cursorsOptions: [{ type: 0, color: this.colors.current, alpha: 0.35, follow: true }],
    });
  }

  async load(xml: string, score: NotationScore): Promise<void> {
    await this.osmd.load(xml);
    this.loaded = true;
    this.render(score);
  }

  /** 렌더(또는 폭 변경 후 재렌더) + 매핑·커서·오버레이 재계산 */
  render(score: NotationScore): void {
    if (!this.loaded) return;
    this.osmd.render();
    this.buildMap(score);
    this.buildCursor();
    this.highlightKey = '';
    this.drawMarks();
  }

  setColors(colors: ScoreColors, score: NotationScore): void {
    this.colors = colors;
    if (!this.loaded) return;
    this.osmd.setOptions({
      defaultColorMusic: colors.ink,
      defaultColorLabel: colors.ink,
      defaultColorTitle: colors.ink,
      cursorsOptions: [{ type: 0, color: colors.current, alpha: 0.35, follow: true }],
    });
    this.render(score);
  }

  private buildMap(score: NotationScore): void {
    const byKey = new Map<string, string[]>();
    for (const n of score.notes) {
      const k = key(n.measureIndex, n.staff, n.onsetBeats - (score.measures[n.measureIndex]?.startBeat ?? 0), n.midi);
      byKey.set(k, [...(byKey.get(k) ?? []), n.id]);
      this.idToStaff.set(n.id, n.staff);
    }
    this.idToEl = new Map();
    this.mappedGrace = 0;
    this.osmd.GraphicSheet.MeasureList.forEach((staves, m) =>
      staves.forEach((gm, s) =>
        gm?.staffEntries.forEach((se) => {
          const rel = se.relInMeasureTimestamp.RealValue * 4;
          se.graphicalVoiceEntries.forEach((gve) =>
            gve.notes.forEach((gn) => {
              // 쉼표·꾸밈음은 우리 모델에 없다 (파서가 꾸밈음을 제외)
              if (gn.sourceNote.isRest() || gn.sourceNote.IsGraceNote) return;
              const id = byKey.get(key(m, s + 1, rel, gn.sourceNote.halfTone + 12))?.shift();
              const el = id ? (gn as VexFlowGraphicalNote).getSVGGElement() : null;
              if (id && el) this.idToEl.set(id, el);
            }),
          );
        }),
      ),
    );
    this.unmatched = score.notes.filter((n) => !this.idToEl.has(n.id)).map((n) => n.id);
  }

  /** 커서 정지점 수집: 반복자만 움직여 DOM 갱신 없이 순회 */
  private buildCursor(): void {
    const c = this.osmd.cursor;
    c.resetIterator();
    this.stops = [];
    let step = 0;
    let max = -Infinity;
    while (!c.Iterator.EndReached) {
      const beat = c.Iterator.currentTimeStamp.RealValue * 4;
      if (beat > max + 1e-9) {
        this.stops.push({ beat, step });
        max = beat;
      }
      c.Iterator.moveToNextVisibleVoiceEntry(false);
      step++;
    }
    c.resetIterator();
    this.cursorStepNow = 0;
    this.stopIndex = 0;
    c.show();
  }

  /** 커서를 beat 이하의 마지막 정지점으로. 반복자만 옮기고 화면 갱신은 한 번만 */
  setCursorBeat(beat: number): void {
    if (this.stops.length === 0) return;
    let lo = 0;
    let hi = this.stops.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.stops[mid]!.beat <= beat + 1e-6) lo = mid;
      else hi = mid - 1;
    }
    if (lo === this.stopIndex) return;
    this.stopIndex = lo;
    const target = this.stops[lo]!.step;
    const c = this.osmd.cursor;
    if (target < this.cursorStepNow) {
      c.resetIterator();
      this.cursorStepNow = 0;
    }
    while (this.cursorStepNow < target && !c.Iterator.EndReached) {
      c.Iterator.moveToNextVisibleVoiceEntry(false);
      this.cursorStepNow++;
    }
    c.update();
  }

  get cursorStep(): number {
    return this.stopIndex;
  }

  /** 테스트·디버그용 상태 */
  debug() {
    return {
      unmatched: this.unmatched,
      mappedGrace: this.mappedGrace,
      cursorStep: this.stopIndex,
      cursorMeasure: this.osmd.cursor.Iterator.CurrentMeasureIndex,
    };
  }

  /** 지금 울리는 음표 색칠 (바뀐 경우에만 DOM 수정) */
  highlight(ids: readonly string[]): void {
    const k = ids.join(',');
    if (k === this.highlightKey) return;
    this.highlightKey = k;
    for (const el of this.highlighted) el.querySelectorAll<SVGElement>('path,rect').forEach((p) => p.style.removeProperty('fill'));
    this.highlighted = ids.map((id) => this.idToEl.get(id)).filter((e): e is SVGGElement => !!e);
    for (const el of this.highlighted) el.querySelectorAll<SVGElement>('path,rect').forEach((p) => p.style.setProperty('fill', this.colors.accent));
  }

  setFingerMarks(marks: ReadonlyMap<string, FingerMark>): void {
    this.marks = marks;
    this.drawMarks();
  }

  private drawMarks(): void {
    this.overlay.replaceChildren();
    if (this.marks.size === 0) return;
    const base = this.container.getBoundingClientRect();
    const frag = document.createDocumentFragment();
    for (const [id, m] of this.marks) {
      const el = this.idToEl.get(id);
      if (!el) continue;
      const head = el.querySelector('.vf-notehead') ?? el;
      const r = head.getBoundingClientRect();
      const above = (this.idToStaff.get(id) ?? 1) === 1;
      const span = document.createElement('span');
      span.textContent = m.review ? `${m.finger}?` : String(m.finger);
      span.dataset.noteId = id;
      span.dataset.review = m.review ? '1' : '';
      span.style.cssText =
        `position:absolute;left:${r.left - base.left + this.container.scrollLeft + r.width / 2}px;` +
        `top:${(above ? r.top - 16 : r.bottom + 2) - base.top + this.container.scrollTop}px;transform:translateX(-50%);` +
        `font:600 12px Pretendard,system-ui,sans-serif;color:${m.review ? this.colors.review : this.colors.ink};` +
        (m.review ? 'text-decoration:underline dashed;' : '');
      frag.append(span);
    }
    this.overlay.append(frag);
  }

  dispose(): void {
    this.osmd.clear();
    this.host.remove();
    this.overlay.remove();
  }
}
