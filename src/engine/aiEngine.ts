import { BoardCell, BoardCoord, StoneColor } from '../types/game';
import {
  analyzeBoardMaxScore,
  getValidNextStones,
  STONE_SCORES,
} from './wbEngine';

export type AiDifficulty = 'easy' | 'medium' | 'master';

export interface AiDecision {
  targetScore: number;
  plannedPath: BoardCoord[];
  maxPossibleScore: number;
}

/**
 * Finds a valid contiguous removal path of stones of `color` on `board`
 * that achieves exactly `targetScore` points.
 */
export function findPathForScore(
  board: BoardCell[][],
  color: StoneColor,
  targetScore: number,
  timeBudgetMs = 90
): BoardCoord[] | null {
  const stoneScore = STONE_SCORES[color];
  if (targetScore <= 0 || targetScore % stoneScore !== 0) {
    return null;
  }
  const targetCount = targetScore / stoneScore;

  const startStones = getValidNextStones(board, [], color);
  if (startStones.length === 0) return null;

  const startTime = Date.now();
  let foundPath: BoardCoord[] | null = null;
  let steps = 0;
  const maxSteps = 35000;

  function dfs(currentPath: BoardCoord[]): boolean {
    steps++;
    if (steps > maxSteps || Date.now() - startTime > timeBudgetMs) {
      return false;
    }

    if (currentPath.length === targetCount) {
      foundPath = [...currentPath];
      return true;
    }

    const nextStones = getValidNextStones(board, currentPath, color);
    for (const next of nextStones) {
      currentPath.push(next);
      if (dfs(currentPath)) return true;
      currentPath.pop();
    }
    return false;
  }

  for (const start of startStones) {
    if (Date.now() - startTime > timeBudgetMs) break;
    if (dfs([start])) {
      return foundPath;
    }
  }

  return null;
}

/**
 * Calculates AI's proposed bid score and pre-plans a removal path.
 */
export function computeAiBid(
  board: BoardCell[][],
  color: StoneColor,
  difficulty: AiDifficulty,
  minScoreToBeat?: number | null
): AiDecision {
  const analysis = analyzeBoardMaxScore(board, color, 80);
  const stoneScore = STONE_SCORES[color];
  const maxPossible = analysis.maxScore;

  // If no stones can be removed
  if (maxPossible <= 0 || analysis.allBestPaths.length === 0) {
    const fallbackScore = stoneScore;
    return {
      targetScore: fallbackScore,
      plannedPath: [],
      maxPossibleScore: 0,
    };
  }

  // If AI must beat a previous bid (e.g., after STOP challenge)
  if (minScoreToBeat !== undefined && minScoreToBeat !== null && minScoreToBeat > 0) {
    let requiredScore = minScoreToBeat + 1;
    // Align with stone parity (white must be even)
    if (requiredScore % stoneScore !== 0) {
      requiredScore += stoneScore - (requiredScore % stoneScore);
    }

    if (requiredScore <= maxPossible) {
      // AI can challenge and beat the score
      const path = findPathForScore(board, color, maxPossible) || analysis.bestPathSample;
      return {
        targetScore: maxPossible,
        plannedPath: path,
        maxPossibleScore: maxPossible,
      };
    } else {
      // Even max possible cannot beat, return maxPossible as best effort
      return {
        targetScore: maxPossible,
        plannedPath: analysis.bestPathSample,
        maxPossibleScore: maxPossible,
      };
    }
  }

  // Normal bidding based on difficulty
  let targetScore = maxPossible;
  if (difficulty === 'easy') {
    // 50% to 70% of max
    const ratio = 0.5 + Math.random() * 0.2;
    let approx = Math.max(stoneScore, Math.floor((maxPossible * ratio) / stoneScore) * stoneScore);
    if (approx % stoneScore !== 0) approx = stoneScore;
    targetScore = Math.min(maxPossible, approx);
  } else if (difficulty === 'medium') {
    // 80% to 95% of max
    const ratio = 0.8 + Math.random() * 0.15;
    let approx = Math.max(stoneScore, Math.floor((maxPossible * ratio) / stoneScore) * stoneScore);
    if (approx % stoneScore !== 0) approx = stoneScore;
    targetScore = Math.min(maxPossible, approx);
  } else {
    // Master: 100% optimal max achievable score
    targetScore = maxPossible;
  }

  // Ensure parity (white must be even)
  if (targetScore % stoneScore !== 0) {
    targetScore = Math.floor(targetScore / stoneScore) * stoneScore;
  }
  if (targetScore <= 0) targetScore = stoneScore;

  // Find a verified path for this targetScore
  let path = findPathForScore(board, color, targetScore);
  if (!path) {
    // If exact path for lower score failed, use the best path sample truncated to length
    const neededLen = targetScore / stoneScore;
    if (analysis.bestPathSample.length >= neededLen) {
      path = analysis.bestPathSample.slice(0, neededLen);
    } else {
      path = analysis.bestPathSample;
      targetScore = path.length * stoneScore;
    }
  }

  return {
    targetScore,
    plannedPath: path || analysis.bestPathSample,
    maxPossibleScore: maxPossible,
  };
}

/**
/**
 * Determines whether the AI should call "STOP" (스톱) when the opponent bids `humanScore`.
 * 사용자 요청: 선공자가 점수 제시 시 제시한 점수보다 더 많이 나올 수 있는 점수가 있다면 스톱으로 반드시 제재
 */
export function evaluateAiStopDecision(
  board: BoardCell[][],
  color: StoneColor,
  humanScore: number,
  difficulty: AiDifficulty
): { shouldStop: boolean; potentialScore: number } {
  const analysis = analyzeBoardMaxScore(board, color, 120);
  const maxPossible = analysis.maxScore;
  const stoneScore = STONE_SCORES[color];

  // If human score is already equal or higher than max, AI cannot beat it
  if (humanScore >= maxPossible) {
    return { shouldStop: false, potentialScore: maxPossible };
  }

  const gap = maxPossible - humanScore;
  // If gap is too small to beat legally with stone increment
  if (gap < stoneScore) {
    return { shouldStop: false, potentialScore: maxPossible };
  }

  // 사용자 규칙: 바둑판에서 더 높은 점수가 나올 수 있으면 스톱으로 제재!
  // master 및 medium 모드는 100% 확실하게 스톱 제재 발동
  let shouldStop = true;
  if (difficulty === 'easy') {
    // 초급 모드에서도 85% 확률로 스톱 발동
    shouldStop = Math.random() < 0.85;
  }

  return { shouldStop, potentialScore: maxPossible };
}

/**
 * Evaluates both Black and White potential max scores on the board
 */
export function getOverallBoardMaxScore(board: BoardCell[][]) {
  const blackAnalysis = analyzeBoardMaxScore(board, 'black', 150);
  const whiteAnalysis = analyzeBoardMaxScore(board, 'white', 150);
  const isWhiteBetter = whiteAnalysis.maxScore > blackAnalysis.maxScore;
  return {
    bestColor: (isWhiteBetter ? 'white' : 'black') as StoneColor,
    maxScore: Math.max(blackAnalysis.maxScore, whiteAnalysis.maxScore),
    bestAnalysis: isWhiteBetter ? whiteAnalysis : blackAnalysis,
    blackAnalysis,
    whiteAnalysis,
  };
}
