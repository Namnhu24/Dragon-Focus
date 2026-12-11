import assert from 'node:assert/strict';
import {
  CREATURE_SPECIES,
  INITIAL_GAME_STATE,
  ISLAND_REGIONS,
  TRAINING_DAILY_COIN_CAP,
  TRAINING_DAILY_REWARD_WINS,
} from '../src/data/gameData';
import { buildCreatureArt80 } from '../src/pixel/pixelSprites';
import {
  chooseAiBattleAction,
  createBattleState,
  createFighterFromOwned,
  createFighterFromSpecies,
  executeBattleAction,
  getElementMultiplier,
} from '../src/services/battleEngine';
import {
  applyBuyAndPlaceBuilding,
  applyCompleteBattle,
  applyCompleteFocusSession,
  applyCompleteTaskWithReward,
  applyCreateTask,
  applyEvolveCreature,
  applyFeedCreature,
  applyHarvestFarm,
  applyImportLegacyFocus,
  applyInteractCreature,
  applyMoveOrRotateBuilding,
  applyPlantFarm,
  applyRecruitCreature,
  applyRemoveBuilding,
  applyUpgradeBuilding,
  applyUpgradeStorage,
} from '../src/services/gameApi';
import { GameState } from '../src/types/game';

function cloneInitial(): GameState {
  return JSON.parse(JSON.stringify(INITIAL_GAME_STATE)) as GameState;
}

