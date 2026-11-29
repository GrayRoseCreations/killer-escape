import { get, push, ref, set } from 'firebase/database';
import type { Player } from '../types/game';
import { ensureAnonymousUser, rtdb } from './firebase';

function database() {
  if (!rtdb) throw new Error('Online rooms are unavailable until Firebase is configured.');
  return rtdb;
}

function createPlayer(uid: string, name: string, seatId: string): Player {
  const normalizedName = name.trim().slice(0, 24);
  if (!normalizedName) throw new Error('Enter a player name first.');
  return {
    id: uid,
    name: normalizedName,
    avatar: '',
    isBot: false,
    hand: [],
    corpsePile: [],
    status: 'ALIVE',
    seatId,
    isHidden: false,
  };
}

export async function createRoom(name: string) {
  const user = await ensureAnonymousUser();
  const db = database();
  const roomRef = push(ref(db, 'rooms'));
  if (!roomRef.key) throw new Error('Could not generate a room code.');
  const player = createPlayer(user.uid, name, 'seat_1');
  await set(roomRef, {
    hostUid: user.uid,
    createdAt: Date.now(),
    seats: { [user.uid]: player },
  });
  return { roomId: roomRef.key, playerId: user.uid };
}

export async function joinRoom(roomId: string, name: string) {
  const user = await ensureAnonymousUser();
  const db = database();
  const normalizedRoomId = roomId.trim();
  if (!normalizedRoomId) throw new Error('Enter a room code.');
  const [hostSnapshot, seatsSnapshot, publicStateSnapshot] = await Promise.all([
    get(ref(db, `rooms/${normalizedRoomId}/hostUid`)),
    get(ref(db, `rooms/${normalizedRoomId}/seats`)),
    get(ref(db, `rooms/${normalizedRoomId}/publicState`)),
  ]);
  if (!hostSnapshot.exists()) throw new Error('That room does not exist.');
  const seats = seatsSnapshot.val() as Record<string, Player> | null;
  if (seats?.[user.uid]) return { roomId: normalizedRoomId, playerId: user.uid };
  if (publicStateSnapshot.exists()) throw new Error('That match has already started.');
  if (!seats || Object.keys(seats).length >= 8) throw new Error('That room is full.');
  const seatId = `seat_${Date.now()}`;
  await set(ref(db, `rooms/${normalizedRoomId}/seats/${user.uid}`), createPlayer(user.uid, name, seatId));
  return { roomId: normalizedRoomId, playerId: user.uid };
}
