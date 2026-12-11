import React from 'react';
import { GameState } from '../types/game';
import { AuthUserSummary } from '../services/gameApi';
import { PlayerAvatarCanvas } from './PixelSpriteCanvas';
import {
  Cloud,
  CloudOff,
  Coins,
  Flame,
  Hourglass,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface TopHudProps {
  state: GameState;
  cloudUser: AuthUserSummary | null;
  cloudReady: boolean;
  onOpenAuthLegacy: () => void;
  onToggleAmbient: () => void;
}

export const TopHud: React.FC<TopHudProps> = ({
  state,
  cloudUser,
  cloudReady,
  onOpenAuthLegacy,
  onToggleAmbient,
}) => {
  return (
    <header className="w-full px-3 py-2 bg-[#131C17] border-b-2 border-[#395041] flex flex-wrap items-center justify-between gap-2 z-30">
      {/* Left: Player Pixel Avatar + Name + Level */}
      <div className="flex items-center gap-2.5">
        <div className="w-10 h-10 rounded-lg bg-[#1F2E26] border-2 border-[#E7C77A] flex items-center justify-center shrink-0">
          <PlayerAvatarCanvas size={32} />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-pixel text-xs sm:text-sm text-[#FFE8A3]">
              {state.profile.username}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#273A2F] border border-[#496A56] font-mono text-[10px] font-bold text-[#9CE38D]">
              Lv.{state.profile.playerLevel}
            </span>
          </div>
          <div className="text-[10px] text-[#9EB7A6] hidden sm:block">
            Trikimon · Đảo Triki Pixel Art RPG
          </div>
        </div>
      </div>

      {/* Right: Coins, Total Focus, Streak, Audio, Account/Legacy */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1F2C24] border border-[#486352]">
          <Coins className="w-4 h-4 text-[#FFD43B]" />
          <span className="font-mono text-xs sm:text-sm font-bold text-[#FFE8A3] tabular-nums">
            {state.currencies.coins}
          </span>
          <span className="text-[10px] text-[#A8C2B0] hidden md:inline">
            Coin
          </span>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1F2C24] border border-[#486352]">
          <Hourglass className="w-4 h-4 text-[#74C0FC]" />
          <span className="font-mono text-xs sm:text-sm font-bold text-[#D0EBFF] tabular-nums">
            {state.totalFocusMinutes}p
          </span>
          <span className="text-[10px] text-[#A8C2B0] hidden md:inline">
            Focus
          </span>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1F2C24] border border-[#486352]">
          <Flame className="w-4 h-4 text-[#FF922B]" />
          <span className="font-mono text-xs sm:text-sm font-bold text-[#FFD8A8] tabular-nums">
            {state.streak.current}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleAmbient}
          title={
            state.soundSettings.ambientEnabled
              ? 'Tắt âm thanh vùng'
              : 'Bật âm thanh vùng'
          }
          className="p-2 rounded-lg bg-[#1F2C24] hover:bg-[#2A3B31] border border-[#486352] text-[#CFE3D6]"
        >
          {state.soundSettings.ambientEnabled ? (
            <Volume2 className="w-4 h-4 text-[#9CE38D]" />
          ) : (
            <VolumeX className="w-4 h-4 text-[#89A292]" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenAuthLegacy}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#24352B] hover:bg-[#31483B] border border-[#4D6C59] text-xs font-semibold whitespace-nowrap text-[#E6F2EA]"
        >
          {cloudUser ? (
            <>
              <Cloud className="w-3.5 h-3.5 text-[#69DB7C]" />
              <span className="hidden sm:inline">Cloud Sync</span>
            </>
          ) : (
            <>
              <CloudOff className="w-3.5 h-3.5 text-[#FFE066]" />
              <span>{cloudReady ? 'Đăng nhập / Legacy' : 'Tài khoản / Legacy'}</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
