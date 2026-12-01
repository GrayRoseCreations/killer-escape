import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onChildAdded,
  onValue,
  push,
  ref,
  remove,
  set,
} from 'firebase/database';
import type {
  Card,
  GameAction,
  GameActionDraft,
  GameState,
  PendingChoice,
  Player,
  PublicGameState,
} from '../types/game';
import {
  applyGameAction,
  createInitialGameState,
  processTurnTimeout,
  toPublicState,
} from '../engine/gameEngine';
import { rtdb } from '../lib/firebase';

export function parseSeatOrder(seatId: string): number {
  const seatNumber = seatId.match(/\d+/)?.[0];
  return seatNumber ? Number.parseInt(seatNumber, 10) : Number.MAX_SAFE_INTEGER;
}

interface UseMultiplayerSyncResult {
  hostUid: string | null;
  seats: Player[];
  publicState: PublicGameState | null;
  ownHand: GameState['players'][number]['hand'];
  ownPrivateView: Card[];
  ownPendingChoice: PendingChoice | null;
  error: string | null;
  startGame: () => Promise<void>;
  advanceHostTurn: () => Promise<void>;
  dispatchAction: (action: GameActionDraft) => Promise<void>;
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
      view: state.privateViews[player.id] ?? [],
      pendingChoice: state.pendingChoice?.playerId === player.id ? state.pendingChoice : null,
    }));
  }
  return Promise.all(writes).then(() => undefined);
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
  const [ownPrivateView, setOwnPrivateView] = useState<Card[]>([]);
  const [ownPendingChoice, setOwnPendingChoice] = useState<PendingChoice | null>(null);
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
      setOwnPrivateView([]);
      setOwnPendingChoice(null);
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
    setOwnPrivateView([]);
    setOwnPendingChoice(null);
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
          view?: Card[];
          pendingChoice?: PendingChoice | null;
        } | null;
        setOwnHand(value?.hand ?? []);
        setOwnPrivateView(value?.view ?? []);
        setOwnPendingChoice(value?.pendingChoice ?? null);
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
          const next = applyGameAction(current, action);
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
      throw new Error('A match requires 4-8 seated players.');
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
    const next = processTurnTimeout(current);
    if (next === current) return;
    hostStateRef.current = next;
    await publishView(next);
  }, [roomId, playerId, hostUid]);

  const dispatchAction = useCallback(
    async (action: GameActionDraft) => {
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

  return {
    hostUid,
    seats,
    publicState,
    ownHand,
    ownPrivateView,
    ownPendingChoice,
    error,
    startGame,
    advanceHostTurn,
    dispatchAction,
  };
}
