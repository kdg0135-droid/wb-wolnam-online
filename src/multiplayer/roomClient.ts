// ─────────────────────────────────────────────────────────────────────────────
// RoomClient — 방 하나의 실시간 프로토콜(호스트 권위 릴레이)
// ─────────────────────────────────────────────────────────────────────────────
//  호스트(Host, player_1)
//    · 방 설정(RoomConfig) 생성 · 좌석 배정(2번째=player_2, 이후=spectator)
//    · 1초마다 ROOM_STATE(스냅샷+로스터) 하트비트 방송 → 관전자·게스트·재접속 동기화
//    · 게스트의 INTENT(점수제시/고/스톱/돌선택/색전환/다음판...)를 받아 onIntent 로 전달
//  게스트 / 관전자
//    · JOIN 을 주기적으로 보내 존재를 알림(하트비트 겸 재접속)
//    · SEAT_ASSIGNED(내 역할) / ROOM_STATE(스냅샷) 수신 → onSnapshot 으로 전달
//    · sendIntent(intent) → INTENT 메시지 전송 (호스트가 검증 후 반영)
//  ※ 서버 코드 없이 Supabase Realtime Broadcast 채널 하나만 사용 (DB 테이블 0개)
// ─────────────────────────────────────────────────────────────────────────────

import type { GameIntent, GameSnapshot, Participant, RoomConfig, RoomRole, RoomWireMessage } from './roomTypes';
import { sanitizeNickname } from './roomTypes';
import {
  createRealtimeTransport,
  type RealtimeTransport,
  type TransportKind,
  type TransportStatus,
} from './realtimeTransport';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'error' | 'closed';

export interface RoomClientState {
  roomId: string;
  role: RoomRole | null;
  isHost: boolean;
  connection: ConnectionState;
  transportKind: TransportKind;
  transportNote: string | null;
  config: RoomConfig | null;
  roster: Participant[];
  error: string | null;
}

export interface RoomClientOptions {
  roomId: string;
  clientId: string;
  nickname: string;
  isHost: boolean;
  /** 재접속 시 이전에 부여받았던 역할 */
  resumeRole?: RoomRole | null;
  /** true 면 Supabase 없이 BroadcastChannel 로만 (로컬 멀티탭 테스트) */
  forceLocal?: boolean;
  getSnapshot: () => GameSnapshot;
  onState: (state: RoomClientState) => void;
  onSnapshot: (snapshot: GameSnapshot, roster: Participant[], config: RoomConfig) => void;
  onIntent: (role: RoomRole, intent: GameIntent) => void;
  onNotice: (message: string) => void;
  onClosed: (reason: string) => void;
}

const HOST_HEARTBEAT_MS = 1000;
const GUEST_JOIN_INTERVAL_MS = 2500;
const OFFLINE_AFTER_MS = 12000;
const SPECTATOR_PRUNE_MS = 20000;
const HOST_FIRST_RESPONSE_TIMEOUT_MS = 10000;
const HOST_SILENCE_RECONNECT_MS = 12000;
const HOST_SILENCE_CLOSE_MS = 40000;

export class RoomClient {
  private transport: RealtimeTransport;
  private role: RoomRole | null = null;
  private config: RoomConfig | null = null;
  private roster: Participant[] = [];
  private connection: ConnectionState = 'connecting';
  private transportKind: TransportKind;
  private transportNote: string | null = null;
  private error: string | null = null;

  private sessionStarted = false;
  private transportConnected = false;
  private disposed = false;
  private startedAt = 0;
  private lastHostMessageAt = 0;
  private timers: number[] = [];

  constructor(private opts: RoomClientOptions) {
    this.transport = createRealtimeTransport(opts.roomId, { forceLocal: opts.forceLocal });
    this.transportKind = this.transport.kind;
    if (this.transportKind === 'broadcastchannel') {
      this.transportNote = '로컬 대체 모드 · 같은 브라우저의 탭끼리만 연결됩니다';
    } else {
      this.transportNote = 'Supabase Realtime Broadcast (무료·DB 테이블 0개)';
    }
    if (opts.isHost) this.role = 'player_1';
    if (!opts.isHost && opts.resumeRole) this.role = null; // 역할은 호스트가 재확인해 준다
  }

