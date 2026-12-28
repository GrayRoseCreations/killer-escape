import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/engine';
import { createMatch } from '../src/engine/setup';
import type { Card, CardType, GameState } from '../src/types/game';

const seats = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), isBot: false }));
const cards = (...types: CardType[]): Card[] => types.map((type, i) => ({ id: `${type}_t${i}`, type }));

/** A match with a known draw deck (first card on top) and a known hand for player a. */
function match(deck: CardType[], hand: CardType[] = []): GameState {
  const state = createMatch(seats);
  // Put the shuffled players back in a known order.
  state.public.players.sort((x, y) => x.id.localeCompare(y.id));
  state.public.turnPlayerId = 'a';
  state.secret.drawDeck = cards(...deck);
  state.hands.a = cards(...hand);
  return state;
}

function draw(state: GameState, playerId = 'a') {
  const result = applyMove(state, { type: 'DRAW', playerId });
  if (!result.ok) throw new Error(result.error);
  return result;
}

const inDeck = (state: GameState, type: CardType) =>
  state.secret.drawDeck.filter((c) => c.type === type).length;

describe('turns', () => {
  it('shuffles the turn order when the match starts', () => {
    // A random source that always gives 0 moves the first seat to the end.
    const state = createMatch(seats, () => 0);
    expect(state.public.players.map((p) => p.id).join('')).toBe('bcda');
    expect(state.public.turnPlayerId).toBe('b');
  });

  it('draws a card and passes the turn without changing the old state', () => {
    const before = match(['RUN', 'HIDE']);
    const { state } = draw(before);
    expect(state.hands.a.length).toBe(1);
    expect(state.public.turnPlayerId).toBe('b');
    expect(state.public.drawDeckCount).toBe(1);
    expect(before.hands.a.length).toBe(0);
  });

  it('refuses a move out of turn', () => {
    expect(applyMove(match(['RUN']), { type: 'DRAW', playerId: 'b' }).ok).toBe(false);
  });

  it('skips eliminated players and follows the turn direction', () => {
    const start = match(['RUN']);
    start.public.turnDirection = -1;
    start.public.players[3].status = 'ELIMINATED';
    expect(draw(start).state.public.turnPlayerId).toBe('c');
  });

  it('moves 10 discards into an empty deck', () => {
    const start = match([]);
    start.secret.discardPile = cards(...Array<CardType>(15).fill('RUN'));
    const { state } = draw(start);
    expect(state.public.drawDeckCount).toBe(9);
    expect(state.public.discardCount).toBe(5);
  });
});

describe('killers', () => {
  it('eliminates a player and keeps the hand as a corpse pile', () => {
    const { state, events } = draw(match(['KILLER', 'RUN'], ['HIDE', 'STEAL']));
    expect(state.public.players[0].status).toBe('ELIMINATED');
    expect(state.public.players[0].corpseCount).toBe(2);
    expect(state.secret.outcomes.a).toBe('KILLER_DRAW');
    expect(inDeck(state, 'KILLER')).toBe(0);
    expect(events[0].type).toBe('ELIMINATED');
  });

  it('is blocked by a Heavy Object and goes back into the deck', () => {
    const { state } = draw(match(['KILLER', 'RUN'], ['HEAVY_OBJECT']));
    expect(state.public.players[0].status).toBe('ALIVE');
    expect(state.hands.a.length).toBe(0);
    expect(inDeck(state, 'KILLER')).toBe(1);
    expect(state.secret.heavySaves).toBe(1);
  });

  it('goes to the bottom when Radio is at 4', () => {
    const start = match(['KILLER', 'RUN', 'HIDE'], ['HEAVY_OBJECT']);
    start.public.objectives.RADIO = 4;
    const deck = draw(start).state.secret.drawDeck;
    expect(deck[deck.length - 1].type).toBe('KILLER');
  });

  it('records a death on a You go first! turn', () => {
    const start = match(['KILLER']);
    start.public.turnForced = true;
    expect(draw(start).state.secret.outcomes.a).toBe('AFTER_GO_FIRST');
  });

  it('ends the match when nobody is left', () => {
    const start = match(['KILLER']);
    for (const p of start.public.players.slice(1)) p.status = 'ELIMINATED';
    expect(draw(start).state.public.status).toBe('ENDED');
  });

  it('does not end the match for the last player alive', () => {
    const start = match(['RUN']);
    for (const p of start.public.players.slice(1)) p.status = 'ELIMINATED';
    const { state } = draw(start);
    expect(state.public.status).toBe('PLAYING');
    expect(state.public.turnPlayerId).toBe('a');
  });
});

describe('traps', () => {
  it('forces 2 draws and returns to the deck', () => {
    const { state } = draw(match(['TRAP', 'RUN', 'HIDE', 'STEAL']));
    expect(state.hands.a.length).toBe(2);
    expect(inDeck(state, 'TRAP')).toBe(1);
    expect(state.public.discardCount).toBe(0);
  });

  it('adds 2 more draws for a second Trap, and three do not eliminate', () => {
    const { state } = draw(match(['TRAP', 'TRAP', 'TRAP', 'RUN', 'RUN', 'RUN', 'RUN']));
    expect(state.public.players[0].status).toBe('ALIVE');
    expect(state.hands.a.length).toBe(4);
    expect(inDeck(state, 'TRAP')).toBe(3);
  });

  it('is removed when Build a Trap is at 4', () => {
    const start = match(['TRAP', 'RUN', 'HIDE']);
    start.public.objectives.TRAP = 4;
    expect(inDeck(draw(start).state, 'TRAP')).toBe(0);
  });

  it('records a death during Trap draws', () => {
    const { state } = draw(match(['TRAP', 'KILLER', 'RUN']));
    expect(state.secret.outcomes.a).toBe('TRAP_DRAW');
    expect(inDeck(state, 'TRAP')).toBe(1);
  });

  it('stops the Trap draws after a block', () => {
    const { state } = draw(match(['TRAP', 'KILLER', 'RUN'], ['HEAVY_OBJECT']));
    expect(state.hands.a.length).toBe(0);
    expect(state.public.drawDeckCount).toBe(3);
  });
});
