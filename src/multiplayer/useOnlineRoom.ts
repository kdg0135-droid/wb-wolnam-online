// ─────────────────────────────────────────────────────────────────────────────
// useOnlineRoom — App 과 RoomClient 사이의 React 훅
//  · 방 만들기 / 초대 링크 자동 입장(?room=CODE) / 새로고침 재접속(sessionStorage)
//  · 호스트: 최신 게임 스냅샷을 방송, 게스트 의도(Intent)를 App 핸들러로 전달
//  · 게스트/관전자: 호스트 스냅샷을 App 에 적용
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameIntent, GameSnapshot, Participant, RoomConfig, RoomRole } from './roomTypes';
import {
  buildInviteLink,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  sanitizeNickname,
} from './roomTypes';
import { RoomClient, type ConnectionState, type RoomClientState } from './roomClient';
import { isSupabaseConfigured, resolveTransportPreference, type TransportKind } from './realtimeTransport';

export interface OnlineRoomOptions {
  getSnapshot: () => GameSnapshot;
  applySnapshot: (snap: GameSnapshot) => void;
  applyIntent: (role: RoomRole, intent: GameIntent) => void;
  onNotice: (message: string) => void;
}

export type OnlineConnection = ConnectionState | 'idle';

export interface OnlineSessionState {
  roomId: string | null;
  role: RoomRole | null;
  isHost: boolean;
  nickname: string;
  connection: OnlineConnection;
  transportKind: TransportKind | null;
  transportNote: string | null;
  config: RoomConfig | null;
  roster: Participant[];
  error: string | null;
  inviteLink: string | null;
  spectatorCount: number;
  hostName: string | null;
  guestName: string | null;
}

const CLIENT_KEY = 'wolnam_room_client_v1';
const NICK_KEY = 'wolnam_room_nick_v1';
const SESSION_KEY = 'wolnam_room_session_v1';
const HOST_SNAP_KEY = 'wolnam_room_host_snapshot_v1';
const HOST_SNAP_MAX_AGE_MS = 2 * 60 * 60 * 1000;

interface SavedSession {
  roomId: string;
  isHost: boolean;
  nickname: string;
  role: RoomRole | null;
  savedAt: number;
}

function hasSessionStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.sessionStorage;
  } catch {
    return false;
  }
}

