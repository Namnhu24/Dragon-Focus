import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { FOCUS_DURATIONS, TASK_CATEGORIES } from '../data/gameData';
import {
  FocusDurationMinutes,
  GameState,
  TaskCategory,
} from '../types/game';
import { formatCountdown, getLocalDateString } from '../utils/storage';

interface FloatingFocusWidgetProps {
  state: GameState;
  remainingMs: number;
  isExpanded: boolean;
  onSetExpanded: (open: boolean) => void;
  onStartSession: (
    taskTitle: string,
    category: TaskCategory,
    durationMinutes: FocusDurationMinutes
  ) => void;
  onPauseSession: () => void;
  onResumeSession: () => void;
  onCompleteSession: () => Promise<void>;
  onCancelSession: () => void;
  onToggleAmbient: () => void;
  onChangeVolume: (vol: number) => void;
}

type StatsRange = 'day' | 'week' | 'month';

export const FloatingFocusWidget: React.FC<FloatingFocusWidgetProps> = ({
  state,
  remainingMs,
  isExpanded,
  onSetExpanded,
  onStartSession,
  onPauseSession,
  onResumeSession,
  onCompleteSession,
  onCancelSession,
  onToggleAmbient,
  onChangeVolume,
}) => {
  const [focusTitle, setFocusTitle] = useState('Phiên tập trung sâu');
  const [category, setCategory] = useState<TaskCategory>('Học tập');
  const [duration, setDuration] = useState<FocusDurationMinutes>(25);
  const [focusSubView, setFocusSubView] = useState<'timer' | 'stats'>('timer');
  const [statsRange, setStatsRange] = useState<StatsRange>('day');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [isBrowserFs, setIsBrowserFs] = useState(false);
  const experienceRef = useRef<HTMLDivElement | null>(null);

  const activeSession = state.activeSession;
  const isPaused = Boolean(activeSession?.pausedAt);
  const isTimerFinished = Boolean(activeSession && remainingMs === 0);

  useEffect(() => {
    const onFsChange = () => setIsBrowserFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleBrowserFullscreen = async () => {
    try {
      if (!document.fullscreenElement && experienceRef.current?.requestFullscreen) {
        await experienceRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const circleRadius = 108;
  const circumference = 2 * Math.PI * circleRadius;
  const progressRatio = activeSession
    ? Math.max(0, Math.min(1, 1 - remainingMs / activeSession.durationMs))
    : 0;
  const strokeDashoffset = circumference * (1 - progressRatio);

  const chartStats = useMemo(() => {
    const now = new Date();
    const buckets: { label: string; minutes: number; sessions: number }[] = [];

    if (statsRange === 'day') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = getLocalDateString(d);
        const matching = state.focusLogs.filter(
          (l) => getLocalDateString(new Date(l.completedAt)) === key
        );
        buckets.push({
          label: `${d.getDate()}/${d.getMonth() + 1}`,
          minutes: matching.reduce((s, l) => s + l.durationMinutes, 0),
          sessions: matching.length,
        });
      }
    } else if (statsRange === 'week') {
      for (let w = 3; w >= 0; w--) {
        const end = new Date(now);
        end.setHours(23, 59, 59, 999);
        end.setDate(now.getDate() - w * 7);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        start.setHours(0, 0, 0, 0);
        const matching = state.focusLogs.filter(
          (l) =>
            l.completedAt >= start.getTime() && l.completedAt <= end.getTime()
        );
        buckets.push({
          label: w === 0 ? 'Tuần này' : `${w}t trước`,
          minutes: matching.reduce((s, l) => s + l.durationMinutes, 0),
          sessions: matching.length,
        });
      }
    } else {
      for (let m = 5; m >= 0; m--) {
        const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
        const targetYear = d.getFullYear();
        const targetMonth = d.getMonth();
        const matching = state.focusLogs.filter((l) => {
          const ld = new Date(l.completedAt);
          return (
            ld.getFullYear() === targetYear && ld.getMonth() === targetMonth
          );
        });
        buckets.push({
          label: `T${targetMonth + 1}`,
          minutes: matching.reduce((s, l) => s + l.durationMinutes, 0),
          sessions: matching.length,
        });
      }
    }

    const maxMinutes = Math.max(30, ...buckets.map((b) => b.minutes));
    return {
      buckets,
      maxMinutes,
      totalRangeMinutes: buckets.reduce((s, b) => s + b.minutes, 0),
      totalRangeSessions: buckets.reduce((s, b) => s + b.sessions, 0),
    };
  }, [state.focusLogs, statsRange]);

  return (
    <>
      {/* Mini Floating Status Pill while Focus is Active & Modal Minimized */}
      {!isExpanded && activeSession && (
        <div className="fixed bottom-20 right-3 sm:right-5 z-30 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#15201A]/95 border-2 border-[#E7C77A] shadow-2xl text-[#F4F2E8]">
          <Timer className="w-4 h-4 text-[#74C0FC]" />
          <div className="leading-tight">
            <div className="text-[10px] text-[#9EB7A6] truncate max-w-[120px]">
              {activeSession.taskTitle}
            </div>
            <div className="font-mono text-sm font-bold text-[#FFE8A3] tabular-nums">
              {isTimerFinished ? 'Hoàn thành!' : formatCountdown(remainingMs)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSetExpanded(true)}
            className="px-2.5 py-1.5 rounded-lg bg-[#E7C77A] text-[#1A251F] text-xs font-bold whitespace-nowrap"
          >
            {isTimerFinished ? 'Nhận Coin' : 'Mở'}
          </button>
        </div>
      )}

      {/* Full Focus Sanctuary Modal */}
      {isExpanded && (
        <div
          ref={experienceRef}
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-gradient-to-b from-[#131C17] via-[#1B2A22] to-[#111915] text-[#F4F2E8]"
        >
          {/* Top Header */}
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-4 border-b border-[#32463A]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#E7C77A]" />
              <span className="font-pixel text-sm sm:text-base text-[#FFE8A3]">
                Focus Sanctuary (1 phút = 1 Coin)
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFocusSubView('timer')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                  focusSubView === 'timer'
                    ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                    : 'bg-[#202E27] border-[#395041] text-[#B7CBBF]'
                }`}
              >
                <Timer className="h-3.5 w-3.5" />
                Đồng hồ
              </button>
              <button
                type="button"
                onClick={() => setFocusSubView('stats')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                  focusSubView === 'stats'
                    ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                    : 'bg-[#202E27] border-[#395041] text-[#B7CBBF]'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Thống kê & Lịch sử
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleBrowserFullscreen}
                title="Toàn màn hình"
                className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#202E27] border border-[#3D5747]"
              >
                {isBrowserFs ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSetExpanded(false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#25342C] hover:bg-[#31453A] border border-[#435E4D] px-3 text-xs font-semibold"
              >
                <X className="h-4 w-4" />
                Về bản đồ
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-6">
            {focusSubView === 'timer' ? (
              <div className="flex w-full max-w-lg flex-col items-center text-center">
                {!activeSession ? (
                  <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
                    <input
                      type="text"
                      value={focusTitle}
                      onChange={(e) => setFocusTitle(e.target.value)}
                      placeholder="Mục tiêu phiên Focus..."
                      className="sm:col-span-2 px-3 py-2 rounded-lg bg-[#15201A] border border-[#3E5848] text-xs text-white"
                    />
                    <select
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as TaskCategory)
                      }
                      className="px-2.5 py-2 rounded-lg bg-[#15201A] border border-[#3E5848] text-xs text-white"
                    >
                      {TASK_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="mb-2">
                    <div className="text-xs uppercase tracking-wider text-[#9CE38D]">
                      {activeSession.category}
                    </div>
                    <h2 className="font-pixel text-lg text-[#FFE8A3] mt-1">
                      {activeSession.taskTitle}
                    </h2>
                  </div>
                )}

                {/* Progress Ring */}
                <div className="my-5 relative flex h-60 w-60 sm:h-64 sm:w-64 items-center justify-center">
                  <svg
                    className="h-full w-full -rotate-90"
                    viewBox="0 0 240 240"
                    aria-hidden="true"
                  >
                    <circle
                      cx="120"
                      cy="120"
                      r={circleRadius}
                      fill="none"
                      stroke="rgba(169, 201, 164, 0.16)"
                      strokeWidth="10"
                    />
                    <circle
                      cx="120"
                      cy="120"
                      r={circleRadius}
                      fill="none"
                      stroke={isTimerFinished ? '#E7C77A' : '#69C46B'}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={
                        activeSession ? strokeDashoffset : circumference
                      }
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-mono text-5xl font-bold tracking-tight tabular-nums text-[#F4F2E8]">
                      {activeSession
                        ? formatCountdown(remainingMs)
                        : formatCountdown(duration * 60 * 1000)}
                    </span>
                    <span className="mt-2 text-xs text-[#A8C2B0]">
                      {!activeSession
                        ? `Hoàn thành nhận +${duration} Coin`
                        : isTimerFinished
                        ? 'Đã hết giờ! Nhấn Complete để nhận Coin'
                        : isPaused
                        ? 'Đang tạm dừng'
                        : `Đang tập trung • +${activeSession.durationMinutes} Coin`}
                    </span>
                  </div>
                </div>

                {!activeSession && (
                  <div className="mb-5 flex flex-wrap justify-center gap-2">
                    {FOCUS_DURATIONS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setDuration(mins)}
                        className={`rounded-lg px-3.5 py-2 text-xs font-bold tabular-nums border ${
                          duration === mins
                            ? 'bg-[#E7C77A] border-[#FFF3B0] text-[#1A251F]'
                            : 'bg-[#202E27] border-[#395041] text-[#D7E9D2]'
                        }`}
                      >
                        {mins}p
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-3">
                  {!activeSession ? (
                    <button
                      type="button"
                      onClick={() =>
                        onStartSession(
                          focusTitle.trim() || `Tập trung ${duration} phút`,
                          category,
                          duration
                        )
                      }
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#E7C77A] hover:bg-[#F5D98E] px-7 py-2.5 text-sm font-bold text-[#1A251F]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Bắt đầu Focus ({duration}p)
                    </button>
                  ) : (
                    <>
                      {!isTimerFinished &&
                        (isPaused ? (
                          <button
                            type="button"
                            onClick={onResumeSession}
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#69C46B] px-5 py-2 text-sm font-bold text-[#131C17]"
                          >
                            <Play className="h-4 w-4 fill-current" />
                            Tiếp tục
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onPauseSession}
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#273930] border border-[#456351] px-5 py-2 text-sm font-bold text-white"
                          >
                            <Pause className="h-4 w-4" />
                            Tạm dừng
                          </button>
                        ))}

                      <button
                        type="button"
                        disabled={!isTimerFinished || claiming}
                        onClick={async () => {
                          setClaiming(true);
                          await onCompleteSession();
                          setClaiming(false);
                        }}
                        className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2 text-sm font-bold ${
                          isTimerFinished
                            ? 'bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F]'
                            : 'bg-[#223029] text-[#6E8677] cursor-not-allowed'
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {claiming
                          ? 'Đang xác nhận...'
                          : `Complete (+${activeSession.durationMinutes} Coin)`}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowCancelConfirm(true)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#422323] border border-[#7A3F3F] px-4 py-2 text-sm font-semibold text-[#FFC9C9]"
                      >
                        <XCircle className="h-4 w-4" />
                        Hủy
                      </button>
                    </>
                  )}
                </div>

                {/* Ambient Sound Control */}
                <div className="mt-7 flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-[#385041] bg-[#18231D] px-4 py-3">
                  <button
                    type="button"
                    onClick={onToggleAmbient}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      state.soundSettings.ambientEnabled
                        ? 'bg-[#355540] text-[#FFE8A3]'
                        : 'bg-[#223029] text-[#B7CBBF]'
                    }`}
                  >
                    {state.soundSettings.ambientEnabled ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                    {state.soundSettings.ambientEnabled
                      ? 'Âm thanh tự nhiên: BẬT'
                      : 'Âm thanh tự nhiên: TẮT'}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={state.soundSettings.volume}
                    onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
                    aria-label="Âm lượng"
                    className="w-28 accent-[#E7C77A]"
                  />
                </div>
              </div>
            ) : (
              <div className="grid w-full grid-cols-1 gap-5 md:grid-cols-12">
                <div className="md:col-span-7 rounded-xl border-2 border-[#395041] bg-[#1D2922] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-pixel text-sm text-[#FFE8A3]">
                        Biểu Đồ Tập Trung
                      </h3>
                      <p className="text-xs text-[#9EB7A6] tabular-nums">
                        {chartStats.totalRangeMinutes} phút •{' '}
                        {chartStats.totalRangeSessions} phiên
                      </p>
                    </div>
                    <div className="flex gap-1 bg-[#131C17] p-1 rounded-lg">
                      {(
                        [
                          ['day', 'Ngày'],
                          ['week', 'Tuần'],
                          ['month', 'Tháng'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setStatsRange(k)}
                          className={`px-2.5 py-1 rounded text-xs font-semibold ${
                            statsRange === k
                              ? 'bg-[#355540] text-[#FFE8A3]'
                              : 'text-[#9EB7A6]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 flex h-40 items-end justify-between gap-2 border-b border-[#385041] pb-2">
                    {chartStats.buckets.map((b) => {
                      const pct = Math.max(
                        b.minutes > 0 ? 10 : 4,
                        Math.round((b.minutes / chartStats.maxMinutes) * 100)
                      );
                      return (
                        <div
                          key={b.label}
                          className="flex flex-1 flex-col items-center justify-end gap-1 h-full"
                        >
                          <span className="font-mono text-[11px] tabular-nums text-[#FFE8A3]">
                            {b.minutes > 0 ? `${b.minutes}p` : ''}
                          </span>
                          <div className="flex w-full max-w-[34px] flex-1 items-end">
                            <div
                              className="w-full rounded-t"
                              style={{
                                height: `${pct}%`,
                                backgroundColor:
                                  b.minutes > 0 ? '#69C46B' : '#26362D',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex justify-between gap-2">
                    {chartStats.buckets.map((b) => (
                      <span
                        key={b.label}
                        className="flex-1 text-center text-[11px] text-[#9EB7A6] truncate"
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-5 rounded-xl border-2 border-[#395041] bg-[#1D2922] p-5">
                  <h3 className="font-pixel text-sm text-[#FFE8A3]">
                    Lịch Sử Focus ({state.focusLogs.length})
                  </h3>
                  {state.focusLogs.length === 0 ? (
                    <p className="mt-3 text-xs text-[#9EB7A6]">
                      Chưa có phiên hoàn thành nào.
                    </p>
                  ) : (
                    <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                      {state.focusLogs.map((log) => (
                        <li
                          key={log.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#141E18] border border-[#2F4236] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#F4F2E8]">
                              {log.taskTitle}
                            </div>
                            <div className="text-[10px] text-[#8FA897]">
                              {log.source === 'legacy'
                                ? 'Legacy Import'
                                : log.category}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[#FFE8A3] tabular-nums">
                            +{log.coinsEarned}c • {log.durationMinutes}p
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>

          {showCancelConfirm && (
            <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-sm rounded-xl border-2 border-[#E7C77A] bg-[#18231D] p-5 text-[#F4F2E8]">
                <h3 className="font-pixel text-base text-[#FFE8A3]">
                  Hủy phiên Focus?
                </h3>
                <p className="mt-2 text-xs text-[#C6D9CC] leading-relaxed">
                  Hủy giữa chừng sẽ nhận <strong>0 Coin</strong> và không tính phút Focus. Bạn chắc chắn muốn hủy?
                </p>
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCancelConfirm(false)}
                    className="rounded-lg border border-[#456351] bg-[#25342C] px-3.5 py-2 text-xs font-semibold"
                  >
                    Tiếp tục Focus
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCancelConfirm(false);
                      onCancelSession();
                    }}
                    className="rounded-lg bg-[#A63A46] px-3.5 py-2 text-xs font-bold text-white"
                  >
                    Xác nhận hủy (0 Coin)
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
