import { describe, expect, it } from 'vitest';
import {
  BASE_CARD_DEFINITIONS,
  BASE_DECK_COUNT,
  BASE_SAFE_DECK_COUNT,
  generateDeck,
} from '../src/data/cardsAndBots';
import {
  advanceTurn,
  createInitialGameState,
  drawCardForPlayer,
  playSingleCard,
  playSkeletonKeyPairEscape,
  resolvePendingChoice,
  sanitizeStateForSeat,
  toPublicState,
} from '../src/engine/gameEngine';
import type { Card, Player } from '../src/types/game';

function makePlayers(count = 4): Player[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    avatar: '',
    isBot: index > 0,
    hand: [],
    corpsePile: [],
    status: 'ALIVE',
    seatId: `seat_${index + 1}`,
    isHidden: false,
  }));
}

function hazard(type: 'KILLER' | 'HAZARD_TRAP'): Card {
  return {
    id: `test_${type}`,
    type,
    name: type === 'KILLER' ? 'Killer' : 'Trap',
    category: 'HAZARD',
    description: 'test hazard',
  };
}

describe('V5.7 game engine', () => {
  it('keeps the approved safe roster at 71 and adds hazards only after dealing', () => {
    expect(generateDeck()).toHaveLength(71);
    expect(BASE_SAFE_DECK_COUNT).toBe(71);
    expect(BASE_CARD_DEFINITIONS.reduce((total, definition) => total + definition.count, 0)).toBe(71);

    expect(BASE_DECK_COUNT).toBe(74);
    for (let count = 4; count <= 8; count += 1) {
      const state = createInitialGameState('room', makePlayers(count));
      const allCards = [
        ...state.drawDeck,
        ...state.players.flatMap((player) => player.hand),
      ];
      expect(allCards).toHaveLength(BASE_DECK_COUNT + count);
      expect(state.drawDeck.filter((card) => card.type === 'KILLER')).toHaveLength(count);
      expect(state.drawDeck.filter((card) => card.type === 'HAZARD_TRAP')).toHaveLength(3);
      expect(state.players.every((player) =>
        player.hand.every((card) => card.type !== 'KILLER' && card.type !== 'HAZARD_TRAP'),
      )).toBe(true);
    }

    expect(createInitialGameState('room', makePlayers(4)).drawDeck).toHaveLength(66);
    expect(createInitialGameState('room', makePlayers(8)).drawDeck).toHaveLength(58);
  });

  it('requires four to eight players and unique player IDs', () => {
    expect(() => createInitialGameState('room', makePlayers(3))).toThrow(RangeError);
    expect(() => createInitialGameState('room', makePlayers(9))).toThrow(RangeError);
    const duplicates = makePlayers();
    duplicates[1].id = duplicates[0].id;
    expect(() => createInitialGameState('room', duplicates)).toThrow('unique ID');
  });

  it('advances to the next active seat and resets the timer', () => {
    const state = createInitialGameState('room', makePlayers());
    state.players[1].status = 'ELIMINATED';
    state.turnTimer = 4;

    const next = advanceTurn(state);

    expect(next.currentTurnIndex).toBe(2);
    expect(next.turnTimer).toBe(30);
  });

  it('allows RHO to block a Killer and sends the Killer back to the deck', () => {
    const state = createInitialGameState('room', makePlayers());
    const rho = generateDeck().find((card) => card.type === 'RHO')!;
    state.players[0].hand = [rho];
    state.drawDeck = [hazard('KILLER')];

    const next = drawCardForPlayer(state, 'p1');

    expect(next.players[0].status).toBe('ALIVE');
    expect(next.players[0].hand).toHaveLength(0);
    expect(next.discardPile).toContain(rho);
    expect(next.drawDeck).toHaveLength(1);
    expect(next.drawDeck[0].type).toBe('KILLER');
    expect(next.currentTurnIndex).toBe(1);
  });

  it('puts a RHO-blocked Killer at the bottom of the deck after Radio reaches four', () => {
    const state = createInitialGameState('room', makePlayers());
    const rho = generateDeck().find((card) => card.type === 'RHO')!;
    const safeCard = generateDeck()[0];
    state.players[0].hand = [rho];
    state.objectiveProgress.RADIO = 4;
    state.drawDeck = [hazard('KILLER'), safeCard];

    const next = drawCardForPlayer(state, 'p1');

    expect(next.drawDeck[0]).toBe(safeCard);
    expect(next.drawDeck[1].type).toBe('KILLER');
  });

  it('moves an eliminated player hand into their corpse pile', () => {
    const state = createInitialGameState('room', makePlayers());
    const heldCard = generateDeck()[0];
    state.players[0].hand = [heldCard];
    state.drawDeck = [hazard('KILLER')];

    const next = drawCardForPlayer(state, 'p1');

    expect(next.players[0].status).toBe('ELIMINATED');
    expect(next.players[0].hand).toHaveLength(0);
    expect(next.players[0].corpsePile).toEqual([heldCard]);
    expect(next.removedFromGame[0].type).toBe('KILLER');
  });

  it('forces a Trap discard and keeps the hazard out of the discard pile', () => {
    const state = createInitialGameState('room', makePlayers());
    const heldCard = generateDeck()[0];
    const trap = hazard('HAZARD_TRAP');
    state.players[0].hand = [heldCard];
    state.drawDeck = [trap];

    const next = drawCardForPlayer(state, 'p1');

    expect(next.players[0].hand).toHaveLength(0);
    expect(next.discardPile).toContain(heldCard);
    expect(next.discardPile).not.toContain(trap);
    expect(next.drawDeck).toContain(trap);
    expect(next.currentTurnIndex).toBe(1);
  });

  it('removes triggered Traps after the Trap objective reaches four', () => {
    const state = createInitialGameState('room', makePlayers());
    const trap = hazard('HAZARD_TRAP');
    state.objectiveProgress.TRAP = 4;
    state.drawDeck = [trap];

    const next = drawCardForPlayer(state, 'p1');

    expect(next.removedFromGame).toContain(trap);
    expect(next.drawDeck).toHaveLength(0);
    expect(next.discardPile).not.toContain(trap);
  });

  it('escapes only with a matching Skeleton Key pair after the gauntlet', () => {
    const state = createInitialGameState('room', makePlayers());
    const deck = generateDeck();
    const top = deck.find((card) => card.type === 'SKELETON_KEY_1A')!;
    const base = deck.find((card) => card.type === 'SKELETON_KEY_1B')!;
    const spare = deck.find((card) => card.type === 'RHO')!;
    state.players[0].hand = [top, base, spare];
    state.drawDeck = deck.filter((card) => card !== top && card !== base && card !== spare).slice(0, 2);

    const next = playSkeletonKeyPairEscape(state, 'p1', top.id, base.id);

    expect(next.players[0].status).toBe('ESCAPED');
    expect(next.players[0].hand).toHaveLength(0);
    expect(next.removedFromGame).toEqual(expect.arrayContaining([top, base]));
    expect(next.discardPile).toContain(spare);
  });

  it('starts the final round on the sixth group objective and escapes its survivor', () => {
    const state = createInitialGameState('room', makePlayers());
    const deck = generateDeck();
    const objective = deck.find((card) => card.type === 'OBJECTIVE_CAR')!;
    const revealed = deck.filter((card) => card.category === 'UTILITY').slice(0, 2);
    state.players[0].hand = [objective];
    state.objectiveProgress.CAR = 5;
    state.drawDeck = revealed;

    const pending = playSingleCard(state, 'p1', objective.id);
    expect(pending.objectiveProgress.CAR).toBe(6);
    expect(pending.pendingChoice?.kind).toBe('EXPLORE');

    const next = resolvePendingChoice(pending, 'p1', {
      choice: 'KEEP',
      selectedCardId: revealed[0].id,
    });

    expect(next.players[0].status).toBe('ESCAPED');
    expect(next.finalRoundCounter).toBe(3);
    expect(next.currentTurnIndex).toBe(1);
  });

  it('keeps other players hands and the draw deck private in the public view', () => {
    const state = createInitialGameState('room', makePlayers());
    const privateCard = generateDeck()[0];
    state.players[0].hand = [privateCard];
    state.players[1].hand = [generateDeck()[1]];
    const sanitized = sanitizeStateForSeat(state, 'p1');
    const publicState = toPublicState(state);

    expect(sanitized.players[0].hand[0]).toEqual(privateCard);
    expect(sanitized.players[1].hand[0].id).toBe('masked_p2_0');
    expect(publicState.players[0]).not.toHaveProperty('hand');
    expect(publicState.players[0].handCount).toBe(1);
    expect(publicState.players[1].corpseCount).toBe(0);
    expect(publicState).not.toHaveProperty('drawDeck');
    expect(publicState.drawDeckCount).toBe(state.drawDeck.length);
  });
});