  getState(): RoomClientState {
    return {
      roomId: this.opts.roomId,
      role: this.role,
      isHost: this.opts.isHost,
      connection: this.connection,
      transportKind: this.transportKind,
      transportNote: this.transportNote,
      config: this.config,
      roster: this.roster,
      error: this.error,
    };
  }

  private emit() {
    if (this.disposed) return;
    this.opts.onState(this.getState());
  }

  start() {
    this.startedAt = Date.now();
    this.transport.setHandlers({
      onMessage: (msg) => this.handleMessage(msg),
      onStatus: (status, detail) => this.handleTransportStatus(status, detail),
    });
    this.emit();
    this.transport.connect();
  }

  // ── transport events ───────────────────────────────────────────────────────
  private handleTransportStatus(status: TransportStatus, detail?: string) {
    if (this.disposed) return;
    if (status === 'connected') {
      const wasConnected = this.transportConnected;
      this.transportConnected = true;
      if (this.opts.isHost) {
        if (!this.sessionStarted) {
          this.startHostSession();
        } else if (wasConnected) {
          this.broadcastRoomState();
        }
        this.connection = 'connected';
        this.emit();
      } else {
        if (!this.sessionStarted) {
          this.startGuestSession();
        } else {
          // 재접속: 다시 JOIN
          this.sendJoin();
          if (this.role) {
            this.connection = 'connected';
            this.emit();
          }
        }
      }
      return;
    }
    if (status === 'error' || status === 'disconnected') {
      this.transportConnected = false;
      if (this.connection === 'connected' || this.connection === 'connecting') {
        this.connection = 'reconnecting';
      }
      this.transportNote =
        this.transportKind === 'supabase'
          ? `실시간 연결 끊김${detail ? ` (${detail})` : ''} — 자동 재연결 중…`
          : this.transportNote;
      this.emit();
    }
  }

  // ── host ───────────────────────────────────────────────────────────────────
  private startHostSession() {
    this.sessionStarted = true;
    this.role = 'player_1';
    const now = Date.now();
    this.config = {
      roomId: this.opts.roomId,
      maxPlayers: 2,
      allowSpectators: true,
      hostId: this.opts.clientId,
      mode: '1v1',
      hostNickname: this.opts.nickname,
      createdAt: now,
    };
    this.roster = [
      {
        clientId: this.opts.clientId,
        nickname: this.opts.nickname,
        role: 'player_1',
        isHost: true,
        online: true,
        lastSeen: now,
      },
    ];
    this.connection = 'connected';
    this.emit();

    // 방 상태 하트비트 (스냅샷 + 로스터) 1초마다
    this.addTimer(
      window.setInterval(() => {
        this.pruneRoster();
        this.broadcastRoomState();
      }, HOST_HEARTBEAT_MS)
    );
    this.broadcastRoomState();
  }

  private pruneRoster() {
    const now = Date.now();
    let changed = false;
    const next: Participant[] = [];
    for (const p of this.roster) {
      if (p.clientId === this.opts.clientId) {
        next.push(p);
        continue;
      }
      const silent = now - p.lastSeen;
      if (p.role === 'spectator' && silent > SPECTATOR_PRUNE_MS) {
        changed = true;
        continue;
      }
      if (p.role !== 'spectator') {
        if (p.online && silent > OFFLINE_AFTER_MS) {
          next.push({ ...p, online: false });
          changed = true;
          continue;
        }
      }
      next.push(p);
    }
    if (changed) {
      this.roster = next;
      this.emit();
    }
  }

  private broadcastRoomState() {
    if (!this.opts.isHost || !this.config) return;
    const snapshot = this.opts.getSnapshot();
    this.send({
      kind: 'ROOM_STATE',
      roomId: this.opts.roomId,
      config: this.config,
      roster: this.roster,
      snapshot,
    });
  }

  /** 호스트: 현재 스냅샷을 즉시 방송 */
  pushSnapshot(): GameSnapshot | null {
    if (!this.opts.isHost || !this.config) return null;
    const snapshot = this.opts.getSnapshot();
    this.send({
      kind: 'ROOM_STATE',
      roomId: this.opts.roomId,
      config: this.config,
      roster: this.roster,
      snapshot,
    });
    return snapshot;
  }

