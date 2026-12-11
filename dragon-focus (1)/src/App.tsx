import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getRegionConfig } from './data/gameData';
import {
  AuthUserSummary,
  applyCompleteBattle,
  applyGatherWorldResource,
  applyInteractCreature,
  applyRecruitCreature,
  gameApi,
} from './services/gameApi';
import {
  BuildingType,
  Direction4,
  FocusDurationMinutes,
  GameState,
  IslandId,
  ItemId,
  PlacedBuilding,
  TaskCategory,
} from './types/game';
import { soundEngine } from './utils/audio';
import {
  getSessionRemainingMs,
  loadGameState,
  saveGameState,
} from './utils/storage';
import { AuthLegacyModal } from './components/AuthLegacyModal';
import { BattleArenaModal } from './components/BattleArenaModal';
import { ActiveModalType, BottomToolbar } from './components/BottomToolbar';
import { BuildFarmPanel } from './components/BuildFarmPanel';
import { CreaturePanel } from './components/CreaturePanel';
import { FloatingFocusWidget } from './components/FloatingFocusWidget';
import { InventoryPanel } from './components/InventoryPanel';
import { MinimapModal } from './components/MinimapModal';
import { TasksPanel } from './components/TasksPanel';
import { TopHud } from './components/TopHud';
import { BuildModeRequest, WorldCanvas } from './components/WorldCanvas';

interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'error' | 'success';
}

