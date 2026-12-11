import React, { useEffect, useState } from 'react';
import {
  BUILDING_CATALOG,
  CROP_OPTIONS,
  getBuildingCatalogItem,
  getBuildingUpgradeCost,
  getFarmYieldAmount,
  getRegionConfig,
  getStorageCapacity,
  getTotalInventoryCount,
} from '../data/gameData';
import {
  BuildingType,
  GameState,
  ItemId,
  PlacedBuilding,
} from '../types/game';
import { formatCountdown, formatDurationLabel } from '../utils/storage';
import { BuildingPixelCanvas, ItemPixelCanvas } from './PixelSpriteCanvas';
import {
  ArrowUpCircle,
  Hammer,
  Lock,
  Move,
  RotateCw,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';

interface BuildFarmPanelProps {
  state: GameState;
  initialMode: 'build' | 'farm' | 'inspect';
  selectedBuilding: PlacedBuilding | null;
  onClose: () => void;
  onStartPlaceBuilding: (type: BuildingType) => void;
  onStartMoveBuilding: (building: PlacedBuilding) => void;
  onRotateBuildingDirect: (building: PlacedBuilding) => Promise<void>;
  onUpgradeBuilding: (buildingId: string) => Promise<void>;
  onRemoveBuilding: (buildingId: string) => Promise<void>;
  onPlantFarm: (buildingId: string, cropType: ItemId) => Promise<void>;
  onHarvestFarm: (buildingId: string) => Promise<void>;
}

export const BuildFarmPanel: React.FC<BuildFarmPanelProps> = ({
  state,
  initialMode,
  selectedBuilding,
  onClose,
  onStartPlaceBuilding,
  onStartMoveBuilding,
  onRotateBuildingDirect,
  onUpgradeBuilding,
  onRemoveBuilding,
  onPlantFarm,
  onHarvestFarm,
}) => {
  const [tab, setTab] = useState<'build' | 'manage' | 'farm' | 'inspect'>(
    initialMode
  );
  const [nowMs, setNowMs] = useState(Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialMode);
  }, [initialMode, selectedBuilding?.id]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const farms = state.buildings.filter((b) => b.type === 'farm_plot');
  const totalUsed = getTotalInventoryCount(state.inventory);
  const storageCap = getStorageCapacity(state.storageLevel);

  const liveSelected = selectedBuilding
    ? state.buildings.find((b) => b.id === selectedBuilding.id) ?? null
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#1A251F] border-2 border-[#4B6855] rounded-xl shadow-2xl overflow-hidden text-[#F4F2E8]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#131C17] border-b-2 border-[#395041]">
          <div className="flex items-center gap-2.5">
            {tab === 'farm' ? (
              <Sprout className="w-5 h-5 text-[#94D82D]" />
            ) : (
              <Hammer className="w-5 h-5 text-[#E7C77A]" />
            )}
            <div>
              <h2 className="font-pixel text-base text-[#F4F2E8]">
                {tab === 'farm'
                  ? `Nông Trại (${farms.length} ô)`
                  : tab === 'inspect' && liveSelected
                  ? getBuildingCatalogItem(liveSelected.type).name
                  : 'Xây Dựng Đảo (9 Công Trình)'}
              </h2>
              <p className="text-xs text-[#9EB7A6] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span>
                  Coin:{' '}
                  <strong className="font-mono text-[#FFE8A3] tabular-nums">
                    {state.currencies.coins}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <ItemPixelCanvas itemId="wood" size={14} />
                  Gỗ:{' '}
                  <strong className="font-mono text-[#E6B88A] tabular-nums">
                    {state.inventory.wood}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <ItemPixelCanvas itemId="stone" size={14} />
                  Đá:{' '}
                  <strong className="font-mono text-[#C2CCD6] tabular-nums">
                    {state.inventory.stone}
                  </strong>
                </span>
                <span className="font-mono tabular-nums">
                  Kho: {totalUsed}/{storageCap}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('build')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                tab === 'build'
                  ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                  : 'bg-[#223029] border-[#395041] text-[#B7CBBF]'
              }`}
            >
              Mua & Đặt
            </button>
            <button
              type="button"
              onClick={() => setTab('manage')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                tab === 'manage'
                  ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                  : 'bg-[#223029] border-[#395041] text-[#B7CBBF]'
              }`}
            >
              Công trình ({state.buildings.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('farm')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                tab === 'farm'
                  ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                  : 'bg-[#223029] border-[#395041] text-[#B7CBBF]'
              }`}
            >
              Nông Trại
            </button>
            {liveSelected && (
              <button
                type="button"
                onClick={() => setTab('inspect')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                  tab === 'inspect'
                    ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                    : 'bg-[#223029] border-[#395041] text-[#B7CBBF]'
                }`}
              >
                Chi tiết công trình
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#25342C] hover:bg-[#31453A] border border-[#435E4D]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'build' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {BUILDING_CATALOG.map((cat) => {
                const unlocked =
                  state.totalFocusMinutes >= cat.unlockFocusMinutes;
                const hasCoins = state.currencies.coins >= cat.costCoins;
                const hasWood = state.inventory.wood >= cat.costWood;
                const hasStone = state.inventory.stone >= cat.costStone;
                const canAfford = hasCoins && hasWood && hasStone;

                const missingLabel = !hasCoins && !hasWood && !hasStone
                  ? 'Thiếu tài nguyên'
                  : !hasWood && !hasStone
                  ? 'Thiếu Gỗ & Đá'
                  : !hasWood
                  ? 'Thiếu Gỗ'
                  : !hasStone
                  ? 'Thiếu Đá'
                  : 'Thiếu Coin';

                return (
                  <div
                    key={cat.type}
                    className={`p-3.5 rounded-xl border-2 flex flex-col justify-between gap-3 ${
                      unlocked
                        ? 'bg-[#202E27] border-[#3D5747]'
                        : 'bg-[#161F1A] border-[#2C3A31] opacity-80'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-1.5 rounded-lg bg-[#141D18] border border-[#32463A] shrink-0">
                        <BuildingPixelCanvas type={cat.type} size={48} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-pixel text-xs text-[#FFE8A3]">
                          {cat.name}
                        </h3>
                        <div className="text-[11px] text-[#9CE38D] mt-0.5">
                          {cat.width}×{cat.height} ô • {cat.effectText}
                        </div>
                        <p className="text-[11px] text-[#B7CBBF] mt-1 leading-snug">
                          {cat.description}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#2E4236]">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tabular-nums">
                        <span
                          className={`font-bold ${
                            hasCoins ? 'text-[#FFD43B]' : 'text-[#FF8787]'
                          }`}
                        >
                          {cat.costCoins} Coin
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            hasWood ? 'text-[#E6B88A]' : 'text-[#FF8787]'
                          }`}
                        >
                          <ItemPixelCanvas itemId="wood" size={14} />
                          {cat.costWood} Gỗ
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            hasStone ? 'text-[#C2CCD6]' : 'text-[#FF8787]'
                          }`}
                        >
                          <ItemPixelCanvas itemId="stone" size={14} />
                          {cat.costStone} Đá
                        </span>
                      </div>

                      <div className="flex items-center justify-end">
                        {!unlocked ? (
                          <span className="flex items-center gap-1 text-[11px] text-[#FFA8A8]">
                            <Lock className="w-3 h-3" />
                            Cần {cat.unlockFocusMinutes}p Focus
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onStartPlaceBuilding(cat.type);
                              onClose();
                            }}
                            className={`w-full px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                              canAfford
                                ? 'bg-[#E7C77A] hover:bg-[#F4D98E] text-[#1A251F]'
                                : 'bg-[#3B2E2E] hover:bg-[#4A3838] text-[#FFC9C9] border border-[#6E4444]'
                            }`}
                          >
                            {canAfford ? 'Chọn vị trí đặt' : missingLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'manage' && (
            <div className="space-y-3">
              <div className="text-xs text-[#9EB7A6] bg-[#16201B] border border-[#344A3C] rounded-lg px-3 py-2">
                Mọi công trình trên đảo (kể cả Nhà Chính, Nhà Triki, Kho, Nông Trại, Trang Trí) đều có thể xoay hoặc di chuyển sang ô khác, kể cả sang các đảo đã mở khóa.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {state.buildings.map((b) => {
                  const cat = getBuildingCatalogItem(b.type);
                  return (
                    <div
                      key={b.id}
                      className="p-3 rounded-xl bg-[#202E27] border-2 border-[#3E5948] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-1.5 rounded-lg bg-[#141D18] border border-[#32463A] shrink-0">
                          <BuildingPixelCanvas
                            type={b.type}
                            level={b.level}
                            rotation={b.rotation}
                            size={44}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-pixel text-xs text-[#FFE8A3] truncate">
                            {cat.name} (Lv.{b.level})
                          </div>
                          <div className="text-[11px] text-[#9EB7A6] truncate">
                            {getRegionConfig(b.islandId).name} • ({b.gridX}, {b.gridY}) • {b.rotation}°
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onStartMoveBuilding(b);
                            onClose();
                          }}
                          title="Di chuyển công trình"
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#273930] hover:bg-[#334B3E] border border-[#456351] text-xs font-semibold text-[#74C0FC]"
                        >
                          <Move className="w-3.5 h-3.5" />
                          <span>Di chuyển</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRotateBuildingDirect(b)}
                          title="Xoay +90°"
                          className="p-1.5 rounded-lg bg-[#273930] hover:bg-[#334B3E] border border-[#456351] text-[#FFE066]"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'farm' && (
            <div className="space-y-4">
              {farms.length === 0 ? (
                <div className="p-6 text-center bg-[#202E27] border border-[#395041] rounded-xl text-sm text-[#B7CBBF]">
                  Chưa có ô Nông Trại nào. Hãy chọn “Mua & Đặt” để xây Nông Trại trên đảo!
                </div>
              ) : (
                farms.map((farmBuilding, idx) => {
                  const plot = state.farms[farmBuilding.id] ?? {
                    cropType: null,
                    plantedAt: null,
                    readyAt: null,
                  };
                  const activeCrop = plot.cropType
                    ? CROP_OPTIONS.find((c) => c.itemId === plot.cropType)
                    : null;
                  const remainMs =
                    plot.readyAt && plot.plantedAt
                      ? Math.max(0, plot.readyAt - nowMs)
                      : 0;
                  const totalMs =
                    plot.readyAt && plot.plantedAt
                      ? Math.max(1, plot.readyAt - plot.plantedAt)
                      : 1;
                  const progressPct =
                    plot.cropType && plot.plantedAt && plot.readyAt
                      ? Math.min(
                          100,
                          Math.max(0, ((nowMs - plot.plantedAt) / totalMs) * 100)
                        )
                      : 0;
                  const isReady = Boolean(plot.cropType && remainMs === 0);

                  return (
                    <div
                      key={farmBuilding.id}
                      className="p-4 rounded-xl bg-[#202E27] border-2 border-[#3E5948] space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <BuildingPixelCanvas
                            type="farm_plot"
                            level={farmBuilding.level}
                            cropStage={
                              !plot.cropType
                                ? 'empty'
                                : isReady
                                ? 'ready'
                                : 'sprout'
                            }
                            size={48}
                          />
                          <div>
                            <div className="font-pixel text-xs text-[#FFE8A3]">
                              Nông Trại #{idx + 1} (Lv.{farmBuilding.level})
                            </div>
                            <div className="text-[11px] text-[#9EB7A6]">
                              {getRegionConfig(farmBuilding.islandId).name} • Tọa độ (
                              {farmBuilding.gridX}, {farmBuilding.gridY})
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onStartMoveBuilding(farmBuilding);
                              onClose();
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#273930] hover:bg-[#324B3E] border border-[#456351] text-[#74C0FC] text-xs font-semibold whitespace-nowrap"
                          >
                            <Move className="w-3.5 h-3.5" />
                            Di chuyển
                          </button>
                          {(() => {
                            const upCost = getBuildingUpgradeCost(farmBuilding.level);
                            const canUpgrade =
                              farmBuilding.level < 5 &&
                              state.currencies.coins >= upCost.coins &&
                              state.inventory.wood >= upCost.wood &&
                              state.inventory.stone >= upCost.stone;
                            return (
                              <button
                                type="button"
                                disabled={farmBuilding.level >= 5}
                                onClick={() => onUpgradeBuilding(farmBuilding.id)}
                                className={`px-3 py-1.5 rounded-lg disabled:opacity-45 border text-xs font-semibold whitespace-nowrap ${
                                  canUpgrade || farmBuilding.level >= 5
                                    ? 'bg-[#273930] hover:bg-[#324B3E] border-[#456351] text-[#FFE8A3]'
                                    : 'bg-[#3A2B2B] hover:bg-[#493535] border-[#6E4444] text-[#FFC9C9]'
                                }`}
                              >
                                {farmBuilding.level >= 5
                                  ? 'Cấp tối đa (Lv.5)'
                                  : `Nâng cấp (${upCost.coins}c · ${upCost.wood} Gỗ · ${upCost.stone} Đá)`}
                              </button>
                            );
                          })()}
                        </div>
                      </div>

                      {plot.cropType && activeCrop ? (
                        <div className="bg-[#16201B] border border-[#344A3C] rounded-lg p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <ItemPixelCanvas
                                itemId={activeCrop.itemId}
                                size={24}
                              />
                              <span className="text-xs font-semibold">
                                Đang trồng: {activeCrop.name} (+
                                {getFarmYieldAmount(
                                  farmBuilding.level,
                                  activeCrop.baseYield
                                )}{' '}
                                sản lượng)
                              </span>
                            </div>
                            <span className="font-mono text-xs text-[#FFE8A3] tabular-nums">
                              {isReady
                                ? 'Đã chín!'
                                : `Còn ${formatCountdown(remainMs)}`}
                            </span>
                          </div>
                          <div className="h-2 bg-[#111814] rounded overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                isReady ? 'bg-[#FFD43B]' : 'bg-[#69C46B]'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          {isReady && (
                            <button
                              type="button"
                              disabled={busyId === farmBuilding.id}
                              onClick={async () => {
                                setBusyId(farmBuilding.id);
                                await onHarvestFarm(farmBuilding.id);
                                setBusyId(null);
                              }}
                              className="w-full py-2 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F] text-xs font-bold"
                            >
                              {busyId === farmBuilding.id
                                ? 'Đang thu hoạch...'
                                : 'Thu hoạch vào kho ngay'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          {CROP_OPTIONS.map((crop) => (
                            <button
                              key={crop.itemId}
                              type="button"
                              disabled={busyId === farmBuilding.id}
                              onClick={async () => {
                                setBusyId(farmBuilding.id);
                                await onPlantFarm(farmBuilding.id, crop.itemId);
                                setBusyId(null);
                              }}
                              className="flex flex-col items-center p-2 rounded-lg bg-[#17221C] hover:bg-[#24362C] border border-[#344A3C] text-center gap-1"
                            >
                              <ItemPixelCanvas itemId={crop.itemId} size={24} />
                              <span className="text-[11px] font-semibold">
                                {crop.name}
                              </span>
                              <span className="text-[10px] text-[#9CE38D] font-mono">
                                +{getFarmYieldAmount(farmBuilding.level, crop.baseYield)} •{' '}
                                {formatDurationLabel(crop.durationSeconds)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'inspect' && liveSelected && (
            <div className="bg-[#202E27] border-2 border-[#3E5948] rounded-xl p-5 space-y-4">
              {(() => {
                const cat = getBuildingCatalogItem(liveSelected.type);
                const upgradeCost = getBuildingUpgradeCost(liveSelected.level);
                const refundCoins = Math.floor(cat.costCoins * 0.5);
                const refundWood = Math.floor(cat.costWood * 0.5);
                const refundStone = Math.floor(cat.costStone * 0.5);
                const canUpgrade =
                  liveSelected.level < 5 &&
                  state.currencies.coins >= upgradeCost.coins &&
                  state.inventory.wood >= upgradeCost.wood &&
                  state.inventory.stone >= upgradeCost.stone;
                return (
                  <>
                    <div className="flex flex-col sm:flex-row items-center gap-4 pb-4 border-b border-[#32463A]">
                      <div className="p-3 rounded-xl bg-[#15201A] border border-[#3E5948]">
                        <BuildingPixelCanvas
                          type={liveSelected.type}
                          level={liveSelected.level}
                          rotation={liveSelected.rotation}
                          size={72}
                        />
                      </div>
                      <div className="flex-1 space-y-1 text-center sm:text-left">
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <h3 className="font-pixel text-base text-[#FFE8A3]">
                            {cat.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded bg-[#141D18] border border-[#395041] text-xs font-mono text-[#9CE38D]">
                            Lv.{liveSelected.level}/5
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#141D18] border border-[#395041] text-xs font-mono text-[#B7CBBF]">
                            Hướng {liveSelected.rotation}°
                          </span>
                        </div>
                        <p className="text-xs text-[#C6D9CC]">
                          {cat.description} ({cat.effectText})
                        </p>
                        <div className="text-[11px] text-[#9EB7A6]">
                          Vị trí: {getRegionConfig(liveSelected.islandId).name} — Ô (
                          {liveSelected.gridX}, {liveSelected.gridY}) • Kích thước{' '}
                          {liveSelected.width}×{liveSelected.height}
                        </div>
                        {liveSelected.level < 5 && (
                          <div className="text-[11px] text-[#E6D5A8] font-mono tabular-nums pt-0.5">
                            Nâng cấp Lv.{liveSelected.level + 1}:{' '}
                            <span
                              className={
                                state.currencies.coins >= upgradeCost.coins
                                  ? 'text-[#FFD43B]'
                                  : 'text-[#FF8787]'
                              }
                            >
                              {upgradeCost.coins} Coin
                            </span>{' '}
                            ·{' '}
                            <span
                              className={
                                state.inventory.wood >= upgradeCost.wood
                                  ? 'text-[#E6B88A]'
                                  : 'text-[#FF8787]'
                              }
                            >
                              {upgradeCost.wood} Gỗ
                            </span>{' '}
                            ·{' '}
                            <span
                              className={
                                state.inventory.stone >= upgradeCost.stone
                                  ? 'text-[#C2CCD6]'
                                  : 'text-[#FF8787]'
                              }
                            >
                              {upgradeCost.stone} Đá
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          onStartMoveBuilding(liveSelected);
                          onClose();
                        }}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#273930] hover:bg-[#334B3E] border border-[#456351] text-xs font-semibold whitespace-nowrap"
                      >
                        <Move className="w-4 h-4 text-[#74C0FC]" />
                        Di chuyển
                      </button>

                      <button
                        type="button"
                        onClick={() => onRotateBuildingDirect(liveSelected)}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#273930] hover:bg-[#334B3E] border border-[#456351] text-xs font-semibold whitespace-nowrap"
                      >
                        <RotateCw className="w-4 h-4 text-[#FFE066]" />
                        Xoay +90°
                      </button>

                      <button
                        type="button"
                        disabled={liveSelected.level >= 5}
                        onClick={() => onUpgradeBuilding(liveSelected.id)}
                        className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg disabled:opacity-45 border text-xs font-bold whitespace-nowrap ${
                          canUpgrade || liveSelected.level >= 5
                            ? 'bg-[#355540] hover:bg-[#426950] border-[#E7C77A] text-[#FFE8A3]'
                            : 'bg-[#3B2A2A] hover:bg-[#4B3434] border-[#7A4444] text-[#FFC9C9]'
                        }`}
                      >
                        <ArrowUpCircle className="w-4 h-4" />
                        {liveSelected.level >= 5
                          ? 'Đã Max Lv.5'
                          : `Nâng (${upgradeCost.coins}c·${upgradeCost.wood}G·${upgradeCost.stone}Đ)`}
                      </button>

                      <button
                        type="button"
                        disabled={liveSelected.type === 'main_hall'}
                        onClick={async () => {
                          await onRemoveBuilding(liveSelected.id);
                          onClose();
                        }}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#422323] hover:bg-[#592F2F] disabled:opacity-40 border border-[#7A3F3F] text-xs font-semibold text-[#FFC9C9] whitespace-nowrap"
                      >
                        <Trash2 className="w-4 h-4" />
                        {liveSelected.type === 'main_hall'
                          ? 'Không thể xóa'
                          : `Tháo (+${refundCoins}c·${refundWood}G·${refundStone}Đ)`}
                      </button>
                    </div>

                    {liveSelected.type === 'farm_plot' && (
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => setTab('farm')}
                          className="w-full py-2.5 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F] text-xs font-bold"
                        >
                          Mở quản lý gieo trồng & thu hoạch Nông Trại
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
