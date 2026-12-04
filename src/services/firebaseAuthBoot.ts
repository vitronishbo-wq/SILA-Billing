import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  reauthenticateWithPopup,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function extractFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1]!.toLowerCase() : '';
}

export function isUnauthorizedDomainError(err: unknown): boolean {
  const code = extractFirebaseErrorCode(err);
  if (code === 'auth/unauthorized-domain') return true;
  const msg = err instanceof Error ? err.message : String(err || '');
  return msg.toLowerCase().includes('unauthorized-domain') || msg.toLowerCase().includes('not authorized for oauth');
}

export function formatFirebaseAuthErrorPt(err: unknown, autoAuthorized = false): string {
  const host = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'silabilling.web.app';
  const code = extractFirebaseErrorCode(err);

  if (isUnauthorizedDomainError(err)) {
    if (autoAuthorized) {
      return `O domínio "${host}" acabou de ser autorizado automaticamente no Firebase Authentication pelo servidor. Aguarde cerca de 15 segundos e clique novamente no botão de autenticação.`;
    }
    return `O domínio "${host}" ainda não consta nos domínios OAuth autorizados do Firebase. No Console Firebase (projeto gen-lang-client-0982515821) aceda a Authentication → Settings → Domínios autorizados e adicione "${host}".`;
  }

  if (code === 'auth/popup-blocked') {
    return 'A janela de login Google foi bloqueada pelo navegador. Permita janelas pop-up para este endereço na barra do navegador e clique novamente.';
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'A janela de autenticação Google foi fechada antes de concluir o acesso.';
  }

  if (code === 'auth/network-request-failed') {
    return 'Falha de ligação à rede durante a autenticação Google. Verifique o acesso à internet e tente novamente.';
  }

  return err instanceof Error ? err.message : 'Não foi possível concluir a autenticação Google.';
}

function isTopLevelWindow(): boolean {
  try {
    return typeof window !== 'undefined' && window.self === window.top;
  } catch {
    return false;
  }
}

export async function consumeGoogleRedirectResult() {
  if (!isTopLevelWindow()) return null;
  return getRedirectResult(auth);
}

export async function signInWithGoogle() {
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    if (
      isTopLevelWindow() &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function reauthenticateWithGoogle() {
  if (!auth.currentUser) {
    return signInWithGoogle();
  }
  try {
    return await reauthenticateWithPopup(auth.currentUser, googleProvider);
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    if (code === 'auth/user-mismatch') {
      return signInWithPopup(auth, googleProvider);
    }
    throw err;
  }
}

export async function signOutFirebase() {
  return signOut(auth);
}