function runAllTests() {
  const now = 1_700_000_000_000;

  // 1. Focus Session: 1 min = 1 Coin, premature rejection, anti-duplicate claim
  {
    const state = cloneInitial();
    const startCoins = state.currencies.coins;
    const session = {
      id: 'f_test_1',
      taskTitle: 'Ôn thi',
      category: 'Học tập' as const,
      durationMinutes: 25 as const,
      durationMs: 25 * 60 * 1000,
      startedAt: now,
      accumulatedPauseMs: 0,
      pausedAt: null,
      rainEnabled: false,
    };

    const tooEarly = applyCompleteFocusSession(state, session, now + 10 * 60 * 1000);
    assert.equal(tooEarly.ok, false, 'Should reject premature focus claim');
    assert.equal(tooEarly.state.currencies.coins, startCoins);

    const validDone = applyCompleteFocusSession(
      state,
      session,
      now + 25 * 60 * 1000
    );
    assert.equal(validDone.ok, true);
    assert.equal(validDone.state.currencies.coins, startCoins + 25);
    assert.equal(validDone.state.totalFocusMinutes, 25);
    assert.equal(
      validDone.state.creatures[0].xp,
      state.creatures[0].xp,
      'Focus completion must not grant creature XP'
    );
    assert.equal(validDone.state.creatures[0].level, state.creatures[0].level);

    const duplicate = applyCompleteFocusSession(
      validDone.state,
      session,
      now + 26 * 60 * 1000
    );
    assert.equal(duplicate.ok, false, 'Should block duplicate focus claim');
    assert.equal(duplicate.state.currencies.coins, startCoins + 25);
  }

  // 2. Daily Tasks: +1 Coin per completion, strict max 5 rewarded/day
  {
    let state = cloneInitial();
    state.currencies.coins = 10;
    const today = '2026-12-10';
    // Fixed date mock using timestamp inside 2026-12-10 UTC/local noon
    const noonDec10 = new Date(2026, 11, 10, 12, 0, 0).getTime();

    const createdIds: string[] = [];
    for (let i = 1; i <= 7; i++) {
      const res = applyCreateTask(state, `Task ${i}`, 'desc', today, noonDec10 + i);
      assert.equal(res.ok, true);
      state = res.state;
      createdIds.push(res.state.tasks[0].id);
    }

    for (let i = 0; i < 7; i++) {
      const res = applyCompleteTaskWithReward(state, createdIds[i], noonDec10 + 100 + i);
      assert.equal(res.ok, true);
      state = res.state;
    }

    // Only 5 of 7 completed tasks award +1 Coin
    assert.equal(state.currencies.coins, 15, 'Max 5 Coins/day from tasks');
    assert.equal(state.taskDailyReward.rewardedCount, 5);

    // Re-claiming already completed task fails
    const doubleTask = applyCompleteTaskWithReward(state, createdIds[0], noonDec10 + 200);
    assert.equal(doubleTask.ok, false);
  }

  // 3. Building Placement: bounds, collision, wood/stone/coins conditions, move/rotate/upgrade/remove
  {
    let state = cloneInitial();
    state.currencies.coins = 200;

    // Starter main_hall sits at (14,6) size 2x2 -> overlapping (15,7) MUST fail & keep 200 Coins, 15 Wood, 10 Stone
    const overlap = applyBuyAndPlaceBuilding(
      state,
      'decor_lantern',
      'starter',
      15,
      7,
      0,
      now
    );
    assert.equal(overlap.ok, false, 'Must reject overlapping tile');
    assert.equal(overlap.state.currencies.coins, 200, 'Zero coins deducted on fail');
    assert.equal(overlap.state.inventory.wood, 15, 'Zero wood deducted on fail');
    assert.equal(overlap.state.inventory.stone, 10, 'Zero stone deducted on fail');

    // Insufficient wood or stone MUST fail and deduct zero Coins/Wood/Stone
    const noWoodState: GameState = {
      ...state,
      inventory: { ...state.inventory, wood: 1 },
    };
    const failWood = applyBuyAndPlaceBuilding(
      noWoodState,
      'decor_lantern',
      'starter',
      6,
      13,
      0,
      now
    );
    assert.equal(failWood.ok, false, 'Must reject build when wood is insufficient');
    assert.equal(failWood.state.currencies.coins, 200);
    assert.equal(failWood.state.inventory.wood, 1);

    const noStoneState: GameState = {
      ...state,
      inventory: { ...state.inventory, stone: 1 },
    };
    const failStone = applyBuyAndPlaceBuilding(
      noStoneState,
      'decor_lantern',
      'starter',
      6,
      13,
      0,
      now
    );
    assert.equal(failStone.ok, false, 'Must reject build when stone is insufficient');
    assert.equal(failStone.state.currencies.coins, 200);
    assert.equal(failStone.state.inventory.stone, 1);

    // Locked region ('rice_fields' needs 120m focus) MUST fail
    const locked = applyBuyAndPlaceBuilding(
      state,
      'decor_lantern',
      'rice_fields',
      5,
      5,
      0,
      now
    );
    assert.equal(locked.ok, false);
    assert.equal(locked.state.currencies.coins, 200);

    // Valid open tile on starter island (6,13): costs 25 Coins, 2 Wood, 2 Stone
    const validPlace = applyBuyAndPlaceBuilding(
      state,
      'decor_lantern',
      'starter',
      6,
      13,
      90,
      now
    );
    assert.equal(validPlace.ok, true);
    assert.equal(validPlace.state.currencies.coins, 175);
    assert.equal(validPlace.state.inventory.wood, 13);
    assert.equal(validPlace.state.inventory.stone, 8);
    const placedId = (validPlace.data?.building as { id: string }).id;

    // Move & rotate placed decor
    const moved = applyMoveOrRotateBuilding(
      validPlace.state,
      placedId,
      'starter',
      7,
      13,
      180
    );
    assert.equal(moved.ok, true);
    assert.equal(
      moved.state.buildings.find((b) => b.id === placedId)?.rotation,
      180
    );

    // Core buildings (main_hall, food_storage, creature_house, farm_plot) can also move to open tiles & unlocked islands
    const hallId = moved.state.buildings.find((b) => b.type === 'main_hall')!.id;
    const movedHallLocal = applyMoveOrRotateBuilding(
      moved.state,
      hallId,
      'starter',
      20,
      11,
      90
    );
    assert.equal(movedHallLocal.ok, true, 'Main Hall must be movable');

    // Cross-island move blocked when locked, succeeds once unlocked
    const lockedCross = applyMoveOrRotateBuilding(
      movedHallLocal.state,
      placedId,
      'rice_fields',
      10,
      10,
      0
    );
    assert.equal(lockedCross.ok, false, 'Must reject moving to a locked island');

    const unlockedIslandState: GameState = {
      ...movedHallLocal.state,
      totalFocusMinutes: 150,
    };
    const crossMoved = applyMoveOrRotateBuilding(
      unlockedIslandState,
      placedId,
      'rice_fields',
      10,
      10,
      90
    );
    assert.equal(crossMoved.ok, true, 'Must allow moving building to an unlocked island');
    assert.equal(
      crossMoved.state.buildings.find((b) => b.id === placedId)?.islandId,
      'rice_fields'
    );

    // Upgrade fails if wood or stone is missing
    const noStoneUpgrade: GameState = {
      ...moved.state,
      inventory: { ...moved.state.inventory, stone: 0 },
    };
    const blockedUpgrade = applyUpgradeBuilding(noStoneUpgrade, placedId, now);
    assert.equal(blockedUpgrade.ok, false, 'Upgrade must fail when stone is missing');
    assert.equal(blockedUpgrade.state.currencies.coins, 175);

    // Upgrade Lv1 -> Lv2 (-50 Coins, -4 Wood, -3 Stone)
    const upgraded = applyUpgradeBuilding(moved.state, placedId, now);
    assert.equal(upgraded.ok, true);
    assert.equal(upgraded.state.currencies.coins, 125);
    assert.equal(upgraded.state.inventory.wood, 9);
    assert.equal(upgraded.state.inventory.stone, 5);

    // Remove refunds 50% (+12 Coins, +1 Wood, +1 Stone)
    const removed = applyRemoveBuilding(upgraded.state, placedId, now);
    assert.equal(removed.ok, true);
    assert.equal(removed.state.currencies.coins, 137);
    assert.equal(removed.state.inventory.wood, 10);
    assert.equal(removed.state.inventory.stone, 6);
  }

  // 4. Farms & Storage Capacity Guard
  {
    let state = cloneInitial();
    const farmId = 'b_farm_plot_1';

    const planted = applyPlantFarm(state, farmId, 'rice', now);
    assert.equal(planted.ok, true);
    state = planted.state;

    // Too early harvest rejected
    const early = applyHarvestFarm(state, farmId, now + 60_000);
    assert.equal(early.ok, false);

    // Fill inventory near cap (120) to verify overflow protection
    state.inventory.wood = 75; // total now 12+10+8+6+8+75+10+2 = 131? Adjust exact 115
    state.inventory = {
      seed: 0,
      rice: 115,
      vegetable: 0,
      fruit: 0,
      creature_food: 0,
      wood: 0,
      stone: 0,
      magic_crystal: 0,
    };
    const overflow = applyHarvestFarm(state, farmId, now + 10 * 60 * 1000);
    assert.equal(overflow.ok, false, 'Must block harvest exceeding storage cap');

    // Upgrade storage to Lv2 (200 cap, costs 80 Coins) then harvest succeeds
    const upStorage = applyUpgradeStorage(state, now);
    assert.equal(upStorage.ok, true);
    const harvested = applyHarvestFarm(
      upStorage.state,
      farmId,
      now + 10 * 60 * 1000
    );
    assert.equal(harvested.ok, true);
    assert.equal(harvested.state.inventory.rice, 125);

    // Double harvest fails
    const doubleHarvest = applyHarvestFarm(
      harvested.state,
      farmId,
      now + 11 * 60 * 1000
    );
    assert.equal(doubleHarvest.ok, false);
  }

  // 5. Creature XP Restriction (Battle Only) & Evolution (Lv.16 & Lv.36)
  {
    let state = cloneInitial();
    const creatureId = 'c_starter_hat_lua';
    state.creatures = state.creatures.map((c) =>
      c.id === creatureId ? { ...c, hunger: 30, energy: 80 } : c
    );

    // Cannot evolve at Lv.1
    const earlyEvo = applyEvolveCreature(state, creatureId, now);
    assert.equal(earlyEvo.ok, false);

    // Feeding and care interactions must NOT increase creature XP or level
    state.inventory.creature_food = 10;
    const fed = applyFeedCreature(state, creatureId, 'creature_food', now + 1);
    assert.equal(fed.ok, true);
    assert.equal(fed.state.creatures[0].xp, 0, 'Feeding must not grant XP');
    assert.equal(fed.state.creatures[0].level, 1);
    assert.ok(fed.state.creatures[0].hunger > 30, 'Feeding still restores hunger');
    state = fed.state;

    for (const action of ['pet', 'play', 'sleep', 'train'] as const) {
      const inter = applyInteractCreature(state, creatureId, action, now + 10);
      assert.equal(inter.ok, true);
      assert.equal(
        inter.state.creatures[0].xp,
        0,
        `Care action "${action}" must not grant creature XP`
      );
      assert.equal(inter.state.creatures[0].level, 1);
      state = inter.state;
    }

    // Only Training or PvP battles grant XP to reach >= Lv.16
    for (let i = 0; i < 40; i++) {
      const b = applyCompleteBattle(
        state,
        {
          mode: i % 2 === 0 ? 'training' : 'pvp_ranked',
          difficulty: 'boss',
          won: true,
          participantCreatureIds: [creatureId],
          enemyAverageLevel: 16,
          enemyCount: 3,
        },
        now + 100 + i
      );
      state = b.state;
      if ((state.creatures.find((c) => c.id === creatureId)?.level ?? 1) >= 16) {
        break;
      }
    }
    const lvl16 = state.creatures.find((c) => c.id === creatureId)!;
    assert.ok(lvl16.level >= 16, 'Creature should reach Lv.16 via Training/PvP battles');

    const evo1 = applyEvolveCreature(state, creatureId, now + 500);
    assert.equal(evo1.ok, true);
    assert.equal(
      evo1.state.creatures.find((c) => c.id === creatureId)?.speciesId,
      'bong_lua'
    );

    // Immediate second evolution blocked until Lv.36
    const evoDouble = applyEvolveCreature(evo1.state, creatureId, now + 600);
    assert.equal(evoDouble.ok, false);
  }

  // 6. Legacy One-Time Focus Import
  {
    const state = cloneInitial();
    const imp1 = applyImportLegacyFocus(state, 350, 350, now);
    assert.equal(imp1.ok, true);
    assert.equal(imp1.state.totalFocusMinutes, 350);
    assert.equal(imp1.state.profile.legacyImported, true);

    const imp2 = applyImportLegacyFocus(imp1.state, 100, 100, now + 1000);
    assert.equal(imp2.ok, false, 'Legacy import must be strictly one-time');
  }

  // 7. Wave 2 & PokéVinaDex Creature Catalog, Evolution Graph & Recruitment
  {
    assert.equal(
      CREATURE_SPECIES.length,
      78,
      'Expected all 78 Wave 1, Wave 2 & PokéVinaDex species'
    );
    const speciesIds = new Set(CREATURE_SPECIES.map((s) => s.id));
    assert.equal(speciesIds.size, CREATURE_SPECIES.length, 'Species IDs must be unique');
    const dexNumbers = new Set(CREATURE_SPECIES.map((s) => s.dexNumber));
    assert.equal(
      dexNumbers.size,
      CREATURE_SPECIES.length,
      'Dex numbers must be unique across all 78 species'
    );

    for (const sp of CREATURE_SPECIES) {
      if (sp.evolvesTo) {
        assert.ok(
          speciesIds.has(sp.evolvesTo),
          `Invalid evolvesTo target ${sp.evolvesTo} on ${sp.id}`
        );
      }
      if (sp.stage === 1) {
        assert.ok(
          typeof sp.recruitCostCoins === 'number' && sp.recruitCostCoins > 0,
          `Stage 1 species ${sp.id} must be recruitable`
        );
      }
    }

    for (const region of ISLAND_REGIONS) {
      for (const wid of region.wildCreatureIds) {
        assert.ok(
          speciesIds.has(wid),
          `Invalid wildCreatureId ${wid} on region ${region.id}`
        );
      }
    }

    // Recruit #056 Sả, #195 Muối, and #121 Thuyền Thúng after adding Creature Houses, then verify evolutions
    let state = cloneInitial();
    state.currencies.coins = 600;
    const houseRes1 = applyBuyAndPlaceBuilding(
      state,
      'creature_house',
      'starter',
      20,
      11,
      0,
      now
    );
    assert.equal(houseRes1.ok, true);
    state = houseRes1.state;

    const houseRes2 = applyBuyAndPlaceBuilding(
      state,
      'creature_house',
      'starter',
      6,
      13,
      0,
      now + 1
    );
    assert.equal(houseRes2.ok, true);
    state = houseRes2.state;

    // #056 Sả -> #057 Hương Mao (Lv.16)
    const recruitedSa = applyRecruitCreature(state, 'sa', now + 10);
    assert.equal(recruitedSa.ok, true);
    state = recruitedSa.state;
    const saCreature = state.creatures.find((c) => c.speciesId === 'sa')!;
    assert.ok(saCreature, 'Recruited Sả should be in roster');

    state.creatures = state.creatures.map((c) =>
      c.id === saCreature.id ? { ...c, level: 16 } : c
    );
    const evoSa = applyEvolveCreature(state, saCreature.id, now + 20);
    assert.equal(evoSa.ok, true);
    assert.equal(
      evoSa.state.creatures.find((c) => c.id === saCreature.id)?.speciesId,
      'huong_mao'
    );
    state = evoSa.state;

    // #195 Muối -> #196 Kết (Lv.16) -> #197 Tinh (Lv.36)
    const recruitedMuoi = applyRecruitCreature(state, 'muoi', now + 30);
    assert.equal(recruitedMuoi.ok, true);
    state = recruitedMuoi.state;
    const muoiCreature = state.creatures.find((c) => c.speciesId === 'muoi')!;
    assert.ok(muoiCreature, 'Recruited Muối should be in roster');

    state.creatures = state.creatures.map((c) =>
      c.id === muoiCreature.id ? { ...c, level: 16 } : c
    );
    const evoKet = applyEvolveCreature(state, muoiCreature.id, now + 40);
    assert.equal(evoKet.ok, true);
    assert.equal(
      evoKet.state.creatures.find((c) => c.id === muoiCreature.id)?.speciesId,
      'ket'
    );

    const readyForTinh: GameState = {
      ...evoKet.state,
      creatures: evoKet.state.creatures.map((c) =>
        c.id === muoiCreature.id ? { ...c, level: 36 } : c
      ),
    };
    const evoTinh = applyEvolveCreature(readyForTinh, muoiCreature.id, now + 50);
    assert.equal(evoTinh.ok, true);
    assert.equal(
      evoTinh.state.creatures.find((c) => c.id === muoiCreature.id)?.speciesId,
      'tinh'
    );

    // #121 Thuyền Thúng -> #122 Ghe (Lv.16) -> #123 Thuyền Rồng (Lv.36)
    const recruitedBoat = applyRecruitCreature(evoTinh.state, 'thuyen_thung', now + 60);
    assert.equal(recruitedBoat.ok, true);
    const boatCreature = recruitedBoat.state.creatures.find(
      (c) => c.speciesId === 'thuyen_thung'
    )!;
    assert.ok(boatCreature, 'Recruited Thuyền Thúng should be in roster');
    const boatLv16: GameState = {
      ...recruitedBoat.state,
      creatures: recruitedBoat.state.creatures.map((c) =>
        c.id === boatCreature.id ? { ...c, level: 16 } : c
      ),
    };
    const evoGhe = applyEvolveCreature(boatLv16, boatCreature.id, now + 70);
    assert.equal(evoGhe.ok, true);
    assert.equal(
      evoGhe.state.creatures.find((c) => c.id === boatCreature.id)?.speciesId,
      'ghe'
    );
    const boatLv36: GameState = {
      ...evoGhe.state,
      creatures: evoGhe.state.creatures.map((c) =>
        c.id === boatCreature.id ? { ...c, level: 36 } : c
      ),
    };
    const evoRong = applyEvolveCreature(boatLv36, boatCreature.id, now + 80);
    assert.equal(evoRong.ok, true);
    assert.equal(
      evoRong.state.creatures.find((c) => c.id === boatCreature.id)?.speciesId,
      'thuyen_rong'
    );

    // #094 Dã Tràng Se Cát -> #095 Cua Xe Tăng (Lv.16)
    const tankState: GameState = {
      ...evoRong.state,
      currencies: { ...evoRong.state.currencies, coins: 300 },
    };
    const recruitedCrab = applyRecruitCreature(tankState, 'da_trang_se_cat', now + 90);
    assert.equal(recruitedCrab.ok, true);
    const crabCreature = recruitedCrab.state.creatures.find(
      (c) => c.speciesId === 'da_trang_se_cat'
    )!;
    assert.ok(crabCreature, 'Recruited Dã Tràng Se Cát should be in roster');
    const crabLv16: GameState = {
      ...recruitedCrab.state,
      creatures: recruitedCrab.state.creatures.map((c) =>
        c.id === crabCreature.id ? { ...c, level: 16 } : c
      ),
    };
    const evoTank = applyEvolveCreature(crabLv16, crabCreature.id, now + 100);
    assert.equal(evoTank.ok, true);
    assert.equal(
      evoTank.state.creatures.find((c) => c.id === crabCreature.id)?.speciesId,
      'cua_xe_tang'
    );
  }

  // 8. Trikimon Battle Engine (Training & PvP) + Element Triangle + Rewards
  {
    assert.equal(getElementMultiplier('grass', 'water_earth').effectiveness, 'super');
    assert.equal(getElementMultiplier('water_earth', 'fire').effectiveness, 'super');
    assert.equal(getElementMultiplier('fire', 'grass').effectiveness, 'super');
    assert.equal(getElementMultiplier('grass', 'fire').effectiveness, 'resist');

    const state = cloneInitial();
    const p1Team = state.creatures.slice(0, 3).map(createFighterFromOwned);
    // High-level p1 lead vs low-level enemy for deterministic KO verification
    p1Team[0].level = 20;
    p1Team[0].atk = 95;
    p1Team[0].spd = 80;
    const p2Team = [
      createFighterFromSpecies('muoi', 1, 'easy', 't1'),
      createFighterFromSpecies('sa', 1, 'easy', 't2'),
    ];

    let battle = createBattleState({
      mode: 'pvp_ranked',
      format: '3v3',
      difficulty: 'normal',
      p1Name: 'Player 1',
      p2Name: 'Rival',
      p2Subtitle: 'Test',
      p1Team,
      p2Team,
    });
    assert.equal(battle.activeTurnSide, 'p1');

    // Guard increases HP/charged state & passes turn
    const guarded = executeBattleAction(battle, 'p1', { type: 'guard' }, () => 0.5);
    assert.equal(guarded.nextState.p1Team[0].guarding, true);
    assert.equal(guarded.nextState.p1Team[0].charged, true);
    assert.equal(guarded.nextState.activeTurnSide, 'p2');

    // AI picks valid action
    const aiMove = chooseAiBattleAction(guarded.nextState, 'p2', () => 0.5);
    const aiRes = executeBattleAction(guarded.nextState, 'p2', aiMove, () => 0.5);
    battle = aiRes.nextState;
    assert.equal(battle.activeTurnSide, 'p1');

    // P1 switches to teammate 1
    const switched = executeBattleAction(
      battle,
      'p1',
      { type: 'switch', targetIndex: 1 },
      () => 0.5
    );
    assert.equal(switched.nextState.p1Active, 1);

    // Finish opponent 1 with strong special from lead back
    battle = {
      ...switched.nextState,
      p1Active: 0,
      activeTurnSide: 'p1',
    };
    const hit1 = executeBattleAction(battle, 'p1', { type: 'special' }, () => 0.5);
    assert.equal(hit1.nextState.p2Team[0].hp, 0, 'First enemy should faint');
    assert.equal(hit1.nextState.p2Active, 1, 'Second enemy should swap in automatically');
    assert.equal(hit1.nextState.phase, 'PLAYING');

    // Knock out remaining enemy using tech skill
    const hit2 = executeBattleAction(
      { ...hit1.nextState, activeTurnSide: 'p1' },
      'p1',
      { type: 'tech' },
      () => 0.5
    );
    assert.equal(hit2.nextState.phase, 'VICTORY');
    assert.equal(hit2.nextState.winnerSide, 'p1');

    // Verify Ranked PvP reward & Elo update
    const rankedWin = applyCompleteBattle(
      state,
      {
        mode: 'pvp_ranked',
        difficulty: 'normal',
        won: true,
        participantCreatureIds: [state.creatures[0].id],
        enemyAverageLevel: 5,
        enemyCount: 2,
      },
      now + 100
    );
    assert.equal(rankedWin.ok, true);
    assert.ok(rankedWin.state.currencies.coins > state.currencies.coins);
    assert.ok((rankedWin.state.battleStats?.pvpRating ?? 1000) > 1000);
    assert.equal(rankedWin.state.battleStats?.pvpWins, 1);

    // Local 2P PvP grants 0 coins & 0 Elo change
    const localPvp = applyCompleteBattle(
      rankedWin.state,
      {
        mode: 'pvp_local',
        difficulty: 'normal',
        won: true,
        participantCreatureIds: [],
        enemyAverageLevel: 20,
        enemyCount: 3,
      },
      now + 200
    );
    assert.equal(localPvp.state.currencies.coins, rankedWin.state.currencies.coins);
    assert.equal(
      localPvp.state.battleStats?.pvpRating,
      rankedWin.state.battleStats?.pvpRating
    );

    // Training Mode: lower Coins (easy 2, normal 3, hard 5, boss 7), strict daily cap (20 Coins / 5 rewarded wins)
    // while continuing to grant full EXP even after the Coin cap is reached, and resetting next day.
    let trainState = cloneInitial();
    const startCoins = trainState.currencies.coins;
    const starterId = trainState.creatures[0].id;
    const trainNoon = new Date(2026, 11, 10, 12, 0, 0).getTime();

    // Win 1 (easy): +2 Coins, 0 food drop
    const easyWin = applyCompleteBattle(
      trainState,
      {
        mode: 'training',
        difficulty: 'easy',
        won: true,
        participantCreatureIds: [starterId],
        enemyAverageLevel: 3,
        enemyCount: 2,
      },
      trainNoon
    );
    assert.equal(easyWin.ok, true);
    assert.equal(easyWin.state.currencies.coins, startCoins + 2);
    assert.equal(easyWin.state.battleStats?.trainingCoinsToday, 2);
    assert.equal(easyWin.state.battleStats?.trainingWinsToday, 1);
    assert.equal(
      easyWin.state.inventory.creature_food,
      trainState.inventory.creature_food
    );
    trainState = easyWin.state;

    // Win 2 (normal): +3 Coins
    const normalWin = applyCompleteBattle(
      trainState,
      {
        mode: 'training',
        difficulty: 'normal',
        won: true,
        participantCreatureIds: [starterId],
        enemyAverageLevel: 5,
        enemyCount: 2,
      },
      trainNoon + 100
    );
    assert.equal(normalWin.state.currencies.coins, startCoins + 5);
    trainState = normalWin.state;

    // Win 3 (hard): +5 Coins, still 0 bonus food (only boss drops food)
    const hardWin = applyCompleteBattle(
      trainState,
      {
        mode: 'training',
        difficulty: 'hard',
        won: true,
        participantCreatureIds: [starterId],
        enemyAverageLevel: 8,
        enemyCount: 2,
      },
      trainNoon + 200
    );
    assert.equal(hardWin.state.currencies.coins, startCoins + 10);
    assert.equal(
      hardWin.state.inventory.creature_food,
      trainState.inventory.creature_food
    );
    trainState = hardWin.state;

    // Win 4 (boss): +7 Coins (total 17) AND +1 creature_food inside daily cap
    const bossWin1 = applyCompleteBattle(
      trainState,
      {
        mode: 'training',
        difficulty: 'boss',
        won: true,
        participantCreatureIds: [starterId],
        enemyAverageLevel: 12,
        enemyCount: 3,
      },
      trainNoon + 300
    );
    assert.equal(bossWin1.state.currencies.coins, startCoins + 17);
    assert.equal(
      bossWin1.state.inventory.creature_food,
      trainState.inventory.creature_food + 1
    );
    trainState = bossWin1.state;

    // Win 5 (boss): raw is +7 Coins, clamped to remaining 3 Coins (cap = 20 Coins / 5 wins)
    const bossWin2 = applyCompleteBattle(
      trainState,
      {
        mode: 'training',
        difficulty: 'boss',
        won: true,
        participantCreatureIds: [starterId],
        enemyAverageLevel: 12,
        enemyCount: 3,
      },
      trainNoon + 400
    );
    assert.equal(
      bossWin2.state.battleStats?.trainingCoinsToday,
      TRAINING_DAILY_COIN_CAP
    );
    assert.equal(
      bossWin2.state.battleStats?.trainingWinsToday,
      TRAINING_DAILY_REWARD_WINS
    );
    assert.equal(
      bossWin2.state.currencies.coins,
      startCoins + TRAINING_DAILY_COIN_CAP
    );
    trainState = bossWin2.state;

    // Win 6 (boss after daily cap): 0 Coins, 0 bonus creature_food, BUT Triki still earns full EXP
    const beforeCapXp = trainState.creatures[0].xp;
    const beforeCapLevel = trainState.creatures[0].level;
    const beforeCapFood = trainState.inventory.creature_food;
    const cappedWin = applyCompleteBattle(
      trainState,
      {
        mode: 'training',
        difficulty: 'boss',
        won: true,
        participantCreatureIds: [starterId],
        enemyAverageLevel: 12,
        enemyCount: 3,
      },
      trainNoon + 500
    );
    assert.equal(
      cappedWin.state.currencies.coins,
      startCoins + TRAINING_DAILY_COIN_CAP,
      'Must award 0 Coins once daily Training cap is reached'
    );
    assert.equal(
      cappedWin.state.inventory.creature_food,
      beforeCapFood,
      'Must not drop bonus food after daily Training cap'
    );
    assert.equal(
      (cappedWin.data as { trainingCapReached?: boolean }).trainingCapReached,
      true
    );
    assert.ok(
      cappedWin.state.creatures[0].level > beforeCapLevel ||
        cappedWin.state.creatures[0].xp > beforeCapXp,
      'Training must still grant EXP even after daily Coin cap'
    );

    // Next calendar day resets Training Coin quota
    const nextDayNoon = trainNoon + 24 * 60 * 60 * 1000;
    const nextDayWin = applyCompleteBattle(
      cappedWin.state,
      {
        mode: 'training',
        difficulty: 'normal',
        won: true,
        participantCreatureIds: [starterId],
        enemyAverageLevel: 5,
        enemyCount: 2,
      },
      nextDayNoon
    );
    assert.equal(
      nextDayWin.state.currencies.coins,
      startCoins + TRAINING_DAILY_COIN_CAP + 3
    );
    assert.equal(nextDayWin.state.battleStats?.trainingCoinsToday, 3);
    assert.equal(nextDayWin.state.battleStats?.trainingWinsToday, 1);
  }

  // 9. Pixel Sprite Integrity: every species builds an 80x80 grid with valid palette & eyeCoords
  {
    for (const sp of CREATURE_SPECIES) {
      const bundle = buildCreatureArt80(sp.id);
      assert.equal(
        bundle.grid.length,
        80,
        `${sp.id} sprite grid must have 80 rows`
      );
      let nonEmptyCount = 0;
      for (let y = 0; y < bundle.grid.length; y++) {
        const row = bundle.grid[y];
        assert.equal(row.length, 80, `${sp.id} row ${y} must be 80 chars`);
        for (let x = 0; x < row.length; x++) {
          const ch = row[x];
          if (ch !== '.') {
            nonEmptyCount++;
            assert.ok(
              Boolean(bundle.palette[ch]),
              `${sp.id} uses unmapped palette key "${ch}" at (${x},${y})`
            );
          }
        }
      }
      assert.ok(nonEmptyCount > 150, `${sp.id} sprite must not be blank`);
      assert.ok(
        bundle.eyeCoords.length >= 1 && bundle.eyeCoords.length <= 3,
        `${sp.id} must define 1-3 valid eye coordinates`
      );
      for (const eye of bundle.eyeCoords) {
        assert.ok(
          eye.x >= 0 && eye.x < 80 && eye.y >= 0 && eye.y < 80,
          `${sp.id} eye coordinate (${eye.x},${eye.y}) out of 80x80 bounds`
        );
      }
    }
  }

  console.log('✅ All 9 authoritative game-rule & sprite test suites passed!');
}

runAllTests();

