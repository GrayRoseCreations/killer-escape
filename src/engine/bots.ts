// Bot decisions. A bot uses only its own hand, cards it was shown, and public information.
import { BOT_ARCHETYPES } from '../data/bots';
import type { Card, CardType, GameState, MoveRequest, PublicPlayer } from '../types/game';
import { isPair, NO_DRAW_CARDS, OBJECTIVE_OF } from './actions';
import type { Random } from '../data/cards';

/** How likely a bot is to do each kind of thing, from 0 to 1. */
interface Style {
  attack: number; // Steal and You go first!
  goals: number; // objective cards
  keys: number; // playing a key set without a Heavy Object
  caution: number; // ending the turn without drawing
  info: number; // looking at cards
}

const style = (attack: number, goals: number, keys: number, caution: number, info: number): Style =>
  ({ attack, goals, keys, caution, info });

export const BOT_STYLES: Record<string, Style> = {
  RISK_TAKER: style(0.6, 0.8, 0.95, 0.1, 0.2),
  HEADHUNTER: style(0.95, 0.3, 0.4, 0.4, 0.4),
  SNOWBALL: style(0.9, 0.5, 0.5, 0.4, 0.4),
  HEX_RUSHER: style(0.2, 0.95, 0.4, 0.4, 0.3),
  PERK_ARCHITECT: style(0.2, 0.75, 0.4, 0.6, 0.5),
  KEY_HUNTER: style(0.5, 0.2, 0.9, 0.5, 0.6),
  TURTLE: style(0.1, 0.2, 0.2, 0.95, 0.5),
  DECK_MANIPULATOR: style(0.3, 0.4, 0.4, 0.6, 0.95),
  FORTIFIER: style(0.3, 0.4, 0.3, 0.8, 0.6),
  WILDCARD: style(0.5, 0.5, 0.5, 0.5, 0.5),
  COIN_FLIPPER: style(0.5, 0.5, 0.5, 0.5, 0.5),
  GRUDGE_KEEPER: style(0.8, 0.4, 0.5, 0.5, 0.4),
  SCAVENGER: style(0.4, 0.4, 0.5, 0.6, 0.7),
  TEMPO_CONTROLLER: style(0.6, 0.4, 0.4, 0.75, 0.4),
  SABOTEUR: style(0.85, 0.6, 0.5, 0.3, 0.6),
};

function worth(type: CardType, hand: Card[]): number {
  if (type === 'HEAVY_OBJECT') return 10;
  if (type.startsWith('KEY_')) return hand.some((c) => isPair(c.type, type)) ? 9 : 4;
  if (NO_DRAW_CARDS.includes(type)) return 6;
  if (type === 'KILLER') return -10;
  return 3;
}

const best = (cards: Card[], hand: Card[]): Card =>
  [...cards].filter((c) => c.type !== 'KILLER').sort((a, b) => worth(b.type, hand) - worth(a.type, hand))[0];

export function botMove(state: GameState, botId: string, archetypeId: string, random: Random): MoveRequest {
  if (!BOT_ARCHETYPES.some((a) => a.id === archetypeId)) throw new Error(`Unknown bot type: ${archetypeId}`);
  const s = BOT_STYLES[archetypeId];
  const hand = state.hands[botId];
  const choice = state.secret.choice;

  if (choice) {
    const cardIds =
      choice.kind === 'VIEW' ? []
      : choice.kind === 'FLOODLIGHT'
        ? choice.cards.filter((c) => c.type !== 'KILLER' && c.type !== 'TRAP').map((c) => c.id)
        : [best(choice.cards, hand).id];
    return { type: 'CHOOSE', playerId: botId, cardIds };
  }

  const pub = state.public;
  const others = pub.players.filter((p) => p.id !== botId && p.status === 'ALIVE' && !p.isHidden);
  const dead = pub.players.filter((p) => p.status === 'ELIMINATED' && p.corpseCount > 0);
  const biggest = (list: PublicPlayer[]) => [...list].sort((a, b) => b.handCount - a.handCount)[0];
  const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];
  const protectedByObject = hand.some((c) => c.type === 'HEAVY_OBJECT');
  const chance = (p: number) => random() < p;

  for (const a of hand) {
    const b = hand.find((c) => isPair(a.type, c.type));
    if (b && (protectedByObject || pub.lastRound || chance(s.keys * 0.6))) {
      return { type: 'PLAY_KEYS', playerId: botId, cardIds: [a.id, b.id] };
    }
  }

  const play = (card: Card, extra: { targetPlayerId?: string; look?: 'CORPSE' | 'DISCARD' | 'DECK' } = {}): MoveRequest =>
    ({ type: 'PLAY_CARD', playerId: botId, cardId: card.id, ...extra });

  for (const card of hand) {
    if (OBJECTIVE_OF[card.type] && chance(s.goals * (protectedByObject ? 1 : 0.6))) return play(card);
    if (card.type === 'STEAL' && chance(s.attack)) {
      const target = biggest(others.filter((p) => p.handCount > 0));
      if (target) return play(card, { targetPlayerId: target.id });
    }
    if ((card.type === 'FLASHLIGHT' || card.type === 'FLOODLIGHT') && chance(s.info * 0.5)) {
      return play(card, { look: 'DECK' });
    }
    if (card.type === 'EXPLORE' && chance(protectedByObject ? 0.8 : 0.4)) return play(card);
    if (card.type === 'SEARCH_DEAD' && dead.length > 0) return play(card, { targetPlayerId: pick(dead).id });
    if (card.type === 'SALVAGE' && pub.discardCount > 0 && chance(0.6)) return play(card);
  }

  // How risky the next draw is.
  const killers = pub.players.filter((p) => p.status !== 'ELIMINATED').length;
  const danger = killers / Math.max(pub.drawDeckCount, killers);
  if (!pub.lastRound && chance(protectedByObject ? s.caution * 0.25 : s.caution * (0.35 + danger))) {
    const evade = hand.find((c) => c.type === 'HIDE' || c.type === 'RUN');
    if (evade) return play(evade);
    const pass = hand.find((c) => c.type === 'YOU_GO_FIRST');
    if (pass && others.length > 0) return play(pass, { targetPlayerId: pick(others).id });
  }
  const pass = hand.find((c) => c.type === 'YOU_GO_FIRST');
  if (pass && !pub.lastRound && others.length > 0 && chance(s.attack * 0.3)) {
    return play(pass, { targetPlayerId: pick(others).id });
  }
  return { type: 'DRAW', playerId: botId };
}
