import { BASE_CARD_DEFINITIONS } from '../data/cardsAndBots';
import type { Card, GameState, Player, PublicGameState } from '../types/game';

export function shuffleArray<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export function generateDeck(numPlayers: number): { drawDeck: Card[]; totalKillers: number } {
  if (!Number.isInteger(numPlayers) || numPlayers < 4 || numPlayers > 8) {
    throw new RangeError('Killer Escape supports 4–8 players.');
  }

  const baseDeck = BASE_CARD_DEFINITIONS.flatMap((definition) =>
    Array.from({ length: definition.countInBaseDeck }, (_, index) => ({
      id: `card_${definition.type}_${index + 1}`,
      type: definition.type,
      name: definition.name,
      description: definition.description,
    })),
  );
  return { drawDeck: shuffleArray(baseDeck), totalKillers: numPlayers - 1 };
}

export function createInitialGameState(roomId: string, players: Player[]): GameState {
  if (players.length < 4 || players.length > 8) {
    throw new RangeError('A match requires 4–8 players.');
  }
  if (new Set(players.map((player) => player.id)).size !== players.length) {
    throw new Error('Each player must have a unique ID.');
  }

  const { drawDeck: baseDeck, totalKillers } = generateDeck(players.length);
  let nextCardIndex = 0;
  const dealtPlayers = players.map((player) => {
    const hand = baseDeck.slice(nextCardIndex, nextCardIndex + 3);
    nextCardIndex += 3;
    return {
      ...player,
      hand,
      status: 'ALIVE' as const,
      trapsCount: 0,
      isHidden: false,
    };
  });
  const killers: Card[] = Array.from({ length: totalKillers }, (_, index) => ({
    id: `killer_${index + 1}`,
    type: 'KILLER',
    name: 'The Killer',
    description: 'Eliminates the player who draws it unless they are hiding.',
  }));

  return {
    roomId,
    status: 'PLAYING',
    players: dealtPlayers,
    currentTurnIndex: 0,
    drawDeck: shuffleArray([...baseDeck.slice(nextCardIndex), ...killers]),
    discardPile: [],
    objectivesCompleted: 0,
    maxObjectives: 6,
    finalRoundCounter: null,
    turnTimer: 30,
    winner: null,
    logs: ['Match started. Find a key pair, complete the objectives, or survive.'],
    rhoBlockedPlayerId: null,
    peekedCards: null,
    revealedHands: null,
  };
}

export function sanitizeStateForSeat(state: GameState, seatPlayerId: string): GameState {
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
              description: 'Card contents are private.',
            })),
          },
    ),
    drawDeck: state.drawDeck.map((card, index) => ({
      ...card,
      id: `masked_deck_${index}`,
      type: 'HIDE' as const,
      name: 'Unknown Card',
      description: 'Deck contents are private.',
    })),
    peekedCards:
      state.peekedCards?.playerId === seatPlayerId ? state.peekedCards : null,
    revealedHands: state.revealedHands,
  };
}

export function toPublicState(state: GameState): PublicGameState {
  const { drawDeck, players, peekedCards, ...publicDetails } = state;
  void peekedCards;
  return {
    ...publicDetails,
    drawDeckCount: drawDeck.length,
    players: players.map(({ hand, ...player }) => ({
      ...player,
      handCount: hand.length,
    })),
  };
}

export function recycleEscapedPlayerHand(state: GameState, player: Player): GameState {
  const traps = player.hand.filter((card) => card.type === 'TRAP');
  const otherCards = player.hand.filter((card) => card.type !== 'TRAP');
  return {
    ...state,
    drawDeck: traps.length ? shuffleArray([...state.drawDeck, ...traps]) : state.drawDeck,
    discardPile: [...state.discardPile, ...otherCards],
    players: state.players.map((current) =>
      current.id === player.id ? { ...current, hand: [] } : current,
    ),
  };
}

function nextAliveIndex(players: Player[], fromIndex: number): number {
  for (let step = 1; step <= players.length; step += 1) {
    const index = (fromIndex + step) % players.length;
    if (players[index].status === 'ALIVE') return index;
  }
  return fromIndex;
}

