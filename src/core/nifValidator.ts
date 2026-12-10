import type { CustomerType } from './types.ts';

export const NIF_CONSUMIDOR_FINAL = '999999999';

export type NifCategory =
  | 'SINGULAR_NACIONAL'
  | 'EMPRESA'
  | 'COLETIVO'
  | 'ESTRANGEIRO'
  | 'CONSUMIDOR_FINAL';

export type NifValidationStatus = 'VALID' | 'WARNING' | 'INVALID';

export interface ValidateNifOptions {
  category: NifCategory;
  confirmedWarnings?: boolean;
}

export interface ValidateNifResult {
  status: NifValidationStatus;
  valid: boolean;
  canSave: boolean;
  requiresConfirmation: boolean;
  confirmedWarnings: boolean;
  normalizedNif: string;
  category: NifCategory;
  errors: string[];
  warnings: string[];
  message?: string;
}

export interface CanChangeCustomerNifInput {
  currentNif?: unknown;
  newNif?: unknown;
  currentCustomerType?: unknown;
  newCustomerType?: unknown;
  currentCountryCode?: unknown;
  newCountryCode?: unknown;
  currentForeignTaxId?: unknown;
  newForeignTaxId?: unknown;
  currentNormalizedNif?: unknown;
  newNormalizedNif?: unknown;
  hasSignedFiscalDocuments: boolean;
}

export interface CanChangeCustomerNifResult {
  allowed: boolean;
  code?: 'CUSTOMER_NIF_IMMUTABLE';
  reason?: string;
}

const ANGOLA_BI_REGEX = /^[0-9]{9}[A-Z]{2}[0-9]{3}$/;
const ANGOLA_10_DIGIT_NIF_REGEX = /^[0-9]{10}$/;
const ANGOLA_LEGACY_ALPHANUMERIC_REGEX = /^[A-Z0-9]{5,}$/;

/**
 * Normaliza NIF / identificação fiscal (trim, remove espaços/pontos/traços, maiúsculas).
 */
export function normalizeNif(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/[\s.-]+/g, '')
    .toUpperCase();
}

export function isGenericFinalConsumerNifValue(value: unknown): boolean {
  const norm = normalizeNif(value);
  return (
    !norm ||
    norm === NIF_CONSUMIDOR_FINAL ||
    norm === 'CONSUMIDORFINAL' ||
    norm === '000000000'
  );
}

export function mapCustomerTypeToNifCategory(
  customerType?: CustomerType | string | null
): NifCategory {
  switch (String(customerType || '').trim().toUpperCase()) {
    case 'EMPRESA':
      return 'EMPRESA';
    case 'COLETIVO':
      return 'COLETIVO';
    case 'ESTRANGEIRO':
      return 'ESTRANGEIRO';
    case 'CONSUMIDOR_FINAL':
      return 'CONSUMIDOR_FINAL';
    case 'PARTICULAR':
    default:
      return 'SINGULAR_NACIONAL';
  }
}

/**
 * Valida NIF segundo as regras fiscais da AGT (Angola):
 * - 999999999 -> VALID (CONSUMIDOR_FINAL)
 * - CONSUMIDOR_FINAL com valor diferente de 999999999 -> INVALID
 * - SINGULAR_NACIONAL:
 *   - ^[0-9]{9}[A-Z]{2}[0-9]{3}$ (BI) -> VALID
 *   - ^[0-9]{10}$ (Sequencial AGT) -> WARNING (exige confirmedWarnings: true)
 *   - ^[A-Z0-9]{5,}$ (BI antigo / outro alfanumérico válido >= 5) -> WARNING (exige confirmedWarnings: true)
 *   - Caso contrário -> INVALID
 * - EMPRESA | COLETIVO | ESTRANGEIRO:
 *   - Exige estritamente ^[0-9]{10}$ (caso contrário -> INVALID)
 *   - EMPRESA | COLETIVO que não inicia por '5' -> WARNING (não bloqueante por defeito)
 */
