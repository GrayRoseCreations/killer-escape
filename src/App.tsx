import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock3,
  Crown,
  Eye,
  Flame,
  HeartPulse,
  KeyRound,
  LogIn,
  Plus,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Target,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { BOT_NAMES, CARD_COLORS } from './data/cardsAndBots';
import { executeBotTurnStep } from './engine/botAI';
import {
  advanceTurn,
  createInitialGameState,
  drawCardForPlayer,
  playKeyPairEscape,
  playSingleCard,
} from './engine/gameEngine';
import { useMultiplayerSync } from './hooks/useMultiplayerSync';
import { firebaseConfigured } from './lib/firebase';
import { createRoom, joinRoom } from './lib/rooms';
import type { Card, CardType, GameState, Player, PublicGameState } from './types/game';
import { FeedbackFooter } from './components/FeedbackFooter';

type Page = 'STUDIO' | 'LOBBY' | 'GAME';
type PlayMode = 'LOCAL' | 'ONLINE';

const cardIcons: Record<CardType, typeof KeyRound> = {
  KEY_A: KeyRound,
  KEY_B: KeyRound,
  SKELETON_KEY: KeyRound,
  KILLER: Skull,
  TRAP: Flame,
  OBJECTIVE: Target,
  HIDE: Shield,
  HEAL: HeartPulse,
  YOU_GO_FIRST: Zap,
  FLASHLIGHT: Eye,
  FLOODLIGHT: Eye,
  SALVAGE: RotateCcw,
  SEARCH_THE_DEAD: Skull,
};

const iconColors: Record<string, string> = {
  amber: 'text-amber-300 border-amber-500/50',
  violet: 'text-violet-300 border-violet-500/50',
  rose: 'text-rose-300 border-rose-500/50',
  orange: 'text-orange-300 border-orange-500/50',
  emerald: 'text-emerald-300 border-emerald-500/50',
  slate: 'text-slate-300 border-slate-500/50',
  cyan: 'text-cyan-300 border-cyan-500/50',
  fuchsia: 'text-fuchsia-300 border-fuchsia-500/50',
  yellow: 'text-yellow-300 border-yellow-500/50',
  sky: 'text-sky-300 border-sky-500/50',
  lime: 'text-lime-300 border-lime-500/50',
  red: 'text-red-300 border-red-500/50',
};

function hasEscapePair(hand: Card[]) {
  return (
    (hand.some((card) => card.type === 'KEY_A') && hand.some((card) => card.type === 'KEY_B')) ||
    hand.filter((card) => card.type === 'SKELETON_KEY').length >= 2
  );
}

function publicStateToGameState(publicState: PublicGameState, ownHand: Card[], playerId: string, ownPeekedCards: Card[]): GameState {
  const { drawDeckCount, players, ...details } = publicState;
  return {
    ...details,
    drawDeck: Array.from({ length: drawDeckCount }, (_, index) => ({
      id: `unknown_${index}`,
      type: 'HIDE',
      name: 'Unknown Card',
      description: 'Deck contents are private.',
    })),
    peekedCards: ownPeekedCards.length ? { playerId, cards: ownPeekedCards } : null,
    players: players.map(({ handCount, ...player }) => ({
      ...player,
      hand:
        player.id === playerId
          ? ownHand
          : Array.from({ length: handCount }, (_, index) => ({
              id: `masked_${player.id}_${index}`,
              type: 'HIDE' as const,
              name: 'Hidden Card',
              description: 'Card contents are private.',
            })),
    })),
  };
}

function createLocalPlayers(name: string): Player[] {
  const normalizedName = name.trim().slice(0, 24) || 'Survivor';
  const human: Player = {
    id: crypto.randomUUID(),
    name: normalizedName,
    avatar: '',
    isBot: false,
    hand: [],
    status: 'ALIVE',
    seatId: 'seat_1',
    isHidden: false,
    trapsCount: 0,
  };
  const bots = BOT_NAMES.slice(0, 3).map((botName, index): Player => ({
    id: crypto.randomUUID(),
    name: `${botName} (Bot)`,
    avatar: '',
    isBot: true,
    hand: [],
    status: 'ALIVE',
    seatId: `seat_${index + 2}`,
    isHidden: false,
    trapsCount: 0,
  }));
  return [human, ...bots];
}

