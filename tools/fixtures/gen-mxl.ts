/** minuet-excerpt.musicxml → minuet-excerpt.mxl (압축 MusicXML) 생성: npx tsx tools/fixtures/gen-mxl.ts */
import { readFileSync, writeFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';

const xml = readFileSync('tests/fixtures/minuet-excerpt.musicxml');
const container = `<?xml version="1.0" encoding="UTF-8"?>
<container><rootfiles><rootfile full-path="score/minuet.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>`;
writeFileSync('tests/fixtures/minuet-excerpt.mxl', zipSync({
  mimetype: strToU8('application/vnd.recordare.musicxml'),
  'META-INF/container.xml': strToU8(container),
  'score/minuet.musicxml': new Uint8Array(xml),
}));
process.stdout.write('ok\n');