export function removePlayerFromTurnOrder(
  state: GameState,
  targetPlayerId: string,
): { newState: GameState; nextTurnIndex: number } {
  const targetIndex = state.players.findIndex((player) => player.id === targetPlayerId);
  if (targetIndex === -1) return { newState: state, nextTurnIndex: state.currentTurnIndex };
  const nextTurnIndex = nextAliveIndex(state.players, targetIndex);
  return { newState: state, nextTurnIndex };
}

export function checkMatchEndConditions(state: GameState): GameState {
  if (state.status === 'ENDED') return state;
  const alivePlayers = state.players.filter((player) => player.status === 'ALIVE');
  const escapedPlayers = state.players.filter((player) => player.status === 'ESCAPED');

  if (alivePlayers.length === 0) {
    const escaped = escapedPlayers.length > 0;
    return {
      ...state,
      status: 'ENDED',
      winner: escaped ? 'ESCAPED_PLAYERS' : 'KILLER',
      logs: [...state.logs, escaped ? 'The escaped survivors win!' : 'All players were eliminated. The Killer wins!'],
    };
  }
  if (state.finalRoundCounter !== null && state.finalRoundCounter <= 0) {
    return {
      ...state,
      status: 'ENDED',
      winner: 'ESCAPED_PLAYERS',
      logs: [...state.logs, 'Final round complete. Remaining survivors escape!'],
    };
  }
  if (alivePlayers.length === 1 && state.players.length > 1) {
    return {
      ...state,
      status: 'ENDED',
      winner: alivePlayers[0].name,
      logs: [...state.logs, `${alivePlayers[0].name} is the sole survivor!`],
    };
  }
  return state;
}

export function advanceTurn(state: GameState): GameState {
  const checked = checkMatchEndConditions(state);
  if (checked.status === 'ENDED' || checked.players.length === 0) return checked;

  let currentTurnIndex = nextAliveIndex(checked.players, checked.currentTurnIndex);
  let rhoBlockedPlayerId = checked.rhoBlockedPlayerId;
  let logs = checked.logs;
  if (checked.players[currentTurnIndex]?.id === rhoBlockedPlayerId) {
    logs = [...logs, `${checked.players[currentTurnIndex].name} skips their turn.`];
    rhoBlockedPlayerId = null;
    currentTurnIndex = nextAliveIndex(checked.players, currentTurnIndex);
  }
  const players = checked.players.map((player, index) =>
    index === currentTurnIndex ? { ...player, isHidden: false } : player,
  );
  const finalRoundCounter =
    checked.finalRoundCounter === null
      ? null
      : Math.max(0, checked.finalRoundCounter - 1);
  return checkMatchEndConditions({
    ...checked,
    players,
    currentTurnIndex,
    finalRoundCounter,
    rhoBlockedPlayerId,
    peekedCards: null,
    revealedHands: null,
    turnTimer: 30,
    logs,
  });
}

export function drawCardForPlayer(state: GameState, playerId: string): GameState {
  if (state.status !== 'PLAYING') return state;
  const playerIndex = state.players.findIndex((player) => player.id === playerId);
  if (playerIndex !== state.currentTurnIndex) return state;
  const player = state.players[playerIndex];
  if (player.status !== 'ALIVE') return state;

  let readyState = state;
  if (readyState.drawDeck.length === 0 && readyState.discardPile.length > 0) {
    readyState = {
      ...readyState,
      drawDeck: shuffleArray(readyState.discardPile),
      discardPile: [],
      logs: [...readyState.logs, 'The draw deck was depleted and the discard pile was shuffled.'],
    };
  }
  const drawnCard = readyState.drawDeck[0];
  if (!drawnCard) {
    return advanceTurn({
      ...readyState,
      logs: [...readyState.logs, `${player.name} had no card to draw.`],
    });
  }

  const drawDeck = readyState.drawDeck.slice(1);
  if (drawnCard.type === 'KILLER') {
    if (player.isHidden) {
      return advanceTurn({
        ...readyState,
        drawDeck,
        discardPile: [...readyState.discardPile, drawnCard],
        players: readyState.players.map((current) =>
          current.id === playerId ? { ...current, isHidden: false } : current,
        ),
        logs: [...readyState.logs, `${player.name} hid from the Killer. The Killer retreats.`],
      });
    }
    return advanceTurn({
      ...readyState,
      drawDeck,
      discardPile: [...readyState.discardPile, ...player.hand, drawnCard],
      players: readyState.players.map((current) =>
        current.id === playerId
          ? { ...current, status: 'ELIMINATED' as const, hand: [], trapsCount: 0 }
          : current,
      ),
      logs: [...readyState.logs, `${player.name} drew the Killer and was eliminated.`],
    });
  }

  return advanceTurn({
    ...readyState,
    drawDeck,
    players: readyState.players.map((current) =>
      current.id === playerId
        ? { ...current, hand: [...current.hand, drawnCard] }
        : current,
    ),
    logs: [...readyState.logs, `${player.name} drew a card.`],
  });
}

