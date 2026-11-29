export type CardType =
  | 'KEY_A'
  | 'KEY_B'
  | 'SKELETON_KEY'
  | 'KILLER'
  | 'TRAP'
  | 'OBJECTIVE'
  | 'HIDE'
  | 'HEAL'
  | 'YOU_GO_FIRST'
  | 'FLASHLIGHT'
  | 'FLOODLIGHT'
  | 'SALVAGE'
  | 'SEARCH_THE_DEAD';

export interface Card {
  id: string;
  type: CardType;
  name: string;
  description: string;
}

export type PlayerStatus = 'ALIVE' | 'ESCAPED' | 'ELIMINATED';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  isBot: boolean;
  hand: Card[];
  status: PlayerStatus;
  seatId: string;
  isHidden: boolean;
  trapsCount: number;
}

export type GamePhase = 'LOBBY' | 'PLAYING' | 'ENDED';
export type GameActionType = 'PLAY_CARD' | 'DRAW_CARD' | 'END_TURN';

export interface GameAction {
  id: string;
  playerId: string;
  type: GameActionType;
  payload?: {
    cardId?: string;
    cardId1?: string;
    cardId2?: string;
    targetPlayerId?: string;
    targetCardId?: string;
  };
  timestamp: number;
}

export interface GameState {
  roomId: string;
  status: GamePhase;
  players: Player[];
  currentTurnIndex: number;
  drawDeck: Card[];
  discardPile: Card[];
  objectivesCompleted: number;
  maxObjectives: number;
  finalRoundCounter: number | null;
  turnTimer: number;
  winner: string | null;
  logs: string[];
  rhoBlockedPlayerId: string | null;
  peekedCards: { playerId: string; cards: Card[] } | null;
  revealedHands: { targetPlayerId: string; cards: Card[] } | null;
}

export interface PublicGameState extends Omit<GameState, 'drawDeck' | 'players' | 'peekedCards'> {
  drawDeckCount: number;
  players: Array<Omit<Player, 'hand'> & { handCount: number }>;
}
