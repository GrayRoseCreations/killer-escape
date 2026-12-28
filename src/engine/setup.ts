// Creates a new match.
import { dealMatch, secureRandom, shuffle, type Random } from '../data/cards';
import type { GameState } from '../types/game';

export interface Seat {
  id: string;
  name: string;
  isBot: boolean;
}

/** Turn order is shuffled at the start. The players list is in turn order. */
export function createMatch(seats: readonly Seat[], random: Random = secureRandom): GameState {
  const order = shuffle(seats, random);
  const { hands, drawDeck } = dealMatch(order.map((s) => s.id), random);
  return {
    public: {
      status: 'PLAYING',
      players: order.map((s) => ({
        id: s.id,
        name: s.name,
        isBot: s.isBot,
        status: 'ALIVE',
        isHidden: false,
        handCount: hands[s.id].length,
        corpseCount: 0,
      })),
      turnPlayerId: order[0].id,
      turnDirection: 1,
      turnNumber: 1,
      turnForced: false,
      forcedNextPlayerId: null,
      objectives: { TRAP: 0, RADIO: 0, CAR: 0 },
      lastRound: false,
      choosingPlayerId: null,
      drawDeckCount: drawDeck.length,
      discardCount: 0,
      log: ['The match begins.'],
    },
    secret: { drawDeck, discardPile: [], corpsePiles: {}, removed: [], outcomes: {}, heavySaves: 0, choice: null },
    hands,
  };
}
