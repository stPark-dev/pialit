// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { parseMusicXmlBytes, MAX_UNZIPPED_BYTES } from './parse-musicxml';

const enc = (s: string) => new TextEncoder().encode(s);
const head = '<?xml version="1.0"?><score-partwise version="4.0">';
const partList = (n: number) => `<part-list>${Array.from({ length: n }, (_, i) => `<score-part id="P${i + 1}"><part-name>P</part-name></score-part>`).join('')}</part-list>`;
const N = (step: string, oct: number, dur: number, extra = '', type = '') => `<note>${type}<pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration>${extra}</note>`;
const attrs = (div = 1) => `<attributes><divisions>${div}</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>`;
const ok = (bytes: Uint8Array) => {
  const r = parseMusicXmlBytes(bytes);
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe('리뷰 높음-1: 여러 part의 마디 시작을 공통으로', () => {
  it('오른손 part의 2마디가 덜 채워져도 3마디는 두 part 모두 8박에서 시작', () => {
    const p1 = `<part id="P1"><measure number="1">${attrs()}${N('C', 5, 4)}</measure><measure number="2">${N('D', 5, 2)}</measure><measure number="3">${N('E', 5, 4)}</measure></part>`;
    const p2 = `<part id="P2"><measure number="1">${attrs()}${N('C', 3, 4)}</measure><measure number="2">${N('D', 3, 4)}</measure><measure number="3">${N('E', 3, 4)}</measure></part>`;
    const r = ok(enc(`${head}${partList(2)}${p1}${p2}</score-partwise>`));
    const m3 = r.value.score.notes.filter((n) => n.measureIndex === 2);
    expect(m3.map((n) => n.onsetBeats)).toEqual([8, 8]);
    expect(r.value.score.measures.map((m) => m.startBeat)).toEqual([0, 4, 8]);
    expect(m3.map((n) => n.staff).sort()).toEqual([1, 2]);
  });
  it('완전히 빈 마디는 박자표 길이로', () => {
    const p = `<part id="P1"><measure number="1">${attrs()}${N('C', 5, 4)}</measure><measure number="2"></measure><measure number="3">${N('E', 5, 4)}</measure></part>`;
    const r = ok(enc(`${head}${partList(1)}${p}</score-partwise>`));
    expect(r.value.score.notes.at(-1)!.onsetBeats).toBe(8);
  });
});

describe('리뷰 중간-5: 마디 중간 divisions 변경', () => {
  it('앞부분 위치는 이전 단위로, 이후는 새 단위로', () => {
    const p = `<part id="P1"><measure number="1">${attrs(1)}${N('C', 5, 2)}<attributes><divisions>2</divisions></attributes>${N('D', 5, 4)}</measure></part>`;
    const r = ok(enc(`${head}${partList(1)}${p}</score-partwise>`));
    expect(r.value.score.notes.map((n) => [n.onsetBeats, n.durationBeats])).toEqual([[0, 2], [2, 2]]);
    expect(r.value.score.measures[0]!.lengthBeats).toBe(4);
  });
});

describe('리뷰 중간-1: 숫자 검증', () => {
  it('divisions 0·음수 duration·과도한 backup → NaN 없이 경고와 함께 처리', () => {
    const p = `<part id="P1"><measure number="1"><attributes><divisions>0</divisions></attributes>${N('C', 5, 1)}<backup><duration>99</duration></backup>${N('D', 5, -3)}${N('E', 5, NaN)}</measure></part>`;
    const r = ok(enc(`${head}${partList(1)}${p}</score-partwise>`));
    for (const n of r.value.score.notes) {
      expect(Number.isFinite(n.onsetBeats)).toBe(true);
      expect(n.onsetBeats).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(n.durationBeats)).toBe(true);
    }
    expect(r.warnings.join(' ')).toMatch(/divisions|길이/);
  });
});

