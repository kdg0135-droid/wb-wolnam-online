import React from 'react';
import { GameSettings } from '../types/game';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: GameSettings;
  onSaveSettings: (newSettings: GameSettings) => void;
  onOpenTest?: () => void;
  /** 🌐 온라인 1:1 초대방 열기 */
  onOpenOnline?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  onOpenTest,
  onOpenOnline,
}) => {
  const [localSettings, setLocalSettings] = React.useState<GameSettings>(settings);

  React.useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in">
      <div className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-md max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-neutral-800 bg-neutral-950 shrink-0">
          <h2 className="text-base font-bold text-neutral-100">
            게임 규칙 및 시간 설정
          </h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-white text-lg p-1" aria-label="설정 닫기">
            ✕
          </button>
        </div>

        {/* Form Body */}
        <div className="p-4 sm:p-6 space-y-4 text-xs text-neutral-300 overflow-y-auto flex-1">
          {onOpenOnline && (
            <div className="rounded-xl border border-sky-500/40 bg-sky-950/30 p-3 flex items-center justify-between gap-2">
              <div className="text-[11px] text-sky-100 font-bold leading-snug">
                🌐 온라인 1:1 초대방
                <span className="block text-[10px] text-neutral-400 font-normal mt-0.5">
                  초대 링크로 친구와 실시간 대전 · 3번째 입장부터는 자동 관전자
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenOnline}
                className="shrink-0 h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold"
              >
                초대방 열기
              </button>
            </div>
          )}

          <div>
            <label className="block font-medium mb-1 text-neutral-200">
              공격 제한시간 / 점수 제시 시간 (기본 20초, 최대 1분)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-neutral-950 p-1 rounded-lg border border-neutral-700">
                <button
                  type="button"
                  onClick={() =>
                    setLocalSettings({
                      ...localSettings,
                      bidTimeLimit: Math.max(5, localSettings.bidTimeLimit - 5),
                    })
                  }
                  disabled={localSettings.bidTimeLimit <= 5}
                  className="w-7 h-7 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-white font-bold flex items-center justify-center text-sm"
                >
                  −
                </button>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={localSettings.bidTimeLimit}
                  onChange={(e) => {
                    const val = Math.max(5, Math.min(60, Number(e.target.value) || 5));
                    setLocalSettings({ ...localSettings, bidTimeLimit: val });
                  }}
                  className="w-16 text-center py-1 bg-transparent text-amber-300 font-mono font-bold text-sm focus:outline-hidden"
                />
                <button
                  type="button"
                  onClick={() =>
                    setLocalSettings({
                      ...localSettings,
                      bidTimeLimit: Math.min(60, localSettings.bidTimeLimit + 5),
                    })
                  }
                  disabled={localSettings.bidTimeLimit >= 60}
                  className="w-7 h-7 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-white font-bold flex items-center justify-center text-sm"
                >
                  +
                </button>
              </div>
              <span className="text-neutral-400 font-medium">초</span>

              {/* Quick Preset Tabs */}
              <div className="flex items-center gap-1">
                {[10, 15, 20, 30, 45, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setLocalSettings({ ...localSettings, bidTimeLimit: sec })}
                    className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                      localSettings.bidTimeLimit === sec
                        ? 'bg-amber-500 text-neutral-950 font-bold'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                    }`}
                  >
                    {sec === 60 ? '1분' : `${sec}초`}
                  </button>
                ))}
              </div>
            </div>
            {localSettings.bidTimeLimit >= 60 && (
              <p className="mt-1 text-[11px] text-rose-400 font-medium">
                * 최대 1분(60초) 제한이 적용되었습니다.
              </p>
            )}
          </div>

          <div>
            <label className="block font-medium mb-1 text-neutral-200">
              첫 번째 알떼기 착수 제한시간 (-5초 기본)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={2}
                max={30}
                value={localSettings.firstRemovalLimit}
                onChange={(e) =>
                  setLocalSettings({ ...localSettings, firstRemovalLimit: Number(e.target.value) })
                }
                className="w-24 px-3 py-1.5 rounded bg-neutral-950 border border-neutral-700 text-neutral-100 font-mono text-sm"
              />
              <span className="text-neutral-400">초</span>
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1 text-neutral-200">
              개별 알떼기마다 제한시간 (-5초 기본)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={2}
                max={30}
                value={localSettings.perStoneLimit}
                onChange={(e) =>
                  setLocalSettings({ ...localSettings, perStoneLimit: Number(e.target.value) })
                }
                className="w-24 px-3 py-1.5 rounded bg-neutral-950 border border-neutral-700 text-neutral-100 font-mono text-sm"
              />
              <span className="text-neutral-400">초</span>
            </div>
          </div>

          {/* 후공자 고 앤 스톱 결정 제한시간 설정 (기본 10초) */}
          <div className="p-3 bg-neutral-950/80 rounded-xl border border-amber-500/30">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-bold text-amber-300">
                선공 점수 제시 후 후공자 고/스톱 결정 제한시간
              </label>
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
                기본 10초
              </span>
            </div>
            <p className="text-[11px] text-neutral-400 mb-2">
              선공자가 점수를 제시하면 화면에 점수가 뜨고, 후공자가 고/스톱을 결정하는 시간입니다. 미결정 시 자동으로 게임이 진행됩니다.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-neutral-900 p-1 rounded-lg border border-neutral-700">
                <button
                  type="button"
                  onClick={() =>
                    setLocalSettings({
                      ...localSettings,
                      goStopDecisionLimit: Math.max(3, (localSettings.goStopDecisionLimit || 10) - 1),
                    })
                  }
                  disabled={(localSettings.goStopDecisionLimit || 10) <= 3}
                  className="w-7 h-7 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-white font-bold flex items-center justify-center text-sm"
                >
                  −
                </button>
                <input
                  type="number"
                  min={3}
                  max={60}
                  value={localSettings.goStopDecisionLimit || 10}
                  onChange={(e) => {
                    const val = Math.max(3, Math.min(60, Number(e.target.value) || 10));
                    setLocalSettings({ ...localSettings, goStopDecisionLimit: val });
                  }}
                  className="w-16 text-center py-1 bg-transparent text-amber-300 font-mono font-bold text-sm focus:outline-hidden"
                />
                <button
                  type="button"
                  onClick={() =>
                    setLocalSettings({
                      ...localSettings,
                      goStopDecisionLimit: Math.min(60, (localSettings.goStopDecisionLimit || 10) + 1),
                    })
                  }
                  disabled={(localSettings.goStopDecisionLimit || 10) >= 60}
                  className="w-7 h-7 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-white font-bold flex items-center justify-center text-sm"
                >
                  +
                </button>
              </div>
              <span className="text-neutral-400 font-medium">초</span>

              {/* Quick Preset Buttons */}
              <div className="flex items-center gap-1">
                {[5, 10, 15, 20].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setLocalSettings({ ...localSettings, goStopDecisionLimit: sec })}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                      (localSettings.goStopDecisionLimit || 10) === sec
                        ? 'bg-amber-500 text-neutral-950 font-bold'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                    }`}
                  >
                    {sec}초
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-neutral-800">
            <label className="flex items-center gap-2 cursor-pointer mb-2">
              <input
                type="checkbox"
                checked={localSettings.enableTimeBonus}
                onChange={(e) =>
                  setLocalSettings({ ...localSettings, enableTimeBonus: e.target.checked })
                }
                className="rounded border-neutral-700 bg-neutral-950 text-amber-500 focus:ring-0"
              />
              <span className="font-medium text-neutral-200">
                시간 단축 보너스 적용 (남은 초당 가산)
              </span>
            </label>
            {localSettings.enableTimeBonus && (
              <div className="flex items-center gap-2 ml-6">
                <span className="text-neutral-400">1초당</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={localSettings.timeBonusPerSec}
                  onChange={(e) =>
                    setLocalSettings({ ...localSettings, timeBonusPerSec: Number(e.target.value) })
                  }
                  className="w-16 px-2 py-1 rounded bg-neutral-950 border border-neutral-700 text-neutral-100 font-mono text-sm"
                />
                <span className="text-neutral-400">점 가산</span>
              </div>
            )}
          </div>

          {/* AI Settings Section */}
          <div className="pt-3 border-t border-neutral-800 space-y-2">
            <span className="block font-bold text-indigo-400 text-xs">
              🤖 인공지능 (AI) 대전 설정
            </span>
            <div>
              <label className="block font-medium mb-1 text-neutral-300 text-[11px]">
                AI 연산 난이도
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'easy', label: '🟢 초급 (입문)', desc: '최고점의 60~75%' },
                  { id: 'medium', label: '🟡 중급 (도전)', desc: '최고점의 80~90%' },
                  { id: 'master', label: '🔴 마스터 (알파알)', desc: '100% 최적점수' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setLocalSettings({
                        ...localSettings,
                        aiDifficulty: item.id as 'easy' | 'medium' | 'master',
                      })
                    }
                    className={`p-2 rounded-lg border text-left flex flex-col gap-0.5 transition-colors ${
                      (localSettings.aiDifficulty || 'master') === item.id
                        ? 'bg-indigo-950/80 border-indigo-500 text-indigo-200'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:bg-neutral-800'
                    }`}
                  >
                    <span className="font-bold text-[11px]">{item.label}</span>
                    <span className="text-[9px] text-neutral-500">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={localSettings.aiAutoStop ?? true}
                onChange={(e) =>
                  setLocalSettings({ ...localSettings, aiAutoStop: e.target.checked })
                }
                className="rounded border-neutral-700 bg-neutral-950 text-indigo-500 focus:ring-0"
              />
              <span className="font-medium text-neutral-200 text-[11px]">
                AI 역공(스톱) 도전 기능 허용 (플레이어가 낮게 제시 시 스톱 발동)
              </span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 border-t border-neutral-800 bg-neutral-950 shrink-0 flex-wrap">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                const defaults: GameSettings = {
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
                setLocalSettings(defaults);
              }}
              className="text-neutral-400 hover:text-neutral-200 text-xs"
            >
              기본값 복원
            </button>
            {onOpenTest && (
              <button
                onClick={onOpenTest}
                className="text-sky-400 hover:text-sky-300 text-xs font-semibold underline underline-offset-2"
                title="게임 엔진 15종 자동 검증 테스트를 실행합니다"
              >
                엔진 검증 테스트 (15종)
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-medium"
            >
              취소
            </button>
            <button
              onClick={() => {
                onSaveSettings(localSettings);
                onClose();
              }}
              className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-bold"
            >
              저장
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
