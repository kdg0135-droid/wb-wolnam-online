import React, { useEffect, useState } from 'react';
import {
  Globe,
  Copy,
  Check,
  LogOut,
  Link2,
  Wifi,
  WifiOff,
  Eye,
  Crown,
  Swords,
  X,
  UserPlus,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { OnlineSessionState } from '../multiplayer/useOnlineRoom';
import { roleLabel } from '../multiplayer/roomTypes';

interface OnlineRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: OnlineSessionState;
  onCreateRoom: (nickname: string) => void;
  onJoinRoom: (code: string, nickname: string) => void;
  onLeaveRoom: () => void;
  onDismissError: () => void;
  defaultNickname: string;
  initialCode?: string | null;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy copy
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const OnlineRoomModal: React.FC<OnlineRoomModalProps> = ({
  isOpen,
  onClose,
  session,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onDismissError,
  defaultNickname,
  initialCode,
}) => {
  const [nickname, setNickname] = useState<string>(defaultNickname || '');
  const [code, setCode] = useState<string>(initialCode || '');
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (defaultNickname) setNickname(defaultNickname);
  }, [defaultNickname]);

  useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  useEffect(() => {
    if (copied === null) return;
    const t = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    setConfirmLeave(false);
  }, [session.roomId]);

  if (!isOpen) return null;

  const inRoom = !!session.roomId;
  const conn = session.connection;
  const isConnected = conn === 'connected';
  const isConnecting = conn === 'connecting' || conn === 'reconnecting';
  const isSpectator = session.role === 'spectator';
  const isHostRole = session.role === 'player_1';
  const isGuestRole = session.role === 'player_2';
  const spectatorCount = session.spectatorCount;
  const me = session.roster.find((p) => p.nickname === session.nickname && p.role === session.role);

  const handleCreate = () => {
    onDismissError();
    onCreateRoom(nickname.trim() || '방장');
  };

  const handleJoin = () => {
    onDismissError();
    onJoinRoom(code.trim(), nickname.trim() || '도전자');
  };

  const handleCopyLink = async () => {
    if (!session.inviteLink) return;
    const ok = await copyText(session.inviteLink);
    if (ok) setCopied('link');
  };

  const handleCopyCode = async () => {
    if (!session.roomId) return;
    const ok = await copyText(session.roomId);
    if (ok) setCopied('code');
  };

  const handleLeaveClick = () => {
    if (session.isHost && !confirmLeave) {
      setConfirmLeave(true);
      return;
    }
    onLeaveRoom();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="온라인 1:1 초대방"
      data-testid="online-modal"
    >
      <div className="w-full max-w-md rounded-2xl border border-neutral-700 bg-neutral-900 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-3.5 border-b border-neutral-800 bg-neutral-950">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-black text-neutral-100 truncate">🌐 온라인 1:1 초대방</h2>
            {inRoom && (
              <span
                className={`inline-flex items-center gap-1 h-5 px-1.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${
                  isConnected
                    ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                    : isConnecting
                    ? 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                    : 'bg-rose-950/70 text-rose-300 border-rose-500/40'
                }`}
                data-testid="online-conn-badge"
              >
                {isConnected ? (
                  <Wifi className="w-3 h-3" />
                ) : isConnecting ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <WifiOff className="w-3 h-3" />
                )}
                {isConnected ? '실시간 연결됨' : isConnecting ? '연결 중…' : conn === 'closed' ? '종료됨' : '오류'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="온라인 방 창 닫기"
            data-testid="online-close-btn"
            className="text-neutral-400 hover:text-white p-1.5 -mr-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3.5 text-xs text-neutral-300 max-h-[80vh] overflow-y-auto">
          {session.error && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-[11px] text-rose-100 font-semibold leading-snug flex items-start gap-2">
              <span className="shrink-0">⚠️</span>
              <span className="flex-1">{session.error}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="shrink-0 text-rose-300 hover:text-white cursor-pointer"
                aria-label="오류 닫기"
              >
                ✕
              </button>
            </div>
          )}

          {inRoom ? (
            <>
              {/* Room code + invite link */}
              <div className="rounded-xl border border-amber-500/40 bg-neutral-950 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] text-neutral-500 font-bold tracking-wide">방 코드</div>
                    <div
                      className="font-mono font-black text-2xl sm:text-[26px] tracking-[0.22em] text-amber-300 leading-tight"
                      data-testid="online-room-code"
                    >
                      {session.roomId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="shrink-0 h-9 px-2.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[11px] font-bold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
                    title="방 코드 복사"
                  >
                    {copied === 'code' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied === 'code' ? '복사됨!' : '코드'}
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] text-neutral-500 font-bold tracking-wide flex items-center gap-1">
                    <Link2 className="w-3 h-3" /> 초대 링크 (이 링크를 보내면 1:1 대전, 자리가 차면 관전자로 입장)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={session.inviteLink || ''}
                      data-testid="online-invite-link"
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 min-w-0 h-9 px-2 rounded-lg bg-neutral-900 border border-neutral-700 text-[11px] font-mono text-sky-200 focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      data-testid="online-copy-link"
                      className={`shrink-0 h-9 px-3 rounded-lg font-black text-[11px] flex items-center gap-1.5 border transition-colors cursor-pointer ${
                        copied === 'link'
                          ? 'bg-emerald-600 text-white border-emerald-400'
                          : 'bg-sky-600 hover:bg-sky-500 active:bg-sky-700 text-white border-sky-400'
                      }`}
                    >
                      {copied === 'link' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copied === 'link' ? '복사됨!' : '링크 복사'}
                    </button>
                  </div>
                </div>
              </div>

              {/* My role */}
              <div
                className={`rounded-xl border px-3 py-2.5 flex items-start gap-2.5 ${
                  isSpectator
                    ? 'border-violet-500/40 bg-violet-950/30'
                    : isHostRole
                    ? 'border-amber-500/40 bg-amber-950/25'
                    : 'border-sky-500/40 bg-sky-950/30'
                }`}
                data-testid="online-role-panel"
              >
                <span className="shrink-0 mt-0.5">
                  {isSpectator ? (
                    <Eye className="w-4 h-4 text-violet-300" />
                  ) : isHostRole ? (
                    <Crown className="w-4 h-4 text-amber-300" />
                  ) : (
                    <Swords className="w-4 h-4 text-sky-300" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-black text-[12px] text-neutral-100 flex items-center gap-1.5" data-testid="online-role-badge">
                    내 역할: {roleLabel(session.role)}
                    <span className="text-[10px] font-bold text-neutral-400">
                      {session.nickname ? `(${session.nickname})` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-300 leading-snug mt-1">
                    {isSpectator
                      ? '👀 2자리가 모두 차서 관전자로 입장했습니다. 실시간으로 두 선수의 대국을 볼 수 있고, 조작은 잠깁니다.'
                      : isHostRole
                      ? isConnected
                        ? '👑 당신이 방장입니다. 보드·함정을 준비하고 [게임 시작] → [천원 떼기]로 대국을 시작하세요. 모든 진행은 내 화면이 기준입니다.'
                        : '실시간 채널에 연결하는 중입니다…'
                      : isConnected
                      ? '⚔️ 도전자(player_2)로 입장했습니다. 방장이 [게임 시작]을 누르면 바로 대국이 시작됩니다. 내 차례에만 조작이 열립니다.'
                      : '방장에게 자리를 배정받는 중입니다…'}
                  </p>
                </div>
              </div>

              {/* Participants */}
              <div className="rounded-xl border border-neutral-800 bg-neutral-950 p-3 space-y-2">
                <div className="flex items-center justify-between text-[10px] text-neutral-500 font-bold">
                  <span className="flex items-center gap-1">
                    <Users className="w-3 h-3" /> 참가자 {session.roster.length}명 · 관전 {spectatorCount}명
                  </span>
                  <span className="font-mono">최대 {session.config?.maxPlayers ?? 2}인</span>
                </div>
                <ul className="space-y-1.5" data-testid="online-roster">
                  {session.roster.map((p) => (
                    <li
                      key={p.clientId}
                      className="flex items-center justify-between gap-2 rounded-lg bg-neutral-900/80 border border-neutral-800 px-2.5 py-1.5"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${p.online ? 'bg-emerald-400' : 'bg-neutral-600'}`}
                        />
                        <span className="font-bold text-[12px] text-neutral-100 truncate">{p.nickname}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full border font-bold shrink-0 ${
                            p.role === 'player_1'
                              ? 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                              : p.role === 'player_2'
                              ? 'bg-sky-950/70 text-sky-300 border-sky-500/40'
                              : 'bg-violet-950/70 text-violet-300 border-violet-500/40'
                          }`}
                        >
                          {roleLabel(p.role)}
                        </span>
                      </span>
                      <span className="text-[10px] text-neutral-500 font-semibold shrink-0">
                        {!p.online ? '연결 끊김' : p.isHost ? '호스트' : ''}
                      </span>
                    </li>
                  ))}
                  {session.roster.length === 0 && (
                    <li className="text-[11px] text-neutral-500 text-center py-1">참가자 정보를 불러오는 중…</li>
                  )}
                </ul>
                {isHostRole && !isGuestRole && session.roster.every((p) => p.role !== 'player_2') && (
                  <div className="text-[11px] text-amber-300/90 font-semibold flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5" /> 도전자 자리(2번째 좌석)가 비어 있어요. 초대 링크를 보내세요!
                  </div>
                )}
              </div>

              {/* Transport info */}
              <div className="text-[10px] text-neutral-500 leading-snug flex items-start gap-1.5">
                {session.transportKind === 'supabase' ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                )}
                <span>
                  연결 방식: {session.transportNote || '—'}
                  {session.transportKind === 'broadcastchannel' && (
                    <span className="block text-amber-400/90 font-semibold">
                      ※ 지금은 로컬 대체 모드입니다. 다른 기기(폰↔PC)와는 연결되지 않고, 같은 브라우저의 탭끼리만 동기화됩니다.
                    </span>
                  )}
                </span>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  data-testid="online-back-to-game"
                  className="flex-1 h-10 rounded-xl bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-neutral-950 font-black text-xs cursor-pointer"
                >
                  게임으로 돌아가기
                </button>
                <button
                  type="button"
                  onClick={handleLeaveClick}
                  data-testid="online-leave-btn"
                  className={`h-10 px-3 rounded-xl border font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    confirmLeave
                      ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                      : 'bg-neutral-950 hover:bg-rose-950 border-rose-500/50 text-rose-300'
                  }`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {session.isHost
                    ? confirmLeave
                      ? '한 번 더 누르면 방 닫힘'
                      : '방 닫고 나가기'
                    : '나가기'}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Create / Join */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-neutral-200" htmlFor="online-nickname">
                  닉네임 <span className="text-neutral-500 font-normal">(회원가입·로그인 없이 닉네임만으로 참여)</span>
                </label>
                <input
                  id="online-nickname"
                  type="text"
                  value={nickname}
                  maxLength={12}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="예: 방장 / 도전자 (기본값 자동)"
                  data-testid="online-nickname"
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-neutral-100 text-sm font-semibold focus:outline-hidden focus:border-amber-500"
                />
              </div>

              <button
                type="button"
                onClick={handleCreate}
                data-testid="online-create-btn"
                className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-neutral-950 font-black text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-amber-500/20"
              >
                <Globe className="w-4 h-4" /> 방 만들기 (초대 링크 생성)
              </button>

              <div className="flex items-center gap-2 text-[10px] text-neutral-500 font-bold">
                <span className="flex-1 h-px bg-neutral-800" />
                또는 초대받은 방 코드로 입장
                <span className="flex-1 h-px bg-neutral-800" />
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={code}
                  maxLength={6}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleJoin();
                  }}
                  placeholder="6자리 방 코드 (예: ABC234)"
                  data-testid="online-join-code"
                  className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-amber-300 font-mono font-black text-base tracking-[0.2em] placeholder:tracking-normal placeholder:font-normal placeholder:text-xs placeholder:text-neutral-600 focus:outline-hidden focus:border-sky-500 uppercase"
                />
                <button
                  type="button"
                  onClick={handleJoin}
                  data-testid="online-join-btn"
                  disabled={code.trim().length !== 6}
                  className="shrink-0 h-11 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 active:bg-sky-700 disabled:opacity-35 disabled:pointer-events-none text-white font-black text-sm cursor-pointer"
                >
                  입장
                </button>
              </div>

              <ul className="rounded-xl border border-neutral-800 bg-neutral-950 p-3 space-y-1.5 text-[11px] text-neutral-400 leading-snug">
                <li>• 방을 만들면 6자리 코드와 <b className="text-sky-300">초대 링크</b>가 생겨요. 링크를 보내면 그 사람이 도전자로 바로 들어옵니다.</li>
                <li>• 이미 2자리가 차 있으면 <b className="text-violet-300">관전자 모드</b>로 자동 입장해 실시간으로 대국을 볼 수 있어요.</li>
                <li>• 방장 화면이 대국 기준이며, 점수·타이머·고/스톱·알떼기가 실시간으로 함께 동기화됩니다.</li>
              </ul>

              <div className="text-[10px] text-neutral-500 leading-snug flex items-start gap-1.5">
                {session.transportKind === 'supabase' ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                )}
                <span>
                  연결 방식: {session.transportNote || '—'}
                  {session.transportKind === 'broadcastchannel' && (
                    <span className="block text-amber-400/90 font-semibold">
                      ※ 지금은 로컬 대체 모드입니다. 같은 브라우저의 탭끼리만 연결됩니다.
                    </span>
                  )}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default OnlineRoomModal;
