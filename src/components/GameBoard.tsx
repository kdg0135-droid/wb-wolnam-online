import React, { useState } from 'react';
import { BoardCell, BoardCoord, StoneColor, GamePhase } from '../types/game';
import { isStartingPoint, getValidNextStones } from '../engine/wbEngine';
import { HWAJEOM_POINTS } from '../data/presetBoards';

interface GameBoardProps {
  grid: BoardCell[][];
  currentPath: BoardCoord[];
  targetColor: StoneColor | null;
  phase: GamePhase;
  onStoneClick: (r: number, c: number) => void;
  onStoneSwap?: (from: BoardCoord, to: BoardCoord) => void;
  onCenterStoneRemove?: () => void;
  onHwajeomClick?: (r: number, c: number) => void;
  solutionPath?: BoardCoord[];
  solutionColor?: StoneColor | null;
  showSolution?: boolean;
  hwajeomConfig?: Record<string, 'horizontal' | 'vertical' | 'none'>;
  firstAttackerName?: string;
  currentBidScore?: number | null;
  /** Responsive cell size in px, computed by App from the available viewport area */
  cellSize?: number;
  /** Subtle coordinate margin (px) drawn around the grid when space permits */
  coordPad?: number;
}

export const GameBoard: React.FC<GameBoardProps> = ({
  grid,
  currentPath,
  targetColor,
  phase,
  onStoneClick,
  onStoneSwap,
  onCenterStoneRemove,
  onHwajeomClick,
  solutionPath = [],
  solutionColor = null,
  showSolution = false,
  hwajeomConfig = {},
  firstAttackerName = '선공자',
  currentBidScore = null,
  cellSize = 30,
  coordPad = 0,
}) => {
  const rows = grid.length;
  const cols = grid[0]?.length || 0;
  const is19x19 = rows === 19 && cols === 19;
  const isSetupMode = phase === 'SETUP';
  const isReadyToStart = phase === 'READY_TO_START';

  const centerR = Math.floor(rows / 2);
  const centerC = Math.floor(cols / 2);

  // Drag (desktop) and tap-to-swap (touch friendly) state during SETUP
  const [dragSource, setDragSource] = useState<BoardCoord | null>(null);
  const [selectedSwapStone, setSelectedSwapStone] = useState<BoardCoord | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  const cell = Math.max(10, Math.round(cellSize));
  const pad = Math.max(0, Math.round(coordPad));
  const boardWidth = cols * cell + pad * 2;
  const boardHeight = rows * cell + pad * 2;

  // When the solution is shown, highlights follow the color whose solution path is actually displayed.
  const focusColor: StoneColor | null =
    showSolution && solutionPath.length > 0 && solutionColor ? solutionColor : targetColor;

  // Find valid starting points if waiting for first stone or score entered during bidding
  const validStarts = React.useMemo(() => {
    if (phase !== 'REMOVAL_START_WAIT' && !(phase === 'BIDDING' && currentBidScore !== null)) return [];
    const starts: BoardCoord[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const stone = grid[r][c];
        if (stone && (focusColor === null || stone === focusColor) && isStartingPoint(grid, r, c)) {
          starts.push({ r, c });
        }
      }
    }
    return starts;
  }, [grid, phase, currentBidScore, focusColor, rows, cols]);

  // Find valid next stones if in REMOVING phase
  const validNext = React.useMemo(() => {
    if (phase !== 'REMOVING' || !focusColor) return [];
    return getValidNextStones(grid, currentPath, focusColor);
  }, [grid, currentPath, focusColor, phase]);

  // Path to render (either user's currentPath or the solution path)
  const isSolutionView = showSolution && solutionPath.length > 0;
  const activePath = isSolutionView ? solutionPath : currentPath;

  const handleCellClick = (r: number, c: number) => {
    // 1. Center stone removal initiation
    if (isReadyToStart) {
      if (r === centerR && c === centerC && onCenterStoneRemove) {
        onCenterStoneRemove();
      }
      return;
    }

    // 2. Setup mode: tap-to-swap / drag-to-swap stones or cycle Hwajeom patterns
    if (isSetupMode) {
      if (selectedSwapStone) {
        if (selectedSwapStone.r === r && selectedSwapStone.c === c) {
          setSelectedSwapStone(null);
        } else if (onStoneSwap) {
          onStoneSwap(selectedSwapStone, { r, c });
          setSelectedSwapStone(null);
        }
        return;
      }

      if (grid[r][c] !== null) {
        setSelectedSwapStone({ r, c });
      } else if (onHwajeomClick) {
        // Empty intersection: allow Hwajeom (star point) pattern cycling via App handler
        onHwajeomClick(r, c);
      }
      return;
    }

    // 3. Normal game stone click during removal
    onStoneClick(r, c);
  };

  const isPlayActive =
    phase === 'REMOVING' ||
    phase === 'REMOVAL_START_WAIT' ||
    (phase === 'BIDDING' && currentBidScore !== null);

  const coordFont = Math.max(8, Math.floor(pad * 0.62));

  return (
    <div className="relative flex flex-col items-center justify-center p-1.5 sm:p-2 bg-[#c8923d] rounded-2xl shadow-2xl border-2 sm:border-4 border-[#7d4c14] select-none">
      {/* Wooden board surface */}
      <div
        className="relative overflow-hidden rounded-lg shadow-2xl bg-[#deb867]"
        style={{ width: boardWidth, height: boardHeight, touchAction: 'manipulation' }}
      >
        {/* SVG Layer: Grid lines, coordinates, star points (화점), and red dotted path lines */}
        <svg
          className="absolute inset-0 pointer-events-none z-10"
          width={boardWidth}
          height={boardHeight}
        >
          {/* Subtle board coordinates (shown only when the cell is large enough) */}
          {pad > 0 && (
            <>
              {Array.from({ length: cols }).map((_, c) => (
                <text
                  key={`coord-c-${c}`}
                  x={pad + c * cell + cell / 2}
                  y={pad / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={coordFont}
                  fontWeight={700}
                  fill="#5b3a0c"
                  opacity={0.8}
                >
                  {c + 1}
                </text>
              ))}
              {Array.from({ length: rows }).map((_, r) => (
                <text
                  key={`coord-r-${r}`}
                  x={pad / 2}
                  y={pad + r * cell + cell / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={coordFont}
                  fontWeight={700}
                  fill="#5b3a0c"
                  opacity={0.8}
                >
                  {r + 1}
                </text>
              ))}
            </>
          )}

          {/* Horizontal grid lines */}
          {Array.from({ length: rows }).map((_, r) => (
            <line
              key={`h-${r}`}
              x1={pad + cell / 2}
              y1={pad + r * cell + cell / 2}
              x2={pad + boardWidth - pad - cell / 2}
              y2={pad + r * cell + cell / 2}
              stroke="#54360b"
              strokeWidth={cell < 22 ? 1 : 1.5}
            />
          ))}

          {/* Vertical grid lines */}
          {Array.from({ length: cols }).map((_, c) => (
            <line
              key={`v-${c}`}
              x1={pad + c * cell + cell / 2}
              y1={pad + cell / 2}
              x2={pad + c * cell + cell / 2}
              y2={pad + boardHeight - pad - cell / 2}
              stroke="#54360b"
              strokeWidth={cell < 22 ? 1 : 1.5}
            />
          ))}

          {/* Traditional Star Points (화점 - 바둑판 9개 화점) */}
          {is19x19 ? (
            HWAJEOM_POINTS.map((hw, i) => (
              <circle
                key={`hw-${i}`}
                cx={pad + hw.c * cell + cell / 2}
                cy={pad + hw.r * cell + cell / 2}
                r={Math.max(2, cell * 0.1)}
                fill="#422904"
              />
            ))
          ) : (
            <circle
              cx={pad + centerC * cell + cell / 2}
              cy={pad + centerR * cell + cell / 2}
              r={Math.max(2, cell * 0.1)}
              fill="#422904"
            />
          )}

          {/* Red dotted connection lines for the active removal path / solution */}
          {activePath.map((step, idx) => {
            if (idx === 0) return null;
            const prev = activePath[idx - 1];
            const x1 = pad + prev.c * cell + cell / 2;
            const y1 = pad + prev.r * cell + cell / 2;
            const x2 = pad + step.c * cell + cell / 2;
            const y2 = pad + step.r * cell + cell / 2;

            return (
              <g key={`path-${idx}`}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#ef4444"
                  strokeWidth={Math.max(2, Math.round(cell * 0.09))}
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </svg>

        {/* Stone Grid Interactive Layer */}
        <div
          className="absolute z-20 grid"
          style={{
            left: pad,
            top: pad,
            gridTemplateRows: `repeat(${rows}, ${cell}px)`,
            gridTemplateColumns: `repeat(${cols}, ${cell}px)`,
          }}
        >
          {grid.map((row, r) =>
            row.map((stone, c) => {
              const isCenter = r === centerR && c === centerC;
              const cellKey = `${r}-${c}`;
              const isHovered = hovered === cellKey;

              // Check if this cell is one of the 9 Hwajeom points
              const hwInfo = is19x19 ? HWAJEOM_POINTS.find((h) => h.r === r && h.c === c) : undefined;
              const isHwajeom = !!hwInfo;

              // Check if stone is in active path
              const pathIdx = activePath.findIndex((p) => p.r === r && p.c === c);
              const isRemovedPath = pathIdx !== -1;
              const stepNumber = pathIdx + 1;
              const isLastStep =
                isRemovedPath && !isSolutionView && currentPath.length > 0 && pathIdx === activePath.length - 1;

              // Selected for swap highlight (SETUP)
              const isSwapSelected = selectedSwapStone?.r === r && selectedSwapStone?.c === c;

              // Center Tengen stone removal trigger highlight in READY_TO_START phase
              const isCenterPrompt = isReadyToStart && isCenter && stone !== null;

              // Interactive checks
              const isValidStart = validStarts.some((p) => p.r === r && p.c === c);
              const isValidNextMove = validNext.some((p) => p.r === r && p.c === c);
              const isClickable =
                isCenterPrompt ||
                isSetupMode ||
                (isPlayActive && stone !== null);

              // 힌트 표시는 '정답 보기'가 켜져 있을 때만 (게임 중 무분별한 시작점 표시 금지)
              const showStartHighlight = showSolution && isValidStart;
              const showNextHighlight = showSolution && isValidNextMove;

              const stoneSize = Math.floor(cell * 0.86);
              const footprintSize = Math.floor(cell * (cell < 22 ? 0.92 : 0.78));
              const numTextClass = cell < 19 ? 'text-[8px]' : cell < 26 ? 'text-[10px]' : 'text-xs';

              return (
                <div
                  key={cellKey}
                  data-cell={`${r},${c}`}
                  data-stone={stone || ''}
                  draggable={isSetupMode && stone !== null}
                  onDragStart={(e) => {
                    if (isSetupMode && stone !== null) {
                      setDragSource({ r, c });
                      e.dataTransfer.setData('text/plain', `${r},${c}`);
                    }
                  }}
                  onDragOver={(e) => {
                    if (isSetupMode) {
                      e.preventDefault();
                    }
                  }}
                  onDrop={(e) => {
                    if (isSetupMode && onStoneSwap) {
                      e.preventDefault();
                      const from = dragSource;
                      if (from && (from.r !== r || from.c !== c)) {
                        onStoneSwap(from, { r, c });
                        setDragSource(null);
                        setSelectedSwapStone(null);
                      }
                    }
                  }}
                  onMouseEnter={() => setHovered(cellKey)}
                  onMouseLeave={() => setHovered((prev) => (prev === cellKey ? null : prev))}
                  onClick={() => handleCellClick(r, c)}
                  className={`relative flex items-center justify-center ${
                    isClickable ? 'cursor-pointer' : ''
                  }`}
                  style={{ width: cell, height: cell }}
                >
                  {/* Ready to Start: Center Tengen Stone Pulsing Target Halo */}
                  {isCenterPrompt && (
                    <div className="absolute inset-[-3px] rounded-full border-2 sm:border-4 border-amber-300 ring-2 sm:ring-4 ring-red-500 animate-ping z-40 pointer-events-none" />
                  )}

                  {/* Setup Mode: Selected for Swap Ring */}
                  {isSwapSelected && (
                    <div className="absolute inset-[2%] rounded-full border-2 border-amber-300 ring-2 ring-amber-400 animate-pulse z-30 pointer-events-none" />
                  )}

                  {/* Subtle hover ring on clickable stones (no loud rings on every stone) */}
                  {isHovered && isClickable && !isSwapSelected && !isCenterPrompt && stone !== null && (
                    <div
                      className={`absolute inset-[4%] rounded-full pointer-events-none z-30 ${
                        isSetupMode ? 'ring-2 ring-amber-200/80' : 'ring-2 ring-white/85'
                      }`}
                    />
                  )}

                  {/* Solution hint rings (only visible while '정답 보기' is ON) */}
                  {showStartHighlight && !isSolutionView && (
                    <div className="absolute inset-[4%] rounded-full border-2 border-amber-300 ring-2 ring-amber-400/60 animate-ping opacity-80 pointer-events-none" />
                  )}
                  {showNextHighlight && !isSolutionView && (
                    <div className="absolute inset-[4%] rounded-full border-2 border-emerald-400 ring-2 ring-emerald-400/70 animate-pulse pointer-events-none" />
                  )}

                  {/* Baduk Stone — kept clean during normal play */}
                  {stone && (
                    <div
                      className={`relative flex items-center justify-center rounded-full transition-all duration-150 ${
                        stone === 'black'
                          ? 'bg-gradient-to-br from-neutral-700 via-neutral-900 to-black text-white shadow-md shadow-black/70 border border-neutral-700/60'
                          : 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-neutral-900 shadow-md shadow-neutral-950/50 border border-neutral-300'
                      } ${
                        isRemovedPath
                          ? isLastStep
                            ? 'ring-2 ring-amber-300 scale-95 shadow-amber-400/50'
                            : 'ring-2 ring-red-500 scale-95 shadow-red-500/40'
                          : isCenterPrompt
                          ? 'ring-4 ring-amber-400 scale-110 shadow-lg shadow-amber-500/60'
                          : ''
                      }`}
                      style={{ width: stoneSize, height: stoneSize }}
                    >
                      {/* Subdued glossy reflection on stone top-left */}
                      <div
                        className="absolute top-1 left-1.5 rounded-full pointer-events-none opacity-40"
                        style={{
                          width: Math.max(4, Math.floor(cell * 0.28)),
                          height: Math.max(2, Math.floor(cell * 0.16)),
                          background: 'linear-gradient(to bottom, white, transparent)',
                        }}
                      />

                      {/* Ready-to-start Center Stone Label */}
                      {isCenterPrompt && (
                        <span
                          className={`font-black text-amber-300 animate-pulse z-20 text-center leading-none ${
                            cell < 28 ? 'text-[7px]' : 'text-[9px]'
                          }`}
                        >
                          천원
                          <br />
                          떼기
                        </span>
                      )}

                      {/* Sequence Number Label (①, 2, 3...) — solution view on-board stones */}
                      {isRemovedPath && (
                        <span
                          className={`font-bold font-mono text-center leading-none z-10 ${numTextClass} ${
                            stepNumber === 1
                              ? 'text-red-500 ring-1 ring-red-500 rounded-full flex items-center justify-center bg-white/90 shadow-sm'
                              : stone === 'black'
                              ? 'text-red-400 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]'
                              : 'text-red-600 drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]'
                          }`}
                          style={
                            stepNumber === 1
                              ? { width: Math.max(12, Math.floor(cell * 0.45)), height: Math.max(12, Math.floor(cell * 0.45)) }
                              : undefined
                          }
                        >
                          {stepNumber === 1 ? '①' : stepNumber}
                        </span>
                      )}

                      {/* Starting point indicator for unremoved valid starts (정답보기 활성화 시에만 표시) */}
                      {!isRemovedPath && showStartHighlight && !isCenterPrompt && (
                        <span
                          className={`font-bold text-amber-300 animate-pulse ${cell < 24 ? 'text-[7px]' : 'text-[9px]'}`}
                        >
                          시작
                        </span>
                      )}
                    </div>
                  )}

                  {/* Removed stone footprint marker (떼어낸 돌의 자리 및 순번 표시) */}
                  {!stone && isRemovedPath && (
                    <div
                      className={`relative flex items-center justify-center rounded-full border-2 border-dashed animate-in zoom-in-75 duration-200 z-20 pointer-events-none ${
                        isLastStep
                          ? 'bg-red-500/25 border-amber-300 ring-2 ring-amber-300/80 shadow-[0_0_10px_rgba(252,211,77,0.55)]'
                          : 'bg-red-500/15 border-red-500 shadow-xs'
                      }`}
                      style={{ width: footprintSize, height: footprintSize }}
                    >
                      <span className={`font-black font-mono text-center leading-none ${numTextClass} ${isLastStep ? 'text-amber-200' : 'text-red-500'}`}>
                        {stepNumber === 1 ? '①' : stepNumber}
                      </span>
                    </div>
                  )}

                  {/* Empty intersection in Setup mode */}
                  {!stone && !isRemovedPath && isSetupMode && (
                    <div
                      className={`rounded-full pointer-events-none transition-colors ${
                        isHwajeom
                          ? 'bg-amber-700/50 ring-1 ring-amber-200/70'
                          : 'bg-neutral-900/30 hover:bg-amber-400/60'
                      }`}
                      style={{ width: Math.max(4, cell * 0.22), height: Math.max(4, cell * 0.22) }}
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {phase === 'ROUND_FAILED' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/75 backdrop-blur-xs rounded-2xl z-30 animate-in fade-in duration-150 pointer-events-none">
          <div className="bg-neutral-900 border-2 border-rose-500 p-4 sm:p-5 rounded-2xl text-center shadow-2xl max-w-[85%] sm:max-w-xs space-y-2">
            <div className="inline-block px-3 py-1 rounded-full bg-rose-950/80 border border-rose-500 text-rose-300 font-black text-sm">
              '한 번 쉬기' 벌칙
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white">알떼기 실패</h2>
            <div className="text-xs text-amber-300 font-semibold">공격권이 상대방에게 이전됩니다.</div>
          </div>
        </div>
      )}
    </div>
  );
};