function ensureClientId(): string {
  try {
    let id = sessionStorage.getItem(CLIENT_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `c_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      sessionStorage.setItem(CLIENT_KEY, id);
    }
    return id;
  } catch {
    return `c_${Math.random().toString(36).slice(2)}`;
  }
}

function readSession(): SavedSession | null {
  if (!hasSessionStorage()) return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSession;
    if (!parsed || typeof parsed.roomId !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveSession(s: SavedSession) {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

function clearSavedSession() {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function readSavedNickname(): string {
  if (!hasSessionStorage()) return '';
  try {
    return sessionStorage.getItem(NICK_KEY) || '';
  } catch {
    return '';
  }
}

function saveNickname(nick: string) {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.setItem(NICK_KEY, nick);
  } catch {
    // ignore
  }
}

function readHostSnapshot(): GameSnapshot | null {
  if (!hasSessionStorage()) return null;
  try {
    const raw = sessionStorage.getItem(HOST_SNAP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; snapshot?: GameSnapshot };
    if (!parsed?.snapshot || !parsed.savedAt) return null;
    if (Date.now() - parsed.savedAt > HOST_SNAP_MAX_AGE_MS) return null;
    return parsed.snapshot;
  } catch {
    return null;
  }
}

function clearHostSnapshot() {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.removeItem(HOST_SNAP_KEY);
  } catch {
    // ignore
  }
}

/** 호스트가 새로고침해도 판을 이어갈 수 있게 최신 스냅샷을 세션에 저장 */
export function saveHostResumeSnapshot(snap: GameSnapshot) {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.setItem(HOST_SNAP_KEY, JSON.stringify({ savedAt: Date.now(), snapshot: snap }));
  } catch {
    // 용량 초과 등은 무시
  }
}

function updateUrlRoom(roomId: string | null) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (roomId) url.searchParams.set('room', roomId);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

function defaultTransport(): { kind: TransportKind; note: string } {
  const local = resolveTransportPreference() === 'local';
  const kind: TransportKind = !local && isSupabaseConfigured() ? 'supabase' : 'broadcastchannel';
  return {
    kind,
    note:
      kind === 'supabase'
        ? 'Supabase Realtime Broadcast (무료 · DB 테이블 0개)'
        : '로컬 대체 모드 · 같은 브라우저의 탭끼리만 연결됩니다',
  };
}

function idleState(): OnlineSessionState {
  const t = defaultTransport();
  return {
    roomId: null,
    role: null,
    isHost: false,
    nickname: readSavedNickname(),
    connection: 'idle',
    transportKind: t.kind,
    transportNote: t.note,
    config: null,
    roster: [],
    error: null,
    inviteLink: null,
    spectatorCount: 0,
    hostName: null,
    guestName: null,
  };
}

interface StartConfig {
  roomId: string;
  isHost: boolean;
  nickname: string;
  resumeRole?: RoomRole | null;
}

export function useOnlineRoom(optsRef: { current: OnlineRoomOptions | null }) {
  const clientRef = useRef<RoomClient | null>(null);
  const nicknameRef = useRef<string>('');
  const [session, setSession] = useState<OnlineSessionState>(() => idleState());
  const [modalOpen, setModalOpen] = useState(false);
  const [urlRoomCode, setUrlRoomCode] = useState<string | null>(null);

  const startClient = useCallback(
    (cfg: StartConfig) => {
      const prev = clientRef.current;
      clientRef.current = null;
      if (prev) prev.dispose(false);

      const clientId = ensureClientId();
      nicknameRef.current = cfg.nickname;

      const client = new RoomClient({
        roomId: cfg.roomId,
        clientId,
        nickname: cfg.nickname,
        isHost: cfg.isHost,
        resumeRole: cfg.resumeRole ?? null,
        getSnapshot: () => {
          const o = optsRef.current;
          if (!o) throw new Error('online room options missing');
          return o.getSnapshot();
        },
        onState: (s: RoomClientState) => {
          if (clientRef.current !== client) return;
          const hostP = s.roster.find((p) => p.role === 'player_1');
          const guestP = s.roster.find((p) => p.role === 'player_2');
          setSession({
            roomId: s.roomId,
            role: s.role,
            isHost: s.isHost,
            nickname: nicknameRef.current,
            connection: s.connection,
            transportKind: s.transportKind,
            transportNote: s.transportNote,
            config: s.config,
            roster: s.roster,
            error: s.error,
            inviteLink: buildInviteLink(s.roomId),
            spectatorCount: s.roster.filter((p) => p.role === 'spectator' && p.online).length,
            hostName: hostP?.nickname ?? null,
            guestName: guestP?.nickname ?? null,
          });
        },
        onSnapshot: (snap, roster, config) => {
          if (clientRef.current !== client) return;
          setSession((now) => {
            if (now.roomId !== config.roomId) return now;
            const hostP = roster.find((p) => p.role === 'player_1');
            const guestP = roster.find((p) => p.role === 'player_2');
            const me = roster.find((p) => p.clientId === clientId);
            return {
              ...now,
              role: now.role ?? me?.role ?? null,
              config,
              roster,
              connection: 'connected',
              spectatorCount: roster.filter((p) => p.role === 'spectator' && p.online).length,
              hostName: hostP?.nickname ?? null,
              guestName: guestP?.nickname ?? null,
            };
          });
          optsRef.current?.applySnapshot(snap);
        },
        onIntent: (role, intent) => {
          if (clientRef.current !== client) return;
          optsRef.current?.applyIntent(role, intent);
        },
        onNotice: (message) => {
          if (clientRef.current !== client) return;
          optsRef.current?.onNotice(message);
        },
        onClosed: (reason) => {
          if (clientRef.current !== client) return;
          clientRef.current = null;
          clearSavedSession();
          clearHostSnapshot();
          updateUrlRoom(null);
          setSession((now) => ({
            ...now,
            roomId: null,
            role: null,
            isHost: false,
            connection: 'closed',
            config: null,
            roster: [],
            error: reason,
            inviteLink: null,
            spectatorCount: 0,
            hostName: null,
            guestName: null,
          }));
          optsRef.current?.onNotice(`🌐 ${reason}`);
        },
      });

      clientRef.current = client;
      saveSession({
        roomId: cfg.roomId,
        isHost: cfg.isHost,
        nickname: cfg.nickname,
        role: cfg.resumeRole ?? (cfg.isHost ? 'player_1' : null),
        savedAt: Date.now(),
      });
      updateUrlRoom(cfg.roomId);
      client.start();
    },
    [optsRef]
  );

  const resumeHost = useCallback(
    (roomId: string, nickname: string) => {
      const savedSnap = readHostSnapshot();
      if (savedSnap) {
        try {
          optsRef.current?.applySnapshot(savedSnap);
        } catch {
          // ignore
        }
      }
      startClient({ roomId, isHost: true, nickname });
    },
    [optsRef, startClient]
  );

  const createRoom = useCallback(
    (rawNickname: string) => {
      const nickname = sanitizeNickname(rawNickname, '방장');
      saveNickname(nickname);
      const roomId = generateRoomCode();
      startClient({ roomId, isHost: true, nickname });
      setModalOpen(true);
    },
    [startClient]
  );

  const joinRoom = useCallback(
    (rawCode: string, rawNickname: string) => {
      const roomId = normalizeRoomCode(rawCode);
      if (!isValidRoomCode(roomId)) {
        setSession((prev) => ({
          ...prev,
          error: '방 코드는 영문·숫자 6자리입니다. 초대 링크나 코드를 다시 확인해 주세요.',
        }));
        return;
      }
      const nickname = sanitizeNickname(rawNickname, '도전자');
      saveNickname(nickname);
      startClient({ roomId, isHost: false, nickname });
      setModalOpen(true);
    },
    [startClient]
  );

  const leaveRoom = useCallback(() => {
    const c = clientRef.current;
    clientRef.current = null;
    if (c) c.leave();
    clearSavedSession();
    clearHostSnapshot();
    updateUrlRoom(null);
    setUrlRoomCode(null);
    setSession((prev) => ({ ...idleState(), error: null, nickname: prev.nickname }));
  }, []);

  const sendIntent = useCallback((intent: GameIntent): boolean => {
    const c = clientRef.current;
    if (!c) return false;
    return c.sendIntent(intent);
  }, []);

  const pushSnapshot = useCallback((): GameSnapshot | null => {
    const c = clientRef.current;
    if (!c) return null;
    return c.pushSnapshot();
  }, []);

  // 최초 로드: ?room=초대코드 자동 입장 / 새로고침 시 이전 방 자동 재접속
  useEffect(() => {
    let urlRoom = '';
    try {
      const params = new URLSearchParams(window.location.search);
      urlRoom = normalizeRoomCode(params.get('room') || '');
    } catch {
      urlRoom = '';
    }
    if (urlRoom) setUrlRoomCode(urlRoom);

    const saved = readSession();
    if (urlRoom && isValidRoomCode(urlRoom)) {
      if (saved && saved.roomId === urlRoom) {
        if (saved.isHost) resumeHost(urlRoom, saved.nickname);
        else startClient({ roomId: urlRoom, isHost: false, nickname: saved.nickname, resumeRole: saved.role });
      } else {
        joinRoom(urlRoom, readSavedNickname() || '도전자');
      }
      setModalOpen(true);
    } else if (saved && isValidRoomCode(saved.roomId)) {
      if (saved.isHost) resumeHost(saved.roomId, saved.nickname);
      else startClient({ roomId: saved.roomId, isHost: false, nickname: saved.nickname, resumeRole: saved.role });
    }

    return () => {
      const c = clientRef.current;
      clientRef.current = null;
      if (c) c.dispose(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openModal = useCallback(() => setModalOpen(true), []);
  const closeModal = useCallback(() => setModalOpen(false), []);
  const dismissError = useCallback(() => setSession((prev) => ({ ...prev, error: null })), []);

  return {
    session,
    modalOpen,
    urlRoomCode,
    openModal,
    closeModal,
    dismissError,
    createRoom,
    joinRoom,
    leaveRoom,
    sendIntent,
    pushSnapshot,
  };
}

export type OnlineRoomApi = ReturnType<typeof useOnlineRoom>;
