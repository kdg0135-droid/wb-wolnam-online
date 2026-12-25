import React from 'react';
import { ShieldAlert, AlertTriangle, X, Check, ArrowRight } from 'lucide-react';

interface RuleViolationModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  message: string;
  detail?: string;
  scoreDiff?: number;
  highlightText?: string;
}

export const RuleViolationModal: React.FC<RuleViolationModalProps> = ({
  isOpen,
  onClose,
  title,
  message,
  detail,
  scoreDiff,
  highlightText,
}) => {
  if (!isOpen) return null;

  // Auto-detect highlights if not explicitly provided
  const isSkipPenalty =
    highlightText?.includes('한 번 쉬기') ||
    title.includes('한 번 쉬기') ||
    title.includes('쉬기') ||
    message.includes('한 번 쉬기');

  // Auto-extract score difference if mentioned (e.g., "+3점", "더 높은 18점")
  const scoreDiffMatch =
    scoreDiff !== undefined
      ? scoreDiff
      : (() => {
          const m = title.match(/\+(\d+)점/) || message.match(/\+(\d+)점/);
          return m ? parseInt(m[1], 10) : undefined;
        })();

  const isStopDeclaration =
    title.includes('스톱') && (scoreDiffMatch !== undefined || title.includes('선언'));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-sm sm:max-w-md bg-neutral-900 border-2 border-red-500/80 rounded-2xl shadow-2xl shadow-red-950/60 overflow-hidden transform transition-all">
        {/* Compact Header */}
        <div className="bg-gradient-to-r from-red-600 to-rose-600 px-4 py-2.5 flex items-center justify-between text-white shadow-sm">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-200 shrink-0" />
            <span className="font-black text-sm tracking-wide">
              {title || '게임 룰 안내'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md hover:bg-white/20 active:bg-white/30 transition-colors text-white"
            title="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Minimal & High-Impact Content Body */}
        <div className="p-4 sm:p-5 space-y-3.5">
          {/* 🎯 사용자 핵심 요청 8: 중요한 정보(차이나는 점수, 한 번 쉬기 벌칙)만 크게 부각 */}
          {scoreDiffMatch !== undefined && scoreDiffMatch > 0 && (
            <div className="flex flex-col items-center justify-center py-2.5 px-3 rounded-xl bg-amber-950/60 border-2 border-amber-500 shadow-md">
              <span className="text-[11px] text-amber-300 font-bold uppercase tracking-wider">
                점수 차이
              </span>
              <div className="flex items-center gap-2 text-2xl sm:text-3xl font-black text-amber-400 font-mono tracking-tight my-0.5">
                <span>+{scoreDiffMatch}점 차이</span>
              </div>
              <span className="text-xs text-amber-200/90 font-medium">
                선공자보다 더 높은 점수로 스톱 발동!
              </span>
            </div>
          )}

          {isSkipPenalty && (
            <div className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-rose-950/70 border-2 border-rose-500 shadow-md">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 animate-pulse" />
              <span className="text-base sm:text-lg font-black text-rose-300 tracking-wide">
                '한 번 쉬기' 벌칙
              </span>
            </div>
          )}

          {/* Clean 1-2 sentence core reason */}
          <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-center">
            <p className="text-xs sm:text-sm font-semibold text-neutral-200 leading-snug whitespace-pre-line">
              {message}
            </p>
          </div>

          {/* Action button: Direct and fast confirmation */}
          <div className="pt-1">
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm bg-red-600 hover:bg-red-500 active:bg-red-700 text-white border border-red-400/80 shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>확인</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
