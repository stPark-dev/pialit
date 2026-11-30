/**
 * 자체 제작 MIDI 테스트 픽스처 생성기: npx tsx tools/fixtures/gen-midi.ts
 * 모든 출력물은 프로그램으로 만든 자체 제작 데이터다 (tests/fixtures/LICENSES.md).
 */
import { writeFileSync } from 'node:fs';
import ToneMidi from '@tonejs/midi';

const { Midi } = ToneMidi;
const OUT = 'tests/fixtures';

/** 양손 2트랙: 오른손 C장조 상행·하행, 왼손 C-G 5손가락 왕복. 120bpm, 4/4, 서스테인 페달 1회 */
function twoHandScale() {
  const midi = new Midi();
  midi.header.setTempo(120);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] });
  midi.header.keySignatures.push({ ticks: 0, key: 'C', scale: 'major' });
  const ppq = midi.header.ppq;
  const rh = midi.addTrack();
  rh.name = 'Right';
  rh.channel = 0;
  const up = [60, 62, 64, 65, 67, 69, 71, 72];
  [...up, ...[...up].reverse().slice(1)].forEach((m, i) =>
    rh.addNote({ midi: m, ticks: i * ppq, durationTicks: ppq - 10, velocity: 0.7 }));
  const lh = midi.addTrack();
  lh.name = 'Left';
  lh.channel = 1;
  [48, 50, 52, 53, 55, 53, 52, 50, 48].forEach((m, i) =>
    lh.addNote({ midi: m, ticks: i * ppq * 2, durationTicks: ppq * 2 - 10, velocity: 0.6 }));
  lh.addCC({ number: 64, value: 1, ticks: 0 });
  lh.addCC({ number: 64, value: 0, ticks: ppq * 4 });
  return midi;
}

/** 단일 트랙(Format 0 유사)에 양손 음이 섞인 곡 + 템포 변화 + 드럼 트랙 + 같은 음 겹침 */
function singleTrackMixed() {
  const midi = new Midi();
  midi.header.tempos.push({ ticks: 0, bpm: 90 }, { ticks: midi.header.ppq * 4, bpm: 60 });
  midi.header.update();
  const ppq = midi.header.ppq;
  const t = midi.addTrack();
  t.channel = 0;
  for (let i = 0; i < 8; i++) {
    t.addNote({ midi: 48 + (i % 3) * 2, ticks: i * ppq, durationTicks: ppq, velocity: 0.5 });
    t.addNote({ midi: 72 + (i % 4), ticks: i * ppq, durationTicks: ppq / 2, velocity: 0.8 });
  }
  t.addNote({ midi: 64, ticks: 0, durationTicks: ppq * 2, velocity: 0.5 });
  t.addNote({ midi: 64, ticks: ppq, durationTicks: ppq * 2, velocity: 0.5 });
  const drums = midi.addTrack();
  drums.channel = 9;
  drums.addNote({ midi: 36, ticks: 0, durationTicks: ppq, velocity: 1 });
  return midi;
}

/**
 * @tonejs/midi 2.0.28 인코더 버그 우회: 조표를 `keyIndex + 7`로 기록한다(올바른 값은 keyIndex - 7).
 * 생성된 바이트에서 조표 메타 이벤트(FF 59 02 sf mi)의 sf를 올바른 5도권 값으로 고친다.
 */
function fixKeySignature(bytes: Uint8Array, fifths: number): Uint8Array {
  const out = bytes.slice();
  for (let i = 0; i + 4 < out.length; i++) {
    if (out[i] === 0xff && out[i + 1] === 0x59 && out[i + 2] === 0x02) out[i + 3] = (fifths + 256) % 256;
  }
  return out;
}

writeFileSync(`${OUT}/two-hand-scale.mid`, fixKeySignature(twoHandScale().toArray(), 0));
writeFileSync(`${OUT}/single-track-mixed.mid`, singleTrackMixed().toArray());
process.stdout.write('ok\n');
