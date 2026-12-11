import { CREATURE_SPECIES, getCreatureSpecies } from '../data/gameData';
import { CreatureElement, OwnedCreature } from '../types/game';

export type BattleMode = 'training' | 'pvp_ranked' | 'pvp_local';
export type BattleFormat = '1v1' | '3v3';
export type BattleDifficulty = 'easy' | 'normal' | 'hard' | 'boss';

export interface BattleFighter {
  uid: string;
  speciesId: string;
  name: string;
  dexNumber: string;
  element: CreatureElement;
  level: number;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  skills: string[];
  guarding: boolean;
  charged: boolean;
  techCooldown: number;
  specialCooldown: number;
  sourceCreatureId?: string;
}

export type BattleAction =
  | { type: 'basic' | 'tech' | 'special' | 'guard' }
  | { type: 'switch'; targetIndex: number };

export interface BattleTurnEvent {
  id: string;
  turn: number;
  actorSide: 'p1' | 'p2';
  targetSide?: 'p1' | 'p2';
  actorName: string;
  actorElement?: CreatureElement;
  skillName?: string;
  message: string;
  damage?: number;
  healed?: number;
  effectiveness: 'super' | 'resist' | 'neutral';
  isCrit?: boolean;
  actionType: 'basic' | 'tech' | 'special' | 'guard' | 'switch' | 'ko';
}

export interface BattleState {
  mode: BattleMode;
  format: BattleFormat;
  difficulty: BattleDifficulty;
  turnNumber: number;
  activeTurnSide: 'p1' | 'p2';
  phase: 'PLAYING' | 'VICTORY' | 'DEFEAT';
  winnerSide: 'p1' | 'p2' | null;
  p1Name: string;
  p2Name: string;
  p2Subtitle: string;
  p2Rating?: number;
  p1Team: BattleFighter[];
  p2Team: BattleFighter[];
  p1Active: number;
  p2Active: number;
  logs: BattleTurnEvent[];
  lastEvent: BattleTurnEvent | null;
}

export function getElementMultiplier(
  attacker: CreatureElement,
  defender: CreatureElement
): { mult: number; effectiveness: 'super' | 'resist' | 'neutral' } {
  if (
    (attacker === 'grass' && defender === 'water_earth') ||
    (attacker === 'water_earth' && defender === 'fire') ||
    (attacker === 'fire' && defender === 'grass')
  ) {
    return { mult: 1.35, effectiveness: 'super' };
  }
  if (
    (attacker === 'water_earth' && defender === 'grass') ||
    (attacker === 'fire' && defender === 'water_earth') ||
    (attacker === 'grass' && defender === 'fire')
  ) {
    return { mult: 0.8, effectiveness: 'resist' };
  }
  return { mult: 1.0, effectiveness: 'neutral' };
}

export function getPvpRankInfo(rating: number): {
  title: string;
  nextThreshold: number | null;
} {
  if (rating >= 1600) return { title: 'Vua Trikimon', nextThreshold: null };
  if (rating >= 1400) return { title: 'Huyền Thoại Bạch Kim', nextThreshold: 1600 };
  if (rating >= 1250) return { title: 'Bậc Thầy Vàng', nextThreshold: 1400 };
  if (rating >= 1120) return { title: 'Kỵ Sĩ Bạc', nextThreshold: 1250 };
  if (rating >= 1000) return { title: 'Chiến Binh Đồng', nextThreshold: 1120 };
  return { title: 'Tân Binh Đấu Trường', nextThreshold: 1000 };
}

export function createFighterFromOwned(
  creature: OwnedCreature
): BattleFighter {
  const sp = getCreatureSpecies(creature.speciesId);
  return {
    uid: `p1_${creature.id}`,
    speciesId: sp.id,
    name: creature.nickname || sp.name,
    dexNumber: sp.dexNumber,
    element: sp.element,
    level: creature.level,
    maxHp: creature.maxHp,
    hp: creature.maxHp,
    atk: creature.atk,
    def: creature.def,
    spd: creature.spd,
    skills:
      sp.skills.length >= 2
        ? sp.skills
        : [sp.skills[0] || 'Đánh Thường', 'Tuyệt Chiêu Thiên Nhiên'],
    guarding: false,
    charged: false,
    techCooldown: 0,
    specialCooldown: 0,
    sourceCreatureId: creature.id,
  };
}

