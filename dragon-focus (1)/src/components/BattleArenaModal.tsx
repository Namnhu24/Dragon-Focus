import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CREATURE_SPECIES,
  ELEMENT_LABELS,
  ISLAND_REGIONS,
  TRAINING_DAILY_COIN_CAP,
  TRAINING_DAILY_REWARD_WINS,
  getCreatureSpecies,
} from '../data/gameData';
import { getLocalDateString } from '../utils/storage';
import {
  BattleAction,
  BattleDifficulty,
  BattleFighter,
  BattleFormat,
  BattleMode,
  BattleState,
  chooseAiBattleAction,
  createBattleState,
  createFighterFromOwned,
  createFighterFromSpecies,
  executeBattleAction,
  generatePvpRival,
  getElementMultiplier,
  getPvpRankInfo,
} from '../services/battleEngine';
import { BattleCompletionInput } from '../services/gameApi';
import { CreatureAnimState, CreatureElement, GameState } from '../types/game';
import { soundEngine } from '../utils/audio';
import { CreaturePixelCanvas } from './PixelSpriteCanvas';
import {
  Award,
  Droplets,
  Flame,
  Heart,
  History,
  Leaf,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';

interface BattleArenaModalProps {
  state: GameState;
  initialCreatureId?: string | null;
  onClose: () => void;
  onCompleteBattle: (input: BattleCompletionInput) => {
    coinsEarned: number;
    xpPerCreature: number;
    eloDelta: number;
    leveledNames: string[];
  };
}

type ScreenPhase = 'SETUP' | 'PLAYING' | 'RESULT';

const DIFFICULTY_META: {
  id: BattleDifficulty;
  label: string;
  desc: string;
}[] = [
  { id: 'easy', label: 'Tập Sự', desc: 'Lực chiến 85% · 2 Coin' },
  { id: 'normal', label: 'Thử Thách', desc: 'Cân bằng 100% · 3 Coin' },
  { id: 'hard', label: 'Cao Thủ', desc: 'Lực chiến 112% · +35% EXP · 5 Coin' },
  { id: 'boss', label: 'Thủ Lĩnh', desc: 'Lực chiến 128% · +75% EXP · 7 Coin' },
];

export const BattleArenaModal: React.FC<BattleArenaModalProps> = ({
  state,
  initialCreatureId,
  onClose,
  onCompleteBattle,
}) => {
  const [phase, setPhase] = useState<ScreenPhase>('SETUP');
  const [mode, setMode] = useState<BattleMode>('training');
  const [format, setFormat] = useState<BattleFormat>('1v1');
  const [difficulty, setDifficulty] = useState<BattleDifficulty>('normal');

  // Player roster selection (for Training & Ranked PvP)
  const [selectedOwnedIds, setSelectedOwnedIds] = useState<string[]>(() => {
    if (
      initialCreatureId &&
      state.creatures.some((c) => c.id === initialCreatureId)
    ) {
      return [initialCreatureId];
    }
    return state.creatures[0] ? [state.creatures[0].id] : [];
  });

  // Training opponent pick
  const [trainingEnemyId, setTrainingEnemyId] = useState<string>('sa');
  const [enemyElementFilter, setEnemyElementFilter] = useState<
    'all' | CreatureElement
  >('all');

  // PvP Ranked rival state
  const battleStats = state.battleStats ?? {
    pvpRating: 1000,
    pvpWins: 0,
    pvpLosses: 0,
    pvpStreak: 0,
    trainingWins: 0,
  };
  const rankInfo = getPvpRankInfo(battleStats.pvpRating);
  const todayStr = getLocalDateString();
  const isTodayTraining = battleStats.trainingRewardDate === todayStr;
  const trainingCoinsUsedToday = isTodayTraining
    ? battleStats.trainingCoinsToday ?? 0
    : 0;
  const trainingWinsUsedToday = isTodayTraining
    ? battleStats.trainingWinsToday ?? 0
    : 0;
  const trainingCoinsLeft = Math.max(
    0,
    TRAINING_DAILY_COIN_CAP - trainingCoinsUsedToday
  );
  const trainingWinsLeft = Math.max(
    0,
    TRAINING_DAILY_REWARD_WINS - trainingWinsUsedToday
  );

  const selectedOwnedCreatures = useMemo(() => {
    const maxCount = format === '3v3' ? 3 : 1;
    const picked = selectedOwnedIds
      .map((id) => state.creatures.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    if (picked.length > 0) return picked.slice(0, maxCount);
    return state.creatures.slice(0, maxCount);
  }, [selectedOwnedIds, state.creatures, format]);

  const [rivalSeed, setRivalSeed] = useState(1);
  const pvpRival = useMemo(() => {
    void rivalSeed;
    return generatePvpRival(
      selectedOwnedCreatures,
      battleStats.pvpRating,
      format
    );
  }, [selectedOwnedCreatures, battleStats.pvpRating, format, rivalSeed]);

  // Local 2-Player PvP draft
  const [localLevel, setLocalLevel] = useState<number>(20);
  const [p1DraftIds, setP1DraftIds] = useState<string[]>([
    'hat_lua',
    'kien_lua',
    'nghe',
  ]);
  const [p2DraftIds, setP2DraftIds] = useState<string[]>([
    'sa',
    'cho_phu_quoc',
    'muoi',
  ]);
  const [draftTargetPlayer, setDraftTargetPlayer] = useState<'p1' | 'p2'>('p1');

  // Active battle state
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [p1Anim, setP1Anim] = useState<CreatureAnimState>('idle');
  const [p2Anim, setP2Anim] = useState<CreatureAnimState>('idle');
  const [lungeSide, setLungeSide] = useState<'p1' | 'p2' | null>(null);
  const [impactFx, setImpactFx] = useState<{
    id: string;
    targetSide: 'p1' | 'p2';
    element: CreatureElement;
    damage?: number;
    healed?: number;
    isCrit?: boolean;
    effectiveness: 'super' | 'resist' | 'neutral';
    actionType: 'basic' | 'tech' | 'special' | 'guard' | 'switch' | 'ko';
  } | null>(null);
  const [showFullLog, setShowFullLog] = useState(false);
  const [switchPickerOpen, setSwitchPickerOpen] = useState(false);
  const [rewardSummary, setRewardSummary] = useState<{
    won: boolean;
    coinsEarned: number;
    xpPerCreature: number;
    eloDelta: number;
    leveledNames: string[];
  } | null>(null);

  const timersRef = useRef<number[]>([]);
  const rewardClaimedRef = useRef(false);

  const clearAllTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  const toggleOwnedTriki = (id: string) => {
    const maxCount = format === '3v3' ? 3 : 1;
    if (maxCount === 1) {
      setSelectedOwnedIds([id]);
      return;
    }
    setSelectedOwnedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const handleToggleLocalDraftSpecies = (speciesId: string) => {
    const maxCount = format === '3v3' ? 3 : 1;
    const setter = draftTargetPlayer === 'p1' ? setP1DraftIds : setP2DraftIds;
    setter((prev) => {
      if (maxCount === 1) return [speciesId];
      if (prev.includes(speciesId)) {
        return prev.length > 1 ? prev.filter((x) => x !== speciesId) : prev;
      }
      if (prev.length >= 3) return [...prev.slice(1), speciesId];
      return [...prev, speciesId];
    });
  };

  const handleRandomizeLocalDraft = () => {
    const count = format === '3v3' ? 3 : 1;
    const pickN = () => {
      const shuffled = [...CREATURE_SPECIES].sort(() => Math.random() - 0.5);
      return shuffled.slice(0, count).map((s) => s.id);
    };
    setP1DraftIds(pickN());
    setP2DraftIds(pickN());
    soundEngine.playPop();
  };

  const startBattle = () => {
    clearAllTimers();
    rewardClaimedRef.current = false;
    setRewardSummary(null);
    setSwitchPickerOpen(false);
    setShowFullLog(false);
    setLungeSide(null);
    setImpactFx(null);
    setP1Anim('idle');
    setP2Anim('idle');

    if (mode === 'training') {
      const p1Team = selectedOwnedCreatures.map(createFighterFromOwned);
      if (p1Team.length === 0) return;
      const avgLv = Math.max(
        1,
        Math.round(p1Team.reduce((s, f) => s + f.level, 0) / p1Team.length)
      );

      let p2Team: BattleFighter[] = [];
      if (format === '1v1') {
        p2Team = [
          createFighterFromSpecies(trainingEnemyId, avgLv, difficulty, 'wild'),
        ];
      } else {
        const primarySp = getCreatureSpecies(trainingEnemyId);
        const others = CREATURE_SPECIES.filter((s) => s.id !== primarySp.id)
          .sort(() => Math.random() - 0.5)
          .slice(0, 2);
        p2Team = [primarySp, ...others].map((sp, i) =>
          createFighterFromSpecies(
            sp.id,
            Math.max(1, avgLv + (i === 0 ? 0 : -1)),
            difficulty,
            `wild_${i}`
          )
        );
      }

      const nextBattle = createBattleState({
        mode: 'training',
        format,
        difficulty,
        p1Name: state.profile.username,
        p2Name: format === '1v1' ? p2Team[0].name : 'Đội Triki Hoang Dã',
        p2Subtitle: `${
          DIFFICULTY_META.find((d) => d.id === difficulty)?.label ?? 'Đấu Tập'
        }`,
        p1Team,
        p2Team,
      });
      setBattle(nextBattle);
      setPhase('PLAYING');
      soundEngine.playPop();
      return;
    }

    if (mode === 'pvp_ranked') {
      const p1Team = selectedOwnedCreatures.map(createFighterFromOwned);
      if (p1Team.length === 0) return;

      const nextBattle = createBattleState({
        mode: 'pvp_ranked',
        format,
        difficulty: battleStats.pvpRating >= 1350 ? 'hard' : 'normal',
        p1Name: state.profile.username,
        p2Name: pvpRival.rivalName,
        p2Subtitle: `${pvpRival.rivalTitle} · ${pvpRival.rivalRating} Elo`,
        p2Rating: pvpRival.rivalRating,
        p1Team,
        p2Team: pvpRival.team,
      });
      setBattle(nextBattle);
      setPhase('PLAYING');
      soundEngine.playPop();
      return;
    }

    // Local 2-Player Hotseat PvP
    const count = format === '3v3' ? 3 : 1;
    const p1Ids = p1DraftIds.slice(0, count);
    const p2Ids = p2DraftIds.slice(0, count);
    const p1Team = p1Ids.map((id, i) =>
      createFighterFromSpecies(id, localLevel, 'normal', `p1_${i}`)
    );
    const p2Team = p2Ids.map((id, i) =>
      createFighterFromSpecies(id, localLevel, 'normal', `p2_${i}`)
    );
    const nextBattle = createBattleState({
      mode: 'pvp_local',
      format,
      difficulty: 'normal',
      p1Name: 'Người chơi 1',
      p2Name: 'Người chơi 2',
      p2Subtitle: `PvP Cùng Máy · Lv.${localLevel}`,
      p1Team,
      p2Team,
    });
    setBattle(nextBattle);
    setPhase('PLAYING');
    soundEngine.playPop();
  };

  const applyTurnVisualsAndSfx = (
    actorSide: 'p1' | 'p2',
    ev: BattleState['lastEvent']
  ) => {
    if (!ev) return;
    const setActorAnim = actorSide === 'p1' ? setP1Anim : setP2Anim;
    const setTargetAnim = actorSide === 'p1' ? setP2Anim : setP1Anim;
    const foeSide: 'p1' | 'p2' = actorSide === 'p1' ? 'p2' : 'p1';

    if (
      ev.actionType === 'basic' ||
      ev.actionType === 'tech' ||
      ev.actionType === 'special'
    ) {
      soundEngine.playAttack();
      setActorAnim('attack');
      setLungeSide(actorSide);
      scheduleTimeout(() => {
        setLungeSide(null);
        setTargetAnim('hurt');
        setImpactFx({
          id: ev.id,
          targetSide: foeSide,
          element: ev.actorElement ?? 'fire',
          damage: ev.damage,
          healed: ev.healed,
          isCrit: ev.isCrit,
          effectiveness: ev.effectiveness,
          actionType: ev.actionType,
        });
        soundEngine.playHit(ev.effectiveness === 'super');
      }, 150);
      scheduleTimeout(() => {
        setActorAnim('idle');
        setTargetAnim('idle');
      }, 540);
      scheduleTimeout(() => {
        setImpactFx((cur) => (cur?.id === ev.id ? null : cur));
      }, 760);
    } else if (ev.actionType === 'guard') {
      soundEngine.playGuard();
      setActorAnim('happy');
      setImpactFx({
        id: ev.id,
        targetSide: actorSide,
        element: ev.actorElement ?? 'water_earth',
        healed: ev.healed,
        effectiveness: 'neutral',
        actionType: 'guard',
      });
      scheduleTimeout(() => setActorAnim('idle'), 500);
      scheduleTimeout(() => {
        setImpactFx((cur) => (cur?.id === ev.id ? null : cur));
      }, 720);
    } else {
      soundEngine.playPop();
    }
  };

  const finalizeIfFinished = (nextBattle: BattleState) => {
    if (nextBattle.phase === 'PLAYING' || rewardClaimedRef.current) return;
    rewardClaimedRef.current = true;

    const won = nextBattle.winnerSide === 'p1';
    if (won) {
      setP1Anim('level_up');
      soundEngine.playChime();
    } else {
      setP2Anim('happy');
      soundEngine.playDefeat();
    }

    const avgEnemyLv = Math.max(
      1,
      Math.round(
        nextBattle.p2Team.reduce((s, f) => s + f.level, 0) /
          Math.max(1, nextBattle.p2Team.length)
      )
    );
    const participantIds = nextBattle.p1Team
      .map((f) => f.sourceCreatureId)
      .filter((id): id is string => Boolean(id));

    const summary = onCompleteBattle({
      mode: nextBattle.mode,
      difficulty: nextBattle.difficulty,
      won,
      participantCreatureIds: participantIds,
      enemyAverageLevel: avgEnemyLv,
      enemyCount: nextBattle.p2Team.length,
    });

    if (summary.coinsEarned > 0) {
      scheduleTimeout(() => soundEngine.playCoin(), 350);
    }

    scheduleTimeout(() => {
      setRewardSummary({
        won,
        ...summary,
      });
      setPhase('RESULT');
    }, 820);
  };

  const handlePerformAction = (action: BattleAction) => {
    if (!battle || battle.phase !== 'PLAYING') return;
    const side = battle.activeTurnSide;
    if (battle.mode !== 'pvp_local' && side !== 'p1') return;

    setSwitchPickerOpen(false);
    const { nextState, events } = executeBattleAction(battle, side, action);
    const mainEv = events[0];
    if (mainEv) {
      applyTurnVisualsAndSfx(side, mainEv);
    }
    setBattle(nextState);
    finalizeIfFinished(nextState);
  };

  // Automatic AI Turn for Training & Ranked PvP
  useEffect(() => {
    if (
      phase !== 'PLAYING' ||
      !battle ||
      battle.phase !== 'PLAYING' ||
      battle.mode === 'pvp_local' ||
      battle.activeTurnSide !== 'p2'
    ) {
      return;
    }

    const id = window.setTimeout(() => {
      const aiAction = chooseAiBattleAction(battle, 'p2');
      const { nextState, events } = executeBattleAction(battle, 'p2', aiAction);
      const mainEv = events[0];
      if (mainEv) {
        applyTurnVisualsAndSfx('p2', mainEv);
      }
      setBattle(nextState);
      finalizeIfFinished(nextState);
    }, 760);

    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, battle]);

  // Keyboard shortcuts during battle (1=Basic, 2=Tech, 3=Special, 4=Guard)
  useEffect(() => {
    if (phase !== 'PLAYING' || !battle || battle.phase !== 'PLAYING') return;
    const canAct =
      battle.mode === 'pvp_local' || battle.activeTurnSide === 'p1';
    if (!canAct) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const active =
        battle.activeTurnSide === 'p1'
          ? battle.p1Team[battle.p1Active]
          : battle.p2Team[battle.p2Active];
      if (!active) return;

      if (e.key === '1') {
        handlePerformAction({ type: 'basic' });
      } else if (e.key === '2' && active.techCooldown === 0) {
        handlePerformAction({ type: 'tech' });
      } else if (e.key === '3' && active.specialCooldown === 0) {
        handlePerformAction({ type: 'special' });
      } else if (e.key === '4') {
        handlePerformAction({ type: 'guard' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, battle]);

  const activeFighter =
    battle && battle.activeTurnSide === 'p1'
      ? battle.p1Team[battle.p1Active]
      : battle?.p2Team[battle.p2Active];
  const activeTeam =
    battle && battle.activeTurnSide === 'p1'
      ? battle.p1Team
      : battle?.p2Team ?? [];
  const activeIndex =
    battle && battle.activeTurnSide === 'p1'
      ? battle.p1Active
      : battle?.p2Active ?? 0;

  const p1Fighter = battle?.p1Team[battle.p1Active];
  const p2Fighter = battle?.p2Team[battle.p2Active];
  const canPlayerClick =
    Boolean(battle) &&
    battle?.phase === 'PLAYING' &&
    (battle?.mode === 'pvp_local' || battle?.activeTurnSide === 'p1');

  const filteredSpecies = useMemo(
    () =>
      CREATURE_SPECIES.filter(
        (sp) =>
          enemyElementFilter === 'all' || sp.element === enemyElementFilter
      ),
    [enemyElementFilter]
  );

  const selectedOwnedPower = useMemo(() => {
    const avgLv =
      selectedOwnedCreatures.reduce((s, c) => s + c.level, 0) /
      Math.max(1, selectedOwnedCreatures.length);
    return Math.round(avgLv);
  }, [selectedOwnedCreatures]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-5 backdrop-blur-xs">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-[#16211B] border-2 border-[#4B6855] rounded-xl shadow-2xl overflow-hidden text-[#F4F2E8]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#111914] border-b-2 border-[#395041]">
          <div className="flex items-center gap-2.5">
            <Swords className="w-5 h-5 text-[#E7C77A]" />
            <div>
              <h2 className="font-pixel text-base sm:text-lg text-[#F4F2E8]">
                Đấu Trường Trikimon
              </h2>
              <div className="text-xs text-[#9EB7A6] flex flex-wrap items-center gap-2">
                <span>{rankInfo.title}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#FFE8A3]">
                  {battleStats.pvpRating} Elo
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {battleStats.pvpWins}T / {battleStats.pvpLosses}B PvP
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {battleStats.trainingWins} trận Đấu Tập
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {phase === 'SETUP' && (
              <div className="flex items-center gap-1 p-1 bg-[#1C2A22] rounded-lg border border-[#354B3D]">
                <button
                  type="button"
                  onClick={() => setMode('training')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    mode === 'training'
                      ? 'bg-[#355540] text-[#FFE8A3]'
                      : 'text-[#B7CBBF] hover:text-white'
                  }`}
                >
                  Đấu Tập
                </button>
                <button
                  type="button"
                  onClick={() => setMode('pvp_ranked')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    mode === 'pvp_ranked'
                      ? 'bg-[#355540] text-[#FFE8A3]'
                      : 'text-[#B7CBBF] hover:text-white'
                  }`}
                >
                  PvP Đấu Hạng
                </button>
                <button
                  type="button"
                  onClick={() => setMode('pvp_local')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    mode === 'pvp_local'
                      ? 'bg-[#355540] text-[#FFE8A3]'
                      : 'text-[#B7CBBF] hover:text-white'
                  }`}
                >
                  PvP 2 Người
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                clearAllTimers();
                onClose();
              }}
              aria-label="Đóng"
              className="p-2 rounded-lg bg-[#25342C] hover:bg-[#31453A] border border-[#435E4D] text-[#D2E2D7]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* PHASE 1: SETUP */}
        {phase === 'SETUP' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Top Format & Rules Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#2F4437]">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#C6D9CC]">
                  Thể thức:
                </span>
                <div className="flex items-center gap-1 p-1 bg-[#111914] rounded-lg border border-[#344A3C]">
                  <button
                    type="button"
                    onClick={() => setFormat('1v1')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${
                      format === '1v1'
                        ? 'bg-[#E7C77A] text-[#1A251F]'
                        : 'text-[#B7CBBF] hover:text-white'
                    }`}
                  >
                    1 vs 1
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('3v3')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${
                      format === '3v3'
                        ? 'bg-[#E7C77A] text-[#1A251F]'
                        : 'text-[#B7CBBF] hover:text-white'
                    }`}
                  >
                    Đội 3 vs 3
                  </button>
                </div>
              </div>

              <div className="text-xs text-[#9EB7A6] flex items-center gap-2">
                <span>Tương khắc hệ:</span>
                <span className="text-[#8CE99A] font-semibold">Cỏ</span>
                <span aria-hidden="true">&gt;</span>
                <span className="text-[#74C0FC] font-semibold">Nước &amp; Đất</span>
                <span aria-hidden="true">&gt;</span>
                <span className="text-[#FFA94D] font-semibold">Lửa</span>
                <span aria-hidden="true">&gt;</span>
                <span className="text-[#8CE99A] font-semibold">Cỏ</span>
                <span className="text-[#E7C77A] font-mono">(x1.35)</span>
              </div>
            </div>

            {mode !== 'pvp_local' ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* Left: Player Triki Selection */}
                <div className="lg:col-span-5 bg-[#1D2A23] border border-[#385041] rounded-xl p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-pixel text-sm text-[#FFE8A3]">
                        Đội Triki Xuất Chiến ({selectedOwnedCreatures.length}/
                        {format === '3v3' ? 3 : 1})
                      </h3>
                      <span className="text-xs text-[#9EB7A6] font-mono tabular-nums">
                        TB Lv.{selectedOwnedPower}
                      </span>
                    </div>

                    <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                      {state.creatures.map((c) => {
                        const sp = getCreatureSpecies(c.speciesId);
                        const isPicked = selectedOwnedCreatures.some(
                          (x) => x.id === c.id
                        );
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleOwnedTriki(c.id)}
                            className={`w-full text-left flex items-center gap-3 p-2.5 rounded-xl border-2 transition ${
                              isPicked
                                ? 'bg-[#2A4234] border-[#E7C77A]'
                                : 'bg-[#17221C] border-[#314639] hover:border-[#52735E]'
                            }`}
                          >
                            <CreaturePixelCanvas
                              speciesId={c.speciesId}
                              animState={isPicked ? 'happy' : 'idle'}
                              size={44}
                              showAura={isPicked}
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-sm truncate text-[#F4F2E8]">
                                  {c.nickname}
                                </span>
                                <span className="font-mono text-xs text-[#FFE8A3] tabular-nums">
                                  Lv.{c.level}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#9EB7A6] flex items-center gap-1.5 mt-0.5">
                                <span>{ELEMENT_LABELS[sp.element]}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  HP {c.maxHp} / ATK {c.atk} / SPD {c.spd}
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#2E4236] flex items-center justify-between gap-3">
                    <div className="text-xs text-[#B7CBBF]">
                      {mode === 'training' ? (
                        <div>
                          <div>
                            Ưu tiên cày{' '}
                            <strong className="text-[#8CE99A]">EXP</strong> · Hôm nay còn{' '}
                            <span className="font-mono text-[#FFE8A3] tabular-nums">
                              {trainingCoinsLeft}/{TRAINING_DAILY_COIN_CAP} Coin
                            </span>{' '}
                            (
                            <span className="font-mono tabular-nums">
                              {trainingWinsLeft}/{TRAINING_DAILY_REWARD_WINS}
                            </span>{' '}
                            trận thưởng)
                          </div>
                          {trainingCoinsLeft === 0 || trainingWinsLeft === 0 ? (
                            <div className="text-[11px] text-[#9EB7A6]">
                              Đã hết Coin Đấu Tập hôm nay (vẫn nhận đủ EXP; kiếm Coin qua Focus hoặc PvP Hạng).
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        'Thắng PvP tăng Điểm Elo, Coin & Thức ăn Triki'
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={selectedOwnedCreatures.length === 0}
                      onClick={startBattle}
                      className="px-4 py-2.5 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] disabled:opacity-40 text-[#1A251F] font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5"
                    >
                      <Swords className="w-4 h-4" />
                      {mode === 'training' ? 'Bắt đầu Đấu Tập' : 'Vào Trận PvP'}
                    </button>
                  </div>
                </div>

                {/* Right: Opponent Selection (Training vs PvP Ranked) */}
                <div className="lg:col-span-7 bg-[#1D2A23] border border-[#385041] rounded-xl p-4 flex flex-col gap-3">
                  {mode === 'training' ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-pixel text-sm text-[#A5D8FF]">
                          Chọn Triki Đối Thủ Đấu Tập
                        </h3>
                        <div className="flex flex-wrap items-center gap-1">
                          {(['all', 'grass', 'fire', 'water_earth'] as const).map(
                            (el) => (
                              <button
                                key={el}
                                type="button"
                                onClick={() => setEnemyElementFilter(el)}
                                className={`px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap shrink-0 ${
                                  enemyElementFilter === el
                                    ? 'bg-[#355540] border-[#E7C77A] text-[#FFE8A3]'
                                    : 'bg-[#15201A] border-[#314639] text-[#9EB7A6] hover:text-white'
                                }`}
                              >
                                {el === 'all' ? 'Tất cả' : ELEMENT_LABELS[el]}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {/* Difficulty picker */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {DIFFICULTY_META.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setDifficulty(d.id)}
                            className={`p-2 rounded-lg border text-left transition ${
                              difficulty === d.id
                                ? 'bg-[#2C4637] border-[#E7C77A] text-[#FFE8A3]'
                                : 'bg-[#15201A] border-[#314639] text-[#B7CBBF] hover:border-[#4F6E5B]'
                            }`}
                          >
                            <div className="text-xs font-bold">{d.label}</div>
                            <div className="text-[10px] text-[#9EB7A6] mt-0.5">
                              {d.desc}
                            </div>
                          </button>
                        ))}
                      </div>

                      {/* Island quick presets */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-[#9EB7A6]">Gợi ý theo đảo:</span>
                        {ISLAND_REGIONS.map((reg) => {
                          const sampleId = reg.wildCreatureIds[0];
                          return (
                            <button
                              key={reg.id}
                              type="button"
                              onClick={() => setTrainingEnemyId(sampleId)}
                              className="px-2 py-1 rounded bg-[#15201A] hover:bg-[#24352B] border border-[#32463A] text-[11px] text-[#CBE2D2] whitespace-nowrap"
                            >
                              {reg.name}
                            </button>
                          );
                        })}
                      </div>

                      {/* Grid of 42 Triki */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[235px] overflow-y-auto pr-1">
                        {filteredSpecies.map((sp) => {
                          const isSelected = trainingEnemyId === sp.id;
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() => setTrainingEnemyId(sp.id)}
                              className={`p-2 rounded-xl border text-left flex items-center gap-2 transition ${
                                isSelected
                                  ? 'bg-[#2C4637] border-[#E7C77A]'
                                  : 'bg-[#15201A] border-[#2E4236] hover:border-[#4C6B57]'
                              }`}
                            >
                              <CreaturePixelCanvas
                                speciesId={sp.id}
                                animState={isSelected ? 'attack' : 'idle'}
                                size={36}
                                showAura={false}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold truncate text-[#FFE8A3]">
                                  {sp.name}
                                </div>
                                <div className="text-[10px] text-[#9EB7A6] truncate">
                                  {sp.dexNumber} · {ELEMENT_LABELS[sp.element]}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    /* PvP Ranked Rival Matchmaking Card */
                    <div className="flex-1 flex flex-col justify-between gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs text-[#9EB7A6]">
                            Đối thủ ghép cặp theo hạng
                          </div>
                          <h3 className="font-pixel text-base text-[#FFE8A3] mt-0.5">
                            {pvpRival.rivalName}
                          </h3>
                          <div className="text-xs text-[#B7CBBF] mt-0.5">
                            {pvpRival.rivalTitle} ·{' '}
                            <span className="font-mono text-[#74C0FC] tabular-nums">
                              {pvpRival.rivalRating} Elo
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setRivalSeed((s) => s + 1)}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#24352B] hover:bg-[#31483B] border border-[#496A56] text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Tìm đối thủ khác
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {pvpRival.team.map((foe) => (
                          <div
                            key={foe.uid}
                            className="p-3 rounded-xl bg-[#15201A] border border-[#344A3C] flex flex-col items-center text-center gap-2"
                          >
                            <CreaturePixelCanvas
                              speciesId={foe.speciesId}
                              animState="idle"
                              size={64}
                              facing="left"
                            />
                            <div>
                              <div className="font-pixel text-xs text-[#FFE8A3]">
                                {foe.name}
                              </div>
                              <div className="text-[11px] text-[#9EB7A6] mt-0.5">
                                {foe.dexNumber} · {ELEMENT_LABELS[foe.element]}
                              </div>
                              <div className="font-mono text-xs text-[#A5D8FF] tabular-nums mt-1">
                                Lv.{foe.level} · HP {foe.maxHp} · ATK {foe.atk}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="p-3 rounded-xl bg-[#15201A] border border-[#314639] flex flex-wrap items-center justify-between gap-2 text-xs text-[#C6D9CC]">
                        <div className="flex items-center gap-2">
                          <Trophy className="w-4 h-4 text-[#FFE066]" />
                          <span>
                            Chuỗi thắng PvP hiện tại:{' '}
                            <strong className="font-mono text-[#FFE8A3]">
                              {battleStats.pvpStreak}
                            </strong>
                          </span>
                        </div>
                        {rankInfo.nextThreshold && (
                          <span className="text-[#9EB7A6] font-mono tabular-nums">
                            Mốc kế tiếp: {rankInfo.nextThreshold} Elo
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Local 2-Player Hotseat Draft */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#1D2A23] border border-[#385041] rounded-xl p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Users className="w-4 h-4 text-[#74C0FC]" />
                    <span className="text-xs font-semibold">
                      Chọn đội cho:
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftTargetPlayer('p1')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap ${
                        draftTargetPlayer === 'p1'
                          ? 'bg-[#2C4637] border-[#69DB7C] text-[#D3F9D8]'
                          : 'bg-[#15201A] border-[#32463A] text-[#9EB7A6]'
                      }`}
                    >
                      Người chơi 1 ({p1DraftIds.slice(0, format === '3v3' ? 3 : 1).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftTargetPlayer('p2')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap ${
                        draftTargetPlayer === 'p2'
                          ? 'bg-[#3D2727] border-[#FFA8A8] text-[#FFE3E3]'
                          : 'bg-[#15201A] border-[#32463A] text-[#9EB7A6]'
                      }`}
                    >
                      Người chơi 2 ({p2DraftIds.slice(0, format === '3v3' ? 3 : 1).length})
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[#9EB7A6]">Cấp cân bằng:</span>
                    {[16, 36, 50].map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => setLocalLevel(lv)}
                        className={`px-2.5 py-1 rounded-md font-mono text-xs font-bold border ${
                          localLevel === lv
                            ? 'bg-[#E7C77A] border-[#FFF3B0] text-[#1A251F]'
                            : 'bg-[#15201A] border-[#32463A] text-[#B7CBBF]'
                        }`}
                      >
                        Lv.{lv}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleRandomizeLocalDraft}
                      className="px-3 py-1.5 rounded-lg bg-[#24352B] hover:bg-[#31483B] border border-[#496A56] text-xs font-semibold whitespace-nowrap"
                    >
                      Ngẫu nhiên 2 đội
                    </button>
                    <button
                      type="button"
                      onClick={startBattle}
                      className="px-4 py-1.5 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F] text-xs font-bold whitespace-nowrap flex items-center gap-1.5"
                    >
                      <Swords className="w-4 h-4" />
                      Bắt đầu PvP
                    </button>
                  </div>
                </div>

                {/* Preview Both Sides */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-[#1A2820] border border-[#487556] flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#9CE38D]">
                        Đội Người chơi 1
                      </div>
                      <div className="text-xs text-[#C6D9CC] mt-0.5">
                        {p1DraftIds
                          .slice(0, format === '3v3' ? 3 : 1)
                          .map((id) => getCreatureSpecies(id).name)
                          .join(' · ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {p1DraftIds
                        .slice(0, format === '3v3' ? 3 : 1)
                        .map((id, i) => (
                          <CreaturePixelCanvas
                            key={`${id}_${i}`}
                            speciesId={id}
                            size={40}
                            showAura={false}
                          />
                        ))}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#291E1E] border border-[#754848] flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#FFA8A8]">
                        Đội Người chơi 2
                      </div>
                      <div className="text-xs text-[#E2C6C6] mt-0.5">
                        {p2DraftIds
                          .slice(0, format === '3v3' ? 3 : 1)
                          .map((id) => getCreatureSpecies(id).name)
                          .join(' · ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {p2DraftIds
                        .slice(0, format === '3v3' ? 3 : 1)
                        .map((id, i) => (
                          <CreaturePixelCanvas
                            key={`${id}_${i}`}
                            speciesId={id}
                            size={40}
                            facing="left"
                            showAura={false}
                          />
                        ))}
                    </div>
                  </div>
                </div>

                {/* All 42 Triki picker */}
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-[250px] overflow-y-auto pr-1">
                  {CREATURE_SPECIES.map((sp) => {
                    const activePool =
                      draftTargetPlayer === 'p1'
                        ? p1DraftIds.slice(0, format === '3v3' ? 3 : 1)
                        : p2DraftIds.slice(0, format === '3v3' ? 3 : 1);
                    const picked = activePool.includes(sp.id);
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => handleToggleLocalDraftSpecies(sp.id)}
                        className={`p-2 rounded-xl border text-left flex items-center gap-2 transition ${
                          picked
                            ? 'bg-[#2C4637] border-[#E7C77A]'
                            : 'bg-[#17221C] border-[#2E4236] hover:border-[#4C6B57]'
                        }`}
                      >
                        <CreaturePixelCanvas
                          speciesId={sp.id}
                          size={32}
                          showAura={false}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold truncate text-[#FFE8A3]">
                            {sp.name}
                          </div>
                          <div className="text-[10px] text-[#9EB7A6] truncate">
                            {ELEMENT_LABELS[sp.element]}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* PHASE 2: PLAYING — Classic Scenic 2D RPG Duel Stage */}
        {phase === 'PLAYING' && battle && p1Fighter && p2Fighter && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 flex flex-col gap-2.5">
            {/* Skewed RPG Top Match Strip */}
            <div className="relative flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[#2D4573] via-[#3A658E] to-[#23526B] border-2 border-[#7EB6D9]/70 shadow-md text-xs">
              <div className="flex items-center gap-2.5">
                <span className="font-pixel text-xs sm:text-sm text-[#FFF6CC] tracking-wide drop-shadow">
                  Trận Chiến Trikimon
                </span>
                <span className="font-mono font-bold text-[#FFE066] tabular-nums">
                  Lượt {battle.turnNumber}
                </span>
                <span aria-hidden="true" className="text-white/50">·</span>
                <span
                  className={
                    battle.activeTurnSide === 'p1'
                      ? 'text-[#B2F2BB] font-bold'
                      : 'text-[#FFC9C9] font-bold'
                  }
                >
                  {battle.activeTurnSide === 'p1'
                    ? `Lượt ${battle.p1Name}`
                    : battle.mode === 'pvp_local'
                    ? `Lượt ${battle.p2Name}`
                    : `${battle.p2Name} đang ra đòn...`}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[#E6F2FA]">
                <span className="hidden sm:inline text-[11px] opacity-90">
                  {battle.p2Subtitle}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearAllTimers();
                    setPhase('SETUP');
                  }}
                  className="px-2.5 py-1 rounded bg-[#1A2938]/85 hover:bg-[#24394F] border border-[#7CA4C4]/60 text-[#F1F7FC] text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  Rút lui
                </button>
              </div>
            </div>

            {/* Unified Illustrated Pixel Savanna / Volcano Battlefield Stage */}
            <div className="relative w-full h-[285px] sm:h-[335px] rounded-xl overflow-hidden border-2 border-[#6B5428] shadow-xl select-none bg-[#E6B856]">
              {/* Painted Pixel Savanna + Volcano Sunrise Scenery */}
              <svg
                viewBox="0 0 800 360"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="trikiSky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#D7A144" />
                    <stop offset="45%" stopColor="#F2C864" />
                    <stop offset="100%" stopColor="#FAE49C" />
                  </linearGradient>
                  <linearGradient id="trikiGround" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E1B52D" />
                    <stop offset="55%" stopColor="#F1C832" />
                    <stop offset="100%" stopColor="#D4A61E" />
                  </linearGradient>
                  <radialGradient id="trikiSun" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#FFFBE6" stopOpacity="0.95" />
                    <stop offset="55%" stopColor="#FFF3B0" stopOpacity="0.5" />
                    <stop offset="100%" stopColor="#F5C756" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Sky */}
                <rect x="0" y="0" width="800" height="215" fill="url(#trikiSky)" />
                {/* Glowing Sunrise Sun */}
                <circle cx="150" cy="86" r="72" fill="url(#trikiSun)" />
                <circle cx="150" cy="86" r="34" fill="#FFF7CC" opacity="0.88" />

                {/* Distant Mountain Ridges */}
                <path
                  d="M0 198 L95 152 L215 186 L345 148 L480 185 L620 144 L735 174 L800 154 L800 218 L0 218 Z"
                  fill="#B8985A"
                  opacity="0.72"
                />

                {/* Central Volcano Peak */}
                <path
                  d="M210 206 L345 34 L388 30 L422 34 L568 206 Z"
                  fill="#8B7553"
                />
                <path
                  d="M345 34 L388 30 L422 34 L455 206 L360 206 Z"
                  fill="#786446"
                  opacity="0.65"
                />
                <path
                  d="M356 26 Q386 14 416 26 Q396 36 376 32 Z"
                  fill="#D6C2A3"
                  opacity="0.45"
                />

                {/* Savanna Horizon Trees & Bushes */}
                <rect x="85" y="156" width="8" height="40" fill="#7D6234" />
                <ellipse cx="89" cy="148" rx="44" ry="15" fill="#B68B3C" />
                <ellipse cx="102" cy="154" rx="30" ry="11" fill="#9E762E" />

                <rect x="664" y="132" width="11" height="62" fill="#6F572D" />
                <ellipse cx="668" cy="122" rx="58" ry="19" fill="#9A7E35" />
                <ellipse cx="690" cy="130" rx="42" ry="13" fill="#7B6A2B" />

                <path
                  d="M0 204 Q55 186 115 202 Q175 188 235 205 Q295 190 365 204 Q440 190 515 205 Q595 186 675 202 Q740 188 800 202 L800 216 L0 216 Z"
                  fill="#7D722D"
                />

                {/* Savanna Dusty Battle Ground */}
                <rect x="0" y="205" width="800" height="155" fill="url(#trikiGround)" />

                {/* Subtle Grass Tufts */}
                <path d="M120 245 l4 -10 l4 10 M126 245 l5 -8 l3 8" stroke="#A6871A" strokeWidth="2" fill="none" />
                <path d="M460 232 l4 -9 l4 9 M615 310 l5 -11 l4 11" stroke="#A6871A" strokeWidth="2" fill="none" />

                {/* Bottom Foreground Grass Silhouettes */}
                <path
                  d="M0 360 L14 316 L24 352 L36 322 L46 355 L58 312 L72 360 Z"
                  fill="#524A16"
                />
                <path
                  d="M735 360 L748 314 L760 352 L772 320 L784 354 L796 318 L800 360 Z"
                  fill="#524A16"
                />
              </svg>

              {/* Bottom-Left Player 1 Shadow Pad & Fighter */}
              <div
                className={`absolute left-[18%] sm:left-[21%] bottom-[11%] flex flex-col items-center transition-transform duration-200 ${
                  lungeSide === 'p1'
                    ? 'translate-x-10 -translate-y-4 scale-105'
                    : p1Anim === 'hurt'
                    ? '-translate-x-2'
                    : ''
                }`}
              >
                {/* Ground Pad */}
                <div
                  className="absolute -bottom-3 w-36 sm:w-44 h-11 sm:h-14 rounded-full pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(ellipse at center, rgba(56,43,14,0.86) 0%, rgba(74,58,18,0.58) 55%, rgba(74,58,18,0) 78%)',
                  }}
                />
                <div className="relative z-10">
                  <CreaturePixelCanvas
                    speciesId={p1Fighter.speciesId}
                    animState={p1Anim}
                    facing="right"
                    size={128}
                    variant="square"
                    showAura={false}
                    className="sm:scale-110"
                  />
                  {/* Guard Shield Visual */}
                  {p1Fighter.guarding && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-1 rounded-full border-2 border-[#74C0FC]/80 bg-[#74C0FC]/15 animate-pulse"
                    />
                  )}
                </div>

                {/* Impact VFX Burst & Floating Numbers on P1 */}
                {impactFx && impactFx.targetSide === 'p1' && (
                  <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                    {impactFx.actionType !== 'guard' && (
                      <ElementImpactBurst element={impactFx.element} />
                    )}
                    <div className="absolute -top-6 flex flex-col items-center">
                      {impactFx.damage !== undefined && (
                        <span
                          className={`font-pixel text-lg sm:text-xl drop-shadow-[0_2px_2px_rgba(0,0,0,0.95)] ${
                            impactFx.isCrit
                              ? 'text-[#FFE066]'
                              : impactFx.effectiveness === 'super'
                              ? 'text-[#FFA94D]'
                              : 'text-white'
                          }`}
                        >
                          -{impactFx.damage}
                          {impactFx.isCrit ? '!' : ''}
                        </span>
                      )}
                      {impactFx.healed !== undefined && impactFx.healed > 0 && (
                        <span className="font-pixel text-sm text-[#8CE99A] drop-shadow-[0_2px_2px_rgba(0,0,0,0.95)]">
                          +{impactFx.healed} HP
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Top-Right Opponent Shadow Pad & Fighter */}
              <div
                className={`absolute right-[17%] sm:right-[20%] top-[24%] sm:top-[22%] flex flex-col items-center transition-transform duration-200 ${
                  lungeSide === 'p2'
                    ? '-translate-x-10 translate-y-4 scale-105'
                    : p2Anim === 'hurt'
                    ? 'translate-x-2'
                    : ''
                }`}
              >
                {/* Ground Pad */}
                <div
                  className="absolute -bottom-3 w-36 sm:w-44 h-11 sm:h-14 rounded-full pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(ellipse at center, rgba(56,43,14,0.82) 0%, rgba(74,58,18,0.52) 55%, rgba(74,58,18,0) 78%)',
                  }}
                />
                <div className="relative z-10">
                  <CreaturePixelCanvas
                    speciesId={p2Fighter.speciesId}
                    animState={p2Anim}
                    facing="left"
                    size={122}
                    variant="square"
                    showAura={false}
                    className="sm:scale-110"
                  />
                  {p2Fighter.guarding && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-1 rounded-full border-2 border-[#74C0FC]/80 bg-[#74C0FC]/15 animate-pulse"
                    />
                  )}
                </div>

                {/* Impact VFX Burst & Floating Numbers on P2 */}
                {impactFx && impactFx.targetSide === 'p2' && (
                  <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                    {impactFx.actionType !== 'guard' && (
                      <ElementImpactBurst element={impactFx.element} />
                    )}
                    <div className="absolute -top-6 flex flex-col items-center">
                      {impactFx.damage !== undefined && (
                        <span
                          className={`font-pixel text-lg sm:text-xl drop-shadow-[0_2px_2px_rgba(0,0,0,0.95)] ${
                            impactFx.isCrit
                              ? 'text-[#FFE066]'
                              : impactFx.effectiveness === 'super'
                              ? 'text-[#FFA94D]'
                              : 'text-white'
                          }`}
                        >
                          -{impactFx.damage}
                          {impactFx.isCrit ? '!' : ''}
                        </span>
                      )}
                      {impactFx.healed !== undefined && impactFx.healed > 0 && (
                        <span className="font-pixel text-sm text-[#8CE99A] drop-shadow-[0_2px_2px_rgba(0,0,0,0.95)]">
                          +{impactFx.healed} HP
                        </span>
                      )}
                      {impactFx.effectiveness === 'super' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#9F2418]/90 text-[10px] font-bold text-[#FFE8A3]">
                          KHẮC CHẾ!
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* LEFT EDGE HUD: Vertical HP Bar + Element Badges + 2x3 Squad Grid */}
              <div className="absolute left-2 sm:left-3 top-2.5 bottom-2.5 flex flex-col justify-between items-start z-20 pointer-events-auto">
                {/* Fighter Identity Plate + Vertical Bar + Element Tile */}
                <div className="flex flex-col items-start gap-1">
                  <div className="px-2 py-1 rounded bg-[#141D17]/90 border border-[#5C7C66] shadow text-[11px] leading-tight">
                    <div className="font-pixel text-[#FFE8A3] flex items-center gap-1.5">
                      <span>{p1Fighter.name}</span>
                      <span className="font-mono text-[10px] text-[#B2F2BB]">
                        Lv.{p1Fighter.level}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-[#DCEADF] tabular-nums">
                      HP {p1Fighter.hp}/{p1Fighter.maxHp}
                      {p1Fighter.guarding ? ' · Thủ' : ''}
                      {p1Fighter.charged ? ' · Tụ lực' : ''}
                    </div>
                  </div>

                  <div className="flex items-end gap-1.5">
                    {/* Vertical HP Bar */}
                    <div className="flex flex-col items-center">
                      <div className="w-5 h-5 rounded-xs bg-[#262E36] border border-[#DCE5DF] flex items-center justify-center mb-0.5 shadow">
                        <Heart className="w-3 h-3 text-[#69DB7C] fill-[#69DB7C]" />
                      </div>
                      <div
                        className="w-4 sm:w-5 h-28 sm:h-36 bg-[#181C20]/95 border-2 border-[#E3ECE6] rounded-xs p-0.5 flex flex-col justify-end shadow-md"
                        role="progressbar"
                        aria-valuenow={p1Fighter.hp}
                        aria-valuemin={0}
                        aria-valuemax={p1Fighter.maxHp}
                      >
                        <div
                          className={`w-full transition-all duration-300 ${
                            p1Fighter.hp > p1Fighter.maxHp * 0.5
                              ? 'bg-[#2ECC71]'
                              : p1Fighter.hp > p1Fighter.maxHp * 0.25
                              ? 'bg-[#F59F00]'
                              : 'bg-[#FA5252]'
                          }`}
                          style={{
                            height: `${Math.max(
                              0,
                              Math.round((p1Fighter.hp / p1Fighter.maxHp) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    {/* Stacked Element / Trait Tiles */}
                    <div className="flex flex-col gap-1 pb-0.5">
                      <ElementSquareBadge element={p1Fighter.element} />
                      {p1Fighter.charged && (
                        <div
                          title="Đang tụ lực (+25% sát thương đòn tới)"
                          className="w-7 h-7 rounded-xs border-2 border-[#FFF3B0] bg-[#B45309] flex items-center justify-center shadow"
                        >
                          <Zap className="w-4 h-4 text-[#FFE066]" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2x3 Squad Box Grid (Bottom-Left) */}
                <div className="grid grid-cols-2 gap-1 bg-[#735C22]/55 p-1 rounded border border-[#A98838]">
                  {Array.from({ length: 6 }).map((_, idx) => {
                    const mate = battle.p1Team[idx];
                    const isActive = idx === battle.p1Active;
                    const canSwitchTo =
                      Boolean(mate) &&
                      mate.hp > 0 &&
                      !isActive &&
                      canPlayerClick &&
                      battle.activeTurnSide === 'p1';
                    return (
                      <button
                        key={mate ? mate.uid : `p1_slot_${idx}`}
                        type="button"
                        disabled={!canSwitchTo}
                        onClick={() => {
                          if (canSwitchTo) {
                            handlePerformAction({
                              type: 'switch',
                              targetIndex: idx,
                            });
                          }
                        }}
                        title={
                          mate
                            ? `${mate.name} (${mate.hp}/${mate.maxHp} HP)${
                                canSwitchTo ? ' — Nhấn để đổi ra sân' : ''
                              }`
                            : 'Ô trống'
                        }
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xs border-2 flex items-center justify-center relative transition ${
                          !mate
                            ? 'bg-[#6F5924]/70 border-[#9B7D34]/80 opacity-65'
                            : mate.hp <= 0
                            ? 'bg-[#2B1B1D] border-[#61383D] opacity-60'
                            : isActive
                            ? 'bg-[#2A4234] border-[#FFE066] ring-1 ring-[#FFE066]'
                            : canSwitchTo
                            ? 'bg-[#223329] border-[#A98838] hover:border-[#FFE8A3] cursor-pointer'
                            : 'bg-[#223329] border-[#A98838]'
                        }`}
                      >
                        {mate && (
                          <CreaturePixelCanvas
                            speciesId={mate.speciesId}
                            size={22}
                            showAura={false}
                          />
                        )}
                        {mate && mate.hp <= 0 && (
                          <span className="absolute inset-0 flex items-center justify-center font-bold text-xs text-[#FF8787]">
                            ×
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* RIGHT EDGE HUD: Vertical HP Bar + Element Badges + 2x3 Squad Grid */}
              <div className="absolute right-2 sm:right-3 top-2.5 bottom-2.5 flex flex-col justify-between items-end z-20 pointer-events-auto">
                {/* Opponent Identity Plate + Element Tile + Vertical Bar */}
                <div className="flex flex-col items-end gap-1">
                  <div className="px-2 py-1 rounded bg-[#1E1518]/90 border border-[#7C505A] shadow text-[11px] leading-tight text-right">
                    <div className="font-pixel text-[#FFD8A8] flex items-center justify-end gap-1.5">
                      <span className="font-mono text-[10px] text-[#FFC9C9]">
                        Lv.{p2Fighter.level}
                      </span>
                      <span>{p2Fighter.name}</span>
                    </div>
                    <div className="font-mono text-[10px] text-[#EFE0E3] tabular-nums">
                      HP {p2Fighter.hp}/{p2Fighter.maxHp}
                      {p2Fighter.guarding ? ' · Thủ' : ''}
                      {p2Fighter.charged ? ' · Tụ lực' : ''}
                    </div>
                  </div>

                  <div className="flex items-end gap-1.5">
                    {/* Stacked Element / Trait Tiles */}
                    <div className="flex flex-col gap-1 pb-0.5">
                      <ElementSquareBadge element={p2Fighter.element} />
                      {p2Fighter.charged && (
                        <div
                          title="Đang tụ lực (+25% sát thương đòn tới)"
                          className="w-7 h-7 rounded-xs border-2 border-[#FFF3B0] bg-[#B45309] flex items-center justify-center shadow"
                        >
                          <Zap className="w-4 h-4 text-[#FFE066]" />
                        </div>
                      )}
                    </div>

                    {/* Vertical HP Bar */}
                    <div className="flex flex-col items-center">
                      <div className="w-5 h-5 rounded-xs bg-[#2A1D21] border border-[#E6DADF] flex items-center justify-center mb-0.5 shadow">
                        <Heart className="w-3 h-3 text-[#FF6B6B] fill-[#FF6B6B]" />
                      </div>
                      <div
                        className="w-4 sm:w-5 h-28 sm:h-36 bg-[#181C20]/95 border-2 border-[#E6E0E2] rounded-xs p-0.5 flex flex-col justify-end shadow-md"
                        role="progressbar"
                        aria-valuenow={p2Fighter.hp}
                        aria-valuemin={0}
                        aria-valuemax={p2Fighter.maxHp}
                      >
                        <div
                          className={`w-full transition-all duration-300 ${
                            p2Fighter.hp > p2Fighter.maxHp * 0.5
                              ? 'bg-[#2ECC71]'
                              : p2Fighter.hp > p2Fighter.maxHp * 0.25
                              ? 'bg-[#F59F00]'
                              : 'bg-[#FA5252]'
                          }`}
                          style={{
                            height: `${Math.max(
                              0,
                              Math.round((p2Fighter.hp / p2Fighter.maxHp) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2x3 Squad Box Grid (Bottom-Right) */}
                <div className="grid grid-cols-2 gap-1 bg-[#735C22]/55 p-1 rounded border border-[#A98838]">
                  {Array.from({ length: 6 }).map((_, idx) => {
                    const mate = battle.p2Team[idx];
                    const isActive = idx === battle.p2Active;
                    const canSwitchTo =
                      battle.mode === 'pvp_local' &&
                      Boolean(mate) &&
                      mate.hp > 0 &&
                      !isActive &&
                      battle.activeTurnSide === 'p2';
                    return (
                      <button
                        key={mate ? mate.uid : `p2_slot_${idx}`}
                        type="button"
                        disabled={!canSwitchTo}
                        onClick={() => {
                          if (canSwitchTo) {
                            handlePerformAction({
                              type: 'switch',
                              targetIndex: idx,
                            });
                          }
                        }}
                        title={
                          mate
                            ? `${mate.name} (${mate.hp}/${mate.maxHp} HP)`
                            : 'Ô trống'
                        }
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xs border-2 flex items-center justify-center relative transition ${
                          !mate
                            ? 'bg-[#6F5924]/70 border-[#9B7D34]/80 opacity-65'
                            : mate.hp <= 0
                            ? 'bg-[#2B1B1D] border-[#61383D] opacity-60'
                            : isActive
                            ? 'bg-[#4D2930] border-[#FFE066] ring-1 ring-[#FFE066]'
                            : canSwitchTo
                            ? 'bg-[#361E24] border-[#A98838] hover:border-[#FFE8A3] cursor-pointer'
                            : 'bg-[#361E24] border-[#A98838]'
                        }`}
                      >
                        {mate && (
                          <CreaturePixelCanvas
                            speciesId={mate.speciesId}
                            size={22}
                            facing="left"
                            showAura={false}
                          />
                        )}
                        {mate && mate.hp <= 0 && (
                          <span className="absolute inset-0 flex items-center justify-center font-bold text-xs text-[#FF8787]">
                            ×
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Live Battle Ticker + Expandable History Toggle */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#111914] border border-[#344A3C] text-xs">
              <div className="min-w-0 flex items-center gap-2">
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#233429] text-[#FFE066] shrink-0 tabular-nums">
                  L{battle.logs[0]?.turn ?? battle.turnNumber}
                </span>
                <span className="truncate text-[#E6F2EA]">
                  {battle.logs[0]?.message ?? 'Sẵn sàng giao chiến!'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowFullLog((v) => !v)}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#1E2B23] hover:bg-[#293B30] border border-[#3B5444] text-[11px] text-[#B7CBBF] whitespace-nowrap shrink-0"
              >
                <History className="w-3 h-3" />
                Nhật ký ({battle.logs.length})
              </button>
            </div>

            {showFullLog && (
              <div className="bg-[#111914] border border-[#344A3C] rounded-lg p-2.5 max-h-[120px] overflow-y-auto space-y-1 text-xs">
                {battle.logs.map((ev) => (
                  <div
                    key={ev.id}
                    className={
                      ev.effectiveness === 'super'
                        ? 'text-[#FFE066]'
                        : ev.actionType === 'ko'
                        ? 'text-[#FFA8A8] font-semibold'
                        : 'text-[#CFE3D6]'
                    }
                  >
                    <span className="font-mono text-[10px] text-[#89A292] mr-1.5">
                      L{ev.turn}
                    </span>
                    {ev.message}
                  </div>
                ))}
              </div>
            )}

            {/* 4-Slot Tactical Skill Bar Underneath Stage */}
            {activeFighter && (
              <div className="bg-[#1A2620] border border-[#385041] rounded-xl p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-0.5">
                  <span className="font-semibold text-[#FFE8A3]">
                    Chiêu thức của {activeFighter.name}
                  </span>
                  <div className="flex items-center gap-3 text-[#9EB7A6]">
                    {(() => {
                      const foe =
                        battle.activeTurnSide === 'p1' ? p2Fighter : p1Fighter;
                      const { effectiveness } = getElementMultiplier(
                        activeFighter.element,
                        foe.element
                      );
                      return (
                        <span>
                          Tương khắc:{' '}
                          <strong
                            className={
                              effectiveness === 'super'
                                ? 'text-[#FFE066]'
                                : effectiveness === 'resist'
                                ? 'text-[#FFA8A8]'
                                : 'text-[#DCEADF]'
                            }
                          >
                            {effectiveness === 'super'
                              ? 'Khắc chế (+35%)'
                              : effectiveness === 'resist'
                              ? 'Bất lợi (-20%)'
                              : 'Cân bằng (100%)'}
                          </strong>
                        </span>
                      );
                    })()}
                    {battle.format === '3v3' &&
                      activeTeam.some(
                        (m, idx) => idx !== activeIndex && m.hp > 0
                      ) && (
                        <button
                          type="button"
                          disabled={!canPlayerClick}
                          onClick={() => setSwitchPickerOpen((v) => !v)}
                          className="px-2 py-0.5 rounded bg-[#25362C] hover:bg-[#31483A] border border-[#486855] text-[#B2F2BB] font-semibold whitespace-nowrap disabled:opacity-45"
                        >
                          Đổi Triki
                        </button>
                      )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {/* [1] Basic Skill */}
                  <button
                    type="button"
                    disabled={!canPlayerClick}
                    onClick={() => handlePerformAction({ type: 'basic' })}
                    className="flex items-center justify-between gap-2 px-3 py-2 min-h-[46px] rounded-lg bg-[#2A4234] hover:bg-[#355442] disabled:opacity-45 border border-[#567C64] text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#F4F2E8] truncate">
                        [1] {activeFighter.skills[0] || 'Đánh Thường'}
                      </div>
                      <div className="text-[10px] text-[#B7CBBF]">
                        Đánh chuẩn · 100% ST
                      </div>
                    </div>
                    <Swords className="w-4 h-4 text-[#FFE8A3] shrink-0" />
                  </button>

                  {/* [2] Element Tech Skill */}
                  <button
                    type="button"
                    disabled={!canPlayerClick || activeFighter.techCooldown > 0}
                    onClick={() => handlePerformAction({ type: 'tech' })}
                    className="flex items-center justify-between gap-2 px-3 py-2 min-h-[46px] rounded-lg bg-[#27394A] hover:bg-[#32495E] disabled:opacity-45 border border-[#5C89B2] text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#E7F5FF] truncate">
                        [2] {activeFighter.skills[1] || 'Kỹ Năng Hệ'}
                      </div>
                      <div className="text-[10px] text-[#A5D8FF]">
                        {activeFighter.techCooldown > 0
                          ? `Hồi chiêu: ${activeFighter.techCooldown} lượt`
                          : 'Xuyên thủ · x1.24 ST'}
                      </div>
                    </div>
                    <Zap className="w-4 h-4 text-[#74C0FC] shrink-0" />
                  </button>

                  {/* [3] Ultimate Special Skill */}
                  <button
                    type="button"
                    disabled={
                      !canPlayerClick || activeFighter.specialCooldown > 0
                    }
                    onClick={() => handlePerformAction({ type: 'special' })}
                    className="flex items-center justify-between gap-2 px-3 py-2 min-h-[46px] rounded-lg bg-[#473319] hover:bg-[#5E4421] disabled:opacity-45 border border-[#E7C77A] text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#FFE8A3] truncate">
                        [3]{' '}
                        {activeFighter.skills[2] ||
                          activeFighter.skills[1] ||
                          'Tuyệt Chiêu'}
                      </div>
                      <div className="text-[10px] text-[#F3D99B]">
                        {activeFighter.specialCooldown > 0
                          ? `Hồi chiêu: ${activeFighter.specialCooldown} lượt`
                          : 'Tuyệt kỹ · x1.48 ST'}
                      </div>
                    </div>
                    <Flame className="w-4 h-4 text-[#FFA94D] shrink-0" />
                  </button>

                  {/* [4] Guard & Recover */}
                  <button
                    type="button"
                    disabled={!canPlayerClick}
                    onClick={() => handlePerformAction({ type: 'guard' })}
                    className="flex items-center justify-between gap-2 px-3 py-2 min-h-[46px] rounded-lg bg-[#1F3438] hover:bg-[#29454A] disabled:opacity-45 border border-[#4EA0A8] text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#D3F9D8] truncate">
                        [4] Thủ &amp; Tụ Lực
                      </div>
                      <div className="text-[10px] text-[#9CE38D]">
                        -55% ST · +12% HP · +25%
                      </div>
                    </div>
                    <Shield className="w-4 h-4 text-[#69DB7C] shrink-0" />
                  </button>
                </div>

                {switchPickerOpen && canPlayerClick && (
                  <div className="pt-2 border-t border-[#2E4236] flex flex-wrap gap-2">
                    {activeTeam.map((mate, idx) => {
                      if (idx === activeIndex || mate.hp <= 0) return null;
                      return (
                        <button
                          key={mate.uid}
                          type="button"
                          onClick={() =>
                            handlePerformAction({
                              type: 'switch',
                              targetIndex: idx,
                            })
                          }
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#141E18] hover:bg-[#24362B] border border-[#486855] text-xs"
                        >
                          <CreaturePixelCanvas
                            speciesId={mate.speciesId}
                            size={24}
                            showAura={false}
                          />
                          <span className="font-semibold text-[#FFE8A3]">
                            {mate.name}
                          </span>
                          <span className="font-mono text-[10px] text-[#9CE38D] tabular-nums">
                            {mate.hp}/{mate.maxHp}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* PHASE 3: RESULT */}
        {phase === 'RESULT' && battle && rewardSummary && (
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center gap-5">
            <div className="p-4 rounded-2xl bg-[#1D2A23] border-2 border-[#E7C77A] max-w-lg w-full space-y-4">
              <div className="flex flex-col items-center gap-2">
                {rewardSummary.won ? (
                  <Trophy className="w-10 h-10 text-[#FFE066]" />
                ) : (
                  <Award className="w-10 h-10 text-[#9EB7A6]" />
                )}
                <h3 className="font-pixel text-xl text-[#FFE8A3]">
                  {battle.mode === 'pvp_local'
                    ? `${
                        battle.winnerSide === 'p1'
                          ? battle.p1Name
                          : battle.p2Name
                      } Chiến Thắng!`
                    : rewardSummary.won
                    ? 'Chiến Thắng Vang Dội!'
                    : 'Thất Bại — Hãy Rèn Luyện Thêm!'}
                </h3>
                <p className="text-xs text-[#C6D9CC]">
                  {battle.mode === 'training'
                    ? 'Hoàn thành trận Đấu Tập cùng đội Triki của bạn.'
                    : battle.mode === 'pvp_ranked'
                    ? `Trận PvP Đấu Hạng gặp ${battle.p2Name} đã kết thúc.`
                    : 'Trận PvP giao hữu 2 người trên cùng máy đã kết thúc.'}
                </p>
              </div>

              {battle.mode !== 'pvp_local' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-lg bg-[#141D18] border border-[#32463A]">
                      <div className="text-[11px] text-[#9EB7A6]">Coin</div>
                      <div className="font-mono text-sm font-bold text-[#FFE066] tabular-nums mt-0.5">
                        +{rewardSummary.coinsEarned}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#141D18] border border-[#32463A]">
                      <div className="text-[11px] text-[#9EB7A6]">EXP/Triki</div>
                      <div className="font-mono text-sm font-bold text-[#8CE99A] tabular-nums mt-0.5">
                        +{rewardSummary.xpPerCreature}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#141D18] border border-[#32463A]">
                      <div className="text-[11px] text-[#9EB7A6]">
                        {battle.mode === 'pvp_ranked' ? 'Điểm Elo' : 'Trận thắng'}
                      </div>
                      <div className="font-mono text-sm font-bold text-[#74C0FC] tabular-nums mt-0.5">
                        {battle.mode === 'pvp_ranked'
                          ? `${rewardSummary.eloDelta >= 0 ? '+' : ''}${
                              rewardSummary.eloDelta
                            }`
                          : battleStats.trainingWins}
                      </div>
                    </div>
                  </div>
                  {battle.mode === 'training' && rewardSummary.won && (
                    <div className="text-[11px] text-[#9EB7A6]">
                      Hạn mức Coin Đấu Tập hôm nay còn{' '}
                      <span className="font-mono text-[#FFE8A3] tabular-nums">
                        {trainingCoinsLeft}/{TRAINING_DAILY_COIN_CAP} Coin
                      </span>{' '}
                      ·{' '}
                      <span className="font-mono tabular-nums">
                        {trainingWinsLeft}/{TRAINING_DAILY_REWARD_WINS} trận thưởng
                      </span>
                      .
                    </div>
                  )}
                </div>
              )}

              {rewardSummary.leveledNames.length > 0 && (
                <div className="p-2.5 rounded-lg bg-[#243B2A] border border-[#69DB7C] text-xs text-[#EBFBEE] flex items-center justify-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#FFE066]" />
                  <span>
                    Lên cấp mới: {rewardSummary.leveledNames.join(', ')}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (battle.mode === 'pvp_ranked') {
                      setRivalSeed((s) => s + 1);
                    }
                    startBattle();
                  }}
                  className="px-4 py-2 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] text-[#1A251F] text-xs font-bold whitespace-nowrap flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Đấu lại
                </button>
                <button
                  type="button"
                  onClick={() => setPhase('SETUP')}
                  className="px-4 py-2 rounded-lg bg-[#283B30] hover:bg-[#354E3F] border border-[#496A56] text-xs font-semibold whitespace-nowrap"
                >
                  Chọn trận mới
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-[#1B2620] hover:bg-[#25342C] border border-[#3A5243] text-xs font-semibold whitespace-nowrap"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const ElementSquareBadge: React.FC<{ element: CreatureElement }> = ({
  element,
}) => {
  const cfg =
    element === 'fire'
      ? {
          bg: 'bg-[#8A1C14]',
          border: 'border-[#FDE8E8]',
          icon: <Flame className="w-4 h-4 text-[#FFE066] fill-[#FF922B]" />,
          title: 'Hệ Lửa',
        }
      : element === 'grass'
      ? {
          bg: 'bg-[#1D5E24]',
          border: 'border-[#EBFBEE]',
          icon: <Leaf className="w-4 h-4 text-[#B2F2BB] fill-[#69DB7C]" />,
          title: 'Hệ Cỏ',
        }
      : {
          bg: 'bg-[#1C4D7A]',
          border: 'border-[#E7F5FF]',
          icon: <Droplets className="w-4 h-4 text-[#A5D8FF] fill-[#4DABF7]" />,
          title: 'Hệ Nước & Đất',
        };

  return (
    <div
      title={cfg.title}
      className={`w-7 h-7 rounded-xs border-2 ${cfg.bg} ${cfg.border} flex items-center justify-center shadow-md`}
    >
      {cfg.icon}
    </div>
  );
};

const ElementImpactBurst: React.FC<{ element: CreatureElement }> = ({
  element,
}) => {
  const [c1, c2, c3] =
    element === 'fire'
      ? ['#FF4D00', '#FF922B', '#FFF3B0']
      : element === 'grass'
      ? ['#2F9E44', '#69DB7C', '#D8F5A2']
      : ['#1971C2', '#4DABF7', '#D0EBFF'];

  return (
    <svg
      viewBox="0 0 96 96"
      className="w-36 h-36 sm:w-44 sm:h-44 pointer-events-none animate-pulse"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Lower & Outer Pixel Burst Clusters */}
      <rect x="20" y="54" width="14" height="18" fill={c1} />
      <rect x="62" y="52" width="14" height="18" fill={c1} />
      <rect x="34" y="60" width="28" height="20" fill={c1} />
      <rect x="14" y="34" width="10" height="14" fill={c2} />
      <rect x="72" y="32" width="10" height="14" fill={c2} />
      <rect x="26" y="42" width="14" height="22" fill={c2} />
      <rect x="56" y="40" width="14" height="22" fill={c2} />
      <rect x="38" y="36" width="20" height="28" fill={c2} />
      {/* Bright Core Pixels & Sparks */}
      <rect x="30" y="52" width="10" height="14" fill={c3} />
      <rect x="54" y="50" width="10" height="14" fill={c3} />
      <rect x="42" y="46" width="12" height="18" fill={c3} />
      <rect x="24" y="22" width="6" height="6" fill={c2} />
      <rect x="66" y="20" width="6" height="6" fill={c2} />
      <rect x="45" y="18" width="6" height="8" fill={c3} />
      <rect x="16" y="68" width="5" height="5" fill={c3} />
      <rect x="75" y="66" width="5" height="5" fill={c3} />
    </svg>
  );
};
