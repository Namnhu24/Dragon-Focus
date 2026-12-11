import React from 'react';
import {
  Backpack,
  CheckSquare,
  Compass,
  Hammer,
  Hourglass,
  Sparkles,
  Sprout,
  Swords,
} from 'lucide-react';

export type ActiveModalType =
  | null
  | 'inventory'
  | 'creatures'
  | 'arena'
  | 'build'
  | 'farm'
  | 'inspect'
  | 'tasks'
  | 'focus'
  | 'map'
  | 'auth';

interface BottomToolbarProps {
  activeModal: ActiveModalType;
  isFocusRunning: boolean;
  pendingTaskCount: number;
  readyFarmCount: number;
  onOpenModal: (modal: Exclude<ActiveModalType, null>) => void;
}

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  activeModal,
  isFocusRunning,
  pendingTaskCount,
  readyFarmCount,
  onOpenModal,
}) => {
  const buttons: {
    id: Exclude<ActiveModalType, null>;
    label: string;
    icon: React.ReactNode;
    badge?: string | number;
    highlight?: boolean;
  }[] = [
    {
      id: 'inventory',
      label: 'Túi đồ',
      icon: <Backpack className="w-4 h-4" />,
    },
    {
      id: 'creatures',
      label: 'Triki',
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      id: 'arena',
      label: 'Đấu Trường',
      icon: <Swords className="w-4 h-4" />,
    },
    {
      id: 'build',
      label: 'Xây dựng',
      icon: <Hammer className="w-4 h-4" />,
    },
    {
      id: 'farm',
      label: 'Nông trại',
      icon: <Sprout className="w-4 h-4" />,
      badge: readyFarmCount > 0 ? `${readyFarmCount}!` : undefined,
    },
    {
      id: 'tasks',
      label: 'Task',
      icon: <CheckSquare className="w-4 h-4" />,
      badge: pendingTaskCount > 0 ? pendingTaskCount : undefined,
    },
    {
      id: 'focus',
      label: isFocusRunning ? 'Đang Focus' : 'Focus',
      icon: <Hourglass className="w-4 h-4" />,
      highlight: isFocusRunning,
    },
    {
      id: 'map',
      label: 'Bản đồ',
      icon: <Compass className="w-4 h-4" />,
    },
  ];

  return (
    <nav className="w-full px-2 py-2 bg-[#131C17] border-t-2 border-[#395041] flex items-center justify-center gap-1.5 sm:gap-2 overflow-x-auto z-30">
      {buttons.map((b) => {
        const isActive = activeModal === b.id;
        return (
          <button
            key={b.id}
            type="button"
            onClick={() => onOpenModal(b.id)}
            className={`relative flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[42px] rounded-xl border-2 text-xs font-bold whitespace-nowrap transition shrink-0 ${
              isActive
                ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                : b.highlight
                ? 'bg-[#2C4736] border-[#74C0FC] text-[#D0EBFF]'
                : 'bg-[#1E2B24] hover:bg-[#293B31] border-[#3C5445] text-[#DDECE2]'
            }`}
          >
            {b.icon}
            <span>{b.label}</span>
            {b.badge !== undefined && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded bg-[#E7C77A] text-[#1A251F] font-mono text-[10px] leading-none">
                {b.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
};
