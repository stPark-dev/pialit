/**
 * Phase 0 S2 스파이크 (AU-06): Transport → 실제 Web Audio(OfflineAudioContext) 렌더 → onset 검출.
 * 메인 스레드 지연을 흉내 내려고 tick 간격에 무작위 지연(최대 100ms)을 넣는다.
 * 기대 시각은 코드와 독립적으로 손계산: 0~8박 120bpm(0.5초/박), 8박 이후 60bpm(1초/박).
 */
import { TempoMap } from '../src/core/playback/tempo-map';
import { Transport, type PlaybackEvent } from '../src/core/playback/transport';

async function run() {
  const sr = 48000;
  const ctx = new OfflineAudioContext(1, sr * 16, sr);
  const click = ctx.createBuffer(1, 64, sr);
  click.getChannelData(0).fill(1);

  let simNow = 0;
  let late = 0;
  const live: { src: AudioBufferSourceNode; when: number }[] = [];
  const events: PlaybackEvent[] = Array.from({ length: 16 }, (_, i) => ({
    id: `e${i}`, beat: i, durationBeats: 0.5, midi: 60, velocity: 1, hand: 'R' as const,
  }));
  const transport = new Transport(events, new TempoMap([{ beat: 0, bpm: 120 }, { beat: 8, bpm: 60 }]), {
    now: () => simNow,
    schedule: (n) => {
      const src = ctx.createBufferSource();
      src.buffer = click;
      src.connect(ctx.destination);
      if (n.when < simNow) late++;
      src.start(n.when);
      live.push({ src, when: n.when });
    },
    cancelAfter: (t) => {
      for (const l of live) if (l.when >= t) l.src.disconnect();
    },
  });

  // 결정적 의사난수 (재현 가능)
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  transport.play();
  const startAudio = transport.audioTimeAt(0);
  let maxGap = 0;
  while (simNow < 15) {
    const gap = 0.025 + (rand() < 0.15 ? rand() * 0.1 : 0);
    maxGap = Math.max(maxGap, gap);
    simNow += gap;
    transport.tick();
  }

  const buf = await ctx.startRendering();
  const data = buf.getChannelData(0);
  const onsets: number[] = [];
  for (let i = 1; i < data.length; i++) if (data[i]! > 0.5 && data[i - 1]! <= 0.5) onsets.push(i / sr);

  const expected = events.map((e) => startAudio + (e.beat <= 8 ? e.beat * 0.5 : 4 + (e.beat - 8)));
  const errorsMs = expected.map((t, i) => (onsets[i] === undefined ? Infinity : Math.abs(onsets[i]! - t) * 1000));
  (window as unknown as { __result: unknown }).__result = {
    sampleRate: sr, expectedCount: expected.length, onsetCount: onsets.length,
    maxErrorMs: Math.max(...errorsMs), maxTickGapMs: maxGap * 1000, scheduledCount: live.length, lateScheduled: late,
  };
}

run().catch((e) => ((window as unknown as { __error: string }).__error = String(e?.stack ?? e)));
