import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onChildAdded,
  onValue,
  push,
  ref,
  remove,
  set,
} from 'firebase/database';
import type { GameAction, GameState, Player, PublicGameState } from '../types/game';
import {
  advanceTurn,
  createInitialGameState,
  drawCardForPlayer,
  playKeyPairEscape,
  playSingleCard,
  toPublicState,
} from '../engine/gameEngine';
import { rtdb } from '../lib/firebase';

export function parseSeatOrder(seatId: string): number {
  const match = seatId.match(/\d+/);
  return match ? Number.parseInt(match[0], 10) : Number.MAX_SAFE_INTEGER;
}

interface UseMultiplayerSyncResult {
  hostUid: string | null;
  seats: Player[];
  publicState: PublicGameState | null;
  ownHand: GameState['players'][number]['hand'];
  ownPeekedCards: GameState['drawDeck'];
  error: string | null;
  startGame: () => Promise<void>;
  advanceHostTurn: () => Promise<void>;
  dispatchAction: (action: Omit<GameAction, 'id' | 'timestamp'>) => Promise<void>;
}

function publishView(state: GameState) {
  const db = rtdb;
  if (!db) throw new Error('Firebase is not configured.');
  const writes: Promise<void>[] = [
    set(ref(db, `rooms/${state.roomId}/hostState`), state),
    set(ref(db, `rooms/${state.roomId}/publicState`), toPublicState(state)),
  ];
  for (const player of state.players) {
    writes.push(set(ref(db, `rooms/${state.roomId}/privateHands/${player.id}`), {
      hand: player.hand,
      peekedCards: state.peekedCards?.playerId === player.id ? state.peekedCards.cards : null,
    }));
  }
  return Promise.all(writes).then(() => undefined);
}

function advanceFromAction(state: GameState, action: GameAction): GameState {
  if (state.players[state.currentTurnIndex]?.id !== action.playerId) return state;
  switch (action.type) {
    case 'DRAW_CARD':
      return drawCardForPlayer(state, action.playerId);
    case 'END_TURN':
      return advanceTurn(state);
    case 'PLAY_CARD': {
      const payload = action.payload;
      if (payload?.cardId1 && payload.cardId2) {
        return playKeyPairEscape(state, action.playerId, payload.cardId1, payload.cardId2);
      }
      if (payload?.cardId) {
        return playSingleCard(
          state,
          action.playerId,
          payload.cardId,
          payload.targetPlayerId,
          payload.targetCardId,
        );
      }
      return state;
    }
    default:
      return state;
  }
}