export function validateNif(
  value: unknown,
  options: ValidateNifOptions
): ValidateNifResult {
  const normalizedNif = normalizeNif(value);
  const confirmedWarnings = Boolean(options.confirmedWarnings);
  const category = options.category;

  if (normalizedNif === NIF_CONSUMIDOR_FINAL) {
    return {
      status: 'VALID',
      valid: true,
      canSave: true,
      requiresConfirmation: false,
      confirmedWarnings,
      normalizedNif,
      category: 'CONSUMIDOR_FINAL',
      errors: [],
      warnings: [],
    };
  }

  if (category === 'CONSUMIDOR_FINAL') {
    const msg = `Consumidor Final deve utilizar o NIF genérico ${NIF_CONSUMIDOR_FINAL}.`;
    return {
      status: 'INVALID',
      valid: false,
      canSave: false,
      requiresConfirmation: false,
      confirmedWarnings,
      normalizedNif,
      category: 'CONSUMIDOR_FINAL',
      errors: [msg],
      warnings: [],
      message: msg,
    };
  }

  if (category === 'SINGULAR_NACIONAL') {
    if (!normalizedNif) {
      const msg = 'Indique o NIF ou número de Bilhete de Identidade (BI) do cliente.';
      return {
        status: 'INVALID',
        valid: false,
        canSave: false,
        requiresConfirmation: false,
        confirmedWarnings,
        normalizedNif,
        category,
        errors: [msg],
        warnings: [],
        message: msg,
      };
    }

    if (ANGOLA_BI_REGEX.test(normalizedNif)) {
      return {
        status: 'VALID',
        valid: true,
        canSave: true,
        requiresConfirmation: false,
        confirmedWarnings,
        normalizedNif,
        category,
        errors: [],
        warnings: [],
      };
    }

    if (ANGOLA_10_DIGIT_NIF_REGEX.test(normalizedNif)) {
      const msg =
        'NIF sequencial AGT de 10 dígitos para pessoa singular. Confirme expressamente se o número está correcto antes de gravar.';
      return {
        status: 'WARNING',
        valid: confirmedWarnings,
        canSave: confirmedWarnings,
        requiresConfirmation: true,
        confirmedWarnings,
        normalizedNif,
        category,
        errors: [],
        warnings: [msg],
        message: msg,
      };
    }

    if (ANGOLA_LEGACY_ALPHANUMERIC_REGEX.test(normalizedNif)) {
      const msg =
        'Formato alfanumérico alternativo (ex.: BI antigo). Confirme que o documento fiscal está correcto antes de gravar.';
      return {
        status: 'WARNING',
        valid: confirmedWarnings,
        canSave: confirmedWarnings,
        requiresConfirmation: true,
        confirmedWarnings,
        normalizedNif,
        category,
        errors: [],
        warnings: [msg],
        message: msg,
      };
    }

    const msg =
      'NIF inválido para Pessoa Singular Nacional. Use o BI (9 dígitos + 2 letras + 3 dígitos), NIF sequencial AGT (10 dígitos) ou formato alfanumérico com mínimo de 5 caracteres.';
    return {
      status: 'INVALID',
      valid: false,
      canSave: false,
      requiresConfirmation: false,
      confirmedWarnings,
      normalizedNif,
      category,
      errors: [msg],
      warnings: [],
      message: msg,
    };
  }

  // EMPRESA | COLETIVO | ESTRANGEIRO
  if (!ANGOLA_10_DIGIT_NIF_REGEX.test(normalizedNif)) {
    const msg =
      'NIF inválido: para esta categoria são obrigatórios exactamente 10 dígitos numéricos (ex.: 5001234567).';
    return {
      status: 'INVALID',
      valid: false,
      canSave: false,
      requiresConfirmation: false,
      confirmedWarnings,
      normalizedNif,
      category,
      errors: [msg],
      warnings: [],
      message: msg,
    };
  }

  if ((category === 'EMPRESA' || category === 'COLETIVO') && !normalizedNif.startsWith('5')) {
    const msg =
      'NIF de empresa/entidade colectiva em Angola inicia habitualmente por "5". Verifique se o NIF está correcto.';
    return {
      status: 'WARNING',
      valid: true,
      canSave: confirmedWarnings,
      requiresConfirmation: false,
      confirmedWarnings,
      normalizedNif,
      category,
      errors: [],
      warnings: [msg],
      message: msg,
    };
  }

  return {
    status: 'VALID',
    valid: true,
    canSave: true,
    requiresConfirmation: false,
    confirmedWarnings,
    normalizedNif,
    category,
    errors: [],
    warnings: [],
  };
}

function parseNormalizedForeignIdentity(
  normalizedValue: unknown
): { countryCode: string; taxId: string } | null {
  const raw = String(normalizedValue ?? '').trim().toUpperCase();
  const colonIdx = raw.indexOf(':');
  if (colonIdx <= 0) return null;
  const countryCode = raw.slice(0, colonIdx).trim();
  const taxId = normalizeNif(raw.slice(colonIdx + 1));
  if (!countryCode || !taxId) return null;
  return { countryCode, taxId };
}

