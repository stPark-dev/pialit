/** 백업 내보내기·복원·전체 초기화 (DATA-07) */
import { IdbLibrary } from '../adapters/storage/idb-library';
import { IdbLearning } from '../adapters/storage/idb-learning';
import { fromBase64, parseBackup, toBase64, type BackupV1 } from '../core/backup/backup';

export class BackupService {
  constructor(
    private readonly library: IdbLibrary,
    private readonly learning: IdbLearning,
    private readonly now: () => number = () => Date.now(),
  ) {}

  async exportJson(): Promise<string> {
    const songs = await this.library.list();
    const library = await Promise.all(
      songs.map(async (song) => {
        const [bytes, edits] = await Promise.all([this.library.getSource(song.id), this.library.getEdits(song.id)]);
        if (!bytes) throw new Error(`원본 파일이 없습니다: ${song.title}`);
        return { song, sourceBase64: toBase64(bytes), ...(edits ? { edits } : {}) };
      }),
    );
    const [settings, states, events, lessons, practice] = await Promise.all([
      this.learning.getSettings(),
      this.learning.getStates(),
      this.learning.listEvents(),
      this.learning.getLessonProgress(),
      this.learning.listPracticeLogs(),
    ]);
    const backup: BackupV1 = {
      app: 'pialit',
      version: 1,
      createdAt: this.now(),
      library,
      learning: { settings, items: Object.values(states), events, lessons: Object.values(lessons), practice },
    };
    return JSON.stringify(backup);
  }

  /**
   * 현재 데이터를 백업 내용으로 대체. 모든 항목을 먼저 검증하고,
   * 악보함·학습 기록을 각각 한 트랜잭션에서 지우고 채운다 (형식 오류·쓰기 실패 시 해당 DB는 이전 상태 그대로).
   */
  async importJson(text: string): Promise<void> {
    const r = parseBackup(text);
    if (!r.ok) throw new Error(r.error);
    const b = r.value;
    const settings = { ...(await this.learning.getSettings()), ...b.learning.settings };
    // 학습 기록을 먼저 바꾼다: 실패하면 악보함은 손대지 않는다
    await this.learning.replaceAll({ settings, items: b.learning.items, events: b.learning.events, lessons: b.learning.lessons, practice: b.learning.practice });
    await this.library.replaceAll(b.library.map((e) => ({ song: e.song, bytes: fromBase64(e.sourceBase64), edits: e.edits })));
  }

  async resetAll(): Promise<void> {
    await Promise.all([this.library.clearAll(), this.learning.clearAll()]);
  }
}
