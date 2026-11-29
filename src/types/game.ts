export type CardType =
  | 'FLASHLIGHT'
  | 'FLOODLIGHT'
  | 'EXPLORE'
  | 'RHO'
  | 'HIDE'
  | 'RUN'
  | 'YOU_GO_FIRST'
  | 'STEAL'
  | 'SEARCH_DEAD'
  | 'SALVAGE'
  | 'SKELETON_KEY_1A'
  | 'SKELETON_KEY_1B'
  | 'SKELETON_KEY_2A'
  | 'SKELETON_KEY_2B'
  | 'SKELETON_KEY_3A'
  | 'SKELETON_KEY_3B'
  | 'SKELETON_KEY_4A'
  | 'SKELETON_KEY_4B'
  | 'OBJECTIVE_TRAP'
  | 'OBJECTIVE_RADIO'
  | 'OBJECTIVE_CAR'
  | 'HAZARD_TRAP'
  | 'KILLER';

export type CardCategory =
  | 'INFORMATION'
  | 'DEFENSE'
  | 'EVASION'
  | 'UTILITY'
  | 'OBJECTIVE_SOLO'
  | 'OBJECTIVE_GROUP'
  | 'HAZARD';

export interface Card {
  readonly id: string;
  readonly type: CardType;
  readonly name: string;
  readonly category: CardCategory;
  readonly description: string;
  readonly keyPairId?: '1' | '2' | '3' | '4';
  readonly keyHalf?: 'A' | 'B';
}

export type PlayerStatus = 'ALIVE' | 'ELIMINATED' | 'ESCAPED';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  isBot: boolean;
  hand: Card[];
  corpsePile: Card[];
  status: PlayerStatus;
  seatId: string;
  isHidden: boolean;
}

export type GamePhase = 'LOBBY' | 'PLAYING' | 'ENDED';
export type ObjectiveKey = 'TRAP' | 'RADIO' | 'CAR';
export type ChoiceKind =
  | 'EXPLORE'
  | 'FLASHLIGHT'
  | 'FLOODLIGHT'
  | 'FLOODLIGHT_REORDER'
  | 'SEARCH_DEAD'
  | 'SALVAGE';

export interface PendingChoice {
  playerId: string;
  sourceCardType: CardType;
  kind: ChoiceKind;
  revealedCards?: Card[];
  options?: Card[];
  corpsePiles?: Array<{ targetPlayerId: string; cards: Card[] }>;
  targetPlayerId?: string;
  completedObjective?: boolean;
}

export interface GameState {
  roomId: string;
  status: GamePhase;
  players: Player[];
  currentTurnIndex: number;
  turnTimer: number;
  drawDeck: Card[];
  discardPile: Card[];
  removedFromGame: Card[];
  turnDirection: 1 | -1;
  forcedNextPlayerId: string | null;
  objectiveProgress: Record<ObjectiveKey, number>;
  finalRoundCounter: number | null;
  pendingChoice: PendingChoice | null;
  privateViews: Record<string, Card[]>;
  logs: string[];
  winnerTeam: 'SURVIVORS' | 'KILLER' | null;
}

export type GameActionType =
  | 'END_TURN'
  | 'DRAW_CARD'
  | 'PLAY_CARD'
  | 'PLAY_KEY_PAIR'
  | 'RESOLVE_CHOICE';

export interface GameAction {
  id: string;
  playerId: string;
  type: GameActionType;
  timestamp: number;
  payload?: {
    cardId?: string;
    cardIdA?: string;
    cardIdB?: string;
    targetPlayerId?: string;
    choice?: 'KEEP' | 'VIEW_CORPSE' | 'VIEW_DISCARD' | 'VIEW_DECK' | 'TAKE_CORPSE' | 'TAKE_SALVAGE';
    selectedCardId?: string;
    buryCardIds?: string[];
    topCardIds?: string[];
  };
}

export type GameActionDraft = Omit<GameAction, 'id' | 'timestamp'>;

export interface PublicPlayer extends Omit<Player, 'hand' | 'corpsePile'> {
  handCount: number;
  corpseCount: number;
}

export interface PublicGameState extends Omit<GameState, 'players' | 'drawDeck' | 'privateViews' | 'pendingChoice'> {
  players: PublicPlayer[];
  drawDeckCount: number;
}
