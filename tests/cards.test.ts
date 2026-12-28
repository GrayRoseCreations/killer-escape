import { describe, expect, it } from 'vitest';
import { BOT_ARCHETYPES, pickBots } from '../src/data/bots';
import { CARD_DEFS, DECK_SIZE, dealMatch } from '../src/data/cards';

const total = (category: string) =>
  CARD_DEFS.filter((d) => d.category === category).reduce((sum, d) => sum + d.count, 0);

describe('card roster', () => {
  it('has 74 cards in the locked groups', () => {
    expect(CARD_DEFS.reduce((sum, d) => sum + d.count, 0)).toBe(DECK_SIZE);
    expect(total('INFORMATION')).toBe(13);
    expect(total('DEFENSE')).toBe(6);
    expect(total('EVASION')).toBe(15);
    expect(total('UTILITY')).toBe(11);
    expect(total('SOLO_OBJECTIVE')).toBe(8);
    expect(total('GROUP_OBJECTIVE')).toBe(18);
    expect(total('HAZARD')).toBe(3);
  });

  it('deals 3 safe cards each and keeps 74 + N cards', () => {
    for (let n = 4; n <= 8; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const { hands, drawDeck } = dealMatch(ids);
      const held = Object.values(hands).flat();
      expect(held.length).toBe(n * 3);
      expect(held.filter((c) => c.type === 'TRAP' || c.type === 'KILLER').length).toBe(0);
      expect(drawDeck.filter((c) => c.type === 'KILLER').length).toBe(n);
      expect(drawDeck.filter((c) => c.type === 'TRAP').length).toBe(3);
      expect(held.length + drawDeck.length).toBe(74 + n);
      expect(new Set([...held, ...drawDeck].map((c) => c.id)).size).toBe(74 + n);
    }
  });

  it('refuses the wrong number of players', () => {
    expect(() => dealMatch(['a', 'b', 'c'])).toThrow();
    expect(() => dealMatch(['a', 'a', 'b', 'c'])).toThrow();
  });
});

describe('bots', () => {
  it('has 15 archetypes and 29 different names', () => {
    const names = BOT_ARCHETYPES.flatMap((a) => a.names);
    expect(BOT_ARCHETYPES.length).toBe(15);
    expect(new Set(names).size).toBe(29);
  });

  it('never repeats a name in a match', () => {
    expect(new Set(pickBots(7).map((b) => b.name)).size).toBe(7);
  });
});
