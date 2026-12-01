import { BASE_SAFE_DECK_COUNT, generateDeck, TRAP_HAZARD_COUNT } from '../data/cardsAndBots';
import type {
  Card,
  GameAction,
  GameActionDraft,
  GameState,
  ObjectiveKey,
  Player,
  PublicGameState,
} from '../types/game';

const STARTING_HAND_SIZE = 3;

function copyState(state: GameState): GameState {
  return {
    ...state,
    players: state.players.map((player) => ({
      ...player,
      hand: [...player.hand],
      corpsePile: [...player.corpsePile],
    })),
    drawDeck: [...state.drawDeck],
    discardPile: [...state.discardPile],
    removedFromGame: [...state.removedFromGame],
    objectiveProgress: { ...state.objectiveProgress },
    pendingChoice: state.pendingChoice
      ? {
          ...state.pendingChoice,
          revealedCards: state.pendingChoice.revealedCards
            ? [...state.pendingChoice.revealedCards]
            : undefined,
          options: state.pendingChoice.options ? [...state.pendingChoice.options] : undefined,
          corpsePiles: state.pendingChoice.corpsePiles?.map((pile) => ({
            targetPlayerId: pile.targetPlayerId,
            cards: [...pile.cards],
          })),
        }
      : null,
    privateViews: Object.fromEntries(
      Object.entries(state.privateViews).map(([playerId, cards]) => [playerId, [...cards]]),
    ),
    logs: [...state.logs],
  };
}

export function shuffle<T>(values: readonly T[]): T[] {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    shuffled.slice(index, index + 1).forEach((current) => {
      shuffled.slice(swapIndex, swapIndex + 1).forEach((other) => {
        shuffled[index] = other;
        shuffled[swapIndex] = current;
      });
    });
  }
  return shuffled;
}

function createHazard(type: 'KILLER' | 'HAZARD_TRAP', id: string): Card {
  return type === 'KILLER'
    ? {
        id,
        type,
        name: 'Killer',
        category: 'HAZARD',
        description: 'Eliminates a survivor unless blocked by a Random Heavy Object.',
      }
    : {
        id,
        type,
        name: 'Trap',
        category: 'HAZARD',
        description: 'Force the drawing player to discard one random card.',
      };
}

export function createInitialGameState(roomId: string, players: Player[]): GameState {
  if (players.length < 4 || players.length > 8) {
    throw new RangeError('A match requires 4-8 players.');
  }
  if (new Set(players.map((player) => player.id)).size !== players.length) {
    throw new Error('Each player must have a unique ID.');
  }

  const safeDeck = shuffle(generateDeck());
  if (safeDeck.length !== BASE_SAFE_DECK_COUNT) {
    throw new Error('The approved safe-card roster must contain exactly 71 cards.');
  }
  const dealtPlayers = players.map((player): Player => ({
    ...player,
    hand: safeDeck.splice(0, STARTING_HAND_SIZE),
    corpsePile: [],
    status: 'ALIVE',
    isHidden: false,
  }));
  const hazards = [
    ...Array.from({ length: players.length }, (_, index) =>
      createHazard('KILLER', `killer_${index + 1}`),
    ),
    ...Array.from({ length: TRAP_HAZARD_COUNT }, (_, index) =>
      createHazard('HAZARD_TRAP', `trap_${index + 1}`),
    ),
  ];

  return {
    roomId,
    status: 'PLAYING',
    players: dealtPlayers,
    currentTurnIndex: 0,
    turnTimer: 30,
    drawDeck: shuffle([...safeDeck, ...hazards]),
    discardPile: [],
    removedFromGame: [],
    turnDirection: 1,
    forcedNextPlayerId: null,
    objectiveProgress: { TRAP: 0, RADIO: 0, CAR: 0 },
    finalRoundCounter: null,
    pendingChoice: null,
    privateViews: {},
    logs: ['Three safe cards were dealt to each player. Hazards were added afterward.'],
    winnerTeam: null,
  };
}

function endMatch(state: GameState): GameState {
  state.status = 'ENDED';
  state.pendingChoice = null;
  state.winnerTeam = state.players.some((player) => player.status === 'ESCAPED')
    ? 'SURVIVORS'
    : 'KILLER';
  state.logs.push(state.winnerTeam === 'SURVIVORS' ? 'The survivors escaped.' : 'The Killer wins.');
  return state;
}

