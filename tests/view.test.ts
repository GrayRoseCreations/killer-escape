import { describe, expect, it } from 'vitest';
import { viewFor } from '../src/net/view';
import { createMatch } from '../src/engine/setup';

describe('online views', () => {
  it('hides the deck and other hands', () => {
    const state = createMatch(['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, isBot: false })));
    const view = viewFor(state, 'b');
    expect(Object.keys(view.hands).join()).toBe('b');
    expect(view.secret.drawDeck.length).toBe(0);
  });
});
