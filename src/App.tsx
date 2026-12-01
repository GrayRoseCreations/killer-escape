import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock3,
  Crown,
  Eye,
  Flame,
  LogIn,
  Plus,
  RotateCcw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { BASE_CARD_DEFINITIONS } from './data/cardsAndBots';
import { applyBotDecision } from './engine/botAI';
import {
  applyGameAction,
  createInitialGameState,
  processTurnTimeout,
  toPublicState,
} from './engine/gameEngine';
import { FeedbackFooter } from './components/FeedbackFooter';
import { useMultiplayerSync } from './hooks/useMultiplayerSync';
import { firebaseConfigured } from './lib/firebase';
import { createRoom, joinRoom } from './lib/rooms';
import type {
  Card,
  GameActionDraft,
  GameState,
  Player,
  PublicGameState,
} from './types/game';

type Page = 'STUDIO' | 'LOBBY' | 'GAME';
type Modal = 'RULES' | 'ROSTER' | 'INSPECT' | null;
type GameMode = 'LOCAL' | 'ONLINE';

const hazardCards: Card[] = [
  {
    id: 'preview_trap',
    type: 'HAZARD_TRAP',
    name: 'Trap',
    category: 'HAZARD',
    description: 'Force the drawing player to discard one random card.',
  },
  {
    id: 'preview_killer',
    type: 'KILLER',
    name: 'Killer',
    category: 'HAZARD',
    description: 'Eliminates a survivor unless blocked by a Random Heavy Object.',
  },
];

function createPlayer(id: string, name: string, seatId: string, isBot: boolean): Player {
  return {
    id,
    name,
    avatar: '',
    isBot,
    hand: [],
    corpsePile: [],
    status: 'ALIVE',
    seatId,
    isHidden: false,
  };
}

function regularPolygonPoints(playerCount: number): string {
  return Array.from({ length: playerCount }, (_, index) => {
    const angle = (index / playerCount) * Math.PI * 2 - Math.PI / 2;
    return `${50 + 39 * Math.cos(angle)},${50 + 39 * Math.sin(angle)}`;
  }).join(' ');
}

function CardFace({ card, large = false }: { card: Card; large?: boolean }) {
  return (
    <div
      className={`flex ${large ? 'w-64 h-[23rem]' : 'w-32 h-[18rem]'} flex-col rounded-xl border border-slate-600 bg-slate-900 p-3 text-left shadow-lg`}
    >
      <strong className="mb-2 min-h-10 text-center text-[clamp(0.65rem,1vw,0.875rem)] leading-tight text-white">
        {card.name}
      </strong>
      <div
        aria-label="Blank card artwork area"
        className="aspect-square w-full border border-slate-700 bg-slate-950/70"
      />
      <p className="mt-2 flex-1 text-[clamp(0.55rem,0.85vw,0.75rem)] leading-relaxed text-slate-300">{card.description}</p>
      <span className="mt-2 text-center text-[10px] uppercase tracking-wider text-rose-300">
        {card.category.replace('_', ' ')}
      </span>
    </div>
  );
}

