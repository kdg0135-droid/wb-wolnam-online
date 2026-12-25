// ─────────────────────────────────────────────────────────────────────────────
// WB 월남바둑 — 실시간 온라인 초대방 타입 정의 (1:1 → 4인·8인·관전자·대회 확장 대비)
// ─────────────────────────────────────────────────────────────────────────────
// 설계 원칙
//  - 방(Room)은 "설정(RoomConfig) + 참가자(Role/Participant) + 호스트 권위 스냅샷(GameSnapshot)"으로 구성
//  - 호스트가 보드 씨앗·타이머(turnEndsAt epoch ms)·점수·스톱·알떼기·레드카드를 모두 소유
//  - 게스트/관전자는 타입이 정해진 Intent만 보내고, 호스트가 검증 후 스냅샷으로 방송
//  - 향후 4인/8인·토너먼트·e스포츠 확장 시 maxPlayers/mode/seat만 확장하면 됨
// ─────────────────────────────────────────────────────────────────────────────

import type {
  BoardCell,
  BoardCoord,
  GameMode,
  GamePhase,
  GameSettings,
  Player,
  StoneColor,
} from '../types/game';

/** 좌석 역할. 2인전은 player_1(방장) / player_2(도전자), 이후 확장 시 player_3..player_8 로 확장 가능 */
export type RoomRole = 'player_1' | 'player_2' | 'spectator';

/** 방 모드 (지금은 1v1, 타입은 확장 대비) */
export type RoomMode = '1v1' | 'multi' | 'tournament';

/** 최대 정원 (지금은 2인전만 사용, 향후 4·8인 확장) */
export type MaxPlayers = 2 | 4 | 8;

export interface RoomConfig {
  /** 6자리 대문자 방 코드 */
  roomId: string;
  maxPlayers: MaxPlayers;
  /** 자리가 다 차면 자동으로 관전자로 입장 (기본 true) */
  allowSpectators: boolean;
  /** 방장 clientId */
  hostId: string;
  mode: RoomMode;
  hostNickname?: string;
  createdAt: number;
}

export interface Participant {
  clientId: string;
  nickname: string;
  role: RoomRole;
  isHost: boolean;
  online: boolean;
  lastSeen: number;
}

export type HwajeomOrient = 'horizontal' | 'vertical' | 'none';

export interface RoundResultInfo {
  playerName: string;
  baseScore: number;
  timeBonus: number;
  totalAwarded: number;
  stones: number;
  isRandom: boolean;
  level?: number;
  isFinalMastery: boolean;
  nextLabel: string;
}

export interface RedCardInfo {
  playerId: string;
  score: number;
  diff?: number;
  playerName: string;
}

export interface BoardVoiceOverlayInfo {
  type: 'score' | 'go' | 'stop';
  text: string;
  subText?: string;
  timestamp: number;
}

/** 호스트가 소유한 게임 상태 전체 스냅샷 (게스트/관전자 화면을 이 스냅샷으로 그대로 미러링) */
export interface GameSnapshot {
  rev: number;
  /** 호스트가 스냅샷을 만든 시각 (호스트 clock, epoch ms) */
  sentAt: number;

  grid: BoardCell[][];
  roundStartGrid: BoardCell[][];
  targetColor: StoneColor;
  hwajeomConfig: Record<string, HwajeomOrient>;
  selectedPresetId: string;
  randomDifficulty: number;
  round: number;
  phase: GamePhase;
  gameMode: GameMode;
  players: Player[];
  firstAttackerChoice: string;

  currentAttackerId: string;
  biddingPlayerId: string;
  currentBidScore: number | null;
  firstBidderId: string | null;
  stopChallengerId: string | null;
  challengedBidScore: number | null;
  inputScores: Record<string, string>;
  higherBidWindowRemaining: number | null;
  bidTimeRemaining: number;
  perStoneTimeRemaining: number;
  accumulatedTimeBonus: number;
  currentPath: BoardCoord[];

