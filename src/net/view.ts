import type { GameState } from '../types/game';

/** What one player may see: public information, their own hand and their own choice. */
export function viewFor(state: GameState, playerId: string): GameState {
  const { choice } = state.secret;
  return {
    public: state.public,
    hands: { [playerId]: state.hands[playerId] ?? [] },
    secret: {
      drawDeck: [],
      discardPile: [],
      corpsePiles: {},
      removed: [],
      outcomes: {},
      heavySaves: 0,
      choice: choice?.playerId === playerId ? choice : null,
    },
  };
}
