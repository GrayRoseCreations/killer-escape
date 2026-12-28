// Shared game types. No screen or network code belongs here, so the same
// rules can later run on a server.

export type KeyType =
  | 'KEY_BRONZE_TOP' | 'KEY_BRONZE_BASE'
  | 'KEY_BRASS_TOP' | 'KEY_BRASS_BASE'
  | 'KEY_COPPER_TOP' | 'KEY_COPPER_BASE'
  | 'KEY_IRON_TOP' | 'KEY_IRON_BASE';

export type CardType =
  | 'FLASHLIGHT' | 'FLOODLIGHT' | 'EXPLORE' | 'HEAVY_OBJECT'
  | 'HIDE' | 'RUN' | 'YOU_GO_FIRST'
  | 'STEAL' | 'SEARCH_DEAD' | 'SALVAGE'
  | KeyType
  | 'BUILD_TRAP' | 'REPAIR_RADIO' | 'REPAIR_CAR'
  | 'TRAP' | 'KILLER';

export type CardCategory =
  | 'INFORMATION' | 'DEFENSE' | 'EVASION' | 'UTILITY'
  | 'SOLO_OBJECTIVE' | 'GROUP_OBJECTIVE' | 'HAZARD';

export type ObjectiveKey = 'TRAP' | 'RADIO' | 'CAR';

export interface CardDef {
  readonly type: CardType;
  readonly name: string;
  readonly category: CardCategory;
  readonly description: string;
  /** Copies in the 74-card deck. The Killer is 0: one is added per player. */
  readonly count: number;
}

/** One physical card. Its id names its type, so never put ids in public state. */
export interface Card {
  readonly id: string;
  readonly type: CardType;
}

export type PlayerStatus = 'ALIVE' | 'ELIMINATED' | 'ESCAPED';
export type MatchStatus = 'LOBBY' | 'PLAYING' | 'ENDED';

/** What everyone may see about a player. */
export interface PublicPlayer {
  id: string;
  name: string;
  isBot: boolean;
  status: PlayerStatus;
  isHidden: boolean;
  handCount: number;
  corpseCount: number;
}

/** Stored where every player can read it. Counts only, no hidden cards. */
export interface PublicState {
  status: MatchStatus;
  players: PublicPlayer[];
  turnPlayerId: string;
  turnDirection: 1 | -1;
  turnNumber: number;
  objectives: Record<ObjectiveKey, number>;
  lastRound: boolean;
  drawDeckCount: number;
  discardCount: number;
  log: string[];
}

/** Held by whoever runs the game: the host now, a server later. */
export interface SecretState {
  drawDeck: Card[];
  discardPile: Card[];
  corpsePiles: Record<string, Card[]>;
  removed: Card[];
}

/** Each player can read only their own entry. */
export type Hands = Record<string, Card[]>;

export interface GameState {
  public: PublicState;
  secret: SecretState;
  hands: Hands;
}

/** Every move is a request that the game runner checks before applying. */
export type MoveRequest =
  | { type: 'PLAY_CARD'; playerId: string; cardId: string; targetPlayerId?: string }
  | { type: 'PLAY_KEYS'; playerId: string; cardIds: [string, string] }
  | { type: 'DRAW'; playerId: string }
  | { type: 'CHOOSE'; playerId: string; cardIds: string[] };
