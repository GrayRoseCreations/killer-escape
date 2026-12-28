// The single entry point for moves. The host runs it now; a server can run it later.
import { secureRandom, type Random, shuffle } from '../data/cards';
import type { GameEvent, GameState, MoveRequest } from '../types/game';
import { choose, escape, playCard, playKeys, RuleError } from './actions';
import { findPlayer, log, resolveDraws, type Context } from './draw';

export type MoveResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: string };

/** Keeps the public counts in step with the hidden cards. */
export function syncCounts(state: GameState): void {
  const { secret, hands } = state;
  state.public.drawDeckCount = secret.drawDeck.length;
  state.public.discardCount = secret.discardPile.length;
  for (const player of state.public.players) {
    player.handCount = hands[player.id].length;
    player.corpseCount = secret.corpsePiles[player.id]?.length ?? 0;
  }
}

/** Passes the turn to the chosen player, or to the next survivor in turn order. */
export function advanceTurn(ctx: Context): void {
  const pub = ctx.state.public;
  if (!pub.players.some((p) => p.status === 'ALIVE')) {
    pub.status = 'ENDED';
    log(ctx, 'The match is over.');
    ctx.events.push({ type: 'MATCH_ENDED', playerId: pub.turnPlayerId });
    return;
  }

  const forced = pub.players.find((p) => p.id === pub.forcedNextPlayerId && p.status === 'ALIVE');
  let next = forced;
  const start = pub.players.findIndex((p) => p.id === pub.turnPlayerId);
  const n = pub.players.length;
  for (let step = 1; !next && step <= n; step++) {
    const player = pub.players[(((start + step * pub.turnDirection) % n) + n) % n];
    if (player.status === 'ALIVE') next = player;
  }
  if (!next) return;

  pub.turnPlayerId = next.id;
  pub.turnForced = Boolean(forced);
  pub.forcedNextPlayerId = null;
  pub.turnNumber += 1;
  next.isHidden = false;
}

/** Checks a move and returns the new state. The state passed in is not changed. */
export function applyMove(
  current: GameState,
  move: MoveRequest,
  random: Random = secureRandom,
): MoveResult {
  if (current.public.status !== 'PLAYING') return { ok: false, error: 'The match is not running.' };
  if (move.playerId !== current.public.turnPlayerId) return { ok: false, error: 'It is not your turn.' };
  if (findPlayer(current, move.playerId).status !== 'ALIVE') {
    return { ok: false, error: 'You are out of the match.' };
  }
  const ctx: Context = { state: structuredClone(current), events: [], random };
  try {
    if (perform(ctx, move)) endTurn(ctx);
  } catch (error) {
    if (error instanceof RuleError) return { ok: false, error: error.message };
    throw error;
  }
  syncCounts(ctx.state);
  return { ok: true, state: ctx.state, events: ctx.events };
}

/** Ends a stuck bot's turn: revealed cards go back, then it draws 1 by the normal rules. */
export function forceEndTurn(current: GameState, random: Random = secureRandom): MoveResult {
  if (current.public.status !== 'PLAYING') return { ok: false, error: 'The match is over.' };
  const ctx: Context = { state: structuredClone(current), events: [], random };
  const { secret, public: pub } = ctx.state;
  const choice = secret.choice;
  if (choice && (choice.kind === 'EXPLORE' || choice.kind === 'SALVAGE')) {
    secret.drawDeck = shuffle([...secret.drawDeck, ...choice.cards], random);
  }
  secret.choice = null;
  pub.choosingPlayerId = null;
  log(ctx, `${findPlayer(ctx.state, pub.turnPlayerId).name}'s turn was ended automatically.`);
  resolveDraws(ctx, pub.turnPlayerId, 1, 'TURN');
  endTurn(ctx);
  syncCounts(ctx.state);
  return { ok: true, state: ctx.state, events: ctx.events };
}

/** Carries out a move and reports whether it ended the turn. */
function perform(ctx: Context, move: MoveRequest): boolean {
  if (ctx.state.secret.choice && move.type !== 'CHOOSE') throw new RuleError('Finish your choice first.');
  switch (move.type) {
    case 'DRAW':
      resolveDraws(ctx, move.playerId, 1, 'TURN');
      return true;
    case 'PLAY_CARD':
      return playCard(ctx, move);
    case 'PLAY_KEYS':
      return playKeys(ctx, move.playerId, move.cardIds);
    case 'CHOOSE':
      return choose(ctx, move.playerId, move.cardIds);
  }
}

/** In the Last Round, anyone still alive after their turn has survived. */
function endTurn(ctx: Context): void {
  const { turnPlayerId, lastRound } = ctx.state.public;
  if (lastRound && findPlayer(ctx.state, turnPlayerId).status === 'ALIVE') {
    escape(ctx, turnPlayerId, 'ESCAPED_GOAL');
  }
  advanceTurn(ctx);
}
