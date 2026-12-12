import {
  isDevSandboxCompany,
  isDevSandboxRuntime,
} from './devSandbox';
import {
  CompanyMember,
  CompanyRecord,
  isJaimonaOwnerEmail,
  isPlatformAdminEmail,
  JAIMONA_COMPANY_ID,
} from './types';

export const ANON_TRIAL_MAX_HOURS = 72;
export const ANON_TRIAL_MAX_DOCUMENTS = 10;
export const ANON_TRIAL_WARNING_HOURS = 24;
export const ANON_TRIAL_WARNING_DOCUMENTS = 3;

export const ANON_TRIAL_META_KEY = 'terminal_anon_trial_v1';
export const ANON_TRIAL_LOCALSTORAGE_KEY = 'sila_terminal_anon_trial_v1';

export const ANON_TRIAL_WARNING_MESSAGE =
  'Registe a sua empresa gratuitamente com Google para continuar a utilizar o SILA-Billing.';

export interface AnonymousTerminalTrialRecord {
  anonTrialStartedAtIso: string;
  anonDocumentsCount: number;
  anonTrialCompanyId: string;
  maxObservedIso: string;
  registeredUid?: string;
  registeredEmail?: string;
  registeredCompanyId?: string;
  registeredAtIso?: string;
  updatedAtIso: string;
}

export interface OfficialRegistrationAuthUser {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
}

export type AnonymousTrialStage = 'REGISTERED' | 'ACTIVE' | 'WARNING' | 'EXPIRED';

export type AnonymousTrialExpiredReason = 'TIME_72H' | 'DOCUMENTS_10' | null;

export interface AnonymousTrialEvaluation {
  stage: AnonymousTrialStage;
  isOfficiallyRegistered: boolean;
  isExpired: boolean;
  isWarning: boolean;
  expiredReason: AnonymousTrialExpiredReason;
  anonTrialStartedAtIso: string | null;
  effectiveNowIso: string;
  elapsedHours: number;
  remainingHours: number;
  usedDocuments: number;
  remainingDocuments: number;
  maxHours: number;
  maxDocuments: number;
  warningMessage: string | null;
  blockingMessage: string | null;
  hasValidGoogleSession: boolean;
  hasCloudConfirmation: boolean;
  requiresGoogleSignInForSecondCompany: boolean;
  requiresGoogleAuthForProduction: boolean;
}

export function parseValidIsoTimestampMs(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

export function maxIsoTimestamp(...candidates: Array<string | null | undefined>): string {
  let bestMs = -Infinity;
  let bestIso = '';
  for (const c of candidates) {
    const ms = parseValidIsoTimestampMs(c);
    if (ms !== null && ms > bestMs) {
      bestMs = ms;
      bestIso = new Date(ms).toISOString();
    }
  }
  return bestIso || new Date().toISOString();
}

export function minIsoTimestamp(...candidates: Array<string | null | undefined>): string | null {
  let bestMs = Infinity;
  let bestIso: string | null = null;
  for (const c of candidates) {
    const ms = parseValidIsoTimestampMs(c);
    if (ms !== null && ms < bestMs) {
      bestMs = ms;
      bestIso = new Date(ms).toISOString();
    }
  }
  return bestIso;
}

export function sanitizeTerminalTrialRecord(
  raw: unknown,
  fallbackNowIso = new Date().toISOString()
): AnonymousTerminalTrialRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const startedIso = minIsoTimestamp(
    typeof obj.anonTrialStartedAtIso === 'string' ? obj.anonTrialStartedAtIso : null
  );
  const companyId =
    typeof obj.anonTrialCompanyId === 'string' ? obj.anonTrialCompanyId.trim().slice(0, 128) : '';
  if (!startedIso && !companyId) return null;

  const rawCount = Number(obj.anonDocumentsCount);
  const anonDocumentsCount =
    Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;

  const resolvedStartedIso = startedIso || maxIsoTimestamp(fallbackNowIso);
  const maxObservedIso = maxIsoTimestamp(
    resolvedStartedIso,
    typeof obj.maxObservedIso === 'string' ? obj.maxObservedIso : null,
    fallbackNowIso
  );

  const registeredUid =
    typeof obj.registeredUid === 'string' && obj.registeredUid.trim()
      ? obj.registeredUid.trim().slice(0, 128)
      : undefined;
  const registeredEmail =
    typeof obj.registeredEmail === 'string' && obj.registeredEmail.trim()
      ? obj.registeredEmail.trim().slice(0, 160)
      : undefined;
  const registeredCompanyId =
    typeof obj.registeredCompanyId === 'string' && obj.registeredCompanyId.trim()
      ? obj.registeredCompanyId.trim().slice(0, 128)
      : undefined;
  const registeredAtIso =
    typeof obj.registeredAtIso === 'string' && parseValidIsoTimestampMs(obj.registeredAtIso) !== null
      ? new Date(parseValidIsoTimestampMs(obj.registeredAtIso)!).toISOString()
      : undefined;

  return {
    anonTrialStartedAtIso: resolvedStartedIso,
    anonDocumentsCount,
    anonTrialCompanyId: companyId,
    maxObservedIso,
    ...(registeredUid ? { registeredUid } : {}),
    ...(registeredEmail ? { registeredEmail } : {}),
    ...(registeredCompanyId ? { registeredCompanyId } : {}),
    ...(registeredAtIso ? { registeredAtIso } : {}),
    updatedAtIso: maxIsoTimestamp(
      typeof obj.updatedAtIso === 'string' ? obj.updatedAtIso : null,
      fallbackNowIso
    ),
  };
}