export function advanceTurn(state: GameState): GameState {
  if (state.status !== 'PLAYING' || state.players.length === 0 || state.pendingChoice) return state;

  const next = copyState(state);
  const currentPlayer = next.players[next.currentTurnIndex];
  if (next.finalRoundCounter !== null && currentPlayer) {
    const wasAlive = currentPlayer.status === 'ALIVE';
    if (wasAlive) {
      currentPlayer.status = 'ESCAPED';
      next.logs.push(`${currentPlayer.name} survived the final round and escaped.`);
    }
    if (currentPlayer.status !== 'ESCAPED') {
      next.finalRoundCounter = Math.max(0, next.finalRoundCounter - 1);
    } else if (wasAlive) {
      next.finalRoundCounter = Math.max(0, next.finalRoundCounter - 1);
    }
  }

  const alivePlayers = next.players.filter((player) => player.status === 'ALIVE');
  if (alivePlayers.length === 0 || next.finalRoundCounter === 0) {
    next.players.forEach((player) => {
      if (player.status === 'ALIVE') player.status = 'ESCAPED';
    });
    return endMatch(next);
  }

  let nextIndex = -1;
  const forcedIndex = next.forcedNextPlayerId
    ? next.players.findIndex(
        (player) => player.id === next.forcedNextPlayerId && player.status === 'ALIVE',
      )
    : -1;
  if (forcedIndex >= 0) {
    nextIndex = forcedIndex;
  } else {
    for (let offset = 1; offset <= next.players.length; offset += 1) {
      const index =
        (next.currentTurnIndex + offset * next.turnDirection + next.players.length * 2) %
        next.players.length;
      if (next.players[index]?.status === 'ALIVE') {
        nextIndex = index;
        break;
      }
    }
  }
  next.forcedNextPlayerId = null;
  if (nextIndex < 0) return endMatch(next);
  const nextPlayer = next.players[nextIndex];
  if (!nextPlayer) return endMatch(next);

  next.currentTurnIndex = nextIndex;
  next.turnTimer = 30;
  nextPlayer.isHidden = false;
  next.logs.push(`${nextPlayer.name}'s turn.`);
  return next;
}

export function ensureDrawDeckAvailable(state: GameState): void {
  if (state.drawDeck.length !== 0 || state.discardPile.length === 0) return;
  const shuffledDiscard = shuffle(state.discardPile);
  const takeCount = Math.ceil(shuffledDiscard.length / 2);
  state.drawDeck = shuffledDiscard.splice(0, takeCount);
  state.discardPile = shuffledDiscard;
  state.logs.push(`The empty draw deck was replenished with ${takeCount} shuffled discard cards.`);
}

function returnCardToDeck(state: GameState, card: Card, shuffleDeck: boolean): void {
  state.drawDeck.push(card);
  if (shuffleDeck) state.drawDeck = shuffle(state.drawDeck);
}

function eliminatePlayer(state: GameState, player: Player, killer: Card): void {
  player.status = 'ELIMINATED';
  player.corpsePile = [...player.hand];
  player.hand = [];
  state.removedFromGame.push(killer);
  state.logs.push(`${player.name} was eliminated by the Killer.`);
}

function discardRandomCard(state: GameState, player: Player): void {
  if (player.hand.length === 0) return;
  const index = Math.floor(Math.random() * player.hand.length);
  const [discarded] = player.hand.splice(index, 1);
  if (!discarded) return;
  state.discardPile.push(discarded);
  state.logs.push(`${player.name} discarded a random card to the Trap.`);
}

function resolveKiller(
  state: GameState,
  player: Player,
  killer: Card,
): 'BLOCKED' | 'ELIMINATED' {
  const rhoIndex = player.hand.findIndex((card) => card.type === 'RHO');
  if (rhoIndex < 0) {
    eliminatePlayer(state, player, killer);
    return 'ELIMINATED';
  }
  const [rho] = player.hand.splice(rhoIndex, 1);
  if (!rho) {
    eliminatePlayer(state, player, killer);
    return 'ELIMINATED';
  }
  state.discardPile.push(rho);
  const putOnBottom = state.objectiveProgress.RADIO >= 4;
  returnCardToDeck(state, killer, !putOnBottom);
  state.logs.push(
    putOnBottom
      ? `${player.name}'s RHO blocked the Killer; Radio 4/6 placed it on the deck bottom.`
      : `${player.name}'s RHO blocked the Killer; it was shuffled into the draw deck.`,
  );
  return 'BLOCKED';
}

