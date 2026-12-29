import { useEffect, useRef, useState } from 'react';
import { MAX_PLAYERS } from '../data/cards';
import { leaveRoom, sendMove, watchInfo, watchView, type RoomInfo, type View } from '../net/rooms';
import { Lobby } from './Lobby';
import type { ChangeSettings, Settings } from './settings';
import { Table } from './Table';
import type { Toast } from './useMatch';

export function GuestRoom({ settings, change, roomKey, uid, onExit, onSettings }: {
  settings: Settings;
  change: ChangeSettings;
  roomKey: string;
  uid: string;
  onExit: (message?: string) => void;
  onSettings: () => void;
}) {
  const [info, setInfo] = useState<RoomInfo | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seen = useRef(0);

  useEffect(
    () => watchInfo(roomKey, (next) => (next ? setInfo(next) : onExit('The host closed the lobby.'))),
    [roomKey, onExit],
  );

  useEffect(
    () =>
      watchView(roomKey, uid, (next) => {
        setView(next);
        const fresh = next?.toasts.filter((t) => t.key > seen.current) ?? [];
        if (fresh.length === 0) return;
        seen.current = fresh[fresh.length - 1].key;
        setToasts((list) => [...list, ...fresh]);
      }),
    [roomKey, uid],
  );

  const leave = () => {
    void leaveRoom(roomKey, uid);
    onExit();
  };

  if (view) {
    return (
      <Table
        state={view.state}
        myId={uid}
        toasts={toasts}
        error={view.error}
        settings={settings}
        change={change}
        botTurn={false}
        onPlay={(move) => void sendMove(roomKey, uid, move)}
        onSkip={() => {}}
        onDismiss={() => setToasts((list) => list.slice(1))}
        onLeave={leave}
      />
    );
  }

  const seats = info?.seats.length ? info.seats : Array.from({ length: MAX_PLAYERS }, () => ({ id: '', name: '' }));
  return (
    <>
      {info?.status === 'playing' && <p className="banner">A match is in progress. You can join the next one.</p>}
      <Lobby
        settings={settings}
        change={change}
        roomKey={roomKey}
        isPublic={false}
        seats={seats}
        host={false}
        seated
        onPublic={() => {}}
        onSeat={() => {}}
        onBot={() => {}}
        onStart={() => {}}
        onBack={leave}
        onSettings={onSettings}
      />
    </>
  );
}