export function useMultiplayerSync(
  roomId: string,
  playerId: string,
): UseMultiplayerSyncResult {
  const [hostUid, setHostUid] = useState<string | null>(null);
  const [hostStateReady, setHostStateReady] = useState(false);
  const [seats, setSeats] = useState<Player[]>([]);
  const [publicState, setPublicState] = useState<PublicGameState | null>(null);
  const [ownHand, setOwnHand] = useState<GameState['players'][number]['hand']>([]);
  const [ownPeekedCards, setOwnPeekedCards] = useState<GameState['drawDeck']>([]);
  const [error, setError] = useState<string | null>(null);
  const hostStateRef = useRef<GameState | null>(null);
  const processingRef = useRef<Promise<void>>(Promise.resolve());
  const processedActionsRef = useRef(new Set<string>());
  const processedQueueRef = useRef<string[]>([]);

  useEffect(() => {
    const db = rtdb;
    if (!db || !roomId || !playerId) {
      setHostUid(null);
      setSeats([]);
      setPublicState(null);
      setOwnHand([]);
      setOwnPeekedCards([]);
      setHostStateReady(false);
      hostStateRef.current = null;
      processedActionsRef.current.clear();
      processedQueueRef.current = [];
      setError(null);
      return;
    }
    setHostUid(null);
    setSeats([]);
    setPublicState(null);
    setOwnHand([]);
    setOwnPeekedCards([]);
    setHostStateReady(false);
    hostStateRef.current = null;
    processedActionsRef.current.clear();
    processedQueueRef.current = [];
    setError(null);
    const roomPath = `rooms/${roomId}`;
    const reportSyncError = (cause: Error) => {
      console.error('Multiplayer subscription failed:', cause);
      setError(cause.message);
    };
    const unsubscribers = [
      onValue(ref(db, `${roomPath}/hostUid`), (snapshot) => {
        setHostUid(snapshot.val() as string | null);
      }, reportSyncError),
      onValue(ref(db, `${roomPath}/seats`), (snapshot) => {
        const values = snapshot.val() as Record<string, Player> | null;
        const ordered = values ? Object.values(values).sort((a, b) => parseSeatOrder(a.seatId) - parseSeatOrder(b.seatId)) : [];
        setSeats(ordered);
      }, reportSyncError),
      onValue(ref(db, `${roomPath}/publicState`), (snapshot) => {
        setPublicState(snapshot.val() as PublicGameState | null);
      }, reportSyncError),
      onValue(ref(db, `${roomPath}/privateHands/${playerId}`), (snapshot) => {
        const value = snapshot.val() as {
          hand?: GameState['players'][number]['hand'];
          peekedCards?: GameState['drawDeck'] | null;
        } | null;
        setOwnHand(value?.hand ?? []);
        setOwnPeekedCards(value?.peekedCards ?? []);
      }, reportSyncError),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [roomId, playerId]);

  useEffect(() => {
    const db = rtdb;
    if (!db || !roomId || !playerId || hostUid !== playerId) return;
    return onValue(
      ref(db, `rooms/${roomId}/hostState`),
      (snapshot) => {
        hostStateRef.current = snapshot.val() as GameState | null;
        setHostStateReady(snapshot.exists());
      },
      (cause) => {
        console.error('Host state subscription failed:', cause);
        setError(cause.message);
      },
    );
  }, [roomId, playerId, hostUid]);

  useEffect(() => {
    const db = rtdb;
    if (!db || !roomId || !playerId || hostUid !== playerId || !hostStateReady) return;
    const roomPath = `rooms/${roomId}`;
    const actionRef = ref(db, `rooms/${roomId}/actions`);
    const unsubscribe = onChildAdded(actionRef, (snapshot) => {
      const actionId = snapshot.key;
      const action = snapshot.val() as GameAction | null;
      if (!actionId || !action || processedActionsRef.current.has(actionId)) return;

      processingRef.current = processingRef.current
        .then(async () => {
          if (processedActionsRef.current.has(actionId)) return;
          processedActionsRef.current.add(actionId);
          processedQueueRef.current.push(actionId);
          if (processedQueueRef.current.length > 500) {
            const oldestId = processedQueueRef.current.shift();
            if (oldestId) processedActionsRef.current.delete(oldestId);
          }
          const current = hostStateRef.current;
          if (!current) throw new Error('The host game state is not ready to process actions.');
          const next = advanceFromAction(current, action);
          if (next !== current) {
            hostStateRef.current = next;
            await publishView(next);
          }
          await remove(ref(db, `${roomPath}/actions/${actionId}`));
        })
        .catch((cause: unknown) => {
          const message = cause instanceof Error ? cause.message : 'Could not process a multiplayer action.';
          console.error('Multiplayer action failed:', cause);
          setError(message);
        });
    }, (cause) => {
      console.error('Multiplayer action subscription failed:', cause);
      setError(cause.message);
    });
    return unsubscribe;
  }, [roomId, playerId, hostUid, hostStateReady]);

  const startGame = useCallback(async () => {
    const db = rtdb;
    if (!db || !roomId || !playerId || hostUid !== playerId) {
      throw new Error('Only the room host can start the match.');
    }
    if (seats.length < 4 || seats.length > 8) {
      throw new Error('A match requires 4–8 seated players.');
    }
    const initialState = createInitialGameState(roomId, seats);
    hostStateRef.current = initialState;
    await publishView(initialState);
  }, [roomId, playerId, hostUid, seats]);

  const advanceHostTurn = useCallback(async () => {
    const db = rtdb;
    if (!db || !roomId || hostUid !== playerId) {
      throw new Error('Only the room host can advance the turn timer.');
    }
    const current = hostStateRef.current;
    if (!current) throw new Error('The host game state is not ready.');
    const next = advanceTurn(current);
    hostStateRef.current = next;
    await publishView(next);
  }, [roomId, playerId, hostUid]);

  const dispatchAction = useCallback(
    async (action: Omit<GameAction, 'id' | 'timestamp'>) => {
      const db = rtdb;
      if (!db || !roomId) throw new Error('Online rooms are unavailable.');
      const newActionRef = push(ref(db, `rooms/${roomId}/actions`));
      if (!newActionRef.key) throw new Error('Could not create an action record.');
      await set(newActionRef, {
        ...action,
        id: newActionRef.key,
        timestamp: Date.now(),
      });
    },
    [roomId],
  );

  return { hostUid, seats, publicState, ownHand, ownPeekedCards, error, startGame, advanceHostTurn, dispatchAction };
}
