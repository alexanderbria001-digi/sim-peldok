import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import * as Crypto from 'expo-crypto';
import { createFirebaseAuth } from './firebase-auth';

export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
};

export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = createFirebaseAuth(app);
export const db = getFirestore(app);

const authEmulator = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST?.trim();
const firestoreEmulator = process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST?.trim();
if (authEmulator) connectAuthEmulator(auth, authEmulator.startsWith('http') ? authEmulator : `http://${authEmulator}`, { disableWarnings: true });
if (firestoreEmulator) {
  const [host, rawPort] = firestoreEmulator.replace(/^https?:\/\//, '').split(':');
  connectFirestoreEmulator(db, host, Number(rawPort || 8080));
}

const configuredAppUrl = process.env.EXPO_PUBLIC_APP_URL?.trim().replace(/\/$/, '');
const browserOrigin = typeof window !== 'undefined' ? window.location?.origin : undefined;
export const emailActionUrl = configuredAppUrl
  ? `${configuredAppUrl}/auth-action`
  : browserOrigin ? `${browserOrigin}/auth-action` : undefined;

export async function createTemporaryPassword() {
  const bytes = await Crypto.getRandomBytesAsync(32);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createSecondaryFirebaseApp() {
  const secondaryApp = initializeApp(firebaseConfig, `simpel-admin-${Crypto.randomUUID()}`);
  const secondaryAuth = createFirebaseAuth(secondaryApp);
  const secondaryDb = getFirestore(secondaryApp);
  if (authEmulator) connectAuthEmulator(secondaryAuth, authEmulator.startsWith('http') ? authEmulator : `http://${authEmulator}`, { disableWarnings: true });
  if (firestoreEmulator) {
    const [host, rawPort] = firestoreEmulator.replace(/^https?:\/\//, '').split(':');
    connectFirestoreEmulator(secondaryDb, host, Number(rawPort || 8080));
  }
  return { app: secondaryApp, auth: secondaryAuth, db: secondaryDb };
}

