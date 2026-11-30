import { Component, type ReactNode } from 'react';

/** 화면 오류(손상 데이터, 새 버전 배포 후 화면 조각 불러오기 실패 등)에서 흰 화면 대신 복구 방법을 보여 준다 */
export class ErrorBoundary extends Component<{ children: ReactNode; onReset: () => Promise<void> }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = /dynamically imported module|Failed to fetch|Loading chunk/i.test(error.message);
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-6" role="alert">
        <h1 className="text-screen font-semibold">✕ 화면을 표시하지 못했습니다</h1>
        <p className="text-body">
          {chunk ? '앱이 새 버전으로 바뀌었거나 인터넷 연결이 끊겨 화면 일부를 불러오지 못했습니다. 다시 불러와 주세요.' : '예상하지 못한 오류가 났습니다. 다시 불러와도 계속되면 저장된 데이터가 손상되었을 수 있습니다.'}
        </p>
        <p className="text-label text-ink-muted">{error.message}</p>
        <div className="flex flex-wrap gap-2">
          <button className="h-12 rounded-control bg-accent px-6 font-semibold text-on-accent" onClick={() => window.location.reload()}>다시 불러오기</button>
          {!chunk && (
            <button
              className="h-12 rounded-control border border-line px-5 text-err"
              onClick={async () => {
                if (!window.confirm('악보함·학습 기록·레슨 진행·설정을 모두 지우고 다시 시작할까요? 되돌릴 수 없습니다.')) return;
                await this.props.onReset();
                window.location.reload();
              }}
            >
              데이터 초기화 후 다시 시작
            </button>
          )}
        </div>
      </div>
    );
  }
}