function resolveTrap(
  state: GameState,
  player: Player,
  trap: Card,
  heldTraps: Card[],
): void {
  if (state.objectiveProgress.TRAP >= 4) {
    state.removedFromGame.push(trap);
  } else {
    heldTraps.push(trap);
  }
  discardRandomCard(state, player);
}

function returnHeldTraps(state: GameState, heldTraps: Card[]): void {
  if (heldTraps.length === 0) return;
  state.drawDeck = shuffle([...state.drawDeck, ...heldTraps]);
}

function escapeAfterObjective(state: GameState, player: Player): void {
  if (player.status !== 'ALIVE') return;
  state.discardPile.push(...player.hand);
  player.hand = [];
  player.status = 'ESCAPED';
  state.finalRoundCounter = Math.max(0, (state.finalRoundCounter ?? 1) - 1);
  state.logs.push(`${player.name} completed the group objective and escaped to spectate.`);
}

function finishAction(state: GameState, playerId: string, completedObjective = false): GameState {
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (completedObjective && player) {
    if (player.status === 'ALIVE') {
      escapeAfterObjective(state, player);
    } else {
      state.finalRoundCounter = Math.max(0, (state.finalRoundCounter ?? 1) - 1);
    }
  }
  return advanceTurn(state);
}

function resolveExplore(
  state: GameState,
  player: Player,
  completedObjective = false,
  drawCount: 1 | 2 = 2,
): GameState {
  const revealed: Card[] = [];
  while (revealed.length < drawCount) {
    ensureDrawDeckAvailable(state);
    if (state.drawDeck.length === 0) break;
    const card = state.drawDeck.shift();
    if (!card) break;
    revealed.push(card);
  }

  if (revealed.length === 2 && revealed.every((card) => card.type !== 'KILLER' && card.type !== 'HAZARD_TRAP')) {
    state.pendingChoice = {
      playerId: player.id,
      sourceCardType: 'EXPLORE',
      kind: 'EXPLORE',
      revealedCards: revealed,
      completedObjective,
    };
    return state;
  }

  const traps = revealed.filter((card) => card.type === 'HAZARD_TRAP');
  const killers = revealed.filter((card) => card.type === 'KILLER');
  const safeCards = revealed.filter((card) => card.type !== 'KILLER' && card.type !== 'HAZARD_TRAP');
  const heldTraps: Card[] = [];

  if (traps.length > 0) {
    [...killers, ...safeCards].forEach((card) => state.drawDeck.push(card));
    if (killers.length > 0 || safeCards.length > 0) state.drawDeck = shuffle(state.drawDeck);
    heldTraps.push(...traps.slice(1));
    const firstTrap = traps[0];
    if (!firstTrap) return finishAction(state, player.id, completedObjective);
    resolveTrap(state, player, firstTrap, heldTraps);
    if (traps.length > 1) {
      let followUps = 2;
      while (followUps > 0 && player.status === 'ALIVE') {
        ensureDrawDeckAvailable(state);
        if (state.drawDeck.length === 0) break;
        const card = state.drawDeck.shift();
        if (!card) break;
        followUps -= 1;
        if (card.type === 'KILLER') {
          if (resolveKiller(state, player, card) === 'ELIMINATED') break;
          break;
        }
        if (card.type === 'HAZARD_TRAP') {
          resolveTrap(state, player, card, heldTraps);
          followUps += 2;
        } else {
          player.hand.push(card);
        }
      }
    }
    returnHeldTraps(state, heldTraps);
    return finishAction(state, player.id, completedObjective);
  }

  if (killers.length > 0 && traps.length === 0 && safeCards.length > 0) {
    const safeCard = safeCards[0];
    if (!safeCard) return finishAction(state, player.id, completedObjective);
    player.hand.push(safeCard);
    killers.forEach((killer) => returnCardToDeck(state, killer, false));
    state.drawDeck = shuffle(state.drawDeck);
    state.logs.push('Explore found a safe card and a Killer; the safe card was kept.');
    return finishAction(state, player.id, completedObjective);
  }

  if (killers.length > 0) {
    killers.slice(1).forEach((killer) => state.drawDeck.push(killer));
    if (killers.length > 1) state.drawDeck = shuffle(state.drawDeck);
    const killer = killers[0];
    if (!killer) return finishAction(state, player.id, completedObjective);
    const result = resolveKiller(state, player, killer);
    if (result === 'ELIMINATED') {
      return finishAction(state, player.id, completedObjective);
    }
    state.drawDeck = shuffle(state.drawDeck);
    return finishAction(state, player.id, completedObjective);
  }

  if (safeCards.length > 0) player.hand.push(...safeCards);
  return finishAction(state, player.id, completedObjective);
}

