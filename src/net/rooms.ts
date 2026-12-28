// Online lobbies. The host's device runs the game; guests send moves and receive only their own view.
import type { GameState } from '../types/game';
import type { Toast } from '../ui/useMatch';
import { erase, eraseOnDisconnect, read, signIn, watch, write } from './store';

export interface Listing {
  key: string;
  hostUid: string;
  hostName: string;
  players: number;
  updated: number;
}

export interface RoomInfo {
  status: 'open' | 'playing';
  /** Seat by seat: a person's id, "bot", or "" when empty. */
  seats: { id: string; name: string }[];
}

export interface Member {
  id: string;
  name: string;
}

export interface View {
  state: GameState;
  toasts: Toast[];
  error: string;
}

const room = (key: string) => `rooms/${key}`;
const listing = (key: string) => `publicLobbies/${key}`;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const STALE = 2 * 60 * 60 * 1000;

export const cleanKey = (text: string): string => {
  const key = text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return key.length === 6 ? `${key.slice(0, 3)}-${key.slice(3)}` : '';
};

function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return cleanKey([...bytes].map((b) => LETTERS[b % LETTERS.length]).join(''));
}

/** Gives up after a while so a database that never answers does not freeze the screen. */
function soon<T>(work: Promise<T>): Promise<T> {
  return Promise.race([work, new Promise<T>((_, fail) => setTimeout(() => fail(new Error('timeout')), 8000))]);
}

export async function createRoom(): Promise<{ key: string; uid: string }> {
  const uid = await soon(signIn());
  const key = newKey();
  await soon(write(`${room(key)}/hostUid`, uid));
  await soon(write(`${room(key)}/info`, { status: 'open', seats: '[]' }));
  await eraseOnDisconnect(`${room(key)}/info`);
  await eraseOnDisconnect(listing(key));
  return { key, uid };
}

export async function publishRoom(key: string, info: RoomInfo): Promise<void> {
  await write(`${room(key)}/info`, { status: info.status, seats: JSON.stringify(info.seats) });
}

export async function publishListing(key: string, entry: Omit<Listing, 'key' | 'updated'> | null): Promise<void> {
  if (entry) await write(listing(key), { ...entry, updated: Date.now() });
  else await erase(listing(key));
}

export async function closeRoom(key: string): Promise<void> {
  for (const path of [listing(key), `${room(key)}/info`, `${room(key)}/views`, `${room(key)}/moves`, `${room(key)}/members`, `${room(key)}/hostUid`]) {
    await erase(path).catch(() => {});
  }
}

export function watchListings(onList: (list: Listing[]) => void, onError: () => void): () => void {
  let stop = () => {};
  let cancelled = false;
  soon(signIn()).then(() => {
    if (cancelled) return;
    stop = watch('publicLobbies', (value) => {
      const all = Object.entries((value ?? {}) as Record<string, Omit<Listing, 'key'>>).map(([key, entry]) => ({ key, ...entry }));
      onList(all.filter((l) => Date.now() - l.updated < STALE).sort((a, b) => b.updated - a.updated));
    }, onError);
  }, onError);
  return () => {
    cancelled = true;
    stop();
  };
}

export const watchMembers = (key: string, onMembers: (members: Member[]) => void) =>
  watch(`${room(key)}/members`, (value) =>
    onMembers(Object.entries((value ?? {}) as Record<string, { name: string }>).map(([id, m]) => ({ id, name: String(m.name) }))),
  );

export const sendView = (key: string, uid: string, view: View) => write(`${room(key)}/views/${uid}`, JSON.stringify(view));
export const clearViews = (key: string) => erase(`${room(key)}/views`);

export const watchMoves = (key: string, onMoves: (moves: Record<string, string>) => void) =>
  watch(`${room(key)}/moves`, (value) => onMoves((value ?? {}) as Record<string, string>));

export async function joinRoom(key: string, name: string): Promise<string> {
  const uid = await soon(signIn());
  const info = await soon(read(`${room(key)}/info`));
  if (!info) throw new Error('No lobby has that key.');
  await soon(write(`${room(key)}/members/${uid}`, { name }));
  await eraseOnDisconnect(`${room(key)}/members/${uid}`);
  return uid;
}

export async function leaveRoom(key: string, uid: string): Promise<void> {
  await erase(`${room(key)}/members/${uid}`).catch(() => {});
}

export const watchInfo = (key: string, onInfo: (info: RoomInfo | null) => void) =>
  watch(`${room(key)}/info`, (value) => {
    const info = value as { status: RoomInfo['status']; seats: string } | null;
    onInfo(info ? { status: info.status, seats: JSON.parse(info.seats) } : null);
  });

export const watchView = (key: string, uid: string, onView: (view: View | null) => void) =>
  watch(`${room(key)}/views/${uid}`, (value) => onView(value ? (JSON.parse(value as string) as View) : null));

export const sendMove = (key: string, uid: string, move: unknown) =>
  write(`${room(key)}/moves/${uid}`, JSON.stringify({ n: Date.now(), move }));
