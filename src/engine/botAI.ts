import type { Card, GameActionDraft, GameState, Player } from '../types/game';
import { applyGameAction } from './gameEngine';

function cardValue(card: Card, player: Player): number {
  if (card.category === 'OBJECTIVE_SOLO') {
    return player.hand.some(
      (held) => held.keyPairId === card.keyPairId && held.keyHalf !== card.keyHalf,
    )
      ? 100
      : 65;
  }
  if (card.type === 'RHO') return 95;
  if (card.category === 'OBJECTIVE_GROUP') return 85;
  if (card.type === 'HIDE' || card.type === 'RUN') return 45;
  if (card.category === 'UTILITY' || card.type === 'EXPLORE') return 55;
  return 20;
}

function chooseHighestValue(cards: Card[], player: Player): Card | undefined {
  return [...cards].sort((a, b) => cardValue(b, player) - cardValue(a, player))[0];
}

function botChoice(state: GameState, bot: Player): GameActionDraft {
  const pending = state.pendingChoice;
  if (!pending) return { playerId: bot.id, type: 'DRAW_CARD' };

  if (pending.kind === 'EXPLORE' || pending.kind === 'SALVAGE') {
    const options = pending.kind === 'EXPLORE' ? pending.revealedCards ?? [] : pending.options ?? [];
    const selected = chooseHighestValue(options, bot);
    return {
      playerId: bot.id,
      type: 'RESOLVE_CHOICE',
      payload: {
        choice: pending.kind === 'EXPLORE' ? 'KEEP' : 'TAKE_SALVAGE',
        selectedCardId: selected?.id,
      },
    };
  }

  if (pending.kind === 'SEARCH_DEAD') {
    const target = [...state.players]
      .filter((player) => player.status === 'ELIMINATED' && player.corpsePile.length > 0)
      .sort((a, b) => b.corpsePile.length - a.corpsePile.length)[0];
    const selected = target ? chooseHighestValue(target.corpsePile, bot) : undefined;
    return {
      playerId: bot.id,
      type: 'RESOLVE_CHOICE',
      payload: {
        choice: 'TAKE_CORPSE',
        targetPlayerId: target?.id,
        selectedCardId: selected?.id,
      },
    };
  }

  if (pending.kind === 'FLOODLIGHT_REORDER') {
    const revealed = pending.revealedCards ?? [];
    return {
      playerId: bot.id,
      type: 'RESOLVE_CHOICE',
      payload: {
        buryCardIds: revealed
          .filter((card) => card.type === 'KILLER' || card.type === 'HAZARD_TRAP')
          .map((card) => card.id),
        topCardIds: revealed
          .filter((card) => card.type !== 'KILLER' && card.type !== 'HAZARD_TRAP')
          .sort((a, b) => cardValue(b, bot) - cardValue(a, bot))
          .map((card) => card.id),
      },
    };
  }

  return {
    playerId: bot.id,
    type: 'RESOLVE_CHOICE',
    payload: { choice: 'VIEW_DECK' },
  };
}

