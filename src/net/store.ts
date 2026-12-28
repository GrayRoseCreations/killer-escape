// The only file that talks to the Firebase database. Tests and previews swap it out.
import { get, onDisconnect, onValue, ref, remove, set } from 'firebase/database';
import { auth, ensureAnonymousUser, firebaseConfigured, rtdb } from '../lib/firebase';

export const onlineAvailable = firebaseConfigured;

const at = (path: string) => {
  if (!rtdb) throw new Error('Online play is not set up.');
  return ref(rtdb, path);
};

export async function signIn(): Promise<string> {
  await auth?.authStateReady();
  return (await ensureAnonymousUser()).uid;
}

export const write = (path: string, value: unknown): Promise<void> => set(at(path), value);
export const erase = (path: string): Promise<void> => remove(at(path));
export const read = async (path: string): Promise<unknown> => (await get(at(path))).val();

export function watch(path: string, onData: (value: unknown) => void, onError: () => void = () => {}) {
  return onValue(at(path), (snapshot) => onData(snapshot.val()), onError);
}

/** Removes the path if this player's connection drops. */
export const eraseOnDisconnect = (path: string): Promise<void> => onDisconnect(at(path)).remove();
