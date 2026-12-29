import type { Sounds } from '../audio/sounds';
import { CARD_DEFS } from '../data/cards';
import type { CardDef, PublicState } from '../types/game';

export type Cue = { [K in keyof Sounds]: [K, ...Parameters<Sounds[K]>] }[keyof Sounds];

const byName = new Map<string, CardDef>(CARD_DEFS.map((def) => [def.name, def]));

/** Sounds for what changed on the table. The pop-ups have their own, so those events stay quiet here. */
export function cuesBetween(before: PublicState, after: PublicState, myId: string): Cue[] {
  const cues: Cue[] = [];
  for (const line of after.log.slice(before.log.length)) {
    const def = byName.get(/ played (.+)\.$/.exec(line)?.[1] ?? '');
    if (def) cues.push(['card', def.type, def.category]);
    else if (line.includes('played a key set')) cues.push(['keys']);
    else if (line.endsWith(' drew a card.')) cues.push(['draw']);
    else if (line.includes('shuffled into the draw deck')) cues.push(['shuffle']);
  }
  if (after.lastRound && !before.lastRound) cues.push(['lastRound']);
  if (after.status === 'ENDED' && before.status !== 'ENDED') {
    const me = after.players.find((p) => p.id === myId);
    const won = me ? me.status === 'ESCAPED' : after.players.some((p) => p.status === 'ESCAPED');
    cues.push([won ? 'victory' : 'defeat']);
  } else if (after.turnNumber !== before.turnNumber && after.turnPlayerId === myId) cues.push(['yourTurn']);
  return cues.slice(-4);
}
