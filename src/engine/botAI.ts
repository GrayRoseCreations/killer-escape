import type { Card, GameState } from '../types/game';
import { drawCardForPlayer, playKeyPairEscape, playSingleCard } from './gameEngine';

export type BotDecision =
  | { action: 'DRAW' }
  | { action: 'PLAY_SINGLE'; cardId: string; targetPlayerId?: string; targetCardId?: string }
  | { action: 'PLAY_PAIR'; card1Id: string; card2Id: string };

function firstCard(hand: Card[], type: Card['type']) {
  return hand.find((card) => card.type === type);
}

export function decideBotAction(state: GameState, botId: string): BotDecision {
  const bot = state.players.find((player) => player.id === botId);
  if (!bot || bot.status !== 'ALIVE') return { action: 'DRAW' };

  const keyA = firstCard(bot.hand, 'KEY_A');
  const keyB = firstCard(bot.hand, 'KEY_B');
  if (keyA && keyB) return { action: 'PLAY_PAIR', card1Id: keyA.id, card2Id: keyB.id };
  const skeletonKeys = bot.hand.filter((card) => card.type === 'SKELETON_KEY');
  if (skeletonKeys.length >= 2) {
    return { action: 'PLAY_PAIR', card1Id: skeletonKeys[0].id, card2Id: skeletonKeys[1].id };
  }

  const opponents = state.players.filter(
    (player) => player.id !== botId && player.status === 'ALIVE' && !player.isHidden,
  );
  const hurtPlayer = state.players.find((player) => player.status === 'ALIVE' && player.trapsCount > 0);
  const choices: Array<{
    type: Card['type'];
    target?: string;
    targetCard?: string;
  }> = [
    { type: 'HEAL', target: hurtPlayer?.id },
    { type: 'TRAP', target: [...opponents].sort((a, b) => b.trapsCount - a.trapsCount)[0]?.id },
    { type: 'OBJECTIVE' },
    { type: 'HIDE' },
    { type: 'YOU_GO_FIRST' },
    { type: 'FLASHLIGHT' },
    { type: 'FLOODLIGHT', target: opponents[0]?.id },
    { type: 'SALVAGE', targetCard: state.discardPile[state.discardPile.length - 1]?.id },
    { type: 'SEARCH_THE_DEAD', target: opponents[0]?.id },
  ];

  for (const choice of choices) {
    const card = firstCard(bot.hand, choice.type);
    if (!card) continue;
    if (['TRAP', 'FLOODLIGHT', 'SEARCH_THE_DEAD'].includes(choice.type) && !choice.target) continue;
    if (choice.type === 'HEAL' && !choice.target) continue;
    if (choice.type === 'SALVAGE' && !choice.targetCard && state.discardPile.length === 0) continue;
    if (choice.type === 'HIDE' && bot.isHidden) continue;
    return {
      action: 'PLAY_SINGLE',
      cardId: card.id,
      targetPlayerId: choice.target,
      targetCardId: choice.targetCard,
    };
  }
  return { action: 'DRAW' };
}

export function executeBotTurnStep(state: GameState, botId: string): GameState {
  const decision = decideBotAction(state, botId);
  let next = state;
  if (decision.action === 'PLAY_PAIR') {
    return playKeyPairEscape(state, botId, decision.card1Id, decision.card2Id);
  }
  if (decision.action === 'PLAY_SINGLE') {
    next = playSingleCard(state, botId, decision.cardId, decision.targetPlayerId, decision.targetCardId);
  }
  if (next.status === 'PLAYING' && next.players[next.currentTurnIndex]?.id === botId) {
    return drawCardForPlayer(next, botId);
  }
  return next;
}
