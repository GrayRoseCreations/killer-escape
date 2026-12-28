// Sends reports to the Google Sheet. Does nothing until the web app URL is set.
import type { GameState } from '../types/game';

export const APP_VERSION = '5.7.0';
const url = (): string => import.meta.env.VITE_ERROR_WEBHOOK_URL ?? '';

export const reportsConnected = (): boolean => url().startsWith('https://');

async function send(body: Record<string, unknown>): Promise<boolean> {
  if (!reportsConnected()) return false;
  try {
    await fetch(url(), {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, appVersion: APP_VERSION }),
    });
    return true;
  } catch {
    return false;
  }
}

export function reportStuckBot(state: GameState, archetype: string, botName: string, reason: string, lastAction: string) {
  const pub = state.public;
  return send({
    type: 'STUCK_BOT',
    timestamp: new Date().toISOString(),
    roomCode: 'LOCAL',
    botName,
    archetype,
    turn: pub.turnNumber,
    reason,
    lastAction,
    // Counts only: no human names and no hands.
    snapshot: {
      deck: pub.drawDeckCount,
      discard: pub.discardCount,
      objectives: pub.objectives,
      lastRound: pub.lastRound,
      alive: pub.players.filter((p) => p.status === 'ALIVE').length,
    },
  });
}

export function reportGame(state: GameState, gameId: string, minutes: number) {
  const { players, objectives, turnNumber } = state.public;
  const count = (outcome: string) => Object.values(state.secret.outcomes).filter((o) => o === outcome).length;
  const bots = players.filter((p) => p.isBot);
  const names = { TRAP: 'Trap', RADIO: 'Radio', CAR: 'Car' } as const;
  return send({
    type: 'GAME_COMPLETE',
    gameId,
    players: players.length,
    humans: players.length - bots.length,
    bots: bots.length,
    killerDraw: count('KILLER_DRAW'),
    killerTrapDraw: count('TRAP_DRAW'),
    killerAfterGoFirst: count('AFTER_GO_FIRST'),
    keySetDeath: count('KEY_SET_FAILED'),
    lastRoundDeath: count('LAST_ROUND'),
    killerExplore: count('EXPLORE'),
    escapedGoal: count('ESCAPED_GOAL'),
    escapedKeySet: count('ESCAPED_KEYS'),
    minutes: Math.min(600, minutes),
    turns: Math.min(2000, turnNumber),
    heavySaves: Math.min(100, state.secret.heavySaves),
    objectives: (['TRAP', 'RADIO', 'CAR'] as const).filter((k) => objectives[k] >= 6).map((k) => names[k]),
    botsSurvived: bots.filter((p) => p.status === 'ESCAPED').map((p) => p.name),
    botsEliminated: bots.filter((p) => p.status === 'ELIMINATED').map((p) => p.name),
  });
}

export interface BotRecord {
  name: string;
  games: number;
  survived: number;
  eliminated: number;
}

export async function fetchBotRecords(): Promise<BotRecord[]> {
  const response = await fetch(url());
  const data = await response.json();
  return Array.isArray(data.bots) ? data.bots : [];
}