function startInformationChoice(
  state: GameState,
  player: Player,
  cardType: 'FLASHLIGHT' | 'FLOODLIGHT',
): GameState {
  state.pendingChoice = {
    playerId: player.id,
    sourceCardType: cardType,
    kind: cardType,
  };
  return state;
}

export function playSingleCard(
  state: GameState,
  playerId: string,
  cardId: string,
  targetPlayerId?: string,
): GameState {
  if (
    state.status !== 'PLAYING' ||
    state.pendingChoice ||
    state.players[state.currentTurnIndex]?.id !== playerId
  ) return state;
  const next = copyState(state);
  const player = next.players.find((candidate) => candidate.id === playerId);
  const cardIndex = player?.hand.findIndex((candidate) => candidate.id === cardId) ?? -1;
  if (!player || player.status !== 'ALIVE' || cardIndex < 0) return state;

  const card: Card | undefined = player.hand[cardIndex];
  if (!card) return next;
  player.hand.splice(cardIndex, 1);
  if (card.type === 'RHO' || card.type === 'KILLER' || card.type === 'HAZARD_TRAP') return state;

  if (card.category === 'OBJECTIVE_GROUP') {
    next.discardPile.push(card);
    const objective: ObjectiveKey =
      card.type === 'OBJECTIVE_RADIO' ? 'RADIO' : card.type === 'OBJECTIVE_CAR' ? 'CAR' : 'TRAP';
    next.objectiveProgress[objective] = Math.min(6, next.objectiveProgress[objective] + 1);
    const completedObjective =
      next.objectiveProgress[objective] === 6 && next.finalRoundCounter === null;
    if (completedObjective) {
      next.finalRoundCounter = next.players.filter((candidate) => candidate.status === 'ALIVE').length;
      next.logs.push(`${objective} objective reached 6/6. The final round has begun.`);
    }
    next.logs.push(`${player.name} advanced ${objective} to ${next.objectiveProgress[objective]}/6.`);
    const carBonusDraw = objective === 'CAR' && next.objectiveProgress.CAR >= 4;
    return resolveExplore(next, player, completedObjective, carBonusDraw ? 2 : 1);
  }

  switch (card.type) {
    case 'FLASHLIGHT':
    case 'FLOODLIGHT':
      next.discardPile.push(card);
      next.logs.push(`${player.name} played ${card.name}.`);
      return startInformationChoice(next, player, card.type);
    case 'EXPLORE':
      next.discardPile.push(card);
      next.logs.push(`${player.name} played Explore.`);
      return resolveExplore(next, player);
    case 'HIDE':
      next.discardPile.push(card);
      player.isHidden = true;
      next.logs.push(`${player.name} is hidden until their next turn.`);
      return finishAction(next, playerId);
    case 'RUN':
      next.discardPile.push(card);
      next.turnDirection = next.turnDirection === 1 ? -1 : 1;
      next.logs.push(`${player.name} reversed the turn direction.`);
      return finishAction(next, playerId);
    case 'YOU_GO_FIRST': {
      const target = next.players.find(
        (candidate) =>
          candidate.id === targetPlayerId &&
          candidate.status === 'ALIVE' &&
          !candidate.isHidden &&
          candidate.id !== playerId,
      );
      if (!target) return state;
      next.discardPile.push(card);
      next.forcedNextPlayerId = target.id;
      next.logs.push(`${player.name} sent ${target.name} to take the next turn.`);
      return finishAction(next, playerId);
    }
    case 'STEAL': {
      const target = next.players.find(
        (candidate) =>
          candidate.id === targetPlayerId &&
          candidate.status === 'ALIVE' &&
          !candidate.isHidden &&
          candidate.id !== playerId &&
          candidate.hand.length > 0,
      );
      if (!target) return state;
      const stolenIndex = Math.floor(Math.random() * target.hand.length);
      const stolenCard = target.hand[stolenIndex];
      if (!stolenCard) return state;
      target.hand.splice(stolenIndex, 1);
      player.hand.push(stolenCard);
      next.discardPile.push(card);
      next.logs.push(`${player.name} stole a random card from ${target.name}.`);
      return finishAction(next, playerId);
    }
    case 'SEARCH_DEAD': {
      const availableCorpses = next.players.filter(
        (candidate) => candidate.status === 'ELIMINATED' && candidate.corpsePile.length > 0,
      );
      if (availableCorpses.length === 0) return state;
      next.discardPile.push(card);
      next.pendingChoice = {
        playerId,
        sourceCardType: 'SEARCH_DEAD',
        kind: 'SEARCH_DEAD',
        corpsePiles: availableCorpses.map((candidate) => ({
            targetPlayerId: candidate.id,
            cards: [...candidate.corpsePile],
        })),
      };
      return next;
    }
    case 'SALVAGE': {
      next.discardPile.push(card);
      next.discardPile = shuffle(next.discardPile);
      const options = next.discardPile.splice(0, Math.min(5, next.discardPile.length));
      next.pendingChoice = {
        playerId,
        sourceCardType: 'SALVAGE',
        kind: 'SALVAGE',
        options,
      };
      return next;
    }
    default:
      return state;
  }
}