export function mergeTerminalTrialRecords(
  primary: Partial<AnonymousTerminalTrialRecord> | null | undefined,
  secondary: Partial<AnonymousTerminalTrialRecord> | null | undefined,
  nowIso = new Date().toISOString()
): AnonymousTerminalTrialRecord | null {
  const a = sanitizeTerminalTrialRecord(primary, nowIso);
  const b = sanitizeTerminalTrialRecord(secondary, nowIso);
  if (!a && !b) return null;
  if (!a) return b;
  if (!b) return a;

  const anonTrialStartedAtIso =
    minIsoTimestamp(a.anonTrialStartedAtIso, b.anonTrialStartedAtIso) || a.anonTrialStartedAtIso;
  const anonDocumentsCount = Math.max(a.anonDocumentsCount, b.anonDocumentsCount);
  const anonTrialCompanyId = a.anonTrialCompanyId || b.anonTrialCompanyId;
  const maxObservedIso = maxIsoTimestamp(
    anonTrialStartedAtIso,
    a.maxObservedIso,
    b.maxObservedIso,
    nowIso
  );

  const regSource = a.registeredUid && a.registeredAtIso ? a : b.registeredUid && b.registeredAtIso ? b : null;

  return {
    anonTrialStartedAtIso,
    anonDocumentsCount,
    anonTrialCompanyId,
    maxObservedIso,
    ...(regSource?.registeredUid ? { registeredUid: regSource.registeredUid } : {}),
    ...(regSource?.registeredEmail ? { registeredEmail: regSource.registeredEmail } : {}),
    ...(regSource?.registeredCompanyId ? { registeredCompanyId: regSource.registeredCompanyId } : {}),
    ...(regSource?.registeredAtIso ? { registeredAtIso: regSource.registeredAtIso } : {}),
    updatedAtIso: maxIsoTimestamp(a.updatedAtIso, b.updatedAtIso, nowIso),
  };
}

export function readTerminalTrialFromLocalStorage(): AnonymousTerminalTrialRecord | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ANON_TRIAL_LOCALSTORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeTerminalTrialRecord(parsed);
  } catch {
    return null;
  }
}

export function writeTerminalTrialToLocalStorage(record: AnonymousTerminalTrialRecord): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ANON_TRIAL_LOCALSTORAGE_KEY, JSON.stringify(record));
  } catch {
    // Silencioso se localStorage estiver bloqueado/cheio
  }
}

export function hasVerifiedGoogleSession(
  authUser?: OfficialRegistrationAuthUser | null
): boolean {
  return Boolean(
    authUser &&
      typeof authUser.uid === 'string' &&
      authUser.uid.trim().length > 0 &&
      typeof authUser.email === 'string' &&
      authUser.email.trim().includes('@') &&
      authUser.emailVerified === true
  );
}

/**
 * Verificação anti-bypass: nunca aceita apenas alteração no IndexedDB.
 * Exige sessão válida do Firebase Auth (Google) + confirmação real prévia no Firestore
 * (ou inspeção autorizada do Super-Admin), vinculando ownerUid/membro activo.
 */