describe('리뷰 중간-3: 템포', () => {
  it('마디 바로 아래 <sound tempo>', () => {
    const r = ok(enc(`${head}${partList(1)}<part id="P1"><measure number="1">${attrs()}<sound tempo="88"/>${N('C', 4, 4)}</measure></part></score-partwise>`));
    expect(r.value.score.tempos).toEqual([{ beat: 0, bpm: 88 }]);
    expect(r.warnings.join(' ')).not.toMatch(/템포/);
  });
  it('점4분음표 = 60 → 4분음표 기준 90bpm', () => {
    const met = '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>60</per-minute></metronome></direction-type></direction>';
    const r = ok(enc(`${head}${partList(1)}<part id="P1"><measure number="1">${attrs()}${met}${N('C', 4, 4)}</measure></part></score-partwise>`));
    expect(r.value.score.tempos).toEqual([{ beat: 0, bpm: 90 }]);
  });
  it('첫 템포가 중간에 나오면 "템포 없음"이 아니라 "첫 템포 전 구간 가정" 경고', () => {
    const r = ok(enc(`${head}${partList(1)}<part id="P1"><measure number="1">${attrs()}${N('C', 4, 4)}</measure><measure number="2"><sound tempo="70"/>${N('D', 4, 4)}</measure></part></score-partwise>`));
    expect(r.value.score.tempos).toEqual([{ beat: 0, bpm: 120 }, { beat: 4, bpm: 70 }]);
    expect(r.warnings.join(' ')).toMatch(/첫 템포 전/);
    expect(r.warnings.join(' ')).not.toMatch(/템포가 없어/);
  });
  it('둘째 part에만 있는 템포도 사용', () => {
    const p1 = `<part id="P1"><measure number="1">${attrs()}${N('C', 5, 4)}</measure></part>`;
    const p2 = `<part id="P2"><measure number="1">${attrs()}<sound tempo="66"/>${N('C', 3, 4)}</measure></part>`;
    const r = ok(enc(`${head}${partList(2)}${p1}${p2}</score-partwise>`));
    expect(r.value.score.tempos).toEqual([{ beat: 0, bpm: 66 }]);
  });
});

describe('리뷰 높음-6: MXL 압축 폭탄', () => {
  it('압축을 푼 크기가 한도를 넘으면 거부 (악보와 무관한 큰 항목은 풀지 않음)', () => {
    const container = '<container><rootfiles><rootfile full-path="s.musicxml"/></rootfiles></container>';
    const okXml = `${head}${partList(1)}<part id="P1"><measure number="1">${attrs()}${N('C', 4, 4)}</measure></part></score-partwise>`;
    const withJunk = zipSync({ 'META-INF/container.xml': strToU8(container), 's.musicxml': strToU8(okXml), 'junk.bin': new Uint8Array(MAX_UNZIPPED_BYTES + 10) }, { level: 9 });
    expect(parseMusicXmlBytes(withJunk).ok).toBe(true);
    const bomb = zipSync({ 'META-INF/container.xml': strToU8(container), 's.musicxml': new Uint8Array(MAX_UNZIPPED_BYTES + 10) }, { level: 9 });
    const r = parseMusicXmlBytes(bomb);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/너무 큽니다/);
  });
});

describe('리뷰 낮음: cue 음, 인코딩 선언', () => {
  it('<cue/> 음은 재생하지 않음', () => {
    const r = ok(enc(`${head}${partList(1)}<part id="P1"><measure number="1">${attrs()}${N('C', 4, 2, '', '<cue/>')}${N('D', 4, 2)}</measure></part></score-partwise>`));
    expect(r.value.score.notes.map((n) => n.midi)).toEqual([62]);
  });
  it('ISO-8859-1 인코딩 선언을 따름', () => {
    const text = `<?xml version="1.0" encoding="ISO-8859-1"?><score-partwise version="4.0"><work><work-title>Café</work-title></work>${partList(1)}<part id="P1"><measure number="1">${attrs()}${N('C', 4, 4)}</measure></part></score-partwise>`;
    const latin1 = Uint8Array.from(text, (c) => c.charCodeAt(0));
    expect(ok(latin1).value.score.title).toBe('Café');
  });
});
