// What each card does, and both ways to win.
import { cardDef, shuffle } from '../data/cards';
import type { Card, CardType, ObjectiveKey, MoveRequest } from '../types/game';
import { BONUS_AT, findPlayer, log, meetKiller, resolveDraws, takeTop, type Context } from './draw';

export const GOAL_SIZE = 6;
export const OBJECTIVE_OF: Partial<Record<CardType, ObjectiveKey>> = {
  BUILD_TRAP: 'TRAP',
  REPAIR_RADIO: 'RADIO',
  REPAIR_CAR: 'CAR',
};

/** Ends the turn without drawing. Not allowed in the Last Round. */
export const NO_DRAW_CARDS: readonly CardType[] = ['HIDE', 'RUN', 'YOU_GO_FIRST'];

/** A move that breaks the rules. applyMove turns it into an error message. */
export class RuleError extends Error {}

/** Whether the turn is over after the action. */
export type TurnOver = boolean;

export function escape(ctx: Context, playerId: string, how: 'ESCAPED_GOAL' | 'ESCAPED_KEYS'): void {
  const player = findPlayer(ctx.state, playerId);
  player.status = 'ESCAPED';
  player.isHidden = false;
  ctx.state.secret.discardPile.push(...ctx.state.hands[playerId]);
  ctx.state.hands[playerId] = [];
  ctx.state.secret.outcomes[playerId] = how;
  log(ctx, `${player.name} escaped.`);
  ctx.events.push({ type: 'ESCAPED', playerId });
}

function ask(ctx: Context, choice: NonNullable<Context['state']['secret']['choice']>): TurnOver {
  ctx.state.secret.choice = choice;
  ctx.state.public.choosingPlayerId = choice.playerId;
  return false;
}

/** Finishes an Explore once the player is done with it. */
function afterReveal(ctx: Context, playerId: string, completing: boolean, turnOver: boolean): TurnOver {
  if (completing && findPlayer(ctx.state, playerId).status === 'ALIVE') {
    escape(ctx, playerId, 'ESCAPED_GOAL');
    return true;
  }
  return turnOver;
}

/** Reveals cards and resolves any hazards among them. */
function reveal(ctx: Context, playerId: string, count: number, completing: boolean): TurnOver {
  const cards: Card[] = [];
  for (let i = 0; i < count; i++) {
    const card = takeTop(ctx);
    if (card) cards.push(card);
  }
  const trap = cards.find((c) => c.type === 'TRAP');
  if (trap) {
    const rest = cards.filter((c) => c !== trap);
    const { turnOver } = resolveDraws(ctx, playerId, 2, 'EXPLORE', { trap, setAside: rest });
    return afterReveal(ctx, playerId, completing, turnOver);
  }
  const safe = cards.filter((c) => c.type !== 'KILLER');
  const killers = cards.filter((c) => c.type === 'KILLER');
  const { secret } = ctx.state;
  if (safe.length > 1) return ask(ctx, { playerId, kind: 'EXPLORE', cards, completing });
  if (safe.length === 1) {
    ctx.state.hands[playerId].push(safe[0]);
    log(ctx, `${findPlayer(ctx.state, playerId).name} kept a card.`);
    if (killers.length > 0) secret.drawDeck = shuffle([...secret.drawDeck, ...killers], ctx.random);
    return afterReveal(ctx, playerId, completing, false);
  }
  if (killers.length === 0) return afterReveal(ctx, playerId, completing, false);
  const [first, ...others] = killers;
  secret.drawDeck = shuffle([...secret.drawDeck, ...others], ctx.random);
  meetKiller(ctx, playerId, first, 'EXPLORE');
  return afterReveal(ctx, playerId, completing, true);
}

function playObjective(ctx: Context, playerId: string, card: Card, key: ObjectiveKey): TurnOver {
  const pub = ctx.state.public;
  ctx.state.secret.removed.push(card);
  pub.objectives[key] += 1;
  const completing = pub.objectives[key] === GOAL_SIZE;
  log(ctx, `${{ TRAP: 'Build a Trap', RADIO: 'Repair Radio', CAR: 'Repair Car' }[key]} is at ${pub.objectives[key]} of ${GOAL_SIZE}.`);
  if (completing) {
    pub.lastRound = true;
    log(ctx, 'Objective complete! The Last Round begins.');
    ctx.events.push({ type: 'OBJECTIVE', playerId, objective: key });
  }
  const count = key === 'CAR' && completing && pub.objectives.CAR >= BONUS_AT ? 3 : 2;
  return reveal(ctx, playerId, count, completing);
}