export function isCompanyOfficiallyGoogleRegistered(params: {
  company: Pick<
    CompanyRecord,
    | 'id'
    | 'ownerUid'
    | 'ownerEmail'
    | 'cloudRegistrationConfirmedAtIso'
    | 'cloudRegistrationConfirmedUid'
  >;
  authUser?: OfficialRegistrationAuthUser | null;
  members?: ReadonlyArray<Pick<CompanyMember, 'uid' | 'email' | 'status' | 'active'>>;
  supportCompanyId?: string | null;
}): {
  isOfficiallyRegistered: boolean;
  hasValidGoogleSession: boolean;
  hasCloudConfirmation: boolean;
} {
  const { company, authUser, members = [], supportCompanyId } = params;
  const hasValidGoogleSession = hasVerifiedGoogleSession(authUser);
  if (!hasValidGoogleSession || !company?.id || !authUser?.uid) {
    return {
      isOfficiallyRegistered: false,
      hasValidGoogleSession,
      hasCloudConfirmation: false,
    };
  }

  const uid = authUser.uid.trim();
  const emailLower = String(authUser.email || '').trim().toLowerCase();

  if (supportCompanyId && supportCompanyId === company.id && isPlatformAdminEmail(emailLower)) {
    return {
      isOfficiallyRegistered: true,
      hasValidGoogleSession: true,
      hasCloudConfirmation: true,
    };
  }

  const hasConfirmedFirestoreRecord = Boolean(
    company.cloudRegistrationConfirmedAtIso &&
      parseValidIsoTimestampMs(company.cloudRegistrationConfirmedAtIso) !== null &&
      company.cloudRegistrationConfirmedUid === uid
  );

  const isMatchedOwner =
    (company.ownerUid && company.ownerUid === uid) ||
    (company.id === JAIMONA_COMPANY_ID && isJaimonaOwnerEmail(emailLower));

  const isMatchedActiveCloudMember = members.some(
    (m) =>
      m.uid === uid &&
      m.active !== false &&
      m.status !== 'suspended' &&
      m.status !== 'pending_invite'
  );

  const hasCloudConfirmation = Boolean(
    hasConfirmedFirestoreRecord && (isMatchedOwner || isMatchedActiveCloudMember)
  );

  return {
    isOfficiallyRegistered: hasCloudConfirmation,
    hasValidGoogleSession,
    hasCloudConfirmation,
  };
}

