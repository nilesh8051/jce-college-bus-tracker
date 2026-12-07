import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { Auth, getAuth, initializeAuth, Persistence } from 'firebase/auth';
import { Database, getDatabase } from 'firebase/database';
import { FIREBASE_CONFIG } from './config';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Database | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  cachedApp = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  return cachedApp;
}

/**
 * Initializes Firebase Auth safely. In React Native, pass AsyncStorage via
 * initFirebaseAuthForReactNative so login sessions persist across restarts.
 */
export function initFirebaseAuth(persistence?: Persistence): Auth {
  if (cachedAuth) return cachedAuth;
  const app = getFirebaseApp();
  if (persistence) {
    try {
      cachedAuth = initializeAuth(app, { persistence });
      return cachedAuth;
    } catch {
      cachedAuth = getAuth(app);
      return cachedAuth;
    }
  }
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export function initFirebaseAuthForReactNative(asyncStorage: unknown): Auth {
  const authNs = FirebaseAuth as unknown as {
    getReactNativePersistence?: (storage: unknown) => Persistence;
  };
  const persistence =
    typeof authNs.getReactNativePersistence === 'function'
      ? authNs.getReactNativePersistence(asyncStorage)
      : undefined;
  return initFirebaseAuth(persistence);
}

export function getFirebaseAuth(): Auth {
  return initFirebaseAuth();
}

export function getFirebaseDb(): Database {
  if (cachedDb) return cachedDb;
  cachedDb = getDatabase(getFirebaseApp());
  return cachedDb;
}
