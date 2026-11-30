/**
 * MusicXML 손가락 번호 쓰기 (LIB-10): 원본 악보에 최종 번호(<fingering>)를 넣어 내보낸다.
 * 음표 id는 parse-musicxml.ts와 같은 규칙(파트·마디 순서, 꾸밈음·cue 음·쉼표 제외)으로 센다.
 * 손 할당 수정(보표 이동)은 아직 내보내지 않는다.
 */
import type { Finger } from '../../core/fingering/types';

const AFTER_NOTATIONS = new Set(['lyric', 'play', 'listen']);

export function writeFingerings(xml: string, fingers: Readonly<Record<string, Finger>>): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('악보 XML을 읽을 수 없습니다');
  const root = doc.documentElement;
  if (root.tagName !== 'score-partwise') throw new Error('score-partwise 형식만 내보낼 수 있습니다');
  root.querySelectorAll(':scope > part').forEach((part, pi) => {
    let k = 0;
    part.querySelectorAll(':scope > measure').forEach((m, mi) => {
      for (const note of Array.from(m.children)) {
        if (note.tagName !== 'note' || note.querySelector(':scope > grace')) continue;
        if (!note.querySelector(':scope > pitch') || note.querySelector(':scope > cue')) continue;
        const id = `x${pi}-m${mi}-n${k++}`;
        const f = fingers[id];
        if (f) setFingering(doc, note, f);
      }
    });
  });
  const out = new XMLSerializer().serializeToString(doc);
  return out.startsWith('<?xml') ? out : `<?xml version="1.0" encoding="UTF-8"?>\n${out}`;
}

function child(doc: Document, parent: Element, tag: string, before?: (el: Element) => boolean): Element {
  const found = Array.from(parent.children).find((c) => c.tagName === tag);
  if (found) return found;
  const el = doc.createElementNS(parent.namespaceURI, tag);
  const ref = before ? Array.from(parent.children).find(before) : undefined;
  parent.insertBefore(el, ref ?? null);
  return el;
}

function setFingering(doc: Document, note: Element, finger: Finger) {
  const notations = child(doc, note, 'notations', (c) => AFTER_NOTATIONS.has(c.tagName));
  const technical = child(doc, notations, 'technical');
  const fingering = child(doc, technical, 'fingering');
  fingering.textContent = String(finger);
}