  redCard: RedCardInfo | null;
  roundResult: RoundResultInfo | null;
  statusMessage: string;
  voiceOverlay: BoardVoiceOverlayInfo | null;
  settings: GameSettings;

  // ── 타이머 동기화 (호스트 epoch ms 기준) ───────────────────────────────
  /** 지금 돌아가는 타이머 종류: 점수제시 / 고·스톱 결정 / 알떼기 */
  timerKind: 'bid' | 'decision' | 'removal' | null;
  timerOwnerId: string | null;
  /** 이 시각에 현재 타이머가 0이 됨 (호스트 Date.now() 기준 epoch ms) */
  turnEndsAt: number | null;
  /** 판 성공 후 자동 다음 판 진행 시각 (epoch ms) */
  autoAdvanceEndsAt: number | null;
}

/**
 * 게스트 → 호스트로 보내는 타입화된 의도(Intent).
 * 호스트가 현재 상태를 검증한 뒤에만 적용한다. (권위 있는 서버-릴레이 구조)
 */
export type GameIntent =
  | { type: 'SUBMIT_BID'; score: number }
  | { type: 'CANCEL_BID' }
  | { type: 'GO' }
  | { type: 'STOP' }
  | { type: 'SELECT_STONE'; r: number; c: number }
  | { type: 'SWITCH_COLOR'; color: StoneColor }
  | { type: 'CENTER_REMOVE' }
  | { type: 'NEXT_ROUND' }
  | { type: 'REMATCH' };

export type GameIntentType = GameIntent['type'];

/** 실시간 채널을 오가는 메시지 (Broadcast). DB 테이블 없이 채널 하나로만 통신한다. */
export type RoomWireMessage =
  | {
      kind: 'JOIN';
      roomId: string;
      from: string;
      nickname: string;
      resumeRole?: RoomRole | null;
      sentAt: number;
    }
  | { kind: 'LEAVE'; roomId: string; from: string }
  | {
      kind: 'SEAT_ASSIGNED';
      roomId: string;
      to: string;
      role: RoomRole;
      config: RoomConfig;
      roster: Participant[];
      snapshot: GameSnapshot;
    }
  | {
      kind: 'ROOM_STATE';
      roomId: string;
      config: RoomConfig;
      roster: Participant[];
      snapshot: GameSnapshot;
    }
  | { kind: 'INTENT'; roomId: string; from: string; role: RoomRole; intent: GameIntent }
  | { kind: 'NOTICE'; roomId: string; to?: string; message: string }
  | { kind: 'REJECTED'; roomId: string; to: string; reason: string }
  | { kind: 'ROOM_CLOSED'; roomId: string; reason: string };

/** 방 코드: 헷갈리는 0/O/1/I 제외 6자리 */
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let out = '';
  const arr = new Uint32Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < 6; i++) arr[i] = Math.floor(Math.random() * 0xffffffff);
  }
  for (let i = 0; i < 6; i++) out += ROOM_CODE_ALPHABET[arr[i] % ROOM_CODE_ALPHABET.length];
  return out;
}

export function normalizeRoomCode(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .slice(0, 6);
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code);
}

export function sanitizeNickname(raw: string | null | undefined, fallback: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12);
  return cleaned || fallback;
}

export function buildInviteLink(roomId: string): string {
  if (typeof window === 'undefined') return `?room=${roomId}`;
  try {
    const url = new URL(window.location.href);
    const transport = new URLSearchParams(url.search).get('transport');
    url.hash = '';
    url.search = '';
    url.searchParams.set('room', roomId);
    // ?transport=local 로 로컬 대체 모드를 테스트 중이면 초대 링크에도 유지
    if (transport) url.searchParams.set('transport', transport);
    return url.toString();
  } catch {
    return `${window.location.origin}${window.location.pathname}?room=${roomId}`;
  }
}

export function roleLabel(role: RoomRole | null): string {
  if (role === 'player_1') return '방장';
  if (role === 'player_2') return '도전자';
  if (role === 'spectator') return '관전자';
  return '대기';
}
