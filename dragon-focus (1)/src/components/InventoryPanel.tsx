import React, { useState } from 'react';
import {
  ITEM_CATALOG,
  STORAGE_LEVELS,
  getStorageCapacity,
  getTotalInventoryCount,
} from '../data/gameData';
import { GameState, PlacedBuilding } from '../types/game';
import { ItemPixelCanvas } from './PixelSpriteCanvas';
import { ArrowUpCircle, Backpack, Move, X } from 'lucide-react';

interface InventoryPanelProps {
  state: GameState;
  selectedBuilding?: PlacedBuilding | null;
  onMoveBuilding?: (building: PlacedBuilding) => void;
  onClose: () => void;
  onUpgradeStorage: () => Promise<void>;
}

export const InventoryPanel: React.FC<InventoryPanelProps> = ({
  state,
  selectedBuilding,
  onMoveBuilding,
  onClose,
  onUpgradeStorage,
}) => {
  const [filter, setFilter] = useState<'all' | 'food' | 'material'>('all');
  const totalUsed = getTotalInventoryCount(state.inventory);
  const cap = getStorageCapacity(state.storageLevel);
  const pct = Math.min(100, Math.round((totalUsed / cap) * 100));
  const curRow = STORAGE_LEVELS.find((l) => l.level === state.storageLevel);
  const nextRow = STORAGE_LEVELS.find(
    (l) => l.level === state.storageLevel + 1
  );

  const items = ITEM_CATALOG.filter((item) =>
    filter === 'all' ? true : item.category === filter
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-xs">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[#1A251F] border-2 border-[#4B6855] rounded-xl shadow-2xl overflow-hidden text-[#F4F2E8]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#131C17] border-b-2 border-[#395041]">
          <div className="flex items-center gap-2.5">
            <Backpack className="w-5 h-5 text-[#E7C77A]" />
            <div>
              <h2 className="font-pixel text-base text-[#F4F2E8]">
                Túi Đồ & Kho Vương Quốc
              </h2>
              <p className="text-xs text-[#9EB7A6]">
                Phân loại thức ăn nuôi Triki & vật liệu xây dựng
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onMoveBuilding &&
              (() => {
                const targetStorage =
                  (selectedBuilding &&
                  (selectedBuilding.type === 'food_storage' ||
                    selectedBuilding.type === 'material_storage')
                    ? selectedBuilding
                    : state.buildings.find(
                        (b) =>
                          b.type === 'food_storage' ||
                          b.type === 'material_storage'
                      )) ?? null;
                if (!targetStorage) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      onMoveBuilding(targetStorage);
                      onClose();
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#273930] hover:bg-[#334B3E] border border-[#456351] text-xs font-semibold text-[#74C0FC] whitespace-nowrap"
                  >
                    <Move className="w-3.5 h-3.5" />
                    Di chuyển kho
                  </button>
                );
              })()}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#25342C] hover:bg-[#31453A] border border-[#435E4D]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Storage Meter */}
        <div className="px-4 py-3 bg-[#17211C] border-b border-[#32463A] flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[200px]">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-[#C6D9CC]">
                Sức chứa kho (Cấp {state.storageLevel})
              </span>
              <span className="font-mono font-bold text-[#FFE8A3] tabular-nums">
                {totalUsed} / {cap} ({pct}%)
              </span>
            </div>
            <div className="h-2.5 bg-[#101713] rounded-full overflow-hidden border border-[#2D4034]">
              <div
                className={`h-full transition-all ${
                  pct >= 90 ? 'bg-[#FF6B6B]' : 'bg-[#69C46B]'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {nextRow && curRow && curRow.upgradeCostCoins > 0 ? (
            <button
              type="button"
              onClick={onUpgradeStorage}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F] text-xs font-bold whitespace-nowrap"
            >
              <ArrowUpCircle className="w-4 h-4" />
              Mở rộng lên {nextRow.capacity} ({curRow.upgradeCostCoins} Coin)
            </button>
          ) : (
            <span className="text-xs font-semibold text-[#9CE38D]">
              Đã đạt kho tối đa
            </span>
          )}
        </div>

        {/* Category Tabs */}
        <div className="px-4 pt-3 flex gap-2">
          {[
            { id: 'all', label: 'Tất cả (8)' },
            { id: 'food', label: 'Thức ăn & Nông sản (5)' },
            { id: 'material', label: 'Vật liệu (3)' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id as 'all' | 'food' | 'material')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                filter === t.id
                  ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                  : 'bg-[#202E27] border-[#354B3D] text-[#B7CBBF]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {items.map((item) => {
            const qty = state.inventory[item.id] || 0;
            return (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-[#202E27] border-2 border-[#395041] flex items-center gap-3"
              >
                <div className="p-2 rounded-lg bg-[#141D18] border border-[#32463A] shrink-0">
                  <ItemPixelCanvas itemId={item.id} size={36} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[#F4F2E8]">
                      {item.name}
                    </span>
                    <span className="font-mono text-sm font-bold text-[#FFE8A3] tabular-nums">
                      x{qty}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#9CE38D] mt-0.5">
                    {item.category === 'food'
                      ? `Thức ăn • +${item.hungerRestore} Độ no, +12 Vui vẻ`
                      : 'Vật liệu chế tạo & xây dựng'}
                  </div>
                  <p className="text-[11px] text-[#B7CBBF] mt-1">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
