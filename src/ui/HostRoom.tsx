import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_PLAYERS } from '../data/cards';
import { clearViews, closeRoom, publishListing, publishRoom, sendView, watchMembers, watchMoves, type Member } from '../net/rooms';
import { viewFor } from '../net/view';
import type { MoveRequest } from '../types/game';
import { Lobby, type Seat } from './Lobby';
import type { ChangeSettings, Settings } from './settings';
import { Table } from './Table';
import { useMatch } from './useMatch';

export function HostRoom({ settings, change, roomKey, uid, onExit, onSettings }: {
  settings: Settings;
  change: ChangeSettings;
  roomKey: string;
  uid: string;
  onExit: () => void;
  onSettings: () => void;
}) {
  const match = useMatch(settings.botSpeed);
  const [members, setMembers] = useState<Member[]>([]);
  const [bots, setBots] = useState(0);
  const [seated, setSeated] = useState(true);
  const [isPublic, setPublic] = useState(false);
  const lastMove = useRef<Record<string, string>>({});
  const name = settings.name.trim() || 'Player';

  const humans = useMemo(
    () => [...(seated ? [{ id: uid, name }] : []), ...members.filter((m) => m.id !== uid)].slice(0, MAX_PLAYERS),
    [seated, uid, name, members],
  );
  const botCount = Math.min(bots, MAX_PLAYERS - humans.length);
  const seats: Seat[] = useMemo(
    () => [
      ...humans,
      ...Array.from({ length: botCount }, () => ({ id: 'bot', name: 'Bot' })),
      ...Array.from({ length: MAX_PLAYERS - humans.length - botCount }, () => ({ id: '', name: '' })),
    ],
    [humans, botCount],
  );
  const playing = Boolean(match.state);
  const { play } = match;

  useEffect(() => {
    if (roomKey) return watchMembers(roomKey, setMembers);
  }, [roomKey]);

  useEffect(() => {
    if (!roomKey) return;
    void publishRoom(roomKey, { status: playing ? 'playing' : 'open', seats });
    const entry = isPublic && !playing ? { hostUid: uid, hostName: name, players: humans.length + botCount } : null;
    const publish = () => void publishListing(roomKey, entry).catch(() => {});
    publish();
    // Keeps the listing from looking abandoned.
    const timer = setInterval(publish, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [roomKey, playing, seats, isPublic, uid, name, humans.length, botCount]);

  // Each guest receives only what they are allowed to see.
  useEffect(() => {
    if (!roomKey || !match.state) return;
    for (const player of match.state.public.players) {
      if (player.isBot || player.id === uid) continue;
      void sendView(roomKey, player.id, { state: viewFor(match.state, player.id), toasts: match.feed.current, error: '' });
    }
  }, [roomKey, uid, match.state, match.feed]);

  useEffect(() => {
    if (!roomKey) return;
    return watchMoves(roomKey, (moves) => {
      for (const [from, raw] of Object.entries(moves)) {
        if (lastMove.current[from] === raw) continue;
        lastMove.current[from] = raw;
        try {
          const { move } = JSON.parse(raw) as { move: MoveRequest };
          // A guest can only ever move as themselves.
          play({ ...move, playerId: from });
        } catch {
          // A malformed move is ignored.
        }
      }
    });
  }, [roomKey, play]);

  const exit = () => {
    if (roomKey) void closeRoom(roomKey);
    onExit();
  };
  const backToLobby = () => {
    if (roomKey) void clearViews(roomKey);
    match.leave();
  };

  if (match.state) {
    return (
      <Table
        state={match.state}
        myId={uid}
        isHost
        toasts={match.toasts}
        error={match.error}
        settings={settings}
        change={change}
        botTurn={match.botTurn}
        onPlay={match.play}
        onSkip={() => match.skip('Skipped by host', 'none')}
        onDismiss={match.dismiss}
        onLeave={backToLobby}
      />
    );
  }
  return (
    <Lobby
      settings={settings}
      change={change}
      roomKey={roomKey}
      isPublic={isPublic}
      seats={seats}
      host
      seated={seated}
      onPublic={setPublic}
      onSeat={() => setSeated(!seated)}
      onBot={(add) => setBots(botCount + (add ? 1 : -1))}
      onStart={() => match.start(humans, botCount)}
      onBack={exit}
      onSettings={onSettings}
    />
  );
}