export function createFighterFromSpecies(
  speciesId: string,
  level: number,
  difficulty: BattleDifficulty = 'normal',
  uidPrefix = 'foe'
): BattleFighter {
  const sp = getCreatureSpecies(speciesId);
  const safeLv = Math.max(1, Math.min(80, Math.round(level)));
  const scaleMult =
    difficulty === 'easy'
      ? 0.85
      : difficulty === 'hard'
      ? 1.12
      : difficulty === 'boss'
      ? 1.28
      : 1.0;

  const maxHp = Math.round((sp.baseStats.hp + (safeLv - 1) * 4) * scaleMult);
  const atk = Math.round((sp.baseStats.atk + (safeLv - 1) * 2) * scaleMult);
  const def = Math.round((sp.baseStats.def + (safeLv - 1) * 2) * scaleMult);
  const spd = Math.round((sp.baseStats.spd + (safeLv - 1) * 2) * scaleMult);

  return {
    uid: `${uidPrefix}_${sp.id}_${Math.random().toString(36).slice(2, 6)}`,
    speciesId: sp.id,
    name: sp.name,
    dexNumber: sp.dexNumber,
    element: sp.element,
    level: safeLv,
    maxHp,
    hp: maxHp,
    atk,
    def,
    spd,
    skills:
      sp.skills.length >= 2
        ? sp.skills
        : [sp.skills[0] || 'Đánh Thường', 'Tuyệt Chiêu Thiên Nhiên'],
    guarding: false,
    charged: false,
    techCooldown: 0,
    specialCooldown: 0,
  };
}

const RIVAL_TRAINERS = [
  { name: 'Minh Khôi', title: 'Kỵ Sĩ Đồng Lúa' },
  { name: 'Bảo Ngọc', title: 'Sư Phụ Thảo Mộc' },
  { name: 'Tuấn Kiệt', title: 'Chinh Phục Hỏa Sơn' },
  { name: 'Thảo Vy', title: 'Thủ Lĩnh Đầm Lầy' },
  { name: 'Hoàng Long', title: 'Bậc Thầy Linh Thạch' },
  { name: 'Khánh An', title: 'Nhà Sưu Tầm Phú Quốc' },
  { name: 'Gia Huy', title: 'Chiến Thần Bạc Liêu' },
  { name: 'Phương Linh', title: 'Y Tá Đồng Lau' },
];

export function generatePvpRival(
  playerTeam: OwnedCreature[],
  pvpRating: number,
  format: BattleFormat,
  rng: () => number = Math.random
): {
  rivalName: string;
  rivalTitle: string;
  rivalRating: number;
  team: BattleFighter[];
} {
  const trainer =
    RIVAL_TRAINERS[Math.floor(rng() * RIVAL_TRAINERS.length)] ?? RIVAL_TRAINERS[0];
  const avgLv =
    playerTeam.length > 0
      ? Math.max(
          1,
          Math.round(
            playerTeam.reduce((sum, c) => sum + c.level, 0) / playerTeam.length
          )
        )
      : 5;

  const ratingBonusLv = Math.max(0, Math.floor((pvpRating - 1000) / 85));
  const targetLv = Math.max(2, avgLv + ratingBonusLv);
  const count = format === '3v3' ? 3 : 1;

  // Prefer evolved Triki when rating or average level is higher
  const candidatePool = CREATURE_SPECIES.filter((sp) => {
    if (targetLv >= 30) return sp.stage >= 2 || !sp.evolvesTo;
    if (targetLv >= 14) return sp.stage <= 2;
    return sp.stage === 1;
  });
  const pool = candidatePool.length >= count ? candidatePool : CREATURE_SPECIES;

  const pickedIds = new Set<string>();
  const team: BattleFighter[] = [];
  let guard = 0;
  while (team.length < count && guard < 100) {
    guard++;
    const sp = pool[Math.floor(rng() * pool.length)];
    if (!sp || (pickedIds.has(sp.id) && pool.length >= count)) continue;
    pickedIds.add(sp.id);
    const lvJitter = Math.floor(rng() * 3) - 1;
    team.push(
      createFighterFromSpecies(
        sp.id,
        Math.max(1, targetLv + lvJitter),
        pvpRating >= 1350 ? 'hard' : 'normal',
        `pvp_${team.length}`
      )
    );
  }

  const rivalRating = Math.max(
    850,
    pvpRating + Math.round((rng() - 0.45) * 90)
  );

  return {
    rivalName: trainer.name,
    rivalTitle: trainer.title,
    rivalRating,
    team,
  };
}

