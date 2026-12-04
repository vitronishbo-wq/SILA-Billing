import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  buildDefaultCompanyRoles,
  resolveMemberPermissions,
} from '../src/core/rbac.ts';
import { PLATFORM_ADMIN_EMAIL, type CompanyMember, type CompanyRole } from '../src/core/types.ts';
import { createAgtRouter } from './routes/agt.ts';
import { createHealthRouter } from './routes/health.ts';
import { requirePlatformAdmin, type VerifiedCompanyMembership } from './middleware/requirePlatformAdmin.ts';
import type { AuthenticatedRequest } from './middleware/requireFirebaseAuth.ts';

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

  console.log('TODOS OS TESTES HTTP DE SEGURANÇA BACKEND PASSARAM COM SUCESSO!');
}

runSecurityTests().catch((err) => {
  console.error('FALHA NOS TESTES DE SEGURANÇA:', err);
  process.exit(1);
});