export function decideBotAction(state: GameState, bot: Player): GameActionDraft {
  if (state.pendingChoice?.playerId === bot.id) return botChoice(state, bot);

  const keyPairs = new Map<string, { top?: Card; base?: Card }>();
  for (const card of bot.hand) {
    if (!card.keyPairId || !card.keyHalf) continue;
    const pair = keyPairs.get(card.keyPairId) ?? {};
    pair[card.keyHalf === 'A' ? 'top' : 'base'] = card;
    keyPairs.set(card.keyPairId, pair);
  }
  const completePair = [...keyPairs.values()].find((pair) => pair.top && pair.base);
  if (completePair?.top && completePair.base) {
    return {
      playerId: bot.id,
      type: 'PLAY_KEY_PAIR',
      payload: { cardIdA: completePair.top.id, cardIdB: completePair.base.id },
    };
  }

  const groupObjective = bot.hand
    .filter((card) => card.category === 'OBJECTIVE_GROUP')
    .sort((a, b) => {
      const progressFor = (card: Card) =>
        card.type === 'OBJECTIVE_RADIO'
          ? state.objectiveProgress.RADIO
          : card.type === 'OBJECTIVE_CAR'
            ? state.objectiveProgress.CAR
            : state.objectiveProgress.TRAP;
      const priority = (progress: number) => (progress === 5 ? 100 : progress === 3 ? 80 : progress);
      return priority(progressFor(b)) - priority(progressFor(a));
    })[0];
  if (groupObjective) {
    return { playerId: bot.id, type: 'PLAY_CARD', payload: { cardId: groupObjective.id } };
  }

  const corpse = [...state.players]
    .filter((player) => player.status === 'ELIMINATED' && player.corpsePile.length > 0)
    .sort((a, b) => b.corpsePile.length - a.corpsePile.length)[0];
  const searchDead = bot.hand.find((card) => card.type === 'SEARCH_DEAD');
  if (searchDead && corpse) {
    return { playerId: bot.id, type: 'PLAY_CARD', payload: { cardId: searchDead.id } };
  }

  const salvage = bot.hand.find((card) => card.type === 'SALVAGE');
  const discardHasValuableCard = state.discardPile.some(
    (card) =>
      card.category === 'OBJECTIVE_GROUP' ||
      card.category === 'OBJECTIVE_SOLO' ||
      card.type === 'RHO',
  );
  if (salvage && discardHasValuableCard) {
    return { playerId: bot.id, type: 'PLAY_CARD', payload: { cardId: salvage.id } };
  }

  const target = state.players
    .filter(
      (player) =>
        player.id !== bot.id &&
        player.status === 'ALIVE' &&
        !player.isHidden &&
        player.hand.length > 0,
    )
    .sort((a, b) => b.hand.length - a.hand.length)[0];
  const steal = bot.hand.find((card) => card.type === 'STEAL');
  if (steal && target) {
    return {
      playerId: bot.id,
      type: 'PLAY_CARD',
      payload: { cardId: steal.id, targetPlayerId: target.id },
    };
  }

  const informationCard = bot.hand.find((card) => card.type === 'FLOODLIGHT') ??
    bot.hand.find((card) => card.type === 'FLASHLIGHT');
  if (informationCard) {
    return { playerId: bot.id, type: 'PLAY_CARD', payload: { cardId: informationCard.id } };
  }

  const explore = bot.hand.find((card) => card.type === 'EXPLORE');
  if (explore) {
    return { playerId: bot.id, type: 'PLAY_CARD', payload: { cardId: explore.id } };
  }

  const hasRho = bot.hand.some((card) => card.type === 'RHO');
  const shouldEvade = !hasRho || state.drawDeck.length <= 5;
  if (shouldEvade) {
    const hide = bot.hand.find((card) => card.type === 'HIDE');
    if (hide) return { playerId: bot.id, type: 'PLAY_CARD', payload: { cardId: hide.id } };
    const run = bot.hand.find((card) => card.type === 'RUN');
    if (run) return { playerId: bot.id, type: 'PLAY_CARD', payload: { cardId: run.id } };
    const forceTurn = bot.hand.find((card) => card.type === 'YOU_GO_FIRST');
    const forcedTarget = state.players.find(
      (player) => player.id !== bot.id && player.status === 'ALIVE' && !player.isHidden,
    );
    if (forceTurn && forcedTarget) {
      return {
        playerId: bot.id,
        type: 'PLAY_CARD',
        payload: { cardId: forceTurn.id, targetPlayerId: forcedTarget.id },
      };
    }
  }

  return { playerId: bot.id, type: 'DRAW_CARD' };
}

export function applyBotDecision(state: GameState): GameState {
  const bot = state.pendingChoice
    ? state.players.find((player) => player.id === state.pendingChoice?.playerId)
    : state.players[state.currentTurnIndex];
  if (!bot?.isBot || bot.status !== 'ALIVE') return state;
  return applyGameAction(state, decideBotAction(state, bot));
}