  private hostHandleJoin(msg: Extract<RoomWireMessage, { kind: 'JOIN' }>) {
    if (!this.config) return;
    const now = Date.now();
    const existing = this.roster.find((p) => p.clientId === msg.from);
    if (existing) {
      existing.lastSeen = now;
      if (!existing.online) {
        existing.online = true;
        this.emit();
      }
      return;
    }

    const seatTaken = this.roster.some((p) => p.role === 'player_2');
    let role: RoomRole | null = null;
    if (!seatTaken) role = 'player_2';
    else if (this.config.allowSpectators) role = 'spectator';

    if (!role) {
      this.send({
        kind: 'REJECTED',
        roomId: this.opts.roomId,
        to: msg.from,
        reason: '방 인원이 가득 찼고 관전자 입장이 허용되지 않았습니다.',
      });
      return;
    }

    const fallback = role === 'player_2' ? '도전자' : '관전자';
    const participant: Participant = {
      clientId: msg.from,
      nickname: sanitizeNickname(msg.nickname, fallback),
      role,
      isHost: false,
      online: true,
      lastSeen: now,
    };
    this.roster = [...this.roster, participant];
    this.emit();

    this.send({
      kind: 'SEAT_ASSIGNED',
      roomId: this.opts.roomId,
      to: msg.from,
      role,
      config: this.config,
      roster: this.roster,
      snapshot: this.opts.getSnapshot(),
    });
    this.broadcastRoomState();

    this.opts.onNotice(
      role === 'player_2'
        ? `👥 ${participant.nickname}님이 도전자로 입장했습니다!`
        : `👀 ${participant.nickname}님이 관전자로 입장했습니다. (관전 ${this.spectatorCount()}명)`
    );
  }

  private hostHandleLeave(from: string) {
    const target = this.roster.find((p) => p.clientId === from);
    if (!target || from === this.opts.clientId) return;
    this.roster = this.roster.filter((p) => p.clientId !== from);
    this.emit();
    this.opts.onNotice(
      target.role === 'player_2'
        ? `👋 ${target.nickname}님이 퇴장했습니다. 도전자 자리가 비었습니다.`
        : `👋 ${target.nickname} 관전자가 퇴장했습니다.`
    );
    this.broadcastRoomState();
  }

  private hostHandleIntent(from: string, intent: GameIntent) {
    const p = this.roster.find((x) => x.clientId === from);
    if (!p || p.role === 'spectator') {
      this.send({
        kind: 'NOTICE',
        roomId: this.opts.roomId,
        to: from,
        message: '👀 관전자는 대국을 조작할 수 없습니다.',
      });
      return;
    }
    this.opts.onIntent(p.role, intent);
  }

  // ── guest / spectator ──────────────────────────────────────────────────────
  private startGuestSession() {
    this.sessionStarted = true;
    this.connection = 'connecting';
    this.lastHostMessageAt = 0;
    this.emit();

    this.sendJoin();

    // 주기적 JOIN = 존재 알림(호스트 로스터 유지) + 재접속(호스트 새로고침 후 자동 복귀)
    this.addTimer(
      window.setInterval(() => {
        if (!this.role) {
          // 아직 좌석 배정 전 → 호스트 응답 대기
          this.sendJoin();
          if (Date.now() - this.startedAt > HOST_FIRST_RESPONSE_TIMEOUT_MS) {
            this.fail('방장의 응답이 없습니다. 방 코드가 맞는지, 방장이 접속 중인지 확인해 주세요.');
          }
          return;
        }
        this.sendJoin();
      }, GUEST_JOIN_INTERVAL_MS)
    );

    // 호스트 침묵 감시
    this.addTimer(
      window.setInterval(() => {
        if (!this.role) return;
        const silent = Date.now() - (this.lastHostMessageAt || this.startedAt);
        if (silent > HOST_SILENCE_CLOSE_MS) {
          this.opts.onClosed('방장과의 연결이 끊겨 방이 종료되었습니다.');
          this.dispose(false);
          return;
        }
        if (silent > HOST_SILENCE_RECONNECT_MS && this.connection !== 'reconnecting') {
          this.connection = 'reconnecting';
          this.emit();
        }
      }, 1000)
    );
  }

  private sendJoin() {
    const resumeRole = this.role || this.opts.resumeRole || null;
    this.send({
      kind: 'JOIN',
      roomId: this.opts.roomId,
      from: this.opts.clientId,
      nickname: this.opts.nickname,
      resumeRole: resumeRole === 'player_1' ? null : resumeRole,
      sentAt: Date.now(),
    });
    // 방장이 아직 없으면 첫 응답 기준 시각을 갱신하지 않는다 (startedAt 유지)
  }

