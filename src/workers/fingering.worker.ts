import { fingerSong } from '../core/fingering/song-fingering';
import type { Finger, FingeringParams } from '../core/fingering/types';
import type { SongNote } from '../core/model/song';

self.onmessage = (e: MessageEvent<{ notes: SongNote[]; params: FingeringParams; scoreFingers?: Record<string, Finger>; userFingers?: Record<string, Finger> }>) => {
  try {
    self.postMessage({ ok: true, result: fingerSong(e.data.notes, e.data.params, e.data.scoreFingers ?? {}, e.data.userFingers ?? {}) });
  } catch (err) {
    self.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
