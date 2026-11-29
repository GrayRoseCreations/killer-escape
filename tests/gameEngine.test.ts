import { describe, expect, it } from 'vitest';
import type { Card, Player } from '../src/types/game';
import {
  createInitialGameState,
  drawCardForPlayer,
  generateDeck,
  playKeyPairEscape,
  playSingleCard,
  sanitizeStateForSeat,
  toPublicState,
} from '../src/engine/gameEngine';

const players: Player[] = ['p1', 'p2', 'p3', 'p4'].map((id, index): Player => ({
  id,
  name: `Player ${index + 1}`,
  avatar: '',
  isBot: false,
  hand: [],
  status: 'ALIVE',
  seatId: `seat_${index + 1}`,
  isHidden: false,
  trapsCount: 0,
}));

const card = (id: string, type: Card['type']): Card => ({
  id,
  type,
  name: type,
  description: '',
});

describe('Killer Escape game engine', () => {
  it('creates 74 base cards and adds one Killer per opponent', () => {
    const { drawDeck, totalKillers } = generateDeck(4);
    expect(drawDeck).toHaveLength(74);
    expect(totalKillers).toBe(3);
  });

  it('deals three non-Killer cards per player and leaves 65 cards for four players', () => {
    const state = createInitialGameState('room', players);
    expect(state.players.every((player) => player.hand.length === 3)).toBe(true);
    expect(state.players.every((player) => player.hand.every((held) => held.type !== 'KILLER'))).toBe(true);
    expect(state.drawDeck).toHaveLength(65);
  });

  it('rejects unsupported table sizes', () => {
    expect(() => generateDeck(3)).toThrow(RangeError);
    expect(() => createInitialGameState('room', players.slice(0, 3))).toThrow(RangeError);
  });

  it('allows a matching key pair to escape and recycles the remaining hand', () => {
    const state = createInitialGameState('room', players);
    state.players[0].hand = [card('a', 'KEY_A'), card('b', 'KEY_B'), card('t', 'TRAP'), card('o', 'OBJECTIVE')];
    const result = playKeyPairEscape(state, 'p1', 'a', 'b');
    expect(result.players[0].status).toBe('ESCAPED');
    expect(result.players[0].hand).toEqual([]);
    expect(result.discardPile.some((held) => held.id === 'o')).toBe(true);
    expect(result.drawDeck.some((held) => held.id === 't')).toBe(true);
  });

  it('does not start a final round when a Skeleton Key pair escapes', () => {
    const state = createInitialGameState('room', players);
    state.players[0].hand = [card('sk1', 'SKELETON_KEY'), card('sk2', 'SKELETON_KEY')];
    const result = playKeyPairEscape(state, 'p1', 'sk1', 'sk2');
    expect(result.players[0].status).toBe('ESCAPED');
    expect(result.finalRoundCounter).toBeNull();
    expect(result.currentTurnIndex).toBe(1);
  });

  it('does not allow a player out of turn to draw or play cards', () => {
    const state = createInitialGameState('room', players);
    const before = state.players.map((player) => [...player.hand]);
    expect(drawCardForPlayer(state, 'p2')).toBe(state);
    expect(playSingleCard(state, 'p2', state.players[1].hand[0].id)).toBe(state);
    expect(state.players.map((player) => player.hand)).toEqual(before);
  });

  it('eliminates a player after three traps and discards their hand', () => {
    const state = createInitialGameState('room', players);
    state.players[0].hand = [card('t1', 'TRAP'), card('t2', 'TRAP'), card('t3', 'TRAP')];
    state.players[1].hand = [card('secret', 'OBJECTIVE')];
    let result = playSingleCard(state, 'p1', 't1', 'p2');
    result = playSingleCard(result, 'p1', 't2', 'p2');
    result = playSingleCard(result, 'p1', 't3', 'p2');
    expect(result.players[1].status).toBe('ELIMINATED');
    expect(result.discardPile.some((held) => held.id === 'secret')).toBe(true);
  });

  it('does not reveal a player who is protected by Shadow Hide', () => {
    const state = createInitialGameState('room', players);
    state.players[0].hand = [card('flood', 'FLOODLIGHT')];
    state.players[1].isHidden = true;
    const result = playSingleCard(state, 'p1', 'flood', 'p2');
    expect(result.revealedHands).toBeNull();
  });

  it('does not salvage the Salvage card itself when the discard pile is empty', () => {
    const state = createInitialGameState('room', players);
    state.players[0].hand = [card('salvage', 'SALVAGE')];
    state.discardPile = [];
    const result = playSingleCard(state, 'p1', 'salvage');
    expect(result.players[0].hand).toEqual([]);
    expect(result.discardPile.map((held) => held.id)).toEqual(['salvage']);
  });

  it('skips the right-hand opponent after You Go First', () => {
    const state = createInitialGameState('room', players);
    state.players[0].hand = [card('skip', 'YOU_GO_FIRST')];
    state.drawDeck = [
      card('d1', 'OBJECTIVE'),
      card('d2', 'OBJECTIVE'),
      card('d3', 'OBJECTIVE'),
    ];
    let result = playSingleCard(state, 'p1', 'skip');
    result = drawCardForPlayer(result, 'p1');
    result = drawCardForPlayer(result, 'p2');
    result = drawCardForPlayer(result, 'p3');
    expect(result.players[result.currentTurnIndex].id).toBe('p1');
    expect(result.logs.some((entry) => entry.includes('Player 4 skips their turn'))).toBe(true);
  });

  it('keeps opponent cards and draw-deck contents private in player/public views', () => {
    const state = createInitialGameState('room', players);
    expect(sanitizeStateForSeat(state, 'p1').players[1].hand[0].name).toBe('Hidden Card');
    const publicState = toPublicState(state);
    expect(publicState.players[0]).not.toHaveProperty('hand');
    expect(publicState.players[0].handCount).toBe(3);
    expect(publicState).not.toHaveProperty('drawDeck');
    expect(publicState).not.toHaveProperty('peekedCards');
  });
});
