// The locked V5.7 roster. Change names, counts or effects only with the owner's approval.
import type { Card, CardDef, CardType, Hands } from '../types/game';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 8;
export const HAND_SIZE = 3;
export const DECK_SIZE = 74; // includes the 3 Traps, not the Killers

const keys = (['Bronze', 'Brass', 'Copper', 'Iron'] as const).flatMap((metal): CardDef[] =>
  (['Top', 'Base'] as const).map((half) => ({
    type: `KEY_${metal.toUpperCase()}_${half.toUpperCase()}` as CardType,
    name: `${metal} Skeleton Key ${half}`,
    category: 'SOLO_OBJECTIVE',
    description: `Play with the ${metal} ${half === 'Top' ? 'Base' : 'Top'}. Draw 2 cards. Survive to escape.`,
    count: 1,
  })),
);

export const CARD_DEFS: readonly CardDef[] = [
  { type: 'FLASHLIGHT', name: 'Flashlight', category: 'INFORMATION', count: 5,
    description: "Choose one: check an eliminated player's corpse pile, view the top 5 discards, or peek at the top 3 draw cards." },
  { type: 'FLOODLIGHT', name: 'Floodlight', category: 'INFORMATION', count: 3,
    description: 'Choose one: check a corpse pile, view the top 5 discards, or view the top 4 draw cards, bury any and reorder the rest.' },
  { type: 'EXPLORE', name: 'Explore', category: 'INFORMATION', count: 5,
    description: 'Reveal the top 2 draw cards. Keep one safe card. Hazards take effect.' },
  { type: 'HEAVY_OBJECT', name: 'Random Heavy Object', category: 'DEFENSE', count: 6,
    description: 'Cannot be played. Used automatically to block a Killer.' },
  { type: 'HIDE', name: 'Hide', category: 'EVASION', count: 5,
    description: 'Hidden until your next turn. Immune to Steal and You go first! Ends your turn without drawing.' },
  { type: 'RUN', name: 'Run', category: 'EVASION', count: 5,
    description: 'Reverse the turn direction. Ends your turn without drawing.' },
  { type: 'YOU_GO_FIRST', name: 'You go first!', category: 'EVASION', count: 5,
    description: 'Choose an unhidden survivor to take the next turn. Ends your turn without drawing.' },
  { type: 'STEAL', name: 'Steal', category: 'UTILITY', count: 3,
    description: 'Take 1 random card from an unhidden survivor.' },
  { type: 'SEARCH_DEAD', name: 'Search the Dead', category: 'UTILITY', count: 4,
    description: "Take 1 card from an eliminated player's corpse pile. The rest is discarded." },
  { type: 'SALVAGE', name: 'Salvage', category: 'UTILITY', count: 4,
    description: 'Shuffle the discards, reveal up to 5, keep 1. The rest go back into the draw deck.' },
  ...keys,
  { type: 'BUILD_TRAP', name: 'Build a Trap', category: 'GROUP_OBJECTIVE', count: 6,
    description: 'Fill 1 of 6 Trap segments, then reveal 2 cards.' },
  { type: 'REPAIR_RADIO', name: 'Repair Radio', category: 'GROUP_OBJECTIVE', count: 6,
    description: 'Fill 1 of 6 Radio segments, then reveal 2 cards.' },
  { type: 'REPAIR_CAR', name: 'Repair Car', category: 'GROUP_OBJECTIVE', count: 6,
    description: 'Fill 1 of 6 Car segments, then reveal 2 cards.' },
  { type: 'TRAP', name: 'Trap', category: 'HAZARD', count: 3,
    description: 'You must draw 2 cards.' },
  { type: 'KILLER', name: 'Killer', category: 'HAZARD', count: 0,
    description: 'You are eliminated unless you hold a Random Heavy Object.' },
];

export function cardDef(type: CardType): CardDef {
  const def = CARD_DEFS.find((d) => d.type === type);
  if (!def) throw new Error(`Unknown card type: ${type}`);
  return def;
}

/** A number from 0 up to (not including) 1. Passed in so tests and a server can supply their own. */
export type Random = () => number;

export const secureRandom: Random = () =>
  globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 0x1_0000_0000;

export function shuffle<T>(items: readonly T[], random: Random = secureRandom): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function copies(type: CardType, count: number): Card[] {
  return Array.from({ length: count }, (_, i) => ({ id: `${type}_${i + 1}`, type }));
}

/**
 * Setup: deal 3 safe cards to each player, then shuffle the Traps and
 * one Killer per player into the rest. The top of the draw deck is index 0.
 */
export function dealMatch(
  playerIds: readonly string[],
  random: Random = secureRandom,
): { hands: Hands; drawDeck: Card[] } {
  const n = playerIds.length;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS || new Set(playerIds).size !== n) {
    throw new Error(`A match needs ${MIN_PLAYERS} to ${MAX_PLAYERS} different players`);
  }
  const safe = shuffle(
    CARD_DEFS.filter((d) => d.category !== 'HAZARD').flatMap((d) => copies(d.type, d.count)),
    random,
  );
  const hands: Hands = {};
  for (const id of playerIds) hands[id] = safe.splice(0, HAND_SIZE);
  // Each match uses a random set of the 8 Killers. The number picks the picture.
  const killers = shuffle(copies('KILLER', MAX_PLAYERS), random).slice(0, n);
  const drawDeck = shuffle([...safe, ...copies('TRAP', cardDef('TRAP').count), ...killers], random);
  return { hands, drawDeck };
}