export function evaluateTerminalAnonymousTrial(params: {
  company: CompanyRecord;
  trial: AnonymousTerminalTrialRecord | null;
  authUser?: OfficialRegistrationAuthUser | null;
  members?: ReadonlyArray<Pick<CompanyMember, 'uid' | 'email' | 'status' | 'active'>>;
  supportCompanyId?: string | null;
  latestInvoiceIso?: string | null;
  fallbackCompanyInvoiceCount?: number;
  nowIso?: string;
}): AnonymousTrialEvaluation {
  const {
    company,
    trial,
    authUser,
    members = [],
    supportCompanyId = null,
    latestInvoiceIso = null,
    fallbackCompanyInvoiceCount = 0,
    nowIso = new Date().toISOString(),
  } = params;

  if (isDevSandboxCompany(company) && isDevSandboxRuntime()) {
    return {
      stage: 'REGISTERED',
      isOfficiallyRegistered: true,
      isExpired: false,
      isWarning: false,
      expiredReason: null,
      anonTrialStartedAtIso: null,
      effectiveNowIso: nowIso,
      elapsedHours: 0,
      remainingHours: ANON_TRIAL_MAX_HOURS,
      usedDocuments: 0,
      remainingDocuments: ANON_TRIAL_MAX_DOCUMENTS,
      maxHours: ANON_TRIAL_MAX_HOURS,
      maxDocuments: ANON_TRIAL_MAX_DOCUMENTS,
      warningMessage: null,
      blockingMessage: null,
      hasValidGoogleSession: hasVerifiedGoogleSession(authUser),
      hasCloudConfirmation: false,
      requiresGoogleSignInForSecondCompany: false,
      requiresGoogleAuthForProduction: false,
    };
  }

  const regStatus = isCompanyOfficiallyGoogleRegistered({
    company,
    authUser,
    members,
    supportCompanyId,
  });

  const effectiveNowIso = maxIsoTimestamp(
    nowIso,
    trial?.maxObservedIso,
    company?.maxObservedIso,
    latestInvoiceIso
  );
  const effectiveNowMs = parseValidIsoTimestampMs(effectiveNowIso) ?? Date.now();

  const startedAtIso = trial?.anonTrialStartedAtIso
    ? minIsoTimestamp(trial.anonTrialStartedAtIso, company?.createdAtIso)
    : company?.id
      ? minIsoTimestamp(company.createdAtIso, effectiveNowIso)
      : null;

  const usedDocuments = Math.max(
    0,
    trial?.anonDocumentsCount ?? 0,
    company?.id && (!trial?.anonTrialCompanyId || trial.anonTrialCompanyId === company.id)
      ? Math.max(0, Math.floor(fallbackCompanyInvoiceCount))
      : 0
  );

  if (regStatus.isOfficiallyRegistered) {
    return {
      stage: 'REGISTERED',
      isOfficiallyRegistered: true,
      isExpired: false,
      isWarning: false,
      expiredReason: null,
      anonTrialStartedAtIso: startedAtIso,
      effectiveNowIso,
      elapsedHours: 0,
      remainingHours: ANON_TRIAL_MAX_HOURS,
      usedDocuments,
      remainingDocuments: Math.max(0, ANON_TRIAL_MAX_DOCUMENTS - usedDocuments),
      maxHours: ANON_TRIAL_MAX_HOURS,
      maxDocuments: ANON_TRIAL_MAX_DOCUMENTS,
      warningMessage: null,
      blockingMessage: null,
      hasValidGoogleSession: regStatus.hasValidGoogleSession,
      hasCloudConfirmation: regStatus.hasCloudConfirmation,
      requiresGoogleSignInForSecondCompany: !regStatus.hasValidGoogleSession,
      requiresGoogleAuthForProduction: false,
    };
  }

  const startedMs = parseValidIsoTimestampMs(startedAtIso) ?? effectiveNowMs;
  const elapsedMs = Math.max(0, effectiveNowMs - startedMs);
  const elapsedHours = elapsedMs / (60 * 60 * 1000);
  const maxMs = ANON_TRIAL_MAX_HOURS * 60 * 60 * 1000;
  const remainingHours = Math.max(0, ANON_TRIAL_MAX_HOURS - elapsedHours);
  const remainingDocuments = Math.max(0, ANON_TRIAL_MAX_DOCUMENTS - usedDocuments);

  const expiredByDocs = usedDocuments >= ANON_TRIAL_MAX_DOCUMENTS;
  const expiredByTime = Boolean(startedAtIso) && elapsedMs >= maxMs;
  const isExpired = Boolean(company?.id || trial?.anonTrialCompanyId) && (expiredByDocs || expiredByTime);

  const expiredReason: AnonymousTrialExpiredReason = !isExpired
    ? null
    : expiredByDocs
      ? 'DOCUMENTS_10'
      : 'TIME_72H';

  const isWarning =
    Boolean(company?.id) &&
    !isExpired &&
    (remainingHours <= ANON_TRIAL_WARNING_HOURS || remainingDocuments <= ANON_TRIAL_WARNING_DOCUMENTS);

  const blockingMessage = !isExpired
    ? null
    : expiredReason === 'DOCUMENTS_10'
      ? `Atingiu o limite de ${ANON_TRIAL_MAX_DOCUMENTS} documentos no modo inicial sem registo. ${ANON_TRIAL_WARNING_MESSAGE}`
      : `Concluiu as ${ANON_TRIAL_MAX_HOURS} horas de utilização inicial sem registo. ${ANON_TRIAL_WARNING_MESSAGE}`;

  return {
    stage: isExpired ? 'EXPIRED' : isWarning ? 'WARNING' : 'ACTIVE',
    isOfficiallyRegistered: false,
    isExpired,
    isWarning,
    expiredReason,
    anonTrialStartedAtIso: startedAtIso,
    effectiveNowIso,
    elapsedHours,
    remainingHours,
    usedDocuments,
    remainingDocuments,
    maxHours: ANON_TRIAL_MAX_HOURS,
    maxDocuments: ANON_TRIAL_MAX_DOCUMENTS,
    warningMessage: isWarning ? ANON_TRIAL_WARNING_MESSAGE : null,
    blockingMessage,
    hasValidGoogleSession: regStatus.hasValidGoogleSession,
    hasCloudConfirmation: regStatus.hasCloudConfirmation,
    requiresGoogleSignInForSecondCompany: !regStatus.hasValidGoogleSession,
    requiresGoogleAuthForProduction: true,
  };
}

export function canStartAdditionalCompanyOnTerminal(params: {
  existingCompaniesCount: number;
  trial: AnonymousTerminalTrialRecord | null;
  authUser?: OfficialRegistrationAuthUser | null;
}): { allowed: boolean; reason?: string } {
  const { existingCompaniesCount, trial, authUser } = params;
  const isFirstCompanyEver = existingCompaniesCount === 0 && !trial?.anonTrialCompanyId;
  if (isFirstCompanyEver) {
    return { allowed: true };
  }
  if (hasVerifiedGoogleSession(authUser)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason:
      'Para criar uma segunda empresa neste terminal ou reiniciar após o período inicial, inicie sessão com a sua conta Google.',
  };
}
