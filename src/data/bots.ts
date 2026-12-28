// 15 bot archetypes. Players see a bot's name only, never its archetype.
import { secureRandom, shuffle, type Random } from './cards';

export type BotGroup = 'AGGRESSIVE' | 'OBJECTIVE' | 'DEFENSIVE' | 'RANDOM' | 'EXTRA';

export interface BotArchetype {
  readonly id: string;
  readonly group: BotGroup;
  readonly names: readonly string[];
}

export const BOT_ARCHETYPES: readonly BotArchetype[] = [
  { id: 'RISK_TAKER', group: 'AGGRESSIVE', names: ['Chad', 'Kyle'] },
  { id: 'HEADHUNTER', group: 'AGGRESSIVE', names: ['Brad', 'Tiffany'] },
  { id: 'SNOWBALL', group: 'AGGRESSIVE', names: ['Marcus', 'Devon'] },
  { id: 'HEX_RUSHER', group: 'OBJECTIVE', names: ['Greg', 'Brenda'] },
  { id: 'PERK_ARCHITECT', group: 'OBJECTIVE', names: ['Arthur', 'Diane'] },
  { id: 'KEY_HUNTER', group: 'OBJECTIVE', names: ['Chloe', 'Elena'] },
  { id: 'TURTLE', group: 'DEFENSIVE', names: ['Walter', 'Agnes'] },
  { id: 'DECK_MANIPULATOR', group: 'DEFENSIVE', names: ['Victor', 'Nadia'] },
  { id: 'FORTIFIER', group: 'DEFENSIVE', names: ['Hank', 'Carol'] },
  { id: 'WILDCARD', group: 'RANDOM', names: ['Joey', 'Ricky'] },
  { id: 'COIN_FLIPPER', group: 'RANDOM', names: ['Sam', 'Alex'] },
  { id: 'GRUDGE_KEEPER', group: 'EXTRA', names: ['Karen'] },
  { id: 'SCAVENGER', group: 'EXTRA', names: ['Mort', 'Gwen'] },
  { id: 'TEMPO_CONTROLLER', group: 'EXTRA', names: ['Simon', 'Claire'] },
  { id: 'SABOTEUR', group: 'EXTRA', names: ['Trevor', 'Dennis'] },
];

export interface BotSeat {
  name: string;
  archetypeId: string;
}

/** Picks bots with random archetypes. No two share a name. */
export function pickBots(count: number, random: Random = secureRandom): BotSeat[] {
  const all = BOT_ARCHETYPES.flatMap((a) => a.names.map((name) => ({ name, archetypeId: a.id })));
  return shuffle(all, random).slice(0, count);
}
