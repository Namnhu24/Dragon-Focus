import React from 'react';
import { ISLAND_REGIONS, getCreatureSpecies } from '../data/gameData';
import { GameState, IslandId } from '../types/game';
import { CreaturePixelCanvas } from './PixelSpriteCanvas';
import { Compass, Lock, MapPin, X } from 'lucide-react';

interface MinimapModalProps {
  state: GameState;
  onClose: () => void;
  onTravelToRegion: (islandId: IslandId) => void;
}

export const MinimapModal: React.FC<MinimapModalProps> = ({
  state,
  onClose,
  onTravelToRegion,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#1A251F] border-2 border-[#4B6855] rounded-xl shadow-2xl overflow-hidden text-[#F4F2E8]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#131C17] border-b-2 border-[#395041]">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5 text-[#E7C77A]" />
            <div>
              <h2 className="font-pixel text-base text-[#F4F2E8]">
                Bản Đồ Thế Giới Mở (5 Khu Vực)
              </h2>
              <p className="text-xs text-[#9EB7A6]">
                Tổng Focus hiện tại:{' '}
                <strong className="text-[#FFE8A3] font-mono">
                  {state.totalFocusMinutes} phút
                </strong>{' '}
                — Mở khóa đảo mới theo cột mốc tập trung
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

        {/* Regions Grid */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          {ISLAND_REGIONS.map((region) => {
            const unlocked =
              state.totalFocusMinutes >= region.unlockFocusMinutes;
            const isCurrent = state.player.currentIslandId === region.id;
            const missingMins = Math.max(
              0,
              region.unlockFocusMinutes - state.totalFocusMinutes
            );
            const buildingCount = state.buildings.filter(
              (b) => b.islandId === region.id
            ).length;

            return (
              <div
                key={region.id}
                className={`p-4 rounded-xl border-2 flex flex-col justify-between gap-3 transition ${
                  isCurrent
                    ? 'bg-[#283E31] border-[#E7C77A]'
                    : unlocked
                    ? 'bg-[#202E27] border-[#425E4C]'
                    : 'bg-[#151E19] border-[#2C3A31] opacity-85'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-xs border border-white/40"
                        style={{ background: region.palette.grassA }}
                      />
                      <h3 className="font-pixel text-sm text-[#FFE8A3]">
                        {region.name}
                      </h3>
                    </div>
                    <div className="text-[11px] text-[#9EB7A6] mt-0.5">
                      {region.biome} • {buildingCount} công trình
                    </div>
                  </div>
                  {isCurrent ? (
                    <span className="flex items-center gap-1 px-2 py-1 rounded bg-[#E7C77A] text-[#1A251F] text-[10px] font-bold">
                      <MapPin className="w-3 h-3" />
                      Đang ở đây
                    </span>
                  ) : !unlocked ? (
                    <span className="flex items-center gap-1 px-2 py-1 rounded bg-[#2B1F22] border border-[#6E3D43] text-[#FFA8A8] text-[10px] font-semibold">
                      <Lock className="w-3 h-3" />
                      Cần {region.unlockFocusMinutes}p
                    </span>
                  ) : (
                    <span className="px-2 py-1 rounded bg-[#264633] text-[#8CE99A] text-[10px] font-semibold">
                      Đã mở khóa
                    </span>
                  )}
                </div>

                <p className="text-xs text-[#C6D9CC] leading-relaxed">
                  {region.description}
                </p>

                {/* Wild species & Travel */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#32463A]">
                  <div className="flex items-center gap-1.5">
                    {region.wildCreatureIds.map((cid) => (
                      <div
                        key={cid}
                        title={getCreatureSpecies(cid).name}
                        className="bg-[#15201A] rounded-lg p-0.5 border border-[#354B3D]"
                      >
                        <CreaturePixelCanvas
                          speciesId={cid}
                          size={28}
                          showAura={false}
                        />
                      </div>
                    ))}
                  </div>

                  {unlocked ? (
                    <button
                      type="button"
                      disabled={isCurrent}
                      onClick={() => {
                        onTravelToRegion(region.id);
                        onClose();
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                        isCurrent
                          ? 'bg-[#283B30] text-[#89A292] cursor-default'
                          : 'bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F]'
                      }`}
                    >
                      {isCurrent ? 'Vị trí hiện tại' : 'Dịch chuyển tới'}
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#F3A683] font-mono">
                      Thiếu {missingMins}p Focus
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