function resolveComparableFiscalIdentity(params: {
  nif?: unknown;
  customerType?: unknown;
  countryCode?: unknown;
  foreignTaxId?: unknown;
  normalizedNif?: unknown;
}): { isGeneric: boolean; identityKey: string } {
  const rawType = String(params.customerType ?? '').trim().toUpperCase();
  const rawCountry = String(params.countryCode ?? '').trim().toUpperCase();
  const parsedFromNormalized = parseNormalizedForeignIdentity(params.normalizedNif);
  const rawForeignTaxId = normalizeNif(params.foreignTaxId);
  const rawNifNorm = normalizeNif(params.nif);

  const isForeign =
    rawType === 'ESTRANGEIRO' ||
    Boolean(parsedFromNormalized) ||
    Boolean(rawForeignTaxId) ||
    Boolean(rawCountry && rawCountry !== 'AO');

  if (isForeign) {
    const resolvedCountry =
      rawCountry || parsedFromNormalized?.countryCode || 'AO';
    const resolvedTaxId =
      rawForeignTaxId ||
      parsedFromNormalized?.taxId ||
      rawNifNorm;
    if (isGenericFinalConsumerNifValue(resolvedTaxId)) {
      return { isGeneric: true, identityKey: '' };
    }
    return {
      isGeneric: false,
      identityKey: `FOREIGN:${resolvedCountry}:${resolvedTaxId}`,
    };
  }

  const nationalNorm =
    rawNifNorm || normalizeNif(params.normalizedNif);
  if (isGenericFinalConsumerNifValue(nationalNorm)) {
    return { isGeneric: true, identityKey: '' };
  }
  return {
    isGeneric: false,
    identityKey: `AO:${nationalNorm}`,
  };
}

/**
 * Regra de imutabilidade fiscal do NIF / identidade fiscal do cliente:
 * Bloqueia alteração do NIF (ou countryCode/foreignTaxId em estrangeiros)
 * quando o cliente já possui documentos fiscais assinados e o NIF actual não é
 * o genérico de Consumidor Final (999999999).
 */
export function canChangeCustomerNif(
  input: CanChangeCustomerNifInput
): CanChangeCustomerNifResult {
  if (!input.hasSignedFiscalDocuments) {
    return { allowed: true };
  }

  const currentIdentity = resolveComparableFiscalIdentity({
    nif: input.currentNif,
    customerType: input.currentCustomerType,
    countryCode: input.currentCountryCode,
    foreignTaxId: input.currentForeignTaxId,
    normalizedNif: input.currentNormalizedNif,
  });

  if (currentIdentity.isGeneric) {
    return { allowed: true };
  }

  const nextIdentity = resolveComparableFiscalIdentity({
    nif: input.newNif,
    customerType: input.newCustomerType,
    countryCode: input.newCountryCode,
    foreignTaxId: input.newForeignTaxId,
    normalizedNif: input.newNormalizedNif,
  });

  if (
    !nextIdentity.isGeneric &&
    currentIdentity.identityKey === nextIdentity.identityKey
  ) {
    return { allowed: true };
  }

  return {
    allowed: false,
    code: 'CUSTOMER_NIF_IMMUTABLE',
    reason:
      'Não é possível alterar o NIF ou identificação fiscal deste cliente porque já existem documentos fiscais assinados emitidos em seu nome.',
  };
}

export function isSignedFiscalDocumentRecord(invoice: {
  docType?: unknown;
  saftHashFull?: unknown;
  saftHash4?: unknown;
}): boolean {
  const docType = String(invoice.docType || '').trim().toUpperCase();
  if (docType === 'FP') {
    return false;
  }
  return Boolean(
    String(invoice.saftHashFull || '').trim() ||
      String(invoice.saftHash4 || '').trim()
  );
}

export function customerHasSignedFiscalDocuments(
  customerId: string,
  invoices: ReadonlyArray<{
    customerId?: unknown;
    companyId?: unknown;
    docType?: unknown;
    saftHashFull?: unknown;
    saftHash4?: unknown;
  }>,
  options?: { companyId?: string }
): boolean {
  const targetId = String(customerId || '').trim();
  if (!targetId) return false;
  const targetCompanyId = String(options?.companyId || '').trim();
  return invoices.some((inv) => {
    if (String(inv.customerId || '').trim() !== targetId) return false;
    if (targetCompanyId) {
      const invCompId = String(inv.companyId || '').trim();
      if (invCompId && invCompId !== targetCompanyId) return false;
    }
    return isSignedFiscalDocumentRecord(inv);
  });
}
