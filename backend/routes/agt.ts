/**
 * SILA-Billing — Router de Serviços REST AGT (Angola)
 * Em conformidade com o Decreto Executivo n.º 683/25 e Decreto Presidencial n.º 71/25.
 */

import { Router, type NextFunction, type Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { AgtDocumentPayload } from '../../src/core/fiscalTypes.ts';
import {
  listarSeries,
  solicitarSerie,
  type SolicitarSerieInput,
} from '../../src/core/seriesManager.ts';
import { normalizeCompanyNif, type PermissionKey } from '../../src/core/types.ts';
import { getFirebaseAdminContext } from '../firebaseAdmin.ts';
import {
  requireFirebaseAuth,
  type AuthenticatedRequest,
} from '../middleware/requireFirebaseAuth.ts';
import {
  verifyCompanyMembershipServer,
  type VerifiedCompanyMembership,
} from '../middleware/requirePlatformAdmin.ts';
import { agtClient, MAX_AGT_BATCH_SIZE } from '../services/agtClient.ts';

export interface AgtRouterDeps {
  authenticate?: (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => void | Promise<void>;
  getAdminDb?: () => { db: Firestore | null; hasExplicitCredentials: boolean };
  verifyMembership?: (
    db: Firestore | null,
    companyId: string,
    req: AuthenticatedRequest
  ) => Promise<VerifiedCompanyMembership | null>;
  recordAudit?: (
    db: Firestore | null,
    companyId: string,
    entry: Record<string, unknown>
  ) => Promise<void>;
}

const submissionCompanyMap = new Map<string, string>();

function sanitizeId(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}

function hasAnyPermission(
  permissions: Record<PermissionKey, boolean>,
  requiredAny: PermissionKey[]
): boolean {
  return requiredAny.some((key) => Boolean(permissions[key]));
}

async function defaultRecordAudit(
  db: Firestore | null,
  companyId: string,
  entry: Record<string, unknown>
): Promise<void> {
  if (!db) return;
  try {
    const id = sanitizeId(
      String(entry.id || `agt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
    );
    await db
      .collection('companies')
      .doc(companyId)
      .collection('audit_logs')
      .doc(id)
      .set({
        id,
        companyId,
        ...entry,
        createdAtIso: new Date().toISOString(),
        createdAt: FieldValue.serverTimestamp(),
      });
  } catch {
    // Auditoria best-effort não bloqueia operação já autorizada
  }
}

export function createAgtRouter(deps: AgtRouterDeps = {}): Router {
  const router = Router();
  const authenticate = deps.authenticate || requireFirebaseAuth;
  const getAdminDb =
    deps.getAdminDb ||
    (() => {
      const ctx = getFirebaseAdminContext();
      return { db: ctx.db, hasExplicitCredentials: ctx.hasExplicitCredentials };
    });
  const verifyMembership =
    deps.verifyMembership ||
    (async (db, companyId, req) => {
      if (!db || !req.firebaseUser) return null;
      return verifyCompanyMembershipServer(db, companyId, req.firebaseUser);
    });
  const recordAudit = deps.recordAudit || defaultRecordAudit;

  // Exige autenticação Firebase em TODAS as rotas AGT
  router.use(authenticate);

  async function authorizeTenantAccess(
    req: AuthenticatedRequest,
    res: Response,
    rawCompanyId: string,
    requiredAnyPermissions: PermissionKey[],
    options: { requireActiveCompany?: boolean } = {}
  ): Promise<{
    companyId: string;
    membership: VerifiedCompanyMembership;
    db: Firestore | null;
  } | null> {
    const user = req.firebaseUser;
    if (!user) {
      res.status(401).json({ ok: false, error: 'Autenticação Firebase obrigatória.' });
      return null;
    }

    const cleanRaw = String(rawCompanyId || '').trim();
    if (!cleanRaw) {
      res.status(400).json({
        ok: false,
        error: 'Identificador da empresa (companyId) é obrigatório nas operações AGT.',
      });
      return null;
    }
    const companyId = sanitizeId(cleanRaw);

    const { db, hasExplicitCredentials } = getAdminDb();
    if (!deps.verifyMembership && (!db || !hasExplicitCredentials)) {
      res.status(503).json({
        ok: false,
        error: 'Serviço Firestore Admin indisponível para validar isolamento multi-tenant.',
      });
      return null;
    }

    const membership = await verifyMembership(db, companyId, req);
    if (!membership || !membership.existsInCloud) {
      await recordAudit(db, companyId, {
        actorUid: user.uid,
        actorEmail: user.email || '',
        actorRole: 'unknown',
        action: 'AGT_ACCESS_DENIED',
        targetType: 'agt',
        summary: `Tentativa de acesso AGT negada por falta de pertença à empresa ${companyId}.`,
        outcome: 'denied',
      });
      res.status(403).json({
        ok: false,
        error: 'Acesso negado: utilizador não pertence à empresa indicada.',
      });
      return null;
    }

    if (options.requireActiveCompany && membership.companyStatus === 'suspended') {
      await recordAudit(db, companyId, {
        actorUid: user.uid,
        actorEmail: user.email || '',
        actorRole: membership.role,
        action: 'AGT_ACCESS_DENIED',
        targetType: 'agt',
        summary: 'Operação AGT bloqueada: empresa suspensa.',
        outcome: 'denied',
      });
      res.status(403).json({
        ok: false,
        error: 'Esta empresa encontra-se suspensa e não pode executar operações fiscais.',
      });
      return null;
    }

    if (!hasAnyPermission(membership.permissions, requiredAnyPermissions)) {
      await recordAudit(db, companyId, {
        actorUid: user.uid,
        actorEmail: user.email || '',
        actorRole: membership.role,
        action: 'AGT_RBAC_DENIED',
        targetType: 'agt',
        summary: `Permissão insuficiente (${membership.role}) para rota AGT ${req.path}.`,
        outcome: 'denied',
      });
      res.status(403).json({
        ok: false,
        error: 'Sem permissão RBAC para executar esta operação fiscal AGT.',
      });
      return null;
    }

    return { companyId, membership, db };
  }

  function getRegisteredCompanyNif(membership: VerifiedCompanyMembership): string {
    const raw =
      membership.companyData?.normalizedNif || membership.companyData?.nif || '';
    return normalizeCompanyNif(String(raw));
  }

  /**
   * POST /api/agt/invoices/register-batch
   * Submete um lote de até 30 documentos fiscais à AGT com assinaturas RSA/JWS.
   */
  router.post('/invoices/register-batch', async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as {
        companyId?: string;
        documents?: AgtDocumentPayload[];
        environment?: 'HOMOLOGACAO' | 'PRODUCAO';
      };

      const rawCompanyId = String(body.companyId || req.query.companyId || '');
      const authCtx = await authorizeTenantAccess(
        req,
        res,
        rawCompanyId,
        ['pos_sell', 'a4_sell', 'saft_export'],
        { requireActiveCompany: true }
      );
      if (!authCtx) return;

      const { documents, environment } = body;
      if (!Array.isArray(documents) || documents.length === 0) {
        res.status(400).json({
          ok: false,
          error: 'O lote de submissão deve conter entre 1 e 30 documentos fiscais.',
        });
        return;
      }

      if (documents.length > MAX_AGT_BATCH_SIZE) {
        res.status(400).json({
          ok: false,
          error: `O lote excede o limite máximo legal de ${MAX_AGT_BATCH_SIZE} documentos por chamada (especificação AGT).`,
        });
        return;
      }

      if (
        documents.some((d) => String(d?.documentType || '').toUpperCase() === 'NC') &&
        !authCtx.membership.permissions.credit_note_issue
      ) {
        await recordAudit(authCtx.db, authCtx.companyId, {
          actorUid: req.firebaseUser!.uid,
          actorEmail: req.firebaseUser!.email || '',
          actorRole: authCtx.membership.role,
          action: 'AGT_RBAC_DENIED',
          targetType: 'agt_batch',
          summary: 'Tentativa de submissão de Nota de Crédito (NC) sem permissão credit_note_issue.',
          outcome: 'denied',
        });
        res.status(403).json({
          ok: false,
          error: 'Sem permissão para submeter Notas de Crédito (NC) nesta empresa.',
        });
        return;
      }

      const expectedNif = getRegisteredCompanyNif(authCtx.membership);
      if (expectedNif) {
        const mismatched = documents.find(
          (doc) =>
            doc?.companyTaxID &&
            normalizeCompanyNif(String(doc.companyTaxID)) !== expectedNif
        );
        if (mismatched) {
          await recordAudit(authCtx.db, authCtx.companyId, {
            actorUid: req.firebaseUser!.uid,
            actorEmail: req.firebaseUser!.email || '',
            actorRole: authCtx.membership.role,
            action: 'AGT_NIF_MISMATCH',
            targetType: 'agt_batch',
            summary: `NIF divergente no lote AGT para documento ${mismatched.documentNo || 'S/N'}.`,
            outcome: 'denied',
          });
          res.status(403).json({
            ok: false,
            error: 'O NIF emissor dos documentos não corresponde à empresa autenticada.',
          });
          return;
        }
      }

      const result = await agtClient.registarFactura(documents, environment);
      if (result.requestID) {
        submissionCompanyMap.set(result.requestID, authCtx.companyId);
      }

      await recordAudit(authCtx.db, authCtx.companyId, {
        actorUid: req.firebaseUser!.uid,
        actorEmail: req.firebaseUser!.email || '',
        actorRole: authCtx.membership.role,
        action: 'AGT_BATCH_SUBMIT',
        targetType: 'agt_batch',
        targetId: result.requestID,
        summary: `Submissão de lote AGT (${documents.length} documento(s)) · ${result.requestID}`,
        outcome: 'allowed',
      });

      res.status(result.statusCode === 200 ? 200 : 207).json({
        ok: true,
        result,
      });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao processar submissão de lote à AGT.',
      });
    }
  });

  /**
   * GET /api/agt/invoices/status/:requestId
   * Consulta o estado assíncrono de um lote de faturas junto da AGT (obterEstado).
   */
  router.get('/invoices/status/:requestId', async (req: AuthenticatedRequest, res) => {
    try {
      const { requestId } = req.params;
      const submissionGUID = String(req.query.submissionGUID || '');
      const rawCompanyId = String(req.query.companyId || '');

      const authCtx = await authorizeTenantAccess(req, res, rawCompanyId, [
        'pos_sell',
        'a4_sell',
        'saft_export',
        'audit_view',
        'reports_operational',
        'reports_own_sales',
      ]);
      if (!authCtx) return;

      if (!requestId) {
        res.status(400).json({ ok: false, error: 'Identificador de pedido (requestId) é obrigatório.' });
        return;
      }

      const ownerCompanyId = submissionCompanyMap.get(requestId);
      if (ownerCompanyId && ownerCompanyId !== authCtx.companyId) {
        await recordAudit(authCtx.db, authCtx.companyId, {
          actorUid: req.firebaseUser!.uid,
          actorEmail: req.firebaseUser!.email || '',
          actorRole: authCtx.membership.role,
          action: 'AGT_CROSS_TENANT_BLOCKED',
          targetType: 'agt_batch',
          targetId: requestId,
          summary: `Bloqueada consulta cross-tenant ao lote ${requestId}.`,
          outcome: 'denied',
        });
        res.status(403).json({
          ok: false,
          error: 'Este lote pertence a outra empresa.',
        });
        return;
      }

      const status = await agtClient.obterEstado(requestId, submissionGUID);
      await recordAudit(authCtx.db, authCtx.companyId, {
        actorUid: req.firebaseUser!.uid,
        actorEmail: req.firebaseUser!.email || '',
        actorRole: authCtx.membership.role,
        action: 'AGT_STATUS_QUERY',
        targetType: 'agt_batch',
        targetId: requestId,
        summary: `Consulta de estado do lote AGT ${requestId}.`,
        outcome: 'allowed',
      });

      res.status(200).json({ ok: true, status });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao consultar estado na AGT.',
      });
    }
  });

  /**
   * GET /api/agt/invoices/query/:documentNo
   * Consulta uma fatura específica diretamente no sistema da AGT (consultarFactura).
   */
  router.get('/invoices/query/:documentNo', async (req: AuthenticatedRequest, res) => {
    try {
      const { documentNo } = req.params;
      const companyTaxID = String(req.query.companyTaxID || '');
      const rawCompanyId = String(req.query.companyId || '');

      const authCtx = await authorizeTenantAccess(req, res, rawCompanyId, [
        'pos_sell',
        'a4_sell',
        'saft_export',
        'audit_view',
        'reports_operational',
        'reports_own_sales',
      ]);
      if (!authCtx) return;

      if (!documentNo || !companyTaxID) {
        res.status(400).json({
          ok: false,
          error: 'Número do documento e NIF da empresa (companyTaxID) são obrigatórios.',
        });
        return;
      }

      const expectedNif = getRegisteredCompanyNif(authCtx.membership);
      if (expectedNif && normalizeCompanyNif(companyTaxID) !== expectedNif) {
        await recordAudit(authCtx.db, authCtx.companyId, {
          actorUid: req.firebaseUser!.uid,
          actorEmail: req.firebaseUser!.email || '',
          actorRole: authCtx.membership.role,
          action: 'AGT_NIF_MISMATCH',
          targetType: 'agt_document',
          targetId: documentNo,
          summary: `Bloqueada consulta de documento com NIF divergente (${companyTaxID}).`,
          outcome: 'denied',
        });
        res.status(403).json({
          ok: false,
          error: 'O NIF consultado não pertence à empresa autorizada.',
        });
        return;
      }

      const queryRes = await agtClient.consultarFactura(documentNo, companyTaxID);
      await recordAudit(authCtx.db, authCtx.companyId, {
        actorUid: req.firebaseUser!.uid,
        actorEmail: req.firebaseUser!.email || '',
        actorRole: authCtx.membership.role,
        action: 'AGT_DOCUMENT_QUERY',
        targetType: 'agt_document',
        targetId: documentNo,
        summary: `Consulta de documento AGT ${documentNo}.`,
        outcome: 'allowed',
      });

      res.status(200).json({ ok: true, queryRes });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao consultar documento na AGT.',
      });
    }
  });

  /**
   * POST /api/agt/invoices/validate
   * Validador prévio de estrutura e assinaturas JWS (validarDocumento).
   */
  router.post('/invoices/validate', async (req: AuthenticatedRequest, res) => {
    try {
      const rawBody = (req.body || {}) as {
        companyId?: string;
        document?: AgtDocumentPayload;
      } & Partial<AgtDocumentPayload>;

      const rawCompanyId = String(rawBody.companyId || req.query.companyId || '');
      const authCtx = await authorizeTenantAccess(req, res, rawCompanyId, [
        'pos_sell',
        'a4_sell',
        'saft_export',
        'audit_view',
      ]);
      if (!authCtx) return;

      const doc = (rawBody.document || rawBody) as AgtDocumentPayload;
      if (!doc || typeof doc !== 'object' || Object.keys(doc).length === 0) {
        res.status(400).json({ ok: false, error: 'Documento ausente no pedido.' });
        return;
      }

      const expectedNif = getRegisteredCompanyNif(authCtx.membership);
      if (expectedNif && doc.companyTaxID && normalizeCompanyNif(doc.companyTaxID) !== expectedNif) {
        res.status(403).json({
          ok: false,
          error: 'O NIF do documento não corresponde à empresa autenticada.',
        });
        return;
      }

      const validation = await agtClient.validarDocumento(doc);
      await recordAudit(authCtx.db, authCtx.companyId, {
        actorUid: req.firebaseUser!.uid,
        actorEmail: req.firebaseUser!.email || '',
        actorRole: authCtx.membership.role,
        action: 'AGT_DOCUMENT_VALIDATE',
        targetType: 'agt_document',
        targetId: doc.documentNo || 'S/N',
        summary: `Validação estrutural/JWS do documento ${doc.documentNo || 'S/N'} (${validation.valid ? 'válido' : 'inválido'}).`,
        outcome: 'allowed',
      });

      res.status(validation.valid ? 200 : 422).json({
        ok: validation.valid,
        validation,
      });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao validar documento.',
      });
    }
  });

  /**
   * POST /api/agt/series/request
   * Solicitação formal de série fiscal à AGT (solicitarSerie).
   */
  router.post('/series/request', async (req: AuthenticatedRequest, res) => {
    try {
      const input = (req.body || {}) as Partial<SolicitarSerieInput>;
      const authCtx = await authorizeTenantAccess(
        req,
        res,
        String(input.companyId || ''),
        ['series_manage'],
        { requireActiveCompany: true }
      );
      if (!authCtx) return;

      if (!input.seriesCode || !input.documentType) {
        res.status(400).json({
          ok: false,
          error: 'companyId, seriesCode e documentType são obrigatórios para solicitar série.',
        });
        return;
      }

      const record = solicitarSerie({
        ...(input as SolicitarSerieInput),
        companyId: authCtx.companyId,
        operator: String(
          input.operator || req.firebaseUser?.email || req.firebaseUser?.uid || 'Operador'
        ),
      });

      await recordAudit(authCtx.db, authCtx.companyId, {
        actorUid: req.firebaseUser!.uid,
        actorEmail: req.firebaseUser!.email || '',
        actorRole: authCtx.membership.role,
        action: 'AGT_SERIES_REQUEST',
        targetType: 'fiscal_series',
        targetId: record.id,
        summary: `Série fiscal solicitada: ${record.documentType} ${record.seriesCode}/${record.seriesYear} (${record.environment}).`,
        outcome: 'allowed',
      });

      res.status(201).json({ ok: true, series: record });
    } catch (err: unknown) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao solicitar série fiscal à AGT.',
      });
    }
  });

  /**
   * GET /api/agt/series/list
   * Listagem das séries fiscais da empresa (listarSeries).
   */
  router.get('/series/list', async (req: AuthenticatedRequest, res) => {
    try {
      const rawCompanyId = String(req.query.companyId || '');
      const authCtx = await authorizeTenantAccess(req, res, rawCompanyId, [
        'series_view',
        'series_manage',
        'saft_export',
        'master_view',
        'pos_sell',
        'a4_sell',
      ]);
      if (!authCtx) return;

      const seriesYear = req.query.seriesYear
        ? parseInt(String(req.query.seriesYear), 10)
        : undefined;
      const documentType = req.query.documentType as any;
      const status = req.query.status as any;

      const list = listarSeries({
        companyId: authCtx.companyId,
        seriesYear,
        documentType,
        status,
      });

      res.status(200).json({ ok: true, series: list });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao listar séries fiscais.',
      });
    }
  });

  return router;
}

export const agtRouter = createAgtRouter();

