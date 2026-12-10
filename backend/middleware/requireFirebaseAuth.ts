import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getFirebaseAdminContext } from '../firebaseAdmin.ts';

export interface VerifiedAuthIdentity {
  uid: string;
  email: string;
  signInProvider: 'google.com';
}

export interface AuthenticatedRequest extends Request {
  auth?: VerifiedAuthIdentity;
  firebaseUser?: DecodedIdToken;
}

export interface RequireFirebaseAuthDeps {
  getContext?: typeof getFirebaseAdminContext;
}

function isIamOrAdminInfraError(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'auth/insufficient-permission' ||
    code === 'app/invalid-credential' ||
    /PERMISSION_DENIED|insufficient permission|Could not load the default credentials/i.test(msg)
  );
}

export function createRequireFirebaseAuth(deps: RequireFirebaseAuthDeps = {}) {
  const getContext = deps.getContext || getFirebaseAdminContext;

  return async function requireFirebaseAuthMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        ok: false,
        error: 'Cabeçalho Authorization Bearer token ausente.',
      });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      res.status(401).json({
        ok: false,
        error: 'Token Firebase ID vazio.',
      });
      return;
    }

    const { auth, initError } = getContext();
    if (!auth) {
      res.status(503).json({
        ok: false,
        error: `Firebase Admin indisponível: ${initError || 'não inicializado'}`,
      });
      return;
    }

    try {
      const decoded = await auth.verifyIdToken(idToken, true);
      const uid = typeof decoded.uid === 'string' ? decoded.uid.trim() : '';
      const email = typeof decoded.email === 'string' ? decoded.email.trim() : '';
      const signInProvider = decoded.firebase?.sign_in_provider;

      if (!uid) {
        res.status(401).json({
          ok: false,
          error: 'Token Firebase sem identificador de utilizador (uid).',
        });
        return;
      }

      if (!email || decoded.email_verified !== true) {
        res.status(403).json({
          ok: false,
          error: 'Conta com e-mail Google verificado é obrigatória.',
        });
        return;
      }

      if (signInProvider !== 'google.com') {
        res.status(403).json({
          ok: false,
          error: 'Autenticação obrigatória com conta Google (provider google.com).',
        });
        return;
      }

      req.auth = {
        uid,
        email,
        signInProvider: 'google.com',
      };
      req.firebaseUser = decoded;
      next();
    } catch (err) {
      if (isIamOrAdminInfraError(err)) {
        res.status(503).json({
          ok: false,
          error: 'Serviço de validação de sessão Firebase Admin temporariamente indisponível.',
        });
        return;
      }

      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
      const isRevoked =
        code === 'auth/id-token-revoked' || code === 'auth/user-disabled';

      res.status(401).json({
        ok: false,
        error: isRevoked
          ? 'Sessão Google revogada ou desativada. Inicie sessão novamente com Google.'
          : err instanceof Error
            ? `Token Firebase inválido ou expirado: ${err.message}`
            : 'Token Firebase inválido.',
      });
    }
  };
}

export const requireFirebaseAuth = createRequireFirebaseAuth();
