import type { Card, CardType } from '../types/game';

export interface BaseCardDef {
  readonly type: CardType;
  readonly name: string;
  readonly category: Card['category'];
  readonly description: string;
  readonly count: number;
  readonly keyPairId?: '1' | '2' | '3' | '4';
  readonly keyHalf?: 'A' | 'B';
}

export const BASE_CARD_DEFINITIONS: readonly BaseCardDef[] = [
  { type: 'FLASHLIGHT', name: 'Flashlight', category: 'INFORMATION', description: 'Inspect a corpse pile, the top five discard cards, or peek at the top three draw cards.', count: 5 },
  { type: 'FLOODLIGHT', name: 'Floodlight', category: 'INFORMATION', description: 'Inspect a corpse pile, the top five discard cards, or view and reorder the top four draw cards.', count: 3 },
  { type: 'EXPLORE', name: 'Explore', category: 'INFORMATION', description: 'Reveal two cards and resolve their hazards or keep one safe card.', count: 5 },
  { type: 'RHO', name: 'Random Heavy Object', category: 'DEFENSE', description: 'Passive defense: discard this to survive a Killer card.', count: 6 },
  { type: 'HIDE', name: 'Hide', category: 'EVASION', description: 'Become hidden until your next turn and end your turn without drawing.', count: 5 },
  { type: 'RUN', name: 'Run', category: 'EVASION', description: 'Reverse the turn direction and end your turn without drawing.', count: 5 },
  { type: 'YOU_GO_FIRST', name: 'You go first!', category: 'EVASION', description: 'Choose an unhidden survivor to take the next turn. End your turn without drawing.', count: 5 },
  { type: 'STEAL', name: 'Steal', category: 'UTILITY', description: 'Take one random card from an unhidden survivor.', count: 3 },
  { type: 'SEARCH_DEAD', name: 'Search the Dead', category: 'UTILITY', description: 'Take one chosen card from a corpse pile; discard the rest.', count: 4 },
  { type: 'SALVAGE', name: 'Salvage', category: 'UTILITY', description: 'Reveal up to five discard cards, keep one, and shuffle the rest into the draw deck.', count: 4 },
  { type: 'SKELETON_KEY_1A', name: 'Bronze Skeleton Key Top', category: 'OBJECTIVE_SOLO', description: 'Pair with the Bronze Skeleton Key Base for a solo escape gauntlet.', count: 1, keyPairId: '1', keyHalf: 'A' },
  { type: 'SKELETON_KEY_1B', name: 'Bronze Skeleton Key Base', category: 'OBJECTIVE_SOLO', description: 'Pair with the Bronze Skeleton Key Top for a solo escape gauntlet.', count: 1, keyPairId: '1', keyHalf: 'B' },
  { type: 'SKELETON_KEY_2A', name: 'Brass Skeleton Key Top', category: 'OBJECTIVE_SOLO', description: 'Pair with the Brass Skeleton Key Base for a solo escape gauntlet.', count: 1, keyPairId: '2', keyHalf: 'A' },
  { type: 'SKELETON_KEY_2B', name: 'Brass Skeleton Key Base', category: 'OBJECTIVE_SOLO', description: 'Pair with the Brass Skeleton Key Top for a solo escape gauntlet.', count: 1, keyPairId: '2', keyHalf: 'B' },
  { type: 'SKELETON_KEY_3A', name: 'Copper Skeleton Key Top', category: 'OBJECTIVE_SOLO', description: 'Pair with the Copper Skeleton Key Base for a solo escape gauntlet.', count: 1, keyPairId: '3', keyHalf: 'A' },
  { type: 'SKELETON_KEY_3B', name: 'Copper Skeleton Key Base', category: 'OBJECTIVE_SOLO', description: 'Pair with the Copper Skeleton Key Top for a solo escape gauntlet.', count: 1, keyPairId: '3', keyHalf: 'B' },
  { type: 'SKELETON_KEY_4A', name: 'Iron Skeleton Key Top', category: 'OBJECTIVE_SOLO', description: 'Pair with the Iron Skeleton Key Base for a solo escape gauntlet.', count: 1, keyPairId: '4', keyHalf: 'A' },
  { type: 'SKELETON_KEY_4B', name: 'Iron Skeleton Key Base', category: 'OBJECTIVE_SOLO', description: 'Pair with the Iron Skeleton Key Top for a solo escape gauntlet.', count: 1, keyPairId: '4', keyHalf: 'B' },
  { type: 'OBJECTIVE_TRAP', name: 'Build a Trap', category: 'OBJECTIVE_GROUP', description: 'Advance the Trap objective and trigger an Explore-style draw.', count: 6 },
  { type: 'OBJECTIVE_RADIO', name: 'Repair Radio', category: 'OBJECTIVE_GROUP', description: 'Advance the Radio objective and trigger an Explore-style draw.', count: 6 },
  { type: 'OBJECTIVE_CAR', name: 'Repair Car', category: 'OBJECTIVE_GROUP', description: 'Advance the Car objective and trigger an Explore-style draw.', count: 6 },
];

export const BASE_SAFE_DECK_COUNT = 71;
export const TRAP_HAZARD_COUNT = 3;
export const BASE_DECK_COUNT = BASE_SAFE_DECK_COUNT + TRAP_HAZARD_COUNT;

export function generateDeck(): Card[] {
  return BASE_CARD_DEFINITIONS.flatMap((definition) =>
    Array.from({ length: definition.count }, (_, index): Card => ({
      id: `safe_${definition.type}_${index + 1}`,
      type: definition.type,
      name: definition.name,
      category: definition.category,
      description: definition.description,
      keyPairId: definition.keyPairId,
      keyHalf: definition.keyHalf,
    })),
  );
}
