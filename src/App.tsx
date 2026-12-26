import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  BoardCell,
  BoardCoord,
  GameMode,
  GamePhase,
  Player,
  GameSettings,
  StoneColor,
} from './types/game';
import {
  PRESET_BOARDS,
  HWAJEOM_POINTS,
  createBase19x19Board,
  applyMixedPatternAtHwajeom,
  generateRandomBoard,
  generateCarvedRandomBoard,
  RANDOM_DIFFICULTY_CONFIG,
  CarvedRandomBoard,
} from './data/presetBoards';
import {
  analyzeBoardMaxScore,
  isValidStep,
  isStartingPoint,
  getValidNextStones,
  STONE_SCORES,
} from './engine/wbEngine';
import { sound } from './engine/sound';
import { ControlPad } from './components/ControlPad';
import { GameBoard } from './components/GameBoard';
import { TestModal } from './components/TestModal';
import { RulesModal } from './components/RulesModal';
import { SettingsModal } from './components/SettingsModal';
import { RuleViolationModal } from './components/RuleViolationModal';
import { OnlineRoomModal } from './components/OnlineRoomModal';
import { useOnlineRoom, type OnlineRoomOptions, saveHostResumeSnapshot } from './multiplayer/useOnlineRoom';
import type { GameIntent, GameSnapshot, RoomRole, RoundResultInfo } from './multiplayer/roomTypes';
import {
  Volume2,
  VolumeX,
  RotateCcw,
  Save,
  FolderOpen,
  HelpCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Settings,
  PlusCircle,
  Play,
  Pause,
  Sparkles,
  LayoutGrid,
  Users,
  Move,
  Clock,
  Maximize,
  Minimize,
  ZoomIn,
  ZoomOut,
  Bot,
  Cpu,
  Swords,
  User,
  Dices,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  SlidersHorizontal,
  AlertTriangle,
  ArrowRight,
  Info,
  Trophy,
  Mic,
  MicOff,
  Globe,
  Link2,
  Check,
} from 'lucide-react';
import { useVoiceRecognition } from './hooks/useVoiceRecognition';
import { VoiceCommand } from './services/voiceParser';
import {
  AiDifficulty,
  computeAiBid,
  evaluateAiStopDecision,
  getOverallBoardMaxScore,
  findPathForScore,
} from './engine/aiEngine';

const LOCAL_STORAGE_KEY = 'wb_vietnam_baduk_save_v1';

type StatusTone = 'info' | 'success' | 'warning' | 'error' | 'voice';

/** statusMessage 텍스트를 읽어 색상 톤을 자동 분류 (별도 tone 파라미터 없이 70여 곳 메시지 전체 적용) */
function classifyStatusTone(msg: string): StatusTone {
  const isVoice = /🎙️|음성/.test(msg);
  if (isVoice && /권한|지원하지 않|오류|실패|차단|못했/.test(msg)) return 'error';
  if (isVoice) return 'voice';
  if (/룰 위반|오착|실패|불가|초과|막혀|닫힌|없습니다|오류|위반/.test(msg)) return 'error';
  if (/경고|주의|대기|필요|먼저|선택|지정되었습니다|전환되었습니다/.test(msg)) return 'warning';
  if (/🎉|🏆|성공|달성|완료|획득|승급|제패|열렸습니다|시작!|시작되었습니다|복귀|저장되었|불러왔|해제/.test(msg)) return 'success';
  return 'info';
}

/**
 * 화면 영역 크기와 모드에 따라 19×19 보드 셀 크기/좌표 여백을 계산.
 * - 데스크톱(lg+): 가로·세로 모두에 맞춰 1280×720 / 1920×945 안에 스크롤 없이 수납
 * - 모바일: 가로 폭에 맞춰 셀 계산 (세로 스크롤 허용)
 */
function computeBoardCell(
  boxW: number,
  boxH: number,
  rows: number,
  cols: number,
  isDesktop: boolean,
  scale: number
): { cell: number; coordPad: number } {
  const frame = isDesktop ? 24 : 16; // board 카드 padding + border 합계(양쪽)
  const availW = Math.max(80, boxW - frame);
  const availH = isDesktop ? Math.max(80, boxH - frame) : Infinity;

  const fit = (extraPad: number) => {
    const rawW = (availW - extraPad * 2) / cols;
    const rawH = isDesktop ? (availH - extraPad * 2) / rows : Infinity;
    const raw = Math.min(rawW, rawH) * (isDesktop ? scale : 1);
    return Math.floor(raw);
  };

  let coordPad = 0;
  let cell = Math.max(12, Math.min(60, fit(0)));
  if (cell >= 24) {
    coordPad = 13;
    const withPad = fit(coordPad);
    if (withPad >= 24) {
      cell = Math.min(60, withPad);
    } else {
      coordPad = 0;
    }
  }
  return { cell, coordPad };
}

const DEFAULT_SETTINGS: GameSettings = {
  bidTimeLimit: 20,
  firstRemovalLimit: 5,
  perStoneLimit: 5,
  goStopDecisionLimit: 10,
  timeBonusPerSec: 1,
  enableTimeBonus: true,
  mistakeLimit: 3,
  soundEnabled: true,
  aiDifficulty: 'master',
  aiAutoStop: true,
};

const DEFAULT_HWAJEOM_CONFIG: Record<string, 'horizontal' | 'vertical' | 'none'> = {
  hw_tl: 'none',
  hw_tc: 'none',
  hw_tr: 'none',
  hw_ml: 'none',
  hw_mc: 'none',
  hw_mr: 'none',
  hw_bl: 'none',
  hw_bc: 'none',
  hw_br: 'none',
};

