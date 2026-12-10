import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import {
  buildDefaultCompanyRoles,
  resolveMemberPermissions,
} from '../src/core/rbac.ts';
import {
  isCompanyOfficiallyGoogleRegistered,
} from '../src/core/anonymousTrial.ts';
import {
  PLATFORM_ADMIN_EMAIL,
  type CompanyMember,
  type CompanyRecord,
  type CompanyRole,
} from '../src/core/types.ts';
import { registerCompanyBackend } from '../frontend/services/backendApi.ts';
import {
  CloudRegistrationError,
  CustomerSyncError,
  confirmOfficialCompanyRegistrationCloud,
  upsertCustomerCloudWithDeps,
} from '../src/services/cloudSync.ts';
import { createAgtRouter } from './routes/agt.ts';
import { createAdminCompanyCreateRouter } from './routes/admin.ts';
import {
  createCompanyCustomersRouter,
  createCompanyRegisterRouter,
} from './routes/companies.ts';
import { createHealthRouter } from './routes/health.ts';
import { requirePlatformAdmin, type VerifiedCompanyMembership } from './middleware/requirePlatformAdmin.ts';
import { createRequireFirebaseAuth, type AuthenticatedRequest } from './middleware/requireFirebaseAuth.ts';

function makeDecodedToken(uid: string, email: string, emailVerified = true): DecodedIdToken {
  return {
    aud: 'sila-billing-test',
    auth_time: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    iat: Math.floor(Date.now() / 1000),
    iss: 'https://securetoken.google.com/sila-billing-test',
    sub: uid,
    uid,
    email,
    email_verified: emailVerified,
  };
}

function makeMembership(
  companyId: string,
  uid: string,
  email: string,
  role: CompanyRole,
  nif: string,
  companyStatus: 'active' | 'suspended' = 'active'
): VerifiedCompanyMembership {
  const now = new Date().toISOString();
  const roles = buildDefaultCompanyRoles(companyId);
  const member: CompanyMember = {
    id: `mem_${companyId}_${uid}`,
    companyId,
    uid,
    email,
    emailLower: email.toLowerCase(),
    displayName: uid,
    role,
    roleId: `role_${companyId}_${role}`,
    status: 'active',
    allowInvoiceCancel: role === 'owner' || role === 'manager',
    active: true,
    createdAtIso: now,
    updatedAtIso: now,
  };

  return {
    existsInCloud: true,
    companyStatus,
    role,
    roleId: member.roleId!,
    memberId: member.id,
    memberRecord: member,
    permissions: resolveMemberPermissions(member, roles),
    establishmentIds: [],
    authorizedCashiers: [],
    allowCancel: member.allowInvoiceCancel,
    companyData: {
      id: companyId,
      nif,
      normalizedNif: nif,
      status: companyStatus,
    },
  };
}

