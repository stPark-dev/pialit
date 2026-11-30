/** 리뷰 재현용 자체 제작 MusicXML 픽스처: npx tsx tools/fixtures/gen-review-xml.ts */
import { writeFileSync } from 'node:fs';

const head = (title: string, parts = 1) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0"><work><work-title>${title}</work-title></work><part-list>${Array.from({ length: parts }, (_, i) => `<score-part id="P${i + 1}"><part-name>P${i + 1}</part-name></score-part>`).join('')}</part-list>`;
const attrs = (clef = 'G', line = 2) => `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>${clef}</sign><line>${line}</line></clef></attributes>`;
const n = (step: string, oct: number, dur: number, type: string, extra = '') => `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration><voice>1</voice><type>${type}</type>${extra}</note>`;
const out = (name: string, xml: string) => writeFileSync(`tests/fixtures/${name}`, xml);

// 볼타: 1마디, 2마디(1번 괄호 + 되돌이), 3마디(2번 괄호), 4마디 — OSMD 커서 순서 [0,4,0,8,12]
out('review-volta.musicxml', head('Volta test') + `<part id="P1">
<measure number="1">${attrs()}${n('C', 5, 4, 'whole')}</measure>
<measure number="2"><barline location="left"><ending number="1" type="start"/></barline>${n('D', 5, 4, 'whole')}<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline></measure>
<measure number="3"><barline location="left"><ending number="2" type="start"/></barline>${n('E', 5, 4, 'whole')}<barline location="right"><ending number="2" type="discontinue"/></barline></measure>
<measure number="4">${n('F', 5, 4, 'whole')}</measure>
</part></score-partwise>\n`);

// 같은 음높이의 꾸밈음 + 본음
out('review-grace.musicxml', head('Grace test') + `<part id="P1"><measure number="1">${attrs()}<note><grace/><pitch><step>D</step><octave>5</octave></pitch><voice>1</voice><type>eighth</type></note>${n('D', 5, 4, 'whole')}</measure></part></score-partwise>\n`);

// 오른손·왼손이 다른 part, 오른손 2마디가 덜 채워짐
out('review-two-part.musicxml', head('Two part test', 2) +
  `<part id="P1"><measure number="1">${attrs()}${n('C', 5, 4, 'whole')}</measure><measure number="2">${n('D', 5, 2, 'half')}</measure><measure number="3">${n('E', 5, 4, 'whole')}</measure></part>` +
  `<part id="P2"><measure number="1">${attrs('F', 4)}${n('C', 3, 4, 'whole')}</measure><measure number="2">${n('D', 3, 4, 'whole')}</measure><measure number="3">${n('E', 3, 4, 'whole')}</measure></part></score-partwise>\n`);

// 600마디 × 4분음표 4개 = 2400개 위치 (커서 성능)
const steps = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
let body = '';
for (let m = 0; m < 600; m++) {
  body += `<measure number="${m + 1}">${m === 0 ? attrs() : ''}${[0, 1, 2, 3].map((i) => n(steps[(m * 4 + i) % 7]!, 5, 1, 'quarter')).join('')}</measure>`;
}
out('review-big.musicxml', head('Big test') + `<part id="P1">${body}</part></score-partwise>\n`);
process.stdout.write('ok\n');
