import { useCallback, useEffect, useRef, useState } from 'react';
import { pickBots } from '../data/bots';
import { botMove } from '../engine/bots';
import { applyMove, forceEndTurn, type MoveResult } from '../engine/engine';
import { createMatch } from '../engine/setup';
import type { GameEvent, GameState, MoveRequest } from '../types/game';
import { reportGame, reportStuckBot } from './reports';

export interface Bot {
  name: string;
  archetypeId: string;
}

export interface Toast extends GameEvent {
  key: number;
  name: string;
}

/** The player's id when no online room is involved. */
export const ME = 'me';
const TURN_LIMIT = 60_000;
const DELAY = { SLOW: 1800, NORMAL: 1000, FAST: 350 };

export function useMatch(botSpeed: keyof typeof DELAY) {
  const [state, setState] = useState<GameState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [error, setError] = useState('');
  const bots = useRef<Bot[]>([]);
  const game = useRef({ id: '', started: 0, turn: 0, actions: 0, failures: 0 });
  const nextToast = useRef(0);
  const latest = useRef<GameState | null>(null);
  /** Recent pop-ups, sent on to online guests. */
  const feed = useRef<Toast[]>([]);

  const accept = useCallback((result: MoveResult) => {
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError('');
    latest.current = result.state;
    setState(result.state);
    const added = result.events
      .filter((e) => e.type !== 'MATCH_ENDED')
      .map((e) => ({
        ...e,
        key: nextToast.current++,
        name: result.state.public.players.find((p) => p.id === e.playerId)!.name,
      }));
    if (added.length > 0) {
      feed.current = [...feed.current, ...added].slice(-12);
      setToasts((list) => [...list, ...added]);
    }
    if (result.state.public.status === 'ENDED') {
      const minutes = Math.round((Date.now() - game.current.started) / 60000);
      void reportGame(result.state, game.current.id, minutes);
    }
  }, []);

  const start = useCallback((humans: { id: string; name: string }[], botCount: number) => {
    bots.current = pickBots(botCount);
    const seats = bots.current.map((b) => ({ id: b.name, name: b.name, isBot: true }));
    seats.push(...humans.map((h) => ({ ...h, isBot: false })));
    game.current = { id: `local-${Date.now()}`, started: Date.now(), turn: 0, actions: 0, failures: 0 };
    setToasts([]);
    setError('');
    feed.current = [];
    nextToast.current = Date.now();
    latest.current = createMatch(seats);
    setState(latest.current);
  }, []);

  const turnBot = state?.public.status === 'PLAYING'
    ? bots.current.find((b) => b.name === state.public.turnPlayerId)
    : undefined;

  const play = useCallback(
    (move: MoveRequest) => {
      if (latest.current) accept(applyMove(latest.current, move));
    },
    [accept],
  );

  // Turns run out only when two or more people are playing.
  const turnNumber = state?.public.turnNumber;
  const timed = Boolean(
    state && state.public.status === 'PLAYING' && !turnBot && state.public.players.filter((p) => !p.isBot).length > 1,
  );
  useEffect(() => {
    if (!timed) return;
    const timer = setTimeout(() => latest.current && accept(forceEndTurn(latest.current)), TURN_LIMIT);
    return () => clearTimeout(timer);
  }, [timed, turnNumber, accept]);

  const skip = useCallback(
    (reason: string, lastAction: string) => {
      if (!state || !turnBot) return;
      void reportStuckBot(state, turnBot.archetypeId, turnBot.name, reason, lastAction);
      accept(forceEndTurn(state));
    },
    [state, turnBot, accept],
  );

  const [retry, setRetry] = useState(0);
  const waiting = toasts.length > 0;

  useEffect(() => {
    // Bots wait while a pop-up is showing so players can read it.
    if (!state || !turnBot || waiting) return;
    const timer = setTimeout(() => {
      const g = game.current;
      if (g.turn !== state.public.turnNumber) Object.assign(g, { turn: state.public.turnNumber, actions: 0, failures: 0 });
      if (g.actions > 50) return skip('More than 50 actions in one turn', 'none');
      let move: MoveRequest | undefined;
      let problem: string;
      try {
        move = botMove(state, turnBot.name, turnBot.archetypeId, Math.random);
        const result = applyMove(state, move);
        if (result.ok) {
          g.actions += 1;
          return accept(result);
        }
        problem = result.error;
      } catch (thrown) {
        problem = String(thrown);
      }
      g.failures += 1;
      if (g.failures >= 3) return skip(problem, move?.type ?? 'none');
      setRetry((n) => n + 1);
    }, DELAY[botSpeed]);
    return () => clearTimeout(timer);
  }, [state, turnBot, waiting, botSpeed, retry, accept, skip]);

  const dismiss = useCallback(() => setToasts((list) => list.slice(1)), []);
  const leave = useCallback(() => {
    latest.current = null;
    setState(null);
  }, []);

  return { state, feed, toasts, error, botTurn: Boolean(turnBot), start, play, skip, dismiss, leave };
}