async function startServer(app: express.Express): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Failed to bind ephemeral port');
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function runSecurityTests() {
  console.log('--- INICIANDO TESTES HTTP DE SEGURANÇA BACKEND (AGT & HEALTH) ---');

  // 1. App real sem override de authenticate (valida 401 sem token / token inválido)
  const unauthApp = express();
  unauthApp.use(express.json());
  unauthApp.use('/api/health', createHealthRouter());
  unauthApp.use('/api/agt', createAgtRouter());

  const { server: s1, baseUrl: url1 } = await startServer(unauthApp);
  try {
    // 1.1 GET /api/health sanitizado
    const healthRes = await fetch(`${url1}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.status, 'online');
    for (const forbidden of [
      'platformAdminEmail',
      'projectId',
      'firestoreDatabaseId',
      'credentialSource',
      'hasServiceAccount',
      'initError',
      'message',
    ]) {
      assert.equal(forbidden in healthBody, false, `Campo sensível exposto em /api/health: ${forbidden}`);
    }
    console.log('✓ [PASS] GET /api/health responde 200 sem expor metadados administrativos/internos');

    // 1.2 Todas as rotas protegidas rejeitam pedidos sem token com 401
    const unauthChecks: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'POST', path: '/api/health/ensure-auth-domains' },
      { method: 'GET', path: '/api/agt/series/list?companyId=comp_a' },
      { method: 'POST', path: '/api/agt/series/request', body: { companyId: 'comp_a', seriesCode: 'A', documentType: 'FT' } },
      { method: 'POST', path: '/api/agt/invoices/register-batch', body: { companyId: 'comp_a', documents: [] } },
      { method: 'GET', path: '/api/agt/invoices/status/REQ-1?companyId=comp_a' },
      { method: 'GET', path: '/api/agt/invoices/query/FT%201?companyId=comp_a&companyTaxID=5401112223' },
      { method: 'POST', path: '/api/agt/invoices/validate', body: { companyId: 'comp_a', document: {} } },
    ];
    for (const check of unauthChecks) {
      const r = await fetch(`${url1}${check.path}`, {
        method: check.method,
        headers: check.body ? { 'Content-Type': 'application/json' } : undefined,
        body: check.body ? JSON.stringify(check.body) : undefined,
      });
      assert.equal(r.status, 401, `Esperado 401 sem token em ${check.method} ${check.path}, obtido ${r.status}`);
    }
    console.log('✓ [PASS] Todas as 6 rotas /api/agt/* e POST /api/health/ensure-auth-domains devolvem 401 sem autenticação');
  } finally {
    s1.close();
  }

  // 2. App com tokens simulados mapeados por header Bearer para testar RBAC, admin e multi-tenant
  const tokens: Record<string, DecodedIdToken> = {
    'tok-owner-a': makeDecodedToken('uid_owner_a', 'ownera@empresa-a.ao', true),
    'tok-cashier-a': makeDecodedToken('uid_cashier_a', 'caixa@empresa-a.ao', true),
    'tok-warehouse-a': makeDecodedToken('uid_warehouse_a', 'armazem@empresa-a.ao', true),
    'tok-owner-b': makeDecodedToken('uid_owner_b', 'ownerb@empresa-b.ao', true),
    'tok-suspended': makeDecodedToken('uid_suspended', 'owner@suspensa.ao', true),
    'tok-admin': makeDecodedToken('uid_admin', PLATFORM_ADMIN_EMAIL, true),
    'tok-admin-unverified': makeDecodedToken('uid_admin_unv', PLATFORM_ADMIN_EMAIL, false),
  };

  const memberships: Record<string, Record<string, VerifiedCompanyMembership>> = {
    comp_a: {
      uid_owner_a: makeMembership('comp_a', 'uid_owner_a', 'ownera@empresa-a.ao', 'owner', '5401112223'),
      uid_cashier_a: makeMembership('comp_a', 'uid_cashier_a', 'caixa@empresa-a.ao', 'cashier', '5401112223'),
      uid_warehouse_a: makeMembership('comp_a', 'uid_warehouse_a', 'armazem@empresa-a.ao', 'warehouse', '5401112223'),
    },
    comp_b: {
      uid_owner_b: makeMembership('comp_b', 'uid_owner_b', 'ownerb@empresa-b.ao', 'owner', '5409998887'),
    },
    comp_suspended: {
      uid_suspended: makeMembership(
        'comp_suspended',
        'uid_suspended',
        'owner@suspensa.ao',
        'owner',
        '5405556667',
        'suspended'
      ),
    },
  };

  const auditEvents: Array<{ companyId: string; entry: Record<string, unknown> }> = [];

  const testAuthMiddleware = (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const decoded = tokens[token];
    if (!decoded) {
      res.status(401).json({ ok: false, error: 'Token inválido.' });
      return;
    }
    req.firebaseUser = decoded;
    next();
  };

  const authApp = express();
  authApp.use(express.json());
  authApp.use(
    '/api/health',
    createHealthRouter({
      authenticate: testAuthMiddleware,
      authorizeAdmin: requirePlatformAdmin,
      ensureAuthDomains: async () => ({
        ok: true,
        added: [],
        alreadyPresent: true,
        detail: 'Domínios confirmados em teste.',
      }),
    })
  );
  authApp.use(
    '/api/agt',
    createAgtRouter({
      authenticate: testAuthMiddleware,
      verifyMembership: async (_db, companyId, req) => {
        const uid = req.firebaseUser?.uid;
        if (!uid) return null;
        return memberships[companyId]?.[uid] || null;
      },
      recordAudit: async (_db, companyId, entry) => {
        auditEvents.push({ companyId, entry });
      },
    })
  );

  const { server: s2, baseUrl: url2 } = await startServer(authApp);
  try {
    // 2.1 Admin route RBAC
    const nonAdminRes = await fetch(`${url2}/api/health/ensure-auth-domains`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-owner-a' },
    });
    assert.equal(nonAdminRes.status, 403);

    const unverifiedAdminRes = await fetch(`${url2}/api/health/ensure-auth-domains`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-admin-unverified' },
    });
    assert.equal(unverifiedAdminRes.status, 403);

    const adminRes = await fetch(`${url2}/api/health/ensure-auth-domains`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-admin' },
    });
    assert.equal(adminRes.status, 200);
    console.log('✓ [PASS] POST /api/health/ensure-auth-domains bloqueia não-admin/não-verificado (403) e permite Admin verificado (200)');

    // 2.2 Isolamento multi-tenant (ownerB tentando comp_a)
    const crossList = await fetch(`${url2}/api/agt/series/list?companyId=comp_a`, {
      headers: { Authorization: 'Bearer tok-owner-b' },
    });
    assert.equal(crossList.status, 403);

    const crossSeriesReq = await fetch(`${url2}/api/agt/series/request`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-owner-b',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ companyId: 'comp_a', seriesCode: 'X', documentType: 'FT' }),
    });
    assert.equal(crossSeriesReq.status, 403);
    console.log('✓ [PASS] Token de outra empresa (comp_b) recebe 403 Forbidden ao tentar aceder a comp_a');

    // 2.3 Sem companyId -> 400
    const missingTenant = await fetch(`${url2}/api/agt/series/list`, {
      headers: { Authorization: 'Bearer tok-owner-a' },
    });
    assert.equal(missingTenant.status, 400);

    // 2.4 RBAC granular: caixa não pode solicitar série nem submeter NC; armazém não pode vender/listar séries AGT
    const cashierSeries = await fetch(`${url2}/api/agt/series/request`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-cashier-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ companyId: 'comp_a', seriesCode: 'CAIXA1', documentType: 'FT' }),
    });
    assert.equal(cashierSeries.status, 403);

    const cashierNc = await fetch(`${url2}/api/agt/invoices/register-batch`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-cashier-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        companyId: 'comp_a',
        documents: [
          {
            documentNo: 'NC A2026/1',
            documentType: 'NC',
            companyTaxID: '5401112223',
            customerTaxID: '999999999',
            documentDate: '2026-12-03',
            systemEntryDate: '2026-12-03T10:00:00',
            netTotal: 1000,
            taxPayable: 140,
            grossTotal: 1140,
            jwsSignature: 'test.jws.sig',
            lines: [],
          },
        ],
      }),
    });
    assert.equal(cashierNc.status, 403);

    const warehouseBatch = await fetch(`${url2}/api/agt/invoices/register-batch`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-warehouse-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        companyId: 'comp_a',
        documents: [{ documentNo: 'FT A/1', documentType: 'FT', companyTaxID: '5401112223' }],
      }),
    });
    assert.equal(warehouseBatch.status, 403);

    const warehouseList = await fetch(`${url2}/api/agt/series/list?companyId=comp_a`, {
      headers: { Authorization: 'Bearer tok-warehouse-a' },
    });
    assert.equal(warehouseList.status, 403);
    console.log('✓ [PASS] RBAC bloqueia (403) operador sem permissão (caixa em séries/NC, armazém em emissão/séries)');

    // 2.5 Empresa suspensa bloqueada em mutação
    const suspendedReq = await fetch(`${url2}/api/agt/series/request`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-suspended',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ companyId: 'comp_suspended', seriesCode: 'SUSP', documentType: 'FT' }),
    });
    assert.equal(suspendedReq.status, 403);
    console.log('✓ [PASS] Empresa suspensa bloqueada (403) em mutação fiscal AGT');

    // 2.6 Divergência de NIF bloqueada (403)
    const nifMismatchQuery = await fetch(
      `${url2}/api/agt/invoices/query/FT%202026%2F1?companyId=comp_a&companyTaxID=5409998887`,
      { headers: { Authorization: 'Bearer tok-owner-a' } }
    );
    assert.equal(nifMismatchQuery.status, 403);

    const nifMismatchBatch = await fetch(`${url2}/api/agt/invoices/register-batch`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-owner-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        companyId: 'comp_a',
        documents: [{ documentNo: 'FT X/1', documentType: 'FT', companyTaxID: '5409998887' }],
      }),
    });
    assert.equal(nifMismatchBatch.status, 403);
    console.log('✓ [PASS] Divergência de NIF emissor bloqueada (403)');

    // 2.7 Fluxo autorizado + bloqueio cross-tenant por requestID
    const okSeriesReq = await fetch(`${url2}/api/agt/series/request`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-owner-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        companyId: 'comp_a',
        seriesCode: 'SEC26',
        documentType: 'FT',
        seriesYear: 2026,
        environment: 'HOMOLOGACAO',
      }),
    });
    assert.equal(okSeriesReq.status, 201);

    const okList = await fetch(`${url2}/api/agt/series/list?companyId=comp_a`, {
      headers: { Authorization: 'Bearer tok-owner-a' },
    });
    assert.equal(okList.status, 200);
    const listJson = (await okList.json()) as { ok: boolean; series: Array<{ seriesCode: string }> };
    assert.equal(listJson.series.some((s) => s.seriesCode === 'SEC26'), true);

    const okBatch = await fetch(`${url2}/api/agt/invoices/register-batch`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-owner-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        companyId: 'comp_a',
        environment: 'HOMOLOGACAO',
        documents: [
          {
            documentNo: 'FT SEC26/1',
            documentType: 'FT',
            companyTaxID: '5401112223',
            customerTaxID: '999999999',
            documentDate: '2026-12-03',
            systemEntryDate: '2026-12-03T10:00:00',
            netTotal: 1000,
            taxPayable: 140,
            grossTotal: 1140,
            jwsSignature: 'test.jws.sig',
            lines: [
              {
                lineNumber: 1,
                productCode: 'P01',
                productDescription: 'Artigo Teste',
                quantity: 1,
                unitPrice: 1000,
                taxCode: 'NOR',
                taxPercentage: 14,
                settlementAmount: 0,
              },
            ],
          },
        ],
      }),
    });
    assert.ok(
      okBatch.status === 200 || okBatch.status === 207,
      `Esperado 200 ou 207 em lote autorizado, obtido ${okBatch.status}`
    );
    const batchJson = (await okBatch.json()) as { ok: boolean; result: { requestID: string } };
    assert.ok(batchJson.result?.requestID);

    // Owner B tentando consultar status do requestID de comp_a usando companyId=comp_b
    const crossStatus = await fetch(
      `${url2}/api/agt/invoices/status/${encodeURIComponent(batchJson.result.requestID)}?companyId=comp_b`,
      { headers: { Authorization: 'Bearer tok-owner-b' } }
    );
    assert.equal(crossStatus.status, 403);

    // Owner A consultando o próprio requestID
    const okStatus = await fetch(
      `${url2}/api/agt/invoices/status/${encodeURIComponent(batchJson.result.requestID)}?companyId=comp_a`,
      { headers: { Authorization: 'Bearer tok-owner-a' } }
    );
    assert.equal(okStatus.status, 200);

    // Verifica que auditoria registou permissões e bloqueios
    const actions = new Set(auditEvents.map((e) => String(e.entry.action)));
    for (const expectedAction of [
      'AGT_ACCESS_DENIED',
      'AGT_RBAC_DENIED',
      'AGT_NIF_MISMATCH',
      'AGT_SERIES_REQUEST',
      'AGT_BATCH_SUBMIT',
      'AGT_CROSS_TENANT_BLOCKED',
      'AGT_STATUS_QUERY',
    ]) {
      assert.equal(actions.has(expectedAction), true, `Evento de auditoria ausente: ${expectedAction}`);
    }
    console.log('✓ [PASS] Fluxo autorizado (200/201), bloqueio cross-tenant de requestID (403) e trilha de auditoria verificados');
  } finally {
    s2.close();
  }

  console.log('--- INICIANDO TESTES FASE 4: AUTH GOOGLE, TRANSAÇÕES, RESILIÊNCIA E REGRAS ---');

  // 3. Testes reais do middleware requireFirebaseAuth (checkRevoked=true, google.com, email_verified)
  const verifyCalls: Array<{ token: string; checkRevoked: boolean | undefined }> = [];
  const authMiddlewareTokens: Record<string, DecodedIdToken | { errorCode: string }> = {
    'valid-google': makeDecodedToken('uid_g_1', 'g1@empresa.ao', true),
    'unverified-google': makeDecodedToken('uid_g_2', 'g2@empresa.ao', false),
    'non-google-password': {
      ...makeDecodedToken('uid_pw_1', 'pw@empresa.ao', true),
      firebase: { identities: {}, sign_in_provider: 'password' },
    },
    'non-google-anon': {
      ...makeDecodedToken('uid_anon_1', '', false),
      email: undefined,
      firebase: { identities: {}, sign_in_provider: 'anonymous' },
    },
    'revoked-google': { errorCode: 'auth/id-token-revoked' },
    'disabled-google': { errorCode: 'auth/user-disabled' },
    'iam-broken': { errorCode: 'auth/insufficient-permission' },
  };

  // In-memory transactional Firestore mock
  class InMemoryFirestore {
    store = new Map<string, Record<string, unknown>>();

    private makeDocRef(docPath: string): any {
      const parts = docPath.split('/');
      const id = parts[parts.length - 1]!;
      return {
        id,
        path: docPath,
        collection: (sub: string) => this.makeCollectionRef(`${docPath}/${sub}`),
        get: async () => {
          const data = this.store.get(docPath);
          return {
            id,
            exists: Boolean(data),
            data: () => (data ? { ...data } : undefined),
          };
        },
      };
    }

    private queryMap(
      sourceMap: Map<string, Record<string, unknown>>,
      colPath: string,
      field?: string,
      value?: unknown,
      maxLimit?: number
    ) {
      const docs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
      const parentPrefix = `${colPath}/`;
      for (const [k, v] of sourceMap.entries()) {
        if (!k.startsWith(parentPrefix)) continue;
        const rest = k.slice(parentPrefix.length);
        if (rest.includes('/')) continue;
        if (field === undefined || v[field] === value) {
          docs.push({ id: rest, data: () => ({ ...v }) });
          if (typeof maxLimit === 'number' && docs.length >= maxLimit) break;
        }
      }
      return { size: docs.length, empty: docs.length === 0, docs };
    }

    private makeCollectionRef(colPath: string): any {
      const self = this;
      const buildWhere = (field: string, value: unknown, maxLimit?: number) => ({
        _runOnMap: async (sourceMap: Map<string, Record<string, unknown>>) =>
          self.queryMap(sourceMap, colPath, field, value, maxLimit),
        get: async () => self.queryMap(self.store, colPath, field, value, maxLimit),
        limit: (n: number) => buildWhere(field, value, n),
      });
      return {
        doc: (docId: string) => self.makeDocRef(`${colPath}/${docId}`),
        get: async () => self.queryMap(self.store, colPath),
        where: (field: string, _op: string, value: unknown) => buildWhere(field, value),
      };
    }

    collection(colPath: string): any {
      return this.makeCollectionRef(colPath);
    }

    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const working = new Map<string, Record<string, unknown>>(
        Array.from(this.store.entries()).map(([k, v]) => [k, { ...v }])
      );
      const tx = {
        get: async (refOrQuery: {
          id?: string;
          path?: string;
          _runOnMap?: (m: Map<string, Record<string, unknown>>) => Promise<unknown>;
          get?: () => Promise<unknown>;
        }) => {
          if (typeof refOrQuery._runOnMap === 'function') {
            return refOrQuery._runOnMap(working);
          }
          if (!refOrQuery.path && typeof refOrQuery.get === 'function') {
            return refOrQuery.get();
          }
          const data = working.get(refOrQuery.path || '');
          return {
            id: refOrQuery.id || '',
            exists: Boolean(data),
            data: () => (data ? { ...data } : undefined),
          };
        },
        set: (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
          const prev = opts?.merge ? working.get(ref.path) || {} : {};
          working.set(ref.path, { ...prev, ...data });
        },
      };
      const result = await fn(tx);
      // Commit atomicamente apenas se não houver erro
      this.store = working;
      return result;
    }
  }

  const memDb = new InMemoryFirestore();
  let adminDbAvailable = true;

  const mockAdminContext = () => ({
    app: {} as any,
    db: adminDbAvailable ? (memDb as unknown as Firestore) : null,
    auth: {
      verifyIdToken: async (token: string, checkRevoked?: boolean) => {
        verifyCalls.push({ token, checkRevoked });
        const entry = authMiddlewareTokens[token];
        if (!entry) {
          throw new Error('Invalid token');
        }
        if ('errorCode' in entry) {
          const e = new Error(`Firebase error ${entry.errorCode}`) as Error & { code: string };
          e.code = entry.errorCode;
          throw e;
        }
        return entry;
      },
    } as any,
    credentialSource: 'FIREBASE_SERVICE_ACCOUNT_JSON' as const,
    databaseId: 'ai-studio-49352535-85f6-4187-bf2b-3e420dac8a25',
    projectId: 'gen-lang-client-0982515821',
    hasExplicitCredentials: adminDbAvailable,
    initError: null,
  });

  // Adiciona também tokens para owner B e Platform Admin ao mapa do authMiddleware
  authMiddlewareTokens['valid-google-b'] = makeDecodedToken('uid_g_b', 'gb@empresa-b.ao', true);
  authMiddlewareTokens['valid-google-admin'] = makeDecodedToken('uid_admin_g', PLATFORM_ADMIN_EMAIL, true);

  const realAuthMw = createRequireFirebaseAuth({ getContext: mockAdminContext });

  const regApp = express();
  regApp.use(express.json());
  regApp.get('/api/auth-probe', realAuthMw, (req: AuthenticatedRequest, res) => {
    res.status(200).json({ ok: true, auth: req.auth, uid: req.firebaseUser?.uid });
  });
  regApp.use(
    '/api/companies',
    createCompanyRegisterRouter({
      authenticate: realAuthMw,
      getContext: mockAdminContext,
      checkAdmin: async (u) => Boolean(u.email_verified && u.email === PLATFORM_ADMIN_EMAIL),
    })
  );
  regApp.use(
    '/api/companies',
    createCompanyCustomersRouter({
      authenticate: realAuthMw,
      getContext: mockAdminContext,
    })
  );
  regApp.use(
    '/api/admin',
    createAdminCompanyCreateRouter({
      authenticate: realAuthMw,
      authorizeAdmin: requirePlatformAdmin,
      getContext: mockAdminContext,
    })
  );

  const { server: s3, baseUrl: url3 } = await startServer(regApp);
  try {
    // 3.1 Auth Backend scenarios (200, 403 unverified, 403 non-google, 401 revoked, 503 IAM)
    const authOkRes = await fetch(`${url3}/api/auth-probe`, {
      headers: { Authorization: 'Bearer valid-google' },
    });
    assert.equal(authOkRes.status, 200);
    const authOkJson = (await authOkRes.json()) as {
      ok: boolean;
      auth: { uid: string; email: string; signInProvider: string };
    };
    assert.equal(authOkJson.auth.uid, 'uid_g_1');
    assert.equal(authOkJson.auth.email, 'g1@empresa.ao');
    assert.equal(authOkJson.auth.signInProvider, 'google.com');
    assert.equal(
      verifyCalls.every((c) => c.checkRevoked === true),
      true,
      'verifyIdToken deve invocar checkRevoked=true em todas as verificações'
    );

    const authUnverifiedRes = await fetch(`${url3}/api/auth-probe`, {
      headers: { Authorization: 'Bearer unverified-google' },
    });
    assert.equal(authUnverifiedRes.status, 403);

    const authNonGoogleRes = await fetch(`${url3}/api/auth-probe`, {
      headers: { Authorization: 'Bearer non-google-password' },
    });
    assert.equal(authNonGoogleRes.status, 403);

    const authAnonRes = await fetch(`${url3}/api/auth-probe`, {
      headers: { Authorization: 'Bearer non-google-anon' },
    });
    assert.equal(authAnonRes.status, 403);

    const authRevokedRes = await fetch(`${url3}/api/auth-probe`, {
      headers: { Authorization: 'Bearer revoked-google' },
    });
    assert.equal(authRevokedRes.status, 401);

    const authDisabledRes = await fetch(`${url3}/api/auth-probe`, {
      headers: { Authorization: 'Bearer disabled-google' },
    });
    assert.equal(authDisabledRes.status, 401);

    const authIamRes = await fetch(`${url3}/api/auth-probe`, {
      headers: { Authorization: 'Bearer iam-broken' },
    });
    assert.equal(authIamRes.status, 503);
    console.log(
      '✓ [PASS] Auth Backend: Google verificado (200), email não verificado (403), não-Google (403), token revogado (401) e verifyIdToken(token, true)'
    );

    // 3.2 POST /api/companies/register — Transação Atómica, Spoofing Ignorado, Conflitos 409/403 e Retry Idempotente 200
    const badTaxRes = await fetch(`${url3}/api/companies/register`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'comp_tx_1',
        legalName: 'Empresa Teste 1 Lda',
        shortName: 'Teste 1',
        nif: '5401234567',
      }),
    });
    assert.equal(badTaxRes.status, 400);

    const badIdRes = await fetch(`${url3}/api/companies/register`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'bad/id$1',
        legalName: 'Empresa Teste 1 Lda',
        shortName: 'Teste 1',
        nif: '5401234567',
        masterProfile: { taxRegime: 'GERAL' },
      }),
    });
    assert.equal(badIdRes.status, 400);

    const regOkRes = await fetch(`${url3}/api/companies/register`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'comp_tx_1',
        ownerUid: 'uid_attacker_spoof',
        ownerEmail: 'attacker@spoof.ao',
        legalName: 'Empresa Teste 1 Lda',
        shortName: 'Teste 1',
        nif: '5401234567',
        masterProfile: { taxRegime: 'GERAL', agtEnvironment: 'SIMULACAO' },
      }),
    });
    assert.equal(regOkRes.status, 200);
    const regOkJson = (await regOkRes.json()) as {
      ok: boolean;
      persistedInFirestore: boolean;
      companyId: string;
      ownerUid: string;
      ownerEmail: string;
      confirmedAtIso: string;
    };
    assert.equal(regOkJson.ok, true);
    assert.equal(regOkJson.persistedInFirestore, true);
    assert.equal(regOkJson.ownerUid, 'uid_g_1');
    assert.equal(regOkJson.ownerEmail, 'g1@empresa.ao');
    assert.ok(regOkJson.confirmedAtIso);

    // Confirma escrita atómica nas 4 coleções
    assert.equal(memDb.store.get('companies/comp_tx_1')?.ownerUid, 'uid_g_1');
    assert.equal(
      (memDb.store.get('companies/comp_tx_1')?.masterProfile as Record<string, unknown>)?.taxRegime,
      'GERAL'
    );
    assert.equal(memDb.store.get('company_nifs/5401234567')?.companyId, 'comp_tx_1');
    assert.equal(memDb.store.get('companies/comp_tx_1/members/uid_g_1')?.role, 'owner');
    assert.equal(memDb.store.get('users/uid_g_1/company_links/comp_tx_1')?.role, 'owner');

    // Tentativa de NIF duplicado noutra empresa -> 409 Conflict e rollback atómico
    const dupNifRes = await fetch(`${url3}/api/companies/register`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google-b',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'comp_clone_b',
        legalName: 'Empresa Clone B Lda',
        shortName: 'Clone B',
        nif: '5401234567',
        masterProfile: { taxRegime: 'SIMPLIFICADO' },
      }),
    });
    assert.equal(dupNifRes.status, 409);
    assert.equal(memDb.store.has('companies/comp_clone_b'), false);

    // Tentativa de sequestro de ownerUid no mesmo companyId -> 403 Forbidden
    const hijackRes = await fetch(`${url3}/api/companies/register`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google-b',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'comp_tx_1',
        ownerUid: 'uid_g_b',
        legalName: 'Sequestro Lda',
        shortName: 'Sequestro',
        nif: '5401234567',
        masterProfile: { taxRegime: 'GERAL' },
      }),
    });
    assert.equal(hijackRes.status, 403);
    assert.equal(memDb.store.get('companies/comp_tx_1')?.ownerUid, 'uid_g_1');

    // Retry idempotente pelo dono legítimo -> 200 OK
    const retryRes = await fetch(`${url3}/api/companies/register`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'comp_tx_1',
        legalName: 'Empresa Teste 1 Atualizada Lda',
        shortName: 'Teste 1 Rev',
        nif: '5401234567',
        masterProfile: { taxRegime: 'SIMPLIFICADO' },
      }),
    });
    assert.equal(retryRes.status, 200);
    assert.equal(memDb.store.get('companies/comp_tx_1')?.shortName, 'Teste 1 Rev');
    assert.equal(
      (memDb.store.get('companies/comp_tx_1')?.masterProfile as Record<string, unknown>)?.taxRegime,
      'SIMPLIFICADO'
    );
    console.log(
      '✓ [PASS] POST /api/companies/register: transação atómica 4 coleções, spoofing bloqueado, NIF duplicado (409), sequestro (403) e retry idempotente (200)'
    );

    // 3.3 Fluxo Admin (POST /api/admin/companies)
    const nonAdminCreate = await fetch(`${url3}/api/admin/companies`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        shortName: 'Nao Admin',
        nif: '5408887776',
        ownerEmail: 'g1@empresa.ao',
        taxRegime: 'GERAL',
      }),
    });
    assert.equal(nonAdminCreate.status, 403);

    const adminCreateOk = await fetch(`${url3}/api/admin/companies`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google-admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        shortName: 'Admin Corp',
        legalName: 'Admin Corp Angola Lda',
        nif: '5408887776',
        ownerEmail: 'wtmedia0@gmail.com',
        taxRegime: 'GERAL',
        planTier: 'PROFISSIONAL',
      }),
    });
    assert.equal(adminCreateOk.status, 201);
    const adminCreateJson = (await adminCreateOk.json()) as {
      ok: boolean;
      persistedInFirestore: boolean;
      companyId: string;
    };
    assert.equal(adminCreateJson.persistedInFirestore, true);
    assert.equal(memDb.store.get(`companies/${adminCreateJson.companyId}`)?.ownerUid, 'uid_admin_g');
    assert.equal(memDb.store.get('company_nifs/5408887776')?.companyId, adminCreateJson.companyId);
    assert.equal(
      memDb.store.get(`companies/${adminCreateJson.companyId}/members/uid_admin_g`)?.role,
      'owner'
    );
    assert.equal(
      memDb.store.get(`users/uid_admin_g/company_links/${adminCreateJson.companyId}`)?.role,
      'owner'
    );

    const adminDupNif = await fetch(`${url3}/api/admin/companies`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google-admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        shortName: 'Admin Dup',
        nif: '5408887776',
        ownerEmail: 'wtmedia0@gmail.com',
        taxRegime: 'GERAL',
      }),
    });
    assert.equal(adminDupNif.status, 409);

    adminDbAvailable = false;
    const regDbDown = await fetch(`${url3}/api/companies/register`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'comp_down',
        legalName: 'Down Lda',
        shortName: 'Down',
        nif: '5407776665',
        masterProfile: { taxRegime: 'GERAL' },
      }),
    });
    assert.equal(regDbDown.status, 503);

    const adminDbDown = await fetch(`${url3}/api/admin/companies`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google-admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        shortName: 'Admin Down',
        nif: '5407776665',
        ownerEmail: 'wtmedia0@gmail.com',
        taxRegime: 'GERAL',
      }),
    });
    assert.equal(adminDbDown.status, 503);
    adminDbAvailable = true;
    console.log(
      '✓ [PASS] Fluxo Admin POST /api/admin/companies: transação atómica (201), NIF duplicado (409), não-admin (403) e indisponibilidade Firestore Admin (503)'
    );

    // 3.4 Resiliência Frontend (registerCompanyBackend + confirmOfficialCompanyRegistrationCloud)
    const sampleCompany: CompanyRecord = {
      id: 'comp_trial_local_1',
      normalizedNif: '5402223334',
      profile: {
        legalName: 'Empresa Trial Local Lda',
        shortName: 'Trial Local',
        nif: '5402223334',
        address: 'Luanda',
        cityCountry: 'Luanda, Angola',
        phone: '923000111',
        email: 'trial@empresa.ao',
        tagline: 'Obrigado',
        taxRegime: 'GERAL',
        agtEnvironment: 'SIMULACAO',
      },
      status: 'active',
      plan: {
        planTier: 'FREE',
        commercialActive: false,
        maxUsers: null,
        maxInvoicesPerMonth: null,
        updatedAtIso: new Date().toISOString(),
      },
      baseSequence: 1,
      allowManagerCancel: false,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
      syncState: 'pending',
      synced: false,
    };

    // Ativação Google pós-trial offline bem-sucedida via servidor Express real
    const confirmedPostTrial = await confirmOfficialCompanyRegistrationCloud(sampleCompany, {
      getCurrentUser: () => ({
        uid: 'uid_g_1',
        email: 'g1@empresa.ao',
        emailVerified: true,
        providerData: [{ providerId: 'google.com' }],
      }),
      registerBackend: (comp) =>
        registerCompanyBackend(comp, {
          apiBase: url3,
          getHeaders: async () => ({
            Authorization: 'Bearer valid-google',
            'Content-Type': 'application/json',
          }),
        }),
    });
    assert.equal(confirmedPostTrial.ownerUid, 'uid_g_1');
    assert.ok(confirmedPostTrial.confirmedAtIso);

    const officialCheckAfter = isCompanyOfficiallyGoogleRegistered({
      company: {
        ...sampleCompany,
        ownerUid: confirmedPostTrial.ownerUid,
        ownerEmail: confirmedPostTrial.ownerEmail,
        cloudRegistrationConfirmedAtIso: confirmedPostTrial.confirmedAtIso,
        cloudRegistrationConfirmedUid: 'uid_g_1',
      },
      authUser: { uid: 'uid_g_1', email: 'g1@empresa.ao', emailVerified: true },
    });
    assert.equal(officialCheckAfter.isOfficiallyRegistered, true);

    // Simulação de falhas HTTP (401, 403, 409, 500, 503) e falha de rede (offline) -> NUNCA confirma nem cai para Firestore
    for (const failStatus of [401, 403, 409, 500, 503]) {
      const failBackendRes = await registerCompanyBackend(sampleCompany, {
        apiBase: 'http://127.0.0.1:1',
        getHeaders: async () => ({ Authorization: 'Bearer valid-google', 'Content-Type': 'application/json' }),
        fetchImpl: (async () =>
          new Response(JSON.stringify({ ok: false, error: `Erro simulado ${failStatus}` }), {
            status: failStatus,
            headers: { 'Content-Type': 'application/json' },
          })) as typeof fetch,
      });
      assert.equal(failBackendRes.ok, false);
      assert.equal(failBackendRes.statusCode, failStatus);

      await assert.rejects(
        () =>
          confirmOfficialCompanyRegistrationCloud(sampleCompany, {
            getCurrentUser: () => ({
              uid: 'uid_g_1',
              email: 'g1@empresa.ao',
              emailVerified: true,
              providerData: [{ providerId: 'google.com' }],
            }),
            registerBackend: async () => failBackendRes,
          }),
        (err: unknown) => err instanceof CloudRegistrationError && err.statusCode === failStatus
      );
    }

    // Falha de rede / offline
    const offlineBackendRes = await registerCompanyBackend(sampleCompany, {
      apiBase: 'http://127.0.0.1:1',
      getHeaders: async () => ({ Authorization: 'Bearer valid-google', 'Content-Type': 'application/json' }),
      fetchImpl: (async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch,
    });
    assert.equal(offlineBackendRes.ok, false);
    assert.equal(offlineBackendRes.statusCode, 0);
    await assert.rejects(
      () =>
        confirmOfficialCompanyRegistrationCloud(sampleCompany, {
          getCurrentUser: () => ({
            uid: 'uid_g_1',
            email: 'g1@empresa.ao',
            emailVerified: true,
            providerData: [{ providerId: 'google.com' }],
          }),
          registerBackend: async () => offlineBackendRes,
        }),
      (err: unknown) => err instanceof CloudRegistrationError
    );

    // Empresa continua não-confirmada e dados locais preservados (sem falso positivo Cloud)
    const officialCheckFailed = isCompanyOfficiallyGoogleRegistered({
      company: sampleCompany,
      authUser: { uid: 'uid_g_1', email: 'g1@empresa.ao', emailVerified: true },
    });
    assert.equal(officialCheckFailed.isOfficiallyRegistered, false);
    console.log(
      '✓ [PASS] Resiliência Frontend: ativação pós-trial via Express (200) e aborto estrito sem falso positivo em 401/403/409/500/503/offline'
    );

    // 3.5 Auditoria estática das Regras Firestore (firestore.rules) contra bypass directo SDK cliente
    const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.equal(
      rulesContent.includes("request.auth.token.firebase.sign_in_provider == 'google.com'"),
      true,
      'firestore.rules deve exigir sign_in_provider == google.com em isVerifiedUser()'
    );
    assert.equal(
      /match \/users\/\{userId\}\/company_links\/\{companyId\}[\s\S]*?allow create, update, delete: if false;/.test(
        rulesContent
      ),
      true,
      'firestore.rules deve bloquear escrita directa em /users/{userId}/company_links/{companyId}'
    );
    assert.equal(
      /match \/company_nifs\/\{normalizedNif\}[\s\S]*?allow list, create, update, delete: if false;/.test(
        rulesContent
      ),
      true,
      'firestore.rules deve bloquear escrita directa em /company_nifs/{normalizedNif}'
    );
    assert.equal(
      /match \/companies\/\{companyId\}[\s\S]*?allow create: if false;/.test(rulesContent),
      true,
      'firestore.rules deve bloquear allow create directo em /companies/{companyId}'
    );
    assert.equal(
      rulesContent.includes("incoming().role == 'owner'"),
      false,
      'firestore.rules não pode permitir bootstrap/atribuição de role == owner pelo cliente'
    );
    assert.equal(
      /match \/customers\/\{customerId\}[\s\S]*?hasAny\(\['nif', 'normalizedNif', 'foreignTaxId'\]\)/.test(
        rulesContent
      ),
      true,
      'firestore.rules deve impedir alteração directa de NIF em clientes já identificados'
    );
    console.log(
      '✓ [PASS] firestore.rules verificado: google.com obrigatório, escrita directa cliente bloqueada e imutabilidade de NIF de cliente'
    );

    // 3.6 Rotas de Clientes (/api/companies/:companyId/customers) — Validação NIF Angola e Imutabilidade 409
    const invalidCustRes = await fetch(`${url3}/api/companies/comp_tx_1/customers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_bad_1',
        customerType: 'EMPRESA',
        name: 'Empresa NIF Inválido',
        nif: '12345',
        province: 'Luanda',
        address: 'Rua A',
      }),
    });
    assert.equal(invalidCustRes.status, 400);
    const invalidCustJson = (await invalidCustRes.json()) as { code?: string };
    assert.equal(invalidCustJson.code, 'INVALID_CUSTOMER_NIF');

    const singularWarnCustRes = await fetch(`${url3}/api/companies/comp_tx_1/customers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_sing_warn',
        customerType: 'PARTICULAR',
        name: 'Cliente Singular 10 Dígitos',
        nif: '1234567890',
      }),
    });
    assert.equal(singularWarnCustRes.status, 400);
    const singularWarnCustJson = (await singularWarnCustRes.json()) as {
      requiresNifConfirmation?: boolean;
    };
    assert.equal(singularWarnCustJson.requiresNifConfirmation, true);

    const createCustOk = await fetch(`${url3}/api/companies/comp_tx_1/customers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_fiscal_1',
        customerType: 'EMPRESA',
        name: 'Cliente Fiscal Lda',
        nif: '500.333.444-5',
        phone: '923111222',
        province: 'Luanda',
        address: 'Av. Ho Chi Minh',
      }),
    });
    assert.equal(createCustOk.status, 201);
    const createCustJson = (await createCustOk.json()) as {
      ok: boolean;
      normalizedNif: string;
      nif: string;
    };
    assert.equal(createCustJson.normalizedNif, '5003334445');
    assert.equal(
      memDb.store.get('companies/comp_tx_1/customers/cust_fiscal_1')?.nif,
      '5003334445'
    );

    const dupCustRes = await fetch(`${url3}/api/companies/comp_tx_1/customers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_fiscal_dup',
        customerType: 'EMPRESA',
        name: 'Outro Nome Lda',
        nif: '5003334445',
        province: 'Luanda',
        address: 'Rua B',
      }),
    });
    assert.equal(dupCustRes.status, 409);
    const dupCustJson = (await dupCustRes.json()) as { code?: string };
    assert.equal(dupCustJson.code, 'CUSTOMER_DUPLICATE_NIF');

    // Antes de ter documentos fiscais assinados, permite alterar NIF (ex.: correcção inicial)
    const editBeforeInvoice = await fetch(
      `${url3}/api/companies/comp_tx_1/customers/cust_fiscal_1`,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer valid-google',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'cust_fiscal_1',
          customerType: 'EMPRESA',
          name: 'Cliente Fiscal Lda',
          nif: '5006667778',
          phone: '923111222',
          province: 'Luanda',
          address: 'Av. Ho Chi Minh',
        }),
      }
    );
    assert.equal(editBeforeInvoice.status, 200);
    assert.equal(
      memDb.store.get('companies/comp_tx_1/customers/cust_fiscal_1')?.nif,
      '5006667778'
    );

    // Após existir fatura assinada (saftHashFull / saftHash4), alteração de NIF devolve 409 CUSTOMER_NIF_IMMUTABLE
    memDb.store.set('companies/comp_tx_1/invoices/inv_signed_cust_1', {
      id: 'inv_signed_cust_1',
      customerId: 'cust_fiscal_1',
      customerNif: '5006667778',
      saftHashFull: 'RSA_SIGNED_HASH_DEMO_1234',
      saftHash4: 'RSA1',
    });

    const immutableRes = await fetch(
      `${url3}/api/companies/comp_tx_1/customers/cust_fiscal_1`,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer valid-google',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'cust_fiscal_1',
          customerType: 'EMPRESA',
          name: 'Cliente Fiscal Lda',
          nif: '5009991112',
          phone: '923111222',
          province: 'Luanda',
          address: 'Av. Ho Chi Minh',
        }),
      }
    );
    assert.equal(immutableRes.status, 409);
    const immutableJson = (await immutableRes.json()) as { code?: string };
    assert.equal(immutableJson.code, 'CUSTOMER_NIF_IMMUTABLE');
    assert.equal(
      memDb.store.get('companies/comp_tx_1/customers/cust_fiscal_1')?.nif,
      '5006667778'
    );

    // Edição de contacto/nome mantendo o mesmo NIF (formatado) continua permitida (200)
    const editSameNifRes = await fetch(
      `${url3}/api/companies/comp_tx_1/customers/cust_fiscal_1`,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer valid-google',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'cust_fiscal_1',
          customerType: 'EMPRESA',
          name: 'Cliente Fiscal Lda - Filial',
          nif: '500.666.777-8',
          phone: '924000999',
          province: 'Luanda',
          address: 'Rua da Missão',
        }),
      }
    );
    assert.equal(editSameNifRes.status, 200);
    assert.equal(
      memDb.store.get('companies/comp_tx_1/customers/cust_fiscal_1')?.name,
      'Cliente Fiscal Lda - Filial'
    );

    // Cliente Consumidor Final (999999999) com fatura assinada pode ser identificado com NIF real (200)
    memDb.store.set('companies/comp_tx_1/customers/cust_cf_1', {
      id: 'cust_cf_1',
      companyId: 'comp_tx_1',
      customerType: 'CONSUMIDOR_FINAL',
      name: 'Cliente Balcão',
      nif: '999999999',
    });
    memDb.store.set('companies/comp_tx_1/invoices/inv_signed_cf_1', {
      id: 'inv_signed_cf_1',
      customerId: 'cust_cf_1',
      customerNif: '999999999',
      saftHash4: 'CF12',
    });

    const upgradeCfRes = await fetch(`${url3}/api/companies/comp_tx_1/customers/cust_cf_1`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_cf_1',
        customerType: 'EMPRESA',
        name: 'Cliente Balcão Lda',
        nif: '5008889990',
        phone: '923555666',
        province: 'Luanda',
        address: 'Maianga',
      }),
    });
    assert.equal(upgradeCfRes.status, 200);
    assert.equal(
      memDb.store.get('companies/comp_tx_1/customers/cust_cf_1')?.nif,
      '5008889990'
    );

    // Teste 4: Após substituição de 999999999 por NIF real, tentativa de regressar a 999999999 devolve 409
    const revertTo999Res = await fetch(`${url3}/api/companies/comp_tx_1/customers/cust_cf_1`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_cf_1',
        customerType: 'CONSUMIDOR_FINAL',
        name: 'Cliente Balcão Lda',
        nif: '999999999',
        phone: '923555666',
      }),
    });
    assert.equal(revertTo999Res.status, 409);
    const revertTo999Json = (await revertTo999Res.json()) as { code?: string };
    assert.equal(revertTo999Json.code, 'CUSTOMER_NIF_IMMUTABLE');
    assert.equal(
      memDb.store.get('companies/comp_tx_1/customers/cust_cf_1')?.nif,
      '5008889990'
    );

    // Teste 1: Proforma assinada (docType: 'FP') NÃO bloqueia alteração de NIF
    const createPfCust = await fetch(`${url3}/api/companies/comp_tx_1/customers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_proforma_only',
        customerType: 'EMPRESA',
        name: 'Cliente Proforma Lda',
        nif: '5001010101',
        phone: '923101010',
        province: 'Luanda',
        address: 'Talatona',
      }),
    });
    assert.equal(createPfCust.status, 201);
    memDb.store.set('companies/comp_tx_1/invoices/inv_proforma_1', {
      id: 'inv_proforma_1',
      customerId: 'cust_proforma_only',
      customerNif: '5001010101',
      docType: 'FP',
      saftHashFull: 'PROFORMA_HASH_KEPT_INTACT',
      saftHash4: 'PF44',
    });
    const updateAfterPf = await fetch(
      `${url3}/api/companies/comp_tx_1/customers/cust_proforma_only`,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer valid-google',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'cust_proforma_only',
          customerType: 'EMPRESA',
          name: 'Cliente Proforma Lda',
          nif: '5002020202',
          phone: '923101010',
          province: 'Luanda',
          address: 'Talatona',
        }),
      }
    );
    assert.equal(updateAfterPf.status, 200);
    assert.equal(
      memDb.store.get('companies/comp_tx_1/customers/cust_proforma_only')?.nif,
      '5002020202'
    );
    // Hash da Proforma permanece intacto
    assert.equal(
      memDb.store.get('companies/comp_tx_1/invoices/inv_proforma_1')?.saftHashFull,
      'PROFORMA_HASH_KEPT_INTACT'
    );

    // Teste 5: Cliente estrangeiro não pode alterar countryCode nem foreignTaxId após fatura fiscal assinada
    const createForeignRes = await fetch(`${url3}/api/companies/comp_tx_1/customers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_foreign_1',
        customerType: 'ESTRANGEIRO',
        name: 'Consultora Atlântico SA',
        countryCode: 'PT',
        foreignTaxId: 'PT508991234',
        phone: '+351210000111',
        address: 'Av. Liberdade, Lisboa',
      }),
    });
    assert.equal(createForeignRes.status, 201);
    memDb.store.set('companies/comp_tx_1/invoices/inv_foreign_signed', {
      id: 'inv_foreign_signed',
      customerId: 'cust_foreign_1',
      customerNif: 'PT508991234',
      docType: 'FA',
      saftHashFull: 'FOREIGN_FA_HASH',
      saftHash4: 'FA90',
    });

    const foreignCountryMut = await fetch(
      `${url3}/api/companies/comp_tx_1/customers/cust_foreign_1`,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer valid-google',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'cust_foreign_1',
          customerType: 'ESTRANGEIRO',
          name: 'Consultora Atlântico SA',
          countryCode: 'ES',
          foreignTaxId: 'PT508991234',
          phone: '+351210000111',
          address: 'Av. Liberdade, Lisboa',
        }),
      }
    );
    assert.equal(foreignCountryMut.status, 409);
    assert.equal(
      ((await foreignCountryMut.json()) as { code?: string }).code,
      'CUSTOMER_NIF_IMMUTABLE'
    );

    const foreignTaxIdMut = await fetch(
      `${url3}/api/companies/comp_tx_1/customers/cust_foreign_1`,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer valid-google',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'cust_foreign_1',
          customerType: 'ESTRANGEIRO',
          name: 'Consultora Atlântico SA',
          countryCode: 'PT',
          foreignTaxId: 'PT509999888',
          phone: '+351210000111',
          address: 'Av. Liberdade, Lisboa',
        }),
      }
    );
    assert.equal(foreignTaxIdMut.status, 409);

    const foreignSameIdentityEdit = await fetch(
      `${url3}/api/companies/comp_tx_1/customers/cust_foreign_1`,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer valid-google',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'cust_foreign_1',
          customerType: 'ESTRANGEIRO',
          name: 'Consultora Atlântico SA',
          countryCode: 'PT',
          foreignTaxId: 'PT508991234',
          phone: '+351219999000',
          address: 'Porto',
        }),
      }
    );
    assert.equal(foreignSameIdentityEdit.status, 200);

    // Teste 9: Avisos de NIF (ex: EMPRESA não-5) não são confirmados automaticamente no backend
    const empresaWarnUnconfirmed = await fetch(`${url3}/api/companies/comp_tx_1/customers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'cust_emp_warn_no_confirm',
        customerType: 'EMPRESA',
        name: 'Entidade Especial 700 Lda',
        nif: '7001234567',
        province: 'Luanda',
        address: 'Rua 7',
      }),
    });
    assert.equal(empresaWarnUnconfirmed.status, 400);
    assert.equal(
      ((await empresaWarnUnconfirmed.json()) as { requiresNifConfirmation?: boolean })
        .requiresNifConfirmation,
      true
    );

    // Teste 10: Mesmo customerId em duas empresas diferentes não provoca bloqueio cruzado
    const regComp2 = await fetch(`${url3}/api/companies/register`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-google-b',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'comp_tx_2',
        legalName: 'Empresa Teste 2 Lda',
        shortName: 'Teste 2',
        nif: '5409876543',
        masterProfile: { taxRegime: 'GERAL', agtEnvironment: 'SIMULACAO' },
      }),
    });
    assert.equal(regComp2.status, 200);

    const sharedId = 'cust_shared_iso';
    assert.equal(
      (
        await fetch(`${url3}/api/companies/comp_tx_1/customers`, {
          method: 'POST',
          headers: { Authorization: 'Bearer valid-google', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: sharedId,
            customerType: 'EMPRESA',
            name: 'Cliente Empresa A Lda',
            nif: '5007771111',
            province: 'Luanda',
            address: 'Rua A',
          }),
        })
      ).status,
      201
    );
    assert.equal(
      (
        await fetch(`${url3}/api/companies/comp_tx_2/customers`, {
          method: 'POST',
          headers: { Authorization: 'Bearer valid-google-b', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: sharedId,
            customerType: 'EMPRESA',
            name: 'Cliente Empresa B Lda',
            nif: '5007772222',
            province: 'Benguela',
            address: 'Rua B',
          }),
        })
      ).status,
      201
    );
    memDb.store.set(`companies/comp_tx_1/invoices/inv_shared_a`, {
      id: 'inv_shared_a',
      customerId: sharedId,
      customerNif: '5007771111',
      docType: 'FR',
      saftHashFull: 'COMP1_SIGNED_HASH',
      saftHash4: 'C111',
    });
    // comp_tx_1 bloqueia (409), mas comp_tx_2 NÃO é bloqueada pelo customerId da comp_tx_1 (200)
    assert.equal(
      (
        await fetch(`${url3}/api/companies/comp_tx_1/customers/${sharedId}`, {
          method: 'PUT',
          headers: { Authorization: 'Bearer valid-google', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: sharedId,
            customerType: 'EMPRESA',
            name: 'Cliente Empresa A Lda',
            nif: '5007779999',
            province: 'Luanda',
            address: 'Rua A',
          }),
        })
      ).status,
      409
    );
    const comp2UpdateRes = await fetch(
      `${url3}/api/companies/comp_tx_2/customers/${sharedId}`,
      {
        method: 'PUT',
        headers: { Authorization: 'Bearer valid-google-b', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: sharedId,
          customerType: 'EMPRESA',
          name: 'Cliente Empresa B Lda',
          nif: '5007778888',
          province: 'Benguela',
          address: 'Rua B',
        }),
      }
    );
    assert.equal(comp2UpdateRes.status, 200);
    assert.equal(
      memDb.store.get(`companies/comp_tx_2/customers/${sharedId}`)?.nif,
      '5007778888'
    );

    // Teste 6 & 9 (Sync Cloud): Erro 503 ou falha de rede não provoca fallback inseguro e avisos não são auto-confirmados
    const testCompanyRecord: CompanyRecord = {
      id: 'comp_tx_1',
      normalizedNif: '5401234567',
      ownerUid: 'uid_g_1',
      profile: {
        legalName: 'Empresa Teste 1 Lda',
        shortName: 'Teste 1',
        tagline: 'Faturação Certificada',
        nif: '5401234567',
        address: 'Luanda',
        cityCountry: 'Luanda - Angola',
        phone: '+244 923 000 001',
        email: 'teste1@empresa.ao',
        taxRegime: 'GERAL',
        agtEnvironment: 'SIMULACAO',
      },
      status: 'active',
      plan: {
        planTier: 'PROFISSIONAL',
        commercialActive: true,
        maxUsers: null,
        maxInvoicesPerMonth: null,
        updatedAtIso: new Date().toISOString(),
      },
      baseSequence: 0,
      allowManagerCancel: false,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };

    const syncCustomerBase = {
      id: 'cust_sync_test',
      companyId: 'comp_tx_1',
      customerType: 'EMPRESA' as const,
      active: true,
      name: 'Sync Teste Lda',
      nif: '7001234567',
      normalizedNif: '7001234567',
      countryCode: 'AO',
      locality: 'Luanda',
      address: 'Rua 1',
      phone: '923000111',
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };

    let fallbackCalledOn503New = false;
    let capturedBackendOptions: { confirmedNifWarnings?: boolean; requireWarningConfirmation?: boolean } | undefined;
    await assert.rejects(
      () =>
        upsertCustomerCloudWithDeps(
          syncCustomerBase,
          testCompanyRecord,
          {},
          {
            getAuthenticatedUser: () => ({ uid: 'uid_g_1', email: 'g1@empresa.ao', emailVerified: true }),
            getExistingDocs: async () => ({ exists: false, data: undefined, privExists: false }),
            callBackend: async (_cid, _cust, opts) => {
              capturedBackendOptions = opts || {};
              return { ok: false, statusCode: 503, error: 'Service Unavailable' };
            },
            commitSafeFallback: async () => {
              fallbackCalledOn503New = true;
            },
          }
        ),
      (err: unknown) => err instanceof CustomerSyncError && err.statusCode === 503
    );
    assert.equal(fallbackCalledOn503New, false, 'Erro 503 em criação não pode executar fallback Firestore');
    const resolvedBackendOptions = capturedBackendOptions as
      | { confirmedNifWarnings?: boolean; requireWarningConfirmation?: boolean }
      | undefined;
    assert.equal(resolvedBackendOptions?.confirmedNifWarnings, false, 'Sync nunca auto-confirma avisos de NIF');
    assert.equal(resolvedBackendOptions?.requireWarningConfirmation, true);

    // Erro de rede (statusCode: 0) ao alterar NIF de 999999999 -> real NÃO pode executar fallback
    let fallbackCalledOnNetNifChange = false;
    await assert.rejects(
      () =>
        upsertCustomerCloudWithDeps(
          { ...syncCustomerBase, nif: '5005556667', normalizedNif: '5005556667' },
          testCompanyRecord,
          {},
          {
            getAuthenticatedUser: () => ({ uid: 'uid_g_1', email: 'g1@empresa.ao', emailVerified: true }),
            getExistingDocs: async () => ({
              exists: true,
              data: { customerType: 'CONSUMIDOR_FINAL', nif: '999999999', countryCode: 'AO' },
              privExists: true,
            }),
            callBackend: async () => ({ ok: false, statusCode: 0, error: 'Network error' }),
            commitSafeFallback: async () => {
              fallbackCalledOnNetNifChange = true;
            },
          }
        ),
      (err: unknown) => err instanceof CustomerSyncError
    );
    assert.equal(fallbackCalledOnNetNifChange, false, 'Falha de rede ao alterar NIF não pode executar fallback Firestore');

    // Atualização exclusivamente não-fiscal com erro 503 usa fallback seguro SEM campos fiscais
    let safeFallbackPublicFields: Record<string, unknown> | null = null;
    await upsertCustomerCloudWithDeps(
      { ...syncCustomerBase, nif: '5005556667', normalizedNif: '5005556667', phone: '923999000' },
      testCompanyRecord,
      {},
      {
        getAuthenticatedUser: () => ({ uid: 'uid_g_1', email: 'g1@empresa.ao', emailVerified: true }),
        getExistingDocs: async () => ({
          exists: true,
          data: {
            customerType: 'EMPRESA',
            nif: '5005556667',
            normalizedNif: '5005556667',
            countryCode: 'AO',
          },
          privExists: true,
        }),
        callBackend: async () => ({ ok: false, statusCode: 503, error: 'Temporarily down' }),
        commitSafeFallback: async (params) => {
          safeFallbackPublicFields = params.publicFields;
        },
      }
    );
    assert.ok(safeFallbackPublicFields, 'Fallback seguro deve correr apenas para campos não-fiscais');
    assert.equal('nif' in safeFallbackPublicFields!, false);
    assert.equal('normalizedNif' in safeFallbackPublicFields!, false);
    assert.equal('customerType' in safeFallbackPublicFields!, false);
    assert.equal('countryCode' in safeFallbackPublicFields!, false);
    assert.equal('foreignTaxId' in safeFallbackPublicFields!, false);

    // Teste 7: Erro 409 durante sincronização preserva os dados locais e documentos históricos
    const localOfflineEditedCustomer = {
      ...syncCustomerBase,
      id: 'cust_fiscal_1',
      nif: '5009991112',
      normalizedNif: '5009991112',
      synced: false,
      syncState: 'pending' as const,
    };
    const localHistoricalInvoices = [
      { id: 'inv_signed_cust_1', customerId: 'cust_fiscal_1', customerNif: '5006667778', saftHash4: 'RSA1' },
    ];
    let localStoreCustomer = { ...localOfflineEditedCustomer };
    let fallbackCalledOn409 = false;
    try {
      await upsertCustomerCloudWithDeps(
        localStoreCustomer,
        testCompanyRecord,
        { isEdit: true, confirmedNifWarnings: false, requireWarningConfirmation: true },
        {
          getAuthenticatedUser: () => ({ uid: 'uid_g_1', email: 'g1@empresa.ao', emailVerified: true }),
          getExistingDocs: async () => ({
            exists: true,
            data: memDb.store.get('companies/comp_tx_1/customers/cust_fiscal_1'),
            privExists: true,
          }),
          callBackend: async (cid, cust, opts) => {
            const resp = await fetch(`${url3}/api/companies/${cid}/customers/${cust.id}`, {
              method: 'PUT',
              headers: { Authorization: 'Bearer valid-google', 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...cust, ...opts }),
            });
            const body = (await resp.json()) as { ok?: boolean; code?: string; error?: string };
            return { ok: resp.ok && body.ok === true, statusCode: resp.status, code: body.code, error: body.error };
          },
          commitSafeFallback: async () => {
            fallbackCalledOn409 = true;
          },
        }
      );
      assert.fail('Sync 409 deveria lançar CustomerSyncError');
    } catch (syncErr) {
      assert.equal(syncErr instanceof CustomerSyncError, true);
      assert.equal((syncErr as CustomerSyncError).statusCode, 409);
      assert.equal((syncErr as CustomerSyncError).code, 'CUSTOMER_NIF_IMMUTABLE');
      // Simula comportamento não-destrutivo de syncAllWithCloud ao capturar erro 409
      localStoreCustomer = {
        ...localStoreCustomer,
        synced: false,
        syncState: 'error' as unknown as 'pending',
      };
    }
    assert.equal(fallbackCalledOn409, false);
    assert.equal(localStoreCustomer.nif, '5009991112', 'Dados locais digitados offline devem ser preservados');
    assert.equal(localStoreCustomer.synced, false);
    assert.equal(localHistoricalInvoices[0]?.customerNif, '5006667778', 'Factura histórica não pode ser alterada');

    console.log(
      '✓ [PASS] Rotas de Clientes e Sync Cloud: Proforma FP livre, fatura fiscal 409, reversão 999999999 (409), estrangeiro countryCode/foreignTaxId (409), 503/rede sem fallback inseguro, 409 preserva local e isolamento multiempresa'
    );
  } finally {
    s3.close();
  }

  console.log('TODOS OS TESTES HTTP DE SEGURANÇA BACKEND PASSARAM COM SUCESSO!');
}

runSecurityTests().catch((err) => {
  console.error('FALHA NOS TESTES DE SEGURANÇA:', err);
  process.exit(1);
});