export function createBattleState(params: {
  mode: BattleMode;
  format: BattleFormat;
  difficulty: BattleDifficulty;
  p1Name: string;
  p2Name: string;
  p2Subtitle: string;
  p2Rating?: number;
  p1Team: BattleFighter[];
  p2Team: BattleFighter[];
}): BattleState {
  const p1Lead = params.p1Team[0];
  const p2Lead = params.p2Team[0];
  // Higher speed goes first (ties go to p1)
  const firstTurn: 'p1' | 'p2' =
    p2Lead && p1Lead && p2Lead.spd > p1Lead.spd ? 'p2' : 'p1';

  const startMsg =
    firstTurn === 'p1'
      ? `${p1Lead.name} nhanh nhẹn hơn, giành quyền ra đòn trước!`
      : `${p2Lead.name} tốc độ cao hơn, mở màn giao tranh trước!`;

  const initEvent: BattleTurnEvent = {
    id: `ev_init_${Date.now()}`,
    turn: 1,
    actorSide: firstTurn,
    actorName: firstTurn === 'p1' ? p1Lead.name : p2Lead.name,
    message: startMsg,
    effectiveness: 'neutral',
    actionType: 'switch',
  };

  return {
    mode: params.mode,
    format: params.format,
    difficulty: params.difficulty,
    turnNumber: 1,
    activeTurnSide: firstTurn,
    phase: 'PLAYING',
    winnerSide: null,
    p1Name: params.p1Name,
    p2Name: params.p2Name,
    p2Subtitle: params.p2Subtitle,
    p2Rating: params.p2Rating,
    p1Team: params.p1Team,
    p2Team: params.p2Team,
    p1Active: 0,
    p2Active: 0,
    logs: [initEvent],
    lastEvent: initEvent,
  };
}

function findNextAliveIndex(team: BattleFighter[], excludeIdx: number): number {
  for (let i = 0; i < team.length; i++) {
    if (i !== excludeIdx && team[i].hp > 0) return i;
  }
  return -1;
}