export function drawCardForPlayer(state: GameState, playerId: string): GameState {
  if (
    state.status !== 'PLAYING' ||
    state.pendingChoice ||
    state.players[state.currentTurnIndex]?.id !== playerId
  ) return state;
  const next = copyState(state);
  const player = next.players.find((candidate) => candidate.id === playerId);
  if (!player || player.status !== 'ALIVE') return state;
  ensureDrawDeckAvailable(next);
  const card = next.drawDeck.shift();
  if (!card) {
    next.logs.push('No cards remain in either deck.');
    return finishAction(next, playerId);
  }

  if (card.type === 'KILLER') {
    resolveKiller(next, player, card);
  } else if (card.type === 'HAZARD_TRAP') {
    const heldTraps: Card[] = [];
    resolveTrap(next, player, card, heldTraps);
    returnHeldTraps(next, heldTraps);
  } else {
    player.hand.push(card);
    next.logs.push(`${player.name} drew a card.`);
  }
  return finishAction(next, playerId);
}

export function playSkeletonKeyPairEscape(
  state: GameState,
  playerId: string,
  cardIdA: string,
  cardIdB: string,
): GameState {
  if (
    state.status !== 'PLAYING' ||
    state.pendingChoice ||
    state.players[state.currentTurnIndex]?.id !== playerId
  ) return state;
  const next = copyState(state);
  const player = next.players.find((candidate) => candidate.id === playerId);
  if (!player || player.status !== 'ALIVE' || cardIdA === cardIdB) return state;
  const cardA = player.hand.find((card) => card.id === cardIdA);
  const cardB = player.hand.find((card) => card.id === cardIdB);
  if (
    !cardA ||
    !cardB ||
    !cardA.keyPairId ||
    cardA.keyPairId !== cardB.keyPairId ||
    cardA.keyHalf === cardB.keyHalf
  ) return state;

  player.hand = player.hand.filter((card) => card.id !== cardIdA && card.id !== cardIdB);
  next.removedFromGame.push(cardA, cardB);
  const heldTraps: Card[] = [];
  let drawsRemaining = 2;
  while (drawsRemaining > 0 && player.status === 'ALIVE') {
    ensureDrawDeckAvailable(next);
    if (next.drawDeck.length === 0) break;
    const drawn = next.drawDeck.shift();
    if (!drawn) break;
    drawsRemaining -= 1;
    if (drawn.type === 'KILLER') {
      resolveKiller(next, player, drawn);
      if (player.status !== 'ALIVE') break;
    } else if (drawn.type === 'HAZARD_TRAP') {
      resolveTrap(next, player, drawn, heldTraps);
      drawsRemaining += 2;
    } else {
      player.hand.push(drawn);
    }
  }
  returnHeldTraps(next, heldTraps);
  if (player.status === 'ALIVE') {
    next.discardPile.push(...player.hand);
    player.hand = [];
    player.status = 'ESCAPED';
    next.logs.push(`${player.name} survived the Skeleton Key gauntlet and escaped alone.`);
  }
  return advanceTurn(next);
}

