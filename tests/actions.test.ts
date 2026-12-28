import { describe, expect, it } from 'vitest';
import { pickBots } from '../src/data/bots';
import { botMove } from '../src/engine/bots';
import { applyMove } from '../src/engine/engine';
import { createMatch } from '../src/engine/setup';
import type { Card, CardType, GameState, MoveRequest } from '../src/types/game';

const seats = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), isBot: false }));
const cards = (tag: string, ...types: CardType[]): Card[] => types.map((type, i) => ({ id: `${type}_${tag}${i}`, type }));

function match(deck: CardType[], hand: CardType[]): GameState {
  const state = createMatch(seats);
  state.public.players.sort((x, y) => x.id.localeCompare(y.id));
  state.public.turnPlayerId = 'a';
  state.secret.drawDeck = cards('d', ...deck);
  state.hands.a = cards('h', ...hand);
  return state;
}

function run(state: GameState, move: MoveRequest) {
  const result = applyMove(state, move);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
const first = (state: GameState, extra: object = {}): MoveRequest =>
  ({ type: 'PLAY_CARD', playerId: 'a', cardId: state.hands.a[0].id, ...extra });

describe('cards', () => {
  it('Hide ends the turn without drawing', () => {
    const s = match(['RUN'], ['HIDE']);
    const after = run(s, first(s));
    expect(after.public.players[0].isHidden).toBe(true);
    expect(after.public.drawDeckCount).toBe(1);
    expect(after.public.turnPlayerId).toBe('b');
  });

  it('Run reverses the order', () => {
    const s = match(['RUN'], ['RUN']);
    expect(run(s, first(s)).public.turnPlayerId).toBe('d');
  });

  it('You go first! chooses who is next', () => {
    const s = match(['RUN'], ['YOU_GO_FIRST']);
    const after = run(s, first(s, { targetPlayerId: 'c' }));
    expect(after.public.turnPlayerId).toBe('c');
    expect(after.public.turnForced).toBe(true);
  });

  it('Steal takes a card and keeps the turn', () => {
    const s = match(['RUN'], ['STEAL']);
    const after = run(s, first(s, { targetPlayerId: 'b' }));
    expect(after.hands.a.length).toBe(1);
    expect(after.hands.b.length).toBe(2);
    expect(after.public.turnPlayerId).toBe('a');
  });

  it('Explore lets the player keep 1 of 2', () => {
    const s = match(['RUN', 'HIDE'], ['EXPLORE']);
    const shown = run(s, first(s));
    const after = run(shown, { type: 'CHOOSE', playerId: 'a', cardIds: [shown.secret.choice!.cards[1].id] });
    expect(after.hands.a[0].type).toBe('HIDE');
    expect(after.public.drawDeckCount).toBe(1);
  });

  it('Floodlight buries the cards not kept on top', () => {
    const s = match(['KILLER', 'RUN', 'HIDE', 'STEAL', 'EXPLORE'], ['FLOODLIGHT']);
    const shown = run(s, first(s, { look: 'DECK' }));
    const keep = shown.secret.choice!.cards.slice(1).map((c) => c.id);
    const deck = run(shown, { type: 'CHOOSE', playerId: 'a', cardIds: keep }).secret.drawDeck;
    expect(deck[0].type).toBe('RUN');
    expect(deck[deck.length - 1].type).toBe('KILLER');
  });
});

describe('ways to win', () => {
  it('the sixth piece lets its player escape and starts the Last Round', () => {
    const s = match(['RUN', 'KILLER', 'HIDE'], ['BUILD_TRAP']);
    s.public.objectives.TRAP = 5;
    const after = run(s, first(s));
    expect(after.public.players[0].status).toBe('ESCAPED');
    expect(after.public.lastRound).toBe(true);
    after.secret.drawDeck = cards('x', 'RUN');
    expect(run(after, { type: 'DRAW', playerId: 'b' }).public.players[1].status).toBe('ESCAPED');
  });

  it('a key set escapes after 2 safe draws', () => {
    const s = match(['RUN', 'HIDE'], ['KEY_IRON_TOP', 'KEY_IRON_BASE']);
    const after = run(s, { type: 'PLAY_KEYS', playerId: 'a', cardIds: [s.hands.a[0].id, s.hands.a[1].id] });
    expect(after.secret.outcomes.a).toBe('ESCAPED_KEYS');
    expect(after.public.lastRound).toBe(false);
  });
});

describe('bots', () => {
  it('finish many matches without an illegal move', () => {
    for (let game = 0; game < 300; game++) {
      const n = 4 + (game % 5);
      const bots = pickBots(n);
      let state = createMatch(bots.map((b) => ({ id: b.name, name: b.name, isBot: true })));
      let moves = 0;
      while (state.public.status === 'PLAYING' && moves < 3000) {
        const id = state.public.turnPlayerId;
        state = run(state, botMove(state, id, bots.find((b) => b.name === id)!.archetypeId, Math.random));
        moves++;
      }
      expect(state.public.status).toBe('ENDED');
    }
  });
});
