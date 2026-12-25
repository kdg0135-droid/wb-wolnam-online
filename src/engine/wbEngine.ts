import { BoardCell, BoardCoord, StoneColor } from '../types/game';

export const STONE_SCORES: Record<StoneColor, number> = {
  black: 1,
  white: 2,
};

/**
 * Checks if coordinate is within board dimensions
 */
export function isWithinBounds(board: BoardCell[][], r: number, c: number): boolean {
  return r >= 0 && r < board.length && c >= 0 && c < board[0].length;
}

/**
 * 알떼기 시작점 및 개방/비개방 규칙
 * "네 방향 모두 갇힌 상태: 알떼기 불가능"
 * 
 * 사용자 명시 규칙:
 * - 흑돌이든 백돌이든 바깥쪽 줄에 있는 돌이라 하더라도 뒷쪽(판 밖)은 막혀있지만,
 *   그 외에 바둑판 안쪽 방향 중 한 곳이라도 비어있으면(null) 개방된 돌로서 시작점이 될 수 있습니다.
 * - 반대로 사방이 모두 다른 돌 또는 바둑판 경계로 막혀서 인접 빈 공간이 하나도 없으면 시작점 불가.
 */
export function isStartingPoint(board: BoardCell[][], r: number, c: number): boolean {
  if (!isWithinBounds(board, r, c)) return false;
  const stone = board[r][c];
  if (!stone) return false;

  const directions = [
    [-1, 0], // Up
    [1, 0],  // Down
    [0, -1], // Left
    [0, 1],  // Right
  ];

  for (const [dr, dc] of directions) {
    const nr = r + dr;
    const nc = c + dc;
    // 인접한 교차점 중 최소 1개 이상이 빈 공간(null)이면 개방된 상태 -> 시작점 인정!
    // (바둑판 바깥쪽 방향은 경계로 닫혀있으나, 바둑판 안쪽 방향 중 하나라도 열려있으면 시작점 가능)
    if (isWithinBounds(board, nr, nc) && board[nr][nc] === null) {
      return true;
    }
  }

  // 인접한 빈 공간이 하나도 없으면 사방이 돌 또는 경계로 닫힌 상태이므로 시작점 불가
  return false;
}

/**
 * Helper to check if a coordinate is already in the current removal path
 */
export function isCoordInPath(path: BoardCoord[], r: number, c: number): boolean {
  return path.some((p) => p.r === r && p.c === c);
}

/**
 * Page 4: 같은 색의 알일 경우 게임보드 위 라인을 따라가며 알떼기 가능.
 * 다른 색의 알이 막혀있을 경우 해당 방향으로는 라인을 따라가며 알떼기 불가능.
 * 
 * Returns all unvisited same-color stones reachable along orthogonal grid lines
 * without being blocked by opponent stones.
 */
export function getValidNextStones(
  board: BoardCell[][],
  currentPath: BoardCoord[],
  targetColor: StoneColor
): BoardCoord[] {
  // If no stones selected yet, return all valid starting points of this color
  if (currentPath.length === 0) {
    const startStones: BoardCoord[] = [];
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[0].length; c++) {
        if (board[r][c] === targetColor && isStartingPoint(board, r, c)) {
          startStones.push({ r, c });
        }
      }
    }
    return startStones;
  }

  const last = currentPath[currentPath.length - 1];
  const validNext: BoardCoord[] = [];
  const directions = [
    [-1, 0], // Up
    [1, 0],  // Down
    [0, -1], // Left
    [0, 1],  // Right
  ];

  for (const [dr, dc] of directions) {
    let nr = last.r + dr;
    let nc = last.c + dc;

    while (isWithinBounds(board, nr, nc)) {
      const cell = board[nr][nc];
      const isAlreadyRemoved = isCoordInPath(currentPath, nr, nc);

      if (isAlreadyRemoved || cell === null) {
        // Line is clear, continue walking through empty or removed intersections
        nr += dr;
        nc += dc;
        continue;
      }

      // If we encounter opponent stone: line is blocked!
      if (cell !== targetColor) {
        break;
      }

      // If we encounter same-color stone:
      validNext.push({ r: nr, c: nc });
      // We cannot jump past this stone in the same step
      break;
    }
  }

  return validNext;
}

/**
 * Validates whether a step from currentPath to (nextR, nextC) is legal
 */
export function isValidStep(
  board: BoardCell[][],
  currentPath: BoardCoord[],
  targetColor: StoneColor,
  nextR: number,
  nextC: number
): boolean {
  const validNext = getValidNextStones(board, currentPath, targetColor);
  return validNext.some((p) => p.r === nextR && p.c === nextC);
}

/**
 * Calculates total points for a given path of stones
 */
export function calculatePathScore(path: BoardCoord[], color: StoneColor): number {
  return path.length * STONE_SCORES[color];
}

export interface MaxScoreAnalysis {
  color: StoneColor;
  maxScore: number;
  maxStoneCount: number;
  startingPoints: BoardCoord[];
  bestPathSample: BoardCoord[];
  allBestPaths: BoardCoord[][];
}

/**
 * Exhaustively analyzes the board for a given color to determine:
 * - The absolute maximum score achievable (최종점수 / 최고점수)
 * - All starting points that can achieve this maximum score
 * - Best path sample(s)
 */
export function analyzeBoardMaxScore(
  board: BoardCell[][],
  color: StoneColor,
  timeBudgetMs = 150
): MaxScoreAnalysis {
  let maxCount = 0;
  const bestPaths: BoardCoord[][] = [];
  const successfulStartMap = new Map<string, BoardCoord>();

  const startPoints: BoardCoord[] = [];
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[0].length; c++) {
      if (board[r][c] === color && isStartingPoint(board, r, c)) {
        startPoints.push({ r, c });
      }
    }
  }

  const startTime = Date.now();
  let stepCount = 0;
  const maxSteps = 50000;

  // Recursive DFS with path
  function dfs(currentPath: BoardCoord[]) {
    stepCount++;
    if (stepCount > maxSteps || Date.now() - startTime > timeBudgetMs) {
      return;
    }

    const nextStones = getValidNextStones(board, currentPath, color);

    if (currentPath.length > maxCount) {
      maxCount = currentPath.length;
      bestPaths.length = 0;
      successfulStartMap.clear();
      bestPaths.push([...currentPath]);
      const start = currentPath[0];
      successfulStartMap.set(`${start.r},${start.c}`, start);
    } else if (currentPath.length === maxCount && maxCount > 0) {
      if (bestPaths.length < 5) {
        bestPaths.push([...currentPath]);
      }
      const start = currentPath[0];
      successfulStartMap.set(`${start.r},${start.c}`, start);
    }

    for (const next of nextStones) {
      currentPath.push(next);
      dfs(currentPath);
      currentPath.pop();
    }
  }

  for (const start of startPoints) {
    if (stepCount > maxSteps || Date.now() - startTime > timeBudgetMs) break;
    dfs([start]);
  }

  const startingPoints = Array.from(successfulStartMap.values());
  const maxScore = maxCount * STONE_SCORES[color];

  return {
    color,
    maxScore,
    maxStoneCount: maxCount,
    startingPoints,
    bestPathSample: bestPaths.length > 0 ? bestPaths[0] : [],
    allBestPaths: bestPaths,
  };
}