export function executeBattleAction(
  battle: BattleState,
  side: 'p1' | 'p2',
  action: BattleAction,
  rng: () => number = Math.random
): { nextState: BattleState; events: BattleTurnEvent[] } {
  if (battle.phase !== 'PLAYING' || battle.activeTurnSide !== side) {
    return { nextState: battle, events: [] };
  }

  const p1Team = battle.p1Team.map((f) => ({ ...f }));
  const p2Team = battle.p2Team.map((f) => ({ ...f }));
  let p1Active = battle.p1Active;
  let p2Active = battle.p2Active;

  const actorTeam = side === 'p1' ? p1Team : p2Team;
  const foeTeam = side === 'p1' ? p2Team : p1Team;
  const actorIdx = side === 'p1' ? p1Active : p2Active;
  const foeIdx = side === 'p1' ? p2Active : p1Active;

  const actor = actorTeam[actorIdx];
  const foe = foeTeam[foeIdx];
  const foeSide: 'p1' | 'p2' = side === 'p1' ? 'p2' : 'p1';
  const events: BattleTurnEvent[] = [];

  const mkEvent = (
    partial: Omit<BattleTurnEvent, 'id' | 'turn'>
  ): BattleTurnEvent => ({
    id: `ev_${battle.turnNumber}_${Math.random().toString(36).slice(2, 7)}`,
    turn: battle.turnNumber,
    ...partial,
  });

  // Clear own guard from previous turn as soon as actor acts
  actor.guarding = false;

  if (action.type === 'switch') {
    const target = actorTeam[action.targetIndex];
    if (!target || target.hp <= 0 || action.targetIndex === actorIdx) {
      return { nextState: battle, events: [] };
    }
    if (side === 'p1') p1Active = action.targetIndex;
    else p2Active = action.targetIndex;

    events.push(
      mkEvent({
        actorSide: side,
        targetSide: side,
        actorName: target.name,
        actorElement: target.element,
        message: `${
          side === 'p1' ? battle.p1Name : battle.p2Name
        } thu hồi ${actor.name}, tung ${target.name} ra sân!`,
        effectiveness: 'neutral',
        actionType: 'switch',
      })
    );
  } else if (action.type === 'guard') {
    actor.guarding = true;
    actor.charged = true;
    actor.techCooldown = Math.max(0, actor.techCooldown - 1);
    actor.specialCooldown = Math.max(0, actor.specialCooldown - 1);
    const healAmt = Math.max(5, Math.round(actor.maxHp * 0.12));
    const prevHp = actor.hp;
    actor.hp = Math.min(actor.maxHp, actor.hp + healAmt);
    const actualHeal = actor.hp - prevHp;

    events.push(
      mkEvent({
        actorSide: side,
        targetSide: side,
        actorName: actor.name,
        actorElement: actor.element,
        skillName: 'Thủ Thế & Tụ Lực',
        message: `${actor.name} thủ thế & tụ lực! Giảm 55% sát thương, hồi ${actualHeal} HP và tăng +25% lực đánh kế tiếp.`,
        healed: actualHeal,
        effectiveness: 'neutral',
        actionType: 'guard',
      })
    );
  } else {
    // 'basic', 'tech', or 'special'
    const useSpecial = action.type === 'special' && actor.specialCooldown === 0;
    const useTech = action.type === 'tech' && actor.techCooldown === 0;
    const skillName = useSpecial
      ? actor.skills[2] || actor.skills[1] || 'Tuyệt Chiêu'
      : useTech
      ? actor.skills[1] || actor.skills[0] || 'Kỹ Năng Hệ'
      : actor.skills[0] || 'Đánh Thường';

    const basePower = useSpecial ? 1.48 : useTech ? 1.24 : 1.0;
    const chargeMult = actor.charged ? 1.25 : 1.0;
    actor.charged = false;

    if (useSpecial) {
      actor.specialCooldown = 2;
      actor.techCooldown = Math.max(0, actor.techCooldown - 1);
    } else if (useTech) {
      actor.techCooldown = 1;
      actor.specialCooldown = Math.max(0, actor.specialCooldown - 1);
    } else {
      actor.techCooldown = Math.max(0, actor.techCooldown - 1);
      actor.specialCooldown = Math.max(0, actor.specialCooldown - 1);
    }

    const { mult: elemMult, effectiveness } = getElementMultiplier(
      actor.element,
      foe.element
    );
    const critChance =
      (actor.element === 'fire' ? 0.18 : 0.1) +
      (useSpecial ? 0.08 : useTech ? 0.04 : 0);
    const isCrit = rng() < critChance;
    const critMult = isCrit ? 1.35 : 1.0;
    const randomSpread = 0.92 + rng() * 0.16;
    const guardMult = foe.guarding ? (useTech ? 0.72 : 0.45) : 1.0;

    // RPG damage formula balanced for 4-8 turn battles
    const atkDefRatio = (actor.atk * 1.35) / (actor.atk * 0.45 + foe.def * 0.95);
    const rawDamage =
      (12 + actor.level * 1.1 + actor.atk * 0.55 * atkDefRatio) *
      basePower *
      chargeMult *
      elemMult *
      critMult *
      randomSpread *
      guardMult;

    const finalDamage = Math.max(4, Math.round(rawDamage));
    foe.hp = Math.max(0, foe.hp - finalDamage);

    // Grass signature leech heal on special
    let healed = 0;
    if (useSpecial && actor.element === 'grass' && actor.hp > 0) {
      const leech = Math.max(3, Math.round(finalDamage * 0.16));
      const before = actor.hp;
      actor.hp = Math.min(actor.maxHp, actor.hp + leech);
      healed = actor.hp - before;
    }

    const effText =
      effectiveness === 'super'
        ? ' (Khắc chế cực mạnh!)'
        : effectiveness === 'resist'
        ? ' (Kém hiệu quả)'
        : '';
    const critText = isCrit ? ' [Chí mạng!]' : '';
    const guardText = foe.guarding ? ' (Đã bị phòng thủ cản bớt)' : '';
    const healText = healed > 0 ? ` Hút +${healed} HP.` : '';

    events.push(
      mkEvent({
        actorSide: side,
        targetSide: foeSide,
        actorName: actor.name,
        actorElement: actor.element,
        skillName,
        message: `${actor.name} dùng ${skillName} gây ${finalDamage} sát thương${critText}${effText}${guardText}.${healText}`,
        damage: finalDamage,
        healed: healed > 0 ? healed : undefined,
        effectiveness,
        isCrit,
        actionType: useSpecial ? 'special' : useTech ? 'tech' : 'basic',
      })
    );

    if (foe.hp === 0) {
      events.push(
        mkEvent({
          actorSide: foeSide,
          actorName: foe.name,
          message: `${foe.name} đã kiệt sức!`,
          effectiveness: 'neutral',
          actionType: 'ko',
        })
      );

      const nextAlive = findNextAliveIndex(foeTeam, foeIdx);
      if (nextAlive !== -1) {
        if (foeSide === 'p1') p1Active = nextAlive;
        else p2Active = nextAlive;
        events.push(
          mkEvent({
            actorSide: foeSide,
            actorName: foeTeam[nextAlive].name,
            message: `${foeTeam[nextAlive].name} vào sân tiếp ứng!`,
            effectiveness: 'neutral',
            actionType: 'switch',
          })
        );
      }
    }
  }

  const p1Alive = p1Team.some((f) => f.hp > 0);
  const p2Alive = p2Team.some((f) => f.hp > 0);

  let phase: BattleState['phase'] = 'PLAYING';
  let winnerSide: BattleState['winnerSide'] = null;
  if (!p2Alive) {
    phase = 'VICTORY';
    winnerSide = 'p1';
  } else if (!p1Alive) {
    phase = 'DEFEAT';
    winnerSide = 'p2';
  }

  const nextSide: 'p1' | 'p2' = side === 'p1' ? 'p2' : 'p1';
  const nextTurnNum =
    phase === 'PLAYING' && side === 'p2'
      ? battle.turnNumber + 1
      : battle.turnNumber;

  const nextState: BattleState = {
    ...battle,
    p1Team,
    p2Team,
    p1Active,
    p2Active,
    phase,
    winnerSide,
    activeTurnSide: phase === 'PLAYING' ? nextSide : battle.activeTurnSide,
    turnNumber: nextTurnNum,
    logs: [...events.slice().reverse(), ...battle.logs].slice(0, 24),
    lastEvent: events[0] ?? battle.lastEvent,
  };

  return { nextState, events };
}