export default function App() {
  // Preset & Board State (Default is 19x19 Full Board matching PDF 1p)
  const [selectedPresetId, setSelectedPresetId] = useState<string>('page1_official_19x19');
  const [grid, setGrid] = useState<BoardCell[][]>(() => {
    const p = PRESET_BOARDS[0];
    return p.grid.map((r) => [...r]);
  });
  const [roundStartGrid, setRoundStartGrid] = useState<BoardCell[][]>(() => {
    const p = PRESET_BOARDS[0];
    return p.grid.map((r) => [...r]);
  });
  const [targetColor, setTargetColor] = useState<StoneColor>('black');
  const [hwajeomConfig, setHwajeomConfig] = useState<Record<string, 'horizontal' | 'vertical' | 'none'>>(
    DEFAULT_HWAJEOM_CONFIG
  );

  // 🎯 사용자 핵심 규칙 5: 랜덤 게임 1~10단계 진행 및 연결 패턴 중복 회피 상태
  const [randomDifficulty, setRandomDifficulty] = useState<number>(1);
  const [clearedRandomLevels, setClearedRandomLevels] = useState<number[]>([]);
  const [recentRandomSignatures, setRecentRandomSignatures] = useState<string[]>([]);

  // First Attacker designation (선공자 지정)
  const [firstAttackerChoice, setFirstAttackerChoice] = useState<string>('player_1');

  // Game Mode & AI State (기본 AI 대전 모드 활성화)
  const [gameMode, setGameMode] = useState<GameMode>('ai');
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>('master');
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);
  const [aiPlannedPath, setAiPlannedPath] = useState<BoardCoord[]>([]);
  // ✋ AI 공격자 알떼기 전 사람 [고(GO)] 확인 대기 (결정 시간이 만료되어도 자동으로 알떼기를 시작하지 않음)
  const [aiGoWaitPending, setAiGoWaitPending] = useState<boolean>(false);
  // 🤖 사람 공격자 자동 알떼기 (결정 시간 만료·AI 후공 승인 시 목표 점수 경로로 750ms마다 자동으로 돌을 떼어냄)
  const [humanAutoRemoval, setHumanAutoRemoval] = useState<boolean>(false);
  const [humanAutoPath, setHumanAutoPath] = useState<BoardCoord[]>([]);
  const [round, setRound] = useState<number>(1);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);

  // Players State - 플레이어 1(나) vs 플레이어 2(인공지능 AI)
  const [players, setPlayers] = useState<Player[]>([
    {
      id: 'player_1',
      name: '플레이어 (나·선공)',
      score: 0,
      mistakes: 0,
      skipNextRound: false,
      penaltySecondsRemaining: 0,
      isComputer: false,
    },
    {
      id: 'player_2',
      name: '인공지능 AI (AlphaWB·후공)',
      score: 0,
      mistakes: 0,
      skipNextRound: false,
      penaltySecondsRemaining: 0,
      isComputer: true,
    },
  ]);

  // Turn & Bidding State - Starts in SETUP phase per user request
  const [phase, setPhase] = useState<GamePhase>('SETUP');
  const [currentAttackerId, setCurrentAttackerId] = useState<string>('player_1');
  const [biddingPlayerId, setBiddingPlayerId] = useState<string>('player_1'); // Holds red lamp
  const [currentBidScore, setCurrentBidScore] = useState<number | null>(null);
  const [firstBidderId, setFirstBidderId] = useState<string | null>(null);
  const [stopChallengerId, setStopChallengerId] = useState<string | null>(null);
  const [challengedBidScore, setChallengedBidScore] = useState<number | null>(null);
  const [ruleViolationAlert, setRuleViolationAlert] = useState<{
    title: string;
    message: string;
    detail?: string;
    scoreDiff?: number;
    highlightText?: string;
  } | null>(null);
  // 🔴 후공자 진영 레드카드 스톱 점수 표시 상태 (사용자 요청: 중앙 모달 대신 후공자 입력창 쪽에 빨간 레드카드처럼 스톱과 제시점수를 크게 띄웠다 사라짐)
  const [redCardAlert, setRedCardAlert] = useState<{
    playerId: string;
    score: number;
    diff?: number;
    playerName: string;
  } | null>(null);

  // Auto-clear red card alert after 1.8 seconds (잠깐 커다랗게 보여줬다가 자동 소멸)
  useEffect(() => {
    if (!redCardAlert) return;
    const timer = setTimeout(() => {
      setRedCardAlert(null);
    }, 1800);
    return () => clearTimeout(timer);
  }, [redCardAlert]);

  const [inputScores, setInputScores] = useState<Record<string, string>>({
    player_1: '',
    player_2: '',
    player_3: '',
    player_4: '',
  });

  // Timers
  const [bidTimeRemaining, setBidTimeRemaining] = useState<number>(20);
  const [higherBidWindowRemaining, setHigherBidWindowRemaining] = useState<number | null>(null);
  const [perStoneTimeRemaining, setPerStoneTimeRemaining] = useState<number>(5);
  const [accumulatedTimeBonus, setAccumulatedTimeBonus] = useState<number>(0);

  // Removal Path
  const [currentPath, setCurrentPath] = useState<BoardCoord[]>([]);
  const [showSolution, setShowSolution] = useState<boolean>(false);

  // 🛡️ State Synchronization Refs (타이머 루프 및 음성 비동기 처리 시 클로저 상태 불일치 완벽 방지)
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const currentAttackerIdRef = useRef(currentAttackerId);
  currentAttackerIdRef.current = currentAttackerId;
  const biddingPlayerIdRef = useRef(biddingPlayerId);
  biddingPlayerIdRef.current = biddingPlayerId;
  const stopChallengerIdRef = useRef(stopChallengerId);
  stopChallengerIdRef.current = stopChallengerId;
  const challengedBidScoreRef = useRef(challengedBidScore);
  challengedBidScoreRef.current = challengedBidScore;
  const currentBidScoreRef = useRef(currentBidScore);
  currentBidScoreRef.current = currentBidScore;
  const firstBidderIdRef = useRef(firstBidderId);
  firstBidderIdRef.current = firstBidderId;
  const playersRef = useRef(players);
  playersRef.current = players;
  const currentPathRef = useRef(currentPath);
  currentPathRef.current = currentPath;
  const targetColorRef = useRef(targetColor);
  targetColorRef.current = targetColor;
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const aiGoWaitPendingRef = useRef(false);
  aiGoWaitPendingRef.current = aiGoWaitPending;
  const humanAutoRemovalRef = useRef(false);
  humanAutoRemovalRef.current = humanAutoRemoval;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const bidTimeRemainingRef = useRef(bidTimeRemaining);
  bidTimeRemainingRef.current = bidTimeRemaining;
  const higherBidWindowRemainingRef = useRef(higherBidWindowRemaining);
  higherBidWindowRemainingRef.current = higherBidWindowRemaining;
  const perStoneTimeRemainingRef = useRef(perStoneTimeRemaining);
  perStoneTimeRemainingRef.current = perStoneTimeRemaining;

  // Modals
  const [isTestModalOpen, setIsTestModalOpen] = useState<boolean>(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [quickBarOpen, setQuickBarOpen] = useState<boolean>(false);

  // ── 🌐 온라인 1:1 초대방 (실시간 멀티플레이 · 호스트 권위 동기화) ─────────────
  //  온라인 방에 있으면: 호스트(player_1)는 항상 권위 있는 진행자, 게스트(player_2)는
  //  타입화된 Intent 만 보내고 호스트 스냅샷을 그대로 미러링한다. 3번째 입장자는 관전자.
  const applyingRemoteRef = useRef<boolean>(false);
  const onlineOptsRef = useRef<OnlineRoomOptions | null>(null);
  const online = useOnlineRoom(onlineOptsRef);
  const onlineSession = online.session;
  const onlineActive =
    !!onlineSession.roomId &&
    onlineSession.connection !== 'closed' &&
    onlineSession.connection !== 'idle';
  const onlineIsHost =
    onlineActive && onlineSession.isHost && (onlineSession.role === 'player_1' || onlineSession.role === null);
  const onlineIsGuest = onlineActive && onlineSession.role === 'player_2';
  const onlineIsSpectator = onlineActive && !onlineIsHost && !onlineIsGuest;
  const onlineLocalPlayerId: 'player_1' | 'player_2' | null = onlineActive
    ? onlineIsHost
      ? 'player_1'
      : onlineIsGuest
      ? 'player_2'
      : null
    : null;
  const [onlineLinkCopied, setOnlineLinkCopied] = useState<boolean>(false);
  const remoteSyncRef = useRef<{
    skew: number;
    turnEndsAt: number | null;
    timerKind: 'bid' | 'decision' | 'removal' | null;
    autoAdvanceEndsAt: number | null;
  }>({ skew: 0, turnEndsAt: null, timerKind: null, autoAdvanceEndsAt: null });
  const guestInputKeyRef = useRef<string>('');

  /** 지금 행동할 차례인 플레이어 (온라인 턴 잠금 판정용) */
  const resolveActiveActorId = (): string | null => {
    if (phase === 'BIDDING') {
      if (higherBidWindowRemaining !== null) {
        return players.find((p) => p.id !== currentAttackerId)?.id ?? null;
      }
      return biddingPlayerId;
    }
    if (phase === 'REMOVAL_START_WAIT' || phase === 'REMOVING') return currentAttackerId;
    if (phase === 'READY_TO_START') return firstAttackerChoice;
    if (phase === 'ROUND_SUCCESS') return 'anyone';
    return null;
  };
  const onlineLocalIsActiveActor = (): boolean => {
    if (!onlineActive) return true;
    if (!onlineLocalPlayerId) return false;
    return resolveActiveActorId() === onlineLocalPlayerId;
  };
  const onlineWaitMessage = (): string =>
    onlineIsSpectator ? '👀 관전 모드입니다. 대국을 실시간으로 관전할 수 있어요.' : '⏳ 상대 차례 대기 중…';
  const onlineGuestStoneTurn = (): boolean => {
    if (!onlineIsGuest) return false;
    if (higherBidWindowRemaining !== null) return false;
    if (phase === 'REMOVING' || phase === 'REMOVAL_START_WAIT') return currentAttackerId === 'player_2';
    if (phase === 'BIDDING') return currentAttackerId === 'player_2' && currentBidScore !== null;
    return false;
  };
  const [statusMessage, setStatusMessage] = useState<string>(
    '함정 제작 단계: 돌을 탭(또는 드래그)해서 위치를 바꾸고, [게임 시작]을 누른 뒤 정중앙 천원 흑돌을 떼면 대국이 시작됩니다.'
  );

  // 🤖 사람 공격자 자동 알떼기 무장: 목표 점수(currentBidScore)로 이어 뗄 수 있는 경로를 찾아 750ms 간격 자동 알떼기를 준비한다.
  //  - 호출 시점: ① 결정 시간 만료 자동 [고(GO)] ② AI 후공의 [고(GO)] 승인(자동 승인 포함)
  //  - 사람이 직접 돌을 클릭하면 handleStoneClick에서 즉시 해제되고 수동 진행으로 전환된다.
  //  - 온라인 1:1에서는 방장(호스트)만 실행한다 (게스트·관전자는 스냅샷만 미러링).
  //  - 경로가 없으면 자동 알떼기하지 않고 안내 메시지만 띄워 수동 조작으로 넘긴다.
  const planAndArmHumanAutoRemoval = (
    prefix: string,
    boardOverride?: BoardCell[][]
  ): 'armed' | 'no-path' | 'skipped' => {
    const attacker = playersRef.current.find((p) => p.id === currentAttackerIdRef.current);
    if (!attacker || attacker.isComputer) return 'skipped';
    if (onlineActive && !onlineIsHost) return 'skipped';
    const score = currentBidScoreRef.current;
    if (score === null || score <= 0) return 'skipped';
    const board = boardOverride ?? gridRef.current;
    const preferred: StoneColor = targetColorRef.current;
    let plannedColor: StoneColor = preferred;
    let path = findPathForScore(board, preferred, score, 180);
    if (!path || path.length === 0) {
      const alt: StoneColor = preferred === 'black' ? 'white' : 'black';
      const altPath = findPathForScore(board, alt, score, 180);
      if (altPath && altPath.length > 0) {
        path = altPath;
        plannedColor = alt;
      }
    }
    if (!path || path.length === 0) {
      humanAutoRemovalRef.current = false;
      setHumanAutoRemoval(false);
      setHumanAutoPath([]);
      setStatusMessage(
        `${prefix} 목표 ${score}점으로 이어 뗄 수 있는 경로가 없습니다. 자동 알떼기를 멈추고 수동 조작으로 전환합니다 — 바둑판에서 직접 돌을 선택해 주세요.`
      );
      return 'no-path';
    }
    if (plannedColor !== preferred) {
      setTargetColor(plannedColor);
    }
    humanAutoRemovalRef.current = true;
    setHumanAutoPath(path);
    setHumanAutoRemoval(true);
    setStatusMessage(
      `${prefix} 목표 ${score}점 경로로 돌을 자동으로 떼어냅니다. (${plannedColor === 'black' ? '흑돌 1점' : '백돌 2점'} × ${path.length}개${
        plannedColor !== preferred ? ' · 목표 돌 자동 전환' : ''
      } · 직접 눌러도 됩니다)`
    );
    return 'armed';
  };

  // Round result overlay & auto-advance countdown
  const [roundResult, setRoundResult] = useState<RoundResultInfo | null>(null);
  const [autoAdvanceRemaining, setAutoAdvanceRemaining] = useState<number | null>(null);
  const roundResultRef = useRef<RoundResultInfo | null>(null);
  roundResultRef.current = roundResult;

  // Mobile active-player tab
  const [mobileTab, setMobileTab] = useState<number>(0);

  // Responsive layout measurement
  const [isDesktopLayout, setIsDesktopLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const boardAreaRef = useRef<HTMLDivElement | null>(null);
  const [boardBox, setBoardBox] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 40) : 760,
    h: typeof window !== 'undefined' ? Math.max(320, window.innerHeight - 180) : 560,
  }));

  // 누적 시간 보너스 ref (마지막 돌 보너스까지 정확히 합산하기 위함)
  const accumulatedTimeBonusRef = useRef<number>(0);

  // Keyboard shortcut dispatch ref (최신 상태 핸들러 참조)
  const keyActionRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => keyActionRef.current(e);
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Window breakpoint / resize listener (데스크톱 lg = 1024px)
  useEffect(() => {
    const onResize = () => {
      setIsDesktopLayout(window.innerWidth >= 1024);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Board area ResizeObserver (헤더·빠른설정·상태바 높이가 변해도 보드가 정확히 맞춰짐)
  useEffect(() => {
    const el = boardAreaRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setBoardBox((prev) => {
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        if (Math.abs(prev.w - w) <= 1 && Math.abs(prev.h - h) <= 1) return prev;
        return { w, h };
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  // Sound sync
  useEffect(() => {
    sound.setEnabled(settings.soundEnabled);
  }, [settings.soundEnabled]);

  // Fullscreen & Board Scale ('크게' / '작게' 기능) State
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [boardScale, setBoardScale] = useState<number>(1.0);

  // Monitor Fullscreen Toggle ('크게' / '작게')
  const toggleFullscreen = async () => {
    sound.playKeyClick();
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen().catch(() => {});
        }
        setIsFullscreen(true);
        // 전체화면 모니터 진입 시 기본 1.15x로 자동 확대하여 풀스크린 체감 제공
        setBoardScale((prev) => (prev < 1.15 ? 1.15 : prev));
        setStatusMessage('[전체화면 크게] 모니터 전체화면으로 전환되었습니다. "작게" 버튼을 누르면 원래 화면으로 복귀합니다.');
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen().catch(() => {});
        }
        setIsFullscreen(false);
        setBoardScale(1.0);
        setStatusMessage('[원래화면 작게] 원래 화면 크기로 복귀했습니다.');
      }
    } catch {
      // iframe 보안 정책 등으로 requestFullscreen 제한 시 인앱 전체화면으로 원활히 작동
      setIsFullscreen((prev) => {
        const next = !prev;
        if (next) {
          setBoardScale(1.15);
          setStatusMessage('[전체화면 크게] 전체화면 모드로 전환되었습니다.');
        } else {
          setBoardScale(1.0);
          setStatusMessage('[원래화면 작게] 원래 화면으로 복귀했습니다.');
        }
        return next;
      });
    }
  };

  // Sync with browser fullscreenchange event
  useEffect(() => {
    const handleFsChange = () => {
      const isFs = !!document.fullscreenElement;
      setIsFullscreen(isFs);
      if (!isFs) {
        setBoardScale(1.0);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Board Zoom / Sizing handlers ('크게' [+] / '작게' [−])
  const handleZoomIn = () => {
    sound.playKeyClick();
    setBoardScale((prev) => {
      const next = Math.min(1.4, Math.round((prev + 0.1) * 10) / 10);
      setStatusMessage(`게임판 크기 확대: ${Math.round(next * 100)}% ('크게')`);
      return next;
    });
  };

  const handleZoomOut = () => {
    sound.playKeyClick();
    setBoardScale((prev) => {
      const next = Math.max(0.75, Math.round((prev - 0.1) * 10) / 10);
      setStatusMessage(`게임판 크기 축소: ${Math.round(next * 100)}% ('작게')`);
      return next;
    });
  };

  const handleZoomReset = () => {
    sound.playKeyClick();
    setBoardScale(1.0);
    setStatusMessage('게임판 크기 기본값(100%)으로 복귀했습니다.');
  };

  // (키보드 단축키는 keyActionRef 디스패처로 처리: F/+/−/C/0~9)

  // Pre-calculate board analyses for both colors (정답 보기 + 시작점 개수 판정용)
  const otherColor: StoneColor = targetColor === 'black' ? 'white' : 'black';
  const blackAnalysis = React.useMemo(() => analyzeBoardMaxScore(grid, 'black', 60), [grid]);
  const whiteAnalysis = React.useMemo(() => analyzeBoardMaxScore(grid, 'white', 60), [grid]);
  const boardAnalysis = targetColor === 'black' ? blackAnalysis : whiteAnalysis;
  const altAnalysis = targetColor === 'black' ? whiteAnalysis : blackAnalysis;
  const startCounts = React.useMemo(
    () => ({
      black: getValidNextStones(grid, [], 'black').length,
      white: getValidNextStones(grid, [], 'white').length,
    }),
    [grid]
  );
  // 정답 보기: 목표 색에 경로가 없으면(시작점 0) 실제로 가능한 다른 색의 최적 경로를 대신 보여준다
  const solutionColor: StoneColor =
    boardAnalysis.bestPathSample.length > 0 ? targetColor : otherColor;
  const solutionAnalysis = solutionColor === targetColor ? boardAnalysis : altAnalysis;
  const solutionPath = solutionAnalysis.bestPathSample.length > 0 ? solutionAnalysis.bestPathSample : [];

  // 🏁 교차판 선택 핸들러 (사용자 요청: 흑돌 백돌이 완벽하게 서로 교차 배치되도록 설정)
  const handleSelectCheckerboard = useCallback(() => {
    // 🌐 온라인: 게스트는 초기화 요청(REMATCH)만 보내고, 관전자는 잠금
    if (onlineActive && !onlineIsHost && !applyingRemoteRef.current) {
      if (onlineIsGuest) {
        online.sendIntent({ type: 'REMATCH' });
      } else {
        setStatusMessage('👀 관전 모드입니다. 대국을 실시간으로 관전할 수 있어요.');
      }
      return;
    }
    sound.playKeyClick();
    setSelectedPresetId('page1_official_19x19');
    const pureGrid = createBase19x19Board();
    setGrid(pureGrid);
    setRoundStartGrid(pureGrid.map((r) => [...r]));
    setTargetColor('black');
    setCurrentPath([]);
    setShowSolution(false);
    const cleanHw: Record<string, 'none'> = {};
    for (const hw of HWAJEOM_POINTS) {
      cleanHw[hw.id] = 'none';
    }
    setHwajeomConfig(cleanHw);
    setPhase('SETUP');
    setCurrentBidScore(null);
    setFirstBidderId(null);
    setStopChallengerId(null);
    setChallengedBidScore(null);
    setRuleViolationAlert(null);
    setInputScores({ player_1: '', player_2: '', player_3: '', player_4: '' });
    setHigherBidWindowRemaining(null);
    setPerStoneTimeRemaining(settings.firstRemovalLimit);
    setBidTimeRemaining(settings.bidTimeLimit);
    setAccumulatedTimeBonus(0);
    accumulatedTimeBonusRef.current = 0;
    setRoundResult(null);
    setAutoAdvanceRemaining(null);
    setIsPaused(false);
    setIsAiThinking(false);
    setAiPlannedPath([]);
    setStatusMessage('19×19 기본 교차판 설정 완료: 흑돌과 백돌이 서로 완벽하게 교차 배치되었습니다.');
  }, [settings.firstRemovalLimit, settings.bidTimeLimit, onlineActive, onlineIsHost, onlineIsGuest, online.sendIntent]);

  // Reset or load preset
  const handleSelectPreset = useCallback((presetId: string) => {
    if (onlineActive && !onlineIsHost && !applyingRemoteRef.current) {
      setStatusMessage(onlineIsGuest ? '🧩 보드·함정 설정은 방장만 변경할 수 있습니다.' : '👀 관전 모드입니다.');
      return;
    }
    if (presetId === 'page1_official_19x19') {
      handleSelectCheckerboard();
      return;
    }
    const preset = PRESET_BOARDS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(presetId);
    const newG = preset.grid.map((r) => [...r]);
    setGrid(newG);
    setRoundStartGrid(newG.map((r) => [...r]));
    setTargetColor(preset.targetColor);
    setCurrentPath([]);
    setShowSolution(false);
    resetRoundState(preset.targetColor);
  }, [handleSelectCheckerboard, onlineActive, onlineIsHost, onlineIsGuest]);

  // 🎯 사용자 핵심 규칙 5: 기본 교차판에서 파고 들어간 상태의 랜덤 대전판 생성 (1~10단계 및 패턴 중복 방지)
  const handleCreateRandomBoard = (targetLevel?: number, forceColor?: StoneColor) => {
    if (onlineActive && !onlineIsHost && !applyingRemoteRef.current) {
      setStatusMessage(onlineIsGuest ? '🧩 랜덤판 설정은 방장만 변경할 수 있습니다.' : '👀 관전 모드입니다.');
      return;
    }
    sound.playKeyClick();
    const lvl = targetLevel !== undefined ? Math.max(1, Math.min(10, targetLevel)) : randomDifficulty;
    const color = forceColor ?? targetColor;
    const rnd = generateCarvedRandomBoard(lvl, color, recentRandomSignatures, 19, 19);

    setRecentRandomSignatures((prev) => [...prev.slice(-30), rnd.signature]);
    setRandomDifficulty(lvl);
    setSelectedPresetId(rnd.id);
    const newG = rnd.grid.map((r) => [...r]);
    setGrid(newG);
    setRoundStartGrid(newG.map((r) => [...r]));
    setTargetColor(color);
    setCurrentPath([]);
    setShowSolution(false);
    resetRoundState(color);

    const cfg = RANDOM_DIFFICULTY_CONFIG[lvl - 1];
    setStatusMessage(
      `[🎲 랜덤 ${lvl}단계: ${cfg.label}] 중앙 천원에서 대국이 진행된 순수 교차 대전판이 준비되었습니다! (최고 점수: ${rnd.expectedMaxScore}점, 시작점: ${rnd.expectedStartingPoints?.length || 1}개)`
    );
  };

  const resetRoundState = (color: StoneColor = targetColor) => {
    setPhase('BIDDING');
    setCurrentBidScore(null);
    setFirstBidderId(null);
    setStopChallengerId(null);
    setChallengedBidScore(null);
    setRuleViolationAlert(null);
    setInputScores({ player_1: '', player_2: '', player_3: '', player_4: '' });
    setBidTimeRemaining(settings.bidTimeLimit);
    setHigherBidWindowRemaining(null);
    setPerStoneTimeRemaining(settings.firstRemovalLimit);
    setAccumulatedTimeBonus(0);
    accumulatedTimeBonusRef.current = 0;
    setCurrentPath([]);
    setBoardVoiceOverlay(null);
    setRoundResult(null);
    setAutoAdvanceRemaining(null);
    setStatusMessage('선공자(빨간 램프)의 숫자 패드에서 알떼기 점수를 입력 후 Enter를 누르세요.');
  };

  // Attack Time +/- Stepper & Tabs (공격시간 지정 탭 - 최대 1분까지)
  const handleAdjustAttackTime = (delta: number) => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage(onlineIsGuest ? '⏱️ 시간 설정은 방장만 변경할 수 있습니다.' : '👀 관전 모드입니다.');
      return;
    }
    sound.playKeyClick();
    setSettings((prev) => {
      const nextLimit = Math.max(5, Math.min(60, prev.bidTimeLimit + delta));
      if (
        phase === 'SETUP' ||
        phase === 'READY_TO_START' ||
        (phase === 'BIDDING' && higherBidWindowRemaining === null)
      ) {
        setBidTimeRemaining(nextLimit);
      }
      return { ...prev, bidTimeLimit: nextLimit };
    });
    const currentLimit = Math.max(5, Math.min(60, settings.bidTimeLimit + delta));
    setStatusMessage(
      `공격 제한시간이 ${currentLimit}초${currentLimit === 60 ? ' (최대 1분)' : ''}로 지정되었습니다.`
    );
  };

  const handleSetExactAttackTime = (sec: number) => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage(onlineIsGuest ? '⏱️ 시간 설정은 방장만 변경할 수 있습니다.' : '👀 관전 모드입니다.');
      return;
    }
    sound.playKeyClick();
    const targetSec = Math.max(5, Math.min(60, sec));
    setSettings((prev) => {
      if (
        phase === 'SETUP' ||
        phase === 'READY_TO_START' ||
        (phase === 'BIDDING' && higherBidWindowRemaining === null)
      ) {
        setBidTimeRemaining(targetSec);
      }
      return { ...prev, bidTimeLimit: targetSec };
    });
    setStatusMessage(
      `공격 제한시간이 ${targetSec}초${targetSec === 60 ? ' (최대 1분)' : ''}로 지정되었습니다.`
    );
  };

  // Switch First Attacker in Setup mode
  const handleToggleFirstAttacker = (pId: string) => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage(onlineIsGuest ? '🧩 선공 선택은 방장만 변경할 수 있습니다.' : '👀 관전 모드입니다.');
      return;
    }
    sound.playKeyClick();
    setFirstAttackerChoice(pId);
    setCurrentAttackerId(pId);
    setBiddingPlayerId(pId);
    setPlayers((prev) =>
      prev.map((p) => {
        if (gameMode === 'ai') {
          if (p.id === 'player_1') {
            return {
              ...p,
              name: pId === 'player_1' ? '플레이어 (나·선공)' : '플레이어 (나·후공)',
            };
          } else {
            return {
              ...p,
              name: pId === 'player_2' ? '인공지능 AI (AlphaWB·선공)' : '인공지능 AI (AlphaWB·후공)',
            };
          }
        } else {
          if (p.id === pId) {
            return { ...p, name: p.id === 'player_1' ? '게이머 A (선공)' : '게이머 B (선공)' };
          } else {
            return { ...p, name: p.id === 'player_1' ? '게이머 A (후공)' : '게이머 B (후공)' };
          }
        }
      })
    );
    const attackerTitle =
      gameMode === 'ai'
        ? pId === 'player_1'
          ? '플레이어 (나)'
          : '인공지능 AI (AlphaWB)'
        : pId === 'player_1'
        ? '게이머 A'
        : '게이머 B';
    setStatusMessage(`선공자가 ${attackerTitle}로 지정되었습니다. 공격권 및 점수제시권이 부여되었습니다.`);
  };

  // Switch Game Mode: AI Battle vs 2P Local
  const handleSwitchGameMode = (newMode: GameMode) => {
    if (onlineActive) {
      setStatusMessage('🌐 온라인 초대방에서는 2인 대전 모드로 고정됩니다. (방을 나가면 AI 대전을 다시 쓸 수 있어요)');
      return;
    }
    sound.playKeyClick();
    setGameMode(newMode);
    if (newMode === 'ai') {
      setPlayers((prev) => [
        {
          ...prev[0],
          id: 'player_1',
          name: firstAttackerChoice === 'player_1' ? '플레이어 (나·선공)' : '플레이어 (나·후공)',
          isComputer: false,
        },
        {
          ...prev[1],
          id: 'player_2',
          name: firstAttackerChoice === 'player_2' ? '인공지능 AI (AlphaWB·선공)' : '인공지능 AI (AlphaWB·후공)',
          isComputer: true,
        },
      ]);
      setStatusMessage('🤖 [AI 대전 모드 활성화] 인공지능(AlphaWB)과의 1:1 대전이 시작되었습니다!');
    } else {
      setPlayers((prev) => [
        {
          ...prev[0],
          id: 'player_1',
          name: firstAttackerChoice === 'player_1' ? '게이머 A (선공)' : '게이머 A (후공)',
          isComputer: false,
        },
        {
          ...prev[1],
          id: 'player_2',
          name: firstAttackerChoice === 'player_2' ? '게이머 B (선공)' : '게이머 B (후공)',
          isComputer: false,
        },
      ]);
      setStatusMessage('👥 [2인 대전 모드 활성화] 로컬 2인 대전 모드로 전환되었습니다.');
    }
  };

  // Handle Drag-and-Drop or Click Stone Swap during Setup
  const handleStoneSwap = (from: BoardCoord, to: BoardCoord) => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage(onlineIsGuest ? '🧩 함정 배치는 방장만 할 수 있습니다.' : '👀 관전 모드입니다.');
      return;
    }
    sound.playStoneClick();
    const newGrid = grid.map((row) => [...row]);
    const temp = newGrid[from.r][from.c];
    newGrid[from.r][from.c] = newGrid[to.r][to.c];
    newGrid[to.r][to.c] = temp;
    setGrid(newGrid);
    setStatusMessage(`돌 교환 완료: (${from.r + 1},${from.c + 1}) ↔ (${to.r + 1},${to.c + 1}). 함정 및 연결 경로가 갱신되었습니다.`);
  };

  // Transition: Both players agree and ready to initiate with Center Stone
  const handleProceedToReadyToStart = () => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage(onlineIsGuest ? '⏳ 방장이 게임을 시작할 때까지 기다려 주세요.' : '👀 관전 모드입니다.');
      return;
    }
    sound.playStoneClick();
    setPhase('READY_TO_START');
    const attackerName = players.find((p) => p.id === firstAttackerChoice)?.name || '선공자';
    setStatusMessage(
      `[선공 착수 대기] ${attackerName}가 바둑판 정 중앙 화점(천원 흑돌)을 클릭하여 떼어내면 게임이 시작됩니다!`
    );
  };

  // Center Stone Removal: The official Game Start Trigger
  const handleCenterStoneRemove = () => {
    if (onlineActive && !applyingRemoteRef.current) {
      if (!onlineIsHost) {
        if (onlineIsGuest && phase === 'READY_TO_START' && firstAttackerChoice === 'player_2') {
          online.sendIntent({ type: 'CENTER_REMOVE' });
        } else {
          setStatusMessage(
            onlineIsGuest ? '⏳ 상대(방장) 차례 대기 중…' : '👀 관전 모드입니다. 대국을 실시간으로 관전할 수 있어요.'
          );
        }
        return;
      }
      if (onlineLocalIsActiveActor() === false) {
        setStatusMessage('⏳ 상대 차례 대기 중…');
        return;
      }
    }
    const centerR = Math.floor(grid.length / 2);
    const centerC = Math.floor(grid[0].length / 2);
    sound.playStoneClick();

    // Remove center stone
    const newGrid = grid.map((row) => [...row]);
    newGrid[centerR][centerC] = null;
    setGrid(newGrid);
    setRoundStartGrid(newGrid.map((row) => [...row]));

    // Initialize round with chosen first attacker
    setCurrentAttackerId(firstAttackerChoice);
    setBiddingPlayerId(firstAttackerChoice);
    resetRoundState();

    const attackerName = players.find((p) => p.id === firstAttackerChoice)?.name || '선공자';
    setStatusMessage(
      `게임 시작! 정 중앙 천원 흑돌이 떼어져 첫 개방 통로가 열렸습니다. ${attackerName}(선공)의 숫자 패드에 빨간 램프가 켜졌습니다. 점수를 제시하세요!`
    );
  };

  // 🤖 AI Automation 1: Center Stone Removal when AI is First Attacker
  useEffect(() => {
    if (phase !== 'READY_TO_START' || isPaused) return;
    const attacker = players.find((p) => p.id === firstAttackerChoice);
    if (!attacker?.isComputer) return;

    setIsAiThinking(true);
    setStatusMessage('[🤖 AI 착수 준비] 인공지능이 첫 수로 정 중앙 천원 흑돌을 떼어낼 준비를 하고 있습니다...');
    const timer = setTimeout(() => {
      handleCenterStoneRemove();
      setIsAiThinking(false);
    }, 1300);

    return () => clearTimeout(timer);
  }, [phase, firstAttackerChoice, players, isPaused]);

  // 🤖 AI Automation 2: Automated Bidding when AI has bidding right
  useEffect(() => {
    if (phase !== 'BIDDING' || isPaused) return;
    const bidder = players.find((p) => p.id === biddingPlayerId);
    if (!bidder?.isComputer || bidder.skipNextRound) return;
    // 상대 공격수에게 점수를 제시하고 5초 스톱 대기 중이거나 이미 제시 완료된 경우 중복 제시 방지
    if (higherBidWindowRemaining !== null) return;
    if (currentBidScore !== null && currentAttackerId === bidder.id) return;

    setIsAiThinking(true);
    setStatusMessage(`[🤖 AI 연산 중] 인공지능(${bidder.name})이 19x19 바둑판 라인과 최적 점수를 분석 중입니다...`);

    const thinkTimer = setTimeout(() => {
      const overall = getOverallBoardMaxScore(grid);
      const chosenColor = overall.maxScore > 0 ? overall.bestColor : targetColor;
      if (chosenColor !== targetColor) {
        setTargetColor(chosenColor);
      }
      const decision = computeAiBid(grid, chosenColor, aiDifficulty, challengedBidScore);
      const scoreStr = String(decision.targetScore);
      setAiPlannedPath(decision.plannedPath);

      // AI enters score into keypad
      setInputScores((prev) => ({ ...prev, [bidder.id]: scoreStr }));
      sound.playKeyClick();

      const submitTimer = setTimeout(() => {
        setIsAiThinking(false);
        handleScoreSubmit(bidder.id, decision.targetScore);
      }, 750);

      return () => clearTimeout(submitTimer);
    }, 1000);

    return () => clearTimeout(thinkTimer);
  }, [
    phase,
    biddingPlayerId,
    isPaused,
    grid,
    targetColor,
    aiDifficulty,
    challengedBidScore,
    players,
    higherBidWindowRemaining,
    currentBidScore,
    currentAttackerId,
  ]);

  // 🤖 AI Automation 3: AI Defender Go & Stop Decision during Decision Window
  useEffect(() => {
    if (phase !== 'BIDDING' || isPaused || higherBidWindowRemaining === null || currentBidScore === null) return;
    const defender = players.find((p) => p.id !== currentAttackerId);
    if (!defender?.isComputer) return;

    // 🚨 핵심 규칙 1: 이미 스톱(STOP)이 선언되어 공격권 쟁탈 중인 경우 (stopChallengerId !== null),
    // 상대방(AI/인간 모두)은 절대 재스톱을 걸 수 없음! 스톱을 건 선수가 온전히 알을 떼어낼 수 있도록 즉시 [고(GO)] 승인!
    if (stopChallengerId !== null) {
      sound.playClearChime();
      setHigherBidWindowRemaining(null);
      setPhase('REMOVING');
      setPerStoneTimeRemaining(settings.bidTimeLimit);
      setBidTimeRemaining(settings.bidTimeLimit);
      const attacker = players.find((p) => p.id === currentAttackerId);
      setStatusMessage(
        `[🟢 AI 고(GO) 인정] 인공지능(${defender.name})이 ${attacker?.name || '상대방'}의 [${currentBidScore}점] 스톱 역공을 인정했습니다! ${attacker?.name}님이 알떼기를 시작합니다!`
      );
      return;
    }

    // 🚨 한번 쉬기에 걸린 AI 공격자는 상대 점수 제시에 스톱을 걸 수 없음 -> 자동으로 [고(GO)] 승인
    if (defender.skipNextRound || (defender.penaltySecondsRemaining && defender.penaltySecondsRemaining > 0)) {
      const autoGoTimer = setTimeout(() => {
        if (phase !== 'BIDDING' || higherBidWindowRemaining === null || currentBidScore === null) return;
        sound.playClearChime();
        setHigherBidWindowRemaining(null);
        setPhase('REMOVING');
        setPerStoneTimeRemaining(settings.bidTimeLimit);
        setBidTimeRemaining(settings.bidTimeLimit);
        const attacker = players.find((p) => p.id === currentAttackerId);
        if (planAndArmHumanAutoRemoval('[🟢 AI 고(GO) 자동 승인 · 🤖 자동 알떼기]') === 'skipped') {
          setStatusMessage(
            `[🟢 AI 고(GO) 자동 승인] 인공지능(${defender.name})은 '한 번 쉬기' 벌칙 상태이므로 스톱 불가, ${attacker?.name || '상대방'}의 [${currentBidScore}점] 알떼기 진행을 승인합니다!`
          );
        }
      }, 800);
      return () => clearTimeout(autoGoTimer);
    }

    setIsAiThinking(true);
    setStatusMessage(
      `[🤖 AI 고/스톱 심사 중] 인공지능(${defender.name})이 바둑판의 최고점수를 분석하여 고/스톱을 판정하고 있습니다... (제시: ${currentBidScore}점)`
    );

    const decideTimer = setTimeout(() => {
      setIsAiThinking(false);
      if (phase !== 'BIDDING' || higherBidWindowRemaining === null || currentBidScore === null) return;

      const blackAnalysis = analyzeBoardMaxScore(grid, 'black', 150);
      const whiteAnalysis = analyzeBoardMaxScore(grid, 'white', 150);
      const targetAnalysis = targetColor === 'black' ? blackAnalysis : whiteAnalysis;
      const isWhiteBetter = whiteAnalysis.maxScore > blackAnalysis.maxScore;
      const bestAnalysis = isWhiteBetter ? whiteAnalysis : blackAnalysis;

      const maxAchievable = targetAnalysis.maxScore;
      const effectiveMax = Math.max(maxAchievable, bestAnalysis.maxScore);

      // AI decision: If higher score is achievable and AI auto-stop is enabled -> AI calls STOP!
      if (effectiveMax > currentBidScore && settings.aiAutoStop !== false) {
        sound.playRuleViolationBuzzer();
        const winningAnalysis = targetAnalysis.maxScore > currentBidScore ? targetAnalysis : bestAnalysis;
        const winningColor = winningAnalysis.color;
        const finalScore = winningAnalysis.maxScore;

        if (winningColor !== targetColor) {
          setTargetColor(winningColor);
        }

        setStopChallengerId(defender.id);
        setChallengedBidScore(currentBidScore);
        setCurrentAttackerId(defender.id);
        setBiddingPlayerId(defender.id);
        setCurrentBidScore(finalScore);
        setAiPlannedPath(winningAnalysis.bestPathSample);
        setInputScores((prev) => ({
          ...prev,
          [defender.id]: String(finalScore),
        }));
        // ✋ 사용자 요청: AI가 스톱으로 공격권을 잡아도 바로 알떼기하지 않고,
        //    사람이 '고'라고 말하거나 [고(GO)] 버튼을 누를 때까지 대기한다. (재스톱 불가는 그대로 유지)
        setHigherBidWindowRemaining(1); // 결정 카운트다운 정지(1) — [고(GO)] 버튼·음성 '고' 활성 상태 유지
        aiGoWaitPendingRef.current = true;
        setAiGoWaitPending(true);
        setPhase('BIDDING');
        setPerStoneTimeRemaining(settings.bidTimeLimit);
        setBidTimeRemaining(settings.bidTimeLimit);
        setCurrentPath([]);

        const scoreDiff = finalScore - currentBidScore;
        // 🔴 사용자 요청: 중앙 경고 모달을 띄우지 않고, 후공자(AI) 진영에 빨간 레드카드처럼 스톱과 제시 점수를 커다랗게 보여줌
        setRedCardAlert({
          playerId: defender.id,
          score: finalScore,
          diff: scoreDiff,
          playerName: defender.name,
        });

        setStatusMessage(
          `[✋ AI 스톱 역공: ${finalScore}점!] 인공지능이 더 높은 [${finalScore}점(+${scoreDiff}점)]으로 스톱을 걸었습니다! '고'라고 말씀하시거나 [고(GO)] 버튼을 누르면 AI가 알떼기를 시작합니다!`
        );
      } else {
        // AI decides GO!
        sound.playClearChime();
        setHigherBidWindowRemaining(null);
        setPhase('REMOVING');
        setPerStoneTimeRemaining(settings.bidTimeLimit);
        setBidTimeRemaining(settings.bidTimeLimit);

        const attacker = players.find((p) => p.id === currentAttackerId);
        if (planAndArmHumanAutoRemoval('[🟢 AI 고(GO) 승인 · 🤖 자동 알떼기]') === 'skipped') {
          setStatusMessage(
            `[🟢 AI: 고(GO) 승인] AI: "선공자(${attacker?.name || '선공자'})가 최적 점수(${currentBidScore}점)를 제시했습니다! 스톱 불가, [고(GO)]로 진행을 승인합니다!"`
          );
        }
      }
    }, 1500);

    return () => clearTimeout(decideTimer);
  }, [
    phase,
    isPaused,
    higherBidWindowRemaining !== null,
    currentBidScore,
    currentAttackerId,
    grid,
    targetColor,
    settings.aiAutoStop,
    settings.bidTimeLimit,
    players,
    stopChallengerId,
  ]);

  // 🤖 AI Automation 4: AI 공격자 + 사람 공격자(자동 알떼기) 모두 목표 경로의 돌을 750ms 간격으로 자동으로 떼어낸다.
  //  - AI 공격자: [고(GO)] 확인 후 REMOVING 진입 시 자동 알떼기
  //  - 사람 공격자: 결정 시간 만료 자동 [고(GO)] / AI 후공 승인 시 humanAutoRemoval이 켜지면 자동 알떼기 (수동 클릭 시 즉시 해제)
  //  - 온라인 1:1: 방장(호스트)만 루프를 돌린다 (게스트·관전자는 스냅샷만 미러링)
  useEffect(() => {
    if ((phase !== 'REMOVING' && phase !== 'REMOVAL_START_WAIT') || isPaused || currentBidScore === null) return;
    const attacker = players.find((p) => p.id === currentAttackerId);
    if (!attacker) return;
    const isAiAttacker = !!attacker.isComputer && !attacker.skipNextRound;
    const isHumanAutoAttacker = !attacker.isComputer && humanAutoRemoval;
    if (!isAiAttacker && !isHumanAutoAttacker) return;
    if (onlineActive && !onlineIsHost) return;

    const plannedPath = isAiAttacker ? aiPlannedPath : humanAutoPath;

    const stoneTimer = setTimeout(() => {
      // 사람 자동 알떼기: 수동 클릭 등으로 이미 해제되었다면 아무 것도 하지 않는다.
      if (!isAiAttacker && !humanAutoRemovalRef.current) return;

      let nextStone: BoardCoord | null = null;
      if (currentPath.length === 0) {
        if (
          plannedPath.length > 0 &&
          grid[plannedPath[0].r]?.[plannedPath[0].c] === targetColor &&
          isStartingPoint(grid, plannedPath[0].r, plannedPath[0].c)
        ) {
          nextStone = plannedPath[0];
        } else if (isAiAttacker) {
          const starts = getValidNextStones(grid, [], targetColor);
          if (starts.length > 0) nextStone = starts[0];
        }
      } else {
        const idx = currentPath.length;
        if (
          plannedPath.length > idx &&
          isValidStep(grid, currentPath, targetColor, plannedPath[idx].r, plannedPath[idx].c)
        ) {
          nextStone = plannedPath[idx];
        } else if (isAiAttacker) {
          const valids = getValidNextStones(grid, currentPath, targetColor);
          if (valids.length > 0) nextStone = valids[0];
        }
      }

      if (nextStone) {
        if (isAiAttacker) {
          setStatusMessage(
            `[🤖 AI 알떼기 착수] (${nextStone.r + 1},${nextStone.c + 1}) 돌을 떼어냈습니다. (목표: ${currentBidScore}점)`
          );
        } else {
          const totalNeeded = Math.max(1, Math.round(currentBidScore / STONE_SCORES[targetColor]));
          setStatusMessage(
            `[🤖 자동 알떼기] (${nextStone.r + 1},${nextStone.c + 1}) 돌을 떼어냈습니다. (${currentPath.length + 1}/${totalNeeded}개 · 목표: ${currentBidScore}점)`
          );
        }
        handleStoneClick(nextStone.r, nextStone.c, true);
      } else if (isHumanAutoAttacker) {
        // 경로가 더 이상 이어지지 않으면 자동 알떼기를 멈추고 수동 조작으로 넘긴다.
        humanAutoRemovalRef.current = false;
        setHumanAutoRemoval(false);
        setStatusMessage(
          `[🤖 자동 알떼기 중단] 이어 뗄 수 있는 다음 돌이 없습니다. 바둑판에서 직접 돌을 선택해 주세요. (목표: ${currentBidScore}점)`
        );
      }
    }, 750);

    return () => clearTimeout(stoneTimer);
  }, [
    phase,
    currentAttackerId,
    isPaused,
    currentPath,
    grid,
    targetColor,
    currentBidScore,
    aiPlannedPath,
    humanAutoRemoval,
    humanAutoPath,
    players,
    onlineActive,
    onlineIsHost,
  ]);

  // 🧹 알떼기 단계가 끝나면(라운드 성공·실패·초기화·다음 판) 사람 자동 알떼기 상태를 해제한다.
  useEffect(() => {
    if (phase !== 'REMOVING' && phase !== 'REMOVAL_START_WAIT') {
      if (humanAutoRemovalRef.current || humanAutoRemoval) {
        humanAutoRemovalRef.current = false;
        setHumanAutoRemoval(false);
        setHumanAutoPath([]);
      }
    }
  }, [phase, humanAutoRemoval]);

  // 🧹 AI 고(GO) 대기 상태는 BIDDING 결정 창이 닫히면(고·스톱·정정·점수 제출·라운드 전환) 자동으로 해제한다.
  useEffect(() => {
    if (phase !== 'BIDDING' || higherBidWindowRemaining === null) {
      if (aiGoWaitPendingRef.current || aiGoWaitPending) {
        aiGoWaitPendingRef.current = false;
        setAiGoWaitPending(false);
      }
    }
  }, [phase, higherBidWindowRemaining, aiGoWaitPending]);

  // Return to Setup mode to adjust Hwajeom positions & traps
  const handleReturnToSetup = () => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage(onlineIsGuest ? '🧩 함정 재배치는 방장만 할 수 있습니다.' : '👀 관전 모드입니다.');
      return;
    }
    setPhase('SETUP');
    setCurrentPath([]);
    setShowSolution(false);
    setStatusMessage('함정 제작 모드로 전환되었습니다. 돌을 드래그하거나 화점을 클릭하여 배치하세요.');
  };

  // Hwajeom (Star Point) Click Handler in Setup Mode
  const handleHwajeomClick = (r: number, c: number) => {
    if (phase !== 'SETUP') return;
    if (onlineActive && !onlineIsHost) return;
    const hw = HWAJEOM_POINTS.find((h) => h.r === r && h.c === c);
    if (!hw) return;

    sound.playStoneClick();
    const currentOrient = hwajeomConfig[hw.id] || hw.defaultOrient;
    const nextOrient: 'horizontal' | 'vertical' | 'none' =
      currentOrient === 'none'
        ? 'horizontal'
        : currentOrient === 'horizontal'
        ? 'vertical'
        : 'none';

    const newConfig = { ...hwajeomConfig, [hw.id]: nextOrient };
    setHwajeomConfig(newConfig);

    const newGrid = grid.map((row) => [...row]);
    applyMixedPatternAtHwajeom(newGrid, r, c, nextOrient);
    setGrid(newGrid);

    setStatusMessage(
      `${hw.name} 혼합패턴: ${
        nextOrient === 'none' ? '해제됨 (순수 교차)' : nextOrient === 'horizontal' ? '가로 혼합 적용' : '세로 혼합 적용'
      }`
    );
  };

  // Quick Hwajeom Layout Buttons
  const handleApplyHwajeomPreset = (type: 'pdf5' | 'all9' | 'center' | 'clean') => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage(onlineIsGuest ? '🧩 화점 패턴은 방장만 변경할 수 있습니다.' : '👀 관전 모드입니다.');
      return;
    }
    sound.playStoneClick();
    const newGrid = createBase19x19Board();
    const newConfig: Record<string, 'horizontal' | 'vertical' | 'none'> = {};

    HWAJEOM_POINTS.forEach((hw) => {
      let orient: 'horizontal' | 'vertical' | 'none' = 'none';
      if (type === 'pdf5') {
        orient = hw.defaultOrient;
      } else if (type === 'all9') {
        orient = hw.r === 9 && hw.c === 9 ? 'horizontal' : (hw.r === 9 ? 'vertical' : 'horizontal');
      } else if (type === 'center') {
        orient = hw.id === 'hw_mc' ? 'horizontal' : 'none';
      } else if (type === 'clean') {
        orient = 'none';
      }
      newConfig[hw.id] = orient;
      if (orient !== 'none') {
        applyMixedPatternAtHwajeom(newGrid, hw.r, hw.c, orient);
      }
    });

    setHwajeomConfig(newConfig);
    setGrid(newGrid);
    setStatusMessage(
      type === 'pdf5'
        ? 'PDF 1p 도면 5대 화점 혼합패턴이 기본 적용되었습니다.'
        : type === 'all9'
        ? '9대 화점 전체에 혼합패턴이 적용되었습니다 (초고득점 모드).'
        : type === 'center'
        ? '중앙 천원(화점)에만 혼합패턴이 적용되었습니다.'
        : '모든 화점이 순수 교차판으로 초기화되었습니다.'
    );
  };

  // Main 1-second interval timer loop (안정적 1초 고정 인터벌 - 불필요한 매초 재생성 방지)
  useEffect(() => {
    if (isPaused || phase === 'SETUP' || phase === 'READY_TO_START') return;
    // 🌐 온라인 게스트·관전자는 로컬 타이머를 돌리지 않고 호스트 스냅샷(turnEndsAt)으로 표시
    if (onlineActive && !onlineIsHost) return;

    const timer = setInterval(() => {
      const curPhase = phaseRef.current;

      // 1. Initial Bidding Phase (-20sec)
      if (curPhase === 'BIDDING') {
        setHigherBidWindowRemaining((prev) => {
          if (prev === null) {
            setBidTimeRemaining((bidPrev) => {
              if (bidPrev <= 1) {
                handleBidTimeout();
                return settingsRef.current.bidTimeLimit;
              }
              return bidPrev - 1;
            });
            return null;
          }
          if (prev <= 1) {
            const attacker = playersRef.current.find((p) => p.id === currentAttackerIdRef.current);
            const defender = playersRef.current.find((p) => p.id !== currentAttackerIdRef.current);
            // ✋ 사용자 요청: AI 공격자 차례에는 시간 만료로 자동 진행하지 않고,
            //    사람이 '고'라고 말하거나 [고(GO)] 버튼을 누를 때까지 대기한다 (카운트다운 정지).
            if (attacker?.isComputer) {
              if (!aiGoWaitPendingRef.current) {
                aiGoWaitPendingRef.current = true;
                setAiGoWaitPending(true);
                sound.playClearChime();
                setStatusMessage(
                  `[✋ AI 알떼기 대기] '고'라고 말씀하시거나 [고(GO)] 버튼을 누르면 AI(${attacker.name})가 [${currentBidScoreRef.current}점] 알떼기를 시작합니다.`
                );
              }
              return 1;
            }
            sound.playClearChime();
            setPhase('REMOVING');
            setPerStoneTimeRemaining(settingsRef.current.bidTimeLimit);
            setBidTimeRemaining(settingsRef.current.bidTimeLimit);
            // 🤖 사람 공격자: 시간 만료 자동 [고(GO)] → 목표 점수 경로로 자동 알떼기 시작
            const armResult = planAndArmHumanAutoRemoval('[🤖 시간 만료 자동 알떼기]');
            if (armResult === 'skipped') {
              setStatusMessage(
                `[⏱️ 시간 만료 자동 진행] 후공자(${defender?.name || '후공자'})가 ${settingsRef.current.goStopDecisionLimit || 10}초 내에 결정하지 않아 자동으로 [고(GO)]가 선택되었습니다! ${attacker?.name || '선공자'} 알떼기 공격 시작! (제시 점수: ${currentBidScoreRef.current}점)`
              );
            }
            return null;
          }
          sound.playTimerTick();
          return prev - 1;
        });
      }

      // 2. Removal Phase (Attack time limit)
      if (curPhase === 'REMOVAL_START_WAIT' || curPhase === 'REMOVING') {
        setPerStoneTimeRemaining((prev) => {
          if (prev <= 1) {
            const pointsGathered = currentPathRef.current.length * STONE_SCORES[targetColorRef.current || 'black'];
            handleRemovalFailure('공격 제한시간 초과', pointsGathered);
            return 0;
          }
          sound.playTimerTick();
          return prev - 1;
        });
      }

      // 3. Penalty Timer Countdown: 한 번 쉬기 벌칙은 해당 시간(공격 제한시간)이 지나면 벌칙에서 자동으로 벗어남
      setPlayers((prev) => {
        let hasActivePenalty = false;
        for (const p of prev) {
          if (p.penaltySecondsRemaining && p.penaltySecondsRemaining > 0) {
            hasActivePenalty = true;
            break;
          }
        }
        if (!hasActivePenalty) return prev;

        return prev.map((p) => {
          if (p.penaltySecondsRemaining && p.penaltySecondsRemaining > 0) {
            const nextSec = p.penaltySecondsRemaining - 1;
            if (nextSec <= 0) {
              sound.playClearChime();
              setStatusMessage(`[벌칙 자동 해제] ${p.name}님의 한 번 쉬기 벌칙 시간이 만료되어 벌칙에서 벗어났습니다.`);
              return {
                ...p,
                skipNextRound: false,
                penaltySecondsRemaining: 0,
              };
            }
            return {
              ...p,
              penaltySecondsRemaining: nextSec,
            };
          }
          return p;
        });
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [phase, isPaused, onlineActive, onlineIsHost]);

  // Transition: Defender decides GO or 10-second timeout automatically triggers GO
  const handleDefenderGoDecision = (isAutoTimeout = false) => {
    // 🌐 온라인: 게스트는 GO 의도만 전송, 호스트는 자기 차례(방어자)일 때만 실행
    if (onlineActive && !applyingRemoteRef.current) {
      if (!onlineIsHost) {
        if (onlineIsGuest && phase === 'BIDDING' && higherBidWindowRemaining !== null && currentAttackerId !== 'player_2') {
          online.sendIntent({ type: 'GO' });
        }
        return;
      }
      if (onlineLocalIsActiveActor() === false) {
        setStatusMessage('⏳ 상대 차례 대기 중…');
        return;
      }
    }
    sound.playClearChime();
    setBoardVoiceOverlay(null); // 알떼기 진행 즉시 화면에서 오버레이 완전 제거
    setHigherBidWindowRemaining(null);
    aiGoWaitPendingRef.current = false;
    setAiGoWaitPending(false);
    setPhase('REMOVING');
    setPerStoneTimeRemaining(settingsRef.current.bidTimeLimit);
    setBidTimeRemaining(settingsRef.current.bidTimeLimit);

    const curAttackerId = currentAttackerIdRef.current;
    const attacker = playersRef.current.find((p) => p.id === curAttackerId);
    const defender = playersRef.current.find((p) => p.id !== curAttackerId);
    const isStopChallenge = stopChallengerIdRef.current !== null;

    if (isAutoTimeout) {
      // 🤖 사람 공격자: 시간 만료 자동 [고(GO)] → 목표 점수 경로로 자동 알떼기 시작
      if (planAndArmHumanAutoRemoval('[🤖 시간 만료 자동 알떼기]') === 'skipped') {
        setStatusMessage(
          isStopChallenge
            ? `[⏱️ 시간 만료 자동 진행] 선공자(${defender?.name || '선공자'})의 결정 시간(${settingsRef.current.goStopDecisionLimit || 10}초)이 지나 자동으로 [고(GO)]가 선택되었습니다! 후공자(${attacker?.name || '후공자'})가 [${currentBidScoreRef.current}점] 알떼기를 시작합니다!`
            : `[⏱️ 시간 만료 자동 진행] 후공자(${defender?.name || '후공자'})가 ${settingsRef.current.goStopDecisionLimit || 10}초 내에 결정하지 않아 자동으로 [고(GO)]가 선택되었습니다! ${attacker?.name || '선공자'} 알떼기 공격 시작! (제시 점수: ${currentBidScoreRef.current}점)`
        );
      }
    } else {
      setStatusMessage(
        isStopChallenge
          ? `[🟢 선공자: 고(GO) 선택] 선공자(${defender?.name || '선공자'})가 후공자의 [${currentBidScoreRef.current}점] 스톱 제시를 승인했습니다! 후공자(${attacker?.name || '후공자'})가 알을 떼어갑니다!`
          : `[🟢 후공자: 고(GO) 결정] 후공자(${defender?.name || '후공자'})가 선공자의 [${currentBidScoreRef.current}점] 제시를 승인했습니다! ${attacker?.name || '선공자'} 알떼기 공격 시작!`
      );
    }
  };

  // Timeout during bidding
  const handleBidTimeout = () => {
    sound.playRuleViolationBuzzer();

    const curStopChallenger = stopChallengerIdRef.current;
    const curChallengedScore = challengedBidScoreRef.current;
    const curFirstBidder = firstBidderIdRef.current;

    // 스톱 발동 후 시간 초과 시: 스톱 실패로 간주하여 1회 쉬기 벌칙 및 공격권 선공자 반환
    if (curStopChallenger !== null && curChallengedScore !== null) {
      const challenger = playersRef.current.find((p) => p.id === curStopChallenger);
      const originalAttackerId =
        curFirstBidder && curFirstBidder !== curStopChallenger
          ? curFirstBidder
          : curStopChallenger === 'player_1'
          ? 'player_2'
          : 'player_1';
      const originalAttacker = playersRef.current.find((p) => p.id === originalAttackerId);
      const originalScore = curChallengedScore;

      setPlayers((prev) =>
        prev.map((p) => {
          if (p.id === curStopChallenger) {
            return {
              ...p,
              skipNextRound: true,
              penaltySecondsRemaining: settingsRef.current.bidTimeLimit,
              mistakes: p.mistakes + 1,
            };
          }
          return p;
        })
      );

      const resetGrid = roundStartGrid.map((row) => [...row]);
      const originalAttackerIsAi = !!originalAttacker?.isComputer;
      setCurrentAttackerId(originalAttackerId);
      setBiddingPlayerId(originalAttackerId);
      setCurrentBidScore(originalScore);
      setPerStoneTimeRemaining(settingsRef.current.bidTimeLimit);
      setBidTimeRemaining(settingsRef.current.bidTimeLimit);
      setStopChallengerId(null);
      setChallengedBidScore(null);
      setGrid(resetGrid);
      setCurrentPath([]);

      setRuleViolationAlert({
        title: "스톱 시간 초과: '한 번 쉬기' 벌칙",
        message: `${challenger?.name || '후공자'}님이 제한시간 내 점수를 제시하지 못해 공격권이 선공자에게 복귀됩니다.`,
        highlightText: "'한 번 쉬기' 벌칙",
      });

      if (originalAttackerIsAi) {
        // ✋ AI 공격자 복귀: 사람이 '고'라고 말하거나 [고(GO)] 버튼을 누를 때까지 대기 (자동으로 알떼기 시작하지 않음)
        setHigherBidWindowRemaining(1);
        aiGoWaitPendingRef.current = true;
        setAiGoWaitPending(true);
        setPhase('BIDDING');
        setStatusMessage(
          `[스톱 실패 · ✋ AI 알떼기 대기] ${challenger?.name} 시간 초과로 '한 번 쉬기' 벌칙 적용! 공격권이 AI(${originalAttacker?.name})에게 반환되었습니다. '고'라고 말씀하시거나 [고(GO)] 버튼을 누르면 AI가 [${originalScore}점] 알떼기를 시작합니다.`
        );
      } else {
        setPhase('REMOVING');
        // 🤖 사람 공격자: 시간 초과로 공격권이 복귀되었으므로 목표 점수 경로로 자동 알떼기 시작
        if (planAndArmHumanAutoRemoval('[🤖 시간 만료 자동 알떼기]', resetGrid) === 'skipped') {
          setStatusMessage(
            `[스톱 실패] ${challenger?.name} 시간 초과로 '한 번 쉬기' 벌칙 적용! 공격권이 ${originalAttacker?.name}에게 반환되었습니다.`
          );
        }
      }
      return;
    }

    setStatusMessage('점수 제시 제한시간(-20초)이 초과되어 공격권이 이전됩니다.');
    transferAttackRight(false);
  };

  // Turn transfer helper
  const transferAttackRight = (wasMistake: boolean) => {
    const curAttacker = currentAttackerIdRef.current;
    setPlayers((prev) =>
      prev.map((p) => {
        if (p.id === curAttacker && wasMistake) {
          return { ...p, mistakes: p.mistakes + 1 };
        }
        return p;
      })
    );

    const nextId =
      gameMode === '4p'
        ? getNextPlayer4P(curAttacker)
        : curAttacker === 'player_1'
        ? 'player_2'
        : 'player_1';

    setCurrentAttackerId(nextId);
    setBiddingPlayerId(nextId);
    resetRoundState();
  };

  const getNextPlayer4P = (currentId: string) => {
    const order = ['player_1', 'player_2', 'player_3', 'player_4'];
    const idx = order.indexOf(currentId);
    return order[(idx + 1) % order.length];
  };

  // 🚨 사용자 핵심 규칙 4: 선공자가 점수를 제시한 후 후공자가 더 높은 점수로 스톱을 걸었지만
  // 실수를 해서 알을 떼어가지 못할 때에도 후공자가 선공자에게 고 앤 스톱을 통해서 선공자에게 점수를 주도록 한다.
  // 지정된 고 앤 스톱 시간이 지나면 알떼기할 수 있다.
  const handleStopChallengerFailure = (reason: string) => {
    sound.playRuleViolationBuzzer();
    const challengerId = stopChallengerId || currentAttackerId;
    const challenger = players.find((p) => p.id === challengerId);
    const originalAttackerId =
      firstBidderId && firstBidderId !== challengerId
        ? firstBidderId
        : challengerId === 'player_1'
        ? 'player_2'
        : 'player_1';
    const originalAttacker = players.find((p) => p.id === originalAttackerId);
    const originalScore = challengedBidScore || currentBidScore || 0;
    const decisionLimit = settings.goStopDecisionLimit || 10;

    // 1. 후공자(스톱 도전자)에게 착오 1회 가산 및 '한 번 쉬기' 벌칙 부여
    setPlayers((prev) =>
      prev.map((p) => {
        if (p.id === challengerId) {
          return {
            ...p,
            mistakes: p.mistakes + 1,
            skipNextRound: true,
            penaltySecondsRemaining: settings.bidTimeLimit,
          };
        }
        return p;
      })
    );

    // 2. 바둑판 원상 복원 및 경로 초기화 (선공자가 온전히 알떼기를 할 수 있도록)
    setGrid(roundStartGrid.map((row) => [...row]));
    setCurrentPath([]);

    // 3. 선공자에게 공격권 및 원래 점수 복귀
    setCurrentAttackerId(originalAttackerId);
    setBiddingPlayerId(originalAttackerId);
    setFirstBidderId(originalAttackerId);
    setCurrentBidScore(originalScore);
    setStopChallengerId(null);
    setChallengedBidScore(null);
    setInputScores((prev) => ({ ...prev, [challengerId]: '' }));

    // 4. 고 앤 스톱 결정 단계 진입 (지정된 시간 동안 고/스톱 결정, 시간 지나면 자동 알떼기)
    setPhase('BIDDING');
    setHigherBidWindowRemaining(decisionLimit);
    setBidTimeRemaining(settings.bidTimeLimit);
    setPerStoneTimeRemaining(settings.bidTimeLimit);

    // 5. 알림 팝업 및 상태 메시지
    setRuleViolationAlert({
      title: "스톱 실패: '한 번 쉬기' 벌칙",
      message: `${challenger?.name || '후공자'} 알떼기 실패 (${reason})\n공격권이 선공자에게 복귀됩니다.`,
      highlightText: "'한 번 쉬기' 벌칙",
    });

    setStatusMessage(
      `[후공자 스톱 실패] ${challenger?.name} 알떼기 실패(${reason})! 선공자(${originalAttacker?.name})에게 [${originalScore}점] 공격권이 반환되었습니다. 고 앤 스톱 시간(${decisionLimit}초) 후 알떼기가 시작됩니다.`
    );
  };

  // ✋ 스톱 선언 및 높은 점수 즉시 확정 (음성 "스톱 8점", 키패드 스톱 후 점수 확정 등)
  const handleCallStopWithScore = (challengerId: string, scoreVal: number) => {
    // 🌐 온라인: 게스트의 스톱 점수 제시는 SUBMIT_BID 의도로 위임
    if (onlineActive && !applyingRemoteRef.current) {
      if (!onlineIsHost) {
        if (onlineIsGuest && challengerId === 'player_2') {
          online.sendIntent({ type: 'SUBMIT_BID', score: scoreVal });
        }
        return;
      }
      if (onlineLocalIsActiveActor() === false) {
        setStatusMessage('⏳ 상대 차례 대기 중…');
        return;
      }
    }
    // 🚨 핵심 규칙: 이미 다른 선수가 스톱(STOP)을 선언하여 공격권 쟁탈 중인 경우 재스톱 불가!
    if (stopChallengerIdRef.current !== null && stopChallengerIdRef.current !== challengerId) {
      sound.playRuleViolationBuzzer();
      setStatusMessage('[스톱 불가] 이미 스톱이 선언되어 공격권 쟁탈이 진행 중입니다. 재스톱은 불가합니다.');
      return;
    }

    const challenger = playersRef.current.find((p) => p.id === challengerId);

    // 🚨 한번 쉬기 벌칙 상태 검사
    if (challenger?.skipNextRound || (challenger?.penaltySecondsRemaining && challenger.penaltySecondsRemaining > 0)) {
      sound.playRuleViolationBuzzer();
      setStatusMessage(`[스톱 불가] ${challenger?.name || '공격자'}님은 '한 번 쉬기' 벌칙 상태이므로 스톱을 걸 수 없습니다!`);
      return;
    }

    const challengedScore = challengedBidScoreRef.current ?? currentBidScoreRef.current ?? 0;
    if (scoreVal <= challengedScore) {
      sound.playRuleViolationBuzzer();
      handleStopChallengerFailure(`선공자 제시 점수(${challengedScore}점) 이하(${scoreVal}점) 제시`);
      return;
    }

    sound.playStoneClick();
    const diff = scoreVal - challengedScore;

    // 공격권을 스톱을 건 도전자에게 즉시 100% 확정 이전!
    setStopChallengerId(challengerId);
    setChallengedBidScore(challengedScore);
    setCurrentBidScore(scoreVal);
    setCurrentAttackerId(challengerId);
    setBiddingPlayerId(challengerId);
    setInputScores((prev) => ({ ...prev, [challengerId]: String(scoreVal) }));
    setHigherBidWindowRemaining(null); // 🚨 재스톱 불가이므로 대기 카운트다운을 열지 않고 즉시 알떼기 진입!
    setPhase('REMOVING'); // 🚨 즉시 알떼기 모드 진입하여 공격권 박탈 방지!
    setPerStoneTimeRemaining(settingsRef.current.bidTimeLimit);
    setBidTimeRemaining(settingsRef.current.bidTimeLimit);
    setCurrentPath([]);
    setGrid(roundStartGrid.map((row) => [...row]));

    // 🔴 사용자 요청: 후공자(스톱 도전자) 진영에 빨간 레드카드처럼 스톱과 제시 점수를 커다랗게 보여줌
    setRedCardAlert({
      playerId: challengerId,
      score: scoreVal,
      diff: diff > 0 ? diff : undefined,
      playerName: challenger?.name || '스톱 도전자',
    });

    setStatusMessage(
      `[✋ 스톱 역공 성공: ${scoreVal}점!] ${challenger?.name}님이 선공자 점수(${challengedScore}점)보다 높은 [${scoreVal}점(+${diff}점)]으로 스톱 공격권을 획득했습니다! 지금 바로 바둑판에서 돌을 클릭하여 알떼기를 진행하세요!`
    );
  };

  // Handle Score Entry by a Player via Keypad
  const handleScoreSubmit = (playerId: string, overrideScore?: number, bypassCheck: boolean = false) => {
    // 🌐 온라인: 게스트는 SUBMIT_BID 의도만 전송, 호스트는 자기 차례일 때만 처리
    if (onlineActive && !applyingRemoteRef.current) {
      if (!onlineIsHost) {
        if (onlineIsGuest && playerId === 'player_2') {
          const rawScore = overrideScore !== undefined ? overrideScore : parseInt(inputScores['player_2'] || '', 10);
          if (isNaN(rawScore) || rawScore <= 0) return;
          online.sendIntent({ type: 'SUBMIT_BID', score: rawScore });
        }
        return;
      }
      if (onlineLocalIsActiveActor() === false) {
        setStatusMessage('⏳ 상대 차례 대기 중…');
        return;
      }
    }
    // 🚨 공격권 행사 기능 제한: 선공자(공격권자)가 지정되었을 때 후공자의 점수 제시 원천 차단
    if (!bypassCheck && biddingPlayerId !== playerId) {
      sound.playRuleViolationBuzzer();
      const attacker = players.find((p) => p.id === biddingPlayerId);
      setStatusMessage(
        `[공격권 제한] 현재 ${attacker?.name || '선공자'}의 공격권 행사 중입니다. 후공자는 점수를 제시할 수 없습니다!`
      );
      return;
    }

    const rawVal = overrideScore !== undefined ? String(overrideScore) : inputScores[playerId];
    const scoreVal = overrideScore !== undefined ? overrideScore : parseInt(rawVal, 10);
    if (isNaN(scoreVal) || scoreVal <= 0) return;

    const player = players.find((p) => p.id === playerId);
    if (player?.skipNextRound) {
      sound.playRuleViolationBuzzer();
      setStatusMessage(`${player.name}님은 현재 '한 번 쉬기' 벌칙 상태입니다.`);
      return;
    }

    // 🚨 스톱 도전 중인 선수가 점수를 입력한 경우: handleCallStopWithScore로 즉시 진입
    if (stopChallengerId === playerId && challengedBidScore !== null) {
      handleCallStopWithScore(playerId, scoreVal);
      return;
    }

    sound.playKeyClick();

    const opponent = players.find((p) => p.id !== playerId);
    const decisionLimit = settings.goStopDecisionLimit || 10;

    // 🎯 일반 선공자 점수 제시 등록 및 상대방 고 앤 스톱 결정 단계 진입
    setCurrentBidScore(scoreVal);
    setBoardVoiceOverlay({
      type: 'score',
      text: String(scoreVal),
      subText: `${scoreVal}점`,
      timestamp: Date.now(),
    });
    setFirstBidderId(playerId);
    setCurrentAttackerId(playerId);
    setBiddingPlayerId(playerId);
    setCurrentPath([]);
    setHigherBidWindowRemaining(decisionLimit);
    setPhase('BIDDING');

    setStatusMessage(
      `[선공자 점수 제시: ${scoreVal}점] ${player?.name || '선공자'}님이 [${scoreVal}점]을 제시했습니다! 후공자(${opponent?.name || '후공자'})는 ${decisionLimit}초 내에 [고(GO)] 또는 [스톱(STOP)]을 결정하세요! (미결정 시 자동 진행)`
    );
  };

  // Opponent calls STOP to challenge (스톱 발동: 최고점수가 더 높다고 판단될 때 역공)
  const handleCallStop = (challengerId: string) => {
    // 🌐 온라인: 게스트는 STOP 의도만 전송, 호스트는 자기 차례(방어자)일 때만 실행
    if (onlineActive && !applyingRemoteRef.current) {
      if (!onlineIsHost) {
        if (
          onlineIsGuest &&
          challengerId === 'player_2' &&
          phase === 'BIDDING' &&
          higherBidWindowRemaining !== null &&
          currentBidScore !== null &&
          stopChallengerId === null &&
          currentAttackerId !== 'player_2'
        ) {
          online.sendIntent({ type: 'STOP' });
        }
        return;
      }
      if (onlineLocalIsActiveActor() === false) {
        setStatusMessage('⏳ 상대 차례 대기 중…');
        return;
      }
    }
    // 🚨 핵심 규칙: 이미 스톱(STOP)이 선언되어 공격권 쟁탈 중인 경우(stopChallengerId !== null) 재스톱 불가!
    if (stopChallengerId !== null) {
      sound.playRuleViolationBuzzer();
      setStatusMessage('[스톱 불가] 이미 스톱이 선언되어 공격권 쟁탈이 진행 중입니다. 재스톱은 불가합니다.');
      return;
    }

    const challenger = players.find((p) => p.id === challengerId);

    // 🚨 사용자 핵심 규칙: 한번 쉬기에 걸린 공격자는 상대 점수 제시에 스톱을 걸 수 없다.
    if (challenger?.skipNextRound || (challenger?.penaltySecondsRemaining && challenger.penaltySecondsRemaining > 0)) {
      sound.playRuleViolationBuzzer();
      setRuleViolationAlert({
        title: "스톱 불가: '한 번 쉬기' 벌칙",
        message: `${challenger?.name || '공격자'}님은 '한 번 쉬기' 벌칙 상태이므로 스톱을 걸 수 없습니다.`,
        highlightText: "'한 번 쉬기' 벌칙",
      });
      setStatusMessage(
        `[스톱 불가] ${challenger?.name}님은 현재 '한 번 쉬기' 벌칙 상태이므로 상대 점수 제시에 스톱을 걸 수 없습니다!`
      );
      return;
    }

    sound.playRuleViolationBuzzer();
    const challengedScore = currentBidScore || 0;

    // 공격권을 스톱을 건 선수에게 이전하고 점수 제시 모드로 전환
    setStopChallengerId(challengerId);
    setChallengedBidScore(challengedScore);
    setCurrentBidScore(null);
    setCurrentAttackerId(challengerId);
    setBiddingPlayerId(challengerId);
    setBoardVoiceOverlay({
      type: 'stop',
      text: 'Stop!',
      subText: '스톱 (STOP)',
      timestamp: Date.now(),
    });
    setPhase('BIDDING');
    // 🚨 핵심 수정: 스톱 발동 시 이전 결정 타이머 창을 즉시 닫고, 스톱 건 플레이어가 점수를 외칠 수 있도록 해제
    setHigherBidWindowRemaining(null);
    setBidTimeRemaining(settings.bidTimeLimit);
    setPerStoneTimeRemaining(settings.bidTimeLimit);
    setInputScores({ player_1: '', player_2: '', player_3: '', player_4: '' });

    // 바둑판 복원 (실패 대비)
    setGrid(roundStartGrid.map((row) => [...row]));
    setCurrentPath([]);

    setStatusMessage(
      `[✋ 스톱 발동!] ${challenger?.name}님이 스톱을 걸었습니다! 선공자 점수(${challengedScore}점)보다 반드시 더 높은 점수(${challengedScore + 1}점 이상)를 키패드로 입력하거나 음성으로 외쳐주세요!`
    );
  };

  // 🎙️ 음성인식 (점수 선언, 고, 스톱) 명령 처리기 & 게임판 위 투명 오버레이
  const [lastVoiceActionMessage, setLastVoiceActionMessage] = useState<string | null>(null);
  const [boardVoiceOverlay, setBoardVoiceOverlay] = useState<{
    type: 'score' | 'go' | 'stop';
    text: string;
    subText?: string;
    timestamp: number;
  } | null>(null);

  // Auto-clear voice feedback message after 2.5 seconds
  useEffect(() => {
    if (!lastVoiceActionMessage) return;
    const timer = setTimeout(() => {
      setLastVoiceActionMessage(null);
    }, 2500);
    return () => clearTimeout(timer);
  }, [lastVoiceActionMessage]);

  // 🎙️ 음성인식 (점수 선언, 고, 스톱) 오버레이 자동 숨김 타이머 (사용자 요청: 게임 진행 시 방해되지 않도록 500ms 후 즉시 사라짐)
  useEffect(() => {
    if (!boardVoiceOverlay) return;
    const timer = setTimeout(() => {
      setBoardVoiceOverlay(null);
    }, 500);
    return () => clearTimeout(timer);
  }, [boardVoiceOverlay]);

  // 🚨 게임이 진행(알떼기 등)되거나 라운드가 바뀌면 오버레이를 즉시 완전 제거하여 알떼기 화면 보호
  useEffect(() => {
    if (phase !== 'BIDDING') {
      setBoardVoiceOverlay(null);
    }
  }, [phase]);

  // ↩️ 점수 제시 취소 및 정정 (음성 "정정/취소" 또는 UI [점수 정정] 버튼 클릭)
  const handleCancelBid = useCallback(
    (playerId: string) => {
      // 🌐 온라인: 게스트는 CANCEL_BID 의도만 전송, 호스트는 본인이 공격권자일 때만
      if (onlineActive && !applyingRemoteRef.current) {
        if (!onlineIsHost) {
          if (onlineIsGuest) online.sendIntent({ type: 'CANCEL_BID' });
          return;
        }
        if (currentAttackerId !== 'player_1') {
          setStatusMessage('⏳ 상대 차례 대기 중…');
          return;
        }
      }
      if (phase !== 'BIDDING') return;

      sound.playKeyClick();
      setCurrentBidScore(null);
      setHigherBidWindowRemaining(null);
      setInputScores((prev) => ({ ...prev, [playerId]: '' }));
      setRedCardAlert(null);
      setBoardVoiceOverlay({
        type: 'score',
        text: '정정',
        subText: '점수 취소 (다시 제시)',
        timestamp: Date.now(),
      });
      setLastVoiceActionMessage(`[↩️ 음성 정정] 제시 점수가 취소되었습니다. 원하는 점수를 다시 말씀하세요.`);
      setStatusMessage(`[점수 정정] 점수가 취소되었습니다. 원하는 점수를 다시 말씀하시거나 키패드로 입력해주세요. (예: "8점")`);
    },
    [phase, sound, onlineActive, onlineIsHost, onlineIsGuest, online.sendIntent, currentAttackerId]
  );

  const handleVoiceCommand = useCallback(
    (cmd: VoiceCommand) => {
      // 0. 점수 정정 / 지우기 / 취소 명령 ("정정", "취소", "지우기", "다시", "정정 8점", "아니 8점", "8점으로 정정")
      if (cmd.type === 'correct') {
        const targetScore = cmd.score;

        // 0A. 특정 점수로 정정하는 경우 (예: "정정 8점", "아니 8점", "8점으로 정정", "6점 아니 8점")
        if (targetScore && targetScore > 0) {
          const bidderId = higherBidWindowRemaining !== null ? currentAttackerId : biddingPlayerId;
          const bidder = players.find((p) => p.id === bidderId);
          if (!bidder || bidder.isComputer || bidder.skipNextRound) return;

          setInputScores((prev) => ({ ...prev, [bidderId]: String(targetScore) }));
          setBoardVoiceOverlay({
            type: 'score',
            text: String(targetScore),
            subText: `${targetScore}점 (정정)`,
            timestamp: Date.now(),
          });
          handleScoreSubmit(bidderId, targetScore, true);
          sound.playStoneClick();
          setLastVoiceActionMessage(`[🎙️ 음성 정정 완료: "${cmd.rawText}"] ${bidder.name} [${targetScore}점]으로 정정 완료!`);
          return;
        }

        // 0B. 단독 취소/정정/지우기 명령인 경우 (예: "정정", "취소", "지우기", "다시", "잘못했어")
        if (higherBidWindowRemaining !== null) {
          const attacker = players.find((p) => p.id === currentAttackerId);
          if (attacker && !attacker.isComputer) {
            handleCancelBid(attacker.id);
            return;
          }
        } else {
          // 입력 중인 숫자 지우기
          setInputScores((prev) => ({ ...prev, [biddingPlayerId]: '' }));
          sound.playKeyClick();
          setBoardVoiceOverlay({
            type: 'score',
            text: '지우기',
            subText: '입력창 초기화',
            timestamp: Date.now(),
          });
          setLastVoiceActionMessage(`[🎙️ 음성 지우기: "${cmd.rawText}"] 점수 입력이 초기화되었습니다. 다시 말씀하세요.`);
          return;
        }
        return;
      }

      // 1. 점수 선언 ("15점", "18", "스물넷" 등) 또는 스톱과 함께 점수가 말해진 경우 ("스톱 18점")
      if (cmd.type === 'score' || (cmd.type === 'stop' && cmd.score && cmd.score > 0)) {
        const scoreVal = cmd.score;
        if (!scoreVal || isNaN(scoreVal) || scoreVal <= 0) return;

        // 상황 A: 이미 스톱이 걸려 스톱을 건 선수가 상대보다 높은 점수를 외치는 단계
        if (phase === 'BIDDING' && !isPaused && stopChallengerId !== null && higherBidWindowRemaining === null) {
          const bidder = players.find((p) => p.id === stopChallengerId);
          if (!bidder || bidder.isComputer || bidder.skipNextRound) return;

          setBoardVoiceOverlay({
            type: 'score',
            text: String(scoreVal),
            subText: `${scoreVal}점`,
            timestamp: Date.now(),
          });
          handleCallStopWithScore(stopChallengerId, scoreVal);
          return;
        }

        // 상황 B: 상대방이 점수를 제시해 놓은 상태(higherBidWindowRemaining !== null)에서 후공자가 "스톱 18점" 혹은 더 높은 점수를 제시한 경우
        if (
          phase === 'BIDDING' &&
          !isPaused &&
          higherBidWindowRemaining !== null &&
          currentBidScore !== null &&
          stopChallengerId === null
        ) {
          const defender = players.find((p) => p.id !== currentAttackerId);
          if (defender && !defender.isComputer && !defender.skipNextRound) {
            setBoardVoiceOverlay({
              type: 'score',
              text: String(scoreVal),
              subText: `${scoreVal}점`,
              timestamp: Date.now(),
            });
            handleCallStopWithScore(defender.id, scoreVal);
            return;
          }
        }

        // 상황 C: 첫 점수 제시 단계 (higherBidWindowRemaining === null)
        if (phase === 'BIDDING' && !isPaused && higherBidWindowRemaining === null) {
          const bidder = players.find((p) => p.id === biddingPlayerId);
          if (!bidder || bidder.isComputer || bidder.skipNextRound) return;

          setInputScores((prev) => ({ ...prev, [biddingPlayerId]: String(scoreVal) }));
          setBoardVoiceOverlay({
            type: 'score',
            text: String(scoreVal),
            subText: `${scoreVal}점`,
            timestamp: Date.now(),
          });
          handleScoreSubmit(biddingPlayerId, scoreVal, true);
          sound.playStoneClick();
          setLastVoiceActionMessage(`[🎙️ 음성 인식: "${cmd.rawText}"] ${bidder.name} ${scoreVal}점 제시 완료!`);
          return;
        }

        // 상황 D: 선공자가 점수를 제시한 직후(상대방 고/스톱 대기 중) 본인이 다시 점수를 말해 정정하는 경우 (예: "6점" 부르고 바로 "8점" 또는 "8")
        if (
          phase === 'BIDDING' &&
          !isPaused &&
          higherBidWindowRemaining !== null &&
          currentBidScore !== null
        ) {
          const attacker = players.find((p) => p.id === currentAttackerId);
          if (attacker && !attacker.isComputer && !attacker.skipNextRound) {
            setInputScores((prev) => ({ ...prev, [currentAttackerId]: String(scoreVal) }));
            setBoardVoiceOverlay({
              type: 'score',
              text: String(scoreVal),
              subText: `${scoreVal}점 (정정)`,
              timestamp: Date.now(),
            });
            handleScoreSubmit(currentAttackerId, scoreVal, true);
            sound.playStoneClick();
            setLastVoiceActionMessage(`[🎙️ 음성 점수 정정: "${cmd.rawText}"] ${attacker.name} [${scoreVal}점]으로 정정 완료!`);
            return;
          }
        }

        return;
      }

      // 2. '고' 명령 처리
      if (cmd.type === 'go') {
        // 상대방이 점수를 제시한 상태 (higherBidWindowRemaining !== null)에서만 유효
        if (
          phase !== 'BIDDING' ||
          isPaused ||
          higherBidWindowRemaining === null ||
          currentBidScore === null
        ) {
          return;
        }

        const defender = players.find((p) => p.id !== currentAttackerId);
        if (!defender || defender.isComputer) {
          return;
        }

        // 상대방이 제시한 점수를 인정하고 알떼기 단계로 즉시 진행 (오버레이는 즉시 없앰)
        setBoardVoiceOverlay(null);
        handleDefenderGoDecision(false);
        setLastVoiceActionMessage(`[🎙️ 음성 인식: "${cmd.rawText}"] ${defender.name} [고(GO)] 승인! 알떼기 시작!`);
        setStatusMessage(
          `[🎙️ 음성 고(GO)] "${cmd.rawText}" → ${defender.name}님이 [${currentBidScore}점]을 인정(고)했습니다! 알떼기가 시작됩니다.`
        );
        return;
      }

      // 3. '스톱' 명령 단독 처리 ("스톱", "스탑", "stop")
      if (cmd.type === 'stop') {
        // 상대방이 점수를 제시한 상태에서만 스톱 가능 (이미 스톱 도전 중이면 재스톱 불가)
        if (
          phase !== 'BIDDING' ||
          isPaused ||
          higherBidWindowRemaining === null ||
          currentBidScore === null ||
          stopChallengerId !== null
        ) {
          return;
        }

        const defender = players.find((p) => p.id !== currentAttackerId);
        if (!defender || defender.isComputer) {
          return;
        }

        // 상대방 점수 제안을 거부하고 더 높은 점수를 제시하는 단계로 전환
        setBoardVoiceOverlay({
          type: 'stop',
          text: 'Stop!',
          subText: '스톱 (STOP)',
          timestamp: Date.now(),
        });
        handleCallStop(defender.id);
        setLastVoiceActionMessage(`[🎙️ 음성 인식: "${cmd.rawText}"] ${defender.name} [스톱(STOP)] 선언!`);
        setStatusMessage(
          `[🎙️ 음성 스톱(STOP)] "${cmd.rawText}" → ${defender.name}님이 스톱을 선언했습니다! 더 높은 점수를 외쳐주세요!`
        );
        return;
      }
    },
    [
      phase,
      isPaused,
      higherBidWindowRemaining,
      currentBidScore,
      biddingPlayerId,
      currentAttackerId,
      players,
      stopChallengerId,
      challengedBidScore,
      handleScoreSubmit,
      handleDefenderGoDecision,
      handleCallStop,
      handleCancelBid,
      sound,
    ]
  );

  // 🎙️ 초기 로드 시 마이크 권한을 자동 요청하지 않음 — 사용자가 [음성] 버튼을 눌렀을 때만 시작
  const voiceRec = useVoiceRecognition({
    enabled: false,
    onCommand: handleVoiceCommand,
  });

  // 음성 인식 오류를 라이브 상태바에 그대로 노출
  useEffect(() => {
    if (voiceRec.errorMessage) {
      setStatusMessage(`[🎙️ 음성 오류] ${voiceRec.errorMessage}`);
    }
  }, [voiceRec.errorMessage]);

  const handleToggleVoice = () => {
    sound.playKeyClick();
    if (!voiceRec.isSupported) {
      setStatusMessage(
        '[🎙️ 음성 안내] 이 브라우저에서는 음성 인식을 지원하지 않습니다. 키패드·키보드·마우스 조작은 정상 작동합니다.'
      );
      return;
    }
    if (voiceRec.isEnabled) {
      voiceRec.toggleEnabled();
      setStatusMessage('[🎙️ 음성인식 꺼짐] 음성 명령이 비활성화되었습니다.');
    } else {
      voiceRec.toggleEnabled();
      setStatusMessage(
        '[🎙️ 음성인식 켜짐] 마이크 권한을 허용하면 "15점", "고", "스톱", "정정" 음성 명령을 사용할 수 있습니다.'
      );
    }
  };

  const handleToggleSound = () => {
    const next = !settings.soundEnabled;
    setSettings((prev) => ({ ...prev, soundEnabled: next }));
    setStatusMessage(next ? '효과음이 켜졌습니다.' : '효과음이 꺼졌습니다.');
  };

  // 🎯 목표 돌 전환 (비파괴적: 라운드/점수 제시를 깨지 않고 목표 색만 바꿈)
  const handleSwitchTargetColor = (color: StoneColor) => {
    if (onlineActive && !applyingRemoteRef.current) {
      if (!onlineIsHost) {
        if (onlineIsGuest && (currentAttackerId === 'player_2' || biddingPlayerId === 'player_2')) {
          online.sendIntent({ type: 'SWITCH_COLOR', color });
        } else if (onlineIsGuest) {
          setStatusMessage('⏳ 상대 차례 대기 중…');
        } else {
          setStatusMessage('👀 관전 모드입니다.');
        }
        return;
      }
      if (onlineLocalIsActiveActor() === false) {
        setStatusMessage('⏳ 상대 차례 대기 중…');
        return;
      }
    }
    if (color === targetColor) return;
    sound.playKeyClick();
    setTargetColor(color);
    const cnt = getValidNextStones(grid, [], color).length;
    setStatusMessage(
      `목표 돌이 ${color === 'black' ? '흑돌(1점)' : '백돌(2점)'}로 전환되었습니다. 지금 떼어낼 수 있는 시작점 ${cnt}개.`
    );
  };

  // Immediate Removal Start trigger from bidding
  const handleStartRemovalNow = () => {
    sound.playKeyClick();
    setBoardVoiceOverlay(null);
    setHigherBidWindowRemaining(null);
    setPhase('REMOVING');
    setPerStoneTimeRemaining(settings.bidTimeLimit);
    setStatusMessage(`공격시간(${settings.bidTimeLimit}초) 내에 바둑판에서 돌을 클릭하여 알떼기를 진행하세요!`);
  };

  // Handle Stone Click during Removal - Immediately removes the stone from the board
  // 사용자 요청: 점수를 제시하고 시간 내에 해당 점수에 맞는 돌을 클릭하면 바로 돌이 떼어지는 구조
  // 시간 단축 보너스: ref와 state를 함께 갱신해 마지막 돌의 보너스까지 정확히 합산
  const addTimeBonus = () => {
    if (settings.enableTimeBonus && perStoneTimeRemaining > 0) {
      const inc = 1 * settings.timeBonusPerSec;
      accumulatedTimeBonusRef.current += inc;
      setAccumulatedTimeBonus((prev) => prev + inc);
    }
  };

  const handleStoneClick = (r: number, c: number, isAuto = false) => {
    // 🌐 온라인: 게스트는 SELECT_STONE 의도만 전송(내 알떼기 차례에만), 호스트는 자기 차례에만
    if (onlineActive && !applyingRemoteRef.current) {
      if (!onlineIsHost) {
        if (onlineIsGuest) {
          if (!onlineGuestStoneTurn()) {
            setStatusMessage('⏳ 상대 차례 대기 중…');
            return;
          }
          online.sendIntent({ type: 'SELECT_STONE', r, c });
        } else {
          setStatusMessage('👀 관전 모드입니다. 대국을 실시간으로 관전할 수 있어요.');
        }
        return;
      }
      if (onlineLocalIsActiveActor() === false) {
        setStatusMessage('⏳ 상대 차례 대기 중…');
        return;
      }
    }
    if (boardVoiceOverlay) setBoardVoiceOverlay(null);
    if (currentBidScore === null) {
      sound.playWarning();
      setStatusMessage('먼저 숫자 패드에서 목표 알떼기 점수를 입력하고 Enter를 누르세요.');
      return;
    }

    const canStart = phase === 'REMOVAL_START_WAIT' || phase === 'REMOVING' || phase === 'BIDDING';
    if (!canStart) return;

    // 🖐️ 사람이 직접 돌을 클릭하면(자동 찌르기가 아니라면) 자동 알떼기를 즉시 해제하고 수동 진행으로 전환
    //    → 수동 클릭과 자동 타이머가 동시에 찌르는 충돌을 막는다.
    if (!isAuto && humanAutoRemovalRef.current) {
      humanAutoRemovalRef.current = false;
      setHumanAutoRemoval(false);
      setHumanAutoPath([]);
    }
    // 자동 찌르기 클릭은 수동 클릭과 완전히 분리: 이미 해제된 뒤라면 무시
    if (isAuto && !humanAutoRemovalRef.current && !players.find((p) => p.id === currentAttackerId)?.isComputer) {
      return;
    }

    // 🚨 알떼기 조작 즉시 음성 오버레이 완전 제거 (사용자 요청: 알떼기 시 화면을 가리지 않음)
    setBoardVoiceOverlay(null);

    // 🎯 고 앤 스톱 결정 시간 동안에는 알떼기 대기 (지정된 시간이 지나거나 [고] 결정 후 알떼기 가능)
    if (higherBidWindowRemaining !== null) {
      sound.playWarning();
      setStatusMessage(
        `[고 앤 스톱 결정 대기] 후공자의 결정 시간(${higherBidWindowRemaining}초)입니다. 지정된 고 앤 스톱 시간이 지나면 알떼기할 수 있습니다.`
      );
      return;
    }

    const cell = grid[r][c];
    if (!cell) return;

    // Step 1: Picking first starting stone
    // 사용자 규칙: 흑돌이건 백돌이건 바깥쪽 줄에 있더라도 한 곳이라도 개방(인접 빈 공간)된 상태라면 시작점이 될 수 있음.
    if (currentPath.length === 0) {
      const isLegalStart = isStartingPoint(grid, r, c);
      if (!isLegalStart) {
        sound.playWarning();
        setStatusMessage('선택한 돌은 사방이 막혀있는 닫힌 돌입니다. 인접한 곳에 빈 공간(개방)이 있는 돌만 시작점이 될 수 있습니다.');
        return;
      }

      const stoneColor = cell;
      const stonePoints = 1 * STONE_SCORES[stoneColor];
      const requiredScore = currentBidScore || 0;

      // 🚨 룰 위반 검증 1: 첫 돌의 점수가 제시 점수를 초과하는 경우 (예: 1점 제시 후 2점짜리 백돌 클릭)
      if (stonePoints > requiredScore) {
        sound.playRuleViolationBuzzer();
        setRuleViolationAlert({
          title: "제시 점수 초과: '한 번 쉬기' 벌칙",
          message: `제시 점수는 [${requiredScore}점]인데 [${stonePoints}점]인 돌을 뗄 수 없습니다.`,
          highlightText: "'한 번 쉬기' 벌칙",
        });
        setStatusMessage(
          `[🚨 룰 위반 제재] 제시 점수(${requiredScore}점)보다 높은 ${stonePoints}점을 떼어갈 수 없습니다!`
        );
        handleRemovalFailure(`제시 점수(${requiredScore}점) 초과 룰 위반`, 0);
        return;
      }

      // 🚨 룰 위반 검증 2: 제시 점수가 홀수인데 2점짜리 백돌을 선택한 경우 (원천적 달성 불가 룰 위반)
      if (stoneColor === 'white' && requiredScore % 2 !== 0) {
        sound.playRuleViolationBuzzer();
        setRuleViolationAlert({
          title: "백돌 체점 위반: '한 번 쉬기' 벌칙",
          message: `백돌(2점)로는 홀수 제시 점수 [${requiredScore}점]를 달성할 수 없습니다.`,
          highlightText: "'한 번 쉬기' 벌칙",
        });
        setStatusMessage(
          `[🚨 룰 위반 제재] 백돌(2점)로는 홀수 제시 점수(${requiredScore}점)를 맞출 수 없습니다!`
        );
        handleRemovalFailure(`백돌(2점)으로 홀수 제시 점수(${requiredScore}점) 달성 불가 룰 위반`, 0);
        return;
      }

      // 첫 획득 돌의 색상으로 떼어낼 색상 확정
      setTargetColor(stoneColor);

      addTimeBonus();

      sound.playStoneClick();
      const newPath = [{ r, c }];
      setCurrentPath(newPath);
      setHigherBidWindowRemaining(null);
      setPhase('REMOVING');

      // 사용자 요청: 클릭 시 바로 돌이 바둑판에서 즉시 떼어짐 (null 처리)
      const newGrid = grid.map((row) => [...row]);
      newGrid[r][c] = null;
      setGrid(newGrid);

      checkCompletionOrContinue(newGrid, newPath, stonePoints, stoneColor);
      return;
    }

    // Step 2: Picking subsequent stones along straight line
    if (currentPath.length > 0) {
      const isIllegalColor = cell !== targetColor;
      const isLegalNext = !isIllegalColor && isValidStep(grid, currentPath, targetColor, r, c);

      // 🚨 룰 위반 검증: 정상 연결 라인이 아닌 비정상 라인으로 돌을 떼어내는 경우 (사용자 명시 규칙)
      if (isIllegalColor || !isLegalNext) {
        if (stopChallengerId !== null) {
          handleStopChallengerFailure(
            isIllegalColor
              ? `현재 ${targetColor === 'black' ? '흑돌(1점)' : '백돌(2점)'}을 떼어내는 중인데 다른 색 돌을 선택`
              : '직전 돌과 직선으로 연결되지 않은 비정상 경로의 돌을 선택'
          );
          return;
        }

        sound.playRuleViolationBuzzer();

        // 1. 선공자가 떼어낸 알의 개수 및 점수 계산 (후공자에게 지급)
        const removedStonesCount = currentPath.length;
        const removedPoints = removedStonesCount * STONE_SCORES[targetColor];

        // 2. 사용자 요청 규칙: 떼어낸 돌은 화면에서 사라진다 (바둑판에 복구하지 않고 제거된 상태 유지)
        setRoundStartGrid(grid.map((row) => [...row]));
        setCurrentPath([]);

        const opponentId =
          gameMode === '4p'
            ? getNextPlayer4P(currentAttackerId)
            : currentAttackerId === 'player_1'
            ? 'player_2'
            : 'player_1';
        const opponent = players.find((p) => p.id === opponentId);
        const attacker = players.find((p) => p.id === currentAttackerId);

        // 3. 선공자가 떼어낸 알과 점수는 후공자에게 주어지며, 선공자는 '한 번 쉬기' 벌칙 및 착오 1회 부여
        setPlayers((prev) =>
          prev.map((p) => {
            if (p.id === currentAttackerId) {
              return {
                ...p,
                skipNextRound: true,
                penaltySecondsRemaining: settings.bidTimeLimit,
                mistakes: p.mistakes + 1,
              };
            }
            if (p.id === opponentId) {
              return {
                ...p,
                score: p.score + removedPoints,
              };
            }
            return p;
          })
        );

        // 4. 후공자에게 공격권이 넘어가며, 후공자가 새로운 선공 기회(점수 제시)를 획득
        setCurrentAttackerId(opponentId);
        setBiddingPlayerId(opponentId);
        setFirstBidderId(opponentId);
        setCurrentBidScore(null);
        setPhase('BIDDING');
        setBidTimeRemaining(settings.bidTimeLimit);
        setPerStoneTimeRemaining(settings.bidTimeLimit);
        setInputScores({ player_1: '', player_2: '', player_3: '', player_4: '' });
        setStopChallengerId(null);
        setChallengedBidScore(null);

        const reasonDetail = isIllegalColor
          ? `현재 ${targetColor === 'black' ? '흑돌(1점)' : '백돌(2점)'}을 떼어내는 중인데 다른 색 돌을 선택했습니다.`
          : '직전 돌과 직선으로 연결되지 않았거나, 중간에 상대방 돌로 가로막힌 비정상 경로의 돌입니다.';

        // 5. 룰 위반 제재 팝업 모달 표시
        setRuleViolationAlert({
          title: "오착 룰 위반: '한 번 쉬기' 벌칙",
          message: `비정상 라인 오착! 뗀 돌 점수(${removedPoints}점)는 상대방에게 지급됩니다.`,
          highlightText: "'한 번 쉬기' 벌칙",
        });

        setStatusMessage(
          `[🚨 오착 룰 위반] ${attacker?.name} 오착! 떼어낸 돌(${removedStonesCount}개)은 화면에서 사라지고 ${removedPoints}점은 ${opponent?.name}에게 지급되었습니다. 1회 쉬기 벌칙 적용 후 ${opponent?.name}에게 공격권이 넘어갔습니다.`
        );
        return; // 진행 차단 및 후공자에게 공격권 이전 완료!
      }

      const requiredScore = currentBidScore || 0;
      const nextCount = currentPath.length + 1;
      const projectedPoints = nextCount * STONE_SCORES[targetColor];

      // 🚨 룰 위반 검증 3: 제시 점수 초과 시도 차단! (예: 3점 제시하고 4점 떼어가려는 오착)
      if (projectedPoints > requiredScore) {
        if (stopChallengerId !== null) {
          handleStopChallengerFailure(`제시 점수(${requiredScore}점) 초과로 ${projectedPoints}점 획득 시도`);
          return;
        }

        sound.playRuleViolationBuzzer();

        // 1. 선공자가 그때까지 떼어낸 알의 개수 및 점수 계산 (후공자에게 지급)
        const removedStonesCount = currentPath.length;
        const removedPoints = removedStonesCount * STONE_SCORES[targetColor];

        // 2. 떼어낸 돌은 화면에서 사라짐 (바둑판에 복구하지 않고 제거된 상태 유지)
        setRoundStartGrid(grid.map((row) => [...row]));
        setCurrentPath([]);

        const opponentId =
          gameMode === '4p'
            ? getNextPlayer4P(currentAttackerId)
            : currentAttackerId === 'player_1'
            ? 'player_2'
            : 'player_1';
        const opponent = players.find((p) => p.id === opponentId);
        const attacker = players.find((p) => p.id === currentAttackerId);

        // 3. 점수는 후공자에게 지급하고, 공격자는 '한 번 쉬기' 벌칙 및 착오 1회 부과
        setPlayers((prev) =>
          prev.map((p) => {
            if (p.id === currentAttackerId) {
              return {
                ...p,
                skipNextRound: true,
                penaltySecondsRemaining: settings.bidTimeLimit,
                mistakes: p.mistakes + 1,
              };
            }
            if (p.id === opponentId) {
              return {
                ...p,
                score: p.score + removedPoints,
              };
            }
            return p;
          })
        );

        // 4. 후공자에게 공격권 이전
        setCurrentAttackerId(opponentId);
        setBiddingPlayerId(opponentId);
        setFirstBidderId(opponentId);
        setCurrentBidScore(null);
        setPhase('BIDDING');
        setBidTimeRemaining(settings.bidTimeLimit);
        setPerStoneTimeRemaining(settings.bidTimeLimit);
        setInputScores({ player_1: '', player_2: '', player_3: '', player_4: '' });
        setStopChallengerId(null);
        setChallengedBidScore(null);

        // 5. 모달 알림
        setRuleViolationAlert({
          title: "제시 점수 초과: '한 번 쉬기' 벌칙",
          message: `제시 점수 [${requiredScore}점]를 초과하여 뗄 수 없습니다. (점수 상대방 지급)`,
          highlightText: "'한 번 쉬기' 벌칙",
        });

        setStatusMessage(
          `[🚨 오착 룰 위반] 제시 점수(${requiredScore}점) 초과 오착! 떼어낸 돌(${removedStonesCount}개)은 화면에서 사라지고 ${removedPoints}점은 ${opponent?.name}에게 지급되었습니다.`
        );
        return;
      }

      // Legal step within target score
      addTimeBonus();

      sound.playStoneClick();
      const newPath = [...currentPath, { r, c }];
      setCurrentPath(newPath);

      // 사용자 요청: 클릭 시 바로 돌이 바둑판에서 즉시 떼어짐 (null 처리)
      const newGrid = grid.map((row) => [...row]);
      newGrid[r][c] = null;
      setGrid(newGrid);

      checkCompletionOrContinue(newGrid, newPath, projectedPoints, targetColor);
    }
  };

  // Check if target score is reached, or if no connected stones remain (failure)
  const checkCompletionOrContinue = (
    currentActiveGrid: BoardCell[][],
    path: BoardCoord[],
    pointsEarned: number,
    activeColor: StoneColor
  ) => {
    const requiredScore = currentBidScore || 0;

    // 사용자 규칙: 정확히 제시 점수에 도달해야 성공
    if (pointsEarned === requiredScore) {
      sound.playClearChime();
      setPhase('ROUND_SUCCESS');
      setStopChallengerId(null);
      setChallengedBidScore(null);

      // 마지막 돌에서 적립된 시간 보너스까지 ref 기준으로 정확히 합산
      const bonus = settings.enableTimeBonus ? accumulatedTimeBonusRef.current : 0;
      const totalAwarded = pointsEarned + bonus;
      const attacker = players.find((p) => p.id === currentAttackerId);

      // 1. 점수 가산 및 플레이어 점수 지정
      setPlayers((prev) =>
        prev.map((p) => {
          if (p.id === currentAttackerId) {
            return {
              ...p,
              score: p.score + totalAwarded,
              skipNextRound: false,
              penaltySecondsRemaining: 0,
            };
          }
          return { ...p, skipNextRound: false, penaltySecondsRemaining: 0 };
        })
      );

      // 2. 떼어낸 돌은 점수로 지정되고 바둑판에서 완전히 없어짐
      setRoundStartGrid(currentActiveGrid.map((row) => [...row]));

      const isRandomGame = selectedPresetId.startsWith('random');
      const isFinalMastery = isRandomGame && randomDifficulty >= 10;
      let nextLabel = `라운드 ${round + 1}`;

      if (isRandomGame) {
        setClearedRandomLevels((prev) =>
          prev.includes(randomDifficulty) ? prev : [...prev, randomDifficulty]
        );

        if (randomDifficulty < 10) {
          const nextLvl = randomDifficulty + 1;
          const nextCfg = RANDOM_DIFFICULTY_CONFIG[nextLvl - 1];
          nextLabel = `${nextLvl}단계 (${nextCfg.label})`;
          setStatusMessage(
            `🎉 [난이도 ${randomDifficulty}단계 성공!] 목표 ${requiredScore}점 달성 · 보너스 +${bonus}점 = 총 ${totalAwarded}점! 3초 후 다음 ${nextLvl}단계(${nextCfg.label})로 자동 승급합니다.`
          );
        } else {
          setStatusMessage(
            `🏆 [축하합니다! 10단계 최종 제패!] 모든 랜덤 챌린지 10단계를 모두 정복하셨습니다! (이번 판 ${totalAwarded}점 획득)`
          );
        }
      } else {
        setStatusMessage(
          `🎉 목표 ${requiredScore}점 달성 완료 (보너스 +${bonus}점 포함 총 ${totalAwarded}점 획득)! 돌 ${path.length}개를 모두 떼어냈습니다. 3초 후 다음 판이 시작됩니다.`
        );
      }

      // 3. 성공 오버레이 표시 + 3초 자동 진행 카운트다운
      setRoundResult({
        playerName: attacker?.name || '공격자',
        baseScore: requiredScore,
        timeBonus: bonus,
        totalAwarded,
        stones: path.length,
        isRandom: isRandomGame,
        level: isRandomGame ? randomDifficulty : undefined,
        isFinalMastery,
        nextLabel,
      });
      setAutoAdvanceRemaining(3);
    } else if (pointsEarned > requiredScore) {
      // 명백한 게임 룰 위반: 제시 점수 초과
      sound.playRuleViolationBuzzer();
      setGrid(roundStartGrid.map((row) => [...row]));
      setCurrentPath([]);
      setRuleViolationAlert({
        title: "제시 점수 초과: '한 번 쉬기' 벌칙",
        message: `제시 점수(${requiredScore}점)를 초과하여 ${pointsEarned}점을 뗄 수 없습니다.`,
        highlightText: "'한 번 쉬기' 벌칙",
      });
      setStatusMessage(
        `[명백한 룰 위반] 제시 점수(${requiredScore}점)를 초과하여 ${pointsEarned}점을 떼어냈습니다!`
      );
      handleRemovalFailure(
        `제시 점수(${requiredScore}점) 초과로 규칙 위반 (${pointsEarned}점 획득 시도)`,
        pointsEarned
      );
    } else {
      // pointsEarned < requiredScore (미달 상태)
      // 백돌은 1개당 2점이므로, 남은 점수가 홀수이면 절대 맞출 수 없음 (원천 불가능 규칙 위반 방지)
      const remainingNeeded = requiredScore - pointsEarned;
      if (activeColor === 'white' && remainingNeeded % 2 !== 0) {
        sound.playRuleViolationBuzzer();
        // 사용자 규칙: 오착/실패 시 선공자가 떼어낸 돌은 복원하지 않고 화면에서 사라진 상태 유지
        setRoundStartGrid(grid.map((row) => [...row]));
        setCurrentPath([]);
        setRuleViolationAlert({
          title: "백돌 체점 위반: '한 번 쉬기' 벌칙",
          message: `백돌(2점)로는 남은 홀수 ${remainingNeeded}점을 맞출 수 없습니다.`,
          highlightText: "'한 번 쉬기' 벌칙",
        });
        setStatusMessage(
          `[규칙 위반] 백돌(2점)으로는 남은 ${remainingNeeded}점을 맞출 수 없습니다! (제시 점수: ${requiredScore}점)`
        );
        handleRemovalFailure(
          `백돌(2점)으로 목표 점수(${requiredScore}점) 달성 불가`,
          pointsEarned
        );
        return;
      }

      // 사용자 규칙: 각 돌은 서로 이어져야 하는데... 떼어낼 때 서로를 이어줄 돌이 없으면 게임은 실패
      const nextMoves = getValidNextStones(currentActiveGrid, path, activeColor);
      if (nextMoves.length === 0) {
        sound.playWarning();
        setStatusMessage(
          `[알떼기 실패] 더 이상 서로를 이어줄 돌이 없습니다! (달성: ${pointsEarned}점 / 목표: ${requiredScore}점)`
        );
        setTimeout(() => {
          handleRemovalFailure('서로를 이어줄 돌이 없어 게임 실패', pointsEarned);
        }, 1200);
      } else {
        setStatusMessage(
          `돌 떼어냄! (${pointsEarned} / ${requiredScore}점 달성). 공격시간(${perStoneTimeRemaining}초) 내에 다음 연결된 돌을 클릭하세요.`
        );
      }
    }
  };

  // 다음 판 진행 (성공 오버레이의 [다음 판] 버튼 / 3초 자동 카운트다운 공용)
  const advanceToNextRound = () => {
    if (onlineActive && !applyingRemoteRef.current && !onlineIsHost) {
      if (onlineIsGuest) online.sendIntent({ type: 'NEXT_ROUND' });
      return;
    }
    const result = roundResultRef.current;
    if (!result) return;
    sound.playKeyClick();
    setRoundResult(null);
    setAutoAdvanceRemaining(null);
    setRound((r) => r + 1);
    setCurrentPath([]);
    setShowSolution(false);
    const nextAttacker = currentAttackerId === 'player_1' ? 'player_2' : 'player_1';
    if (result.isRandom && randomDifficulty < 10) {
      const nextLvl = randomDifficulty + 1;
      setCurrentAttackerId(nextAttacker);
      setBiddingPlayerId(nextAttacker);
      handleCreateRandomBoard(nextLvl);
    } else {
      setCurrentAttackerId(nextAttacker);
      setBiddingPlayerId(nextAttacker);
      resetRoundState();
    }
  };
  const advanceRef = useRef(advanceToNextRound);
  advanceRef.current = advanceToNextRound;

  // 3초 자동 진행 카운트다운
  useEffect(() => {
    // 🌐 온라인 게스트·관전자는 호스트가 진행하므로 로컬 자동 진행을 돌리지 않는다
    if (onlineActive && !onlineIsHost) return;
    if (roundResult === null || autoAdvanceRemaining === null) return;
    if (autoAdvanceRemaining <= 0) {
      advanceRef.current();
      return;
    }
    const t = setTimeout(() => {
      setAutoAdvanceRemaining((v) => (v === null ? null : v - 1));
    }, 1000);
    return () => clearTimeout(t);
  }, [roundResult, autoAdvanceRemaining, onlineActive, onlineIsHost]);

  // 모바일 활성 플레이어 탭 자동 추적 (점수 제시/고·스톱/알떼기 차례가 바뀌면 해당 패드로 이동)
  useEffect(() => {
    // 🌐 온라인에서는 내 폰에 항상 내 패드(관전자는 왼쪽 패드)를 고정 표시
    if (onlineActive) {
      setMobileTab(onlineLocalPlayerId === 'player_2' ? 1 : 0);
      return;
    }
    if (phase === 'BIDDING') {
      if (higherBidWindowRemaining !== null) {
        const defender = playersRef.current.find((p) => p.id !== currentAttackerId);
        if (defender) {
          const idx = playersRef.current.findIndex((p) => p.id === defender.id);
          if (idx >= 0) setMobileTab(idx);
        }
      } else {
        const idx = playersRef.current.findIndex((p) => p.id === biddingPlayerId);
        if (idx >= 0) setMobileTab(idx);
      }
    } else if (phase === 'REMOVING' || phase === 'REMOVAL_START_WAIT') {
      const idx = playersRef.current.findIndex((p) => p.id === currentAttackerId);
      if (idx >= 0) setMobileTab(idx);
    }
  }, [phase, biddingPlayerId, currentAttackerId, higherBidWindowRemaining !== null, onlineActive, onlineLocalPlayerId]);

  // Failure handler (timeout, illegal score, or stuck)
  // 🚨 사용자 핵심 규칙 5: 선공자가 점수 제시 후 알떼기에 실패할 경우
  // 실패하던 시점까지 뗀 알과 점수는 후공자에게 주어진다.
  // 뗀 알은 바둑판 화면에서 사라지고 복원되지 않음.
  // 또한 실패한 선수는 한 번 쉬기에 걸려 자신의 차례를 건너뜀 (모든 게이머 적용).
  const handleRemovalFailure = (reason: string, partialPoints: number = 0) => {
    // 🚨 사용자 핵심 규칙 4: 선공자가 점수를 제시한 후 후공자가 더 높은 점수로 스톱을 걸었지만
    // 실수를 해서 알을 떼어가지 못할 때에도 후공자가 선공자에게 고 앤 스톱을 통해서 선공자에게 점수를 주도록 한다.
    // 지정된 고 앤 스톱 시간이 지나면 알떼기할 수 있다.
    if (stopChallengerId !== null) {
      handleStopChallengerFailure(reason);
      return;
    }

    sound.playWarning();
    setPhase('ROUND_FAILED');

    // 1. 선공자가 떼어낸 돌은 바둑판에 복구하지 않고 제거된 상태로 유지 (화면에서 사라짐)
    setRoundStartGrid(grid.map((row) => [...row]));
    const removedStonesCount = currentPath.length;
    const finalPoints =
      partialPoints > 0
        ? partialPoints
        : removedStonesCount * STONE_SCORES[targetColor || 'black'];
    setCurrentPath([]);

    // 2. 분배할 점수: 떼어내다 만 알과 점수는 후공자(상대 공격수)에게 전액 지급
    const opponentId =
      gameMode === '4p'
        ? getNextPlayer4P(currentAttackerId)
        : currentAttackerId === 'player_1'
        ? 'player_2'
        : 'player_1';
    const attacker = players.find((p) => p.id === currentAttackerId);
    const opponent = players.find((p) => p.id === opponentId);

    setPlayers((prev) => {
      const otherPlayers = prev.filter((p) => p.id !== currentAttackerId);
      const bonusMap: Record<string, number> = {};

      if (finalPoints > 0) {
        if (gameMode === '2p' || gameMode === 'ai' || otherPlayers.length === 1) {
          const recOpponent = otherPlayers[0];
          if (recOpponent) bonusMap[recOpponent.id] = finalPoints;
        } else {
          // 다자간 게임: 공격권 우선순위로 공정 배분, 남는 점수는 스톱을 건 선수에게 더 줌
          let remaining = finalPoints;
          const share = Math.floor(finalPoints / otherPlayers.length);
          otherPlayers.forEach((op) => {
            bonusMap[op.id] = share;
            remaining -= share;
          });

          if (remaining > 0) {
            const stopCaller = stopChallengerId
              ? otherPlayers.find((p) => p.id === stopChallengerId)
              : null;
            const recipient = stopCaller || otherPlayers[0];
            if (recipient) {
              bonusMap[recipient.id] = (bonusMap[recipient.id] || 0) + remaining;
            }
          }
        }
      }

      // 실패한 선수는 실수 카운트 1회 가산 및 한 번 쉬기 벌칙 적용
      return prev.map((p) => {
        if (p.id === currentAttackerId) {
          return {
            ...p,
            mistakes: p.mistakes + 1,
            skipNextRound: true,
            penaltySecondsRemaining: settings.bidTimeLimit,
          };
        }
        return {
          ...p,
          score: p.score + (bonusMap[p.id] || 0),
        };
      });
    });

    const isTimeout = reason.includes('시간') || reason.includes('초과');

    // 🚨 사용자 핵심 규칙: 선공자가 점수를 제시한 후 시간 내에 알떼기를 하지 못 할 경우 대기 시간 없이 후공자에게 공격권이 넘어간다.
    if (isTimeout) {
      setRuleViolationAlert(null);
      transferAttackRight(false);
      const nextAttacker = players.find((p) => p.id === opponentId);
      setStatusMessage(
        `[⏱️ 시간 초과: 대기 없이 공격권 즉시 이전] ${attacker?.name || '선공자'}님이 시간 내에 알떼기를 하지 못하여 대기 시간 없이 후공자(${nextAttacker?.name || '후공자'})에게 공격권이 넘어갔습니다! (뗀 알 ${finalPoints}점 후공자 지급 및 선공자 '한 번 쉬기' 벌칙)`
      );
    } else {
      setRuleViolationAlert({
        title: "알떼기 실패: '한 번 쉬기' 벌칙",
        message: `${attacker?.name || '공격자'} 알떼기 실패 (${reason})\n뗀 점수(${finalPoints}점)는 상대방에게 지급됩니다.`,
        highlightText: "'한 번 쉬기' 벌칙",
      });

      setStatusMessage(
        `[선공자 실패] ${attacker?.name} 알떼기 실패! 뗀 알(${removedStonesCount}개)은 화면에서 사라지고 ${finalPoints}점은 후공자(${opponent?.name})에게 지급되었습니다. 공격권이 ${opponent?.name}에게 넘어갑니다.`
      );

      setTimeout(() => {
        transferAttackRight(false);
      }, 1000);
    }
  };

  // Keypad Handlers - 공격권(점수제시권)을 보유한 선수만 입력 가능
  const handlePadNumber = (playerId: string, num: string) => {
    if (onlineActive && onlineLocalPlayerId !== playerId) return;
    if (phase !== 'BIDDING') return;

    // 이미 점수 제시 후 10초 대기 중 선공자가 새로운 숫자를 누른 경우:
    // 기존 제시(6점 등)를 취소하고 새 숫자로 갱신 시작 (6 + 8 = 68점 방지!)
    if (higherBidWindowRemaining !== null && currentAttackerId === playerId) {
      sound.playKeyClick();
      setCurrentBidScore(null);
      setHigherBidWindowRemaining(null);
      setInputScores((prev) => ({
        ...prev,
        [playerId]: num,
      }));
      return;
    }

    if (biddingPlayerId !== playerId) {
      sound.playWarning();
      const attacker = players.find((p) => p.id === biddingPlayerId);
      setStatusMessage(
        `[공격권 제한] ${attacker?.name || '선공자'}에게 공격권 및 점수제시권이 있습니다. 후공자는 점수를 제시할 수 없습니다.`
      );
      return;
    }

    const player = players.find((p) => p.id === playerId);
    if (player?.skipNextRound) {
      sound.playRuleViolationBuzzer();
      setStatusMessage(`${player.name}님은 현재 '한 번 쉬기' 벌칙 상태입니다.`);
      return;
    }

    setInputScores((prev) => ({
      ...prev,
      [playerId]: prev[playerId].length < 3 ? prev[playerId] + num : prev[playerId],
    }));
  };

  const handlePadBackspace = (playerId: string) => {
    if (onlineActive && onlineLocalPlayerId !== playerId) return;
    if (phase !== 'BIDDING') return;
    if (higherBidWindowRemaining !== null && currentAttackerId === playerId) {
      handleCancelBid(playerId);
      return;
    }
    if (biddingPlayerId !== playerId) return;
    setInputScores((prev) => ({
      ...prev,
      [playerId]: prev[playerId].slice(0, -1),
    }));
  };

  const handlePadClear = (playerId: string) => {
    if (onlineActive && onlineLocalPlayerId !== playerId) return;
    if (phase !== 'BIDDING') return;
    if (higherBidWindowRemaining !== null && currentAttackerId === playerId) {
      handleCancelBid(playerId);
      return;
    }
    if (biddingPlayerId !== playerId) return;
    setInputScores((prev) => ({
      ...prev,
      [playerId]: '',
    }));
  };

  // Save & Load (지침서 제7조)
  const handleSaveGame = () => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage('🌐 온라인 대전 중에는 저장/불러오기를 사용할 수 없습니다.');
      return;
    }
    try {
      const state = {
        grid,
        round,
        gameMode,
        players,
        currentAttackerId,
        biddingPlayerId,
        targetColor,
        selectedPresetId,
        settings,
        currentBidScore,
        hwajeomConfig,
        phase,
        firstAttackerChoice,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
      setStatusMessage('현재 게임 상태가 브라우저에 안전하게 저장되었습니다.');
      sound.playKeyClick();
    } catch {
      setStatusMessage('저장 중 오류가 발생했습니다.');
    }
  };

  const handleLoadGame = () => {
    if (onlineActive && !onlineIsHost) {
      setStatusMessage('🌐 온라인 대전 중에는 저장/불러오기를 사용할 수 없습니다.');
      return;
    }
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!raw) {
        setStatusMessage('저장된 게임 데이터가 없습니다.');
        return;
      }
      const state = JSON.parse(raw);
      setGrid(state.grid);
      setRound(state.round);
      setGameMode(state.gameMode);
      setPlayers(state.players);
      setCurrentAttackerId(state.currentAttackerId);
      setBiddingPlayerId(state.biddingPlayerId);
      setTargetColor(state.targetColor);
      setSelectedPresetId(state.selectedPresetId);
      setSettings(state.settings || DEFAULT_SETTINGS);
      setCurrentBidScore(state.currentBidScore);
      if (state.hwajeomConfig) setHwajeomConfig(state.hwajeomConfig);
      if (state.firstAttackerChoice) setFirstAttackerChoice(state.firstAttackerChoice);
      setPhase(state.phase || 'BIDDING');
      setRoundResult(null);
      setAutoAdvanceRemaining(null);
      setStatusMessage('저장된 게임을 성공적으로 불러왔습니다.');
      sound.playKeyClick();
    } catch {
      setStatusMessage('불러오기 중 오류가 발생했습니다.');
    }
  };

  // ── 🌐 온라인 1:1 스냅샷 빌드/적용 · 원격 Intent 처리 · 동기화 이펙트 ─────────
  const snapshotRevRef = useRef<number>(0);

  /** 호스트 권위 상태 스냅샷 (게스트·관전자 화면을 이 스냅샷으로 그대로 미러링) */
  const buildSnapshot = (): GameSnapshot => {
    const now = Date.now();
    let timerKind: GameSnapshot['timerKind'] = null;
    let timerOwnerId: string | null = null;
    let turnEndsAt: number | null = null;
    if (phase === 'BIDDING') {
      if (higherBidWindowRemaining !== null) {
        timerKind = 'decision';
        timerOwnerId = players.find((p) => p.id !== currentAttackerId)?.id ?? null;
        turnEndsAt = now + Math.max(0, higherBidWindowRemaining) * 1000;
      } else {
        timerKind = 'bid';
        timerOwnerId = biddingPlayerId;
        turnEndsAt = now + Math.max(0, bidTimeRemaining) * 1000;
      }
    } else if (phase === 'REMOVAL_START_WAIT' || phase === 'REMOVING') {
      timerKind = 'removal';
      timerOwnerId = currentAttackerId;
      turnEndsAt = now + Math.max(0, perStoneTimeRemaining) * 1000;
    }
    const autoAdvanceEndsAt =
      phase === 'ROUND_SUCCESS' && autoAdvanceRemaining !== null
        ? now + Math.max(0, autoAdvanceRemaining) * 1000
        : null;
    snapshotRevRef.current += 1;
    return {
      rev: snapshotRevRef.current,
      sentAt: now,
      grid: grid.map((row) => [...row]),
      roundStartGrid: roundStartGrid.map((row) => [...row]),
      targetColor,
      hwajeomConfig: { ...hwajeomConfig },
      selectedPresetId,
      randomDifficulty,
      round,
      phase,
      gameMode,
      players: players.map((p) => ({ ...p })),
      firstAttackerChoice,
      currentAttackerId,
      biddingPlayerId,
      currentBidScore,
      firstBidderId,
      stopChallengerId,
      challengedBidScore,
      inputScores: { ...inputScores },
      higherBidWindowRemaining,
      bidTimeRemaining,
      perStoneTimeRemaining,
      accumulatedTimeBonus,
      currentPath: currentPath.map((p) => ({ ...p })),
      redCard: redCardAlert ? { ...redCardAlert } : null,
      roundResult: roundResult ? { ...roundResult } : null,
      statusMessage,
      voiceOverlay: boardVoiceOverlay ? { ...boardVoiceOverlay } : null,
      settings: { ...settings },
      timerKind,
      timerOwnerId,
      turnEndsAt,
      autoAdvanceEndsAt,
    };
  };

  /** 게스트·관전자: 호스트 스냅샷을 화면 상태에 그대로 적용 */
  const applySnapshot = (snap: GameSnapshot) => {
    const hostNow = snap.sentAt;
    remoteSyncRef.current = {
      skew: hostNow - Date.now(),
      turnEndsAt: snap.turnEndsAt,
      timerKind: snap.timerKind,
      autoAdvanceEndsAt: snap.autoAdvanceEndsAt,
    };
    setGrid(snap.grid.map((row) => [...row]));
    setRoundStartGrid((snap.roundStartGrid && snap.roundStartGrid.length ? snap.roundStartGrid : snap.grid).map((row) => [...row]));
    setTargetColor(snap.targetColor);
    setHwajeomConfig({ ...snap.hwajeomConfig });
    setSelectedPresetId(snap.selectedPresetId);
    setRandomDifficulty(snap.randomDifficulty);
    setRound(snap.round);
    setPhase(snap.phase);
    setGameMode(snap.gameMode === 'ai' ? '2p' : snap.gameMode);
    setPlayers(snap.players.map((p) => ({ ...p, isComputer: false })));
    setFirstAttackerChoice(snap.firstAttackerChoice);
    setCurrentAttackerId(snap.currentAttackerId);
    setBiddingPlayerId(snap.biddingPlayerId);
    setCurrentBidScore(snap.currentBidScore);
    setFirstBidderId(snap.firstBidderId);
    setStopChallengerId(snap.stopChallengerId);
    setChallengedBidScore(snap.challengedBidScore);

    // 게스트가 직접 입력 중인 자기 점수는 보존하고, 차례가 새로 열릴 때만 비운다
    const guestKey = `${snap.phase}|${snap.currentBidScore ?? ''}|${snap.biddingPlayerId}|${snap.stopChallengerId ?? ''}|${
      snap.higherBidWindowRemaining !== null ? 'w' : 'n'
    }|${snap.round}`;
    const guestInputChanged = guestInputKeyRef.current !== guestKey;
    guestInputKeyRef.current = guestKey;
    setInputScores((prev) => {
      const base: Record<string, string> = { ...(snap.inputScores || {}) };
      base.player_2 = guestInputChanged ? '' : prev.player_2 || '';
      return base;
    });

    setHigherBidWindowRemaining(snap.higherBidWindowRemaining);
    setBidTimeRemaining(snap.bidTimeRemaining);
    setPerStoneTimeRemaining(snap.perStoneTimeRemaining);
    setAccumulatedTimeBonus(snap.accumulatedTimeBonus);
    accumulatedTimeBonusRef.current = snap.accumulatedTimeBonus;
    setCurrentPath(snap.currentPath.map((pt) => ({ ...pt })));
    setRedCardAlert(snap.redCard ? { ...snap.redCard } : null);
    setRoundResult(snap.roundResult ? { ...snap.roundResult } : null);
    setAutoAdvanceRemaining(
      snap.autoAdvanceEndsAt ? Math.max(0, Math.ceil((snap.autoAdvanceEndsAt - hostNow) / 1000)) : null
    );
    setStatusMessage(snap.statusMessage);
    setBoardVoiceOverlay(snap.voiceOverlay ? { ...snap.voiceOverlay } : null);
    setSettings((prev) => ({
      ...snap.settings,
      soundEnabled: prev.soundEnabled,
      aiDifficulty: prev.aiDifficulty,
      aiAutoStop: prev.aiAutoStop,
    }));
    setIsAiThinking(false);
    setAiPlannedPath([]);
    humanAutoRemovalRef.current = false;
    setHumanAutoRemoval(false);
    setHumanAutoPath([]);
    aiGoWaitPendingRef.current = false;
    setAiGoWaitPending(false);
    setIsPaused(false);
  };

  /** 호스트: 게스트(player_2)가 보낸 타입화된 Intent를 현재 상태로 검증 후 적용 */
  const applyRemoteIntent = (role: RoomRole, intent: GameIntent) => {
    if (role !== 'player_2' || !onlineIsHost) return;
    const actor = 'player_2';
    const reject = (reason: string) => setStatusMessage(`[온라인] ${reason}`);
    applyingRemoteRef.current = true;
    try {
      switch (intent.type) {
        case 'SUBMIT_BID': {
          if (phase !== 'BIDDING') {
            reject('지금은 점수를 제시할 차례가 아닙니다.');
            return;
          }
          if (biddingPlayerId !== actor) {
            reject('지금은 도전자의 점수 제시 차례가 아닙니다.');
            return;
          }
          const score = Math.max(1, Math.min(999, Math.floor(Number(intent.score) || 0)));
          if (!score) return;
          setInputScores((prev) => ({ ...prev, player_2: String(score) }));
          handleScoreSubmit(actor, score);
          break;
        }
        case 'CANCEL_BID': {
          if (phase !== 'BIDDING' || currentAttackerId !== actor) return;
          handleCancelBid(actor);
          break;
        }
        case 'GO': {
          if (
            phase !== 'BIDDING' ||
            higherBidWindowRemaining === null ||
            currentBidScore === null ||
            currentAttackerId === actor
          )
            return;
          handleDefenderGoDecision(false);
          break;
        }
        case 'STOP': {
          if (
            phase !== 'BIDDING' ||
            higherBidWindowRemaining === null ||
            currentBidScore === null ||
            currentAttackerId === actor ||
            stopChallengerId !== null
          )
            return;
          handleCallStop(actor);
          break;
        }
        case 'SELECT_STONE': {
          const r = Math.floor(Number(intent.r));
          const c = Math.floor(Number(intent.c));
          if (!(r >= 0 && r < grid.length && c >= 0 && c < (grid[0]?.length || 0))) return;
          if (phase !== 'REMOVING' && phase !== 'REMOVAL_START_WAIT' && phase !== 'BIDDING') return;
          if (currentAttackerId !== actor) {
            reject('상대 차례 대기 중…');
            return;
          }
          handleStoneClick(r, c);
          break;
        }
        case 'SWITCH_COLOR': {
          if (intent.color !== 'black' && intent.color !== 'white') return;
          if (currentAttackerId !== actor && biddingPlayerId !== actor) {
            reject('목표 돌 전환은 공격권을 가진 선수만 할 수 있습니다.');
            return;
          }
          handleSwitchTargetColor(intent.color);
          break;
        }
        case 'CENTER_REMOVE': {
          if (phase !== 'READY_TO_START' || firstAttackerChoice !== actor) return;
          handleCenterStoneRemove();
          break;
        }
        case 'NEXT_ROUND': {
          if (phase !== 'ROUND_SUCCESS' || !roundResult) return;
          advanceToNextRound();
          break;
        }
        case 'REMATCH': {
          handleSelectCheckerboard();
          setStatusMessage('🔄 도전자가 새 대전을 요청했습니다. 방장이 함정을 배치하고 [게임 시작]을 눌러 주세요.');
          break;
        }
        default:
          break;
      }
    } finally {
      applyingRemoteRef.current = false;
    }
  };

  // 훅이 항상 최신 렌더의 함수를 쓰도록 매 렌더마다 연결 (호스트 스냅샷 제공자 / 게스트 스냅샷 적용)
  onlineOptsRef.current = {
    getSnapshot: buildSnapshot,
    applySnapshot,
    applyIntent: applyRemoteIntent,
    onNotice: (message: string) => setStatusMessage(message),
  };

  // 호스트: 상태가 바뀌면 60ms 디바운스로 스냅샷 방송 + 새로고침 복구용 세션 저장
  const onlinePushTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!(onlineActive && onlineIsHost && onlineSession.connection === 'connected')) return;
    if (onlinePushTimerRef.current !== null) window.clearTimeout(onlinePushTimerRef.current);
    onlinePushTimerRef.current = window.setTimeout(() => {
      onlinePushTimerRef.current = null;
      const snap = online.pushSnapshot();
      if (snap) saveHostResumeSnapshot(snap);
    }, 60);
    return () => {
      if (onlinePushTimerRef.current !== null) {
        window.clearTimeout(onlinePushTimerRef.current);
        onlinePushTimerRef.current = null;
      }
    };
  }, [
    onlineActive,
    onlineIsHost,
    onlineSession.connection,
    grid,
    roundStartGrid,
    targetColor,
    hwajeomConfig,
    selectedPresetId,
    randomDifficulty,
    round,
    phase,
    gameMode,
    players,
    firstAttackerChoice,
    currentAttackerId,
    biddingPlayerId,
    currentBidScore,
    firstBidderId,
    stopChallengerId,
    challengedBidScore,
    inputScores,
    higherBidWindowRemaining,
    bidTimeRemaining,
    perStoneTimeRemaining,
    accumulatedTimeBonus,
    currentPath,
    redCardAlert,
    roundResult,
    statusMessage,
    boardVoiceOverlay,
    settings,
    autoAdvanceRemaining,
  ]);

  // 게스트·관전자: 호스트 스냅샷의 turnEndsAt(epoch ms)을 기준으로 남은 시간을 250ms마다 보간
  useEffect(() => {
    if (!onlineActive || onlineIsHost) return;
    const id = window.setInterval(() => {
      const s = remoteSyncRef.current;
      const hostNow = Date.now() + s.skew;
      if (s.turnEndsAt !== null && s.timerKind) {
        const remaining = Math.max(0, Math.ceil((s.turnEndsAt - hostNow) / 1000));
        if (s.timerKind === 'bid') setBidTimeRemaining(remaining);
        else if (s.timerKind === 'decision') setHigherBidWindowRemaining(remaining);
        else if (s.timerKind === 'removal') setPerStoneTimeRemaining(remaining);
      }
      if (s.autoAdvanceEndsAt !== null) {
        const rem = Math.max(0, Math.ceil((s.autoAdvanceEndsAt - hostNow) / 1000));
        setAutoAdvanceRemaining(rem);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [onlineActive, onlineIsHost]);

  // 호스트 화면의 플레이어 이름을 방 참가자 닉네임으로 유지 (게스트도 스냅샷으로 같은 이름을 받음)
  const onlineRosterKey = (onlineSession.roster || [])
    .map((p) => `${p.role}:${p.nickname}:${p.online ? '1' : '0'}`)
    .join('|');
  useEffect(() => {
    if (!onlineIsHost) return;
    const hostName = onlineSession.roster.find((p) => p.role === 'player_1')?.nickname || '방장';
    const guestP = onlineSession.roster.find((p) => p.role === 'player_2');
    setPlayers((prev) =>
      prev.map((p) => {
        if (p.id === 'player_1') {
          return {
            ...p,
            isComputer: false,
            name: `${hostName} (${firstAttackerChoice === 'player_1' ? '선공' : '후공'})`,
          };
        }
        if (p.id === 'player_2') {
          return {
            ...p,
            isComputer: false,
            name: guestP
              ? `${guestP.nickname}${guestP.online ? '' : ' · 연결끊김'} (${firstAttackerChoice === 'player_2' ? '선공' : '후공'})`
              : '도전자 대기 (초대 링크를 보내세요)',
          };
        }
        return p;
      })
    );
  }, [onlineIsHost, onlineRosterKey, firstAttackerChoice]);

  // 초대 링크 복사 (방 상태 표시줄용)
  const handleCopyInviteLink = async () => {
    const link = onlineSession.inviteLink || '';
    if (!link) return;
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(link);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = link;
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setOnlineLinkCopied(ok);
    if (ok) window.setTimeout(() => setOnlineLinkCopied(false), 1800);
    setStatusMessage(ok ? `[🔗 초대 링크 복사됨] 친구에게 보내면 바로 입장합니다: ${link}` : `[초대 링크] ${link}`);
  };

  // 방 만들기: 기본 교차판 + 2인 모드로 새 대전 준비 후 호스트 세션 시작
  const handleCreateOnlineRoom = (nickname: string) => {
    handleSelectCheckerboard();
    setGameMode('2p');
    setFirstAttackerChoice('player_1');
    setPlayers((prev) =>
      prev.map((p) =>
        p.id === 'player_1'
          ? { ...p, isComputer: false, name: `${nickname} (선공)` }
          : { ...p, isComputer: false, name: '도전자 대기 (초대 링크를 보내세요)' }
      )
    );
    online.createRoom(nickname);
  };

  const handleJoinOnlineRoom = (code: string, nickname: string) => {
    online.joinRoom(code, nickname);
  };

  // ── Derived display / timer / layout state ─────────────────────────────
  const isSetupMode = phase === 'SETUP';
  const isReadyToStart = phase === 'READY_TO_START';
  const firstAttacker = players.find((p) => p.id === firstAttackerChoice) || players[0];
  const presetInList = PRESET_BOARDS.some((p) => p.id === selectedPresetId);

  const statusTone = classifyStatusTone(statusMessage);

  const rows = grid.length;
  const cols = grid[0]?.length || 0;
  const { cell: boardCellSize, coordPad: boardCoordPad } = React.useMemo(
    () => computeBoardCell(boardBox.w, boardBox.h, rows, cols, isDesktopLayout, boardScale),
    [boardBox.w, boardBox.h, rows, cols, isDesktopLayout, boardScale]
  );

  // 활성 시계 소유자 (지금 실제로 시간을 재는 플레이어만 시계가 뛰고 강조됨)
  let activeTimerPlayerId: string | null = null;
  let activeTimerValue: number | null = null;
  let activeTimerLabel = '';
  if (!isPaused) {
    if (phase === 'BIDDING') {
      if (higherBidWindowRemaining !== null) {
        const defender = players.find((p) => p.id !== currentAttackerId);
        activeTimerPlayerId = defender?.id ?? null;
        if (aiGoWaitPending) {
          // ✋ AI 공격자: 카운트다운 정지, 사람 [고(GO)] 확인 대기
          activeTimerValue = null;
          activeTimerLabel = '고(GO) 확인 대기';
        } else {
          activeTimerValue = higherBidWindowRemaining;
          activeTimerLabel = '고/스톱 결정시간';
        }
      } else {
        activeTimerPlayerId = biddingPlayerId;
        activeTimerValue = bidTimeRemaining;
        activeTimerLabel = '점수 제시시간';
      }
    } else if (phase === 'REMOVAL_START_WAIT' || phase === 'REMOVING') {
      activeTimerPlayerId = currentAttackerId;
      activeTimerValue = perStoneTimeRemaining;
      activeTimerLabel = '알떼기 제한시간';
    }
  }
  const activeTimerUrgent = activeTimerValue !== null && activeTimerValue <= 5;

  const isPlayPhase = phase === 'BIDDING' || phase === 'REMOVAL_START_WAIT' || phase === 'REMOVING';
  const noLegalStartForTarget =
    isPlayPhase && currentPath.length === 0 && startCounts[targetColor] === 0 && startCounts[otherColor] > 0;

  // 목표 색에 시작점이 없으면(교차판 첫 수 흑돌 함정 등) 상태바에 명확히 경고
  useEffect(() => {
    if (noLegalStartForTarget) {
      setStatusMessage(
        `[⚠️ 시작점 없음] 현재 목표인 ${targetColor === 'black' ? '흑돌(1점)' : '백돌(2점)'}은 지금 떼어낼 수 있는 열린 돌이 없습니다. ${
          otherColor === 'black' ? '흑돌(1점)' : '백돌(2점)'
        }로 전환하거나 함정 재배치로 돌을 옮겨 주세요.`
      );
    }
  }, [noLegalStartForTarget, targetColor, otherColor]);

  const phaseMeta: Record<string, { label: string; cls: string }> = {
    SETUP: { label: '준비 단계', cls: 'bg-amber-950/60 text-amber-300 border-amber-500/40' },
    READY_TO_START: { label: '천원 떼기 대기', cls: 'bg-amber-950/60 text-amber-300 border-amber-500/40' },
    IDLE: { label: '대기', cls: 'bg-neutral-900 text-neutral-400 border-neutral-700' },
    BIDDING: { label: '점수 제시', cls: 'bg-sky-950/60 text-sky-300 border-sky-500/40' },
    REMOVAL_START_WAIT: { label: '알떼기 시작', cls: 'bg-orange-950/60 text-orange-300 border-orange-500/40' },
    REMOVING: { label: '알떼기 진행', cls: 'bg-orange-950/60 text-orange-300 border-orange-500/40' },
    ROUND_SUCCESS: { label: '판 성공', cls: 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40' },
    ROUND_FAILED: { label: '알떼기 실패', cls: 'bg-rose-950/60 text-rose-300 border-rose-500/40' },
    GAME_OVER: { label: '게임 종료', cls: 'bg-neutral-900 text-neutral-300 border-neutral-700' },
  };
  const curPhaseMeta = phaseMeta[phase] || phaseMeta.IDLE;

  const toneBox: Record<StatusTone, string> = {
    info: 'bg-sky-950/50 border-sky-500/40 text-sky-100',
    success: 'bg-emerald-950/60 border-emerald-500/50 text-emerald-100',
    warning: 'bg-amber-950/60 border-amber-500/60 text-amber-100',
    error: 'bg-rose-950/70 border-rose-500/60 text-rose-100',
    voice: 'bg-violet-950/60 border-violet-500/50 text-violet-100',
  };
  const toneIcon: Record<StatusTone, string> = {
    info: 'text-sky-400',
    success: 'text-emerald-400',
    warning: 'text-amber-400',
    error: 'text-rose-400',
    voice: 'text-violet-300',
  };
  const StatusIcon =
    statusTone === 'success'
      ? CheckCircle2
      : statusTone === 'warning' || statusTone === 'error'
      ? AlertTriangle
      : statusTone === 'voice'
      ? Mic
      : Info;

  // Header primary action (게임 시작 / 천원 떼기 / 다음 판 / 새 판)
  const primaryAction = isSetupMode
    ? handleProceedToReadyToStart
    : isReadyToStart
    ? handleCenterStoneRemove
    : phase === 'ROUND_SUCCESS' && roundResult
    ? advanceToNextRound
    : handleSelectCheckerboard;
  const primaryLabel = isSetupMode
    ? '게임 시작'
    : isReadyToStart
    ? '천원 떼기'
    : phase === 'ROUND_SUCCESS' && roundResult
    ? '다음 판'
    : '새 판';
  const primaryTitle = isSetupMode
    ? '함정 배치를 마치고 게임을 시작합니다 (이후 중앙 천원 흑돌을 떼면 대국 시작)'
    : isReadyToStart
    ? '정 중앙 천원 흑돌을 떼어내고 대국을 시작합니다'
    : phase === 'ROUND_SUCCESS'
    ? '바로 다음 판을 시작합니다'
    : '새 판 시작 (기본 19×19 교차판 준비 단계로 초기화)';

  // 🌐 온라인에서는 내 차례가 아니거나 관전자일 때 상단 기본 버튼을 잠근다
  const primaryLockedOnline =
    onlineActive &&
    (!onlineLocalPlayerId ||
      (isSetupMode && !onlineIsHost) ||
      (isReadyToStart && firstAttackerChoice !== onlineLocalPlayerId));
  const primaryTitleFinal = primaryLockedOnline
    ? isSetupMode && onlineIsGuest
      ? '방장이 [게임 시작]을 누를 때까지 기다려 주세요'
      : onlineIsSpectator
      ? '관전 모드에서는 조작할 수 없습니다'
      : '상대 차례 대기 중…'
    : primaryTitle;

  const onlineRoomPillText = (() => {
    if (!onlineActive || !onlineSession.roomId) return '';
    const hostName = onlineSession.hostName || '방장';
    const guestName = onlineSession.guestName || '도전자 대기';
    const dot = onlineSession.connection === 'connected' ? '🟢' : '🟡';
    return `${dot} 방 ${onlineSession.roomId} · ${hostName} vs ${guestName} · 관전 ${onlineSession.spectatorCount}명`;
  })();
  const onlineTurnPending =
    onlineActive &&
    !!onlineLocalPlayerId &&
    (phase === 'BIDDING' || phase === 'REMOVING' || phase === 'REMOVAL_START_WAIT') &&
    !onlineLocalIsActiveActor();
  const onlineIsMyTurn =
    onlineActive &&
    !!onlineLocalPlayerId &&
    (phase === 'BIDDING' || phase === 'REMOVING' || phase === 'REMOVAL_START_WAIT') &&
    onlineLocalIsActiveActor();

  const handleToggleSolution = () => {
    sound.playKeyClick();
    const next = !showSolution;
    if (next) {
      const info =
        solutionColor !== targetColor
          ? `${solutionColor === 'black' ? '흑돌(1점)' : '백돌(2점)'} 기준 최고 점수 ${solutionAnalysis.maxScore}점 경로를 표시합니다. (현재 목표 색은 떼어낼 시작점이 없어 다른 색 정답을 대신 표시)`
          : `목표 ${targetColor === 'black' ? '흑돌(1점)' : '백돌(2점)'} 기준 최고 점수 ${boardAnalysis.maxScore}점 경로를 표시합니다.`;
      setStatusMessage(`[정답 보기] ${info}`);
    } else {
      setStatusMessage('정답 경로 표시를 숨겼습니다.');
    }
    setShowSolution(next);
  };

  // Quick-bar 공통 버튼 스타일
  const chip =
    'h-8 px-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-700 border border-neutral-700 text-neutral-200 font-semibold text-[11px] flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none';
  const chipIcon =
    'h-8 w-8 rounded-lg bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-700 border border-neutral-700 text-neutral-200 font-black text-sm flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none';
  const chipActive = 'bg-amber-500 text-neutral-950 border-amber-300 font-black hover:bg-amber-400';
  const selectCls =
    'h-8 px-1.5 rounded-lg bg-neutral-900 border border-neutral-700 text-neutral-100 text-xs font-medium';

  // Keyboard shortcuts dispatcher: F(전체화면) / +/- (판 크기) / C(정정) / 0-9(점수 입력)
  keyActionRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'f' || e.key === 'F') {
      toggleFullscreen();
      return;
    }
    if (e.key === '+' || e.key === '=') {
      handleZoomIn();
      return;
    }
    if (e.key === '-' || e.key === '_') {
      handleZoomOut();
      return;
    }
    if (phase === 'BIDDING' && !isPaused) {
      if (/^[0-9]$/.test(e.key)) {
        const activeId = higherBidWindowRemaining !== null ? currentAttackerId : biddingPlayerId;
        const p = players.find((x) => x.id === activeId);
        if (p && !p.isComputer) {
          e.preventDefault();
          handlePadNumber(activeId, e.key);
        }
        return;
      }
      if (e.key === 'c' || e.key === 'C') {
        const activeId = higherBidWindowRemaining !== null ? currentAttackerId : biddingPlayerId;
        const p = players.find((x) => x.id === activeId);
        if (p && !p.isComputer) {
          e.preventDefault();
          handlePadClear(activeId);
        }
        return;
      }
    }
  };

  // ControlPad 공통 props 생성 (데스크톱 좌/우 패드 + 모바일 활성 패드)
  const renderControlPad = (idx: number, compact: boolean) => {
    const p = players[idx];
    if (!p) return null;
    const ownsTimer = activeTimerPlayerId === p.id;
    // 🌐 온라인: 다른 기기(또는 관전자)의 패드는 항상 잠금 / 내 패드는 내 차례에만 열림
    const isRemotePad = onlineActive && onlineLocalPlayerId !== p.id;
    const padActorId = resolveActiveActorId();
    const padLockedForOnlineTurn =
      onlineActive &&
      !isRemotePad &&
      padActorId !== null &&
      padActorId !== onlineLocalPlayerId &&
      !(phase === 'BIDDING' && currentAttackerId === p.id);
    const padInteractiveOnline = !isRemotePad && !padLockedForOnlineTurn;
    return (
      <ControlPad
        key={`${p.id}-${compact ? 'mobile' : 'desktop'}`}
        player={p}
        compact={compact}
        isCurrentAttacker={currentAttackerId === p.id}
        hasBiddingRight={biddingPlayerId === p.id && !isSetupMode && !isReadyToStart}
        phase={phase}
        timerActive={ownsTimer}
        timerValue={ownsTimer ? activeTimerValue : null}
        timerLabel={ownsTimer ? activeTimerLabel : '대기'}
        timerUrgent={ownsTimer && activeTimerUrgent}
        higherBidWindowRemaining={higherBidWindowRemaining}
        aiGoWaitPending={aiGoWaitPending}
        currentBidScore={currentBidScore}
        inputScore={inputScores[p.id] || ''}
        onNumberClick={(num) => handlePadNumber(p.id, num)}
        onBackspace={() => handlePadBackspace(p.id)}
        onClearInput={() => handlePadClear(p.id)}
        onEnter={() => handleScoreSubmit(p.id)}
        isInteractive={!isPaused && !isSetupMode && !isReadyToStart && !p.isComputer && padInteractiveOnline}
        targetColor={targetColor}
        timeBonusAccumulated={accumulatedTimeBonus}
        canCallStop={
          phase === 'BIDDING' &&
          higherBidWindowRemaining !== null &&
          currentBidScore !== null &&
          currentAttackerId !== p.id &&
          stopChallengerId === null &&
          !p.skipNextRound &&
          (p.penaltySecondsRemaining || 0) <= 0 &&
          !p.isComputer &&
          padInteractiveOnline
        }
        onCallStop={() => handleCallStop(p.id)}
        canCallGo={higherBidWindowRemaining !== null && currentAttackerId !== p.id && !p.isComputer && padInteractiveOnline}
        onCallGo={() => handleDefenderGoDecision(false)}
        challengedBidScore={challengedBidScore}
        isAi={p.isComputer}
        isAiThinking={isAiThinking && (biddingPlayerId === p.id || currentAttackerId === p.id)}
        voiceActive={voiceRec.isEnabled && voiceRec.isSupported}
        redCard={redCardAlert?.playerId === p.id ? redCardAlert : null}
        onCancelBid={() => handleCancelBid(p.id)}
      />
    );
  };

  return (
    <div
      className={`min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-sans select-none ${
        isFullscreen ? 'fixed inset-0 z-50 overflow-y-auto' : 'lg:h-screen lg:overflow-hidden'
      }`}
    >
      {/* ── Clean single-row header ─────────────────────────────────────────── */}
      <header className="shrink-0 bg-neutral-900/95 border-b border-neutral-800 shadow-sm z-30">
        <div className="h-12 px-2 sm:px-4 max-w-[1680px] mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="text-[13px] sm:text-lg font-black tracking-tight text-amber-400 whitespace-nowrap">
              <span className="sm:hidden">♟️ 월남바둑</span>
              <span className="hidden sm:inline">♟️ WB 월남바둑</span>
            </span>
            <span className="hidden md:inline-flex items-center h-5 px-1.5 rounded bg-neutral-950 border border-neutral-800 text-[10px] text-neutral-400 font-bold">
              19×19
            </span>
            <span
              className={`hidden sm:inline-flex items-center h-5 px-2 rounded-full border text-[10px] font-bold whitespace-nowrap ${curPhaseMeta.cls}`}
            >
              {curPhaseMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={primaryAction}
              title={primaryTitleFinal}
              disabled={primaryLockedOnline}
              className={`h-9 px-2 sm:px-3 rounded-lg text-xs sm:text-sm font-black flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
                isSetupMode || isReadyToStart
                  ? 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white'
                  : phase === 'ROUND_SUCCESS'
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950'
                  : 'bg-amber-500 hover:bg-amber-400 text-neutral-950'
              }`}
            >
              {isSetupMode || isReadyToStart ? (
                <Play className="w-4 h-4 fill-current" />
              ) : phase === 'ROUND_SUCCESS' ? (
                <ArrowRight className="w-4 h-4" />
              ) : (
                <RotateCcw className="w-4 h-4" />
              )}
              <span>{primaryLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playKeyClick();
                online.openModal();
              }}
              title="온라인 1:1 초대방 (초대 링크로 실시간 대전)"
              aria-label="온라인 1:1 초대방"
              data-testid="online-header-btn"
              className={`h-9 w-9 sm:w-auto sm:px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                onlineActive
                  ? 'bg-emerald-950/70 hover:bg-emerald-900 border-emerald-500 text-emerald-300'
                  : 'bg-neutral-950 hover:bg-neutral-800 border-neutral-700 text-neutral-200'
              }`}
            >
              <Globe className={`w-4 h-4 ${onlineActive ? 'text-emerald-300' : 'text-sky-400'}`} />
              <span className="hidden sm:inline">온라인 1:1</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playKeyClick();
                setIsRulesModalOpen(true);
              }}
              title="게임 규칙 보기 (14페이지 규칙 가이드)"
              aria-label="게임 규칙 보기"
              className="h-9 w-9 sm:w-auto sm:px-2.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 text-sky-400" />
              <span className="hidden sm:inline">규칙</span>
            </button>

            <button
              type="button"
              onClick={handleToggleSolution}
              title="정답 경로 보기 / 숨기기"
              aria-label="정답 경로 보기 또는 숨기기"
              aria-pressed={showSolution}
              className={`h-9 w-9 sm:w-auto sm:px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                showSolution
                  ? 'bg-amber-950 border-amber-500 text-amber-300'
                  : 'bg-neutral-950 hover:bg-neutral-800 border-neutral-700 text-neutral-200'
              }`}
            >
              {showSolution ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4 text-amber-300" />
              )}
              <span className="hidden sm:inline">{showSolution ? '정답 숨김' : '정답'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playKeyClick();
                setIsSettingsModalOpen(true);
              }}
              title="게임 설정"
              aria-label="게임 설정"
              className="h-9 w-9 sm:w-auto sm:px-2.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-neutral-300" />
              <span className="hidden sm:inline">설정</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playKeyClick();
                setQuickBarOpen((v) => !v);
              }}
              title="빠른 설정 펼치기/접기 (도면·랜덤·난이도·시간·저장·음성)"
              aria-label="빠른 설정 펼치기 또는 접기"
              aria-expanded={quickBarOpen}
              className={`h-9 px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                quickBarOpen
                  ? 'bg-amber-950 border-amber-500 text-amber-300'
                  : 'bg-neutral-950 hover:bg-neutral-800 border-neutral-700 text-neutral-200'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden md:inline">빠른 설정</span>
              {quickBarOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* ── Collapsible quick bar: every secondary control stays 100% accessible ── */}
        {quickBarOpen && (
          <div className="border-t border-neutral-800 bg-neutral-950/85">
            <div className="max-w-[1680px] mx-auto px-2 sm:px-4 py-2 flex flex-wrap items-center gap-x-2 gap-y-2">
              {/* 도면 */}
              <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1 flex-wrap">
                <span className="text-[10px] text-neutral-500 font-bold px-1">도면</span>
                <button
                  type="button"
                  onClick={handleSelectCheckerboard}
                  className={`${chip} ${selectedPresetId === 'page1_official_19x19' ? chipActive : ''}`}
                  title="19×19 기본 교차판"
                >
                  <LayoutGrid className="w-3.5 h-3.5" /> 교차판
                </button>
                <select
                  value={selectedPresetId}
                  onChange={(e) => handleSelectPreset(e.target.value)}
                  className={`${selectCls} max-w-[170px]`}
                  title="도면 프리셋 선택"
                >
                  {!presetInList && (
                    <option value={selectedPresetId}>
                      {selectedPresetId.startsWith('random') ? `🎲 랜덤 ${randomDifficulty}단계` : selectedPresetId}
                    </option>
                  )}
                  {PRESET_BOARDS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 랜덤 1~10단계 */}
              <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1 flex-wrap">
                <span className="text-[10px] text-neutral-500 font-bold px-1">랜덤</span>
                <button
                  type="button"
                  onClick={() => handleCreateRandomBoard()}
                  className={`${chip} ${selectedPresetId.startsWith('random') ? chipActive : ''}`}
                  title="기본 교차판에서 파고 들어간 10단계 랜덤판 생성"
                >
                  <Dices className="w-3.5 h-3.5" /> 랜덤판
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateRandomBoard(Math.max(1, randomDifficulty - 1))}
                  disabled={randomDifficulty <= 1}
                  className={chipIcon}
                  title="이전 난이도 단계"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={randomDifficulty}
                  onChange={(e) => handleCreateRandomBoard(Number(e.target.value))}
                  className={`${selectCls} text-amber-300 font-bold`}
                  title="랜덤 난이도 1~10단계"
                >
                  {RANDOM_DIFFICULTY_CONFIG.map((cfg) => (
                    <option key={cfg.level} value={cfg.level}>
                      {cfg.label} {clearedRandomLevels.includes(cfg.level) ? '⭐' : ''} ({cfg.targetStones[0]}~{cfg.targetStones[1]}개)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleCreateRandomBoard(Math.min(10, randomDifficulty + 1))}
                  disabled={randomDifficulty >= 10}
                  className={chipIcon}
                  title="다음 난이도 단계"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateRandomBoard(randomDifficulty)}
                  className={chip}
                  title="현재 난이도에서 다른 연결 패턴으로 다시 생성"
                >
                  새 패턴
                </button>
              </div>

              {/* 모드 + AI 난이도 */}
              <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1 flex-wrap">
                <span className="text-[10px] text-neutral-500 font-bold px-1">모드</span>
                <button
                  type="button"
                  onClick={() => handleSwitchGameMode('ai')}
                  className={`${chip} ${gameMode === 'ai' ? 'bg-indigo-600 text-white border-indigo-400 font-black' : ''}`}
                  title="인공지능(AI)과 1:1 대전"
                >
                  <Bot className="w-3.5 h-3.5" /> AI 대전
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchGameMode('2p')}
                  className={`${chip} ${gameMode === '2p' ? 'bg-neutral-200 text-neutral-900 border-neutral-300 font-black' : ''}`}
                  title="사람 대 사람 2인 대전"
                >
                  <Users className="w-3.5 h-3.5" /> 2인 대전
                </button>
                {gameMode === 'ai' && (
                  <>
                    <span className="text-[10px] text-indigo-400 font-bold px-1 flex items-center gap-0.5">
                      <Cpu className="w-3 h-3" /> 난이도
                    </span>
                    {(['easy', 'medium', 'master'] as const).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => {
                          sound.playKeyClick();
                          setAiDifficulty(diff);
                          setStatusMessage(
                            `AI 난이도가 [${
                              diff === 'easy' ? '초급 (입문)' : diff === 'medium' ? '중급 (도전)' : '마스터 (알파알)'
                            }]로 설정되었습니다.`
                          );
                        }}
                        className={`${chip} ${
                          aiDifficulty === diff
                            ? diff === 'master'
                              ? 'bg-rose-600 text-white border-rose-400 font-black'
                              : diff === 'medium'
                              ? 'bg-amber-500 text-neutral-950 border-amber-300 font-black'
                              : 'bg-emerald-600 text-white border-emerald-400 font-black'
                            : ''
                        }`}
                      >
                        {diff === 'easy' ? '초급' : diff === 'medium' ? '중급' : '마스터'}
                      </button>
                    ))}
                  </>
                )}
              </div>

              {/* 선공 선택 (준비 단계) */}
              {(isSetupMode || isReadyToStart) && (
                <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1">
                  <span className="text-[10px] text-neutral-500 font-bold px-1">선공</span>
                  <button
                    type="button"
                    onClick={() => handleToggleFirstAttacker('player_1')}
                    className={`${chip} ${firstAttackerChoice === 'player_1' ? chipActive : ''}`}
                  >
                    {gameMode === 'ai' ? '나 (선공)' : '게이머 A'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleFirstAttacker('player_2')}
                    className={`${chip} ${firstAttackerChoice === 'player_2' ? chipActive : ''}`}
                  >
                    {gameMode === 'ai' ? '🤖 AI (선공)' : '게이머 B'}
                  </button>
                </div>
              )}

              {/* 목표 돌 */}
              <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1">
                <span className="text-[10px] text-neutral-500 font-bold px-1">목표 돌</span>
                <button
                  type="button"
                  onClick={() => handleSwitchTargetColor('black')}
                  className={`${chip} ${targetColor === 'black' ? 'bg-neutral-200 text-neutral-900 border-neutral-300 font-black' : ''}`}
                >
                  ● 흑돌(1점)
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchTargetColor('white')}
                  className={`${chip} ${targetColor === 'white' ? 'bg-neutral-200 text-neutral-900 border-neutral-300 font-black' : ''}`}
                >
                  ○ 백돌(2점)
                </button>
              </div>

              {/* 공격시간 (단일 조절 UI) */}
              <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1">
                <span className="text-[10px] text-amber-400 font-bold px-1 flex items-center gap-0.5">
                  <Clock className="w-3 h-3" /> 공격시간
                </span>
                <button
                  type="button"
                  onClick={() => handleAdjustAttackTime(-5)}
                  disabled={settings.bidTimeLimit <= 5}
                  className={chipIcon}
                  title="공격시간 5초 단축"
                >
                  −
                </button>
                <span className="font-mono font-black text-amber-300 text-xs px-1 tabular-nums min-w-[40px] text-center">
                  {settings.bidTimeLimit}초
                </span>
                <button
                  type="button"
                  onClick={() => handleAdjustAttackTime(5)}
                  disabled={settings.bidTimeLimit >= 60}
                  className={chipIcon}
                  title="공격시간 5초 연장 (최대 1분)"
                >
                  +
                </button>
                {[10, 20, 30, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => handleSetExactAttackTime(sec)}
                    className={`${chip} ${settings.bidTimeLimit === sec ? chipActive : ''}`}
                  >
                    {sec === 60 ? '1분' : `${sec}초`}
                  </button>
                ))}
              </div>

              {/* 판 크기 + 전체화면 */}
              <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1">
                <span className="text-[10px] text-amber-400 font-bold px-1 flex items-center gap-0.5">
                  <ZoomIn className="w-3 h-3" /> 판 크기
                </span>
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={boardScale <= 0.75}
                  className={chipIcon}
                  title="게임판 크기 축소 ('작게' [-])"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={handleZoomReset}
                  className="font-mono font-black text-amber-300 text-xs px-1 min-w-[42px] text-center hover:bg-neutral-800 rounded-lg h-8"
                  title="기본 크기(100%)로 복귀"
                >
                  {Math.round(boardScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={boardScale >= 1.4}
                  className={chipIcon}
                  title="게임판 크기 확대 ('크게' [+])"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className={`${chip} ${isFullscreen ? 'bg-rose-600 text-white border-rose-400' : ''}`}
                  title={isFullscreen ? '원래 화면(작게)으로 복귀' : '모니터 전체 화면(크게)으로 표시'}
                >
                  {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
                  {isFullscreen ? '작게' : '크게'}
                </button>
              </div>

              {/* 화점 패턴 (준비 단계) */}
              {isSetupMode && (
                <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1">
                  <span className="text-[10px] text-neutral-500 font-bold px-1">화점 패턴</span>
                  <button type="button" onClick={() => handleApplyHwajeomPreset('pdf5')} className={chip}>
                    도면 5대
                  </button>
                  <button type="button" onClick={() => handleApplyHwajeomPreset('all9')} className={chip}>
                    9대 전체
                  </button>
                  <button type="button" onClick={() => handleApplyHwajeomPreset('center')} className={chip}>
                    중앙만
                  </button>
                  <button type="button" onClick={() => handleApplyHwajeomPreset('clean')} className={chip}>
                    순수 교차
                  </button>
                </div>
              )}

              {/* 게임 관리 */}
              <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1 flex-wrap">
                <span className="text-[10px] text-neutral-500 font-bold px-1">게임</span>
                <button type="button" onClick={handleSaveGame} className={chip} title="현재 진행 상태 저장">
                  <Save className="w-3.5 h-3.5 text-blue-400" /> 저장
                </button>
                <button type="button" onClick={handleLoadGame} className={chip} title="저장된 게임 불러오기">
                  <FolderOpen className="w-3.5 h-3.5 text-emerald-400" /> 불러오기
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onlineActive && !onlineIsHost) {
                      if (onlineIsGuest) online.sendIntent({ type: 'REMATCH' });
                      else setStatusMessage('👀 관전 모드입니다.');
                      return;
                    }
                    if (isSetupMode) handleSelectCheckerboard();
                    else resetRoundState();
                  }}
                  className={chip}
                  title="현재 판 초기화"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-rose-400" /> 초기화
                </button>
                {!isSetupMode && !isReadyToStart && (
                  <button type="button" onClick={handleReturnToSetup} className={chip} title="함정 제작 및 화점 배치 모드로 복귀">
                    <LayoutGrid className="w-3.5 h-3.5 text-amber-300" /> 함정 재배치
                  </button>
                )}
                {!isSetupMode && !isReadyToStart && (!onlineActive || onlineIsHost) && (
                  <button type="button" onClick={() => setIsPaused((v) => !v)} className={chip} title={isPaused ? '게임 이어하기' : '일시정지'}>
                    {isPaused ? <Play className="w-3.5 h-3.5 text-emerald-400" /> : <Pause className="w-3.5 h-3.5 text-amber-400" />}
                    {isPaused ? '재개' : '일시정지'}
                  </button>
                )}
              </div>

              {/* 음성 / 소리 */}
              <div className="flex items-center gap-1 bg-neutral-900/60 rounded-lg p-1">
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  className={`${chip} ${
                    voiceRec.isEnabled
                      ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300'
                      : 'text-neutral-400'
                  }`}
                  title={
                    voiceRec.isSupported
                      ? voiceRec.isEnabled
                        ? '🎙️ 음성인식 켜짐: "15점", "고", "스톱" 음성 명령 지원 중 (클릭 시 끄기)'
                        : '🎙️ 음성인식 꺼짐 (클릭 시 켜기 — 이때 마이크 권한을 요청합니다)'
                      : '현재 브라우저에서 음성 인식 미지원 (키패드/마우스 정상 작동)'
                  }
                >
                  {voiceRec.isEnabled ? (
                    <>
                      <Mic className={`w-4 h-4 text-emerald-400 ${voiceRec.isListening ? 'animate-pulse' : ''}`} />
                      음성 ON{voiceRec.isListening ? ' · 듣는 중' : ''}
                    </>
                  ) : (
                    <>
                      <MicOff className="w-4 h-4 text-neutral-500" />
                      음성 OFF
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleToggleSound}
                  className={chip}
                  title="소리 켜기/끄기"
                >
                  {settings.soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-amber-400" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-neutral-500" />
                  )}
                  소리 {settings.soundEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* ── 🌐 온라인 초대방 실시간 상태 표시줄 (연결 중일 때만) ─────────────── */}
      {onlineActive && (
        <div className="shrink-0 px-2 sm:px-3 pt-1.5" data-testid="online-room-bar">
          <div className="max-w-[1680px] mx-auto rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-emerald-100">
            <span className="flex items-center gap-1.5 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  onlineSession.connection === 'connected' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span data-testid="online-room-pill" className="truncate">
                {onlineRoomPillText}
              </span>
            </span>
            {onlineTurnPending && (
              <span
                data-testid="online-turn-pill"
                className="px-1.5 py-0.5 rounded-full border border-neutral-700 bg-neutral-900/80 text-neutral-300 text-[10px] whitespace-nowrap"
              >
                ⏳ 상대 차례 대기 중…
              </span>
            )}
            {onlineIsMyTurn && (
              <span
                data-testid="online-turn-pill"
                className="px-1.5 py-0.5 rounded-full border border-emerald-400 bg-emerald-500/20 text-emerald-200 text-[10px] whitespace-nowrap"
              >
                🟢 내 차례
              </span>
            )}
            {onlineIsSpectator && (
              <span
                data-testid="online-spectator-pill"
                className="px-1.5 py-0.5 rounded-full border border-violet-500/50 bg-violet-950/60 text-violet-200 text-[10px] whitespace-nowrap"
              >
                👀 관전 중
              </span>
            )}
            <span className="flex-1" />
            <button
              type="button"
              onClick={handleCopyInviteLink}
              data-testid="online-pill-copy"
              title="초대 링크 복사"
              className="h-7 px-2 rounded-lg bg-sky-600 hover:bg-sky-500 active:bg-sky-700 text-white text-[10px] font-black flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              {onlineLinkCopied ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
              {onlineLinkCopied ? '복사됨!' : '링크 복사'}
            </button>
            <button
              type="button"
              onClick={online.openModal}
              data-testid="online-pill-open"
              title="온라인 방 열기"
              className="h-7 px-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-emerald-200 text-[10px] font-black whitespace-nowrap cursor-pointer"
            >
              방 정보
            </button>
            <button
              type="button"
              onClick={online.leaveRoom}
              data-testid="online-pill-leave"
              title="방 나가기"
              className="h-7 px-2 rounded-lg bg-neutral-950 hover:bg-rose-950 border border-rose-500/50 text-rose-300 text-[10px] font-black whitespace-nowrap cursor-pointer"
            >
              나가기
            </button>
          </div>
        </div>
      )}

      {/* ── Live status bar directly above the board ───────────────────────── */}
      <div className="shrink-0 px-2 sm:px-3 pt-1.5">
        <div
          role="status"
          aria-live="polite"
          className={`max-w-[1680px] mx-auto rounded-xl border px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-2 shadow-sm ${toneBox[statusTone]}`}
        >
          <StatusIcon className={`w-4 h-4 shrink-0 ${toneIcon[statusTone]}`} />
          <p className="text-[11px] sm:text-[13px] font-semibold leading-snug flex-1 min-w-0 break-keep">
            {statusMessage}
          </p>
          <span className="hidden md:flex items-center gap-1 shrink-0 text-[10px] font-bold text-neutral-300 whitespace-nowrap">
            <span>목표: {targetColor === 'black' ? '● 흑돌(1점)' : '○ 백돌(2점)'}</span>
            <span className="text-neutral-600">|</span>
            <span>
              시작점: 흑 {startCounts.black} / 백 {startCounts.white}
            </span>
          </span>
        </div>
      </div>

      {/* ── Main playfield: [Left Pad] [Board] [Right Pad] on desktop, stacked on mobile ── */}
      <main
        className={`flex-1 min-h-0 w-full mx-auto px-1.5 sm:px-3 py-1.5 flex flex-col lg:flex-row lg:items-stretch lg:justify-center lg:gap-3 ${
          isFullscreen ? 'max-w-none' : 'max-w-[1680px]'
        }`}
      >
        {/* Desktop Left Pad (Player A) */}
        <aside className="hidden lg:flex lg:items-center shrink-0 w-[228px] xl:w-[240px]">
          {renderControlPad(0, false)}
        </aside>

        {/* Center: warning banner + responsive board + overlays */}
        <section className="flex-1 min-w-0 w-full flex flex-col items-center justify-center gap-1.5 lg:min-h-0">
          {noLegalStartForTarget && (
            <div className="w-full max-w-2xl flex items-center justify-between gap-2 rounded-xl border border-amber-500/70 bg-amber-950/80 px-2.5 py-1.5 text-[11px] sm:text-xs text-amber-100 shadow shrink-0">
              <span className="flex items-center gap-1.5 font-semibold leading-snug">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                지금 목표인 {targetColor === 'black' ? '흑돌(1점)' : '백돌(2점)'}은 떼어낼 수 있는 돌이 없습니다.
              </span>
              <button
                type="button"
                onClick={() => handleSwitchTargetColor(otherColor)}
                className="shrink-0 h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-[11px] whitespace-nowrap cursor-pointer"
              >
                {otherColor === 'black' ? '● 흑돌(1점)' : '○ 백돌(2점)'}로 전환
              </button>
            </div>
          )}

          <div ref={boardAreaRef} className="relative w-full lg:flex-1 lg:min-h-0 flex items-center justify-center">
            {/* 🎯 게임판 위 음성인식 확인 오버레이 (BIDDING 단계에서만, 알떼기 시 즉시 제거) */}
            {(() => {
              if (phase !== 'BIDDING' || !boardVoiceOverlay) return null;

              if (boardVoiceOverlay.type === 'go') {
                return (
                  <div className="absolute inset-0 z-30 pointer-events-none flex flex-col items-center justify-center select-none animate-in zoom-in-75 fade-in duration-150">
                    <span
                      className="text-emerald-400 font-black text-6xl sm:text-8xl md:text-9xl tracking-widest select-none drop-shadow-[0_0_40px_rgba(52,211,153,0.55)]"
                      style={{
                        WebkitTextStroke: '4px #000000',
                        paintOrder: 'stroke fill',
                        textShadow:
                          '-3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000, 3px 3px 0 #000, -4px 0 0 #000, 4px 0 0 #000, 0 -4px 0 #000, 0 4px 0 #000, 0 0 24px rgba(0,0,0,0.95)',
                      }}
                    >
                      Go!
                    </span>
                    <span
                      className="text-emerald-300 font-black text-base sm:text-xl tracking-widest mt-2 bg-neutral-950/90 px-5 py-1 rounded-full border-2 border-emerald-400 shadow-[0_4px_20px_rgba(0,0,0,0.9)] backdrop-blur-sm"
                      style={{
                        textShadow: '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000',
                      }}
                    >
                      고 (GO)
                    </span>
                  </div>
                );
              }

              if (boardVoiceOverlay.type === 'stop') {
                return (
                  <div className="absolute inset-0 z-30 pointer-events-none flex flex-col items-center justify-center select-none animate-in zoom-in-75 fade-in duration-150">
                    <span
                      className="text-rose-500 font-black text-6xl sm:text-8xl md:text-9xl tracking-widest select-none drop-shadow-[0_0_40px_rgba(244,63,94,0.55)]"
                      style={{
                        WebkitTextStroke: '4px #000000',
                        paintOrder: 'stroke fill',
                        textShadow:
                          '-3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000, 3px 3px 0 #000, -4px 0 0 #000, 4px 0 0 #000, 0 -4px 0 #000, 0 4px 0 #000, 0 0 24px rgba(0,0,0,0.95)',
                      }}
                    >
                      Stop!
                    </span>
                    <span
                      className="text-rose-300 font-black text-base sm:text-xl tracking-widest mt-2 bg-neutral-950/90 px-5 py-1 rounded-full border-2 border-rose-500 shadow-[0_4px_20px_rgba(0,0,0,0.9)] backdrop-blur-sm"
                      style={{
                        textShadow: '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000',
                      }}
                    >
                      스톱 (STOP)
                    </span>
                  </div>
                );
              }

              if (boardVoiceOverlay.type === 'score') {
                return (
                  <div className="absolute inset-0 z-30 pointer-events-none flex flex-col items-center justify-center select-none animate-in zoom-in-90 fade-in duration-150">
                    <span
                      className="text-amber-400 font-mono font-black text-6xl sm:text-8xl md:text-9xl leading-none tracking-tight select-none drop-shadow-[0_0_40px_rgba(251,191,36,0.4)]"
                      style={{
                        WebkitTextStroke: '4.5px #000000',
                        paintOrder: 'stroke fill',
                        textShadow:
                          '-3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000, 3px 3px 0 #000, -5px 0 0 #000, 5px 0 0 #000, 0 -5px 0 #000, 0 5px 0 #000, 0 0 24px rgba(0,0,0,0.95)',
                      }}
                    >
                      {boardVoiceOverlay.text}
                    </span>
                    <div
                      className="flex items-center gap-2 mt-2 px-5 py-1 rounded-full bg-neutral-950/90 border-2 border-amber-500 shadow-[0_4px_20px_rgba(0,0,0,0.9)] backdrop-blur-sm"
                      style={{
                        textShadow: '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000',
                      }}
                    >
                      <span className="text-amber-300 font-black text-base sm:text-xl tracking-wider">
                        {boardVoiceOverlay.subText || `${boardVoiceOverlay.text}점`}
                      </span>
                    </div>
                  </div>
                );
              }

              return null;
            })()}

            <GameBoard
              grid={grid}
              currentPath={currentPath}
              targetColor={targetColor}
              phase={phase}
              onStoneClick={handleStoneClick}
              onStoneSwap={handleStoneSwap}
              onCenterStoneRemove={handleCenterStoneRemove}
              onHwajeomClick={handleHwajeomClick}
              solutionPath={solutionPath}
              solutionColor={solutionColor}
              showSolution={showSolution}
              hwajeomConfig={hwajeomConfig}
              firstAttackerName={firstAttacker.name}
              currentBidScore={currentBidScore}
              cellSize={boardCellSize}
              coordPad={boardCoordPad}
            />

            {/* 🌐 온라인: 내 차례가 아닐 때 보드 위에 잠금 안내 (조작은 핸들러에서 차단) */}
            {onlineActive && onlineTurnPending && (
              <div
                data-testid="online-board-wait"
                className="absolute top-1.5 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3 py-1 rounded-full bg-neutral-950/90 border border-amber-500/60 text-amber-200 text-[11px] font-black shadow-lg whitespace-nowrap"
              >
                ⏳ 상대 차례 대기 중…
              </div>
            )}
            {onlineActive && onlineIsSpectator && (
              <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3 py-1 rounded-full bg-neutral-950/90 border border-violet-500/60 text-violet-200 text-[11px] font-black shadow-lg whitespace-nowrap">
                👀 관전 중 · 조작 잠금
              </div>
            )}

            {/* 🎉 ROUND SUCCESS / 최종 제패 배너 오버레이 */}
            {phase === 'ROUND_SUCCESS' && roundResult && (
              <div className="absolute inset-0 z-40 flex items-center justify-center p-2 sm:p-4 bg-black/65 backdrop-blur-sm rounded-2xl animate-in fade-in">
                <div className="w-full max-w-sm rounded-2xl border-2 border-emerald-400/80 bg-neutral-900 shadow-2xl overflow-hidden">
                  <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 flex items-center gap-2 text-white">
                    <Trophy className="w-5 h-5 text-amber-200 shrink-0" />
                    <span className="font-black text-sm sm:text-base">
                      {roundResult.isFinalMastery ? '🏆 10단계 최종 제패! (GAME OVER)' : '🎉 판 성공! (ROUND CLEAR)'}
                    </span>
                  </div>
                  <div className="p-3.5 sm:p-4 space-y-2.5 text-center">
                    <p className="text-xs text-neutral-300 font-semibold">
                      {roundResult.playerName}
                      {roundResult.isRandom && roundResult.level ? ` · 랜덤 ${roundResult.level}단계` : ''} · 돌 {roundResult.stones}개 알떼기 완료
                    </p>
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-2">
                        <div className="text-[10px] text-neutral-400">목표 점수</div>
                        <div className="text-base sm:text-lg font-black font-mono text-amber-300 tabular-nums">
                          {roundResult.baseScore}점
                        </div>
                      </div>
                      <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-2">
                        <div className="text-[10px] text-neutral-400">시간 보너스</div>
                        <div className="text-base sm:text-lg font-black font-mono text-emerald-300 tabular-nums">
                          +{roundResult.timeBonus}점
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/50 p-2">
                        <div className="text-[10px] text-emerald-300">총 획득</div>
                        <div className="text-base sm:text-lg font-black font-mono text-emerald-200 tabular-nums">
                          {roundResult.totalAwarded}점
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={advanceToNextRound}
                      className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-neutral-950 font-black text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowRight className="w-4 h-4" /> 다음 판 ▶ ({roundResult.nextLabel})
                    </button>
                    <p className="text-[11px] text-neutral-400 font-mono">
                      {autoAdvanceRemaining !== null
                        ? `${autoAdvanceRemaining}초 후 자동으로 다음 판이 시작됩니다`
                        : '다음 판 버튼을 눌러 진행하세요'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Desktop Right Pad (Player B) */}
        <aside className="hidden lg:flex lg:items-center shrink-0 w-[228px] xl:w-[240px]">
          {renderControlPad(1, false)}
        </aside>

        {/* Mobile: tabbed active player control pad (thumb-friendly 44px+ keys) */}
        <section className="lg:hidden w-full mt-1">
          <div className="grid grid-cols-2 gap-1.5 mb-1.5">
            {players.slice(0, 2).map((p, idx) => {
              const active = mobileTab === idx;
              const isTurn = activeTimerPlayerId === p.id;
              const lamp = biddingPlayerId === p.id && !isSetupMode && !isReadyToStart;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setMobileTab(idx)}
                  aria-pressed={active}
                  className={`min-h-[44px] rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-950/60 border-amber-500 text-amber-100'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-300'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        lamp
                          ? 'bg-red-500 animate-pulse ring-2 ring-red-400/40'
                          : isTurn
                          ? 'bg-amber-400 animate-pulse'
                          : 'bg-neutral-700'
                      }`}
                    />
                    <span className="text-[11px] font-bold truncate">{p.name}</span>
                  </span>
                  <span className="text-xs font-black font-mono text-amber-300 tabular-nums shrink-0">
                    {p.score}점
                  </span>
                </button>
              );
            })}
          </div>
          {renderControlPad(mobileTab, true)}
        </section>
      </main>

      {/* 🎙️ 음성 인식 실시간 피드백 토스트 */}
      {lastVoiceActionMessage && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex items-center justify-center animate-in fade-in zoom-in-95 px-3 max-w-[95vw]">
          <div className="bg-neutral-900/95 border-2 border-emerald-500/80 shadow-2xl rounded-full px-4 py-1.5 flex items-center gap-2 text-xs font-bold text-emerald-300 backdrop-blur-md">
            <Mic className="w-3.5 h-3.5 text-emerald-400 animate-pulse shrink-0" />
            <span>{lastVoiceActionMessage}</span>
          </div>
        </div>
      )}

      {/* Modals */}
      <TestModal isOpen={isTestModalOpen} onClose={() => setIsTestModalOpen(false)} />
      <RulesModal isOpen={isRulesModalOpen} onClose={() => setIsRulesModalOpen(false)} />
      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        settings={settings}
        onSaveSettings={(s) => setSettings(s)}
        onOpenTest={() => {
          setIsSettingsModalOpen(false);
          setIsTestModalOpen(true);
        }}
        onOpenOnline={() => {
          setIsSettingsModalOpen(false);
          online.openModal();
        }}
      />
      <OnlineRoomModal
        isOpen={online.modalOpen}
        onClose={online.closeModal}
        session={onlineSession}
        onCreateRoom={handleCreateOnlineRoom}
        onJoinRoom={handleJoinOnlineRoom}
        onLeaveRoom={online.leaveRoom}
        onDismissError={online.dismissError}
        defaultNickname={onlineSession.nickname || ''}
        initialCode={online.urlRoomCode}
      />
      <RuleViolationModal
        isOpen={ruleViolationAlert !== null}
        onClose={() => setRuleViolationAlert(null)}
        title={ruleViolationAlert?.title || '게임 룰 안내'}
        message={ruleViolationAlert?.message || ''}
        detail={ruleViolationAlert?.detail}
        scoreDiff={ruleViolationAlert?.scoreDiff}
        highlightText={ruleViolationAlert?.highlightText}
      />
    </div>
  );
}