export function playSingleCard(
  state: GameState,
  playerId: string,
  cardId: string,
  targetPlayerId?: string,
  targetCardId?: string,
): GameState {
  if (state.status !== 'PLAYING' || state.players[state.currentTurnIndex]?.id !== playerId) return state;
  const player = state.players.find((current) => current.id === playerId);
  const card = player?.hand.find((current) => current.id === cardId);
  if (!player || player.status !== 'ALIVE' || !card || card.type === 'KILLER' || card.type === 'KEY_A' || card.type === 'KEY_B' || card.type === 'SKELETON_KEY') return state;
  if (state.rhoBlockedPlayerId === playerId) return state;

  const target = targetPlayerId
    ? state.players.find((current) => current.id === targetPlayerId)
    : undefined;
  const otherTargetRequired = ['TRAP', 'FLOODLIGHT', 'SEARCH_THE_DEAD'].includes(card.type);
  if (otherTargetRequired && (!target || target.id === playerId || target.status === 'ELIMINATED')) return state;
  if (card.type === 'TRAP' && target?.status !== 'ALIVE') return state;
  if (card.type === 'HEAL' && targetPlayerId && !target) return state;
  if (card.type === 'SALVAGE' && targetCardId && !state.discardPile.some((item) => item.id === targetCardId)) return state;

  let players = state.players.map((current) =>
    current.id === playerId
      ? { ...current, hand: current.hand.filter((held) => held.id !== cardId) }
      : current,
  );
  let discardPile = [...state.discardPile, card];
  let objectivesCompleted = state.objectivesCompleted;
  let finalRoundCounter = state.finalRoundCounter;
  let rhoBlockedPlayerId = state.rhoBlockedPlayerId;
  let peekedCards: GameState['peekedCards'] = null;
  let revealedHands: GameState['revealedHands'] = null;
  const logs = [...state.logs];

  switch (card.type) {
    case 'HIDE':
      players = players.map((current) =>
        current.id === playerId ? { ...current, isHidden: true } : current,
      );
      logs.push(`${player.name} is hiding.`);
      break;
    case 'OBJECTIVE':
      objectivesCompleted += 1;
      logs.push(`${player.name} completed an objective (${objectivesCompleted}/${state.maxObjectives}).`);
      if (objectivesCompleted >= state.maxObjectives && finalRoundCounter === null) {
        finalRoundCounter = players.filter((current) => current.status === 'ALIVE').length;
        logs.push('All objectives are complete. The final round has begun!');
      }
      break;
    case 'TRAP': {
      if (target?.isHidden) {
        logs.push(`${target.name} was hiding and avoided the trap.`);
        break;
      }
      const trapsCount = (target?.trapsCount ?? 0) + 1;
      if (target && trapsCount >= 3) {
        players = players.map((current) =>
          current.id === target.id
            ? { ...current, trapsCount, status: 'ELIMINATED' as const, hand: [] }
            : current,
        );
        discardPile = [...discardPile, ...target.hand];
        logs.push(`${target.name} was eliminated by three traps.`);
      } else if (target) {
        players = players.map((current) =>
          current.id === target.id ? { ...current, trapsCount } : current,
        );
        logs.push(`${player.name} trapped ${target.name} (${trapsCount}/3).`);
      }
      break;
    }
    case 'HEAL': {
      const healTarget = targetPlayerId ? target : player;
      if (healTarget && healTarget.trapsCount > 0) {
        players = players.map((current) =>
          current.id === healTarget.id
            ? { ...current, trapsCount: current.trapsCount - 1 }
            : current,
        );
        logs.push(`${player.name} removed a trap from ${healTarget.name}.`);
      } else {
        logs.push(`${player.name} used First Aid, but no trap could be removed.`);
      }
      break;
    }
    case 'YOU_GO_FIRST': {
      for (let offset = 1; offset < players.length; offset += 1) {
        const index = (state.currentTurnIndex - offset + players.length) % players.length;
        if (players[index].status === 'ALIVE') {
          rhoBlockedPlayerId = players[index].id;
          logs.push(`${players[index].name} will skip their next turn.`);
          break;
        }
      }
      break;
    }
    case 'FLASHLIGHT':
      peekedCards = { playerId, cards: state.drawDeck.slice(0, 3) };
      logs.push(`${player.name} peeked at the top ${peekedCards.cards.length} cards.`);
      break;
    case 'FLOODLIGHT':
      if (target) {
        if (target.isHidden) {
          logs.push(`${target.name} was hiding and avoided the Floodlight.`);
        } else {
          revealedHands = { targetPlayerId: target.id, cards: target.hand };
          logs.push(`${player.name} revealed ${target.name}’s hand.`);
        }
      }
      break;
    case 'SALVAGE': {
      const salvageIndex = targetCardId
        ? state.discardPile.findIndex((item) => item.id === targetCardId)
        : state.discardPile.length - 1;
      if (salvageIndex >= 0) {
        const [salvaged] = discardPile.splice(salvageIndex, 1);
        players = players.map((current) =>
          current.id === playerId
            ? { ...current, hand: [...current.hand, salvaged] }
            : current,
        );
        logs.push(`${player.name} salvaged ${salvaged.name}.`);
      } else {
        logs.push(`${player.name} used Salvage, but the discard pile was empty.`);
      }
      break;
    }
    case 'SEARCH_THE_DEAD': {
      if (target?.isHidden) {
        logs.push(`${target.name} was hiding and avoided the search.`);
      } else if (target && target.hand.length > 0) {
        const stolenIndex = Math.floor(Math.random() * target.hand.length);
        const [stolen] = target.hand.slice(stolenIndex, stolenIndex + 1);
        players = players.map((current) => {
          if (current.id === target.id) {
            return { ...current, hand: current.hand.filter((_, index) => index !== stolenIndex) };
          }
          if (current.id === playerId) return { ...current, hand: [...current.hand, stolen] };
          return current;
        });
        logs.push(`${player.name} stole a card from ${target.name}.`);
      } else {
        logs.push(`${player.name} found no cards to steal.`);
      }
      break;
    }
    default:
      return state;
  }

  return checkMatchEndConditions({
    ...state,
    players,
    discardPile,
    objectivesCompleted,
    finalRoundCounter,
    rhoBlockedPlayerId,
    peekedCards,
    revealedHands,
    logs,
  });
}

