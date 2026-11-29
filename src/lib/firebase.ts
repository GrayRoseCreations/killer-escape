import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const placeholderPattern = /(?:placeholder|example|your[_\s-]|change[_\s-]?me|<[^>]+>|\.\.\.|1234567890|abcdef123)/i;

function isConfiguredValue(value: string | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !placeholderPattern.test(value);
}

function hasValidDatabaseUrl(value: string | undefined): boolean {
  if (!isConfiguredValue(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      (url.hostname.endsWith('.firebaseio.com') || url.hostname.endsWith('.firebasedatabase.app'));
  } catch {
    return false;
  }
}

export const firebaseConfigured =
  Object.values(config).every(isConfiguredValue) && hasValidDatabaseUrl(config.databaseURL);
const app = firebaseConfigured
  ? getApps().length > 0
    ? getApp()
    : initializeApp(config)
  : null;

export const auth = app ? getAuth(app) : null;
export const rtdb = app ? getDatabase(app) : null;

export async function ensureAnonymousUser() {
  if (!auth) throw new Error('Firebase is not configured. Add the Firebase values to .env.local.');
  if (auth.currentUser) return auth.currentUser;
  const credential = await signInAnonymously(auth);
  return credential.user;
}
