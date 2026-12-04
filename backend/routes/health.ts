import { Router, type NextFunction, type Response } from 'express';
import { ensureFirebaseAuthorizedDomains, getFirebaseAdminContext } from '../firebaseAdmin.ts';
import {
  requireFirebaseAuth,
  type AuthenticatedRequest,
} from '../middleware/requireFirebaseAuth.ts';
import { requirePlatformAdmin } from '../middleware/requirePlatformAdmin.ts';

export interface HealthRouterDeps {
  authenticate?: (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => void | Promise<void>;
  authorizeAdmin?: (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => void | Promise<void>;
  ensureAuthDomains?: typeof ensureFirebaseAuthorizedDomains;
}

export function createHealthRouter(deps: HealthRouterDeps = {}): Router {
  const router = Router();
  const authenticate = deps.authenticate || requireFirebaseAuth;
  const authorizeAdmin = deps.authorizeAdmin || requirePlatformAdmin;
  const ensureAuthDomains = deps.ensureAuthDomains || ensureFirebaseAuthorizedDomains;

  router.get('/', async (_req, res) => {
    const ctx = getFirebaseAdminContext();
    let firestoreReachable = false;

    if (ctx.db && ctx.hasExplicitCredentials) {
      try {
        await ctx.db.collection('_health').doc('ping').get();
        firestoreReachable = true;
      } catch {
        firestoreReachable = false;
      }
    }

    res.status(200).json({
      ok: true,
      service: 'sila-billing-backend',
      platform: 'SILA-Billing',
      architecture: 'multitenant-isolated',
      status: 'online',
      firestoreReachable,
      timestamp: new Date().toISOString(),
    });
  });

  router.post(
    '/ensure-auth-domains',
    authenticate,
    authorizeAdmin,
    async (_req, res) => {
      const result = await ensureAuthDomains();
      res.status(result.ok ? 200 : 202).json(result);
    }
  );

  return router;
}

export const healthRouter = createHealthRouter();

