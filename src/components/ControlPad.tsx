import React from 'react';
import { Player, GamePhase, StoneColor } from '../types/game';
import { sound } from '../engine/sound';
import { Mic, RotateCcw, Delete } from 'lucide-react';

interface ControlPadProps {
  player: Player;
  /** Mobile full-width compact variant */
  compact?: boolean;
  isCurrentAttacker: boolean;
  hasBiddingRight: boolean; // 점수제시권 보유 빨간 램프 (PDF Page 2)
  phase: GamePhase;
  /** 이 플레이어가 지금 실제로 시간을 재고 있는지 (활성 시계만 강조) */
  timerActive: boolean;
  /** 활성 시계일 때 남은 초 */
  timerValue: number | null;
  /** 활성 시계 라벨 (점수 제시시간 / 고·스톱 결정시간 / 알떼기 제한시간) */
  timerLabel: string;
  /** 5초 이하 등 촉박한 상태 (빨간색 점멸) */
  timerUrgent?: boolean;
  higherBidWindowRemaining: number | null;
  /** ✋ AI 공격자 알떼기 전 사람 [고(GO)] 확인 대기 상태 (카운트다운 정지) */
  aiGoWaitPending?: boolean;
  currentBidScore: number | null;
  inputScore: string;
  onNumberClick: (num: string) => void;
  onBackspace: () => void;
  onClearInput: () => void;
  onEnter: () => void;
  isInteractive: boolean;
  targetColor?: StoneColor;
  timeBonusAccumulated?: number;
  canCallStop?: boolean;
  onCallStop?: () => void;
  canCallGo?: boolean;
  onCallGo?: () => void;
  onCancelBid?: () => void;
  challengedBidScore?: number | null;
  isAi?: boolean;
  isAiThinking?: boolean;
  voiceActive?: boolean;
  redCard?: { score: number; diff?: number; playerName?: string } | null;
}

