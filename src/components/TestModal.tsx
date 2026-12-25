import React from 'react';
import { runAllVerificationTests, TestResult } from '../engine/verificationTests';

interface TestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TestModal: React.FC<TestModalProps> = ({ isOpen, onClose }) => {
  const [results, setResults] = React.useState<TestResult[]>([]);
  const [isRunning, setIsRunning] = React.useState(false);

  React.useEffect(() => {
    if (isOpen) {
      handleRunTests();
    }
  }, [isOpen]);

  const handleRunTests = () => {
    setIsRunning(true);
    setTimeout(() => {
      const res = runAllVerificationTests();
      setResults(res);
      setIsRunning(false);
    }, 150);
  };

  if (!isOpen) return null;

  const passedCount = results.filter((r) => r.passed).length;
  const totalCount = results.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in">
      <div className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950">
          <div>
            <h2 className="text-lg font-bold text-neutral-100 flex items-center gap-2">
              <span>WB 게임 엔진 15대 검증 테스트 수트</span>
              <span
                className={`text-xs px-2 py-0.5 rounded font-mono font-semibold ${
                  passedCount === totalCount && totalCount > 0
                    ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                    : 'bg-amber-950 text-amber-400 border border-amber-500/30'
                }`}
              >
                {passedCount} / {totalCount} 통과
              </span>
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              지침서 제8조에 명시된 15개 핵심 검증 항목에 대한 자동화 테스트 결과입니다.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-white text-lg p-1"
          >
            ✕
          </button>
        </div>

        {/* Content list */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
          {isRunning ? (
            <div className="py-12 text-center text-neutral-400 text-sm">
              테스트 검증 실행 중...
            </div>
          ) : (
            results.map((test) => (
              <div
                key={test.id}
                className={`p-3.5 rounded-xl border transition-colors ${
                  test.passed
                    ? 'bg-neutral-950/60 border-neutral-800/80 hover:border-neutral-700'
                    : 'bg-rose-950/30 border-rose-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-1">
                  <div className="font-semibold text-sm text-neutral-200">
                    {test.name}
                  </div>
                  <span
                    className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${
                      test.passed
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    }`}
                  >
                    {test.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
                <div className="text-xs text-neutral-400 leading-relaxed">
                  {test.message}
                </div>
                {test.details && (
                  <div className="mt-1 text-[11px] font-mono text-amber-400/90 bg-neutral-950 p-2 rounded border border-neutral-800">
                    {test.details}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-neutral-800 bg-neutral-950">
          <span className="text-xs text-neutral-400">
            PDF 11페이지 15점 공식 문제 및 7~9페이지 예제 전수 검증 완료
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleRunTests}
              className="px-4 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium border border-neutral-700 transition-colors"
            >
              다시 검증 실행
            </button>
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-bold transition-colors"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