export function chooseAiBattleAction(
  battle: BattleState,
  aiSide: 'p1' | 'p2' = 'p2',
  rng: () => number = Math.random
): BattleAction {
  const aiTeam = aiSide === 'p1' ? battle.p1Team : battle.p2Team;
  const foeTeam = aiSide === 'p1' ? battle.p2Team : battle.p1Team;
  const aiIdx = aiSide === 'p1' ? battle.p1Active : battle.p2Active;
  const foeIdx = aiSide === 'p1' ? battle.p2Active : battle.p1Active;

  const self = aiTeam[aiIdx];
  const foe = foeTeam[foeIdx];

  if (!self || !foe) return { type: 'basic' };

  const curMatchup = getElementMultiplier(self.element, foe.element);

  // In 3v3 hard/pvp_ranked, consider smart switch if heavily resisted & healthy counter exists
  if (
    battle.format === '3v3' &&
    curMatchup.effectiveness === 'resist' &&
    rng() < 0.55
  ) {
    const betterIdx = aiTeam.findIndex(
      (f, idx) =>
        idx !== aiIdx &&
        f.hp > f.maxHp * 0.35 &&
        getElementMultiplier(f.element, foe.element).effectiveness === 'super'
    );
    if (betterIdx !== -1) {
      return { type: 'switch', targetIndex: betterIdx };
    }
  }

  // Guard / recover when low HP
  if (self.hp < self.maxHp * 0.32 && !self.guarding && rng() < 0.45) {
    return { type: 'guard' };
  }

  // Prefer signature special off cooldown, then tech move
  if (self.specialCooldown === 0 && rng() < 0.7) {
    return { type: 'special' };
  }
  if (self.techCooldown === 0 && rng() < 0.65) {
    return { type: 'tech' };
  }

  if (rng() < 0.14 && !self.guarding) {
    return { type: 'guard' };
  }

  return { type: 'basic' };
}