export function App() {
  const [state, setState] = useState<GameState>(() => loadGameState());
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);
  const [selectedBuilding, setSelectedBuilding] =
    useState<PlacedBuilding | null>(null);
  const [selectedCreatureId, setSelectedCreatureId] = useState<string | null>(
    null
  );
  const [buildRequest, setBuildRequest] = useState<BuildModeRequest | null>(
    null
  );
  const [cloudUser, setCloudUser] = useState<AuthUserSummary | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    state.activeSession ? getSessionRemainingMs(state.activeSession) : 0
  );

  const cloudAuthed = Boolean(cloudUser && gameApi.isCloudReady());
  const chimePlayedRef = useRef<string | null>(null);

  const notify = useCallback(
    (text: string, tone: 'info' | 'error' | 'success' = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Persist locally whenever state updates
  useEffect(() => {
    saveGameState(state);
  }, [state]);

  // Check Supabase auth session on mount if configured
  useEffect(() => {
    if (!gameApi.isCloudReady()) return;
    gameApi.getSessionUser().then(async (user) => {
      if (user) {
        setCloudUser(user);
        const synced = await gameApi.loadCloudGameState(state);
        if (synced) setState(synced);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync biome ambient audio with current island
  useEffect(() => {
    if (state.soundSettings.ambientEnabled) {
      const region = getRegionConfig(state.player.currentIslandId);
      soundEngine.startAmbient(state.soundSettings.volume, region.ambientKind);
    } else {
      soundEngine.stopAmbient();
    }
  }, [
    state.soundSettings.ambientEnabled,
    state.soundSettings.volume,
    state.player.currentIslandId,
  ]);

  // Focus Timer Tick Loop
  useEffect(() => {
    const session = state.activeSession;
    if (!session) {
      setRemainingMs(0);
      return;
    }
    const updateTick = () => {
      const rem = getSessionRemainingMs(session);
      setRemainingMs(rem);
      if (rem === 0 && chimePlayedRef.current !== session.id) {
        chimePlayedRef.current = session.id;
        soundEngine.playChime();
        notify(
          `Hết giờ Focus! Hãy nhấn Complete để nhận +${session.durationMinutes} Coin.`,
          'success'
        );
      }
    };
    updateTick();
    const id = window.setInterval(updateTick, 500);
    return () => clearInterval(id);
  }, [state.activeSession, notify]);

  // Move Player & Transition Regions
  const handleMovePlayer = useCallback(
    (
      x: number,
      y: number,
      direction: Direction4,
      islandId?: IslandId
    ) => {
      setState((prev) => ({
        ...prev,
        player: {
          ...prev.player,
          x,
          y,
          direction,
          currentIslandId: islandId ?? prev.player.currentIslandId,
        },
      }));
    },
    []
  );

  // Build & Move Building Handler (Ghost Cursor Click)
  const handleAttemptPlaceBuilding = useCallback(
    async (gridX: number, gridY: number, targetIslandId?: IslandId) => {
      if (!buildRequest) return;
      const destIsland = targetIslandId ?? state.player.currentIslandId;
      if (buildRequest.mode === 'place') {
        const res = await gameApi.buyAndPlaceBuilding(
          state,
          buildRequest.buildingType,
          destIsland,
          gridX,
          gridY,
          buildRequest.rotation,
          cloudAuthed
        );
        if (!res.ok) {
          notify(res.message, 'error');
          return;
        }
        soundEngine.playBuild();
        setState(res.state);
        setBuildRequest(null);
        notify(res.message, 'success');
      } else if (
        buildRequest.mode === 'move' &&
        buildRequest.movingBuildingId
      ) {
        const res = await gameApi.moveOrRotateBuilding(
          state,
          buildRequest.movingBuildingId,
          destIsland,
          gridX,
          gridY,
          buildRequest.rotation,
          cloudAuthed
        );
        if (!res.ok) {
          notify(res.message, 'error');
          return;
        }
        soundEngine.playBuild();
        setState(res.state);
        setBuildRequest(null);
        notify(res.message, 'success');
      }
    },
    [buildRequest, state, cloudAuthed, notify]
  );

  const handleGatherResource = useCallback(
    (nodeId: string) => {
      const res = applyGatherWorldResource(
        state,
        state.player.currentIslandId,
        nodeId
      );
      if (!res.ok) {
        notify(res.message, 'error');
        return;
      }
      soundEngine.playPop();
      setState(res.state);
      notify(res.message, 'success');
    },
    [state, notify]
  );

  // Focus Session Actions
  const handleStartFocus = (
    taskTitle: string,
    category: TaskCategory,
    durationMinutes: FocusDurationMinutes
  ) => {
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      activeSession: {
        id: `focus_${now}_${Math.random().toString(36).slice(2, 7)}`,
        taskTitle,
        category,
        durationMinutes,
        durationMs: durationMinutes * 60 * 1000,
        startedAt: now,
        accumulatedPauseMs: 0,
        pausedAt: null,
        rainEnabled: prev.soundSettings.ambientEnabled,
      },
    }));
    soundEngine.playPop();
    notify(`Bắt đầu phiên Focus ${durationMinutes} phút!`, 'info');
  };

  const handlePauseFocus = () => {
    setState((prev) => {
      if (!prev.activeSession || prev.activeSession.pausedAt) return prev;
      return {
        ...prev,
        activeSession: { ...prev.activeSession, pausedAt: Date.now() },
      };
    });
  };

  const handleResumeFocus = () => {
    setState((prev) => {
      if (!prev.activeSession || !prev.activeSession.pausedAt) return prev;
      const pausedDuration = Date.now() - prev.activeSession.pausedAt;
      return {
        ...prev,
        activeSession: {
          ...prev.activeSession,
          pausedAt: null,
          accumulatedPauseMs:
            prev.activeSession.accumulatedPauseMs + pausedDuration,
        },
      };
    });
  };

  const handleCompleteFocus = async () => {
    if (!state.activeSession) return;
    const res = await gameApi.completeFocusSession(
      state,
      state.activeSession,
      cloudAuthed
    );
    if (!res.ok) {
      notify(res.message, 'error');
      return;
    }
    soundEngine.playCoin();
    setState(res.state);
    setActiveModal(null);
    notify(res.message, 'success');
  };

  const handleCancelFocus = () => {
    setState((prev) => ({ ...prev, activeSession: null }));
    notify('Đã hủy phiên Focus (0 Coin).', 'info');
  };

  const pendingTaskCount = useMemo(
    () => state.tasks.filter((t) => t.status === 'pending').length,
    [state.tasks]
  );

  const readyFarmCount = useMemo(() => {
    const now = Date.now();
    return Object.values(state.farms).filter(
      (f) => f.cropType && f.readyAt && now >= f.readyAt
    ).length;
  }, [state.farms]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#131C17] text-[#F4F2E8] overflow-hidden">
      {/* Top RPG HUD */}
      <TopHud
        state={state}
        cloudUser={cloudUser}
        cloudReady={gameApi.isCloudReady()}
        onOpenAuthLegacy={() => setActiveModal('auth')}
        onToggleAmbient={() =>
          setState((prev) => ({
            ...prev,
            soundSettings: {
              ...prev.soundSettings,
              ambientEnabled: !prev.soundSettings.ambientEnabled,
            },
          }))
        }
      />

      {/* Open-World 2D Top-Down Fixed-Camera Viewport */}
      <main className="flex-1 min-h-0 relative">
        <WorldCanvas
          state={state}
          buildRequest={buildRequest}
          onCancelBuildMode={() => setBuildRequest(null)}
          onRotateBuildMode={() =>
            setBuildRequest((prev) =>
              prev
                ? {
                    ...prev,
                    rotation: (((prev.rotation + 90) % 360) as
                      | 0
                      | 90
                      | 180
                      | 270),
                  }
                : null
            )
          }
          onAttemptPlaceBuilding={handleAttemptPlaceBuilding}
          onStartMoveBuilding={(b) => {
            setBuildRequest({
              mode: 'move',
              buildingType: b.type,
              movingBuildingId: b.id,
              rotation: b.rotation,
            });
            notify(
              'Chọn ô xanh trên bản đồ (hoặc đảo đã mở) để đặt công trình!',
              'info'
            );
          }}
          onSelectBuilding={(b) => {
            setSelectedBuilding(b);
            if (b.type === 'food_storage' || b.type === 'material_storage') {
              setActiveModal('inventory');
            } else if (b.type === 'creature_house') {
              setActiveModal('creatures');
            } else if (b.type === 'farm_plot' && !state.farms[b.id]?.cropType) {
              setActiveModal('farm');
            } else {
              setActiveModal('inspect');
            }
          }}
          onSelectCreature={(cid) => {
            setSelectedCreatureId(cid);
            setActiveModal('creatures');
          }}
          onMovePlayer={handleMovePlayer}
          onGatherResource={handleGatherResource}
          onNotify={notify}
        />
      </main>

      {/* Bottom RPG Toolbar */}
      <BottomToolbar
        activeModal={activeModal}
        isFocusRunning={Boolean(state.activeSession)}
        pendingTaskCount={pendingTaskCount}
        readyFarmCount={readyFarmCount}
        onOpenModal={(m) =>
          setActiveModal((cur) => (cur === m ? null : m))
        }
      />

      {/* Focus Timer & Floating Widget */}
      <FloatingFocusWidget
        state={state}
        remainingMs={remainingMs}
        isExpanded={activeModal === 'focus'}
        onSetExpanded={(open) => setActiveModal(open ? 'focus' : null)}
        onStartSession={handleStartFocus}
        onPauseSession={handlePauseFocus}
        onResumeSession={handleResumeFocus}
        onCompleteSession={handleCompleteFocus}
        onCancelSession={handleCancelFocus}
        onToggleAmbient={() =>
          setState((prev) => ({
            ...prev,
            soundSettings: {
              ...prev.soundSettings,
              ambientEnabled: !prev.soundSettings.ambientEnabled,
            },
          }))
        }
        onChangeVolume={(vol) =>
          setState((prev) => ({
            ...prev,
            soundSettings: { ...prev.soundSettings, volume: vol },
          }))
        }
      />

      {/* Modals */}
      {activeModal === 'inventory' && (
        <InventoryPanel
          state={state}
          selectedBuilding={selectedBuilding}
          onMoveBuilding={(b) => {
            setBuildRequest({
              mode: 'move',
              buildingType: b.type,
              movingBuildingId: b.id,
              rotation: b.rotation,
            });
            notify('Chọn ô xanh trên bản đồ để di chuyển kho!', 'info');
          }}
          onClose={() => setActiveModal(null)}
          onUpgradeStorage={async () => {
            const res = await gameApi.upgradeStorage(state, cloudAuthed);
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playBuild();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
        />
      )}

      {activeModal === 'creatures' && (
        <CreaturePanel
          state={state}
          initialCreatureId={selectedCreatureId}
          selectedHouseBuilding={selectedBuilding}
          onMoveHouseBuilding={(b) => {
            setBuildRequest({
              mode: 'move',
              buildingType: b.type,
              movingBuildingId: b.id,
              rotation: b.rotation,
            });
            notify('Chọn ô xanh trên bản đồ để di chuyển Nhà Triki!', 'info');
          }}
          onClose={() => setActiveModal(null)}
          onFeedCreature={async (creatureId, itemId: ItemId) => {
            const res = await gameApi.feedCreature(
              state,
              creatureId,
              itemId,
              cloudAuthed
            );
            if (!res.ok) {
              notify(res.message, 'error');
              return false;
            }
            soundEngine.playPop();
            setState(res.state);
            notify(res.message, 'success');
            return true;
          }}
          onInteractCreature={(creatureId, action) => {
            const res = applyInteractCreature(state, creatureId, action);
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playPop();
              setState(res.state);
              notify(res.message, 'info');
            }
          }}
          onEvolveCreature={async (creatureId) => {
            const res = await gameApi.evolveCreature(
              state,
              creatureId,
              cloudAuthed
            );
            if (!res.ok) {
              notify(res.message, 'error');
              return false;
            }
            soundEngine.playChime();
            setState(res.state);
            notify(res.message, 'success');
            return true;
          }}
          onRenameCreature={(creatureId, nickname) => {
            setState((prev) => ({
              ...prev,
              creatures: prev.creatures.map((c) =>
                c.id === creatureId ? { ...c, nickname } : c
              ),
            }));
            notify('Đã đổi tên Triki!', 'success');
          }}
          onRecruitCreature={(speciesId) => {
            const res = applyRecruitCreature(state, speciesId);
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playChime();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
          onOpenBattle={(cid) => {
            setSelectedCreatureId(cid);
            setActiveModal('arena');
          }}
        />
      )}

      {activeModal === 'arena' && (
        <BattleArenaModal
          state={state}
          initialCreatureId={selectedCreatureId}
          onClose={() => setActiveModal(null)}
          onCompleteBattle={(input) => {
            const res = applyCompleteBattle(state, input);
            setState(res.state);
            notify(res.message, input.won ? 'success' : 'info');
            const data = (res.data ?? {}) as {
              coinsEarned?: number;
              xpPerCreature?: number;
              eloDelta?: number;
              leveledNames?: string[];
            };
            return {
              coinsEarned: data.coinsEarned ?? 0,
              xpPerCreature: data.xpPerCreature ?? 0,
              eloDelta: data.eloDelta ?? 0,
              leveledNames: data.leveledNames ?? [],
            };
          }}
        />
      )}

      {(activeModal === 'build' ||
        activeModal === 'farm' ||
        activeModal === 'inspect') && (
        <BuildFarmPanel
          state={state}
          initialMode={activeModal}
          selectedBuilding={selectedBuilding}
          onClose={() => setActiveModal(null)}
          onStartPlaceBuilding={(type: BuildingType) => {
            setBuildRequest({
              mode: 'place',
              buildingType: type,
              rotation: 0,
            });
            notify('Di chuột trên bản đồ để chọn ô xanh và bấm đặt công trình!', 'info');
          }}
          onStartMoveBuilding={(b) => {
            setBuildRequest({
              mode: 'move',
              buildingType: b.type,
              movingBuildingId: b.id,
              rotation: b.rotation,
            });
            notify('Chọn ô xanh trên bản đồ để di chuyển công trình.', 'info');
          }}
          onRotateBuildingDirect={async (b) => {
            const nextRot = (((b.rotation + 90) % 360) as 0 | 90 | 180 | 270);
            const res = await gameApi.moveOrRotateBuilding(
              state,
              b.id,
              b.islandId,
              b.gridX,
              b.gridY,
              nextRot,
              cloudAuthed
            );
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playPop();
              setState(res.state);
              notify(`Đã xoay công trình sang ${nextRot}°`, 'info');
            }
          }}
          onUpgradeBuilding={async (buildingId) => {
            const res = await gameApi.upgradeBuilding(
              state,
              buildingId,
              cloudAuthed
            );
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playBuild();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
          onRemoveBuilding={async (buildingId) => {
            const res = await gameApi.removeBuilding(
              state,
              buildingId,
              cloudAuthed
            );
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playCoin();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
          onPlantFarm={async (buildingId, cropType) => {
            const res = await gameApi.plantFarm(
              state,
              buildingId,
              cropType,
              cloudAuthed
            );
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playPop();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
          onHarvestFarm={async (buildingId) => {
            const res = await gameApi.harvestFarm(
              state,
              buildingId,
              cloudAuthed
            );
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playCoin();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
        />
      )}

      {activeModal === 'tasks' && (
        <TasksPanel
          state={state}
          onClose={() => setActiveModal(null)}
          onCreateTask={async (title, desc, date) => {
            const res = await gameApi.createTask(
              state,
              title,
              desc,
              date,
              cloudAuthed
            );
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playPop();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
          onCompleteTask={async (taskId) => {
            const res = await gameApi.completeTaskWithReward(
              state,
              taskId,
              cloudAuthed
            );
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playCoin();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
          onDeleteTask={async (taskId) => {
            const res = await gameApi.deleteTask(state, taskId, cloudAuthed);
            setState(res.state);
            notify(res.message, 'info');
          }}
        />
      )}

      {activeModal === 'map' && (
        <MinimapModal
          state={state}
          onClose={() => setActiveModal(null)}
          onTravelToRegion={(islandId) => {
            const region = getRegionConfig(islandId);
            if (state.totalFocusMinutes < region.unlockFocusMinutes) {
              notify(
                `Cần ${region.unlockFocusMinutes} phút Focus để mở ${region.name}.`,
                'error'
              );
              return;
            }
            handleMovePlayer(15, 11, 'down', islandId);
            notify(`Đã dịch chuyển tới ${region.name}!`, 'success');
          }}
        />
      )}

      {activeModal === 'auth' && (
        <AuthLegacyModal
          state={state}
          cloudUser={cloudUser}
          cloudReady={gameApi.isCloudReady()}
          onClose={() => setActiveModal(null)}
          onSignIn={async (email, password) => {
            const res = await gameApi.signIn(email, password);
            if (res.ok) {
              const user = await gameApi.getSessionUser();
              setCloudUser(user);
              const synced = await gameApi.loadCloudGameState(state);
              if (synced) setState(synced);
              notify('Đăng nhập Supabase thành công!', 'success');
            }
            return res;
          }}
          onSignUp={async (email, password, username) => {
            const res = await gameApi.signUp(email, password, username);
            if (res.ok) {
              const user = await gameApi.getSessionUser();
              setCloudUser(user);
              if (user) {
                const synced = await gameApi.loadCloudGameState(state);
                if (synced) setState(synced);
              }
              notify(
                'Đã tạo tài khoản Supabase! Kiểm tra email nếu dự án bật xác thực email.',
                'success'
              );
            }
            return res;
          }}
          onSignOut={async () => {
            await gameApi.signOut();
            setCloudUser(null);
            notify('Đã đăng xuất Supabase.', 'info');
          }}
          onImportLegacy={async (mins, coins) => {
            const res = await gameApi.importLegacyFocus(
              state,
              mins,
              coins,
              cloudAuthed
            );
            if (!res.ok) notify(res.message, 'error');
            else {
              soundEngine.playChime();
              setState(res.state);
              notify(res.message, 'success');
            }
          }}
          onUpdateUsername={(name) => {
            setState((prev) => ({
              ...prev,
              profile: { ...prev.profile, username: name },
              player: { ...prev.player, username: name },
            }));
            notify('Đã cập nhật tên nhân vật!', 'success');
          }}
        />
      )}

      {/* Toast Stack */}
      <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-[70] flex flex-col items-center gap-2 w-[90%] max-w-md">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2 rounded-xl border-2 text-xs font-semibold shadow-2xl text-center ${
              t.tone === 'error'
                ? 'bg-[#3B1E22]/95 border-[#FF6B6B] text-[#FFE3E3]'
                : t.tone === 'success'
                ? 'bg-[#1D3526]/95 border-[#69DB7C] text-[#EBFBEE]'
                : 'bg-[#1A251F]/95 border-[#E7C77A] text-[#FFF3BF]'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