export function playCard(ctx: Context, move: Extract<MoveRequest, { type: 'PLAY_CARD' }>): TurnOver {
  const { state } = ctx;
  const { playerId } = move;
  const hand = state.hands[playerId];
  const index = hand.findIndex((c) => c.id === move.cardId);
  if (index < 0) throw new RuleError('You do not have that card.');
  const card = hand[index];
  const { name } = cardDef(card.type);
  const player = findPlayer(state, playerId);
  if (card.type === 'HEAVY_OBJECT') throw new RuleError('It is used automatically against a Killer.');
  if (card.type.startsWith('KEY_')) throw new RuleError('Keys are played as a matching pair.');
  if (state.public.lastRound && NO_DRAW_CARDS.includes(card.type)) {
    throw new RuleError('That card cannot be played in the Last Round.');
  }

  const target = state.public.players.find((p) => p.id === move.targetPlayerId);
  const survivor = () => {
    if (!target || target.id === playerId || target.status !== 'ALIVE' || target.isHidden) {
      throw new RuleError('Choose an unhidden survivor.');
    }
    return target;
  };
  const corpse = () => {
    const pile = target ? (state.secret.corpsePiles[target.id] ?? []) : [];
    if (!target || target.status !== 'ELIMINATED' || pile.length === 0) {
      throw new RuleError('Choose an eliminated player who still has cards.');
    }
    return pile;
  };

  hand.splice(index, 1);
  log(ctx, `${player.name} played ${name}.`);
  const discard = () => state.secret.discardPile.push(card);
  const objective = OBJECTIVE_OF[card.type];
  if (objective) return playObjective(ctx, playerId, card, objective);

  switch (card.type) {
    case 'HIDE':
      discard();
      player.isHidden = true;
      return true;
    case 'RUN':
      discard();
      state.public.turnDirection = state.public.turnDirection === 1 ? -1 : 1;
      return true;
    case 'YOU_GO_FIRST': {
      const chosen = survivor();
      discard();
      state.public.forcedNextPlayerId = chosen.id;
      log(ctx, `${chosen.name} goes next.`);
      return true;
    }
    case 'STEAL': {
      const from = survivor();
      const theirs = state.hands[from.id];
      if (theirs.length === 0) throw new RuleError('That player has no cards.');
      discard();
      hand.push(...theirs.splice(Math.floor(ctx.random() * theirs.length), 1));
      log(ctx, `${player.name} stole a card from ${from.name}.`);
      return false;
    }
    case 'FLASHLIGHT':
    case 'FLOODLIGHT': {
      const flood = card.type === 'FLOODLIGHT';
      const top = state.secret.drawDeck.slice(0, flood ? 4 : 3);
      const seen =
        move.look === 'CORPSE' ? [...corpse()]
        : move.look === 'DISCARD' ? state.secret.discardPile.slice(-5).reverse()
        : top;
      discard();
      const reorder = flood && move.look === 'DECK';
      return ask(ctx, { playerId, kind: reorder ? 'FLOODLIGHT' : 'VIEW', cards: seen });
    }
    case 'EXPLORE':
      discard();
      return reveal(ctx, playerId, 2, false);
    case 'SEARCH_DEAD': {
      const pile = corpse();
      discard();
      return ask(ctx, { playerId, kind: 'SEARCH_DEAD', cards: [...pile], targetPlayerId: move.targetPlayerId });
    }
    case 'SALVAGE': {
      if (state.secret.discardPile.length === 0) throw new RuleError('The discard pile is empty.');
      const mixed = shuffle(state.secret.discardPile, ctx.random);
      const shown = mixed.slice(0, 5);
      state.secret.discardPile = mixed.slice(5);
      discard();
      return ask(ctx, { playerId, kind: 'SALVAGE', cards: shown });
    }
    default:
      throw new RuleError('That card cannot be played.');
  }
}

/** Answers a pending choice. */
export function choose(ctx: Context, playerId: string, cardIds: string[]): TurnOver {
  const { state } = ctx;
  const { secret } = state;
  const choice = secret.choice;
  if (!choice || choice.playerId !== playerId) throw new RuleError('There is nothing to choose.');
  const picked = cardIds.map((id) => {
    const card = choice.cards.find((c) => c.id === id);
    if (!card) throw new RuleError('That card is not one of the choices.');
    return card;
  });
  if (new Set(cardIds).size !== cardIds.length) throw new RuleError('Choose each card once.');
  const single = choice.kind === 'EXPLORE' || choice.kind === 'SEARCH_DEAD' || choice.kind === 'SALVAGE';
  if (single && (picked.length !== 1 || picked[0].type === 'KILLER')) throw new RuleError('Choose 1 card.');

  secret.choice = null;
  state.public.choosingPlayerId = null;
  const others = choice.cards.filter((c) => !picked.includes(c));

  switch (choice.kind) {
    case 'VIEW':
      return false;
    case 'FLOODLIGHT': {
      // Picked cards stay on top in the order given. The rest go to the bottom.
      const below = secret.drawDeck.slice(choice.cards.length);
      secret.drawDeck = [...picked, ...below, ...others];
      return false;
    }
    case 'EXPLORE':
      state.hands[playerId].push(picked[0]);
      secret.drawDeck = shuffle([...secret.drawDeck, ...others], ctx.random);
      log(ctx, `${findPlayer(state, playerId).name} kept a card.`);
      return afterReveal(ctx, playerId, Boolean(choice.completing), false);
    case 'SEARCH_DEAD':
      state.hands[playerId].push(picked[0]);
      secret.discardPile.push(...others);
      secret.corpsePiles[choice.targetPlayerId!] = [];
      return false;
    case 'SALVAGE':
      state.hands[playerId].push(picked[0]);
      secret.drawDeck = shuffle([...secret.drawDeck, ...others], ctx.random);
      return false;
  }
}

/** True for a Top and Base of the same metal. */
export function isPair(a: CardType, b: CardType): boolean {
  return a.startsWith('KEY_') && b.startsWith('KEY_') && a !== b && a.split('_')[1] === b.split('_')[1];
}

export function playKeys(ctx: Context, playerId: string, cardIds: [string, string]): TurnOver {
  const hand = ctx.state.hands[playerId];
  const [a, b] = cardIds.map((id) => hand.find((c) => c.id === id));
  if (!a || !b || !isPair(a.type, b.type)) throw new RuleError('You need a matching Top and Base.');
  ctx.state.hands[playerId] = hand.filter((c) => c !== a && c !== b);
  ctx.state.secret.removed.push(a, b);
  log(ctx, `${findPlayer(ctx.state, playerId).name} played a key set and must draw 2 cards.`);
  resolveDraws(ctx, playerId, 2, 'KEYS');
  if (findPlayer(ctx.state, playerId).status === 'ALIVE') escape(ctx, playerId, 'ESCAPED_KEYS');
  return true;
}
