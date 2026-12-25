// ─────────────────────────────────────────────────────────────────────────────
// 플러그형 실시간 전송 계층 (RealtimeTransport)
// ─────────────────────────────────────────────────────────────────────────────
//  1) SupabaseRealtimeTransport  : 기존 Supabase 프로젝트의 공개(publishable/anon) 키로
//     Realtime Broadcast 채널에만 접속한다. → DB 테이블 0개, 스키마 변경 0건, 기존 테이블 무접촉.
//     채널 이름은 `wolnam-room-<코드>` 로 격리되어 Marketing Auto 8 데이터와 섞이지 않는다.
//  2) BroadcastChannelTransport  : 같은 브라우저의 여러 탭에서 테스트/오프라인일 때 쓰는 로컬 대체.
//     (다른 기기끼리는 연결되지 않는다 — UI에 "로컬 대체" 배지로 정직하게 표시)
// ─────────────────────────────────────────────────────────────────────────────

import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';
import type { RoomWireMessage } from './roomTypes';

export type TransportKind = 'supabase' | 'broadcastchannel';
export type TransportStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface TransportHandlers {
  onMessage: (msg: RoomWireMessage) => void;
  onStatus: (status: TransportStatus, detail?: string) => void;
}

export interface RealtimeTransport {
  readonly kind: TransportKind;
  setHandlers(h: TransportHandlers): void;
  connect(): void;
  disconnect(): void;
  send(msg: RoomWireMessage): void;
}

const CHANNEL_EVENT = 'room';
const CHANNEL_PREFIX = 'wolnam-room-';

function readEnv(): Record<string, string | undefined> {
  try {
    return ((import.meta as unknown as { env?: Record<string, string | undefined> }).env || {}) as Record<
      string,
      string | undefined
    >;
  } catch {
    return {};
  }
}

/** 공개 클라이언트 키만 허용 (service_role/secret 키는 절대 받지 않는다) */
export function readSupabaseConfig(): { url: string; key: string } | null {
  const env = readEnv();
  const url = (env.VITE_SUPABASE_URL || '').trim();
  const key = (env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) return null;
  if (key.startsWith('sb_secret_') || /service_role/.test(key)) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

export function isSupabaseConfigured(): boolean {
  return !!readSupabaseConfig();
}

/** ?transport=local 이면 Supabase 없이 BroadcastChannel 로만 동작 (로컬 멀티탭 테스트용) */
export function resolveTransportPreference(): 'auto' | 'local' {
  if (typeof window === 'undefined') return 'auto';
  try {
    const params = new URLSearchParams(window.location.search);
    const t = (params.get('transport') || '').toLowerCase();
    if (t === 'local' || t === 'bc' || t === 'broadcastchannel') return 'local';
  } catch {
    // ignore
  }
  return 'auto';
}

class SupabaseRealtimeTransport implements RealtimeTransport {
  readonly kind = 'supabase' as const;
  private client: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private handlers: TransportHandlers | null = null;
  private closed = false;

  constructor(private roomId: string, cfg: { url: string; key: string }) {
    this.client = createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  setHandlers(h: TransportHandlers) {
    this.handlers = h;
  }

  connect() {
    this.handlers?.onStatus('connecting');
    const channel = this.client.channel(`${CHANNEL_PREFIX}${this.roomId}`, {
      config: { broadcast: { self: false, ack: false } },
    });
    this.channel = channel;

    // realtime-js 의 enum 기반 오버로드 타입은 TS 버전에 따라 까다로워 좁은 캐스팅으로 호출한다
    const ch = channel as unknown as {
      on: (type: string, filter: { event: string }, cb: (payload: { payload?: RoomWireMessage }) => void) => void;
      subscribe: (cb: (status: string, err?: unknown) => void) => void;
    };

    ch.on('broadcast', { event: CHANNEL_EVENT }, (payload) => {
      const msg = payload?.payload;
      if (msg && typeof msg === 'object' && typeof (msg as RoomWireMessage).kind === 'string') {
        this.handlers?.onMessage(msg);
      }
    });

    ch.subscribe((status: string, err?: unknown) => {
      if (this.closed) return;
      if (status === 'SUBSCRIBED') {
        this.handlers?.onStatus('connected');
      } else if (status === 'CHANNEL_ERROR') {
        const detail = (err as { message?: string } | undefined)?.message || 'channel-error';
        this.handlers?.onStatus('error', detail);
      } else if (status === 'TIMED_OUT') {
        this.handlers?.onStatus('error', 'timeout');
      } else if (status === 'CLOSED') {
        this.handlers?.onStatus('disconnected', 'closed');
      }
    });
  }

  send(msg: RoomWireMessage) {
    if (!this.channel || this.closed) return;
    try {
      const ch = this.channel as unknown as {
        send: (args: { type: string; event: string; payload: RoomWireMessage }) => unknown;
      };
      const result = ch.send({ type: 'broadcast', event: CHANNEL_EVENT, payload: msg });
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(() => {
          /* 전송 실패는 다음 하트비트에서 복구됨 */
        });
      }
    } catch {
      // ignore
    }
  }

  disconnect() {
    if (this.closed) return;
    this.closed = true;
    try {
      if (this.channel) this.client.removeChannel(this.channel);
    } catch {
      // ignore
    }
    this.channel = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (this.client as any).realtime?.disconnect?.();
    } catch {
      // ignore
    }
  }
}

class BroadcastChannelTransport implements RealtimeTransport {
  readonly kind = 'broadcastchannel' as const;
  private bc: BroadcastChannel | null = null;
  private handlers: TransportHandlers | null = null;

  constructor(private roomId: string) {}

  setHandlers(h: TransportHandlers) {
    this.handlers = h;
  }

  connect() {
    this.handlers?.onStatus('connecting');
    try {
      if (typeof BroadcastChannel === 'undefined') {
        this.handlers?.onStatus('error', 'BroadcastChannel not supported');
        return;
      }
      this.bc = new BroadcastChannel(`${CHANNEL_PREFIX}${this.roomId}`);
      this.bc.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as RoomWireMessage;
        if (msg && typeof msg === 'object' && typeof (msg as RoomWireMessage).kind === 'string') {
          this.handlers?.onMessage(msg);
        }
      };
      this.handlers?.onStatus('connected');
    } catch {
      this.handlers?.onStatus('error', 'BroadcastChannel unavailable');
    }
  }

  send(msg: RoomWireMessage) {
    try {
      this.bc?.postMessage(msg);
    } catch {
      // ignore
    }
  }

  disconnect() {
    try {
      this.bc?.close();
    } catch {
      // ignore
    }
    this.bc = null;
  }
}

/**
 * 전송 계층 생성.
 *  - 기본(auto): Supabase 공개 키가 설정돼 있으면 Supabase Realtime Broadcast, 없으면 BroadcastChannel
 *  - forceLocal 또는 ?transport=local: 항상 BroadcastChannel (같은 브라우저 탭 전용)
 */
export function createRealtimeTransport(roomId: string, opts?: { forceLocal?: boolean }): RealtimeTransport {
  const preferLocal = opts?.forceLocal || resolveTransportPreference() === 'local';
  const cfg = preferLocal ? null : readSupabaseConfig();
  if (cfg) return new SupabaseRealtimeTransport(roomId, cfg);
  return new BroadcastChannelTransport(roomId);
}
