import { useEffect, useRef } from 'react';
import type { GameState, PublicPlayer } from '../types/game';
import { add, tracker, type Row, type Use } from '../track';

interface Run { id: string; lines: number; done: boolean; uses: Record<string, Record<string, Use>> }

const OUTCOMES = {
  KILLER_DRAW: 'Drew a Killer', TRAP_DRAW: 'Killer after a Trap', AFTER_GO_FIRST: 'Killer after You go first!', KEY_SET_FAILED: 'Killer after a key set',
  LAST_ROUND: 'Killer in the Last Round', EXPLORE: 'Killer while exploring', ESCAPED_GOAL: 'Group objective', ESCAPED_KEYS: 'Key set',
} as const;
const resultOf = (player: PublicPlayer | undefined, other: string) =>
  player?.status === 'ESCAPED' ? 'Escaped' : player?.status === 'ELIMINATED' ? 'Eliminated' : other;

/** Counts a match for the owner's sheet: how it ended for this player, and how often each card was played. */
export function useStats(state: GameState, myId: string, isHost: boolean) {
  const latest = useRef(state);
  latest.current = state;
  const run = useRef<Run | null>(null);

  useEffect(() => {
    const track = tracker();
    const { log, status, players } = state.public;
    if (!track) return;
    let now = run.current;
    if (!now || (now.done && status === 'PLAYING') || log.length < now.lines) {
      if (now && !now.done) track.end('Quit');
      if (status !== 'PLAYING') return;
      now = { id: `KE${track.code()}`, lines: 0, done: false, uses: {} };
      run.current = now;
      begin(now, latest, myId, isHost);
    }
    if (now.done) return;
    for (const line of log.slice(now.lines)) {
      for (const player of players) {
        if (!line.startsWith(`${player.name} `)) continue;
        const uses = (now.uses[player.id] ??= {});
        const did = line.slice(player.name.length + 1);
        const card = /^played (.+)\.$/.exec(did)?.[1];
        if (did.startsWith('played a key set')) add(uses, 'Key set', 'Times');
        else if (card) add(uses, card, 'Times');
        else if (did.startsWith('blocked a Killer')) {
          add(uses, 'Random Heavy Object', 'Times');
          add(uses, 'Random Heavy Object', 'Saves');
        }
      }
    }
    now.lines = log.length;
    if (status === 'ENDED') {
      now.done = true;
      track.end(resultOf(players.find((p) => p.id === myId), 'Finished'));
    }
  }, [state]);

  useEffect(() => () => {
    if (run.current && !run.current.done) tracker()?.end('Quit');
  }, []);
}

function begin(run: Run, latest: { readonly current: GameState }, myId: string, isHost: boolean) {
  const me = () => latest.current.public.players.find((p) => p.id === myId);
  const reached = () => {
    const { objectives, turnNumber, lastRound } = latest.current.public;
    return `Turn ${turnNumber}${lastRound ? ', Last Round' : ''}, Trap ${objectives.TRAP}, Radio ${objectives.RADIO}, Car ${objectives.CAR}`;
  };
  const mode = () => {
    const people = latest.current.public.players.filter((p) => !p.isBot).length;
    return people > 1 ? 'Online' : people === 1 ? 'Against bots' : 'Bots only';
  };
  tracker()!.begin({
    id: run.id,
    before: 0,
    sum: (result) => {
      const { players, turnNumber } = latest.current.public;
      const bots = players.filter((p) => p.isBot).length;
      return { Mode: mode(), Result: resultOf(me(), result), Reached: reached(), Score: turnNumber, People: players.length - bots, Bots: bots };
    },
    rows: (result, { minutes, player }) => {
      const { public: pub, secret } = latest.current;
      const how = secret.outcomes[myId];
      const alive = pub.players.filter((p) => p.status === 'ESCAPED').length;
      return [
        ['Log Card Games', run.id, {
          Player: player, Game: 'Killer Escape', Mode: mode(), Result: resultOf(me(), result), Opponent: `${pub.players.length} players`,
          Rounds: pub.turnNumber, Minutes: minutes, 'Own Score': me()?.status === 'ESCAPED' ? 1 : 0, 'Other Score': alive, Reached: reached(), How: how ? OUTCOMES[how] : '',
        }],
        // Bots are counted once, on the host's device.
        ...pub.players.filter((p) => p.id === myId || (isHost && p.isBot)).flatMap((p, n) =>
          Object.entries(run.uses[p.id] ?? {}).map(([name, use], i): Row => ['Log Card Use', `${run.id}-${n}-${i}`, {
            Match: run.id, Game: 'Killer Escape', Who: p.isBot ? 'Bot' : 'Person', Kind: 'Card', Name: name,
            Result: resultOf(p, 'Not finished').replace('Escaped', 'Won').replace('Eliminated', 'Lost'), ...use,
          }])),
      ];
    },
  });
}
