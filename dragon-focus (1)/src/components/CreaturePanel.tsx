import React, { useMemo, useState } from 'react';
import {
  CREATURE_SPECIES,
  ELEMENT_LABELS,
  ITEM_CATALOG,
  getCreatureSpecies,
  getCreatureXpCap,
  getLiveCreatureHunger,
  isCreatureEvolutionReady,
} from '../data/gameData';
import {
  CreatureAnimState,
  CreatureElement,
  GameState,
  ItemId,
  OwnedCreature,
  PlacedBuilding,
} from '../types/game';
import { CreaturePixelCanvas, ItemPixelCanvas } from './PixelSpriteCanvas';
import {
  Heart,
  Moon,
  Move,
  Sparkles,
  Swords,
  Utensils,
  Zap,
  BookOpen,
  PlusCircle,
  Edit3,
  Check,
  X,
  ArrowRight,
  Shield,
} from 'lucide-react';

interface CreaturePanelProps {
  state: GameState;
  initialCreatureId?: string | null;
  selectedHouseBuilding?: PlacedBuilding | null;
  onMoveHouseBuilding?: (building: PlacedBuilding) => void;
  onClose: () => void;
  onFeedCreature: (creatureId: string, itemId: ItemId) => Promise<boolean>;
  onInteractCreature: (
    creatureId: string,
    action: 'pet' | 'play' | 'sleep' | 'train'
  ) => void;
  onEvolveCreature: (creatureId: string) => Promise<boolean>;
  onRenameCreature: (creatureId: string, nickname: string) => void;
  onRecruitCreature: (speciesId: string) => void;
  onOpenBattle?: (creatureId: string) => void;
}

const ANIM_OPTIONS: { id: CreatureAnimState; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'eat', label: 'Eat' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'happy', label: 'Happy' },
  { id: 'attack', label: 'Attack' },
  { id: 'hurt', label: 'Hurt' },
  { id: 'level_up', label: 'Level Up' },
  { id: 'evolution', label: 'Evolution' },
];

