// Drawing, Killers, Heavy Objects, Traps and elimination.
// These functions change the state they are given; applyMove passes them a copy.
import { shuffle, type Random } from '../data/cards';
import type { Card, GameEvent, GameState, Outcome, PublicPlayer } from '../types/game';

export const REFILL_SIZE = 10;
export const BONUS_AT = 4;

export interface Context {
  state: GameState;
  events: GameEvent[];
  random: Random;
}

/** What caused the draws. It decides how an elimination is recorded. */
export type DrawSource = 'TURN' | 'KEYS' | 'EXPLORE';

export function findPlayer(state: GameState, id: string): PublicPlayer {
  const player = state.public.players.find((p) => p.id === id);
  if (!player) throw new Error(`Unknown player: ${id}`);
  return player;
}

export function log(ctx: Context, message: string): void {
  ctx.state.public.log.push(message);
}

/** Moves up to 10 shuffled discards into the draw deck when it is empty. */
function refillIfEmpty(ctx: Context): void {
  const { secret } = ctx.state;
  if (secret.drawDeck.length > 0 || secret.discardPile.length === 0) return;
  const mixed = shuffle(secret.discardPile, ctx.random);
  secret.drawDeck = mixed.slice(0, REFILL_SIZE);
  secret.discardPile = mixed.slice(REFILL_SIZE);
  log(ctx, 'The discard pile was shuffled into the draw deck.');
}

function outcomeFor(ctx: Context, source: DrawSource, fromTrap: boolean): Outcome {
  if (source === 'KEYS') return 'KEY_SET_FAILED';
  if (ctx.state.public.lastRound) return 'LAST_ROUND';
  if (fromTrap) return 'TRAP_DRAW';
  if (source === 'EXPLORE') return 'EXPLORE';
  return ctx.state.public.turnForced ? 'AFTER_GO_FIRST' : 'KILLER_DRAW';
}

function eliminate(ctx: Context, playerId: string, outcome: Outcome): void {
  const player = findPlayer(ctx.state, playerId);
  player.status = 'ELIMINATED';
  player.isHidden = false;
  ctx.state.secret.corpsePiles[playerId] = ctx.state.hands[playerId];
  ctx.state.hands[playerId] = [];
  ctx.state.secret.outcomes[playerId] = outcome;
  log(ctx, `${player.name} was eliminated.`);
  ctx.events.push({ type: 'ELIMINATED', playerId });
}

/** Uses up a Heavy Object if the player has one. */
function useHeavyObject(ctx: Context, playerId: string): boolean {
  const hand = ctx.state.hands[playerId];
  const index = hand.findIndex((c) => c.type === 'HEAVY_OBJECT');
  if (index < 0) return false;
  ctx.state.secret.discardPile.push(...hand.splice(index, 1));
  ctx.state.secret.heavySaves += 1;
  log(ctx, `${findPlayer(ctx.state, playerId).name} blocked a Killer with a Random Heavy Object.`);
  ctx.events.push({ type: 'BLOCKED', playerId });
  return true;
}

/**
 * Draws cards one at a time, including the extra draws Traps add.
 * `trapped` is true when the draws were started by a Trap.
 */
export function resolveDraws(
  ctx: Context,
  playerId: string,
  count: number,
  source: DrawSource,
  trapped = false,
): void {
  const { state } = ctx;
  const heldTraps: Card[] = [];
  const blockedKillers: Card[] = [];
  let remaining = count;
  let fromTrap = trapped;

  while (remaining > 0) {
    refillIfEmpty(ctx);
    const card = state.secret.drawDeck.shift();
    if (!card) break;
    remaining -= 1;
    const name = findPlayer(state, playerId).name;

    if (card.type === 'TRAP') {
      log(ctx, `${name} pulled a Trap and must draw 2 cards.`);
      ctx.events.push({ type: 'TRAP', playerId });
      if (state.public.objectives.TRAP >= BONUS_AT) state.secret.removed.push(card);
      else heldTraps.push(card);
      remaining += 2;
      fromTrap = true;
    } else if (card.type === 'KILLER') {
      if (useHeavyObject(ctx, playerId)) {
        blockedKillers.push(card);
        // A block ends Trap draws, but key draws continue.
        if (source !== 'KEYS') break;
      } else {
        state.secret.removed.push(card);
        eliminate(ctx, playerId, outcomeFor(ctx, source, fromTrap));
        break;
      }
    } else {
      state.hands[playerId].push(card);
      log(ctx, `${name} drew a card.`);
    }

    // With key draws, a blocked Killer goes back before the next draw.
    if (blockedKillers.length > 0) returnKillers(ctx, blockedKillers);
  }

  // Traps go back first, so a Killer sent to the bottom stays there.
  if (heldTraps.length > 0) {
    state.secret.drawDeck = shuffle([...state.secret.drawDeck, ...heldTraps], ctx.random);
  }
  returnKillers(ctx, blockedKillers);
}

/** Returns blocked Killers to the deck and empties the list. */
function returnKillers(ctx: Context, killers: Card[]): void {
  if (killers.length === 0) return;
  const { secret, public: pub } = ctx.state;
  const cards = killers.splice(0);
  if (pub.objectives.RADIO >= BONUS_AT) secret.drawDeck.push(...cards);
  else secret.drawDeck = shuffle([...secret.drawDeck, ...cards], ctx.random);
}