export function resolvePendingChoice(
  state: GameState,
  playerId: string,
  payload: NonNullable<GameAction['payload']>,
): GameState {
  const pending = state.pendingChoice;
  if (!pending || pending.playerId !== playerId || state.players[state.currentTurnIndex]?.id !== playerId) {
    return state;
  }
  const next = copyState(state);
  const choice = next.pendingChoice;
  if (!choice) return state;
  const player = next.players.find((candidate) => candidate.id === playerId);
  if (!player) return state;

  if (choice.kind === 'EXPLORE') {
    const selected = choice.revealedCards?.find((card) => card.id === payload.selectedCardId);
    if (!selected || !choice.revealedCards) return state;
    player.hand.push(selected);
    choice.revealedCards
      .filter((card) => card.id !== selected.id)
      .forEach((card) => next.drawDeck.push(card));
    next.drawDeck = shuffle(next.drawDeck);
    next.pendingChoice = null;
    next.logs.push(`${player.name} kept one card from Explore.`);
    return finishAction(next, playerId, choice.completedObjective);
  }

  if (choice.kind === 'FLASHLIGHT' || choice.kind === 'FLOODLIGHT') {
    if (payload.choice === 'VIEW_CORPSE') {
      const target = next.players.find(
        (candidate) => candidate.id === payload.targetPlayerId && candidate.status === 'ELIMINATED',
      );
      if (!target) return state;
      next.privateViews[playerId] = [...target.corpsePile];
    } else if (payload.choice === 'VIEW_DISCARD') {
      next.privateViews[playerId] = next.discardPile.slice(-5).reverse();
    } else if (payload.choice === 'VIEW_DECK') {
      const take = choice.kind === 'FLASHLIGHT' ? 3 : 4;
      if (choice.kind === 'FLOODLIGHT') {
        const cards = next.drawDeck.splice(0, take);
        next.pendingChoice = {
          ...choice,
          kind: 'FLOODLIGHT_REORDER',
          revealedCards: cards,
        };
        next.privateViews[playerId] = [...cards];
        return next;
      }
      next.privateViews[playerId] = next.drawDeck.slice(0, take);
    } else {
      return state;
    }
    next.pendingChoice = null;
    return finishAction(next, playerId);
  }

  if (choice.kind === 'FLOODLIGHT_REORDER') {
    const cards = choice.revealedCards ?? [];
    const buryIds = new Set(payload.buryCardIds ?? []);
    const ordered = (payload.topCardIds ?? [])
      .map((id) => cards.find((card) => card.id === id))
      .filter((card): card is Card => card !== undefined && !buryIds.has(card.id));
    cards.forEach((card) => {
      if (!buryIds.has(card.id) && !ordered.some((item) => item.id === card.id)) ordered.push(card);
    });
    const buried = cards.filter((card) => buryIds.has(card.id));
    next.drawDeck = [...ordered, ...next.drawDeck, ...buried];
    next.pendingChoice = null;
    next.privateViews[playerId] = [];
    return finishAction(next, playerId);
  }

  if (choice.kind === 'SEARCH_DEAD') {
    const target = next.players.find(
      (candidate) => candidate.id === payload.targetPlayerId && candidate.status === 'ELIMINATED',
    );
    const selected = target?.corpsePile.find((card) => card.id === payload.selectedCardId);
    if (!target || !selected) return state;
    player.hand.push(selected);
    next.discardPile.push(...target.corpsePile.filter((card) => card.id !== selected.id));
    target.corpsePile = [];
    next.pendingChoice = null;
    return finishAction(next, playerId);
  }

  if (choice.kind === 'SALVAGE') {
    const selected = choice.options?.find((card) => card.id === payload.selectedCardId);
    if (!selected || !choice.options) return state;
    player.hand.push(selected);
    next.drawDeck = shuffle([
      ...next.drawDeck,
      ...choice.options.filter((card) => card.id !== selected.id),
    ]);
    next.pendingChoice = null;
    return finishAction(next, playerId);
  }
  return state;
}