export const CreaturePanel: React.FC<CreaturePanelProps> = ({
  state,
  initialCreatureId,
  selectedHouseBuilding,
  onMoveHouseBuilding,
  onClose,
  onFeedCreature,
  onInteractCreature,
  onEvolveCreature,
  onRenameCreature,
  onRecruitCreature,
  onOpenBattle,
}) => {
  const [subTab, setSubTab] = useState<'roster' | 'dex' | 'recruit'>('roster');
  const [elementFilter, setElementFilter] = useState<'all' | CreatureElement>('all');
  const [selectedId, setSelectedId] = useState<string>(
    initialCreatureId || state.creatures[0]?.id || ''
  );
  const [previewAnim, setPreviewAnim] = useState<CreatureAnimState | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [confirmEvolveOpen, setConfirmEvolveOpen] = useState(false);

  const selectedCreature: OwnedCreature | undefined = useMemo(
    () =>
      state.creatures.find((c) => c.id === selectedId) ?? state.creatures[0],
    [state.creatures, selectedId]
  );

  const foodItems = useMemo(
    () => ITEM_CATALOG.filter((i) => i.category === 'food'),
    []
  );

  const houses = state.buildings.filter((b) => b.type === 'creature_house');
  const maxSlots = Math.max(3, houses.length * 3);

  const discoveredSpeciesIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of state.creatures) {
      set.add(c.speciesId);
      for (const h of c.evolutionHistory) {
        set.add(h.fromSpeciesId);
        set.add(h.toSpeciesId);
      }
    }
    return set;
  }, [state.creatures]);

  const activeSpecies = selectedCreature
    ? getCreatureSpecies(selectedCreature.speciesId)
    : null;
  const evolveTarget =
    activeSpecies && activeSpecies.evolvesTo
      ? getCreatureSpecies(activeSpecies.evolvesTo)
      : null;
  const readyToEvolve = selectedCreature
    ? isCreatureEvolutionReady(selectedCreature)
    : false;

  const displayedAnim: CreatureAnimState =
    previewAnim ??
    (selectedCreature && Date.now() - selectedCreature.moodUpdatedAt < 3500
      ? selectedCreature.moodState
      : 'idle');

  const liveHunger = selectedCreature
    ? getLiveCreatureHunger(selectedCreature)
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-xs">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-[#1A251F] border-2 border-[#4B6855] rounded-xl shadow-2xl overflow-hidden text-[#F4F2E8]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#131C17] border-b-2 border-[#395041]">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-[#E7C77A]" />
            <div>
              <h2 className="font-pixel text-base sm:text-lg text-[#F4F2E8] tracking-wide">
                Triki Đảo ({state.creatures.length}/{maxSlots})
              </h2>
              <p className="text-xs text-[#9EB7A6]">
                Nuôi dưỡng, tăng cấp, mở khóa kỹ năng & tiến hóa Triki nguyên bản
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('roster')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition ${
                subTab === 'roster'
                  ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                  : 'bg-[#223029] border-[#395041] text-[#B7CBBF] hover:text-white'
              }`}
            >
              Đội Hình
            </button>
            <button
              type="button"
              onClick={() => setSubTab('dex')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition flex items-center gap-1.5 ${
                subTab === 'dex'
                  ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                  : 'bg-[#223029] border-[#395041] text-[#B7CBBF] hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Từ Điển ({CREATURE_SPECIES.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('recruit')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition flex items-center gap-1.5 ${
                subTab === 'recruit'
                  ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                  : 'bg-[#223029] border-[#395041] text-[#B7CBBF] hover:text-white'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Chiêu Mộ
            </button>
            {onMoveHouseBuilding &&
              (() => {
                const targetHouse =
                  (selectedHouseBuilding &&
                  selectedHouseBuilding.type === 'creature_house'
                    ? selectedHouseBuilding
                    : houses[0]) ?? null;
                if (!targetHouse) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      onMoveHouseBuilding(targetHouse);
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border bg-[#223029] hover:bg-[#31453A] border-[#456351] text-[#74C0FC] flex items-center gap-1.5 transition"
                  >
                    <Move className="w-3.5 h-3.5" />
                    Di chuyển nhà
                  </button>
                );
              })()}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-2 rounded-lg bg-[#25342C] hover:bg-[#31453A] border border-[#435E4D] text-[#D2E2D7]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {subTab === 'roster' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Roster Left Column */}
              <div className="lg:col-span-4 space-y-2">
                {state.creatures.map((c) => {
                  const sp = getCreatureSpecies(c.speciesId);
                  const isSel = selectedCreature?.id === c.id;
                  const canEv = isCreatureEvolutionReady(c);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(c.id);
                        setPreviewAnim(null);
                        setEditingName(false);
                      }}
                      className={`w-full text-left flex items-center gap-3 p-2.5 rounded-xl border-2 transition ${
                        isSel
                          ? 'bg-[#2A3F33] border-[#E7C77A]'
                          : 'bg-[#202E27] border-[#354B3D] hover:border-[#567862]'
                      }`}
                    >
                      <CreaturePixelCanvas
                        speciesId={c.speciesId}
                        animState={isSel ? displayedAnim : 'idle'}
                        size={48}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm truncate text-[#F4F2E8]">
                            {c.nickname}
                          </span>
                          <span className="font-mono text-xs text-[#E7C77A] tabular-nums">
                            Lv.{c.level}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#9EB7A6] flex items-center justify-between mt-0.5">
                          <span>
                            {sp.dexNumber} • {ELEMENT_LABELS[sp.element]}
                          </span>
                          {canEv && (
                            <span className="text-[#FFD43B] font-semibold">
                              ★ Tiến hóa!
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 h-1.5 w-full bg-[#131C17] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#69C46B]"
                            style={{
                              width: `${Math.min(
                                100,
                                (c.xp / getCreatureXpCap(c.level)) * 100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Detail Right Column */}
              {selectedCreature && activeSpecies && (
                <div className="lg:col-span-8 bg-[#202E27] border-2 border-[#395041] rounded-xl p-4 space-y-4">
                  {/* Top Profile */}
                  <div className="flex flex-col md:flex-row items-center md:items-start gap-4 pb-4 border-b border-[#344A3C]">
                    <div className="flex flex-col items-center bg-[#15201A] border-2 border-[#3D5947] rounded-xl p-3 w-full md:w-[280px] shrink-0">
                      <CreaturePixelCanvas
                        speciesId={selectedCreature.speciesId}
                        animState={displayedAnim}
                        variant="stage256"
                        showAura={false}
                      />
                      <div className="mt-2 flex flex-wrap justify-center gap-1">
                        {ANIM_OPTIONS.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() =>
                              setPreviewAnim((prev) =>
                                prev === a.id ? null : a.id
                              )
                            }
                            className={`px-1.5 py-0.5 text-[10px] rounded border ${
                              displayedAnim === a.id
                                ? 'bg-[#E7C77A] text-[#1A251F] border-[#FFF3B0] font-bold'
                                : 'bg-[#223029] text-[#A8C2B0] border-[#385041]'
                            }`}
                          >
                            {a.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex-1 w-full space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {editingName ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={draftName}
                              onChange={(e) => setDraftName(e.target.value)}
                              maxLength={24}
                              className="px-2.5 py-1 rounded bg-[#131C17] border border-[#E7C77A] text-sm text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (draftName.trim()) {
                                  onRenameCreature(
                                    selectedCreature.id,
                                    draftName.trim()
                                  );
                                }
                                setEditingName(false);
                              }}
                              className="p-1.5 rounded bg-[#4A8E4B] text-white"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <h3 className="font-pixel text-lg text-[#FFE8A3]">
                              {selectedCreature.nickname}
                            </h3>
                            <button
                              type="button"
                              onClick={() => {
                                setDraftName(selectedCreature.nickname);
                                setEditingName(true);
                              }}
                              className="p-1 rounded hover:bg-[#2F4438] text-[#9EB7A6]"
                              title="Đổi tên"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <span className="font-mono text-xs px-2.5 py-1 rounded bg-[#15201A] border border-[#3B5444] text-[#CBE2D2]">
                          {activeSpecies.dexNumber} • {activeSpecies.name} • GĐ{' '}
                          {activeSpecies.stage}
                        </span>
                      </div>

                      <p className="text-xs text-[#BFD3C5] leading-relaxed">
                        {activeSpecies.description}
                      </p>

                      {/* Level & EXP */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                        <div className="bg-[#16201B] border border-[#344A3C] rounded-lg p-2">
                          <div className="text-[10px] text-[#8FA897]">HP</div>
                          <div className="font-mono text-sm font-bold text-[#7CE08A] tabular-nums">
                            {selectedCreature.hp}/{selectedCreature.maxHp}
                          </div>
                        </div>
                        <div className="bg-[#16201B] border border-[#344A3C] rounded-lg p-2">
                          <div className="text-[10px] text-[#8FA897]">ATK</div>
                          <div className="font-mono text-sm font-bold text-[#FF9F68] tabular-nums">
                            {selectedCreature.atk}
                          </div>
                        </div>
                        <div className="bg-[#16201B] border border-[#344A3C] rounded-lg p-2">
                          <div className="text-[10px] text-[#8FA897]">DEF</div>
                          <div className="font-mono text-sm font-bold text-[#74C0FC] tabular-nums">
                            {selectedCreature.def}
                          </div>
                        </div>
                        <div className="bg-[#16201B] border border-[#344A3C] rounded-lg p-2">
                          <div className="text-[10px] text-[#8FA897]">SPD</div>
                          <div className="font-mono text-sm font-bold text-[#FFE066] tabular-nums">
                            {selectedCreature.spd}
                          </div>
                        </div>
                      </div>

                      {/* Needs Gauges */}
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[#9EB7A6]">Độ no</span>
                            <span className="font-mono tabular-nums">
                              {liveHunger}%
                            </span>
                          </div>
                          <div className="h-2 bg-[#131C17] rounded overflow-hidden">
                            <div
                              className="h-full bg-[#F59F00]"
                              style={{ width: `${liveHunger}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[#9EB7A6]">Vui vẻ</span>
                            <span className="font-mono tabular-nums">
                              {selectedCreature.happiness}%
                            </span>
                          </div>
                          <div className="h-2 bg-[#131C17] rounded overflow-hidden">
                            <div
                              className="h-full bg-[#FF6B9D]"
                              style={{ width: `${selectedCreature.happiness}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[#9EB7A6]">Năng lượng</span>
                            <span className="font-mono tabular-nums">
                              {selectedCreature.energy}%
                            </span>
                          </div>
                          <div className="h-2 bg-[#131C17] rounded overflow-hidden">
                            <div
                              className="h-full bg-[#4DABF7]"
                              style={{ width: `${selectedCreature.energy}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* EXP & Skills */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                        <span className="font-mono text-[#A8E6A3] tabular-nums">
                          Lv.{selectedCreature.level} • EXP{' '}
                          {selectedCreature.xp}/
                          {getCreatureXpCap(selectedCreature.level)}{' '}
                          <span className="text-[10px] font-sans text-[#9EB7A6]">
                            (Đấu Tập / PvP để tăng EXP)
                          </span>
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {activeSpecies.skills.map((skill) => (
                            <span
                              key={skill}
                              className="px-2 py-0.5 rounded bg-[#16201B] border border-[#395041] text-[#D7E9D2] text-[11px]"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Care & Evolution Actions */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Feed Box */}
                    <div className="bg-[#18231D] border border-[#344A3C] rounded-xl p-3 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#FFE8A3]">
                        <Utensils className="w-4 h-4" />
                        Cho ăn hồi Độ no & Vui vẻ
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {foodItems.map((food) => {
                          const qty = state.inventory[food.id] || 0;
                          return (
                            <button
                              key={food.id}
                              type="button"
                              disabled={qty <= 0}
                              onClick={async () => {
                                setPreviewAnim('eat');
                                await onFeedCreature(selectedCreature.id, food.id);
                                setTimeout(() => setPreviewAnim(null), 1600);
                              }}
                              className="flex items-center gap-2 p-2 rounded-lg bg-[#223129] hover:bg-[#2B4035] disabled:opacity-40 border border-[#3D5747] text-left transition"
                            >
                              <ItemPixelCanvas itemId={food.id} size={24} />
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold truncate">
                                  {food.name}
                                </div>
                                <div className="text-[10px] font-mono text-[#9CE38D] tabular-nums">
                                  x{qty} • +{food.hungerRestore} No
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Interactions & Evolution Box */}
                    <div className="bg-[#18231D] border border-[#344A3C] rounded-xl p-3 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#A5D8FF] mb-2.5">
                          <Heart className="w-4 h-4" />
                          Chăm sóc & Khởi động
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewAnim('happy');
                              onInteractCreature(selectedCreature.id, 'pet');
                              setTimeout(() => setPreviewAnim(null), 1600);
                            }}
                            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#273930] hover:bg-[#314A3E] border border-[#456351] text-xs font-semibold whitespace-nowrap"
                          >
                            <Heart className="w-3.5 h-3.5 text-[#FF87B2]" />
                            Vuốt ve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewAnim('run');
                              onInteractCreature(selectedCreature.id, 'play');
                              setTimeout(() => setPreviewAnim(null), 1600);
                            }}
                            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#273930] hover:bg-[#314A3E] border border-[#456351] text-xs font-semibold whitespace-nowrap"
                          >
                            <Zap className="w-3.5 h-3.5 text-[#FFE066]" />
                            Chơi đùa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewAnim('sleep');
                              onInteractCreature(selectedCreature.id, 'sleep');
                              setTimeout(() => setPreviewAnim(null), 1800);
                            }}
                            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#273930] hover:bg-[#314A3E] border border-[#456351] text-xs font-semibold whitespace-nowrap"
                          >
                            <Moon className="w-3.5 h-3.5 text-[#91A7FF]" />
                            Nghỉ ngơi
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewAnim('attack');
                              onInteractCreature(selectedCreature.id, 'train');
                              setTimeout(() => setPreviewAnim(null), 1500);
                            }}
                            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#273930] hover:bg-[#314A3E] border border-[#456351] text-xs font-semibold whitespace-nowrap"
                          >
                            <Swords className="w-3.5 h-3.5 text-[#FFA94D]" />
                            Khởi động
                          </button>
                        </div>
                      </div>

                      {/* Battle Shortcut + Evolution Bar */}
                      <div className="space-y-2 pt-2 border-t border-[#2E4236]">
                        {onOpenBattle && (
                          <button
                            type="button"
                            onClick={() => onOpenBattle(selectedCreature.id)}
                            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#355540] hover:bg-[#426950] border border-[#E7C77A] text-[#FFE8A3] text-xs font-bold whitespace-nowrap transition"
                          >
                            <Swords className="w-4 h-4" />
                            Đưa {selectedCreature.nickname} vào Đấu Trường
                          </button>
                        )}
                        {evolveTarget ? (
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs">
                              <span className="text-[#9EB7A6]">
                                Tiến hóa kế tiếp:{' '}
                              </span>
                              <span className="font-semibold text-[#FFE8A3]">
                                {evolveTarget.name} (Lv.{activeSpecies.evolveLevel})
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!readyToEvolve}
                              onClick={() => setConfirmEvolveOpen(true)}
                              className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                                readyToEvolve
                                  ? 'bg-[#E7C77A] text-[#1A251F] hover:bg-[#F5D98E] shadow-md'
                                  : 'bg-[#26352C] text-[#6E8677] cursor-not-allowed'
                              }`}
                            >
                              {readyToEvolve
                                ? '★ Tiến hóa ngay'
                                : `Cần Lv.${activeSpecies.evolveLevel}`}
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-[#9CE38D]">
                            <Shield className="w-4 h-4" />
                            Đã đạt hình thái tiến hóa tối thượng!
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {subTab === 'dex' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['all', 'grass', 'fire', 'water_earth'] as const).map((el) => (
                    <button
                      key={el}
                      type="button"
                      onClick={() => setElementFilter(el)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                        elementFilter === el
                          ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                          : 'bg-[#17211C] border-[#344A3C] text-[#A8C2B0] hover:text-white'
                      }`}
                    >
                      {el === 'all' ? `Tất cả (${CREATURE_SPECIES.length})` : ELEMENT_LABELS[el]}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-[#9EB7A6]">
                  Đã khám phá {discoveredSpeciesIds.size}/{CREATURE_SPECIES.length} loài
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {CREATURE_SPECIES.filter(
                  (sp) => elementFilter === 'all' || sp.element === elementFilter
                ).map((sp) => {
                  const seen = discoveredSpeciesIds.has(sp.id);
                return (
                  <div
                    key={sp.id}
                    className={`p-3 rounded-xl border-2 flex gap-3 items-center ${
                      seen
                        ? 'bg-[#202E27] border-[#4A6B57]'
                        : 'bg-[#17211C] border-[#2C3C32] opacity-85'
                    }`}
                  >
                    <div
                      className={`shrink-0 ${
                        seen ? '' : 'brightness-50 contrast-125'
                      }`}
                    >
                      <CreaturePixelCanvas
                        speciesId={sp.id}
                        animState="idle"
                        size={60}
                        showAura={seen}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-pixel text-xs text-[#FFE8A3] truncate">
                          {sp.dexNumber} {sp.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#141D18] text-[#B7CBBF]">
                          GĐ {sp.stage}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#94B49F]">
                        {ELEMENT_LABELS[sp.element]} • HP {sp.baseStats.hp} / ATK{' '}
                        {sp.baseStats.atk}
                      </div>
                      <p className="text-[11px] text-[#C6D9CC] line-clamp-2">
                        {sp.description}
                      </p>
                      {sp.evolveLevel && (
                        <div className="text-[10px] text-[#E7C77A]">
                          Tiến hóa tại Lv.{sp.evolveLevel}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          )}

          {subTab === 'recruit' && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-[#16201B] border border-[#395041] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  Sức chứa Nhà Triki hiện tại:{' '}
                  <strong className="text-[#FFE8A3] font-mono">
                    {state.creatures.length}/{maxSlots}
                  </strong>
                </span>
                <span className="text-[#9EB7A6]">
                  Xây thêm Nhà Triki trên bản đồ (+3 chỗ/nhà) để chiêu mộ thêm đồng hành!
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'grass', 'fire', 'water_earth'] as const).map((el) => (
                  <button
                    key={el}
                    type="button"
                    onClick={() => setElementFilter(el)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                      elementFilter === el
                        ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                        : 'bg-[#17211C] border-[#344A3C] text-[#A8C2B0] hover:text-white'
                    }`}
                  >
                    {el === 'all' ? 'Tất cả hệ' : ELEMENT_LABELS[el]}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {CREATURE_SPECIES.filter(
                  (s) =>
                    Boolean(s.recruitCostCoins) &&
                    (elementFilter === 'all' || s.element === elementFilter)
                ).map((sp) => (
                  <div
                    key={sp.id}
                    className="p-4 rounded-xl bg-[#202E27] border-2 border-[#3E5848] flex flex-col items-center text-center gap-2.5"
                  >
                    <CreaturePixelCanvas
                      speciesId={sp.id}
                      animState="happy"
                      size={72}
                    />
                    <div>
                      <div className="font-pixel text-sm text-[#FFE8A3]">
                        {sp.dexNumber} {sp.name}
                      </div>
                      <div className="text-xs text-[#9EB7A6] mt-0.5">
                        {ELEMENT_LABELS[sp.element]}
                      </div>
                    </div>
                    <p className="text-xs text-[#C6D9CC]">{sp.description}</p>
                    <button
                      type="button"
                      onClick={() => onRecruitCreature(sp.id)}
                      className="w-full mt-auto py-2 px-3 rounded-lg bg-[#E7C77A] hover:bg-[#F3D78D] text-[#1A251F] font-bold text-xs whitespace-nowrap"
                    >
                      Chiêu mộ ({sp.recruitCostCoins} Coin)
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Confirm Evolution Modal */}
        {confirmEvolveOpen && selectedCreature && activeSpecies && evolveTarget && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-md bg-[#18231D] border-2 border-[#E7C77A] rounded-xl p-5 space-y-4 text-center">
              <h3 className="font-pixel text-base text-[#FFE8A3]">
                Xác Nhận Tiến Hóa
              </h3>
              <div className="flex items-center justify-center gap-4 py-2">
                <div className="flex flex-col items-center">
                  <CreaturePixelCanvas
                    speciesId={activeSpecies.id}
                    animState="evolution"
                    size={72}
                  />
                  <span className="text-xs mt-1 text-[#B7CBBF]">
                    {activeSpecies.name}
                  </span>
                </div>
                <ArrowRight className="w-6 h-6 text-[#E7C77A]" />
                <div className="flex flex-col items-center">
                  <CreaturePixelCanvas
                    speciesId={evolveTarget.id}
                    animState="level_up"
                    size={84}
                  />
                  <span className="text-xs font-bold mt-1 text-[#FFE8A3]">
                    {evolveTarget.name}
                  </span>
                </div>
              </div>
              <p className="text-xs text-[#C6D9CC] leading-relaxed">
                Tiến hóa sẽ nâng cấp vĩnh viễn hình thái, chỉ số chiến đấu và mở khóa kỹ năng mới cho{' '}
                <strong>{selectedCreature.nickname}</strong>. Không thể hoàn tác hoặc tiến hóa trùng lặp.
              </p>
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmEvolveOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#25342C] border border-[#456351] text-xs font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setConfirmEvolveOpen(false);
                    setPreviewAnim('evolution');
                    await onEvolveCreature(selectedCreature.id);
                    setTimeout(() => setPreviewAnim(null), 2600);
                  }}
                  className="px-5 py-2 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F] text-xs font-bold"
                >
                  Xác nhận tiến hóa!
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
