import React, { useMemo, useState } from 'react';
import { GameState } from '../types/game';
import { ensureTodayTaskDailyReward, getLocalDateString } from '../utils/storage';
import {
  Calendar,
  CheckCircle2,
  Coins,
  Filter,
  ListChecks,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

interface TasksPanelProps {
  state: GameState;
  onClose: () => void;
  onCreateTask: (
    title: string,
    description: string,
    scheduledDate: string
  ) => Promise<void>;
  onCompleteTask: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export const TasksPanel: React.FC<TasksPanelProps> = ({
  state,
  onClose,
  onCreateTask,
  onCompleteTask,
  onDeleteTask,
}) => {
  const todayStr = getLocalDateString();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledDate, setScheduledDate] = useState(todayStr);

  const [filterDate, setFilterDate] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'completed'>('all');
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const dailyReward = ensureTodayTaskDailyReward(state.taskDailyReward, todayStr);

  const filteredTasks = useMemo(() => {
    return state.tasks.filter((t) => {
      if (filterDate && t.scheduledDate !== filterDate) return false;
      if (filterStatus !== 'all' && t.status !== filterStatus) return false;
      return true;
    });
  }, [state.tasks, filterDate, filterStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onCreateTask(title, description, scheduledDate);
    setTitle('');
    setDescription('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#1A251F] border-2 border-[#4B6855] rounded-xl shadow-2xl overflow-hidden text-[#F4F2E8]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#131C17] border-b-2 border-[#395041]">
          <div className="flex items-center gap-2.5">
            <ListChecks className="w-5 h-5 text-[#E7C77A]" />
            <div>
              <h2 className="font-pixel text-base text-[#F4F2E8]">
                Quản Lý Task Cá Nhân
              </h2>
              <p className="text-xs text-[#9EB7A6]">
                Hoàn thành task để nhận +1 Coin (tối đa 5 task được thưởng Coin/ngày)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-[#25342C] hover:bg-[#31453A] border border-[#435E4D]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Daily 0/5 Reward Progress Meter */}
        <div className="px-4 py-3 bg-[#17211C] border-b border-[#32463A] flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[220px]">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#C6D9CC] font-semibold">
                Tiến độ nhận Coin từ Task hôm nay ({todayStr})
              </span>
              <span className="font-mono font-bold text-[#FFE8A3] tabular-nums">
                {dailyReward.rewardedCount} / 5 task (+{dailyReward.coinsEarned} Coin)
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[0, 1, 2, 3, 4].map((slot) => (
                <div
                  key={slot}
                  className={`h-2.5 rounded ${
                    slot < dailyReward.rewardedCount
                      ? 'bg-[#E7C77A]'
                      : 'bg-[#111814] border border-[#2F4236]'
                  }`}
                />
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#213027] border border-[#3E5848] text-xs font-mono text-[#FFE8A3]">
            <Coins className="w-4 h-4 text-[#FFD43B]" />
            {dailyReward.rewardedCount >= 5
              ? 'Đã đủ 5/5 thưởng hôm nay'
              : `Còn ${5 - dailyReward.rewardedCount} lượt +1 Coin`}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Create Task Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 bg-[#202E27] border-2 border-[#395041] rounded-xl p-4 space-y-3 h-fit"
          >
            <h3 className="font-pixel text-sm text-[#FFE8A3]">Tạo Task Mới</h3>
            <div>
              <label className="block text-[11px] text-[#9EB7A6] mb-1">
                Tên công việc *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Hoàn thành bài tập thuật toán"
                className="w-full px-3 py-2 rounded-lg bg-[#131C17] border border-[#3E5848] text-xs text-white placeholder:text-[#6C8476] focus:border-[#E7C77A] outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#9EB7A6] mb-1">
                Mô tả ngắn
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ghi chú chi tiết hoặc mục tiêu cần đạt..."
                className="w-full px-3 py-2 rounded-lg bg-[#131C17] border border-[#3E5848] text-xs text-white placeholder:text-[#6C8476] focus:border-[#E7C77A] outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#9EB7A6] mb-1">
                Ngày thực hiện
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#131C17] border border-[#3E5848] text-xs text-white focus:border-[#E7C77A] outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F] font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Thêm vào danh sách
            </button>
          </form>

          {/* Tasks List + Filters */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#17211C] border border-[#344A3C] rounded-xl p-2.5">
              <div className="flex items-center gap-1.5 text-xs text-[#9EB7A6]">
                <Filter className="w-3.5 h-3.5" />
                <span>Lọc:</span>
                {(['all', 'pending', 'completed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilterStatus(st)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                      filterStatus === st
                        ? 'bg-[#355540] text-[#FFE8A3]'
                        : 'bg-[#212F28] text-[#B7CBBF]'
                    }`}
                  >
                    {st === 'all'
                      ? 'Tất cả'
                      : st === 'pending'
                      ? 'Chưa xong'
                      : 'Hoàn thành'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#9EB7A6]" />
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  aria-label="Lọc theo ngày"
                  className="px-2 py-1 rounded bg-[#131C17] border border-[#395041] text-[11px] text-white"
                />
                {filterDate && (
                  <button
                    type="button"
                    onClick={() => setFilterDate('')}
                    className="text-[11px] text-[#FFE8A3] underline"
                  >
                    Xóa ngày
                  </button>
                )}
              </div>
            </div>

            {filteredTasks.length === 0 ? (
              <div className="p-8 text-center bg-[#202E27] border border-[#344A3C] rounded-xl text-xs text-[#9EB7A6]">
                Không có task nào phù hợp bộ lọc hiện tại.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTasks.map((task) => {
                  const isDone = task.status === 'completed';
                  return (
                    <div
                      key={task.id}
                      className={`p-3.5 rounded-xl border-2 flex items-start justify-between gap-3 transition ${
                        isDone
                          ? 'bg-[#17211C] border-[#2E4236] opacity-75'
                          : 'bg-[#202E27] border-[#3F5949]'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-bold ${
                              isDone
                                ? 'line-through text-[#8FA897]'
                                : 'text-[#F4F2E8]'
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#131C17] text-[#9EB7A6]">
                            {task.scheduledDate}
                          </span>
                          {isDone && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#274634] text-[#8CE99A] font-semibold">
                              Đã xong
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-xs text-[#B7CBBF]">
                            {task.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isDone && (
                          <button
                            type="button"
                            disabled={busyTaskId === task.id}
                            onClick={async () => {
                              setBusyTaskId(task.id);
                              await onCompleteTask(task.id);
                              setBusyTaskId(null);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F] text-xs font-bold whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {dailyReward.rewardedCount < 5
                              ? 'Xong (+1c)'
                              : 'Hoàn thành'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label="Xóa task"
                          className="p-2 rounded-lg bg-[#2B1F22] hover:bg-[#422B30] text-[#FFA8A8]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
