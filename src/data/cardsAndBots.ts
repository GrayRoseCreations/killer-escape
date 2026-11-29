import type { CardType } from '../types/game';

export interface CardDefinition {
  type: CardType;
  name: string;
  description: string;
  countInBaseDeck: number;
}

export const BASE_CARD_DEFINITIONS: CardDefinition[] = [
  { type: 'KEY_A', name: 'Brass Key Part A', description: 'Pair with Part B to escape immediately.', countInBaseDeck: 6 },
  { type: 'KEY_B', name: 'Brass Key Part B', description: 'Pair with Part A to escape immediately.', countInBaseDeck: 6 },
  { type: 'SKELETON_KEY', name: 'Skeleton Key', description: 'Pair two Skeleton Keys for a solo escape.', countInBaseDeck: 4 },
  { type: 'TRAP', name: 'Bear Trap', description: 'Give a player a trap. Three traps eliminate them.', countInBaseDeck: 12 },
  { type: 'OBJECTIVE', name: 'Generator Part', description: 'Contribute to the six group objectives.', countInBaseDeck: 14 },
  { type: 'HIDE', name: 'Shadow Hide', description: 'Protect yourself from the Killer and targeted cards.', countInBaseDeck: 8 },
  { type: 'HEAL', name: 'First Aid Kit', description: 'Remove one trap from a player.', countInBaseDeck: 5 },
  { type: 'YOU_GO_FIRST', name: 'You Go First!', description: 'Make your right-hand opponent skip their next turn.', countInBaseDeck: 4 },
  { type: 'FLASHLIGHT', name: 'Flashlight', description: 'Peek at the top three cards of the deck.', countInBaseDeck: 5 },
  { type: 'FLOODLIGHT', name: 'Floodlight', description: 'Reveal another player’s hand.', countInBaseDeck: 4 },
  { type: 'SALVAGE', name: 'Salvage', description: 'Take a card from the discard pile.', countInBaseDeck: 3 },
  { type: 'SEARCH_THE_DEAD', name: 'Search the Dead', description: 'Steal a random card from another player.', countInBaseDeck: 3 },
];

export const BOT_NAMES = ['Alex', 'Brooke', 'Charlie', 'Devon', 'Elena', 'Frank', 'Grace'];

export const CARD_COLORS: Record<CardType, string> = {
  KEY_A: 'amber',
  KEY_B: 'amber',
  SKELETON_KEY: 'violet',
  KILLER: 'rose',
  TRAP: 'orange',
  OBJECTIVE: 'emerald',
  HIDE: 'slate',
  HEAL: 'cyan',
  YOU_GO_FIRST: 'fuchsia',
  FLASHLIGHT: 'yellow',
  FLOODLIGHT: 'sky',
  SALVAGE: 'lime',
  SEARCH_THE_DEAD: 'red',
};