function App() {
  const [page, setPage] = useState<Page>('STUDIO');
  const [modal, setModal] = useState<Modal>(null);
  const [mode, setMode] = useState<GameMode>('ONLINE');
  const [name, setName] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [roomId, setRoomId] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [localState, setLocalState] = useState<GameState | null>(null);
  const [botPlayerCount, setBotPlayerCount] = useState(4);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [targetPlayerId, setTargetPlayerId] = useState('');
  const [inspectedCard, setInspectedCard] = useState<Card | null>(null);
  const [buriedCardIds, setBuriedCardIds] = useState<string[]>([]);
  const [topCardIds, setTopCardIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [turnSeconds, setTurnSeconds] = useState(30);
  const lastTimedTurn = useRef('');

  const multiplayer = useMultiplayerSync(mode === 'ONLINE' ? roomId : '', playerId);
  const gameState: PublicGameState | null = localState
    ? toPublicState(localState)
    : multiplayer.publicState;
  const currentPlayer = gameState?.players[gameState.currentTurnIndex];
  const isHost = mode === 'ONLINE' && multiplayer.hostUid === playerId;
  const isMyTurn = Boolean(
    currentPlayer && currentPlayer.id === playerId && currentPlayer.status === 'ALIVE',
  );
  const activePlayer = localState?.players.find((player) => player.id === playerId);
  const ownHand = localState ? activePlayer?.hand ?? [] : multiplayer.ownHand;
  const pendingChoice = localState?.pendingChoice ?? multiplayer.ownPendingChoice;
  const privateView = localState
    ? localState.privateViews[playerId] ?? []
    : multiplayer.ownPrivateView;
  const canAct = isMyTurn && !pendingChoice && gameState?.status === 'PLAYING';
  const feedbackPage = page === 'GAME' ? 'GAME' : page === 'LOBBY' ? 'LOBBY' : 'STUDIO';

  useEffect(() => {
    if (!gameState || page !== 'GAME') return;
    const turnId = `${roomId}:${gameState.currentTurnIndex}:${currentPlayer?.id ?? ''}`;
    if (turnId !== lastTimedTurn.current) {
      lastTimedTurn.current = turnId;
      setTurnSeconds(gameState.turnTimer || 30);
    }
  }, [page, roomId, gameState?.currentTurnIndex, gameState?.turnTimer, currentPlayer?.id]);

  useEffect(() => {
    if (page !== 'GAME' || gameState?.status !== 'PLAYING') return;
    const timeout = window.setTimeout(() => {
      if (turnSeconds <= 1) {
        if (mode === 'LOCAL') {
          setTurnSeconds(30);
          setLocalState((state) => (state ? processTurnTimeout(state) : state));
        } else if (isHost) {
          setTurnSeconds(30);
          void multiplayer.advanceHostTurn().catch((cause: unknown) => {
            setError(cause instanceof Error ? cause.message : 'Could not advance the turn.');
          });
        }
      } else {
        setTurnSeconds((seconds) => seconds - 1);
      }
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [
    page,
    gameState?.status,
    gameState?.currentTurnIndex,
    turnSeconds,
    mode,
    isHost,
    multiplayer.advanceHostTurn,
  ]);

  useEffect(() => {
    if (
      page !== 'GAME' ||
      mode !== 'LOCAL' ||
      !localState ||
      localState.status !== 'PLAYING'
    ) return;
    const actingPlayer = localState.pendingChoice
      ? localState.players.find((player) => player.id === localState.pendingChoice?.playerId)
      : localState.players[localState.currentTurnIndex];
    if (!actingPlayer?.isBot || actingPlayer.status !== 'ALIVE') return;
    const timeout = window.setTimeout(() => {
      setLocalState((state) => (state ? applyBotDecision(state) : state));
    }, 550);
    return () => window.clearTimeout(timeout);
  }, [
    page,
    mode,
    localState?.status,
    localState?.currentTurnIndex,
    localState?.pendingChoice,
  ]);

  useEffect(() => {
    if (page === 'GAME' && multiplayer.error) setError(multiplayer.error);
  }, [page, multiplayer.error]);

  function resetGameSelection() {
    setSelectedCardIds([]);
    setTargetPlayerId('');
    setBuriedCardIds([]);
    setTopCardIds([]);
    setError('');
  }

  function startLocalGame() {
    const normalizedName = name.trim().slice(0, 24);
    if (!normalizedName) {
      setError('Enter your survivor name first.');
      return;
    }
    const humanId = crypto.randomUUID();
    const players = [
      createPlayer(humanId, normalizedName, 'seat_1', false),
      ...Array.from({ length: botPlayerCount - 1 }, (_, index) =>
        createPlayer(crypto.randomUUID(), `Bot ${index + 1}`, `seat_${index + 2}`, true),
      ),
    ];
    setMode('LOCAL');
    setRoomId('LOCAL TABLE');
    setPlayerId(humanId);
    setLocalState(createInitialGameState('LOCAL TABLE', players));
    resetGameSelection();
    setPage('GAME');
  }

  async function handleCreateRoom() {
    setError('');
    setBusy(true);
    try {
      const created = await createRoom(name);
      setMode('ONLINE');
      setLocalState(null);
      setRoomId(created.roomId);
      setPlayerId(created.playerId);
      resetGameSelection();
      setPage('LOBBY');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the room.');
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinRoom() {
    setError('');
    setBusy(true);
    try {
      const joined = await joinRoom(roomInput, name);
      setMode('ONLINE');
      setLocalState(null);
      setRoomId(joined.roomId);
      setPlayerId(joined.playerId);
      resetGameSelection();
      setPage('LOBBY');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not join the room.');
    } finally {
      setBusy(false);
    }
  }

  async function startOnlineGame() {
    setError('');
    setBusy(true);
    try {
      await multiplayer.startGame();
      setPage('GAME');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the match.');
    } finally {
      setBusy(false);
    }
  }

  async function sendAction(action: GameActionDraft) {
    setError('');
    resetGameSelection();
    if (mode === 'LOCAL') {
      setLocalState((state) => (state ? applyGameAction(state, action) : state));
      return;
    }
    try {
      await multiplayer.dispatchAction(action);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send the game action.');
    }
  }

  function toggleCardSelection(card: Card) {
    setSelectedCardIds((selected) => {
      if (selected.includes(card.id)) return selected.filter((id) => id !== card.id);
      if (card.category === 'OBJECTIVE_SOLO') {
        return selected.length >= 2 ? [card.id] : [...selected, card.id];
      }
      return [card.id];
    });
  }

  function playSelectedCards() {
    if (selectedCardIds.length === 0) return;
    const selected = ownHand.filter((card) => selectedCardIds.includes(card.id));
    if (selected.length === 2) {
      const cardA = selected[0];
      const cardB = selected[1];
      if (!cardA || !cardB) {
        setError('Select the matching top and base of the same Skeleton Key.');
        return;
      }
      if (
        !cardA.keyPairId ||
        cardA.keyPairId !== cardB.keyPairId ||
        cardA.keyHalf === cardB.keyHalf
      ) {
        setError('Select the matching top and base of the same Skeleton Key.');
        return;
      }
      void sendAction({
        playerId,
        type: 'PLAY_KEY_PAIR',
        payload: { cardIdA: cardA.id, cardIdB: cardB.id },
      });
      return;
    }
    const card = selected[0];
    if (!card) {
      setError('Select a card to play.');
      return;
    }
    if (card.type === 'RHO') {
      setError('Random Heavy Object is a passive defense and cannot be played.');
      return;
    }
    if ((card.type === 'STEAL' || card.type === 'YOU_GO_FIRST') && !targetPlayerId) {
      setError('Choose an eligible survivor to target.');
      return;
    }
    void sendAction({
      playerId,
      type: 'PLAY_CARD',
      payload: {
        cardId: card.id,
        targetPlayerId: targetPlayerId || undefined,
      },
    });
  }

  function resolveChoice(payload: NonNullable<GameActionDraft['payload']>) {
    void sendAction({ playerId, type: 'RESOLVE_CHOICE', payload });
  }

  const renderPlayerSeat = (
    player: PublicGameState['players'][number],
    index: number,
    total: number,
  ) => {
    const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
    const left = 50 + 39 * Math.cos(angle);
    const top = 50 + 39 * Math.sin(angle);
    const isCurrent = gameState?.currentTurnIndex === index && player.status === 'ALIVE';
    return (
      <div
        key={player.id}
        className={`absolute z-10 w-32 -translate-x-1/2 -translate-y-1/2 rounded-xl border p-2 text-center shadow-xl sm:w-40 sm:p-3 ${isCurrent ? 'border-rose-400 bg-rose-950/90 ring-2 ring-rose-500/40' : 'border-slate-700 bg-slate-950/90'} ${player.status !== 'ALIVE' ? 'opacity-75' : ''}`}
        style={{ left: `${left}%`, top: `${top}%` }}
      >
        <div className="flex items-center justify-center gap-1">
          <strong className="max-w-28 truncate text-xs sm:text-sm">{player.name}</strong>
          {player.id === multiplayer.hostUid && mode === 'ONLINE' && (
            <Crown size={13} className="shrink-0 text-amber-300" />
          )}
        </div>
        <p className="mt-1 text-[10px] uppercase text-slate-400">{player.status}</p>
        <p className="mt-1 text-[10px] text-slate-400">
          {player.handCount} cards / {player.corpseCount} corpse
        </p>
        {player.isHidden && <p className="text-[10px] text-cyan-300">Hidden</p>}
      </div>
    );
  };

  const renderPendingChoice = () => {
    if (!pendingChoice || !isMyTurn) return null;
    const options = pendingChoice.kind === 'SALVAGE'
      ? pendingChoice.options ?? []
      : pendingChoice.revealedCards ?? [];
    return (
      <section className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4">
        <h3 className="font-bold text-amber-200">Resolve {pendingChoice.sourceCardType}</h3>
        {(pendingChoice.kind === 'EXPLORE' || pendingChoice.kind === 'SALVAGE') && (
          <div className="mt-3 flex flex-wrap gap-3">
            {options.map((card) => (
              <div key={card.id} className="flex flex-col gap-2">
                <button onClick={() => setInspectedCard(card)} aria-label={`Inspect ${card.name}`}>
                  <CardFace card={card} />
                </button>
                <button
                  onClick={() =>
                    resolveChoice({
                      choice: pendingChoice.kind === 'EXPLORE' ? 'KEEP' : 'TAKE_SALVAGE',
                      selectedCardId: card.id,
                    })
                  }
                  className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold"
                >
                  Keep {card.name}
                </button>
              </div>
            ))}
          </div>
        )}
        {pendingChoice.kind === 'SEARCH_DEAD' && (
          <div className="mt-3 grid gap-3">
            {(pendingChoice.corpsePiles ?? []).map((pile) => {
              const target = gameState?.players.find((player) => player.id === pile.targetPlayerId);
              return (
                <div key={pile.targetPlayerId} className="rounded-xl border border-slate-700 p-3">
                  <p className="mb-2 text-sm font-semibold">{target?.name ?? 'Eliminated player'}'s corpse pile</p>
                  {pile.cards.map((card) => (
                    <button
                      key={card.id}
                      onClick={() =>
                        resolveChoice({
                          choice: 'TAKE_CORPSE',
                          targetPlayerId: pile.targetPlayerId,
                          selectedCardId: card.id,
                        })
                      }
                      className="mr-2 mb-2 rounded-lg bg-slate-800 px-3 py-2 text-xs hover:bg-slate-700"
                    >
                      Take {card.name}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
        {(pendingChoice.kind === 'FLASHLIGHT' || pendingChoice.kind === 'FLOODLIGHT') && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => resolveChoice({ choice: 'VIEW_DISCARD' })}
              className="rounded-lg bg-slate-800 px-3 py-2 text-sm"
            >
              Inspect top five discards
            </button>
            <button
              onClick={() => resolveChoice({ choice: 'VIEW_DECK' })}
              className="rounded-lg bg-slate-800 px-3 py-2 text-sm"
            >
              {pendingChoice.kind === 'FLASHLIGHT' ? 'Peek at top three cards' : 'View top four cards'}
            </button>
            {gameState?.players
              .filter((player) => player.status === 'ELIMINATED' && player.corpseCount > 0)
              .map((player) => (
                <button
                  key={player.id}
                  onClick={() =>
                    resolveChoice({ choice: 'VIEW_CORPSE', targetPlayerId: player.id })
                  }
                  className="rounded-lg bg-slate-800 px-3 py-2 text-sm"
                >
                  Inspect {player.name}'s corpse pile ({player.corpseCount})
                </button>
              ))}
          </div>
        )}
        {pendingChoice.kind === 'FLOODLIGHT_REORDER' && (
          <div className="mt-3">
            <p className="mb-3 text-sm text-slate-300">
              Select cards to bury; the others return to the top in the shown order.
            </p>
            <div className="flex flex-wrap gap-3">
              {(pendingChoice.revealedCards ?? []).map((card) => (
                <div key={card.id} className="flex flex-col gap-2">
                  <button onClick={() => setInspectedCard(card)}>
                    <CardFace card={card} />
                  </button>
                  <button
                    onClick={() =>
                      setBuriedCardIds((ids) =>
                        ids.includes(card.id)
                          ? ids.filter((id) => id !== card.id)
                          : [...ids, card.id],
                      )
                    }
                    className={`rounded-lg px-3 py-2 text-xs font-bold ${buriedCardIds.includes(card.id) ? 'bg-rose-800' : 'bg-slate-700'}`}
                  >
                    {buriedCardIds.includes(card.id) ? 'Bury' : 'Keep on top'}
                  </button>
                  {!buriedCardIds.includes(card.id) && (
                    <div className="flex gap-1">
                      <button
                        onClick={() =>
                          setTopCardIds((ids) => {
                            const ordered = ids.length
                              ? [...ids]
                              : (pendingChoice.revealedCards ?? [])
                                  .filter((item) => !buriedCardIds.includes(item.id))
                                  .map((item) => item.id);
                            const currentIndex = ordered.indexOf(card.id);
                            if (currentIndex > 0) {
                              const previous = ordered[currentIndex - 1];
                              const current = ordered[currentIndex];
                              if (previous && current) {
                                ordered[currentIndex - 1] = current;
                                ordered[currentIndex] = previous;
                              }
                            }
                            return ordered;
                          })
                        }
                        className="rounded bg-slate-800 px-2 py-1 text-xs"
                      >
                        Up
                      </button>
                      <button
                        onClick={() =>
                          setTopCardIds((ids) => {
                            const ordered = ids.length
                              ? [...ids]
                              : (pendingChoice.revealedCards ?? [])
                                  .filter((item) => !buriedCardIds.includes(item.id))
                                  .map((item) => item.id);
                            const currentIndex = ordered.indexOf(card.id);
                            if (currentIndex >= 0 && currentIndex < ordered.length - 1) {
                              const current = ordered[currentIndex];
                              const following = ordered[currentIndex + 1];
                              if (current && following) {
                                ordered[currentIndex] = following;
                                ordered[currentIndex + 1] = current;
                              }
                            }
                            return ordered;
                          })
                        }
                        className="rounded bg-slate-800 px-2 py-1 text-xs"
                      >
                        Down
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <button
              onClick={() =>
                resolveChoice({
                  buryCardIds: buriedCardIds,
                  topCardIds: topCardIds.length
                    ? topCardIds
                    : (pendingChoice.revealedCards ?? [])
                        .filter((card) => !buriedCardIds.includes(card.id))
                        .map((card) => card.id),
                })
              }
              className="mt-4 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold"
            >
              Set draw deck order
            </button>
          </div>
        )}
      </section>
    );
  };

  const pageContent = (
    <>
      {page === 'STUDIO' && (
        <section className="mx-auto flex min-h-[72vh] max-w-5xl flex-col justify-center">
          <div className="mb-8 inline-flex w-fit items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold tracking-[0.2em] text-rose-300">
            <Sparkles size={14} /> GRAYROSE CREATIONS - V5.7
          </div>
          <h1 className="max-w-3xl text-5xl font-black leading-[1.05] tracking-tight sm:text-7xl">
            Killer <span className="text-rose-500">Escape</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">
            Outsmart the Slasher. Outlive your friends. Build your escape before the Killer finds you.
          </p>
          <label className="mt-8 block max-w-xl text-sm font-semibold text-slate-300">
            Your survivor name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={24}
              placeholder="Enter your name"
              className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-white placeholder:text-slate-500"
            />
          </label>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <div className="flex items-start gap-3">
                <Users className="mt-1 text-rose-300" size={20} />
                <div>
                  <h2 className="font-bold">Play with bots</h2>
                  <p className="mt-1 text-sm text-slate-400">One human and 3-7 AI survivors.</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2" aria-label="Total player count">
                {[4, 5, 6, 7, 8].map((count) => (
                  <button
                    key={count}
                    aria-pressed={botPlayerCount === count}
                    onClick={() => setBotPlayerCount(count)}
                    className={`rounded-lg px-4 py-2 text-sm font-bold ${botPlayerCount === count ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'}`}
                  >
                    {count} players
                  </button>
                ))}
              </div>
              <button
                onClick={startLocalGame}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 font-bold hover:bg-rose-500"
              >
                <Flame size={17} /> Start bot match
              </button>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <div className="flex items-start gap-3">
                <Users className="mt-1 text-cyan-300" size={20} />
                <div>
                  <h2 className="font-bold">Online room</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {firebaseConfigured
                      ? 'Create a room or join with a code. Four to eight players are required.'
                      : 'Configure Firebase to enable online rooms. Bot matches work offline.'}
                  </p>
                </div>
              </div>
              <button
                disabled={!firebaseConfigured || busy}
                onClick={() => void handleCreateRoom()}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 font-bold hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus size={16} /> Create room
              </button>
              <div className="mt-2 flex gap-2">
                <input
                  value={roomInput}
                  onChange={(event) => setRoomInput(event.target.value)}
                  placeholder="Room code"
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
                <button
                  disabled={!firebaseConfigured || busy}
                  onClick={() => void handleJoinRoom()}
                  aria-label="Join room"
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 text-slate-200 disabled:opacity-40"
                >
                  <LogIn size={17} />
                </button>
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => setModal('RULES')} className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800">
              Show Game Rules
            </button>
            <button onClick={() => setModal('ROSTER')} className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800">
              Show All Cards
            </button>
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
        </section>
      )}

      {page === 'LOBBY' && (
        <section className="mx-auto max-w-3xl">
          <button onClick={() => setPage('STUDIO')} className="mb-8 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
            <ArrowLeft size={16} /> Back to studio
          </button>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold tracking-[0.2em] text-rose-300">ONLINE LOBBY</p>
                <h1 className="mt-2 text-3xl font-black">Room seating</h1>
              </div>
              <div className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-right">
                <p className="text-xs text-slate-500">ROOM CODE</p>
                <p className="font-mono text-lg font-bold tracking-widest">{roomId}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setModal('RULES')} className="rounded-lg border border-slate-700 px-3 py-2 text-sm">Show Game Rules</button>
              <button onClick={() => setModal('ROSTER')} className="rounded-lg border border-slate-700 px-3 py-2 text-sm">Show All Cards</button>
            </div>
            <p className="mt-4 text-sm text-slate-400">Share the room code with 3-7 friends.</p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              {multiplayer.seats.map((player) => (
                <div key={player.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                  <p className="font-semibold">{player.name}</p>
                  <p className="mt-2 text-xs text-slate-400">{player.status}</p>
                </div>
              ))}
              {multiplayer.seats.length < 4 && (
                <div className="flex min-h-14 items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-600">
                  Waiting for {4 - multiplayer.seats.length} more players
                </div>
              )}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 text-sm text-slate-400">
                <Users size={16} /> {multiplayer.seats.length} / 8 seated
              </p>
              {multiplayer.publicState ? (
                <button onClick={() => setPage('GAME')} className="rounded-xl bg-rose-600 px-5 py-3 font-bold">
                  Resume match
                </button>
              ) : multiplayer.hostUid === playerId ? (
                <button
                  disabled={busy || multiplayer.seats.length < 4}
                  onClick={() => void startOnlineGame()}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 font-bold disabled:opacity-40"
                >
                  <Flame size={17} /> Start match
                </button>
              ) : null}
            </div>
            {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
          </div>
        </section>
      )}

      {page === 'GAME' && gameState && (
        <section className="space-y-5">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-rose-300">KILLER ESCAPE - V5.7</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">{roomId}</h1>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2">
              <Clock3 size={17} className={turnSeconds <= 8 ? 'text-rose-400' : 'text-amber-300'} />
              <span className="font-mono text-xl font-bold">
                {String(Math.floor(turnSeconds / 60)).padStart(2, '0')}:{String(turnSeconds % 60).padStart(2, '0')}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-400">
              <Users size={16} /> {gameState.players.filter((player) => player.status === 'ALIVE').length} alive
            </div>
            <div className="flex gap-2">
              <button onClick={() => setModal('RULES')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">Rules</button>
              <button onClick={() => setModal('ROSTER')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">Cards</button>
            </div>
          </header>

          <div className="relative mx-auto aspect-square w-full max-w-5xl">
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-label={`${gameState.players.length}-sided game table`}>
              <polygon points={regularPolygonPoints(gameState.players.length)} className="fill-emerald-950/80 stroke-emerald-700" strokeWidth="1.5" />
              <polygon points={regularPolygonPoints(gameState.players.length)} className="fill-transparent stroke-emerald-900" strokeWidth="0.5" transform="translate(50 50) scale(0.82) translate(-50 -50)" />
            </svg>
            {gameState.players.map((player, index) =>
              renderPlayerSeat(player, index, gameState.players.length),
            )}
            <div className="absolute left-1/2 top-1/2 z-20 w-56 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-emerald-700 bg-slate-950/95 p-3 text-center shadow-2xl sm:w-72 sm:p-4">
              <h2 className="mb-3 text-xs font-black uppercase tracking-widest text-emerald-200">Center Hub</h2>
              <div className="mb-3 grid grid-cols-3 gap-1">
                {([
                  ['TRAP', 'Build a Trap'],
                  ['RADIO', 'Repair Radio'],
                  ['CAR', 'Repair Car'],
                ] as const).map(([key, title]) => (
                  <div key={key} className="mx-auto flex h-16 w-16 flex-col items-center justify-center text-[9px] font-bold text-white sm:h-20 sm:w-20 sm:text-[10px]" style={{ clipPath: 'polygon(25% 4%,75% 4%,100% 50%,75% 96%,25% 96%,0 50%)', background: 'linear-gradient(145deg,#334155,#0f172a)' }}>
                    <span>{title}</span>
                    <span className="mt-1 text-sm text-amber-300">{gameState.objectiveProgress[key]}/6</span>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={!canAct}
                  onClick={() => void sendAction({ playerId, type: 'DRAW_CARD' })}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-3 text-xs font-bold disabled:opacity-50"
                >
                  Draw Deck <span className="block text-lg text-amber-300">{gameState.drawDeckCount}</span>
                </button>
                <div className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-3 text-xs font-bold">
                  Discard Pile <span className="block text-lg text-amber-300">{gameState.discardPile.length}</span>
                </div>
              </div>
              {gameState.finalRoundCounter !== null && (
                <p className="mt-2 text-[10px] text-rose-300">Final round: {gameState.finalRoundCounter} survivors</p>
              )}
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-[1fr_19rem]">
            <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-bold">Your hand ({ownHand.length})</h2>
                <span className="text-xs text-slate-400">
                  {isMyTurn ? 'Your turn' : currentPlayer ? `${currentPlayer.name}'s turn` : ''}
                </span>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {ownHand.map((card) => (
                  <div key={card.id} className="shrink-0">
                    <button onClick={() => { setInspectedCard(card); setModal('INSPECT'); }} aria-label={`Inspect ${card.name}`}>
                      <CardFace card={card} />
                    </button>
                    <button
                      onClick={() => toggleCardSelection(card)}
                      className={`mt-2 w-full rounded-lg px-2 py-2 text-xs font-bold ${selectedCardIds.includes(card.id) ? 'bg-rose-600' : 'bg-slate-800 hover:bg-slate-700'}`}
                    >
                      {selectedCardIds.includes(card.id) ? 'Selected' : 'Select'}
                    </button>
                  </div>
                ))}
                {ownHand.length === 0 && <p className="text-sm text-slate-500">Your hand is empty.</p>}
              </div>
              {canAct && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-4">
                  {selectedCardIds.length > 0 && (
                    <>
                      <select
                        value={targetPlayerId}
                        onChange={(event) => setTargetPlayerId(event.target.value)}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                      >
                        <option value="">Choose target (if needed)</option>
                        {gameState.players
                          .filter((player) => player.id !== playerId && player.status === 'ALIVE' && !player.isHidden)
                          .map((player) => (
                            <option key={player.id} value={player.id}>{player.name}</option>
                          ))}
                      </select>
                      <button onClick={playSelectedCards} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold">
                        {selectedCardIds.length === 2 ? 'Play key pair' : 'Play selected card'}
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => void sendAction({ playerId, type: 'END_TURN' })}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-bold"
                  >
                    End turn
                  </button>
                </div>
              )}
            </section>
            <aside className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <div>
                <h2 className="font-bold">Table status</h2>
                <p className="mt-2 text-sm text-slate-300">
                  {currentPlayer ? `${currentPlayer.name} has the turn.` : gameState.status}
                </p>
                {gameState.status === 'ENDED' && (
                  <p className="mt-2 font-bold text-emerald-300">
                    {gameState.winnerTeam === 'SURVIVORS' ? 'The survivors win!' : 'The Killer wins.'}
                  </p>
                )}
              </div>
              {privateView.length > 0 && (
                <div className="rounded-xl border border-cyan-900 bg-cyan-950/30 p-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-cyan-200"><Eye size={14} /> Private inspection</h3>
                  <ul className="mt-2 space-y-1 text-xs text-slate-300">
                    {privateView.map((card, index) => <li key={`${card.id}_${index}`}>{card.name}</li>)}
                  </ul>
                </div>
              )}
              {renderPendingChoice()}
              <div>
                <h3 className="text-sm font-bold">Game log</h3>
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-slate-400">
                  {gameState.logs.slice(-8).reverse().map((entry, index) => <li key={`${index}_${entry}`}>{entry}</li>)}
                </ul>
              </div>
              <button
                onClick={() => {
                  if (mode === 'LOCAL') {
                    setPage('STUDIO');
                    setLocalState(null);
                    setRoomId('');
                    setPlayerId('');
                  } else {
                    setPage('LOBBY');
                  }
                  resetGameSelection();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-bold hover:bg-slate-700"
              >
                <RotateCcw size={15} /> Leave table
              </button>
            </aside>
          </div>
          {error && <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-sm text-rose-200">{error}</p>}
        </section>
      )}

      {page === 'GAME' && !gameState && (
        <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
          <p className="text-slate-300">Waiting for the host to start the match...</p>
          {multiplayer.hostUid === playerId && (
            <button onClick={() => setPage('LOBBY')} className="mt-5 rounded-lg bg-slate-800 px-4 py-2 text-sm">
              Return to room lobby
            </button>
          )}
        </div>
      )}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-800 via-slate-950 to-black text-white">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">{pageContent}</main>
      <FeedbackFooter pageView={feedbackPage} roomCode={roomId} playerName={name} />
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl sm:p-7"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 id="modal-title" className="text-xl font-black">
                {modal === 'RULES' ? 'Game Rules' : modal === 'ROSTER' ? 'Approved Card Roster' : inspectedCard?.name}
              </h2>
              <button onClick={() => setModal(null)} aria-label="Close dialog" className="rounded-lg p-2 hover:bg-slate-800">
                <X size={18} />
              </button>
            </div>
            {modal === 'RULES' && (
              <div className="space-y-4 text-sm leading-6 text-slate-300">
                <p>Four to eight survivors start with three safe cards each. Only after dealing are one Killer per starting player and three Trap hazards added to the draw deck.</p>
                <p>On your turn, play an eligible card or draw. A Killer eliminates you unless a Random Heavy Object blocks it. A Trap forces a random discard. Escaped and eliminated players spectate.</p>
                <p>Pair matching Skeleton Key halves to face a draw-two gauntlet. Survive to escape alone. Group objectives advance one of three six-piece tracks; completing a track starts the final round, and the player completing its last piece escapes if they survive its Explore draw.</p>
                <p>At 4/6, Build a Trap removes triggered Traps, Repair Radio places RHO-blocked Killers at the deck bottom, and Repair Car upgrades its objective draw to reveal two and keep one. Hidden players cannot be targeted by Steal or You go first.</p>
                <p>The draw deck is never exposed to other players. The public table shows pile counts, while inspection effects reveal card details only to the player using them.</p>
              </div>
            )}
            {modal === 'ROSTER' && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[...BASE_CARD_DEFINITIONS, ...hazardCards.map((card) => ({
                  type: card.type,
                  name: card.name,
                  category: card.category,
                  description: card.description,
                  count: card.type === 'KILLER' ? '1 per starting player' : 3,
                }))].map((card) => (
                  <article key={card.type} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold">{card.name}</h3>
                      <span className="shrink-0 rounded bg-slate-800 px-2 py-1 text-xs text-amber-300">
                        {card.count}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-rose-300">{card.category.replace('_', ' ')}</p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">{card.description}</p>
                  </article>
                ))}
                <p className="text-xs text-slate-400 sm:col-span-2 lg:col-span-3">
                  The approved safe roster totals 71 cards. Three Trap hazards plus one Killer per starting player are added after the initial deal.
                </p>
              </div>
            )}
            {modal === 'INSPECT' && inspectedCard && (
              <div className="flex flex-col items-center gap-4">
                <CardFace card={inspectedCard} large />
                {isMyTurn && inspectedCard.category !== 'HAZARD' && (
                  <button
                    onClick={() => {
                      toggleCardSelection(inspectedCard);
                      setModal(null);
                    }}
                    className="rounded-lg bg-rose-600 px-4 py-2 font-bold"
                  >
                    <Check className="mr-2 inline" size={16} /> Select card
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default App;
