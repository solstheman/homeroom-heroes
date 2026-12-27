export type AbilityTrigger = 'ORDER_BONUS' | 'ON_ATTACK' | 'ON_HIT' | 'PASSIVE';

export type EffectType =
  | 'BUFF_ATK'
  | 'EXECUTE_BONUS'
  | 'LIGHTNING_STRIKE'
  | 'DEBUFF_TARGET_ATK'
  | 'BUFF_NEXT_ALLY'
  | 'TAUNT'
  | 'PRISTINE_BONUS'
  | 'DAMAGE_REDUCTION'
  | 'REVENGE'
  | 'PIERCE_TAUNT'
  | 'PUNISH_SLOW'
  | 'EVASION_AURA'
  | 'UNDERDOG';

export interface CardAbility {
  trigger: AbilityTrigger;
  effectType: EffectType;
  value: number;
  description: string;
  orderCondition?: 1 | 2 | 3;
}

export interface CardDefinition {
  id: string;
  name: string;
  baseAtk: number;
  shield?: number;
  ability: CardAbility | null;
  flavorText: string;
  isBossOnly?: boolean;
}

export interface KidDefinition {
  id: string;
  name: string;
  nickname: string;
  color: string;
  baseDef: number;
  defaultCardId: string;
  deck: string[];
  bio: string;
}

export interface EncounterEnemy {
  kidId: string;
  name: string;
  baseDef: number;
  cardId: string;
}

export interface EncounterDefinition {
  id: string;
  stage: number;
  name: string;
  subtitle: string;
  description: string;
  enemies: EncounterEnemy[];
}

export type CombatPhase = 'CARD_PICK' | 'PLAYER_TURN' | 'ENEMY_TURN' | 'RESOLUTION';

export interface BattleSlot {
  kidId: string;
  name: string;
  cardId: string;
  deck: string[];
  drawPile: string[];
  discardPile: string[];
  drawnCardIds: string[];
  pickedCardId: string | null;
  baseAtk: number;
  currentAtk: number;
  baseDef: number;
  currentHp: number;
  shieldTokens: number;
  isKnockedOut: boolean;
  order: 1 | 2 | 3 | null;
  targetIndex: number | null;
  hasTaunt: boolean;
  isAlly: boolean;
  hasActed: boolean;
  roundAtkModifier: number;
  hitsTakenThisRound: number;
}

export interface BattleEvent {
  type:
  | 'PHASE_CHANGE'
  | 'ATTACK'
  | 'DAMAGE'
  | 'KNOCKOUT'
  | 'PASSIVE_TRIGGER'
  | 'TAUNT_INTERCEPT'
  | 'BUFF'
  | 'SHIELD';
  actorSide?: 'PLAYER' | 'ENEMY';
  actorIndex?: number;
  targetSide?: 'PLAYER' | 'ENEMY';
  targetIndex?: number;
  amount?: number;
  shieldAbsorbed?: number;
  unblockedAmount?: number;
  description: string;
}

export interface BattleState {
  round: number;
  phase: CombatPhase;
  playerSlots: BattleSlot[];
  enemySlots: BattleSlot[];
  combatLog: string[];
  winner: 'PLAYER' | 'ENEMY' | null;
  events?: BattleEvent[];
  playerActionsTaken: number;
  pendingPlayerAtkBuff: number;
  pendingEnemyAtkBuff: number;
  roundHistory: BattleStateSnapshot[];
}

export type BattleStateSnapshot = Omit<BattleState, 'roundHistory'>;

export interface SquadMember {
  kidId: string;
  name: string;
  baseDef?: number;
  deck: string[];
  activeCardId: string;
}

export interface Squad {
  squadMembers: SquadMember[];
  allCards: string[];
}

export type OverworldTileType =
  | 'floor'
  | 'wall'
  | 'hallway'
  | 'grass'
  | 'locker'
  | 'desk'
  | 'chalkboard'
  | 'courtyard'
  | 'carpet'
  | 'door';

export type OverworldDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface GridPosition {
  x: number;
  y: number;
}

export interface OverworldAreaBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverworldAreaDefinition {
  id: string;
  name: string;
  subtitle: string;
  accentColor: string;
  bounds: OverworldAreaBounds;
}

export interface OverworldEncounterNode {
  id: string;
  encounterId: string;
  areaId: string;
  label: string;
  icon: string;
  x: number;
  y: number;
  isBoss: boolean;
  repeatable: boolean;
}

export interface OverworldMapDefinition {
  id: string;
  name: string;
  width: number;
  height: number;
  startPosition: GridPosition;
  tiles: OverworldTileType[][];
  areas: OverworldAreaDefinition[];
  nodes: OverworldEncounterNode[];
}

export interface OverworldState {
  mapId: string;
  leaderKidId: string;
  playerPosition: GridPosition;
  playerFacing: OverworldDirection;
  defeatedNodeIds: string[];
  clearCounts: Record<string, number>;
  activeEncounterNodeId: string | null;
}

export interface RunStateJSON {
  runId: string;
  currentEncounterIndex: number;
  squad: SquadMember[];
  overworld: OverworldState;
  activeBattle: BattleState | null;
  pendingBoosterPack?: Record<string, string[]> | null;
  isRunComplete: boolean;
  isRunDefeated: boolean;
  createdAt: string;
  updatedAt: string;
}