export function applyGameAction(state: GameState, action: GameActionDraft): GameState {
  if (action.type === 'RESOLVE_CHOICE') {
    return resolvePendingChoice(state, action.playerId, action.payload ?? {});
  }
  if (action.type === 'DRAW_CARD') return drawCardForPlayer(state, action.playerId);
  if (action.type === 'PLAY_CARD' && action.payload?.cardId) {
    return playSingleCard(state, action.playerId, action.payload.cardId, action.payload.targetPlayerId);
  }
  if (action.type === 'PLAY_KEY_PAIR' && action.payload?.cardIdA && action.payload.cardIdB) {
    return playSkeletonKeyPairEscape(
      state,
      action.playerId,
      action.payload.cardIdA,
      action.payload.cardIdB,
    );
  }
  if (action.type === 'END_TURN' && state.players[state.currentTurnIndex]?.id === action.playerId) {
    return advanceTurn(state);
  }
  return state;
}

export function processTurnTimeout(state: GameState): GameState {
  const pending = state.pendingChoice;
  if (!pending) return advanceTurn(state);
  const next = copyState(state);
  const timeoutChoice = next.pendingChoice;
  if (!timeoutChoice) return state;
  if (timeoutChoice.kind === 'EXPLORE') {
    next.drawDeck = shuffle([...next.drawDeck, ...(timeoutChoice.revealedCards ?? [])]);
  } else if (timeoutChoice.kind === 'FLOODLIGHT_REORDER') {
    next.drawDeck = [...(timeoutChoice.revealedCards ?? []), ...next.drawDeck];
  } else if (timeoutChoice.kind === 'SALVAGE') {
    next.drawDeck = shuffle([...next.drawDeck, ...(timeoutChoice.options ?? [])]);
  }
  next.pendingChoice = null;
  next.privateViews[timeoutChoice.playerId] = [];
  return finishAction(next, timeoutChoice.playerId, timeoutChoice.completedObjective);
}

export function sanitizeStateForSeat(state: GameState, seatPlayerId: string): GameState {
  const privateView = state.privateViews[seatPlayerId];
  return {
    ...state,
    players: state.players.map((player) =>
      player.id === seatPlayerId
        ? player
        : {
            ...player,
            hand: player.hand.map((_card, index) => ({
              id: `masked_${player.id}_${index}`,
                type: 'HIDE' as const,
              name: 'Hidden Card',
                category: 'EVASION' as const,
              description: 'Card contents are private.',
            })),
          },
    ),
    drawDeck: state.drawDeck.map((_card, index) => ({
      id: `masked_deck_${index}`,
      type: 'HIDE',
      name: 'Masked Card',
      category: 'EVASION',
      description: 'Deck contents are private.',
    })),
    pendingChoice:
      state.pendingChoice?.playerId === seatPlayerId ? state.pendingChoice : null,
    privateViews: privateView
      ? { [seatPlayerId]: [...privateView] }
      : {},
  };
}

export function toPublicState(state: GameState): PublicGameState {
  const players = state.players;
  return {
    roomId: state.roomId,
    status: state.status,
    currentTurnIndex: state.currentTurnIndex,
    turnTimer: state.turnTimer,
    discardPile: [...state.discardPile],
    removedFromGame: [...state.removedFromGame],
    turnDirection: state.turnDirection,
    forcedNextPlayerId: state.forcedNextPlayerId,
    objectiveProgress: { ...state.objectiveProgress },
    finalRoundCounter: state.finalRoundCounter,
    logs: [...state.logs],
    winnerTeam: state.winnerTeam,
    drawDeckCount: state.drawDeck.length,
    players: players.map(({ hand, corpsePile, ...player }) => ({
      ...player,
      handCount: hand.length,
      corpseCount: corpsePile.length,
    })),
  };
}