  private guestHandleSeatAssigned(msg: Extract<RoomWireMessage, { kind: 'SEAT_ASSIGNED' }>) {
    if (msg.to !== this.opts.clientId) return;
    this.role = msg.role;
    this.config = msg.config;
    this.roster = msg.roster;
    this.lastHostMessageAt = Date.now();
    this.connection = 'connected';
    this.error = null;
    this.emit();
    this.opts.onSnapshot(msg.snapshot, msg.roster, msg.config);
  }

  private guestHandleRoomState(msg: Extract<RoomWireMessage, { kind: 'ROOM_STATE' }>) {
    this.lastHostMessageAt = Date.now();
    this.config = msg.config;
    this.roster = msg.roster;
    if (!this.role) {
      const me = msg.roster.find((p) => p.clientId === this.opts.clientId);
      if (me) this.role = me.role;
    }
    if (this.role) {
      this.connection = 'connected';
      this.emit();
      this.opts.onSnapshot(msg.snapshot, msg.roster, msg.config);
    } else {
      this.emit();
    }
  }

  private fail(message: string) {
    if (this.disposed) return;
    this.error = message;
    this.connection = 'error';
    this.emit();
    this.opts.onClosed(message);
    this.dispose(false);
  }

  // ── messages ───────────────────────────────────────────────────────────────
  private handleMessage(msg: RoomWireMessage) {
    if (this.disposed || !msg || typeof msg !== 'object') return;
    if (msg.roomId !== this.opts.roomId) return;

    if (this.opts.isHost) {
      switch (msg.kind) {
        case 'JOIN':
          this.hostHandleJoin(msg);
          break;
        case 'INTENT':
          this.hostHandleIntent(msg.from, msg.intent);
          break;
        case 'LEAVE':
          this.hostHandleLeave(msg.from);
          break;
        default:
          break;
      }
      return;
    }

    switch (msg.kind) {
      case 'SEAT_ASSIGNED':
        this.guestHandleSeatAssigned(msg);
        break;
      case 'ROOM_STATE':
        this.guestHandleRoomState(msg);
        break;
      case 'NOTICE':
        if (!msg.to || msg.to === this.opts.clientId) this.opts.onNotice(msg.message);
        break;
      case 'REJECTED':
        if (msg.to === this.opts.clientId) this.fail(msg.reason || '방에 입장할 수 없습니다.');
        break;
      case 'ROOM_CLOSED':
        this.opts.onClosed(msg.reason || '방장이 방을 닫았습니다.');
        this.dispose(false);
        break;
      default:
        break;
    }
  }

  private send(msg: RoomWireMessage) {
    if (this.disposed) return;
    this.transport.send(msg);
  }

  // ── public API ─────────────────────────────────────────────────────────────
  /** 게스트/관전자 → 호스트로 의도 전송. 좌석(플레이어)이 없으면 false */
  sendIntent(intent: GameIntent): boolean {
    if (this.opts.isHost) return false;
    if (this.role !== 'player_2') return false;
    this.send({
      kind: 'INTENT',
      roomId: this.opts.roomId,
      from: this.opts.clientId,
      role: this.role,
      intent,
    });
    return true;
  }

  spectatorCount(): number {
    return this.roster.filter((p) => p.role === 'spectator' && p.online).length;
  }

  /** 방 나가기 (호스트는 방을 닫고, 게스트는 퇴장 알림) */
  leave() {
    if (this.disposed) return;
    if (this.opts.isHost) {
      this.send({ kind: 'ROOM_CLOSED', roomId: this.opts.roomId, reason: '방장이 방을 닫았습니다.' });
    } else {
      this.send({ kind: 'LEAVE', roomId: this.opts.roomId, from: this.opts.clientId });
    }
    // 마지막 메시지가 채널로 빠져나갈 시간을 준 뒤 정리 (Supabase WS 전송은 비동기)
    window.setTimeout(() => this.dispose(true), this.opts.isHost ? 250 : 350);
  }

  dispose(emitClosed = false) {
    if (this.disposed) return;
    this.disposed = true;
    for (const id of this.timers) window.clearInterval(id);
    this.timers = [];
    try {
      this.transport.disconnect();
    } catch {
      // ignore
    }
    if (emitClosed) {
      this.connection = 'closed';
      this.opts.onState(this.getState());
    }
  }

  private addTimer(id: number) {
    this.timers.push(id);
  }
}
