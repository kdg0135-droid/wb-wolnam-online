export type StoneColor = 'black' | 'white';
export type BoardCell = StoneColor | null;

export interface BoardCoord {
  r: number;
  c: number;
}

export type GameMode = '2p' | 'ai' | '4p' | 'puzzle' | 'practice';

export type GamePhase =
  | 'SETUP' // Preparation & trap making phase: drag/swap stones, move Hwajeom patterns
  | 'READY_TO_START' // Waiting for First Attacker to remove center Tengen stone (천원 흑돌 떼기)
  | 'IDLE' // Round not yet started
  | 'BIDDING' // 20s window: inputting score, competitor can bid higher
  | 'REMOVAL_START_WAIT' // 5s window to click first stone
  | 'REMOVING' // 5s per stone removal
  | 'ROUND_SUCCESS' // Clear!
  | 'ROUND_FAILED' // Failed (timeout or mistake)
  | 'GAME_OVER';

export interface Player {
  id: string;
  name: string;
  score: number;
  color?: StoneColor;
  mistakes: number;
  skipNextRound: boolean;
  penaltySecondsRemaining?: number; // 한 번 쉬기 잔여 벌칙 시간 (초)
  isComputer?: boolean;
}

export interface GameSettings {
  bidTimeLimit: number; // default 20
  firstRemovalLimit: number; // default 5
  perStoneLimit: number; // default 5
  goStopDecisionLimit?: number; // default 10 (후공자 고/스톱 결정 제한시간 초)
  timeBonusPerSec: number; // default 1
  enableTimeBonus: boolean;
  mistakeLimit: number; // default 3
  soundEnabled: boolean;
  aiDifficulty?: 'easy' | 'medium' | 'master';
  aiAutoStop?: boolean;
}

export interface CurrentBiddingState {
  activeBidderId: string;
  currentBidScore: number | null;
  bidInputString: string;
  bidTimeRemaining: number;
  higherBidWindowRemaining: number | null; // 5s window after a bid
  firstBidderId: string | null;
}

export interface RemovalState {
  targetColor: StoneColor | null;
  targetScore: number;
  currentPath: BoardCoord[];
  currentPointsEarned: number;
  perStoneTimeRemaining: number;
  accumulatedTimeBonus: number;
}

export interface BoardPreset {
  id: string;
  name: string;
  description: string;
  rows: number;
  cols: number;
  targetColor: StoneColor;
  expectedMaxScore: number;
  expectedStartingPoints?: BoardCoord[];
  grid: BoardCell[][];
}