function App() {
  const [page, setPage] = useState<Page>('STUDIO');
  const [mode, setMode] = useState<PlayMode>('LOCAL');
  const [name, setName] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [roomId, setRoomId] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [localState, setLocalState] = useState<GameState | null>(null);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [turnSeconds, setTurnSeconds] = useState(30);
  const lastTimedTurn = useRef('');

  const multiplayer = useMultiplayerSync(roomId, playerId);
  const gameState = mode === 'LOCAL'
    ? localState
    : multiplayer.publicState
      ? publicStateToGameState(multiplayer.publicState, multiplayer.ownHand, playerId, multiplayer.ownPeekedCards)
      : null;
  const localPlayer = gameState?.players.find((player) => player.id === playerId);
  const currentPlayer = gameState?.players[gameState.currentTurnIndex];
  const isHost = mode === 'LOCAL' || multiplayer.hostUid === playerId;
  const isMyTurn = Boolean(currentPlayer && currentPlayer.id === playerId && currentPlayer.status === 'ALIVE');
  const selectedCards = gameState?.players.find((player) => player.id === playerId)?.hand.filter((card) => selectedCardIds.includes(card.id)) ?? [];
  const pairReady = selectedCards.length === 2 && (
    (selectedCards.some((card) => card.type === 'KEY_A') && selectedCards.some((card) => card.type === 'KEY_B')) ||
    selectedCards.every((card) => card.type === 'SKELETON_KEY')
  );
  const roomError = multiplayer.error;
  const roomCode = roomId;
  const renderPlayerSeat = (player: Player, index: number, radial = false) => {
    const isCurrent = currentPlayer?.id === player.id;
    const pair = hasEscapePair(player.hand);
    const angle = (index / (gameState?.players.length ?? 1)) * Math.PI * 2 - Math.PI / 2;
    const style = radial
      ? {
          left: `${50 + 39 * Math.cos(angle)}%`,
          top: `${50 + 34 * Math.sin(angle)}%`,
        }
      : undefined;
    return (
      <button
        key={player.id}
        style={style}
        onClick={() => player.id !== playerId && setSelectedTargetId(player.id)}
        className={`min-h-32 rounded-xl border p-3 text-left transition ${radial ? 'absolute w-36 -translate-x-1/2 -translate-y-1/2' : ''} ${isCurrent ? 'border-rose-400 bg-rose-950/30 ring-1 ring-rose-500/30' : selectedTargetId === player.id ? 'border-cyan-400 bg-cyan-950/20' : 'border-slate-800 bg-slate-950/70'} ${player.status !== 'ALIVE' ? 'opacity-60' : 'hover:border-slate-600'}`}
      >
        <div className="flex items-start justify-between gap-1">
          <span className="line-clamp-1 text-sm font-bold">{player.name}</span>
          {player.id === multiplayer.hostUid && mode === 'ONLINE' && <Crown size={13} className="shrink-0 text-amber-300" />}
        </div>
        <p className={`mt-2 text-xs font-semibold ${player.status === 'ESCAPED' ? 'text-emerald-300' : player.status === 'ELIMINATED' ? 'text-rose-400' : player.isHidden ? 'text-slate-300' : 'text-cyan-300'}`}>
          {player.status === 'ALIVE' ? player.isHidden ? 'HIDING' : isCurrent ? 'IN PLAY' : 'SURVIVOR' : player.status}
        </p>
        {player.status === 'ALIVE' && <div className="mt-2 flex flex-wrap gap-1 text-[11px] text-slate-400"><span>{player.hand.length} cards</span>{player.trapsCount > 0 && <span className="text-orange-300">· {player.trapsCount} traps</span>}</div>}
        {pair && <span className="mt-2 inline-flex items-center gap-1 rounded bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-300"><Check size={11} /> PAIR READY</span>}
      </button>
    );
  };

  useEffect(() => {
    if (mode === 'ONLINE' && roomError) setError(roomError);
  }, [mode, roomError]);

  useEffect(() => {
    if (page !== 'GAME' || !gameState || gameState.status !== 'PLAYING') return;
    const turnId = `${roomId}:${gameState.currentTurnIndex}:${currentPlayer?.id ?? ''}`;
    if (lastTimedTurn.current !== turnId) {
      lastTimedTurn.current = turnId;
      setTurnSeconds(gameState.turnTimer || 30);
    }

    const timeout = window.setTimeout(() => {
      if (turnSeconds <= 1) {
        setTurnSeconds(30);
        if (mode === 'LOCAL') {
          setLocalState((state) => state ? advanceTurn(state) : state);
        } else if (isHost) {
          void multiplayer.advanceHostTurn().catch((cause: unknown) => {
            setError(cause instanceof Error ? cause.message : 'Could not advance the turn.');
          });
        }
      } else {
        setTurnSeconds(turnSeconds - 1);
      }
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [
    page,
    gameState?.status,
    gameState?.currentTurnIndex,
    currentPlayer?.id,
    turnSeconds,
    mode,
    isHost,
    roomId,
    multiplayer.advanceHostTurn,
  ]);

  useEffect(() => {
    if (mode !== 'LOCAL' || page !== 'GAME' || !gameState || currentPlayer?.isBot !== true || gameState.status !== 'PLAYING') return;
    const botId = currentPlayer.id;
    const timeout = window.setTimeout(() => {
      setLocalState((state) => state ? executeBotTurnStep(state, botId) : state);
    }, 700);
    return () => window.clearTimeout(timeout);
  }, [mode, page, gameState?.status, gameState?.currentTurnIndex, currentPlayer?.id, currentPlayer?.isBot]);

  const feedbackPage = page === 'GAME' ? 'GAME' : page === 'LOBBY' ? 'LOBBY' : 'STUDIO';

  async function handleCreateRoom() {
    setError('');
    setBusy(true);
    try {
      const created = await createRoom(name);
      setRoomId(created.roomId);
      setPlayerId(created.playerId);
      setMode('ONLINE');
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
      setRoomId(joined.roomId);
      setPlayerId(joined.playerId);
      setMode('ONLINE');
      setPage('LOBBY');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not join the room.');
    } finally {
      setBusy(false);
    }
  }

  function startLocalGame() {
    setError('');
    try {
      const players = createLocalPlayers(name);
      setPlayerId(players[0].id);
      setRoomId('LOCAL TABLE');
      setMode('LOCAL');
      setLocalState(createInitialGameState('LOCAL TABLE', players));
      setSelectedCardIds([]);
      setPage('GAME');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the game.');
    }
  }

  async function startOnlineGame() {
    setError('');
    setBusy(true);
    try {
      await multiplayer.startGame();
      setPage('GAME');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the game.');
    } finally {
      setBusy(false);
    }
  }

  function chooseCard(cardId: string) {
    setSelectedCardIds((current) =>
      current.includes(cardId)
        ? current.filter((id) => id !== cardId)
        : current.length >= 2
          ? [cardId]
          : [...current, cardId],
    );
    setError('');
  }

  async function playCards(cardIds = selectedCardIds, targetId = selectedTargetId) {
    if (!gameState || !isMyTurn || cardIds.length === 0) return;
    const hand = gameState.players.find((player) => player.id === playerId)?.hand ?? [];
    const chosen = hand.filter((card) => cardIds.includes(card.id));
    if (chosen.length === 2) {
      const validPair =
        (chosen.some((card) => card.type === 'KEY_A') && chosen.some((card) => card.type === 'KEY_B')) ||
        chosen.every((card) => card.type === 'SKELETON_KEY');
      if (!validPair) {
        setError('Select a matching key pair to escape.');
        return;
      }
      if (mode === 'LOCAL') {
        setLocalState((state) => state ? playKeyPairEscape(state, playerId, chosen[0].id, chosen[1].id) : state);
      } else {
        try {
          await multiplayer.dispatchAction({
            playerId,
            type: 'PLAY_CARD',
            payload: { cardId1: chosen[0].id, cardId2: chosen[1].id },
          });
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Could not play the key pair.');
          return;
        }
      }
      setSelectedCardIds([]);
      return;
    }

    const card = chosen[0];
    if (!card) return;
    const needsTarget = ['TRAP', 'FLOODLIGHT', 'SEARCH_THE_DEAD'].includes(card.type);
    if (needsTarget && !targetId) {
      setError('Choose a target player first.');
      return;
    }
    if (mode === 'LOCAL') {
      setLocalState((state) => state ? playSingleCard(
        state,
        playerId,
        card.id,
        targetId || (card.type === 'HEAL' ? playerId : undefined),
        card.type === 'SALVAGE' ? state.discardPile[state.discardPile.length - 1]?.id : undefined,
      ) : state);
    } else {
      try {
        await multiplayer.dispatchAction({
          playerId,
          type: 'PLAY_CARD',
          payload: {
            cardId: card.id,
            targetPlayerId: targetId || (card.type === 'HEAL' ? playerId : undefined),
            targetCardId: card.type === 'SALVAGE' ? gameState.discardPile[gameState.discardPile.length - 1]?.id : undefined,
          },
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not play that card.');
        return;
      }
    }
    setSelectedCardIds([]);
    setSelectedTargetId('');
  }

  async function drawCard() {
    if (!gameState || !isMyTurn) return;
    if (mode === 'LOCAL') {
      setLocalState((state) => state ? drawCardForPlayer(state, playerId) : state);
    } else {
      try {
        await multiplayer.dispatchAction({ playerId, type: 'DRAW_CARD' });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not draw a card.');
        return;
      }
    }
    setSelectedCardIds([]);
    setSelectedTargetId('');
  }

  const onlineRoomPlayers = multiplayer.seats;
  const hasOnlineGame = Boolean(multiplayer.publicState);

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-800 via-slate-950 to-black">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {page === 'STUDIO' && (
          <section className="mx-auto flex min-h-[72vh] max-w-4xl flex-col justify-center">
            <div className="mb-8 inline-flex w-fit items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold tracking-[0.2em] text-rose-300">
              <Sparkles size={14} /> GRAYROSE CREATIONS · V5.7
            </div>
            <h1 className="max-w-3xl text-5xl font-black leading-[1.05] tracking-tight sm:text-7xl">
              Killer <span className="text-rose-500">Escape</span>
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">
              Outsmart the Slasher. Outlive your friends. Find a key, finish the generator, or make it to the final turn.
            </p>
            <div className="mt-10 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="text-sm font-semibold text-slate-300">Your survivor name
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={24} placeholder="Enter your name" className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-white placeholder:text-slate-500" />
              </label>
              <div className="self-end">
                <button onClick={startLocalGame} className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-6 py-3 font-bold text-white shadow-lg shadow-rose-950/60 transition hover:bg-rose-500 sm:w-auto">
                  <Flame size={18} /> Play with bots
                </button>
              </div>
            </div>
            <div className="mt-8 grid gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 md:grid-cols-2">
              <div className="flex items-start gap-3">
                <Users className="mt-1 text-rose-300" size={20} />
                <div><h2 className="font-bold">Online room</h2><p className="mt-1 text-sm text-slate-400">{firebaseConfigured ? 'Create a room or join with a code. Four to eight players are required.' : 'Configure Firebase to enable secure online rooms.'}</p></div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <button disabled={!firebaseConfigured || busy} onClick={() => void handleCreateRoom()} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm font-semibold hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"><Plus size={16} />Create room</button>
                <div className="flex gap-2">
                  <input value={roomInput} onChange={(event) => setRoomInput(event.target.value)} placeholder="Room code" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                  <button disabled={!firebaseConfigured || busy} onClick={() => void handleJoinRoom()} aria-label="Join room" className="rounded-lg border border-slate-700 bg-slate-800 px-3 text-slate-200 hover:bg-slate-700 disabled:opacity-40"><LogIn size={17} /></button>
                </div>
              </div>
            </div>
            {error && <p role="alert" className="mt-4 rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-sm text-rose-200">{error}</p>}
            <div className="mt-8 flex flex-wrap gap-2 text-xs text-slate-500">
              <span className="rounded-full border border-slate-800 px-3 py-1">4–8 players</span>
              <span className="rounded-full border border-slate-800 px-3 py-1">15–20 minutes</span>
              <span className="rounded-full border border-slate-800 px-3 py-1">No external card art</span>
            </div>
          </section>
        )}

        {page === 'LOBBY' && (
          <section className="mx-auto max-w-3xl">
            <button onClick={() => { setPage('STUDIO'); setRoomId(''); setPlayerId(''); setError(''); }} className="mb-8 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16} /> Back to studio</button>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div><p className="text-xs font-bold tracking-[0.2em] text-rose-300">ONLINE LOBBY</p><h1 className="mt-2 text-3xl font-black">Room seating</h1></div>
                <div className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-right"><p className="text-xs text-slate-500">ROOM CODE</p><p className="font-mono text-lg font-bold tracking-widest">{roomId}</p></div>
              </div>
              <p className="mt-4 text-sm text-slate-400">Share the room code with 3–7 friends. Your cards and the deck stay private to you and the host.</p>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {onlineRoomPlayers.map((player) => (
                  <div key={player.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <span className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-full bg-slate-800 text-rose-200"><Users size={15} /></span>{player.name}</span>
                    {player.id === multiplayer.hostUid && <span className="inline-flex items-center gap-1 text-xs text-amber-300"><Crown size={13} /> Host</span>}
                  </div>
                ))}
                {onlineRoomPlayers.length < 4 && <div className="flex min-h-14 items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-600">Waiting for {4 - onlineRoomPlayers.length} more players</div>}
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <p className="inline-flex items-center gap-2 text-sm text-slate-400"><Users size={16} />{onlineRoomPlayers.length} / 8 seated</p>
                {multiplayer.publicState ? (
                  <button onClick={() => setPage('GAME')} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 font-bold"><Flame size={17} />Resume match</button>
                ) : multiplayer.hostUid === playerId ? (
                  <button disabled={busy || onlineRoomPlayers.length < 4} onClick={() => void startOnlineGame()} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 font-bold disabled:cursor-not-allowed disabled:opacity-40"><Flame size={17} />Start match</button>
                ) : null}
              </div>
              {error && <p role="alert" className="mt-4 rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-sm text-rose-200">{error}</p>}
            </div>
          </section>
        )}

        {page === 'GAME' && gameState && (
          <section>
            <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold tracking-[0.2em] text-rose-300">KILLER ESCAPE · V5.7</p>
                <h1 className="mt-1 text-2xl font-black sm:text-3xl">{roomCode}</h1>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2">
                <Clock3 size={17} className={turnSeconds <= 8 ? 'text-rose-400' : 'text-amber-300'} />
                <span className="font-mono text-xl font-bold">{String(Math.floor(turnSeconds / 60)).padStart(2, '0')}:{String(turnSeconds % 60).padStart(2, '0')}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-slate-400"><Users size={16} />{gameState.players.filter((player) => player.status === 'ALIVE').length} alive <span className="text-slate-700">/</span> {gameState.drawDeck.length} deck</div>
            </header>

            {gameState.status === 'ENDED' ? (
              <div className="mx-auto my-16 max-w-xl rounded-2xl border border-amber-500/30 bg-slate-900 p-8 text-center">
                <Trophy className="mx-auto text-amber-300" size={42} />
                <p className="mt-4 text-xs font-bold tracking-[0.2em] text-amber-300">MATCH COMPLETE</p>
                <h2 className="mt-2 text-3xl font-black">{gameState.winner === 'ESCAPED_PLAYERS' ? 'The survivors escaped!' : `${gameState.winner} wins!`}</h2>
                <button onClick={() => { setPage('STUDIO'); setLocalState(null); setRoomId(''); setPlayerId(''); setError(''); }} className="mt-7 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 font-bold"><RotateCcw size={17} />Return to studio</button>
              </div>
            ) : (
              <>
                <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-bold">Survivors</h2>
                      <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">Objectives {gameState.objectivesCompleted}/{gameState.maxObjectives}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:hidden">
                      {gameState.players.map((player, index) => renderPlayerSeat(player, index))}
                    </div>
                    <div className="relative mx-auto hidden h-[500px] w-full max-w-3xl md:block">
                      {gameState.players.map((player, index) => renderPlayerSeat(player, index, true))}
                    </div>
                    <div className="mt-5 grid gap-3 md:grid-cols-[1fr_auto]">
                      <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-800 bg-black/20 p-3 custom-scrollbar" aria-label="Game activity">
                        {gameState.logs.slice(-8).reverse().map((entry, index) => <p key={`${entry}-${index}`} className="border-b border-slate-800/60 py-1.5 text-xs text-slate-400 last:border-0">{entry}</p>)}
                      </div>
                      <div className="flex flex-row items-center justify-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 md:flex-col">
                        <div className="text-center"><p className="text-xs uppercase tracking-wider text-slate-500">Discard</p><p className="mt-1 text-xl font-bold">{gameState.discardPile.length}</p></div>
                        <div className="hidden h-px w-12 bg-slate-800 md:block" />
                        <div className="text-center"><p className="text-xs uppercase tracking-wider text-slate-500">Draw pile</p><p className="mt-1 text-xl font-bold">{gameState.drawDeck.length}</p></div>
                      </div>
                    </div>
                  </div>

                  <aside className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                    <div className="flex items-center justify-between"><h2 className="font-bold">Your hand</h2><span className="text-xs text-slate-500">{localPlayer?.name}</span></div>
                    <p className="mt-2 text-xs text-slate-400">{isMyTurn ? 'Play a card, escape with a pair, or draw to end your turn.' : `${currentPlayer?.name ?? 'Another player'} is taking their turn.`}</p>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      {localPlayer?.hand.map((card) => {
                        const Icon = cardIcons[card.type];
                        const color = iconColors[CARD_COLORS[card.type]];
                        const selected = selectedCardIds.includes(card.id);
                        return (
                          <button key={card.id} disabled={!isMyTurn} onClick={() => chooseCard(card.id)} onDoubleClick={() => void playCards([card.id])} title={card.description} className={`min-h-28 rounded-xl border bg-slate-950 p-2 text-left transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 ${color} ${selected ? 'ring-2 ring-white/70' : ''}`}>
                            <Icon size={20} />
                            <span className="mt-2 block text-xs font-bold leading-tight text-slate-100">{card.name}</span>
                            {selected && <span className="mt-1 block text-[10px] text-slate-400">Selected</span>}
                          </button>
                        );
                      })}
                      {localPlayer?.hand.length === 0 && <p className="col-span-2 rounded-xl border border-dashed border-slate-700 p-5 text-center text-sm text-slate-500">No cards in hand.</p>}
                    </div>
                    {selectedCards.length > 0 && !pairReady && ['TRAP', 'FLOODLIGHT', 'SEARCH_THE_DEAD', 'HEAL'].includes(selectedCards[0].type) && (
                      <label className="mt-4 block text-xs font-semibold text-slate-400">Target
                        <select value={selectedTargetId} onChange={(event) => setSelectedTargetId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
                          <option value="">Choose player</option>
                          {gameState.players.filter((player) => player.id !== playerId && player.status === 'ALIVE').map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                          {selectedCards[0].type === 'HEAL' && <option value={playerId}>Yourself</option>}
                        </select>
                      </label>
                    )}
                    <div className="mt-4 grid gap-2">
                      <button disabled={!isMyTurn || selectedCards.length === 0 || (selectedCards.length === 2 && !pairReady) || (selectedCards.length === 1 && ['KEY_A', 'KEY_B', 'SKELETON_KEY'].includes(selectedCards[0].type))} onClick={() => void playCards()} className="rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40">{pairReady ? 'Use key pair and escape' : 'Play selected card'}</button>
                      <button disabled={!isMyTurn} onClick={() => void drawCard()} className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-bold hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Draw card · end turn</button>
                    </div>
                    {gameState.peekedCards?.playerId === playerId && <div className="mt-4 rounded-lg border border-yellow-700/40 bg-yellow-950/20 p-3"><p className="text-xs font-bold text-yellow-200">Flashlight peek</p><p className="mt-1 text-xs text-slate-300">{gameState.peekedCards.cards.map((card) => card.name).join(' · ') || 'No cards on top'}</p></div>}
                    {gameState.revealedHands && <div className="mt-4 rounded-lg border border-sky-700/40 bg-sky-950/20 p-3"><p className="text-xs font-bold text-sky-200">Floodlight reveal</p><p className="mt-1 text-xs text-slate-300">{gameState.players.find((player) => player.id === gameState.revealedHands?.targetPlayerId)?.name}: {gameState.revealedHands.cards.map((card) => card.name).join(' · ') || 'No cards in hand'}</p></div>}
                    {error && <p role="alert" className="mt-3 rounded-lg border border-rose-800 bg-rose-950/40 p-2 text-xs text-rose-200">{error}</p>}
                  </aside>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-xs text-slate-400">
                  <span>{gameState.finalRoundCounter === null ? 'Complete six objectives to start the final round.' : `Final round · ${gameState.finalRoundCounter} turns remaining`}</span>
                  {mode === 'ONLINE' && <span>{hasOnlineGame ? 'Secure Firebase room' : 'Connecting to room…'}</span>}
                  <button onClick={() => { setPage('STUDIO'); setLocalState(null); setRoomId(''); setPlayerId(''); }} className="inline-flex items-center gap-1 text-slate-400 hover:text-white"><RotateCcw size={13} /> Leave table</button>
                </div>
              </>
            )}
          </section>
        )}

        {page === 'GAME' && !gameState && (
          <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
            <p className="text-slate-300">Waiting for the host to start the match…</p>
            {mode === 'ONLINE' && multiplayer.hostUid === playerId && !multiplayer.publicState && <button onClick={() => setPage('LOBBY')} className="mt-5 rounded-lg bg-slate-800 px-4 py-2 text-sm">Return to room lobby</button>}
          </div>
        )}
      </main>
      <FeedbackFooter pageView={feedbackPage} roomCode={roomCode} playerName={name} />
    </div>
  );
}

export default App;