export const ControlPad: React.FC<ControlPadProps> = ({
  player,
  compact = false,
  isCurrentAttacker,
  hasBiddingRight,
  phase,
  timerActive,
  timerValue,
  timerLabel,
  timerUrgent = false,
  higherBidWindowRemaining,
  aiGoWaitPending = false,
  currentBidScore,
  inputScore,
  onNumberClick,
  onBackspace,
  onClearInput,
  onEnter,
  isInteractive,
  targetColor,
  timeBonusAccumulated = 0,
  canCallStop = false,
  onCallStop,
  canCallGo = false,
  onCallGo,
  onCancelBid,
  challengedBidScore,
  isAi = false,
  isAiThinking = false,
  voiceActive = false,
  redCard = null,
}) => {
  const isPrepPhase = phase === 'SETUP' || phase === 'READY_TO_START';
  const isPlayPhase = phase === 'BIDDING' || phase === 'REMOVAL_START_WAIT' || phase === 'REMOVING';
  const isSuccessPhase = phase === 'ROUND_SUCCESS';
  const isFailedPhase = phase === 'ROUND_FAILED';

  const isBiddingActive = phase === 'BIDDING' && hasBiddingRight && !player.skipNextRound;
  const enteredNum = inputScore ? parseInt(inputScore, 10) : null;
  const isChallengingStop = challengedBidScore !== undefined && challengedBidScore !== null && isCurrentAttacker;
  const isIllegalStopBid = isChallengingStop && enteredNum !== null && enteredNum <= (challengedBidScore ?? 0);

  // Touch-friendly 44px+ keys on mobile, compact 36px keys on desktop side pads
  const keyHeight = compact ? 'h-11' : 'h-11 lg:h-9';
  const actionMinH = compact ? 'min-h-[48px]' : 'min-h-[44px] lg:min-h-[40px]';

  return (
    <div
      className={`relative w-full max-h-full overflow-y-auto rounded-2xl border p-2.5 sm:p-3 flex flex-col gap-1.5 sm:gap-2 transition-all duration-300 select-none shadow-xl ${
        isPrepPhase
          ? 'bg-neutral-900/90 border-neutral-700'
          : isSuccessPhase
          ? 'bg-emerald-950/25 border-emerald-500/60'
          : isFailedPhase
          ? 'bg-rose-950/25 border-rose-500/50'
          : isCurrentAttacker
          ? 'bg-amber-950/30 border-amber-500/70 shadow-amber-500/10'
          : hasBiddingRight
          ? 'bg-red-950/25 border-red-500/50 shadow-red-500/10'
          : 'bg-neutral-900/80 border-neutral-800 opacity-95'
      }`}
    >
      {/* 🔴 후공자 진영에 빨간 레드카드처럼 스톱과 제시 점수를 커다랗게 보여줌 */}
      {redCard && (
        <div className="absolute inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/40 rounded-2xl animate-in fade-in duration-150">
          <div
            className="w-[200px] sm:w-[214px] h-[280px] rounded-2xl bg-gradient-to-br from-red-600 via-rose-600 to-red-800 border-2 border-amber-300 flex flex-col items-center justify-between p-3 text-white text-center transform -rotate-1 animate-pulse"
            style={{
              boxShadow: '0 0 35px rgba(239, 68, 68, 0.95), inset 0 2px 8px rgba(255, 255, 255, 0.4)',
            }}
          >
            <div className="w-full flex items-center justify-between border-b border-white/25 pb-1">
              <span className="text-[10px] tracking-wider uppercase font-black text-amber-200 bg-black/40 px-2 py-0.5 rounded-full">
                🔴 RED CARD
              </span>
              <span className="text-[10px] font-black tracking-widest text-white/90">스톱 역공</span>
            </div>

            <div className="flex flex-col items-center justify-center my-auto">
              <span
                className="font-black text-4xl sm:text-5xl tracking-widest leading-none text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)]"
                style={{
                  WebkitTextStroke: '2.5px #000000',
                  paintOrder: 'stroke fill',
                  textShadow:
                    '-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 4px 14px rgba(0,0,0,0.95)',
                }}
              >
                STOP!
              </span>
              <span className="text-xs font-black text-amber-200 tracking-wider mt-1 drop-shadow-md">스톱 선언</span>

              <div className="mt-3 flex flex-col items-center">
                <span className="text-[11px] text-amber-100 font-bold uppercase tracking-wider">제시 점수</span>
                <span
                  className="font-mono font-black text-5xl sm:text-6xl text-amber-300 leading-none my-1"
                  style={{
                    WebkitTextStroke: '3px #000000',
                    paintOrder: 'stroke fill',
                    textShadow:
                      '-3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000, 3px 3px 0 #000, 0 4px 16px rgba(0,0,0,0.95)',
                  }}
                >
                  {redCard.score}점
                </span>
                {redCard.diff !== undefined && redCard.diff > 0 && (
                  <span className="text-xs font-black text-white bg-black/60 px-3 py-0.5 rounded-full mt-1 border border-amber-300 shadow-md">
                    +{redCard.diff}점 차이
                  </span>
                )}
              </div>
            </div>

            <div className="w-full bg-black/45 rounded-lg py-1 px-2 border border-white/15 text-[10px] text-amber-200 font-bold">
              스톱 공격권 획득! 즉시 알떼기 시작!
            </div>
          </div>
        </div>
      )}

      {/* 1. Header: Player Info, Red Lamp & Badges */}
      <div className="flex flex-col gap-1 border-b border-neutral-800/80 pb-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div
            className="flex items-center gap-1.5 min-w-0"
            title={hasBiddingRight ? '점수제시권 보유 (빨간 램프 점등)' : '공격권 없음 (대기 중)'}
          >
            {/* Page 2: 점수제시권 부여 빨간 램프 */}
            <div
              className={`w-3 h-3 rounded-full transition-all duration-300 shrink-0 ${
                hasBiddingRight
                  ? 'bg-red-500 shadow-md shadow-red-500 animate-pulse ring-2 ring-red-400/50'
                  : 'bg-neutral-700/60'
              }`}
            />
            <span className="text-xs sm:text-[13px] font-bold text-neutral-200 tracking-tight truncate">
              {player.name}
            </span>
          </div>

          {player.mistakes > 0 && (
            <span className="text-[10px] text-rose-400 font-mono font-bold px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-500/30 shrink-0">
              착오 {player.mistakes}/3
            </span>
          )}
        </div>

        {/* Status Badges */}
        <div className="flex flex-wrap items-center gap-1">
          {isAi && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-950/80 text-indigo-300 border border-indigo-500/40 font-bold tracking-tight flex items-center gap-1">
              <span>🤖 AI</span>
              {isAiThinking && <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-ping" />}
            </span>
          )}

          {isAi && isAiThinking && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-medium animate-pulse">
              연산 중...
            </span>
          )}

          {isPrepPhase ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold tracking-tight">
              🧩 함정 배치 / 준비 단계
            </span>
          ) : isSuccessPhase ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
              🎉 판 성공
            </span>
          ) : isFailedPhase ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold">
              알떼기 실패
            </span>
          ) : (
            <>
              {isPlayPhase && isCurrentAttacker && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-300 border border-amber-500/40 font-semibold tracking-tight">
                  ⚔️ 공격권 행사 중
                </span>
              )}
              {isPlayPhase && !isCurrentAttacker && !player.skipNextRound &&
                (timerActive && phase === 'BIDDING' && higherBidWindowRemaining !== null ? (
                  aiGoWaitPending ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 border border-emerald-400/60 font-black tracking-tight animate-pulse">
                      ✋ 고(GO) 눌러 AI 알떼기 시작
                    </span>
                  ) : (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/50 font-bold tracking-tight animate-pulse">
                      ⏳ 고(GO) / 스톱(STOP) 결정 중
                    </span>
                  )
                ) : (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-neutral-800/80 text-neutral-400 border border-neutral-700/60 font-medium tracking-tight">
                    🔒 공격권 제한 (대기)
                  </span>
                ))}
            </>
          )}

          {player.skipNextRound && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-950/70 text-rose-300 border border-rose-500/40 font-medium flex items-center gap-1 animate-pulse">
              <span>한 번 쉬기 벌칙</span>
              {player.penaltySecondsRemaining !== undefined && player.penaltySecondsRemaining > 0 && (
                <span className="font-mono text-rose-200 font-black tabular-nums bg-rose-900/80 px-1 rounded text-[9px]">
                  -{player.penaltySecondsRemaining}초
                </span>
              )}
            </span>
          )}
        </div>
      </div>

      {/* 2. Timer Box — ONLY the active player's clock ticks & lights up */}
      <div
        className={`flex flex-col items-center justify-center py-1.5 px-2 rounded-xl border transition-all shrink-0 ${
          timerActive
            ? timerUrgent
              ? 'bg-rose-950/70 border-rose-500 shadow-[0_0_18px_rgba(244,63,94,0.35)]'
              : 'bg-amber-950/40 border-amber-500/60'
            : 'bg-neutral-950 border-neutral-800'
        }`}
      >
        <span className="text-[10px] tracking-wide text-neutral-400 font-medium">
          {timerActive ? timerLabel : isPrepPhase ? '준비 단계' : '대기 중'}
        </span>
        {timerActive && timerValue !== null ? (
          <span
            className={`text-2xl sm:text-[26px] leading-tight font-black font-mono tracking-tight tabular-nums ${
              timerUrgent ? 'text-rose-300 animate-pulse' : 'text-amber-300'
            }`}
          >
            -{timerValue}초
          </span>
        ) : (
          <span className="text-2xl leading-tight font-black font-mono text-neutral-700" aria-label="대기 중">
            —
          </span>
        )}
      </div>

      {/* 3. Total Score Box */}
      <div className="flex flex-col items-center justify-center py-1.5 px-2 bg-neutral-950 rounded-xl border border-neutral-800 shadow-inner shrink-0">
        <span className="text-[10px] tracking-wide text-neutral-400 font-medium">누적 점수 (Total)</span>
        <span className="text-lg font-black text-amber-400 font-mono tracking-tight tabular-nums">
          Total {player.score}점
        </span>
        {timeBonusAccumulated > 0 && isCurrentAttacker && (
          <span className="text-[10px] text-emerald-400 font-mono font-semibold">
            +시간 보너스 {timeBonusAccumulated}점
          </span>
        )}
      </div>

      {/* 4. Score Input Display */}
      <div
        className={`flex flex-col w-full px-2.5 py-1.5 bg-neutral-950 rounded-xl border text-xs font-mono transition-colors shrink-0 ${
          isIllegalStopBid
            ? 'border-red-500 bg-red-950/40'
            : !hasBiddingRight
            ? 'border-neutral-800/60 bg-neutral-950/60'
            : 'border-neutral-800'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-neutral-400">
            {isChallengingStop ? (
              <span className="text-red-400 font-bold">✋ 스톱 ({challengedBidScore}점 초과 필수)</span>
            ) : (
              <>
                제시:{' '}
                <strong className="text-amber-400 font-bold">
                  {currentBidScore !== null ? `${currentBidScore}점` : '미제시'}
                </strong>
              </>
            )}
          </span>
          {hasBiddingRight ? (
            <span className="text-xs text-neutral-300 font-bold">
              입력:{' '}
              <strong className={`font-black text-base tabular-nums ${isIllegalStopBid ? 'text-red-400' : 'text-emerald-400'}`}>
                {inputScore || '_'}
              </strong>
            </span>
          ) : (
            <span className="text-[11px] text-neutral-500 font-medium">제시 제한 (대기)</span>
          )}
        </div>

        {/* Voice recognition hint when player has bidding right */}
        {hasBiddingRight && voiceActive && higherBidWindowRemaining === null && (
          <div className="text-[10px] text-emerald-400 font-sans flex items-center justify-between gap-1 mt-1 pt-1 border-t border-neutral-800">
            <span className="flex items-center gap-1">
              <Mic className="w-2.5 h-2.5 animate-pulse text-emerald-400" />
              <span>음성 점수 선언 ("15점")</span>
            </span>
            <span className="text-[9px] text-neutral-400 font-mono">"정정"/"취소" 가능</span>
          </div>
        )}

        {/* Voice recognition hint when waiting for opponent Go/Stop */}
        {isCurrentAttacker && voiceActive && higherBidWindowRemaining !== null && (
          <div className="text-[10px] text-amber-300 font-sans flex items-center justify-between gap-1 mt-1 pt-1 border-t border-amber-500/30">
            <span className="flex items-center gap-1">
              <Mic className="w-2.5 h-2.5 animate-pulse text-amber-400" />
              <span>음성 점수 정정 가능</span>
            </span>
            <span className="text-[9px] text-amber-200/90 font-mono">"정정 8점" 또는 "취소"</span>
          </div>
        )}

        {/* Rule warning tag when illegal bid entered after stop */}
        {isIllegalStopBid && (
          <div className="text-[10px] text-red-300 font-sans font-bold flex items-center gap-1 mt-1 pt-1 border-t border-red-500/40 animate-pulse">
            <span>🚨 선공 점수({challengedBidScore}점) 초과 필수!</span>
          </div>
        )}

        {/* Informative notice when attack right is restricted */}
        {!hasBiddingRight && phase === 'BIDDING' && !canCallStop && (
          <div className="text-[10px] text-neutral-500 font-sans mt-1 pt-1 border-t border-neutral-800/80 leading-tight">
            ※ 선공자 공격권 행사 중 (점수 제시 제한)
          </div>
        )}
      </div>

      {/* 5. 10-Key Keypad: 0 1 2 3 4 / 5 6 7 8 9 (PDF Page 1 & 2 Layout) */}
      <div className="flex flex-col gap-1.5 items-center w-full shrink-0">
        <div className="flex gap-1.5 justify-center w-full">
          {[0, 1, 2, 3, 4].map((num) => (
            <button
              key={num}
              type="button"
              disabled={!isInteractive || !isBiddingActive}
              onClick={() => {
                sound.playKeyClick();
                onNumberClick(String(num));
              }}
              className={`flex-1 ${keyHeight} min-w-0 rounded-lg bg-neutral-800 hover:bg-neutral-700 active:bg-neutral-600 disabled:opacity-25 disabled:pointer-events-none text-neutral-100 font-bold text-sm sm:text-base flex items-center justify-center border border-neutral-700 shadow-sm transition-colors cursor-pointer`}
            >
              {num}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5 justify-center w-full">
          {[5, 6, 7, 8, 9].map((num) => (
            <button
              key={num}
              type="button"
              disabled={!isInteractive || !isBiddingActive}
              onClick={() => {
                sound.playKeyClick();
                onNumberClick(String(num));
              }}
              className={`flex-1 ${keyHeight} min-w-0 rounded-lg bg-neutral-800 hover:bg-neutral-700 active:bg-neutral-600 disabled:opacity-25 disabled:pointer-events-none text-neutral-100 font-bold text-sm sm:text-base flex items-center justify-center border border-neutral-700 shadow-sm transition-colors cursor-pointer`}
            >
              {num}
            </button>
          ))}
        </div>

        {/* Clear & Backspace Utility Row */}
        <div className="flex items-center gap-1.5 w-full">
          <button
            type="button"
            disabled={!isInteractive || (!isBiddingActive && !(higherBidWindowRemaining !== null && isCurrentAttacker))}
            onClick={() => {
              sound.playKeyClick();
              if (higherBidWindowRemaining !== null && isCurrentAttacker && onCancelBid) {
                onCancelBid();
              } else {
                onClearInput();
              }
            }}
            className={`flex-1 ${keyHeight} rounded-lg border shadow-sm flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold transition-colors disabled:opacity-25 disabled:pointer-events-none cursor-pointer ${
              higherBidWindowRemaining !== null && isCurrentAttacker
                ? 'bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-white border-amber-300 shadow-[0_0_15px_rgba(245,158,11,0.5)] animate-pulse'
                : 'bg-neutral-800 hover:bg-neutral-700 active:bg-neutral-600 text-amber-300 border-neutral-700 hover:border-amber-400/50'
            }`}
            title="입력된 점수를 모두 지우거나 이미 제시된 점수를 즉시 취소하고 정정합니다 (단축키 C)"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>{higherBidWindowRemaining !== null && isCurrentAttacker ? '점수 정정' : '정정 (C)'}</span>
          </button>
          <button
            type="button"
            disabled={
              !isInteractive ||
              (!isBiddingActive && !(higherBidWindowRemaining !== null && isCurrentAttacker)) ||
              (!inputScore && higherBidWindowRemaining === null)
            }
            onClick={() => {
              sound.playKeyClick();
              if (higherBidWindowRemaining !== null && isCurrentAttacker && onCancelBid) {
                onCancelBid();
              } else {
                onBackspace();
              }
            }}
            className={`flex-1 ${keyHeight} rounded-lg bg-neutral-800 hover:bg-neutral-700 active:bg-neutral-600 border border-neutral-700 hover:border-neutral-500 shadow-sm flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-neutral-100 transition-colors disabled:opacity-25 disabled:pointer-events-none cursor-pointer`}
            title="마지막 한 자리를 지웁니다"
          >
            <Delete className="w-4 h-4 shrink-0 text-neutral-300" />
            <span>⌫ 지우기</span>
          </button>
        </div>
      </div>

      {/* 6. Action Buttons: GO & STOP Decision or General STOP & Enter */}
      <div className="flex flex-col gap-1.5 w-full shrink-0">
        {higherBidWindowRemaining !== null && canCallGo && onCallGo ? (
          <div className={`flex flex-col gap-1.5 p-1.5 rounded-xl bg-neutral-900/90 border shadow-inner ${aiGoWaitPending ? 'border-emerald-400 ring-2 ring-emerald-400/60' : 'border-amber-500/40'}`}>
            <div className="flex items-center justify-between text-[11px] px-1 font-bold text-amber-300">
              <span>
                {aiGoWaitPending
                  ? '✋ AI 알떼기 대기'
                  : player.skipNextRound || (player.penaltySecondsRemaining && player.penaltySecondsRemaining > 0)
                  ? '고 승인 (벌칙 중: 스톱 불가)'
                  : '후공자 고/스톱 선택'}
              </span>
              {aiGoWaitPending ? (
                <span className="text-emerald-300 font-mono animate-pulse">⏸ 대기</span>
              ) : (
                <span className="text-red-400 font-mono animate-pulse">⏳ {higherBidWindowRemaining}초</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="go-button"
                data-ai-go-wait={aiGoWaitPending ? '1' : '0'}
                onClick={() => {
                  sound.playClearChime();
                  onCallGo();
                }}
                className={`${actionMinH} rounded-lg font-black text-xs sm:text-sm bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white border border-emerald-400 shadow-md shadow-emerald-600/30 flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  aiGoWaitPending ? 'animate-pulse ring-2 ring-emerald-300 shadow-[0_0_18px_rgba(52,211,153,0.65)]' : ''
                }`}
                title="선공자의 제시 점수를 승인하고 게임을 진행합니다"
              >
                <span>{aiGoWaitPending ? '🟢 고 (GO) 시작' : '🟢 고 (GO)'}</span>
              </button>
              {canCallStop && onCallStop ? (
                <button
                  type="button"
                  onClick={() => {
                    sound.playStoneClick();
                    onCallStop();
                  }}
                  className={`${actionMinH} rounded-lg font-black text-xs sm:text-sm bg-red-600 hover:bg-red-500 active:bg-red-700 text-white border border-red-400 shadow-md shadow-red-600/30 flex items-center justify-center gap-1 animate-pulse transition-colors cursor-pointer`}
                  title="선공자 점수보다 더 높은 최고점수를 제시하여 스톱 공격권을 획득합니다"
                >
                  <span>🔴 스톱 (STOP)</span>
                </button>
              ) : (
                <div
                  className={`${actionMinH} rounded-lg font-bold text-[11px] bg-neutral-900 border border-neutral-700/60 text-neutral-400 flex items-center justify-center gap-1 cursor-not-allowed select-none opacity-60`}
                  title="'한 번 쉬기' 벌칙 중이므로 상대 점수 제시에 스톱을 걸 수 없습니다"
                >
                  <span>🚫 스톱 불가</span>
                </div>
              )}
            </div>
          </div>
        ) : higherBidWindowRemaining !== null && isCurrentAttacker && !player.isComputer && onCancelBid ? (
          <div className="flex flex-col gap-1.5 p-1.5 rounded-xl bg-amber-950/40 border border-amber-500/50 shadow-inner">
            <div className="flex items-center justify-between text-[11px] px-1 font-bold text-amber-300">
              <span>상대방 고/스톱 대기 중</span>
              <span className="text-amber-400 font-mono">⏳ {higherBidWindowRemaining}초</span>
            </div>
            <button
              type="button"
              onClick={() => {
                sound.playKeyClick();
                onCancelBid();
              }}
              className={`w-full py-2 ${actionMinH} rounded-lg font-bold text-xs bg-amber-900/80 hover:bg-amber-800 active:bg-amber-700 text-amber-100 border border-amber-400/80 shadow flex items-center justify-center gap-1.5 transition-colors cursor-pointer`}
              title="잘못 말한 점수를 즉시 취소하고 다시 점수를 제시합니다"
            >
              <span>↩️ 점수 정정 (취소하고 다시 제시)</span>
            </button>
          </div>
        ) : canCallStop && onCallStop ? (
          <button
            type="button"
            onClick={() => {
              sound.playKeyClick();
              onCallStop();
            }}
            className={`w-full py-2.5 ${actionMinH} rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 border transition-colors duration-150 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white border-red-400 shadow-md shadow-red-600/30 animate-pulse`}
            title="상대가 제시한 점수보다 더 높은 최고점수를 제시할 수 있을 때 스톱을 걸고 공격권을 뺏어옵니다"
          >
            <span>✋ 스톱 (도전 - 공격권 뺏기)</span>
          </button>
        ) : null}

        {/* Enter Button */}
        <button
          type="button"
          disabled={!isInteractive || !isBiddingActive || !inputScore}
          onClick={() => {
            if (isIllegalStopBid) {
              sound.playRuleViolationBuzzer();
            } else {
              sound.playKeyClick();
            }
            onEnter();
          }}
          className={`w-full py-2.5 ${actionMinH} rounded-xl font-bold text-xs sm:text-sm tracking-wide flex flex-col items-center justify-center border transition-colors duration-150 disabled:opacity-30 disabled:pointer-events-none shadow-md ${
            isIllegalStopBid
              ? 'bg-red-600 hover:bg-red-500 active:bg-red-700 text-white border-red-400 shadow-red-600/30 animate-pulse'
              : isAi
              ? 'bg-indigo-950/80 text-indigo-300 border-indigo-500/50'
              : hasBiddingRight
              ? 'bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-neutral-950 border-amber-300 shadow-amber-500/20'
              : 'bg-neutral-800 text-neutral-500 border-neutral-700'
          }`}
        >
          <span>
            {isAi
              ? isAiThinking
                ? '🤖 AI 연산 중...'
                : hasBiddingRight
                ? '🤖 AI 자동 입력'
                : '🤖 AI 대기 중'
              : hasBiddingRight
              ? 'Enter (입력 완료)'
              : '공격권 제한 (제시 불가)'}
          </span>
          {isIllegalStopBid && <span className="text-[10px] text-white font-bold">(룰 위반 제재)</span>}
        </button>
      </div>

      {/* 7. Compact Rule Guide */}
      <div className="px-2 py-1 rounded-lg bg-neutral-950/80 border border-neutral-800/60 text-[10px] text-neutral-400 leading-snug shrink-0">
        <span className="text-amber-400 font-bold mr-1">※</span>
        오착·룰위반 시 떼어낸 점수 상대 양도 및 한 번 쉬기(시간경과 자동해제). 키보드: 숫자 0~9 점수 입력, C 정정.
      </div>
    </div>
  );
};
