import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/youtube.readonly');
googleProvider.setCustomParameters({ prompt: 'select_account', include_granted_scopes: 'true' });

const GOOGLE_YT_TOKEN_KEY = 'apu_google_yt_access_token';
const GOOGLE_YT_TOKEN_EXP_KEY = 'apu_google_yt_token_exp';

export function getStoredGoogleYouTubeToken(): string | null {
  try {
    const token =
      sessionStorage.getItem(GOOGLE_YT_TOKEN_KEY) || localStorage.getItem(GOOGLE_YT_TOKEN_KEY);
    const exp = Number(
      sessionStorage.getItem(GOOGLE_YT_TOKEN_EXP_KEY) ||
        localStorage.getItem(GOOGLE_YT_TOKEN_EXP_KEY) ||
        '0'
    );
    if (token && exp > Date.now()) {
      return token;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function clearStoredGoogleYouTubeToken(): void {
  try {
    sessionStorage.removeItem(GOOGLE_YT_TOKEN_KEY);
    sessionStorage.removeItem(GOOGLE_YT_TOKEN_EXP_KEY);
    localStorage.removeItem(GOOGLE_YT_TOKEN_KEY);
    localStorage.removeItem(GOOGLE_YT_TOKEN_EXP_KEY);
  } catch {
    // ignore
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  try {
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      const expStr = String(Date.now() + 55 * 60 * 1000);
      sessionStorage.setItem(GOOGLE_YT_TOKEN_KEY, credential.accessToken);
      sessionStorage.setItem(GOOGLE_YT_TOKEN_EXP_KEY, expStr);
      localStorage.setItem(GOOGLE_YT_TOKEN_KEY, credential.accessToken);
      localStorage.setItem(GOOGLE_YT_TOKEN_EXP_KEY, expStr);
    }
  } catch {
    // ignore credential storage issues
  }
  return result;
}

export async function signOutAccount() {
  clearStoredGoogleYouTubeToken();
  return signOut(auth);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