export function playKeyPairEscape(
  state: GameState,
  playerId: string,
  cardId1: string,
  cardId2: string,
): GameState {
  if (state.status !== 'PLAYING' || state.players[state.currentTurnIndex]?.id !== playerId || cardId1 === cardId2) return state;
  const player = state.players.find((current) => current.id === playerId);
  const card1 = player?.hand.find((card) => card.id === cardId1);
  const card2 = player?.hand.find((card) => card.id === cardId2);
  if (!player || player.status !== 'ALIVE' || !card1 || !card2) return state;
  const keyPair =
    (card1.type === 'KEY_A' && card2.type === 'KEY_B') ||
    (card1.type === 'KEY_B' && card2.type === 'KEY_A');
  const skeletonPair = card1.type === 'SKELETON_KEY' && card2.type === 'SKELETON_KEY';
  if (!keyPair && !skeletonPair) return state;

  const escapedState = recycleEscapedPlayerHand(
    {
      ...state,
      players: state.players.map((current) =>
        current.id === playerId
          ? { ...current, status: 'ESCAPED' as const, hand: current.hand.filter((card) => card.id !== cardId1 && card.id !== cardId2) }
          : current,
      ),
      discardPile: [...state.discardPile, card1, card2],
      logs: [
        ...state.logs,
        `${player.name} escaped with a ${skeletonPair ? 'Skeleton Key pair' : 'key pair'}!`,
      ],
    },
    { ...player, hand: player.hand.filter((card) => card.id !== cardId1 && card.id !== cardId2) },
  );
  return advanceTurn(escapedState);
}
