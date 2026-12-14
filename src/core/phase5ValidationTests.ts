/**
 * SILA-Billing — Suíte de Testes e Validação Integral (Fase 5)
 *
 * Cobre os 5 pilares exigidos na Fase 5:
 * 1. Fiscalidade & Cálculos Tributários (multi-taxa 0%, 1% Cabinda, 5%, 7%, 14%, retenções, descontos, NC/ND)
 * 2. Isolamento Multiempresa & Snapshots Históricos Imutáveis
 * 3. Funcionamento Offline & Persistência Determinística
 * 4. Sincronização Cloud & Conformidade estrita com allowlists de `firestore.rules`
 * 5. Regressão (Paridade Desktop/Mobile + Bugfix IVA 0%) e Validação Estrita XSD SAF-T (AO) v1.01_01
 */

import {
  buildMasterProfileMap,
  hydrateProfileFromCloud,
  sanitizeEstablishmentsForCloud,
  sanitizeIssuerSnapshotForCloud,
  sanitizeWarehousesForCloud,
} from './cloudMasterMapper.ts';
import {
  calculateInvoiceTotals,
  formatKzNumber,
  roundKz,
} from './billingEngine.ts';
import {
  evaluateCompanyMasterCompleteness,
  validateLogoDataUrl,
} from './companyValidator.ts';
import {
  generateSaftAoXml,
} from './saftGenerator.ts';
import {
  validateSaftAoXsdStrict,
} from './saftXsdValidator.ts';
import {
  listarSeries,
  mergeSeriesFromCloud,
  obterSerieAtiva,
  reservarProximoNumeroFiscal,
  seriesStorage,
  solicitarSerie,
  validarPermissaoEmissaoFiscal,
} from './seriesManager.ts';
import {
  calculateAgtDocumentTotals,
  calculateAgtLineItem,
  convertCartItemsToAgtLines,
  validateAgtTaxCompliance,
} from './taxEngine.ts';
import {
  buildAgtQrCanonicalString,
  parseAgtQrString,
} from './fiscalQrGenerator.ts';
import {
  buildInvoiceIssuerSnapshot,
  canCompanySyncCloudData,
  createDefaultEstablishmentForCompany,
  formatIssuerAddressWithLocality,
  hasPaidCommercialEntitlement,
  JAIMONA_COMPANY,
  JAIMONA_COMPANY_ID,
  resolveCompanyProfileFromSnapshot,
  resolveEstablishmentLocality,
  VITRONIS_INSTITUTIONAL,
  type AppSettings,
  type CashMovement,
  type CashSession,
  type CommittedCheckoutOpRecord,
  type CompanyProfile,
  type Customer,
  type InvoiceRecord,
  type Product,
  type StockMovement,
  type Supplier,
  type SyncConflictRecord,
  type TaxRate,
} from './types.ts';
import {
  buildDevSandboxDataset,
  DEV_SANDBOX_COMPANY_ID,
  DEV_SANDBOX_NIF,
  DEV_SANDBOX_PHOTO_PRODUCT_IDS,
  DEV_SANDBOX_TEST_PINS,
  isDevSandboxCompany,
  isDevSandboxCompanyId,
  isDevSandboxRuntime,
} from './devSandbox.ts';
import {
  analyzePrePushSyncConflicts,
  checkDuplicateCheckoutSubmission,
  computeCartFingerprint,
  computeProductFingerprint,
  detectHashChainForks,
  generateUniqueEntityId,
  reassignCollidingLocalInvoice,
  reconcileConcurrentStock,
  withTerminalExecutionLock,
} from './syncIntegrity.ts';
import {
  localDb,
  normalizeCompanyMasterProfile,
  registerNewCompanyLocal,
  resolveProductPhotoVariant,
} from '../services/localStore.ts';
import {
  buildProductPhotoKey,
  computeContainRect,
  computeProportionalFitSize,
  detectNonBackgroundBounds,
  extractImageHeaderDimensions,
  inspectAndValidateImageHeader,
  processProductPhoto,
  PRODUCT_PHOTO_HEADER_READ_BYTES,
  PRODUCT_PHOTO_MAX_INPUT_BYTES,
  PRODUCT_PHOTO_MAX_PIXELS,
  PRODUCT_PHOTO_MAX_SIDE_PX,
  PRODUCT_PHOTO_TARGET_SIZE,
  UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR,
  validateImageDimensions,
  validateProductPhotoFile,
} from './productPhoto.ts';
import {
  generateNextCustomerInternalCode,
  validateAndBuildCustomer,
  validateCustomerForInvoiceEmission,
} from './customerValidator.ts';
import { renderCustomerMasterForm } from '../../frontend/ui/customerForm.ts';
import {
  getInvoiceQrCacheKey,
  renderDocumentHtml,
} from '../../frontend/ui/documentRenderer.ts';
import { renderMasterGovernanceModal } from '../../frontend/ui/masterGovernanceModal.ts';
import { renderMobileOperationalView } from '../../frontend/ui/mobileOperationalView.ts';
import {
  renderGeometricWatermarkLayer,
  renderSilaGeometricMark,
} from '../../frontend/ui/brandIdentity.ts';
import {
  renderAnonymousTrialBanner,
  renderAnonymousTrialBlockingPanel,
  renderNewCompanyModal,
  renderTenantOnboardingView,
} from '../../frontend/ui/multicompanyModals.ts';
import {
  ANON_TRIAL_LOCALSTORAGE_KEY,
  ANON_TRIAL_MAX_DOCUMENTS,
  ANON_TRIAL_MAX_HOURS,
  ANON_TRIAL_META_KEY,
  ANON_TRIAL_WARNING_MESSAGE,
  canStartAdditionalCompanyOnTerminal,
  evaluateTerminalAnonymousTrial,
  isCompanyOfficiallyGoogleRegistered,
  mergeTerminalTrialRecords,
  readTerminalTrialFromLocalStorage,
  type AnonymousTerminalTrialRecord,
} from './anonymousTrial.ts';
import {
  hashMemberPin,
  validatePinFormat,
  verifyMemberPinHash,
} from './rbac.ts';
import { renderTerminalLockScreen } from '../../frontend/ui/rbacViews.ts';
import {
  buildPwaInstallGuideContent,
  detectPwaBrowserPlatform,
  PwaInstallManager,
  resolvePwaInstallState,
  type BeforeInstallPromptEvent,
  type PwaInstallEnvironment,
} from '../../frontend/services/pwaInstallManager.ts';
import {
  buildContextualHelpSpeechScript,
  buildFirstUseSpeechScript,
  FIRST_SALE_GUIDE_DISMISSED_KEY,
  readFirstSaleGuideDismissed,
  renderContextualHelpModal,
  renderFirstUseGuidanceStrip,
  writeFirstSaleGuideDismissed,
} from '../../frontend/ui/contextualHelpView.ts';
import {
  detectVoiceGuidanceCapability,
  normalizeSpokenPortuguese,
  selectPreferredPortugueseVoice,
  speakPortugueseGuidance,
  stopVoiceGuidance,
} from '../../frontend/ui/voiceGuidance.ts';
import {
  CATALOG_VIEW_MODE_STORAGE_KEY,
  readCatalogViewModePreference,
  renderCatalogProductCollection,
  renderCatalogViewModeSelector,
  resolveInitialCatalogViewMode,
  writeCatalogViewModePreference,
} from '../../frontend/ui/posCatalogView.ts';
import {
  generateCatalogOrQuotePdfBytes,
  generateDailySummaryPdfBytes,
  generateInvoicePdfBytes,
  generatePaymentReceiptPdfBytes,
  SILA_PDF_SIGNATURE,
} from './pdfGenerator.ts';
import {
  buildCatalogOrQuoteWhatsAppMessage,
  buildCollectionReminderWhatsAppMessage,
  buildDailyOwnerSummaryWhatsAppMessage,
  buildDocumentWhatsAppMessage,
  buildPaymentReceiptWhatsAppMessage,
  buildWhatsAppUrl,
  normalizeWhatsAppPhone,
  resolveOwnerWhatsAppPhone,
  WHATSAPP_DISCREET_SIGNATURE,
} from './whatsappChannel.ts';
import { renderWhatsAppShareModal } from '../../frontend/ui/whatsappShareModal.ts';
import { buildFinancialIntelligenceSnapshot } from './financialIntelligence.ts';
import {
  renderFinancialIntelligenceGrid,
  renderFinancialIntelligenceModal,
  renderMobileFinancialIntelligenceSection,
} from '../../frontend/ui/financialIntelligenceView.ts';
import {
  applyStagedCustomerImportBatch,
  applyStagedProductImportBatch,
  buildMinimalXlsxBytes,
  buildSampleCustomersCsv,
  buildSampleCustomersXlsx,
  buildSampleProductsCsv,
  buildSampleProductsXlsx,
  parseSpreadsheetFileBytes,
  prepareCustomerImportBatch,
  prepareProductImportBatch,
} from './spreadsheetImport.ts';
import { renderQuickOnboardingModal } from '../../frontend/ui/quickOnboardingWizard.ts';
import {
  buildAccountantAuditTrail,
  buildAccountantMonthlyPackage,
  buildAccountantMonthlyZipPackage,
  buildAccountantMonthOptions,
} from './accountantEngine.ts';
import {
  buildDefaultCompanyRoles,
  hasPermission,
  resolveMemberPermissions,
} from './rbac.ts';
import { canViewerAccessTenant } from '../services/localStore.ts';
import {
  renderAccountantMonthlyDossierHtml,
  renderAccountantWorkspaceHtml,
} from '../../frontend/ui/accountantWorkspace.ts';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`[FASE 5 FALHA]: ${message}`);
  }
}

// Allowlists espelhadas exactamente de `firestore.rules`
const FIRESTORE_MASTER_PROFILE_KEYS = new Set([
  'legalNature', 'cae', 'commercialRegistry', 'shareCapital', 'taxRegime', 'taxOffice',
  'taxEntity', 'defaultExemptionCode', 'isVatRetentionAgent', 'defaultWithholdingTax',
  'specialTaxTerritory', 'agtEnvironment', 'activityStartDate', 'municipality', 'province',
  'postalCode', 'country', 'mobile', 'whatsapp', 'billingEmail', 'website', 'logoUrl',
  'showLogoOnPos', 'showLogoOnA4', 'bankName1', 'iban1', 'accountHolder1', 'swift1',
  'bankName2', 'iban2', 'accountHolder2', 'swift2', 'multicaixaExpressPhone',
  'defaultPaymentTermsDays', 'defaultEstablishmentId', 'establishments', 'warehouses',
  'legalRepresentativeName', 'legalRepresentativeRole', 'legalRepresentativeNif',
  'legalRepresentativePhone', 'accountantName', 'accountantOcpcaNumber',
  'accountantEmail', 'accountantPhone',
]);

const FIRESTORE_ESTABLISHMENT_KEYS = new Set([
  'id', 'code', 'name', 'isHeadquarters', 'address', 'municipality',
  'province', 'phone', 'email', 'defaultCashierCode', 'defaultWarehouseId', 'active',
]);

const FIRESTORE_WAREHOUSE_KEYS = new Set([
  'id', 'code', 'name', 'establishmentId', 'address', 'active',
]);

const FIRESTORE_SNAPSHOT_KEYS = new Set([
  'companyId', 'legalName', 'shortName', 'nif', 'taxRegime', 'taxOffice',
  'commercialRegistry', 'shareCapital', 'cae', 'address', 'municipality',
  'province', 'postalCode', 'cityCountry', 'phone', 'mobile', 'whatsapp',
  'email', 'billingEmail', 'website', 'tagline', 'logoUrl', 'showLogoOnPos',
  'showLogoOnA4', 'bankName1', 'iban1', 'accountHolder1', 'swift1',
  'bankName2', 'iban2', 'accountHolder2', 'swift2', 'multicaixaExpressPhone',
  'establishmentId', 'establishmentCode', 'establishmentName', 'establishmentAddress',
  'establishmentMunicipality', 'establishmentProvince',
  'legalRepresentativeName', 'legalRepresentativeRole', 'capturedAtIso',
]);

export async function runPhase5ValidationTests(): Promise<{ passed: number; total: number }> {
  let passed = 0;
  let total = 0;

  async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
    total++;
    try {
      await fn();
      passed++;
      console.log(`✓ [PASS] ${name}`);
    } catch (err) {
      console.error(`✗ [FAIL] ${name}:`, err);
      throw err;
    }
  }

  console.log('\n=== FASE 5: TESTES INTEGRAIS DE VALIDAÇÃO, OFFLINE, SYNC, REGRESSÃO & XSD ===');

  // -------------------------------------------------------------------------
  // 1. FISCALIDADE & REGRESSÃO DO MOTOR TRIBUTÁRIO
  // -------------------------------------------------------------------------
  await test('5.1 Fiscalidade: conversão multi-taxa, retenções múltiplas (II + IVA_RET) e isenção obrigatória', () => {
    const line14 = calculateAgtLineItem({
      lineNumber: 1,
      productCode: 'SERV-01',
      productDescription: 'Consultoria & Auditoria',
      quantity: 2,
      unitPrice: 50000,
      unitPriceIncludesTax: false,
      taxCode: 'NOR',
      taxPercentage: 14,
    });
    const lineCabinda = calculateAgtLineItem({
      lineNumber: 2,
      productCode: 'CAB-01',
      productDescription: 'Mercadoria Cabinda 1%',
      quantity: 1,
      unitPrice: 10100,
      unitPriceIncludesTax: true,
      taxCode: 'INT',
      taxPercentage: 1,
    });
    const lineIsento = calculateAgtLineItem({
      lineNumber: 3,
      productCode: 'ARR-01',
      productDescription: 'Arroz Cesta Básica',
      quantity: 3,
      unitPrice: 4000,
      unitPriceIncludesTax: true,
      taxCode: 'ISE',
      taxPercentage: 0,
      exemptionCode: 'M10',
    });

    const compliance = validateAgtTaxCompliance([line14, lineCabinda, lineIsento]);
    assert(compliance.valid, `Conformidade devia ser válida: ${compliance.errors.join('; ')}`);

    const consolidated = calculateAgtDocumentTotals([line14, lineCabinda, lineIsento], {
      withholdingTaxes: [
        { type: 'II', ratePct: 6.5, baseAmount: 100000, reason: 'Retenção Serviços' },
        { type: 'IVA_RET', ratePct: 50 },
      ],
    });

    assert(consolidated.totals.totalTaxBaseNOR === 100000, 'Base NOR esperada 100000');
    assert(consolidated.totals.totalTaxAmountNOR === 14000, 'IVA NOR esperado 14000');
    assert(consolidated.totals.totalTaxBaseINT === 10000, 'Base Cabinda INT esperada 10000');
    assert(consolidated.totals.totalTaxAmountINT === 100, 'IVA Cabinda 1% esperado 100');
    assert(consolidated.totals.totalTaxBaseISE === 12000, 'Base isenta esperada 12000');
    // II = 6500; IVA_RET = 50% de 14100 = 7050 => total retenção = 13550
    assert(consolidated.totals.totalWithholdingTax === 13550, `Retenção esperada 13550, obtida ${consolidated.totals.totalWithholdingTax}`);
    assert(consolidated.totals.grossTotal === 136100, `GrossTotal esperado 136100, obtido ${consolidated.totals.grossTotal}`);
    assert(consolidated.totals.netPayableTotal === 122550, `NetPayable esperado 122550, obtido ${consolidated.totals.netPayableTotal}`);

    // Regressão 0% IVA vs 14%: convertCartItemsToAgtLines preserva 0% com M16 sem cair em 14%
    const zeroCart = convertCartItemsToAgtLines(
      [{ productId: 'z1', code: 'Z1', description: 'Medicamento Isento', unit: 'cx', qty: 1, unitPrice: 2500, discountPct: 0, ivaRate: 0, exemptionCode: 'M16' }],
      'M80'
    );
    assert(zeroCart[0]!.taxPercentage === 0 && zeroCart[0]!.taxCode === 'ISE', '0% deve manter taxPercentage=0 e taxCode=ISE');
    assert(zeroCart[0]!.exemptionCode === 'M16', 'Código de isenção M16 explícito deve ser preservado');

    // Reconciliação SAF-T de calculateInvoiceTotals (PVP inclui IVA -> NetTotal + TaxTotal == GrandTotal)
    const posMulti = calculateInvoiceTotals(
      [
        { productId: 'p14', code: 'P14', description: 'Normal 14%', unit: 'un', qty: 1, unitPrice: 11400, discountPct: 0, ivaRate: 14 },
        { productId: 'p1', code: 'P1', description: 'Cabinda 1%', unit: 'un', qty: 1, unitPrice: 2020, discountPct: 0, ivaRate: 1 },
        { productId: 'p5', code: 'P5', description: 'Reduzida 5%', unit: 'un', qty: 1, unitPrice: 1050, discountPct: 0, ivaRate: 5 },
        { productId: 'p0', code: 'P0', description: 'Isento 0%', unit: 'un', qty: 1, unitPrice: 3000, discountPct: 0, ivaRate: 0, exemptionCode: 'M10' },
      ],
      10
    );
    const sumBases =
      posMulti.taxBase14 +
      (posMulti.taxBaseIntermediate || 0) +
      (posMulti.taxBaseReduced || 0) +
      posMulti.taxBase0;
    assert(Math.abs(sumBases - posMulti.merchandiseTotal) < 0.01, 'merchandiseTotal deve igualar soma das bases tributáveis líquidas');
    assert(Math.abs(sumBases + posMulti.taxTotal - posMulti.grandTotal) < 0.01, 'NetTotal + TaxPayable deve igualar GrandTotal sem dupla tributação');
  });

  // -------------------------------------------------------------------------
  // 2. ISOLAMENTO MULTIEMPRESA & SNAPSHOTS HISTÓRICOS
  // -------------------------------------------------------------------------
  await test('5.2 Isolamento Multiempresa: perfis, estabelecimentos, séries e snapshots sem fugas VITRONIS', () => {
    seriesStorage.clearMemoryCache();
    const companyAId = `comp_alfa_${Date.now()}`;
    const companyBId = `comp_beta_${Date.now()}`;
    const year = new Date().getFullYear();

    const profileA: CompanyProfile = {
      legalName: 'Alfa Distribuição Benguela, Lda',
      shortName: 'ALFA BENGUELA',
      legalNature: 'LDA',
      cae: '46900',
      commercialRegistry: 'CRC Benguela 102/2026',
      shareCapital: '2.000.000,00 Kz',
      nif: '5001234567',
      taxRegime: 'GERAL',
      taxOffice: 'Repartição Fiscal de Benguela',
      agtEnvironment: 'PRODUCAO',
      address: 'Rua 10 de Fevereiro, N.º 88',
      municipality: 'Benguela',
      province: 'Benguela',
      cityCountry: 'Benguela - Angola',
      postalCode: 'BG-01',
      phone: '+244 923 100 200',
      email: 'fiscal@alfabenguela.ao',
      tagline: 'Qualidade no Lobito e Benguela',
      bankName1: 'Banco BAI',
      iban1: 'AO06004000001111222233344',
      logoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      showLogoOnA4: true,
      showLogoOnPos: false,
      establishments: [
        {
          id: 'est_alfa_001',
          code: '001',
          name: 'Sede Benguela',
          isHeadquarters: true,
          address: 'Rua 10 de Fevereiro, N.º 88',
          municipality: 'Benguela',
          province: 'Benguela',
          active: true,
        },
        {
          id: 'est_alfa_002',
          code: '002',
          name: 'Sucursal Lobito',
          isHeadquarters: false,
          address: 'Av. da Restinga, N.º 14',
          municipality: 'Lobito',
          province: 'Benguela',
          active: true,
        },
      ],
    };

    const profileB: CompanyProfile = {
      legalName: 'Beta Consultoria Lubango, S.A.',
      shortName: 'BETA LUBANGO',
      nif: '5007654321',
      taxRegime: 'EXCLUSAO',
      defaultExemptionCode: 'M80',
      agtEnvironment: 'SIMULACAO',
      address: 'Av. Agostinho Neto, N.º 5',
      municipality: 'Lubango',
      province: 'Huíla',
      cityCountry: 'Lubango - Angola',
      phone: '+244 912 999 888',
      email: 'geral@betalubango.ao',
      tagline: 'Consultoria Huíla',
    };

    // Solicitar séries independentes por empresa e estabelecimento
    solicitarSerie({
      companyId: companyAId,
      seriesCode: 'P02',
      seriesYear: year,
      documentType: 'FA',
      environment: 'PRODUCAO',
      establishmentId: 'est_alfa_002',
      establishmentCode: '002',
      companyProfile: profileA,
      operator: 'AdminAlfa',
    });

    solicitarSerie({
      companyId: companyBId,
      seriesCode: 'S01',
      seriesYear: year,
      documentType: 'FA',
      environment: 'SIMULACAO',
      operator: 'AdminBeta',
    });

    // Empresa B não pode enxergar séries da Empresa A nem emitir em PRODUCAO sem série PRODUCAO
    const listB = listarSeries({ companyId: companyBId });
    assert(listB.length === 1 && listB[0]!.seriesCode === 'S01', 'Empresa B só deve listar a própria série');
    const prodCheckB = validarPermissaoEmissaoFiscal(companyBId, 'FA', year, { environment: 'PRODUCAO' });
    assert(!prodCheckB.allowed, 'Empresa B sem série PRODUCAO não pode emitir em PRODUCAO');

    // Empresa A emite FA na Sucursal Lobito (est_alfa_002)
    const numRes = reservarProximoNumeroFiscal(companyAId, 'FA', year, undefined, {
      environment: 'PRODUCAO',
      establishmentId: 'est_alfa_002',
    });
    assert(numRes.documentNo === `FA P02/000001`, `Esperado FA P02/000001, obtido ${numRes.documentNo}`);

    const estLobito = profileA.establishments![1]!;
    const snapshotA = buildInvoiceIssuerSnapshot(profileA, {
      companyId: companyAId,
      establishment: estLobito,
    });
    const totals = calculateInvoiceTotals([
      { productId: 'p1', code: 'P1', description: 'Serviço Técnico', unit: 'hr', qty: 2, unitPrice: 11400, discountPct: 0, ivaRate: 14 },
    ]);

    const invA: InvoiceRecord = {
      id: 'inv_alfa_lobito_1',
      companyId: companyAId,
      number: numRes.documentNo,
      docType: 'FA',
      issuedAtIso: '2026-05-10T10:00:00.000Z',
      createdAtIso: '2026-05-10T10:00:00.000Z',
      updatedAtIso: '2026-05-10T10:00:00.000Z',
      cashier: '01',
      operator: 'AdminAlfa',
      paymentMethod: 'Transferência',
      customerId: 'c1',
      customerName: 'Cliente Lobito',
      customerNif: '5004445556',
      customerLocality: 'Lobito',
      merchandiseTotal: totals.merchandiseTotal,
      discountTotal: 0,
      taxBase14: totals.taxBase14,
      taxAmount14: totals.taxAmount14,
      taxBase0: 0,
      taxAmount0: 0,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      amountInWords: totals.amountInWords,
      amountReceived: 0,
      changeAmount: 0,
      notes: '',
      status: 'issued',
      lines: totals.lines,
      establishmentId: estLobito.id,
      establishmentCode: estLobito.code,
      establishmentName: estLobito.name,
      seriesCode: numRes.seriesCode,
      seriesEnvironment: numRes.environment,
      issuerSnapshot: snapshotA,
    };

    // Renderiza com perfil errado (Beta) ou perfil mutado e verifica integridade absoluta do snapshot
    const resolvedFromSnapshot = resolveCompanyProfileFromSnapshot(invA, profileB);
    assert(resolvedFromSnapshot.nif === '5001234567', 'Snapshot deve impedir contaminação pelo NIF da Empresa B');
    assert(resolvedFromSnapshot.nif !== VITRONIS_INSTITUTIONAL.nif, 'Snapshot nunca pode vazar NIF da VITRONIS');

    const a4Html = renderDocumentHtml(invA, 'A4', profileB, '');
    assert(a4Html.includes('Alfa Distribuição Benguela, Lda'), 'A4 deve preservar denominação histórica da Empresa A');
    assert(a4Html.includes('Est. 002 · Sucursal Lobito'), 'A4 deve exibir estabelecimento 002');
    assert(a4Html.includes('Av. da Restinga, N.º 14'), 'A4 deve exibir endereço específico do estabelecimento 002');
    assert(!a4Html.includes('Beta Consultoria'), 'A4 não pode vazar dados da Empresa B');
    assert(
      a4Html.includes('Contribuinte / NIF: 5001234567') &&
        !a4Html.includes(`Contribuinte / NIF: ${VITRONIS_INSTITUTIONAL.nif}`),
      'A4 não pode vazar NIF da VITRONIS como emitente (apenas como produtor de software)'
    );
    assert(
      a4Html.includes(`NIF Produtor: ${VITRONIS_INSTITUTIONAL.nif}`),
      'A4 deve identificar o NIF completo do produtor do software no rodapé técnico'
    );

    // Garante também preservação do NIF âncora JAIMONA
    assert(JAIMONA_COMPANY_ID === 'comp_jaimona' && JAIMONA_COMPANY.nif === '5003069940', 'Empresa âncora comp_jaimona intacta');
  });

  // -------------------------------------------------------------------------
  // 3. FUNCIONAMENTO OFFLINE & REINICIALIZAÇÃO A FRIO
  // -------------------------------------------------------------------------
  await test('5.3 Offline: persistência localStorage de séries sobrevive a cold-start e normalização offline', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as any).window;
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    };

    try {
      seriesStorage.clearMemoryCache();
      const offComp = `comp_offline_${Date.now()}`;
      const year = new Date().getFullYear();

      solicitarSerie({
        companyId: offComp,
        seriesCode: 'OFF26',
        seriesYear: year,
        documentType: 'FR',
        environment: 'SIMULACAO',
        operator: 'OfflineOp',
      });
      const r1 = reservarProximoNumeroFiscal(offComp, 'FR', year);
      const r2 = reservarProximoNumeroFiscal(offComp, 'FR', year);
      assert(r1.sequenceNumber === 1 && r2.sequenceNumber === 2, 'Offline deve avançar sequência 1 -> 2');

      // Simular reboot do navegador limpando cache em memória
      seriesStorage.clearMemoryCache();
      const reloaded = obterSerieAtiva(offComp, 'FR', year);
      assert(reloaded !== null && reloaded.lastDocumentNumber === 2 && reloaded.status === 'U', 'Após cold-start offline deve recuperar lastDocumentNumber=2 e status=U');

      const r3 = reservarProximoNumeroFiscal(offComp, 'FR', year);
      assert(r3.sequenceNumber === 3 && r3.documentNo === `FR OFF26/000003`, 'Após cold-start deve continuar em 3 sem duplicação');

      // Normalização offline de perfil legado sem estabelecimentos/armazéns
      const legacyMinimal: CompanyProfile = {
        legalName: 'Padaria Offline, Lda',
        shortName: 'PADARIA OFFLINE',
        nif: '5009998887',
        address: 'Rua Direita, N.º 3',
        cityCountry: 'Malanje - Angola',
        phone: '923000999',
        email: 'padaria@offline.ao',
        tagline: 'Pão Quente',
      };
      const normalized = normalizeCompanyMasterProfile(legacyMinimal);
      assert(normalized.establishments?.length === 1 && normalized.establishments[0]!.code === '001', 'Perfil legado offline deve auto-gerar estabelecimento matriz 001');
      assert(normalized.warehouses?.length === 1 && normalized.warehouses[0]!.code === 'ARM-01', 'Perfil legado offline deve auto-gerar armazém principal ARM-01');
      assert(normalized.agtEnvironment === 'SIMULACAO' && normalized.taxRegime === 'GERAL', 'Defaults fiscais offline devem permanecer íntegros');
    } finally {
      seriesStorage.clearMemoryCache();
      if (prevWindow === undefined) {
        delete (globalThis as any).window;
      } else {
        (globalThis as any).window = prevWindow;
      }
    }
  });

  // -------------------------------------------------------------------------
  // 4. SINCRONIZAÇÃO CLOUD & CONFORMIDADE FIRESTORE RULES
  // -------------------------------------------------------------------------
  await test('5.4 Cloud Sync: round-trip dos 9 blocos, bloqueio XSS e conformidade estrita com allowlists firestore.rules', () => {
    const fullProfile: CompanyProfile = {
      legalName: 'Kwanza Global Serviços, S.A.',
      shortName: 'KWANZA GLOBAL',
      legalNature: 'SA',
      cae: '62020',
      commercialRegistry: 'CRC Luanda 2026/77',
      shareCapital: '15.000.000,00 Kz',
      tagline: 'Soluções Empresariais',
      nif: '5004443332',
      taxRegime: 'GERAL',
      taxOffice: 'Repartição Fiscal dos Grandes Contribuintes',
      taxEntity: 'Sede Luanda',
      defaultExemptionCode: 'M10',
      isVatRetentionAgent: true,
      defaultWithholdingTax: 6.5,
      specialTaxTerritory: 'AO-CAB',
      agtEnvironment: 'PRODUCAO',
      activityStartDate: '2020-03-15',
      address: 'Av. Comandante Gika, Ed. Garden Towers',
      municipality: 'Luanda',
      province: 'Luanda',
      cityCountry: 'Luanda - Angola',
      postalCode: '1234',
      country: 'AO',
      phone: '+244 923 555 111',
      mobile: '+244 912 555 222',
      whatsapp: '+244 923 555 111',
      email: 'geral@kwanzaglobal.ao',
      billingEmail: 'facturacao@kwanzaglobal.ao',
      website: 'https://www.kwanzaglobal.ao',
      logoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      showLogoOnPos: true,
      showLogoOnA4: true,
      bankName1: 'Banco BAI',
      iban1: 'AO06004000001219563410150',
      accountHolder1: 'Kwanza Global Serviços, S.A.',
      swift1: 'BAIPAOLU',
      bankName2: 'Banco BFA',
      iban2: 'AO06000600002222333344455',
      accountHolder2: 'Kwanza Global Serviços, S.A.',
      swift2: 'BFXAAOLU',
      multicaixaExpressPhone: '923555111',
      defaultPaymentTermsDays: 30,
      defaultEstablishmentId: 'est_001',
      establishments: [
        {
          id: 'est_001',
          code: '001',
          name: 'Sede Luanda',
          isHeadquarters: true,
          address: 'Av. Comandante Gika',
          municipality: 'Luanda',
          province: 'Luanda',
          phone: '923555111',
          email: 'sede@kwanzaglobal.ao',
          defaultCashierCode: '01',
          defaultWarehouseId: 'wh_001',
          active: true,
        },
        {
          id: 'est_002',
          code: '002',
          name: 'Loja Cabinda',
          isHeadquarters: false,
          address: 'Rua do Porto, Cabinda',
          municipality: 'Cabinda',
          province: 'Cabinda',
          active: true,
        },
      ],
      warehouses: [
        { id: 'wh_001', code: 'ARM-01', name: 'Armazém Central', establishmentId: 'est_001', address: 'Viana KM 12', active: true },
        { id: 'wh_002', code: 'ARM-02', name: 'Armazém Cabinda', establishmentId: 'est_002', active: true },
      ],
      legalRepresentativeName: 'Domingos António',
      legalRepresentativeRole: 'PCA',
      legalRepresentativeNif: '000111222LA033',
      legalRepresentativePhone: '923000001',
      accountantName: 'Carla Mendes',
      accountantOcpcaNumber: 'OCPCA-8821',
      accountantEmail: 'carla.mendes@ocpca.ao',
      accountantPhone: '923000002',
    };

    const mp = buildMasterProfileMap(fullProfile);
    for (const k of Object.keys(mp)) {
      assert(FIRESTORE_MASTER_PROFILE_KEYS.has(k), `Chave '${k}' em masterProfile não está na allowlist de firestore.rules`);
    }

    const estList = sanitizeEstablishmentsForCloud(fullProfile.establishments);
    assert(estList.length === 2, 'Deve serializar 2 estabelecimentos');
    for (const est of estList) {
      for (const k of Object.keys(est)) {
        assert(FIRESTORE_ESTABLISHMENT_KEYS.has(k), `Chave '${k}' em Establishment não está na allowlist de firestore.rules`);
      }
    }

    const whList = sanitizeWarehousesForCloud(fullProfile.warehouses);
    assert(whList.length === 2, 'Deve serializar 2 armazéns');
    for (const wh of whList) {
      for (const k of Object.keys(wh)) {
        assert(FIRESTORE_WAREHOUSE_KEYS.has(k), `Chave '${k}' em Warehouse não está na allowlist de firestore.rules`);
      }
    }

    const hydrated = hydrateProfileFromCloud(
      {
        legalName: fullProfile.legalName,
        shortName: fullProfile.shortName,
        nif: fullProfile.nif,
        address: fullProfile.address,
        cityCountry: fullProfile.cityCountry,
        phone: fullProfile.phone,
        email: fullProfile.email,
        tagline: fullProfile.tagline,
        masterProfile: mp,
      },
      'comp_kwanza'
    );

    assert(hydrated.legalName === fullProfile.legalName, 'Round-trip legalName');
    assert(hydrated.taxOffice === fullProfile.taxOffice, 'Round-trip taxOffice');
    assert(hydrated.specialTaxTerritory === 'AO-CAB', 'Round-trip specialTaxTerritory');
    assert(hydrated.isVatRetentionAgent === true, 'Round-trip isVatRetentionAgent');
    assert(hydrated.iban2 === fullProfile.iban2, 'Round-trip iban2');
    assert(hydrated.multicaixaExpressPhone === '923555111', 'Round-trip multicaixaExpressPhone');
    assert(hydrated.establishments?.length === 2 && hydrated.warehouses?.length === 2, 'Round-trip estabelecimentos e armazéns');
    assert(hydrated.accountantOcpcaNumber === 'OCPCA-8821', 'Round-trip cédula OCPCA');

    // Sanitização de IssuerSnapshot + bloqueio XSS SVG
    const rawSnap = buildInvoiceIssuerSnapshot(
      { ...fullProfile, logoUrl: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4=' },
      { companyId: 'comp_kwanza', establishment: fullProfile.establishments![1]! }
    );
    const cloudSnap = sanitizeIssuerSnapshotForCloud(rawSnap);
    assert(Boolean(cloudSnap), 'Snapshot válido deve ser serializado');
    assert(!('logoUrl' in cloudSnap!), 'Logo SVG XSS deve ser removido na serialização Cloud');
    for (const k of Object.keys(cloudSnap!)) {
      assert(FIRESTORE_SNAPSHOT_KEYS.has(k), `Chave '${k}' em IssuerSnapshot não está na allowlist de firestore.rules`);
    }

    // Reconciliação offline/cloud de séries com preservação de maior número e estado
    const syncComp = `comp_sync_series_${Date.now()}`;
    const year = new Date().getFullYear();
    const sLocal = solicitarSerie({
      companyId: syncComp,
      seriesCode: 'SN26',
      seriesYear: year,
      documentType: 'FR',
      environment: 'PRODUCAO',
      companyProfile: fullProfile,
      operator: 'Op1',
    });
    reservarProximoNumeroFiscal(syncComp, 'FR', year, undefined, { environment: 'PRODUCAO' });
    reservarProximoNumeroFiscal(syncComp, 'FR', year, undefined, { environment: 'PRODUCAO' });

    const reconciled = mergeSeriesFromCloud(syncComp, [
      { ...sLocal, status: 'A', lastDocumentNumber: 1 }, // Cloud desactualizada
    ]);
    const recFr = reconciled.find((s) => s.id === sLocal.id);
    assert(recFr?.lastDocumentNumber === 2 && recFr.status === 'U', 'Cloud Sync nunca pode regredir numeração local mais alta');
  });

  // -------------------------------------------------------------------------
  // 5. REGRESSÃO MOBILE (9 REQUISITOS DE PRODUTO + ZERO ALERTS)
  // -------------------------------------------------------------------------
  await test('5.5 Regressão Mobile: modal de produto inclui os 9 campos operacionais e banner de erro inline', () => {
    const companyRecord = {
      id: 'comp_mob_1',
      normalizedNif: '5001234567',
      profile: JAIMONA_COMPANY,
      status: 'active' as const,
      plan: {
        planTier: 'PROFISSIONAL' as const,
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
    const html = renderMobileOperationalView({
      activeCompany: companyRecord,
      settings: {
        companyId: 'comp_mob_1',
        company: JAIMONA_COMPANY,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS',
        defaultDocType: 'FR',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: new Date().toISOString(),
      },
      companyMasterDraftProfile: null,
      companyMasterDraftSettings: null,
      companyMasterSection: 'ALL',
      companySeries: [],
      canManageCompanySettings: true,
      companyFormError: null,
      companyFormSavedNotice: false,
      showRequestAgtSeriesForm: false,
      confirmFinalizeSeriesId: null,
      agtSeriesErrorMessage: null,
      agtSeriesSuccessMessage: null,
      showEstablishmentForm: false,
      editingEstablishment: null,
      establishmentError: null,
      showWarehouseForm: false,
      editingWarehouse: null,
      warehouseError: null,
      isOnline: true,
      user: { email: 'admin@empresa.ao' },
      mobileTab: 'PRODUCTS',
      mobileCheckoutStep: 'CART',
      cart: [],
      products: [],
      customers: [],
      invoices: [],
      selectedCustomerId: '999999999',
      docType: 'FR',
      paymentMethod: 'Dinheiro',
      amountReceivedInput: '',
      mobileSearchQuery: '',
      mobileProductSearchInput: '',
      lastEmittedInvoice: null,
      showQuickProductModal: true,
      showQuickCustomerModal: false,
      showQuickCompanyModal: false,
      showCustomerPickerModal: false,
      editingMobileProduct: null,
      editingCustomer: null,
      editingCustomerCreditLimitInput: '',
      showCustomerAdvancedFields: false,
      mobileCustomerModalMode: 'QUICK',
      canEditExistingCustomers: true,
      quickCustomerDraft: {
        name: '',
        nif: '',
        phone: '',
        address: '',
        locality: 'Luanda',
        customerType: 'PARTICULAR',
        countryCode: 'AO',
        foreignTaxId: '',
      },
      quickProductError: 'Erro de validação inline no modal móvel',
      quickCustomerError: null,
      operator: '001',
      canViewCostPrices: true,
      canViewProfitsMargins: true,
    });

    for (const marker of [
      'name="code"',
      'name="barcode"',
      'name="category"',
      'name="unit"',
      'name="costPrice"',
      'name="price"',
      'name="ivaRate"',
      'value="0"',
      'name="active"',
      'name="exemptionReason"',
      'Erro de validação inline no modal móvel',
    ]) {
      assert(html.includes(marker), `Modal mobile de artigo deve conter '${marker}'`);
    }

    const restrictedHtml = renderMobileOperationalView({
      activeCompany: companyRecord,
      settings: {
        companyId: 'comp_mob_1',
        company: JAIMONA_COMPANY,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS',
        defaultDocType: 'FR',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: new Date().toISOString(),
      },
      companyMasterDraftProfile: null,
      companyMasterDraftSettings: null,
      companyMasterSection: 'ALL',
      companySeries: [],
      canManageCompanySettings: false,
      companyFormError: null,
      companyFormSavedNotice: false,
      showRequestAgtSeriesForm: false,
      confirmFinalizeSeriesId: null,
      agtSeriesErrorMessage: null,
      agtSeriesSuccessMessage: null,
      showEstablishmentForm: false,
      editingEstablishment: null,
      establishmentError: null,
      showWarehouseForm: false,
      editingWarehouse: null,
      warehouseError: null,
      isOnline: true,
      user: { email: 'caixa@empresa.ao' },
      mobileTab: 'PRODUCTS',
      mobileCheckoutStep: 'CART',
      cart: [],
      products: [],
      customers: [],
      invoices: [],
      selectedCustomerId: '999999999',
      docType: 'FR',
      paymentMethod: 'Dinheiro',
      amountReceivedInput: '',
      mobileSearchQuery: '',
      mobileProductSearchInput: '',
      lastEmittedInvoice: null,
      showQuickProductModal: true,
      showQuickCustomerModal: false,
      showQuickCompanyModal: false,
      showCustomerPickerModal: false,
      editingMobileProduct: null,
      editingCustomer: null,
      editingCustomerCreditLimitInput: '',
      showCustomerAdvancedFields: false,
      mobileCustomerModalMode: 'QUICK',
      canEditExistingCustomers: false,
      quickCustomerDraft: {
        name: '',
        nif: '',
        phone: '',
        address: '',
        locality: 'Luanda',
        customerType: 'PARTICULAR',
        countryCode: 'AO',
        foreignTaxId: '',
      },
      quickProductError: null,
      quickCustomerError: null,
      operator: '001',
      canViewCostPrices: false,
      canViewProfitsMargins: false,
    });
    assert(!restrictedHtml.includes('name="costPrice"'), 'Operador sem cost_prices_view não pode ver input costPrice no mobile');
    assert(!restrictedHtml.includes('mobile-product-margin-readout'), 'Operador sem profits_margins_view não pode ver margem de lucro no mobile');
  });

  // -------------------------------------------------------------------------
  // 6. VALIDAÇÃO ESTRITA XSD SAF-T (AO) v1.01_01 (POSITIVO + NEGATIVO)
  // -------------------------------------------------------------------------
  await test('5.6 SAF-T XSD Positivo: valida XML completo com &, multi-taxa, NC, anulada, Fornecedores e WorkingDocuments', () => {
    const company: CompanyProfile = {
      ...JAIMONA_COMPANY,
      legalName: 'A & B Comércio <Geral>, Lda',
      shortName: 'A & B COMÉRCIO',
      nif: '5003069940',
      address: 'Rua da Missão & Kizomba, N.º 12',
      municipality: 'Luanda',
      province: 'Luanda',
      postalCode: '1000',
      taxEntity: 'Sede Luanda',
      phone: '+244 923 111 222',
      email: 'fiscal@aebcomercio.ao',
    };

    const suppliers: Supplier[] = [
      {
        id: 'sup_xml_1',
        companyId: 'comp_jaimona',
        name: 'Fornecedor Alpha & Filhos, Lda',
        nif: '5005554443',
        phone: '923000111',
        email: 'fornecedor@alpha.ao',
        address: 'Viana, Luanda',
        locality: 'Luanda',
      },
    ];

    const customers: Customer[] = [
      {
        id: 'cli_xml_1',
        name: 'Cliente Silva & Irmãos, S.A.',
        nif: '5008889991',
        phone: '924000111',
        address: 'Talatona, Luanda',
        locality: 'Luanda',
        createdAtIso: '2026-06-01T09:00:00.000Z',
        updatedAtIso: '2026-06-01T09:00:00.000Z',
      },
    ];

    const products: Product[] = [
      {
        id: 'p_nor',
        code: 'P-NOR',
        name: 'Equipamento & Rede',
        productType: 'P',
        category: 'Tecnologia',
        unit: 'UN',
        price: 11400,
        ivaRate: 14,
        exemptionReason: '',
        active: true,
        createdAtIso: '2026-06-01T09:00:00.000Z',
        updatedAtIso: '2026-06-01T09:00:00.000Z',
      },
      {
        id: 'p_cab',
        code: 'P-CAB',
        name: 'Serviço Cabinda',
        productType: 'S',
        category: 'Serviços',
        unit: 'HR',
        price: 2020,
        ivaRate: 1,
        exemptionReason: '',
        active: true,
        createdAtIso: '2026-06-01T09:00:00.000Z',
        updatedAtIso: '2026-06-01T09:00:00.000Z',
      },
      {
        id: 'p_ise',
        code: 'P-ISE',
        name: 'Arroz Cesta Básica',
        productType: 'P',
        category: 'Alimentação',
        unit: 'KG',
        price: 3000,
        ivaRate: 0,
        exemptionCode: 'M10',
        exemptionReason: 'Cesta Básica',
        active: true,
        createdAtIso: '2026-06-01T09:00:00.000Z',
        updatedAtIso: '2026-06-01T09:00:00.000Z',
      },
    ];

    const t1 = calculateInvoiceTotals([
      { productId: 'p_nor', code: 'P-NOR', description: 'Equipamento & Rede', unit: 'UN', qty: 1, unitPrice: 11400, discountPct: 0, ivaRate: 14 },
      { productId: 'p_cab', code: 'P-CAB', description: 'Serviço Cabinda', unit: 'HR', qty: 1, unitPrice: 2020, discountPct: 0, ivaRate: 1 },
      { productId: 'p_ise', code: 'P-ISE', description: 'Arroz Cesta Básica', unit: 'KG', qty: 1, unitPrice: 3000, discountPct: 0, ivaRate: 0, exemptionCode: 'M10' },
    ]);

    const tNc = calculateInvoiceTotals([
      { productId: 'p_nor', code: 'P-NOR', description: 'Devolução Equipamento', unit: 'UN', qty: 1, unitPrice: 11400, discountPct: 0, ivaRate: 14 },
    ]);

    const invoices: InvoiceRecord[] = [
      {
        id: 'inv_xsd_1',
        number: 'FR A2026/000001',
        docType: 'FR',
        issuedAtIso: '2026-06-05T10:00:00.000Z',
        createdAtIso: '2026-06-05T10:00:00.000Z',
        updatedAtIso: '2026-06-05T10:00:00.000Z',
        cashier: '01',
        operator: 'Op1',
        paymentMethod: 'Multicaixa',
        customerId: 'cli_xml_1',
        customerName: 'Cliente Silva & Irmãos, S.A.',
        customerNif: '5008889991',
        customerLocality: 'Luanda',
        merchandiseTotal: t1.merchandiseTotal,
        discountTotal: 0,
        taxBase14: t1.taxBase14,
        taxAmount14: t1.taxAmount14,
        taxBaseIntermediate: t1.taxBaseIntermediate,
        taxAmountIntermediate: t1.taxAmountIntermediate,
        taxBaseReduced: 0,
        taxAmountReduced: 0,
        taxBase0: t1.taxBase0,
        taxAmount0: 0,
        taxTotal: t1.taxTotal,
        grandTotal: t1.grandTotal,
        amountInWords: t1.amountInWords,
        amountReceived: t1.grandTotal,
        changeAmount: 0,
        notes: '',
        status: 'issued',
        lines: t1.lines,
      },
      {
        id: 'inv_xsd_nc',
        number: 'NC A2026/000001',
        docType: 'NC',
        issuedAtIso: '2026-06-06T12:00:00.000Z',
        createdAtIso: '2026-06-06T12:00:00.000Z',
        updatedAtIso: '2026-06-06T12:00:00.000Z',
        cashier: '01',
        operator: 'Op1',
        paymentMethod: 'Transferência',
        customerId: 'cli_xml_1',
        customerName: 'Cliente Silva & Irmãos, S.A.',
        customerNif: '5008889991',
        customerLocality: 'Luanda',
        returnOriginInvoiceId: 'inv_xsd_1',
        returnOriginNumber: 'FR A2026/000001',
        cancelReason: 'Devolução parcial',
        merchandiseTotal: tNc.merchandiseTotal,
        discountTotal: 0,
        taxBase14: tNc.taxBase14,
        taxAmount14: tNc.taxAmount14,
        taxBase0: 0,
        taxAmount0: 0,
        taxTotal: tNc.taxTotal,
        grandTotal: tNc.grandTotal,
        amountInWords: tNc.amountInWords,
        amountReceived: 0,
        changeAmount: 0,
        notes: '',
        status: 'issued',
        lines: tNc.lines,
      },
      {
        id: 'inv_xsd_canc',
        number: 'FA A2026/000001',
        docType: 'FA',
        issuedAtIso: '2026-06-07T14:00:00.000Z',
        createdAtIso: '2026-06-07T14:00:00.000Z',
        updatedAtIso: '2026-06-07T14:30:00.000Z',
        cancelledAtIso: '2026-06-07T14:30:00.000Z',
        cashier: '01',
        operator: 'Op1',
        paymentMethod: 'Crédito',
        customerId: 'cli_xml_1',
        customerName: 'Cliente Silva & Irmãos, S.A.',
        customerNif: '5008889991',
        customerLocality: 'Luanda',
        merchandiseTotal: tNc.merchandiseTotal,
        discountTotal: 0,
        taxBase14: tNc.taxBase14,
        taxAmount14: tNc.taxAmount14,
        taxBase0: 0,
        taxAmount0: 0,
        taxTotal: tNc.taxTotal,
        grandTotal: tNc.grandTotal,
        amountInWords: tNc.amountInWords,
        amountReceived: 0,
        changeAmount: 0,
        notes: '',
        cancelReason: 'Anulada por erro de cliente',
        status: 'cancelled',
        lines: tNc.lines,
      },
      {
        id: 'inv_xsd_fp',
        number: 'FP A2026/000001',
        docType: 'FP',
        issuedAtIso: '2026-06-08T09:00:00.000Z',
        createdAtIso: '2026-06-08T09:00:00.000Z',
        updatedAtIso: '2026-06-08T09:00:00.000Z',
        cashier: '01',
        operator: 'Op1',
        paymentMethod: 'Transferência',
        customerId: 'cli_xml_1',
        customerName: 'Cliente Silva & Irmãos, S.A.',
        customerNif: '5008889991',
        customerLocality: 'Luanda',
        merchandiseTotal: tNc.merchandiseTotal,
        discountTotal: 0,
        taxBase14: tNc.taxBase14,
        taxAmount14: tNc.taxAmount14,
        taxBase0: 0,
        taxAmount0: 0,
        taxTotal: tNc.taxTotal,
        grandTotal: tNc.grandTotal,
        amountInWords: tNc.amountInWords,
        amountReceived: 0,
        changeAmount: 0,
        notes: '',
        status: 'issued',
        lines: tNc.lines,
      },
    ];

    const saft = generateSaftAoXml({
      company,
      invoices,
      products,
      customers,
      suppliers,
      options: { fiscalYear: 2026, periodMonth: 6, startDate: '2026-06-01', endDate: '2026-06-30' },
    });

    const xsdReport = validateSaftAoXsdStrict(saft.xml);
    assert(
      xsdReport.valid && xsdReport.errors.length === 0,
      `SAF-T gerado deve passar 100% na validação XSD estrita. Erros: ${xsdReport.errors.map((e) => `${e.path}: ${e.message}`).join(' | ')}`
    );
    assert(xsdReport.stats.salesInvoices === 3, `Esperadas 3 facturas em SalesInvoices, obtidas ${xsdReport.stats.salesInvoices}`);
    assert(xsdReport.stats.workingDocuments === 1, `Esperado 1 documento em WorkingDocuments, obtido ${xsdReport.stats.workingDocuments}`);
    assert(xsdReport.stats.suppliers === 1, 'Deve contabilizar 1 fornecedor');
  });

  await test('5.7 SAF-T XSD Negativo: validador detecta sequência XSD inválida, & não escapado, References fora de Line e divergência numérica', () => {
    const t = calculateInvoiceTotals([
      { productId: 'p1', code: 'P1', description: 'Produto Teste', unit: 'UN', qty: 1, unitPrice: 11400, discountPct: 0, ivaRate: 14 },
    ]);
    const validSaft = generateSaftAoXml({
      company: JAIMONA_COMPANY,
      invoices: [
        {
          id: 'inv_neg_1',
          number: 'FR A2026/000001',
          docType: 'FR',
          issuedAtIso: '2026-06-01T10:00:00.000Z',
          createdAtIso: '2026-06-01T10:00:00.000Z',
          updatedAtIso: '2026-06-01T10:00:00.000Z',
          cashier: '01',
          operator: 'Op1',
          paymentMethod: 'Dinheiro',
          customerId: '999999999',
          customerName: 'Consumidor Final',
          customerNif: '999999999',
          customerLocality: 'Luanda',
          merchandiseTotal: t.merchandiseTotal,
          discountTotal: 0,
          taxBase14: t.taxBase14,
          taxAmount14: t.taxAmount14,
          taxBase0: 0,
          taxAmount0: 0,
          taxTotal: t.taxTotal,
          grandTotal: t.grandTotal,
          amountInWords: t.amountInWords,
          amountReceived: t.grandTotal,
          changeAmount: 0,
          notes: '',
          status: 'issued',
          lines: t.lines,
        },
      ],
    });

    // (a) Ordem xs:sequence quebrada em Header
    const badSeq = validSaft.xml.replace(
      /<CompanyName>([\s\S]*?)<\/CompanyName>\s*<BusinessName>([\s\S]*?)<\/BusinessName>/,
      '<BusinessName>$2</BusinessName>\n    <CompanyName>$1</CompanyName>'
    );
    const rSeq = validateSaftAoXsdStrict(badSeq);
    assert(!rSeq.valid && rSeq.errors.some((e) => e.code === 'XSD_SEQUENCE'), 'Deve detectar violação <xs:sequence> em Header');

    // (b) <References> colocado fora de <Line>
    const badRef = validSaft.xml.replace(
      '<CustomerID>',
      '<References><Reference>FR 2026/0</Reference></References>\n        <CustomerID>'
    );
    const rRef = validateSaftAoXsdStrict(badRef);
    assert(!rRef.valid && rRef.errors.some((e) => e.code === 'XSD_SEQUENCE'), 'Deve rejeitar <References> fora de <Line>');

    // (c) '&' não escapado
    const badAmp = validSaft.xml.replace('Consumidor Final', 'Comercio & Servicos');
    const rAmp = validateSaftAoXsdStrict(badAmp);
    assert(!rAmp.valid && rAmp.errors.some((e) => e.code === 'XML_SYNTAX'), 'Deve detectar "&" não escapado');

    // (d) Divergência em TotalCredit e NumberOfEntries
    const badTotals = validSaft.xml
      .replace('<NumberOfEntries>1</NumberOfEntries>', '<NumberOfEntries>9</NumberOfEntries>')
      .replace(/<TotalCredit>[\d.]+<\/TotalCredit>/, '<TotalCredit>999999.00</TotalCredit>');
    const rTot = validateSaftAoXsdStrict(badTotals);
    assert(
      !rTot.valid && rTot.errors.filter((e) => e.code === 'XSD_RECONCILIATION').length >= 2,
      'Deve detectar divergência de NumberOfEntries e TotalCredit'
    );

    // (e) Data inválida fora do padrão YYYY-MM-DD
    const badDate = validSaft.xml.replace(/<InvoiceDate>\d{4}-\d{2}-\d{2}<\/InvoiceDate>/, '<InvoiceDate>01/06/2026</InvoiceDate>');
    const rDate = validateSaftAoXsdStrict(badDate);
    assert(!rDate.valid && rDate.errors.some((e) => e.code === 'XSD_DATATYPE'), 'Deve detectar InvoiceDate inválido');
  });

  // -------------------------------------------------------------------------
  // 7. CADASTRO DE CLIENTES (TIPOS, CRÉDITO, CÓDIGO, HISTÓRICO, ESTRANGEIRO SAF-T & PARIDADE 5 SECÇÕES)
  // -------------------------------------------------------------------------
  await test('5.7 Cadastro de Cliente: Particular, Empresa, Estrangeiro, Crédito, NIF único por empresa e Imutabilidade histórica', () => {
    const compA = 'comp_cli_a';
    const compB = 'comp_cli_b';

    // (a) Código interno sequencial por empresa
    const code1 = generateNextCustomerInternalCode([], compA);
    assert(code1 === 'CLI-0001', `Esperado CLI-0001, obtido ${code1}`);

    // (b) Empresa exige NIF AO válido + domicílio fiscal completo
    const badEmp = validateAndBuildCustomer(
      {
        companyId: compA,
        customerType: 'EMPRESA',
        active: true,
        name: 'Alfa Tech, Lda',
        nif: '999999999',
        phone: '923100200',
        address: '',
      },
      { companyId: compA, existingCustomers: [] }
    );
    assert(!badEmp.ok, 'Empresa não pode ser registada com NIF Consumidor Final');

    const okEmp = validateAndBuildCustomer(
      {
        companyId: compA,
        customerType: 'EMPRESA',
        active: true,
        name: 'Alfa Tech, Lda',
        nif: '5001234567',
        phone: '923100200',
        email: 'contabilidade@alfatech.ao',
        province: 'Luanda',
        municipality: 'Belas',
        address: 'Via Expressa, Edifício Alfa',
      },
      { companyId: compA, existingCustomers: [] }
    );
    assert(okEmp.ok && okEmp.customer?.internalCode === 'CLI-0001', 'Empresa válida deve receber CLI-0001');

    // (c) Bloqueio de duplicação na mesma empresa, mas permitido noutra empresa
    const dupEmp = validateAndBuildCustomer(
      {
        companyId: compA,
        customerType: 'EMPRESA',
        active: true,
        name: 'Duplicada Lda',
        nif: '500 123 4567',
        phone: '923999888',
        province: 'Luanda',
        municipality: 'Luanda',
        address: 'Maianga',
      },
      { companyId: compA, existingCustomers: [okEmp.customer!] }
    );
    assert(!dupEmp.ok, 'NIF duplicado dentro da mesma empresa deve ser bloqueado');

    const otherCompEmp = validateAndBuildCustomer(
      {
        companyId: compB,
        customerType: 'EMPRESA',
        active: true,
        name: 'Alfa Tech Filial B',
        nif: '5001234567',
        phone: '923100200',
        province: 'Benguela',
        municipality: 'Benguela',
        address: 'Centro',
      },
      { companyId: compB, existingCustomers: [okEmp.customer!] }
    );
    assert(otherCompEmp.ok && otherCompEmp.customer?.internalCode === 'CLI-0001', 'Outra empresa pode cadastrar mesmo NIF com CLI-0001 isolado');

    // (d) Particular com crédito exige NIF e contacto
    const badPartCredit = validateAndBuildCustomer(
      {
        companyId: compA,
        customerType: 'PARTICULAR',
        active: true,
        name: 'João Baptista',
        nif: '',
        phone: '924000111',
        address: 'Rocha Pinto',
        creditLimit: 50000,
        paymentTerms: '30_DIAS',
      },
      { companyId: compA, existingCustomers: [okEmp.customer!] }
    );
    assert(!badPartCredit.ok, 'Particular com crédito exige NIF');

    // (e) Cliente Estrangeiro com país PT e NIF estrangeiro sem forçar NIF AO -> Exportação SAF-T AO + XSD
    const foreignRes = validateAndBuildCustomer(
      {
        companyId: compA,
        customerType: 'ESTRANGEIRO',
        active: true,
        name: 'Lusitania Exports, S.A.',
        nif: '',
        countryCode: 'PT',
        foreignTaxId: 'PT508991234',
        phone: '+351 210 000 000',
        address: 'Av. da Liberdade 100, Lisboa',
      },
      { companyId: compA, existingCustomers: [okEmp.customer!] }
    );
    assert(
      foreignRes.ok &&
        foreignRes.customer?.countryCode === 'PT' &&
        foreignRes.customer?.foreignTaxId === 'PT508991234' &&
        foreignRes.customer?.internalCode === 'CLI-0002',
      'Cliente estrangeiro deve aceitar identificação fiscal estrangeira e país PT'
    );

    // (f) Consumidor final liberado para venda directa e bloqueado para crédito/inactivo
    const directCheckOk = validateCustomerForInvoiceEmission(null, {
      companyId: compA,
      docType: 'FR',
      paymentMethod: 'Dinheiro',
      amountDue: 0,
    });
    assert(directCheckOk.allowed, 'Consumidor Final deve emitir FR à vista sem cadastro');
    const directCreditFail = validateCustomerForInvoiceEmission(null, {
      companyId: compA,
      docType: 'FR',
      paymentMethod: 'Crédito',
      amountDue: 1000,
    });
    assert(!directCreditFail.allowed, 'Consumidor Final não pode comprar a crédito');

    // (g) Histórico de alterações sem modificar facturas históricas
    const oldInvoiceSnapshot: Pick<InvoiceRecord, 'customerId' | 'customerName' | 'customerNif'> = {
      customerId: okEmp.customer!.id,
      customerName: okEmp.customer!.name,
      customerNif: okEmp.customer!.nif,
    };
    const editedEmp = validateAndBuildCustomer(
      {
        id: okEmp.customer!.id,
        companyId: compA,
        customerType: 'EMPRESA',
        active: true,
        internalCode: okEmp.customer!.internalCode,
        name: 'Alfa Tech Angola, S.A.',
        nif: '5001234567',
        phone: '923100201',
        province: 'Luanda',
        municipality: 'Belas',
        address: 'Nova Sede, Belas',
      },
      {
        companyId: compA,
        existingCustomers: [okEmp.customer!],
        previousCustomer: okEmp.customer!,
        actorLabel: 'Gestor',
      }
    );
    assert(
      editedEmp.ok &&
        (editedEmp.customer?.changeHistory?.length || 0) === 1 &&
        oldInvoiceSnapshot.customerName === 'Alfa Tech, Lda',
      'Alteração do cliente deve registar changeHistory sem alterar facturas já emitidas'
    );

    // (h) SAF-T XML para cliente estrangeiro mantém <Country>PT</Country> válido no XSD
    const foreignProd: Product = {
      id: 'p1',
      code: 'P001',
      name: 'Serviço Exportação',
      category: 'Serviços',
      unit: 'un',
      price: 10000,
      ivaRate: 14,
      exemptionReason: '',
      active: true,
      createdAtIso: '2026-06-01T09:00:00.000Z',
      updatedAtIso: '2026-06-01T09:00:00.000Z',
    };
    const tot = calculateInvoiceTotals([
      {
        productId: foreignProd.id,
        code: foreignProd.code,
        description: foreignProd.name,
        unit: foreignProd.unit,
        qty: 1,
        unitPrice: foreignProd.price,
        discountPct: 0,
        ivaRate: 14,
      },
    ]);
    const foreignSaft = generateSaftAoXml({
      company: {
        ...JAIMONA_COMPANY,
        nif: '5003069940',
        province: 'Luanda',
        municipality: 'Luanda',
        address: 'Centro',
      },
      customers: [foreignRes.customer!],
      products: [foreignProd],
      invoices: [
        {
          id: 'inv_for_1',
          companyId: compA,
          number: 'FR S12026/000001',
          seriesCode: 'S1',
          docType: 'FR',
          paymentMethod: 'Transferência',
          cashier: '01',
          operator: 'Op',
          issuedAtIso: '2026-06-05T10:00:00.000Z',
          createdAtIso: '2026-06-05T10:00:00.000Z',
          updatedAtIso: '2026-06-05T10:00:00.000Z',
          customerId: foreignRes.customer!.id,
          customerName: foreignRes.customer!.name,
          customerNif: foreignRes.customer!.nif,
          customerLocality: foreignRes.customer!.locality,
          merchandiseTotal: tot.merchandiseTotal,
          discountTotal: 0,
          taxBase14: tot.taxBase14,
          taxAmount14: tot.taxAmount14,
          taxBase0: 0,
          taxAmount0: 0,
          taxTotal: tot.taxTotal,
          grandTotal: tot.grandTotal,
          amountInWords: tot.amountInWords,
          amountReceived: tot.grandTotal,
          changeAmount: 0,
          notes: '',
          status: 'issued',
          lines: tot.lines,
        },
      ],
    });
    assert(
      foreignSaft.xml.includes('<Country>PT</Country>') &&
        foreignSaft.xml.includes('<CustomerTaxID>PT508991234</CustomerTaxID>') &&
        validateSaftAoXsdStrict(foreignSaft.xml).valid,
      'SAF-T deve exportar cliente estrangeiro com Country=PT e passar validação XSD'
    );
  });

  await test('5.8 Paridade 5 Secções Desktop e Mobile no Formulário de Cliente + Campos Avançados', () => {
    const sampleCust: Customer = {
      id: 'cust_parity_1',
      companyId: 'comp_1',
      internalCode: 'CLI-0007',
      customerType: 'EMPRESA',
      active: true,
      name: 'Kwanza Distribuição, Lda',
      nif: '5001234567',
      countryCode: 'AO',
      province: 'Luanda',
      municipality: 'Viana',
      address: 'ZEE Luanda-Bengo',
      locality: 'Viana · Luanda',
      phone: '+244 923 000 111',
      email: 'geral@kwanza.ao',
      creditLimit: 250000,
      paymentTerms: '30_DIAS',
      notes: 'Cliente prioritário',
      createdAtIso: '2026-06-01T09:00:00.000Z',
      updatedAtIso: '2026-06-01T09:00:00.000Z',
    };

    for (const viewMode of ['DESKTOP', 'MOBILE'] as const) {
      const html = renderCustomerMasterForm({
        mode: viewMode,
        companyId: 'comp_1',
        customer: sampleCust,
        creditLimitInput: '250000',
        formId: viewMode === 'DESKTOP' ? 'customer-form' : 'mobile-quick-customer-form',
        isDirectCustomer: false,
        showAdvanced: true,
        errorMessage: null,
        canManage: true,
        defaultLocality: 'Luanda',
      });
      for (const marker of [
        '01 — Identificação',
        '02 — Contactos',
        '03 — Endereço',
        '04 — Dados Comerciais',
        '05 — Observações',
        'name="customerType"',
        'name="active"',
        'name="name"',
        'name="nif"',
        'name="phone"',
        'name="email"',
        'name="province"',
        'name="municipality"',
        'name="address"',
        'name="creditLimit"',
        'name="paymentTerms"',
        'name="notes"',
        'name="bankName"',
        'name="bankIban"',
        'name="documentRef"',
        'name="representativeName"',
        'name="representativePhone"',
        'name="specialCreditNotes"',
      ]) {
        assert(html.includes(marker), `Modo ${viewMode} do formulário de cliente deve conter '${marker}'`);
      }
    }
  });

  await test('5.10 Estrutura POS/A4 consolidada: 25 pontos de integridade fiscal, QR SVG imediato, cliente, pagamentos, Huambo e produtor', () => {
    const huamboProfile: CompanyProfile = {
      ...JAIMONA_COMPANY,
      shortName: 'Bela Vista',
      legalName: 'Bela Vista Comércio Geral, Lda',
      nif: '5002571293',
      address: 'Av. Norton de Matos, N.º 45',
      municipality: 'Huambo',
      province: 'Huambo',
      cityCountry: 'Huambo - Angola',
      tagline: 'Obrigado pela preferência',
    };
    const estHuambo = createDefaultEstablishmentForCompany(huamboProfile);
    assert(
      !estHuambo.name.startsWith('Bela Vista'),
      'Estabelecimento padrão não deve repetir o nome comercial no prefixo'
    );

    const warnShortNif = evaluateCompanyMasterCompleteness(
      { ...huamboProfile, nif: '500257129' },
      { series: [], requireProductionSeriesCheck: false }
    );
    assert(
      warnShortNif.warnings.some((w) => w.field === 'nif' && w.message.includes('último dígito')),
      'Deve alertar quando NIF societário começar por 5 com apenas 9 dígitos'
    );

    const totals = calculateInvoiceTotals([
      {
        productId: 'p_rice',
        code: 'ARR01',
        description: 'Arroz Agulha 25Kg',
        unit: 'sc',
        qty: 2,
        unitPrice: 1250,
        discountPct: 10,
        ivaRate: 0,
        exemptionCode: 'M10',
        exemptionReason: 'Isento — Cesta Básica',
      },
      {
        productId: 'p_oil',
        code: 'OLE01',
        description: 'Óleo Alimentar 1L',
        unit: 'un',
        qty: 1,
        unitPrice: 1000,
        discountPct: 0,
        ivaRate: 14,
      },
    ]);

    const invEmpresa: InvoiceRecord = {
      id: 'inv_pos_25pts',
      companyId: 'comp_belavista',
      number: 'FR P2026/000012',
      docType: 'FR',
      issuedAtIso: '2026-07-15T14:35:00.000Z',
      createdAtIso: '2026-07-15T14:35:00.000Z',
      updatedAtIso: '2026-07-15T14:35:00.000Z',
      cashier: '01',
      operator: '001',
      paymentMethod: 'Combinado',
      paymentSplits: [
        { method: 'Dinheiro', amount: 2000 },
        { method: 'Multicaixa', amount: 1500, reference: 'TPA-441' },
      ],
      customerId: 'cust_emp_1',
      customerType: 'EMPRESA',
      customerCountryCode: 'AO',
      customerName: 'Planalto Logística, Lda',
      customerNif: '5001122334',
      customerAddress: 'Rua Mariano Machado, N.º 10',
      customerPhone: '923445566',
      customerEmail: 'faturas@planalto.ao',
      customerLocality: 'Huambo, Huambo',
      merchandiseTotal: totals.merchandiseTotal,
      discountTotal: totals.discountTotal,
      taxBase14: totals.taxBase14,
      taxAmount14: totals.taxAmount14,
      taxBase0: totals.taxBase0,
      taxAmount0: 0,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      amountInWords: totals.amountInWords,
      amountReceived: 3500,
      changeAmount: roundKz(3500 - totals.grandTotal),
      notes: '',
      status: 'issued',
      lines: totals.lines,
      establishmentId: estHuambo.id,
      establishmentCode: estHuambo.code,
      establishmentName: estHuambo.name,
      seriesCode: 'P2026',
      seriesEnvironment: 'PRODUCAO',
      atcud: 'AGT-2026-001-12',
      saftHash4: 'pf2F',
      issuerSnapshot: buildInvoiceIssuerSnapshot(huamboProfile, {
        companyId: 'comp_belavista',
        establishment: estHuambo,
      }),
    };

    const posHtml = renderDocumentHtml(invEmpresa, 'POS', huamboProfile, '');
    assert(posHtml.includes('Contribuinte (NIF): 5002571293'), 'POS deve mostrar NIF completo de 10 dígitos');
    assert(posHtml.includes('Empresa'), 'POS deve distinguir tipo de cliente Empresa');
    assert(posHtml.includes('NIF Cliente: 5001122334'), 'POS deve exibir NIF do cliente');
    assert(posHtml.includes('Rua Mariano Machado, N.º 10'), 'POS deve exibir morada do cliente');
    assert(posHtml.includes('923445566') && posHtml.includes('faturas@planalto.ao'), 'POS deve exibir telefone e e-mail do cliente');
    assert(posHtml.includes('Caixa: <span class="font-semibold">01</span>') && posHtml.includes('Operador(a): <span class="font-semibold">001</span>'), 'POS deve separar visualmente Caixa e Operador');
    assert(posHtml.includes('Artigo · Qtd × P. Unit.') && posHtml.includes('>Subtotal<'), 'POS deve ter barra estruturada para artigos sem tabela de células vazias');
    assert(!posHtml.includes('<table'), 'POS não deve usar tabela rígida com células vazias nos artigos');
    assert(!posHtml.includes('1.250,002.500,00'), 'POS não pode concatenar preço unitário e subtotal');
    assert(
      posHtml.includes('Isento — M10') &&
        posHtml.includes('Isento nos termos da alínea a) do n.º 1 do artigo 12.º do CIVA') &&
        !posHtml.includes('IVA 0%'),
      'POS deve apresentar Isento — M10 com a fundamentação legal completa do CIVA e sem confundir com IVA 0%'
    );
    assert(posHtml.includes('Desc. artigo: -10,00%'), 'POS deve discriminar desconto do artigo');
    assert(posHtml.includes('Dinheiro') && posHtml.includes('Multicaixa (TPA-441)'), 'POS deve discriminar pagamentos múltiplos');
    assert(posHtml.includes('Est. 001 · Sede / Loja Principal'), 'POS deve apresentar estabelecimento sem repetir Bela Vista');
    assert(!posHtml.includes('Est. 001 · Bela Vista'), 'POS não deve duplicar o nome comercial no estabelecimento');
    assert(posHtml.includes('DOCUMENTO FISCAL · SÉRIE P2026'), 'POS deve apresentar série documental');
    assert(posHtml.includes('ATCUD: AGT-2026-001-12'), 'POS deve apresentar ATCUD atribuído');
    const qrSvgMatches = (posHtml.match(/<svg /g) || []).length;
    assert(qrSvgMatches === 1, `POS deve renderizar exactamente 1 QR Code SVG efectivo (encontrados ${qrSvgMatches})`);
    assert(!posHtml.includes('QR AGT (Produção)</div>') && !posHtml.includes('QR Verificação (Simulação)</div>'), 'POS não deve duplicar legenda abaixo do QR Code');
    assert(posHtml.includes('pf2F-Processado por programa validado SILA-Billing') && posHtml.includes('RSA-SHA1'), 'POS deve preservar integralmente a assinatura/hash SAF-T');
    assert(posHtml.includes('FISCAL VÁLIDO (PRODUÇÃO AGT)'), 'POS deve identificar claramente o estado fiscal');
    assert(posHtml.includes('Huambo, Huambo'), 'POS deve exibir localidade informada do cliente');
    assert(posHtml.includes('Huambo - Angola'), 'POS deve exibir localidade dinâmica do estabelecimento no Huambo');
    assert(!posHtml.includes('Luanda - Angola'), 'POS do Huambo não deve exibir Luanda fixa');
    assert(!posHtml.includes('Meio de pagamento:'), 'POS não deve repetir Meio de pagamento quando detalha Pagamentos');
    const thankCount = (posHtml.match(/obrigado pela/gi) || []).length;
    assert(thankCount === 1, `POS não deve duplicar mensagem de agradecimento (encontradas ${thankCount})`);
    assert(posHtml.includes('Software SILA-Billing v1.0 · Produtor: VITRONIS, Lda · NIF 5002571293'), 'POS deve uniformizar identificação do software e produtor');

    // Teste Consumidor Final herdando Huambo dinamicamente e ocultando Troco quando zero
    const invConsumidorFinal: InvoiceRecord = {
      ...invEmpresa,
      id: 'inv_pos_cf_huambo',
      customerId: 'cust_direct_comp_belavista',
      customerType: 'CONSUMIDOR_FINAL',
      customerName: 'Cliente de Venda Directa',
      customerNif: 'Consumidor Final',
      customerAddress: undefined,
      customerPhone: undefined,
      customerEmail: undefined,
      customerLocality: 'Luanda - Angola',
      paymentMethod: 'Multicaixa',
      paymentSplits: undefined,
      amountReceived: totals.grandTotal,
      changeAmount: 0,
      status: 'cancelled',
      seriesEnvironment: 'SIMULACAO',
      atcud: undefined,
    };
    const cfHtml = renderDocumentHtml(invConsumidorFinal, 'POS', huamboProfile, '');
    assert(
      cfHtml.includes('>Consumidor Final</span> · NIF: 999999999'),
      'POS deve simplificar Consumidor Final sem repetir Cliente de Venda Directa'
    );
    assert(!cfHtml.includes('Cliente de Venda Directa'), 'POS não deve manter rótulo redundante Cliente de Venda Directa');
    assert(!cfHtml.includes('Localidade: Huambo - Angola'), 'POS de Consumidor Final anónimo não deve duplicar localidade já presente no cabeçalho');
    assert(!cfHtml.includes('Luanda - Angola'), 'Consumidor Final no Huambo não deve manter Luanda antiga');
    assert(!cfHtml.includes('Troco:'), 'Troco zero não deve ser exibido no POS');
    assert(cfHtml.includes('ANULADO'), 'POS deve destacar estado ANULADO para documentos anulados');
  });

  await test('5.10 Registo Inicial de Empresa: selector obrigatório de Regime de IVA (zero auto-selecção), Simulação obrigatória e atalho discreto para Ficha Mestre', async () => {
    // 1. Modal inicial de cadastro não pode pré-seleccionar regime de IVA
    const newCompanyHtml = renderNewCompanyModal({
      errorMessage: null,
      isSubmitting: false,
      isSignedIn: false,
    });
    assert(
      newCompanyHtml.includes('name="taxRegime"') &&
        newCompanyHtml.includes('<option value="" selected disabled>Seleccionar regime fiscal de IVA...</option>'),
      'Modal de registo inicial deve exigir selecção manual do regime de IVA sem valor pré-seleccionado'
    );
    for (const regime of ['value="GERAL"', 'value="SIMPLIFICADO"', 'value="EXCLUSAO"']) {
      assert(newCompanyHtml.includes(regime), `Modal inicial deve listar opção ${regime}`);
      assert(
        !newCompanyHtml.includes(`${regime} selected`),
        `Opção ${regime} nunca pode vir pré-seleccionada automaticamente`
      );
    }
    assert(
      newCompanyHtml.includes('Inicia em') && newCompanyHtml.includes('Simulação'),
      'Modal inicial deve informar que a empresa inicia em Simulação até completar a Ficha Mestre'
    );

    // 2. Modal Master de criação administrativa de empresa também exige regime de IVA sem pré-selecção
    const masterHtml = renderMasterGovernanceModal({
      isSignedIn: true,
      userEmail: 'wtmedia0@gmail.com',
      isLoading: false,
      accessDenied: false,
      errorMessage: null,
      searchQuery: '',
      mergedCompanies: [],
      recentLogs: [],
      activeCompanyId: 'comp_test',
      activeTab: 'companies',
      showNewCompanyForm: true,
    });
    assert(
      masterHtml.includes('id="master-new-company-form"') &&
        masterHtml.includes('name="taxRegime"') &&
        masterHtml.includes('<option value="" selected disabled>Seleccionar regime fiscal de IVA...</option>'),
      'Modal Master de nova empresa deve exigir selecção manual do regime de IVA'
    );

    // 3. registerNewCompanyLocal rejeita estritamente registo sem taxRegime explícito
    let rejectedMissingRegime = false;
    try {
      await registerNewCompanyLocal({
        legalName: 'Kiala Comercial, Lda',
        shortName: 'KIALA',
        nif: '5401122330',
        taxRegime: '' as any,
      });
    } catch (err) {
      rejectedMissingRegime =
        err instanceof Error && err.message.includes('Regime Fiscal de IVA');
    }
    assert(rejectedMissingRegime, 'registerNewCompanyLocal deve rejeitar registo sem Regime de IVA explícito');

    // 4. Empresa recém-registada com dados simplificados fica bloqueada de Produção até Ficha Mestre completa
    const partialProfile: CompanyProfile = {
      legalName: 'Kiala Comercial, Lda',
      shortName: 'KIALA',
      nif: '5401122330',
      taxRegime: 'SIMPLIFICADO',
      agtEnvironment: 'SIMULACAO',
      address: 'Rua 1, Talatona',
      cityCountry: 'Luanda - Angola',
      phone: '+244 923 000 111',
      email: '',
      tagline: 'Obrigado pela preferência',
    };
    const incompleteEval = evaluateCompanyMasterCompleteness(partialProfile, {
      series: [],
      requireProductionSeriesCheck: true,
    });
    assert(
      !incompleteEval.readyForProductionEmission && incompleteEval.completionPct < 100,
      'Empresa com registo inicial incompleto não pode estar pronta para Produção AGT'
    );

    // 5. No telemóvel, exibe indicação discreta + acesso imediato à Ficha Mestre apenas quando incompleta
    const mobileCompany = {
      id: 'comp_kiala',
      normalizedNif: '5401122330',
      profile: partialProfile,
      status: 'active' as const,
      plan: {
        planTier: 'FREE' as const,
        commercialActive: false,
        maxUsers: null,
        maxInvoicesPerMonth: null,
        updatedAtIso: new Date().toISOString(),
      },
      baseSequence: 0,
      allowManagerCancel: false,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };
    const baseMobileProps = {
      activeCompany: mobileCompany,
      settings: {
        companyId: 'comp_kiala',
        company: partialProfile,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS' as const,
        defaultDocType: 'FR' as const,
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: new Date().toISOString(),
      },
      companyMasterDraftProfile: null,
      companyMasterDraftSettings: null,
      companyMasterSection: 'ALL' as const,
      companySeries: [],
      canManageCompanySettings: true,
      companyFormError: null,
      companyFormSavedNotice: false,
      showRequestAgtSeriesForm: false,
      confirmFinalizeSeriesId: null,
      agtSeriesErrorMessage: null,
      agtSeriesSuccessMessage: null,
      showEstablishmentForm: false,
      editingEstablishment: null,
      establishmentError: null,
      showWarehouseForm: false,
      editingWarehouse: null,
      warehouseError: null,
      isOnline: true,
      user: { email: 'kiala@empresa.ao' },
      mobileTab: 'HOME' as const,
      mobileCheckoutStep: 'CART' as const,
      cart: [],
      products: [],
      customers: [],
      invoices: [],
      selectedCustomerId: '999999999',
      docType: 'FR' as const,
      paymentMethod: 'Dinheiro' as const,
      amountReceivedInput: '',
      mobileSearchQuery: '',
      mobileProductSearchInput: '',
      lastEmittedInvoice: null,
      showQuickProductModal: false,
      showQuickCustomerModal: false,
      showQuickCompanyModal: false,
      showCustomerPickerModal: false,
      editingMobileProduct: null,
      editingCustomer: null,
      editingCustomerCreditLimitInput: '',
      showCustomerAdvancedFields: false,
      mobileCustomerModalMode: 'QUICK' as const,
      canEditExistingCustomers: true,
      quickCustomerDraft: {
        name: '',
        nif: '',
        phone: '',
        address: '',
        locality: 'Luanda',
        customerType: 'PARTICULAR' as const,
        countryCode: 'AO',
        foreignTaxId: '',
      },
      quickProductError: null,
      quickCustomerError: null,
      operator: '001',
      canViewMaster: true,
      masterCompletionPct: incompleteEval.completionPct,
      isMasterProductionReady: false,
    };

    const mobileIncompleteHtml = renderMobileOperationalView(baseMobileProps);
    assert(
      mobileIncompleteHtml.includes(`Modo Simulação · Ficha Mestre (${incompleteEval.completionPct}%)`) &&
        mobileIncompleteHtml.includes('data-action="mobile-open-quick-company"') &&
        mobileIncompleteHtml.includes('Completar →'),
      'Home Mobile deve exibir indicação minimalista de Ficha Mestre incompleta com acesso directo em 1 toque'
    );

    const mobileReadyHtml = renderMobileOperationalView({
      ...baseMobileProps,
      masterCompletionPct: 100,
      isMasterProductionReady: true,
    });
    assert(
      !mobileReadyHtml.includes('Modo Simulação · Ficha Mestre'),
      'Home Mobile deve ocultar a barra discreta quando a Ficha Mestre e Produção estiverem completas'
    );
  });

  await test('5.11 Catálogo POS/A4 (Lista vs Touch): matchMedia inicial, localStorage sem sobrescrever escolha manual, lista responsiva e cartões touch preservados', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    // 1. Detecção inicial via matchMedia('(pointer: fine)') apenas sem escolha guardada
    assert(
      resolveInitialCatalogViewMode((q) => ({ matches: q === '(pointer: fine)' })) === 'list',
      'Ponteiro fino (rato) deve iniciar em modo list quando não há escolha guardada'
    );
    assert(
      resolveInitialCatalogViewMode(() => ({ matches: false })) === 'touch',
      'Dispositivo sem ponteiro fino deve iniciar em modo touch quando não há escolha guardada'
    );
    assert(
      readCatalogViewModePreference(mockStorage, () => ({ matches: true })) === 'list',
      'Sem valor no localStorage, deve usar matchMedia inicial (list)'
    );

    // 2. Escolha manual em localStorage nunca é sobrescrita por matchMedia
    writeCatalogViewModePreference('touch', mockStorage);
    assert(
      store.get(CATALOG_VIEW_MODE_STORAGE_KEY) === 'touch',
      'localStorage deve guardar valor permitido touch'
    );
    assert(
      readCatalogViewModePreference(mockStorage, () => ({ matches: true })) === 'touch',
      'Escolha manual touch deve prevalecer mesmo com (pointer: fine) activo'
    );

    writeCatalogViewModePreference('list', mockStorage);
    assert(
      readCatalogViewModePreference(mockStorage, () => ({ matches: false })) === 'list',
      'Escolha manual list deve prevalecer mesmo em dispositivo touch'
    );

    // 3. Selector dropdown compacto Lista / Touch
    const selectorHtml = renderCatalogViewModeSelector('list');
    assert(
      selectorHtml.includes('<select') &&
        selectorHtml.includes('data-field="catalog-view-mode"') &&
        selectorHtml.includes('value="list" selected') &&
        selectorHtml.includes('value="touch"'),
      'Selector dropdown compacto deve expor os dois modos (list/touch) com opção list selecionada'
    );

    // 4. Motor único: mesmos produtos, cart, data-action="add-to-cart" nos dois modos
    const sampleProducts: Product[] = [
      {
        id: 'prod_excel_1',
        code: 'ARR-25KG',
        name: 'Arroz Tio Lucas Agulha Longo Especial Saco 25 Kilogramas Importado',
        productType: 'P',
        category: 'Mercearia',
        unit: 'sc',
        price: 24500,
        ivaRate: 0,
        exemptionCode: 'M10',
        exemptionReason: 'Cesta Básica',
        trackStock: true,
        stockQty: 18,
        minStockQty: 5,
        active: true,
        createdAtIso: '2026-06-01T09:00:00.000Z',
        updatedAtIso: '2026-06-01T09:00:00.000Z',
      },
      {
        id: 'prod_excel_2',
        code: 'SERV-IT',
        name: 'Assistência Técnica Remota e Presencial Mensal',
        productType: 'S',
        category: 'Serviços',
        unit: 'hr',
        price: 11400,
        ivaRate: 14,
        exemptionReason: '',
        trackStock: false,
        active: true,
        createdAtIso: '2026-06-01T09:00:00.000Z',
        updatedAtIso: '2026-06-01T09:00:00.000Z',
      },
    ];
    const sampleCart = [
      {
        productId: 'prod_excel_1',
        code: 'ARR-25KG',
        description: sampleProducts[0]!.name,
        unit: 'sc',
        qty: 2,
        unitPrice: 24500,
        discountPct: 0,
        ivaRate: 0 as const,
        exemptionCode: 'M10' as const,
      },
    ];

    const listHtml = renderCatalogProductCollection({
      products: sampleProducts,
      cart: sampleCart,
      mode: 'list',
      action: 'add-to-cart',
      isSuspended: false,
    });
    assert(
      listHtml.includes('@container') &&
        listHtml.includes('min-h-[44px]') &&
        listHtml.includes('data-action="add-to-cart"') &&
        listHtml.includes('data-id="prod_excel_1"') &&
        listHtml.includes('24.500,00 Kz') &&
        listHtml.includes('×2') &&
        listHtml.includes('18 sc') &&
        listHtml.includes('title="ARR-25KG · Arroz Tio Lucas') &&
        listHtml.includes('line-clamp-2 @sm:line-clamp-1'),
      'Modo Lista deve renderizar linhas horizontais compactas estilo Excel responsivas com nomes longos legíveis, stock, preço e mesmo add-to-cart'
    );

    const touchHtml = renderCatalogProductCollection({
      products: sampleProducts,
      cart: sampleCart,
      mode: 'touch',
      action: 'add-to-cart',
      isSuspended: false,
    });
    assert(
      touchHtml.includes('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3') &&
        touchHtml.includes('h-36 sm:h-44') &&
        touchHtml.includes('data-photo-slot="prod_excel_1"') &&
        touchHtml.includes('h-full') &&
        touchHtml.includes('data-action="add-to-cart"') &&
        touchHtml.includes('data-id="prod_excel_1"') &&
        touchHtml.includes('×2'),
      'Modo Touch deve renderizar grelha tátil uniforme vertical com zona visual maximizada, add-to-cart e badge ×qty'
    );
  });

  await test('5.12 Ecrã de Bloqueio Minimalista (Opção A): fluxo nativo de 3 passos sem teclado virtual e validação real PBKDF2', async () => {
    const compRecord = {
      id: 'comp_jaimona',
      normalizedNif: '5003069940',
      profile: JAIMONA_COMPANY,
      status: 'active' as const,
      plan: {
        planTier: 'PROFISSIONAL' as const,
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
    const lockHtml = renderTerminalLockScreen({
      company: compRecord,
      companies: [compRecord],
      members: [
        {
          id: 'mem_owner_1',
          companyId: 'comp_jaimona',
          uid: 'uid_owner_1',
          email: 'owner@jaimona.ao',
          displayName: 'Proprietário',
          role: 'owner',
          allowInvoiceCancel: true,
          pinHash: 'pbkdf2$100000$salt$hash',
          active: true,
          status: 'active',
          createdAtIso: new Date().toISOString(),
          updatedAtIso: new Date().toISOString(),
        },
        {
          id: 'mem_cashier_1',
          companyId: 'comp_jaimona',
          uid: 'uid_cashier_1',
          email: 'maria@jaimona.ao',
          displayName: 'Maria Caixa',
          role: 'cashier',
          allowInvoiceCancel: false,
          pinHash: 'pbkdf2$100000$salt$hash2',
          active: true,
          status: 'active',
          createdAtIso: new Date().toISOString(),
          updatedAtIso: new Date().toISOString(),
        },
      ],
      roles: [],
      selectedMemberId: 'mem_owner_1',
      pinInput: '',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: null,
      lockReasonMessage: null,
      isOnline: true,
      isSignedIn: false,
      signedInEmail: '',
      isPlatformAdmin: false,
    });

    assert(
      lockHtml.includes('JAIMONA') && lockHtml.includes('NIF 5003069940'),
      'Ecrã de bloqueio deve manter identificação da empresa e NIF no topo'
    );
    for (const forbidden of [
      'Terminal Protegido',
      'RBAC Activo',
      '1. Identificação do Operador',
      '2. Autenticação Individual',
      'Limpar',
      'Política de Privacidade',
      'open-privacy-policy',
      'lock-keypad-digit',
      'lock-keypad-clear',
      'lock-keypad-backspace',
      'autofocus',
    ]) {
      assert(
        !lockHtml.includes(forbidden),
        `Ecrã de bloqueio não deve conter controlo eliminado ou autofocus: '${forbidden}'`
      );
    }
    assert(
      lockHtml.includes('id="lock-screen-member-select"') &&
        lockHtml.includes('Introduza o seu PIN (4 a 6 dígitos)') &&
        lockHtml.includes('id="terminal-unlock-pin-input"') &&
        lockHtml.includes('inputmode="numeric"') &&
        lockHtml.includes('type="password"') &&
        lockHtml.includes('Desbloquear Terminal') &&
        lockHtml.includes('data-action="lock-owner-recovery-open"') &&
        lockHtml.includes('data-action="signin-google"') &&
        !lockHtml.includes('data-action="select-lock-member"') &&
        lockHtml.includes('data-pin-slot="0"') &&
        lockHtml.includes('data-pin-slot="5"') &&
        !lockHtml.includes('sila-pin-shake'),
      'Ecrã de bloqueio deve manter fluxo nativo, selector dropdown limpo, 6 PIN slots táteis, recuperação do proprietário e entrada Google'
    );

    const shakeLockHtml = renderTerminalLockScreen({
      company: compRecord,
      companies: [compRecord],
      members: [
        {
          id: 'mem_owner_1',
          companyId: 'comp_jaimona',
          uid: 'uid_owner_1',
          email: 'owner@jaimona.ao',
          displayName: 'Proprietário',
          role: 'owner',
          allowInvoiceCancel: true,
          pinHash: 'pbkdf2$100000$salt$hash',
          active: true,
          status: 'active',
          createdAtIso: new Date().toISOString(),
          updatedAtIso: new Date().toISOString(),
        },
      ],
      roles: [],
      selectedMemberId: 'mem_owner_1',
      pinInput: '12',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: 'PIN incorreto',
      lockReasonMessage: null,
      isOnline: true,
      isSignedIn: false,
      signedInEmail: '',
      isPlatformAdmin: false,
      pinErrorShake: true,
    });
    assert(
      shakeLockHtml.includes('sila-pin-shake') &&
        shakeLockHtml.includes('data-pin-slot="0"\n      data-filled="true"') &&
        shakeLockHtml.includes('data-pin-slot="2"\n      data-filled="false"\n      data-cursor="true"'),
      'Ecrã de bloqueio deve aplicar estado preenchido nos slots activos, cursor no próximo slot e animação de erro em PIN inválido'
    );

    const manyMembers = Array.from({ length: 6 }, (_, i) => ({
      id: `mem_op_${i + 1}`,
      companyId: 'comp_jaimona',
      uid: `uid_op_${i + 1}`,
      email: `op${i + 1}@jaimona.ao`,
      displayName: `Operador ${i + 1}`,
      role: (i === 0 ? 'owner' : 'cashier') as 'owner' | 'cashier',
      allowInvoiceCancel: i === 0,
      pinHash: 'pbkdf2$100000$salt$hash',
      active: true,
      status: 'active' as const,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    }));
    const manyMembersLockHtml = renderTerminalLockScreen({
      company: compRecord,
      companies: [compRecord],
      members: manyMembers,
      roles: [],
      selectedMemberId: 'mem_op_1',
      pinInput: '',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: null,
      lockReasonMessage: null,
      isOnline: true,
      isSignedIn: false,
      signedInEmail: '',
      isPlatformAdmin: false,
    });
    assert(
      !manyMembersLockHtml.includes('data-action="select-lock-member"') &&
        manyMembersLockHtml.includes('id="lock-screen-member-select"'),
      'Com múltiplos operadores activos, ecrã de bloqueio deve usar sempre selector dropdown compacto sem poluição de cartões'
    );

    // Validação real do formato e verificação PBKDF2 do PIN único (sem fugas de credenciais)
    assert(
      !validatePinFormat('').valid && !validatePinFormat('12').valid && validatePinFormat('2589').valid,
      'Validação de formato de PIN deve rejeitar vazio/curto e aceitar 4 a 6 dígitos'
    );
    const storedHash = await hashMemberPin('2589');
    assert(
      (await verifyMemberPinHash('2589', storedHash)) === true &&
        (await verifyMemberPinHash('9999', storedHash)) === false &&
        (await verifyMemberPinHash('', storedHash)) === false,
      'Verificação PBKDF2-SHA256 deve aceitar apenas o PIN correcto e rejeitar PIN vazio/incorreto'
    );

    const regModalHtml = renderNewCompanyModal({
      errorMessage: null,
      isSubmitting: false,
      isSignedIn: false,
    });
    assert(
      regModalHtml.includes('data-action="open-privacy-policy"') &&
        regModalHtml.includes('Política de Privacidade'),
      'Política de Privacidade deve estar acessível na janela de cadastro inicial'
    );
  });

  await test('5.13 Identidade Geométrica Minimalista: SVG inline puro, zero URLs externos, bloqueio/onboarding/mobile/desktop e isolamento de impressão', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    // 1. Marca e camada geométrica puramente inline (zero dependências, zero URLs externos, zero imagens)
    const markSvg = renderSilaGeometricMark('w-4 h-4 text-blue-400');
    const darkWatermark = renderGeometricWatermarkLayer('dark', 'center');
    const lightWatermark = renderGeometricWatermarkLayer('light', 'corner');

    for (const fragment of [markSvg, darkWatermark, lightWatermark]) {
      assert(fragment.includes('<svg') && fragment.includes('</svg>'), 'Identidade deve usar apenas SVG inline');
      assert(!/https?:\/\//i.test(fragment), 'Identidade geométrica não pode conter URLs externos');
      assert(!/<img/i.test(fragment), 'Identidade geométrica não pode usar imagens raster externas');
    }
    for (const wm of [darkWatermark, lightWatermark]) {
      assert(
        wm.includes('no-print') &&
          wm.includes('sila-watermark-layer') &&
          wm.includes('pointer-events-none') &&
          wm.includes('aria-hidden="true"'),
        'Fundo d’água geométrico deve ser não-interactivo e isolado da impressão'
      );
    }

    // 2. Onboarding (Desktop & Mobile) e Bloqueio em modo offline com identidade geométrica e layout minimalista (2 entradas)
    const onboardingHtml = renderTenantOnboardingView({
      userEmail: '',
      isSignedIn: false,
      isOnline: false,
      isSyncing: false,
      syncMessage: null,
    });
    assert(
      onboardingHtml.includes('sila-bg-grid-light') &&
        onboardingHtml.includes('sila-watermark-layer') &&
        onboardingHtml.includes('sila-card-elevated') &&
        onboardingHtml.includes('Vamos começar?') &&
        onboardingHtml.includes('Criar nova empresa') &&
        onboardingHtml.includes('data-action="open-new-company-modal"') &&
        onboardingHtml.includes('Começar') &&
        onboardingHtml.includes('Já tenho uma empresa') &&
        onboardingHtml.includes('data-action="signin-google"') &&
        onboardingHtml.includes('SILA-Billing · VITRONIS — Robótica e Controle, Serviços, LDA') &&
        onboardingHtml.includes('data-action="open-privacy-policy"') &&
        !onboardingHtml.includes('open-quick-onboarding-wizard') &&
        !onboardingHtml.includes('1 NIF = 1 Empresa'),
      'Onboarding deve apresentar selo geométrico, cartão elevado, apenas as 2 entradas principais e rodapé institucional em modo offline'
    );

    const onboardingSignedInHtml = renderTenantOnboardingView({
      userEmail: 'gestor@empresa.ao',
      isSignedIn: true,
      isOnline: true,
      isSyncing: false,
      syncMessage: null,
    });
    assert(
      onboardingSignedInHtml.includes('data-action="sync-now"') &&
        onboardingSignedInHtml.includes('data-action="open-new-company-modal"') &&
        onboardingSignedInHtml.includes('Já tenho uma empresa'),
      'Onboarding autenticado deve ligar "Já tenho uma empresa" ao fluxo de sincronização Cloud existente'
    );

    const compRecord = {
      id: 'comp_jaimona',
      normalizedNif: '5003069940',
      profile: JAIMONA_COMPANY,
      status: 'active' as const,
      plan: {
        planTier: 'PROFISSIONAL' as const,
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

    const lockHtml = renderTerminalLockScreen({
      company: compRecord,
      companies: [compRecord],
      members: [
        {
          id: 'mem_owner_1',
          companyId: 'comp_jaimona',
          uid: 'uid_owner_1',
          email: 'owner@jaimona.ao',
          displayName: 'Proprietário',
          role: 'owner',
          allowInvoiceCancel: true,
          pinHash: 'pbkdf2$100000$salt$hash',
          active: true,
          status: 'active',
          createdAtIso: new Date().toISOString(),
          updatedAtIso: new Date().toISOString(),
        },
      ],
      roles: [],
      selectedMemberId: 'mem_owner_1',
      pinInput: '',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: null,
      lockReasonMessage: null,
      isOnline: false,
      isSignedIn: false,
      signedInEmail: '',
      isPlatformAdmin: false,
    });
    assert(
      lockHtml.includes('no-print') &&
        lockHtml.includes('sila-bg-grid-dark') &&
        lockHtml.includes('sila-watermark-layer'),
      'Ecrã de bloqueio deve aplicar micro-grelha escura e selo geométrico com isolamento no-print'
    );

    const mobileHtml = renderMobileOperationalView({
      activeCompany: compRecord,
      settings: {
        companyId: 'comp_jaimona',
        company: JAIMONA_COMPANY,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS',
        defaultDocType: 'FR',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: new Date().toISOString(),
      },
      companyMasterDraftProfile: null,
      companyMasterDraftSettings: null,
      companyMasterSection: 'ALL',
      companySeries: [],
      canManageCompanySettings: true,
      companyFormError: null,
      companyFormSavedNotice: false,
      showRequestAgtSeriesForm: false,
      confirmFinalizeSeriesId: null,
      agtSeriesErrorMessage: null,
      agtSeriesSuccessMessage: null,
      showEstablishmentForm: false,
      editingEstablishment: null,
      establishmentError: null,
      showWarehouseForm: false,
      editingWarehouse: null,
      warehouseError: null,
      isOnline: false,
      user: null,
      mobileTab: 'HOME',
      mobileCheckoutStep: 'CART',
      cart: [],
      products: [],
      customers: [],
      invoices: [],
      selectedCustomerId: '999999999',
      docType: 'FR',
      paymentMethod: 'Dinheiro',
      amountReceivedInput: '',
      mobileSearchQuery: '',
      mobileProductSearchInput: '',
      lastEmittedInvoice: null,
      showQuickProductModal: false,
      showQuickCustomerModal: false,
      showQuickCompanyModal: false,
      showCustomerPickerModal: false,
      editingMobileProduct: null,
      editingCustomer: null,
      editingCustomerCreditLimitInput: '',
      showCustomerAdvancedFields: false,
      mobileCustomerModalMode: 'QUICK',
      canEditExistingCustomers: true,
      quickCustomerDraft: {
        name: '',
        nif: '',
        phone: '',
        address: '',
        locality: 'Luanda',
        customerType: 'PARTICULAR',
        countryCode: 'AO',
        foreignTaxId: '',
      },
      quickProductError: null,
      quickCustomerError: null,
      operator: '001',
      canSellPos: true,
      canViewProducts: true,
      canViewCustomers: true,
      canViewDocs: true,
      canViewMaster: true,
    });
    assert(
      mobileHtml.includes('sila-bg-grid-dark') &&
        mobileHtml.includes('sila-watermark-layer') &&
        mobileHtml.includes('Offline'),
      'Workspace Mobile deve preservar modo offline com micro-grelha escura e selo geométrico'
    );

    // 3. CSS de impressão isola grelha/selos + renderDocumentHtml (A4 e POS) permanece 100% intacto sem marcas d'água
    const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const printSection = indexCss.slice(indexCss.indexOf('@media print'));
    assert(
      printSection.includes('.sila-watermark-layer') &&
        printSection.includes('.sila-bg-grid-light') &&
        printSection.includes('.sila-bg-grid-dark') &&
        printSection.includes('background-image: none !important'),
      'Regra @media print em src/index.css deve anular completamente fundos, grelhas e selos na impressão'
    );

    const appTs = fs.readFileSync(path.resolve(process.cwd(), 'frontend/app.ts'), 'utf8');
    assert(
      appTs.includes('sila-shell-bar') &&
        appTs.includes('sila-bg-grid-light') &&
        appTs.includes("renderGeometricWatermarkLayer('light', 'corner')"),
      'Shell Desktop deve integrar barra institucional, micro-grelha clara e selo geométrico no workspace'
    );

    const t = calculateInvoiceTotals([
      { productId: 'p1', code: 'P1', description: 'Artigo Teste', unit: 'un', qty: 1, unitPrice: 1140, discountPct: 0, ivaRate: 14 },
    ]);
    const sampleInv: InvoiceRecord = {
      id: 'inv_print_clean',
      number: 'FR A2026/000001',
      docType: 'FR',
      issuedAtIso: '2026-06-10T10:00:00.000Z',
      createdAtIso: '2026-06-10T10:00:00.000Z',
      updatedAtIso: '2026-06-10T10:00:00.000Z',
      cashier: '01',
      operator: '001',
      paymentMethod: 'Dinheiro',
      customerId: '999999999',
      customerName: 'Consumidor Final',
      customerNif: '999999999',
      customerLocality: 'Luanda - Angola',
      merchandiseTotal: t.merchandiseTotal,
      discountTotal: 0,
      taxBase14: t.taxBase14,
      taxAmount14: t.taxAmount14,
      taxBase0: 0,
      taxAmount0: 0,
      taxTotal: t.taxTotal,
      grandTotal: t.grandTotal,
      amountInWords: t.amountInWords,
      amountReceived: t.grandTotal,
      changeAmount: 0,
      notes: '',
      status: 'issued',
      lines: t.lines,
    };

    for (const fmt of ['A4', 'POS'] as const) {
      const docHtml = renderDocumentHtml(sampleInv, fmt, JAIMONA_COMPANY, '');
      assert(
        !docHtml.includes('sila-watermark-layer') && !docHtml.includes('sila-bg-grid'),
        `Documento ${fmt} não pode receber marcas d'água nem estilos de grelha da interface`
      );
    }
  });

  await test('5.14 Recuperação de PIN do Proprietário no Ecrã de Bloqueio: opção visível só para Owner, fluxo Google + redefinição', () => {
    const compRecord = {
      id: 'comp_jaimona',
      normalizedNif: '5003069940',
      profile: JAIMONA_COMPANY,
      status: 'active' as const,
      plan: {
        planTier: 'PROFISSIONAL' as const,
        commercialActive: true,
        maxUsers: null,
        maxInvoicesPerMonth: null,
        updatedAtIso: new Date().toISOString(),
      },
      baseSequence: 0,
      allowManagerCancel: false,
      ownerEmail: 'jaimonacomercioeservicos@gmail.com',
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };
    const ownerMem = {
      id: 'mem_owner_1',
      companyId: 'comp_jaimona',
      uid: 'uid_owner_1',
      email: 'jaimonacomercioeservicos@gmail.com',
      displayName: 'Proprietário',
      role: 'owner' as const,
      allowInvoiceCancel: true,
      pinHash: 'pbkdf2_sha256$100000$salt$hash',
      active: true,
      status: 'active' as const,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };
    const cashierMem = {
      ...ownerMem,
      id: 'mem_cashier_1',
      uid: 'uid_cashier_1',
      email: 'caixa@jaimona.ao',
      displayName: 'Caixa 1',
      role: 'cashier' as const,
      allowInvoiceCancel: false,
    };

    const ownerLockHtml = renderTerminalLockScreen({
      company: compRecord,
      companies: [compRecord],
      members: [ownerMem, cashierMem],
      roles: [],
      selectedMemberId: 'mem_owner_1',
      pinInput: '',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: null,
      lockReasonMessage: null,
      isOnline: true,
      isSignedIn: false,
      signedInEmail: '',
      isPlatformAdmin: false,
      ownerRecoveryStep: 'NONE',
    });
    assert(
      ownerLockHtml.includes('data-action="lock-owner-recovery-open"') &&
        ownerLockHtml.includes('Esqueceu o PIN do Proprietário?'),
      'Proprietário com PIN configurado deve ver acesso discreto para recuperação por Google'
    );

    const cashierLockHtml = renderTerminalLockScreen({
      company: compRecord,
      companies: [compRecord],
      members: [ownerMem, cashierMem],
      roles: [],
      selectedMemberId: 'mem_cashier_1',
      pinInput: '',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: null,
      lockReasonMessage: null,
      isOnline: true,
      isSignedIn: false,
      signedInEmail: '',
      isPlatformAdmin: false,
      ownerRecoveryStep: 'VERIFY_GOOGLE',
    });
    assert(
      !cashierLockHtml.includes('lock-owner-recovery-open') &&
        !cashierLockHtml.includes('lock-owner-recovery-verify-google') &&
        !cashierLockHtml.includes('recover-owner-pin-form'),
      'Caixa nunca pode aceder ao fluxo de recuperação Google nem redefinição de PIN de Proprietário'
    );

    const verifyGoogleHtml = renderTerminalLockScreen({
      company: compRecord,
      companies: [compRecord],
      members: [ownerMem, cashierMem],
      roles: [],
      selectedMemberId: 'mem_owner_1',
      pinInput: '',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: null,
      lockReasonMessage: null,
      isOnline: true,
      isSignedIn: false,
      signedInEmail: '',
      isPlatformAdmin: false,
      ownerRecoveryStep: 'VERIFY_GOOGLE',
    });
    assert(
      verifyGoogleHtml.includes('data-action="lock-owner-recovery-verify-google"') &&
        verifyGoogleHtml.includes('Confirmar com Google') &&
        verifyGoogleHtml.includes('data-action="lock-owner-recovery-cancel"'),
      'Passo VERIFY_GOOGLE deve exigir confirmação interactiva da conta Google do Proprietário'
    );

    const setNewPinHtml = renderTerminalLockScreen({
      company: compRecord,
      companies: [compRecord],
      members: [ownerMem, cashierMem],
      roles: [],
      selectedMemberId: 'mem_owner_1',
      pinInput: '',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: null,
      lockReasonMessage: null,
      isOnline: true,
      isSignedIn: true,
      signedInEmail: 'jaimonacomercioeservicos@gmail.com',
      isPlatformAdmin: false,
      ownerRecoveryStep: 'SET_NEW_PIN',
    });
    assert(
      setNewPinHtml.includes('data-form="recover-owner-pin-form"') &&
        setNewPinHtml.includes('id="lock-recover-pin"') &&
        setNewPinHtml.includes('id="lock-recover-pin-confirm"') &&
        setNewPinHtml.includes('Redefinir PIN e Desbloquear'),
      'Passo SET_NEW_PIN deve permitir redefinir o PIN do Proprietário após confirmação Google'
    );
  });

  await test('5.15 Canal Comercial WhatsApp Nativo: PDF 1.4 real (FR/RC/FP, Comprovativo, Catálogo/Orçamento, Resumo Diário), assinatura discreta e UI', () => {
    // 1. Normalização telefónica angolana e internacional + URL wa.me
    const p1 = normalizeWhatsAppPhone('943 671 515');
    assert(p1.valid && p1.digits === '244943671515' && p1.display === '+244943671515', 'Número local de 9 dígitos deve normalizar para 244...');
    const p2 = normalizeWhatsAppPhone('00244 923-100-200');
    assert(p2.valid && p2.digits === '244923100200', 'Prefixo 00244 deve normalizar sem 00');
    const p3 = normalizeWhatsAppPhone('+351 912 345 678');
    assert(p3.valid && p3.digits === '351912345678', 'Número internacional deve preservar indicativo');
    const waUrl = buildWhatsAppUrl(p1.digits, 'Olá Teste');
    assert(waUrl.startsWith('https://wa.me/244943671515?text='), 'URL wa.me deve incluir dígitos E.164 e texto codificado');

    const companyProf: CompanyProfile = {
      ...JAIMONA_COMPANY,
      shortName: 'JAIMONA',
      legalName: 'JAIMONA COMÉRCIO E SERVIÇOS, LDA',
      nif: '5003069940',
      phone: '+244 943 671 515',
      whatsapp: '943671515',
      bankName1: 'BAI',
      iban1: 'AO06.0040.0000.1234.5678.1019.9',
    };
    assert(resolveOwnerWhatsAppPhone(companyProf) === '943671515', 'Deve resolver telefone WhatsApp do proprietário');

    // 2. PDF real para Factura (FR), Recibo (RC) e Proforma (FP) com acentuação PT e QR Code
    const totals = calculateInvoiceTotals([
      {
        productId: 'p_1',
        code: 'SERV01',
        description: 'Configuração de Gestão & Faturação',
        unit: 'un',
        qty: 1,
        unitPrice: 25000,
        discountPct: 0,
        ivaRate: 14,
      },
    ]);
    const baseInvoice: InvoiceRecord = {
      id: 'inv_wa_1',
      companyId: 'comp_jaimona',
      number: 'FR S12026/000099',
      docType: 'FR',
      issuedAtIso: '2026-08-10T11:20:00.000Z',
      createdAtIso: '2026-08-10T11:20:00.000Z',
      updatedAtIso: '2026-08-10T11:20:00.000Z',
      cashier: '01',
      operator: '001',
      paymentMethod: 'Multicaixa',
      customerId: 'cust_wa_1',
      customerName: 'Kwanza Comércio, Lda',
      customerNif: '5001122334',
      customerPhone: '923000111',
      customerLocality: 'Luanda',
      merchandiseTotal: totals.merchandiseTotal,
      discountTotal: 0,
      taxBase14: totals.taxBase14,
      taxAmount14: totals.taxAmount14,
      taxBase0: 0,
      taxAmount0: 0,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      amountInWords: totals.amountInWords,
      amountReceived: totals.grandTotal,
      changeAmount: 0,
      notes: 'Entrega imediata',
      status: 'issued',
      lines: totals.lines,
      saftHash4: 'abCD',
    };

    const latin1Decoder = new TextDecoder('latin1');
    for (const dt of ['FR', 'RC', 'FP'] as const) {
      const docRec: InvoiceRecord = {
        ...baseInvoice,
        docType: dt,
        number: `${dt} S12026/000099`,
      };
      const pdfBytes = generateInvoicePdfBytes(docRec, companyProf);
      const pdfText = latin1Decoder.decode(pdfBytes);
      assert(
        pdfText.startsWith('%PDF-1.4') &&
          pdfText.includes('%%EOF') &&
          pdfText.includes('/WinAnsiEncoding') &&
          pdfText.includes('xref'),
        `PDF ${dt} deve respeitar formato binário PDF 1.4 válido com tabela xref`
      );
      assert(
        pdfText.includes(SILA_PDF_SIGNATURE) &&
          pdfText.includes('Kwanza Com') &&
          pdfText.includes('5003069940'),
        `PDF ${dt} deve conter assinatura discreta '${SILA_PDF_SIGNATURE}', dados da empresa e cliente`
      );

      const waMsg = buildDocumentWhatsAppMessage(docRec, companyProf);
      assert(
        waMsg.includes(WHATSAPP_DISCREET_SIGNATURE) &&
          waMsg.includes(docRec.number) &&
          waMsg.includes(`${formatKzNumber(docRec.grandTotal)} Kz`),
        `Mensagem WhatsApp de ${dt} deve incluir número, valor em Kz e assinatura ${WHATSAPP_DISCREET_SIGNATURE}`
      );
    }

    // 3. Cobrança & Aviso de Vencimento
    const overdueInv: InvoiceRecord = {
      ...baseInvoice,
      id: 'inv_wa_due',
      number: 'FR S12026/000045',
      issuedAtIso: '2026-07-01T10:00:00.000Z',
      paymentMethod: 'Crédito',
      amountReceived: 5000,
      amountDue: 23500,
    };
    const collectionMsg = buildCollectionReminderWhatsAppMessage(
      {
        customer: {
          name: 'Kwanza Comércio, Lda',
          nif: '5001122334',
          phone: '923000111',
          paymentTerms: '15_DIAS',
        },
        openInvoices: [overdueInv],
        referenceNowIso: '2026-08-10T10:00:00.000Z',
      },
      companyProf
    );
    assert(
      collectionMsg.includes('Aviso de Vencimento') &&
        collectionMsg.includes('23.500,00 Kz') &&
        collectionMsg.includes(WHATSAPP_DISCREET_SIGNATURE) &&
        collectionMsg.includes('IBAN'),
      'Cobrança deve destacar vencimento, total em dívida, IBAN e assinatura SILA-Billing'
    );

    // 4. Comprovativo de Pagamento (PDF + Mensagem)
    const proofPayload = {
      receiptNumber: 'CMP-884411',
      issuedAtIso: '2026-08-10T15:00:00.000Z',
      customerName: 'Kwanza Comércio, Lda',
      customerNif: '5001122334',
      customerPhone: '923000111',
      paymentMethod: 'Transferência' as const,
      reference: 'TRF-2026-99',
      paidAmount: 23500,
      remainingDebtAfter: 0,
      operator: '001',
      cashier: '01',
      settledInvoices: [
        {
          invoiceNumber: overdueInv.number,
          invoiceTotal: overdueInv.grandTotal,
          appliedAmount: 23500,
          remainingDue: 0,
        },
      ],
    };
    const proofPdfText = latin1Decoder.decode(generatePaymentReceiptPdfBytes(proofPayload, companyProf));
    const proofMsg = buildPaymentReceiptWhatsAppMessage(proofPayload, companyProf);
    assert(
      proofPdfText.startsWith('%PDF-1.4') &&
        proofPdfText.includes('COMPROVATIVO DE PAGAMENTO') &&
        proofPdfText.includes('CMP-884411') &&
        proofPdfText.includes(SILA_PDF_SIGNATURE),
      'PDF do comprovativo de pagamento deve ser válido e incluir número CMP e assinatura'
    );
    assert(
      proofMsg.includes('CMP-884411') &&
        proofMsg.includes('23.500,00 Kz') &&
        proofMsg.includes('Liquidado na totalidade') &&
        proofMsg.includes(WHATSAPP_DISCREET_SIGNATURE),
      'Mensagem do comprovativo deve confirmar quitação total e assinatura'
    );

    // 5. Catálogo Comercial & Orçamento (garantindo zero exposição do preço de custo)
    const catalogProducts: Product[] = [
      {
        id: 'cat_p1',
        code: 'ART-01',
        name: 'Impressora Térmica 80mm',
        category: 'Hardware',
        unit: 'un',
        price: 85000,
        costPrice: 41234, // nunca deve aparecer no catálogo do cliente
        ivaRate: 14,
        exemptionReason: '',
        active: true,
        createdAtIso: '2026-01-01T00:00:00.000Z',
        updatedAtIso: '2026-01-01T00:00:00.000Z',
      },
    ];
    const catalogPdfText = latin1Decoder.decode(
      generateCatalogOrQuotePdfBytes(
        {
          mode: 'CATALOG',
          referenceCode: 'CAT-20260810',
          issuedAtIso: '2026-08-10T12:00:00.000Z',
          products: catalogProducts,
        },
        companyProf
      )
    );
    assert(
      catalogPdfText.startsWith('%PDF-1.4') &&
        catalogPdfText.includes('Impressora T') &&
        catalogPdfText.includes('85.000,00') &&
        !catalogPdfText.includes('41.234') &&
        !catalogPdfText.includes('41234') &&
        catalogPdfText.includes(SILA_PDF_SIGNATURE),
      'Catálogo comercial PDF nunca pode expor preço de custo interno'
    );
    const quotePdfText = latin1Decoder.decode(
      generateCatalogOrQuotePdfBytes(
        {
          mode: 'QUOTE',
          referenceCode: 'ORC-20260810-101',
          issuedAtIso: '2026-08-10T12:00:00.000Z',
          cartItems: [
            {
              productId: 'cat_p1',
              code: 'ART-01',
              description: 'Impressora Térmica 80mm',
              unit: 'un',
              qty: 2,
              unitPrice: 85000,
              discountPct: 0,
              ivaRate: 14,
            },
          ],
          validityDays: 15,
        },
        companyProf
      )
    );
    const quoteMsg = buildCatalogOrQuoteWhatsAppMessage(
      {
        mode: 'QUOTE',
        referenceCode: 'ORC-20260810-101',
        customerName: 'Kwanza Comércio, Lda',
        cartItems: [
          {
            productId: 'cat_p1',
            code: 'ART-01',
            description: 'Impressora Térmica 80mm',
            unit: 'un',
            qty: 2,
            unitPrice: 85000,
            discountPct: 0,
            ivaRate: 14,
          },
        ],
        validityDays: 15,
      },
      companyProf
    );
    assert(
      quotePdfText.includes('ORC-20260810-101') &&
        quoteMsg.includes('ORC-20260810-101') &&
        quoteMsg.includes(WHATSAPP_DISCREET_SIGNATURE),
      'Orçamento PDF e mensagem WhatsApp devem estar consistentes e com assinatura discreta'
    );

    // 6. Resumo Diário ao Proprietário
    const dailySummaryPayload = {
      dateIso: '2026-08-10',
      generatedAtIso: '2026-08-10T19:00:00.000Z',
      totalSalesGross: 120000,
      validDocCount: 4,
      cancelledCount: 0,
      averageTicket: 30000,
      cashTotal: 70000,
      multicaixaTotal: 35000,
      transferTotal: 15000,
      creditTotal: 0,
      debtCollectionsTotal: 23500,
      openReceivablesTotal: 45000,
      activeCashSessionSummary: {
        cashier: '01',
        operator: '001',
        status: 'open' as const,
        openingFloat: 10000,
        expectedCash: 103500,
        countedCash: null,
        differenceAmount: null,
      },
      topProducts: [{ name: 'Impressora Térmica 80mm', qty: 1, revenue: 85000 }],
    };
    const dailyPdfText = latin1Decoder.decode(
      generateDailySummaryPdfBytes(dailySummaryPayload, companyProf)
    );
    const dailyMsg = buildDailyOwnerSummaryWhatsAppMessage(dailySummaryPayload, companyProf);
    assert(
      dailyPdfText.includes('RESUMO DI') &&
        dailyPdfText.includes('120.000,00 Kz') &&
        dailyPdfText.includes(SILA_PDF_SIGNATURE) &&
        dailyMsg.includes('120.000,00 Kz') &&
        dailyMsg.includes(WHATSAPP_DISCREET_SIGNATURE),
      'Resumo diário PDF e WhatsApp ao proprietário devem incluir vendas, caixa e assinatura discreta'
    );

    // 7. Modal de Partilha WhatsApp + UI Mobile
    const modalHtml = renderWhatsAppShareModal({
      kind: 'DOCUMENT',
      title: 'Enviar FR S12026/000099 no WhatsApp',
      subtitle: 'Kwanza Comércio, Lda · 28.500,00 Kz',
      recipientLabel: 'Kwanza Comércio, Lda',
      phoneInput: '923000111',
      messageText: 'Teste\n' + WHATSAPP_DISCREET_SIGNATURE,
      pdfFileName: 'FR_S12026_000099.pdf',
      pdfBytes: new Uint8Array([1, 2, 3, 4]),
      pdfDownloaded: false,
      copiedFeedback: false,
      shareError: null,
      canNativeShareFiles: false,
    });
    assert(
      modalHtml.includes('id="whatsapp-open-link"') &&
        modalHtml.includes('href="https://wa.me/244923000111?text=') &&
        modalHtml.includes('data-action="whatsapp-download-pdf"') &&
        modalHtml.includes('sem instala'),
      'Modal WhatsApp deve apresentar download de PDF, link wa.me seguro e aviso de consulta sem instalação'
    );

    const mobileHomeHtml = renderMobileOperationalView({
      activeCompany: {
        id: 'comp_jaimona',
        normalizedNif: '5003069940',
        profile: companyProf,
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
        ownerEmail: 'jaimona@ao.com',
        createdAtIso: new Date().toISOString(),
        updatedAtIso: new Date().toISOString(),
      },
      settings: {
        companyId: 'comp_jaimona',
        company: companyProf,
        defaultDocType: 'FR',
        defaultFormat: 'POS',
        defaultCashier: '01',
        defaultOperator: '001',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        maxCashierDiscountPct: 5,
        inactivityLockMinutes: 10,
        updatedAtIso: new Date().toISOString(),
      },
      companyMasterDraftProfile: null,
      companyMasterDraftSettings: null,
      companyMasterSection: 'ALL',
      companySeries: [],
      canManageCompanySettings: true,
      companyFormError: null,
      companyFormSavedNotice: false,
      showRequestAgtSeriesForm: false,
      confirmFinalizeSeriesId: null,
      agtSeriesErrorMessage: null,
      agtSeriesSuccessMessage: null,
      showEstablishmentForm: false,
      editingEstablishment: null,
      establishmentError: null,
      showWarehouseForm: false,
      editingWarehouse: null,
      warehouseError: null,
      isOnline: true,
      user: { email: 'jaimona@ao.com' },
      mobileTab: 'HOME',
      mobileCheckoutStep: 'CART',
      cart: [],
      products: catalogProducts,
      customers: [],
      invoices: [overdueInv],
      selectedCustomerId: '999999999',
      docType: 'FR',
      paymentMethod: 'Dinheiro',
      amountReceivedInput: '',
      mobileSearchQuery: '',
      mobileProductSearchInput: '',
      lastEmittedInvoice: baseInvoice,
      showQuickProductModal: false,
      showQuickCustomerModal: false,
      showQuickCompanyModal: false,
      showCustomerPickerModal: false,
      editingMobileProduct: null,
      editingCustomer: null,
      editingCustomerCreditLimitInput: '',
      showCustomerAdvancedFields: false,
      mobileCustomerModalMode: 'QUICK',
      canEditExistingCustomers: true,
      quickCustomerDraft: {
        name: '',
        nif: '',
        phone: '',
        address: '',
        locality: 'Luanda',
        customerType: 'PARTICULAR',
      },
      quickProductError: null,
      quickCustomerError: null,
      operator: '001',
      unlockedOperatorName: 'Proprietário',
      unlockedRoleLabel: 'Proprietário',
      canSellPos: true,
      canViewProducts: true,
      canManageProducts: true,
      canViewCustomers: true,
      canCreateCustomers: true,
      canViewDocs: true,
      canOperateCash: true,
      canExportSaft: true,
    });
    assert(
      mobileHomeHtml.includes('data-action="whatsapp-daily-summary"'),
      'Ecrã inicial Mobile deve expor botão rápido para envio de resumo diário ao proprietário via WhatsApp'
    );
  });

  await test('5.16 Inteligência Financeira (7 Respostas Imediatas): cálculos exactos, RBAC de margens e renderização Desktop/Mobile sem complicar o POS', () => {
    const refIso = '2026-08-12T16:30:00.000Z';
    const yesterdayIso = '2026-08-11T11:00:00.000Z';
    const olderIso = '2026-07-01T09:00:00.000Z';

    const productsIntel: Product[] = [
      {
        id: 'p_agua',
        code: 'BEB-01',
        name: 'Água Mineral 1.5L',
        category: 'Bebidas',
        unit: 'un',
        costPrice: 200,
        price: 500, // isento 0%
        ivaRate: 0,
        exemptionReason: 'Cesta Básica',
        active: true,
        trackStock: true,
        stockQty: 3,
        minStockQty: 10,
        createdAtIso: olderIso,
        updatedAtIso: olderIso,
      },
      {
        id: 'p_sumo',
        code: 'BEB-02',
        name: 'Sumo Tropical 1L',
        category: 'Bebidas',
        unit: 'un',
        costPrice: 500,
        price: 1140, // 1.000 base + 140 IVA -> margem 50% (500/1000)
        ivaRate: 14,
        exemptionReason: '',
        active: true,
        trackStock: true,
        stockQty: 0,
        minStockQty: 5,
        createdAtIso: olderIso,
        updatedAtIso: olderIso,
      },
      {
        id: 'p_serv',
        code: 'SRV-01',
        name: 'Entrega Express',
        category: 'Serviços',
        unit: 'serv',
        price: 2000, // sem costPrice definido
        ivaRate: 0,
        exemptionReason: 'Isento',
        active: true,
        trackStock: false,
        createdAtIso: olderIso,
        updatedAtIso: olderIso,
      },
    ];

    const customersIntel: Customer[] = [
      {
        id: 'cli_intel_1',
        name: 'Mercearia Central, Lda',
        nif: '5001122334',
        locality: 'Luanda',
        address: 'Rua 1',
        phone: '923111222',
        paymentTerms: '15_DIAS',
        createdAtIso: olderIso,
        updatedAtIso: olderIso,
      },
    ];

    // Venda 1 Hoje: Pago pronto (Dinheiro 1.000 + Multicaixa 1.140 = 2.140)
    const totTodayPaid = calculateInvoiceTotals([
      {
        productId: 'p_agua',
        code: 'BEB-01',
        description: 'Água Mineral 1.5L',
        unit: 'un',
        qty: 2,
        unitPrice: 500,
        discountPct: 0,
        ivaRate: 0,
      },
      {
        productId: 'p_sumo',
        code: 'BEB-02',
        description: 'Sumo Tropical 1L',
        unit: 'un',
        qty: 1,
        unitPrice: 1140,
        discountPct: 0,
        ivaRate: 14,
      },
    ]);

    // Venda 2 Hoje: Fatura a crédito (2.000 Kz, recebeu entrada 500 Dinheiro, falta 1.500)
    const totTodayCredit = calculateInvoiceTotals([
      {
        productId: 'p_serv',
        code: 'SRV-01',
        description: 'Entrega Express',
        unit: 'serv',
        qty: 1,
        unitPrice: 2000,
        discountPct: 0,
        ivaRate: 0,
      },
    ]);

    // Venda Antiga em Dívida Vencida (cliente 15 dias, emitida há > 40 dias -> 10.000 em dívida)
    const totOldDebt = calculateInvoiceTotals([
      {
        productId: 'p_agua',
        code: 'BEB-01',
        description: 'Água Mineral 1.5L',
        unit: 'un',
        qty: 20,
        unitPrice: 500,
        discountPct: 0,
        ivaRate: 0,
      },
    ]);

    const invoicesIntel: InvoiceRecord[] = [
      {
        id: 'inv_i_1',
        number: 'FR S12026/000101',
        docType: 'FR',
        issuedAtIso: '2026-08-12T10:00:00.000Z',
        createdAtIso: '2026-08-12T10:00:00.000Z',
        updatedAtIso: '2026-08-12T10:00:00.000Z',
        cashier: '01',
        operator: '001',
        sessionId: 'sess_open_today',
        paymentMethod: 'Combinado',
        paymentSplits: [
          { method: 'Dinheiro', amount: 1000 },
          { method: 'Multicaixa', amount: 1140 },
        ],
        customerId: '999999999',
        customerName: 'Consumidor Final',
        customerNif: '999999999',
        customerLocality: 'Luanda',
        merchandiseTotal: totTodayPaid.merchandiseTotal,
        discountTotal: 0,
        taxBase14: totTodayPaid.taxBase14,
        taxAmount14: totTodayPaid.taxAmount14,
        taxBase0: totTodayPaid.taxBase0,
        taxAmount0: 0,
        taxTotal: totTodayPaid.taxTotal,
        grandTotal: totTodayPaid.grandTotal,
        amountInWords: totTodayPaid.amountInWords,
        amountReceived: 2140,
        initialAmountReceived: 2140,
        changeAmount: 0,
        initialChangeAmount: 0,
        notes: '',
        status: 'issued',
        lines: totTodayPaid.lines,
      },
      {
        id: 'inv_i_2',
        number: 'FR S12026/000102',
        docType: 'FR',
        issuedAtIso: '2026-08-12T12:00:00.000Z',
        createdAtIso: '2026-08-12T12:00:00.000Z',
        updatedAtIso: '2026-08-12T12:00:00.000Z',
        cashier: '01',
        operator: '001',
        sessionId: 'sess_open_today',
        paymentMethod: 'Crédito',
        customerId: 'cli_intel_1',
        customerName: 'Mercearia Central, Lda',
        customerNif: '5001122334',
        customerLocality: 'Luanda',
        merchandiseTotal: totTodayCredit.merchandiseTotal,
        discountTotal: 0,
        taxBase14: 0,
        taxAmount14: 0,
        taxBase0: totTodayCredit.taxBase0,
        taxAmount0: 0,
        taxTotal: 0,
        grandTotal: totTodayCredit.grandTotal,
        amountInWords: totTodayCredit.amountInWords,
        amountReceived: 500,
        initialAmountReceived: 500,
        changeAmount: 0,
        initialChangeAmount: 0,
        amountDue: 1500,
        notes: '',
        status: 'issued',
        lines: totTodayCredit.lines,
      },
      {
        id: 'inv_i_yday',
        number: 'FR S12026/000100',
        docType: 'FR',
        issuedAtIso: yesterdayIso,
        createdAtIso: yesterdayIso,
        updatedAtIso: yesterdayIso,
        cashier: '01',
        operator: '001',
        paymentMethod: 'Dinheiro',
        customerId: '999999999',
        customerName: 'Consumidor Final',
        customerNif: '999999999',
        customerLocality: 'Luanda',
        merchandiseTotal: 2070,
        discountTotal: 0,
        taxBase14: 0,
        taxAmount14: 0,
        taxBase0: 2070,
        taxAmount0: 0,
        taxTotal: 0,
        grandTotal: 2070,
        amountInWords: '',
        amountReceived: 2070,
        changeAmount: 0,
        notes: '',
        status: 'issued',
        lines: [],
      },
      {
        id: 'inv_i_old_due',
        number: 'FR S12026/000050',
        docType: 'FR',
        issuedAtIso: olderIso,
        createdAtIso: olderIso,
        updatedAtIso: olderIso,
        cashier: '01',
        operator: '001',
        paymentMethod: 'Crédito',
        customerId: 'cli_intel_1',
        customerName: 'Mercearia Central, Lda',
        customerNif: '5001122334',
        customerLocality: 'Luanda',
        merchandiseTotal: totOldDebt.merchandiseTotal,
        discountTotal: 0,
        taxBase14: 0,
        taxAmount14: 0,
        taxBase0: totOldDebt.taxBase0,
        taxAmount0: 0,
        taxTotal: 0,
        grandTotal: totOldDebt.grandTotal,
        amountInWords: totOldDebt.amountInWords,
        amountReceived: 0,
        initialAmountReceived: 0,
        changeAmount: 0,
        amountDue: 10000,
        notes: '',
        status: 'issued',
        lines: totOldDebt.lines,
      },
    ];

    const sessionsIntel: CashSession[] = [
      {
        id: 'sess_closed_prev',
        companyId: JAIMONA_COMPANY_ID,
        cashier: '01',
        operator: '001',
        status: 'closed',
        openingFloat: 5000,
        openedAtIso: yesterdayIso,
        closedAtIso: '2026-08-11T20:00:00.000Z',
        countedCash: 6570, // esperado 5000 + venda de ontem 2070 = 7070 -> diferença -500
        createdAtIso: yesterdayIso,
        updatedAtIso: '2026-08-11T20:00:00.000Z',
      },
      {
        id: 'sess_open_today',
        companyId: JAIMONA_COMPANY_ID,
        cashier: '01',
        operator: '001',
        status: 'open',
        openingFloat: 10000,
        openedAtIso: '2026-08-12T08:00:00.000Z',
        createdAtIso: '2026-08-12T08:00:00.000Z',
        updatedAtIso: '2026-08-12T08:00:00.000Z',
      },
    ];

    const movementsIntel: CashMovement[] = [
      {
        id: 'mov_liq_today',
        companyId: JAIMONA_COMPANY_ID,
        sessionId: 'sess_open_today',
        cashier: '01',
        operator: '001',
        type: 'LIQUIDACAO_DIVIDA',
        amount: 3000,
        paymentMethod: 'Transferência',
        reason: 'Liquidação parcial cliente',
        createdAtIso: '2026-08-12T14:00:00.000Z',
      },
    ];

    // (a) Perfil Proprietário / Gestão Completa
    const ownerSnap = buildFinancialIntelligenceSnapshot({
      invoices: invoicesIntel,
      products: productsIntel,
      customers: customersIntel,
      cashSessions: sessionsIntel,
      cashMovements: movementsIntel,
      permissions: {
        canViewMargins: true,
        canViewCashVariance: true,
        canViewReceivables: true,
        canViewStockAlerts: true,
      },
      referenceNowIso: refIso,
    });

    // 1. Quanto vendi hoje? 2.140 + 2.000 = 4.140 Kz (ontem 2.070 -> +100%)
    assert(
      ownerSnap.soldToday.grossTotal === 4140 &&
        ownerSnap.soldToday.docCount === 2 &&
        ownerSnap.soldToday.vsYesterdayPct === 100,
      `1. Vendas hoje esperadas 4.140 Kz (+100%), obtido ${ownerSnap.soldToday.grossTotal} (${ownerSnap.soldToday.vsYesterdayPct}%)`
    );

    // 2. Quanto recebi efectivamente? Vendas (1000 Din + 1140 MCX + 500 Din entrada) + 3000 Trf liquidação = 5.640 Kz
    assert(
      ownerSnap.collectedToday.totalReceived === 5640 &&
        ownerSnap.collectedToday.byMethod.Dinheiro === 1500 &&
        ownerSnap.collectedToday.byMethod.Multicaixa === 1140 &&
        ownerSnap.collectedToday.byMethod.Transferência === 3000 &&
        ownerSnap.collectedToday.creditLeftUnpaidToday === 1500,
      `2. Recebido efectivo esperado 5.640 Kz (Din 1500, MCX 1140, Trf 3000, Créd 1500), obtido ${ownerSnap.collectedToday.totalReceived}`
    );

    // 3. Quanto tenho por receber? 1.500 (hoje, dentro prazo) + 10.000 (antiga, vencida >15d) = 11.500 Kz (10.000 vencido)
    assert(
      ownerSnap.receivables.totalDue === 11500 &&
        ownerSnap.receivables.overdueTotal === 10000 &&
        ownerSnap.receivables.invoiceCount === 2 &&
        ownerSnap.receivables.customerCount === 1,
      `3. Por receber esperado 11.500 Kz (10.000 vencido), obtido ${ownerSnap.receivables.totalDue}`
    );

    // 4. Produtos mais vendidos hoje: Água Mineral 1.5L (2 un) em #1
    assert(
      ownerSnap.topProducts.today[0]?.productId === 'p_agua' &&
        ownerSnap.topProducts.today[0]?.qty === 2,
      '4. Produto mais vendido hoje deve ser Água Mineral 1.5L (2 un)'
    );

    // 5. Stock a acabar: Sumo Tropical (0, esgotado) primeiro, depois Água Mineral (3/10)
    assert(
      ownerSnap.lowStock.outOfStockCount === 1 &&
        ownerSnap.lowStock.lowStockCount === 1 &&
        ownerSnap.lowStock.urgentItems[0]?.id === 'p_sumo' &&
        ownerSnap.lowStock.urgentItems[1]?.id === 'p_agua',
      '5. Alertas de stock devem priorizar artigo esgotado (Sumo) seguido de stock mínimo (Água)'
    );

    // 6. Margem estimada hoje: linhas com custo = Água (net 1000 - custo 400 = 600) + Sumo (net 1000 - custo 500 = 500) => lucro 1100 / 2000 = 55%, cobertura 50% (2000/4000 pois Serviço 2000 não tem custo)
    assert(
      !ownerSnap.estimatedMargin.restricted &&
        ownerSnap.estimatedMargin.today?.estimatedProfitKz === 1100 &&
        ownerSnap.estimatedMargin.today?.estimatedMarginPct === 55 &&
        ownerSnap.estimatedMargin.today?.costCoveragePct === 50,
      `6. Margem estimada esperada 55% (1.100 Kz) com cobertura 50%, obtida ${ownerSnap.estimatedMargin.today?.estimatedMarginPct}%`
    );

    // 7. Diferença de caixa: sessão aberta actual esperado 10.000 + 1.500 = 11.500 (por contar), último fecho diferença -500 (Falta)
    assert(
      ownerSnap.cashDifference.primary?.varianceStatus === 'UNCOUNTED_OPEN' &&
        ownerSnap.cashDifference.primary?.expectedCash === 11500 &&
        ownerSnap.cashDifference.latestClosed?.varianceStatus === 'SHORTAGE' &&
        ownerSnap.cashDifference.latestClosed?.differenceAmount === -500,
      `7. Caixa aberto deve esperar 11.500 Kz e último fecho registar falta de -500 Kz`
    );

    // (b) RBAC: Operador sem acesso a custos/margens nunca recebe margem calculada nem vê lucro na UI
    const cashierSnap = buildFinancialIntelligenceSnapshot({
      invoices: invoicesIntel,
      products: productsIntel,
      customers: customersIntel,
      cashSessions: sessionsIntel,
      cashMovements: movementsIntel,
      permissions: {
        canViewMargins: false,
        canViewCashVariance: true,
        canViewReceivables: false,
        canViewStockAlerts: true,
        activeCashierFilter: '01',
      },
      referenceNowIso: refIso,
    });
    assert(
      cashierSnap.estimatedMargin.restricted &&
        cashierSnap.estimatedMargin.today === null &&
        cashierSnap.estimatedMargin.last30Days === null &&
        cashierSnap.receivables.restricted &&
        cashierSnap.receivables.totalDue === 0,
      'RBAC deve bloquear margens e carteira de cobrança para perfis sem autorização'
    );

    const ownerModalHtml = renderFinancialIntelligenceModal(ownerSnap, {
      companyName: 'Jaimona Teste',
      canAccessCash: true,
      canAccessProducts: true,
      canAccessFinance: true,
      canAccessHistory: true,
      canShareDailyWhatsApp: true,
    });
    assert(
      ownerModalHtml.includes('1. Quanto vendi hoje?') &&
        ownerModalHtml.includes('2. Quanto recebi efectivamente?') &&
        ownerModalHtml.includes('3. Quanto tenho por receber?') &&
        ownerModalHtml.includes('4. Produtos mais vendidos') &&
        ownerModalHtml.includes('5. Quais estão a acabar?') &&
        ownerModalHtml.includes('6. Qual é a minha margem estimada?') &&
        ownerModalHtml.includes('7. Esperado vs. Contado (Caixa)') &&
        ownerModalHtml.includes('4.140,00 Kz') &&
        ownerModalHtml.includes('5.640,00 Kz') &&
        ownerModalHtml.includes('11.500,00 Kz') &&
        ownerModalHtml.includes('55,00%'),
      'Modal Pulso Financeiro deve apresentar as 7 perguntas com os valores reais formatados'
    );

    const pulseOrderIndexes = [
      ownerModalHtml.indexOf('1. Quanto vendi hoje?'),
      ownerModalHtml.indexOf('2. Quanto recebi efectivamente?'),
      ownerModalHtml.indexOf('3. Quanto tenho por receber?'),
      ownerModalHtml.indexOf('4. Produtos mais vendidos'),
      ownerModalHtml.indexOf('5. Quais estão a acabar?'),
      ownerModalHtml.indexOf('6. Qual é a minha margem estimada?'),
      ownerModalHtml.indexOf('7. Esperado vs. Contado (Caixa)'),
    ];
    assert(
      pulseOrderIndexes.every((idx, i) => idx >= 0 && (i === 0 || idx > pulseOrderIndexes[i - 1]!)),
      'Pulso Financeiro Desktop deve manter ordem sequencial estrita 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7'
    );

    const mobilePulseHtml = renderMobileFinancialIntelligenceSection(ownerSnap, {
      canAccessProducts: true,
      canShareDailyWhatsApp: true,
    });
    const mobileOrderIndexes = [
      mobilePulseHtml.indexOf('1. Quanto vendi hoje?'),
      mobilePulseHtml.indexOf('2. Recebi efectivamente'),
      mobilePulseHtml.indexOf('3. Quanto tenho por receber?'),
      mobilePulseHtml.indexOf('4. Produtos mais vendidos'),
      mobilePulseHtml.indexOf('5. Quais estão a acabar?'),
      mobilePulseHtml.indexOf('6. Margem estimada'),
      mobilePulseHtml.indexOf('7. Esperado vs. Contado (Caixa)'),
    ];
    assert(
      mobileOrderIndexes.every((idx, i) => idx >= 0 && (i === 0 || idx > mobileOrderIndexes[i - 1]!)) &&
        !mobilePulseHtml.includes('Resumo WA') &&
        !mobilePulseHtml.includes('MCX'),
      'Pulso Financeiro Mobile deve seguir ordem 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 sem abreviaturas opacas'
    );

    const cashierGridHtml = renderFinancialIntelligenceGrid(cashierSnap, {
      companyName: 'Jaimona Teste',
      canAccessCash: true,
      canAccessProducts: true,
      canAccessFinance: false,
      canAccessHistory: true,
      canShareDailyWhatsApp: false,
    });
    assert(
      cashierGridHtml.includes('Protegido por perfil') &&
        !cashierGridHtml.includes('55,00%') &&
        !cashierGridHtml.includes('1.100,00 Kz'),
      'Grelha UI para operador de caixa nunca pode expor percentagem ou lucro de margem'
    );
  });

  await test('5.17 Entrada no Mercado < 10 min: Excel (.xlsx)/CSV de 5.000 produtos e 500 clientes, pré-visualização, validação e desfazer pré-confirmação', async () => {
    const companyId = 'comp_fast_10m';
    const encoder = new TextEncoder();

    // 1. Geração & leitura offline de modelos .xlsx e .csv (com BOM UTF-8 e separador ';')
    const prodXlsx = buildSampleProductsXlsx('GERAL');
    const parsedProdXlsx = await parseSpreadsheetFileBytes({
      fileName: 'modelo-produtos.xlsx',
      bytes: prodXlsx,
    });
    assert(
      parsedProdXlsx.format === 'XLSX' && parsedProdXlsx.rows.length === 4,
      'Modelo .xlsx de produtos deve ser gerado e lido offline com 4 artigos de exemplo'
    );

    const prodCsv = buildSampleProductsCsv('EXCLUSAO');
    const parsedProdCsv = await parseSpreadsheetFileBytes({
      fileName: 'modelo-produtos.csv',
      bytes: encoder.encode(prodCsv),
    });
    assert(
      parsedProdCsv.format === 'CSV' && parsedProdCsv.rows.length === 4,
      'Modelo .csv de produtos deve ser gerado e lido offline'
    );

    const custXlsx = buildSampleCustomersXlsx();
    const parsedCustXlsx = await parseSpreadsheetFileBytes({
      fileName: 'modelo-clientes.xlsx',
      bytes: custXlsx,
    });
    assert(
      parsedCustXlsx.format === 'XLSX' && parsedCustXlsx.rows.length === 2,
      'Modelo .xlsx de clientes deve ser gerado e lido offline com 2 linhas de exemplo'
    );

    // 2. Stress test: 5.000 produtos + erros + duplicados + formato decimal angolano (12.500,50)
    const rows5k: Array<Array<string | number>> = [
      ['codigo', 'nome', 'preco', 'custo', 'iva', 'categoria', 'unidade', 'tipo', 'controlar_stock', 'stock', 'stock_minimo'],
    ];
    for (let i = 1; i <= 5000; i += 1) {
      if (i === 2) {
        // Linha com preço inválido (erro esperado)
        rows5k.push(['ART0002', 'Artigo Preço Inválido', '-50', '100', '14', 'Geral', 'un', 'P', 'SIM', '10', '2']);
      } else if (i === 3) {
        // Linha com código duplicado no ficheiro (erro esperado)
        rows5k.push(['ART0001', 'Artigo Código Duplicado', '1.500,00', '900,00', '14', 'Geral', 'un', 'P', 'SIM', '5', '1']);
      } else if (i === 4) {
        // Linha com taxa IVA inválida (erro esperado)
        rows5k.push(['ART0004', 'Artigo IVA Inválido', '2000', '1200', '23', 'Geral', 'un', 'P', 'SIM', '5', '1']);
      } else if (i === 5) {
        // Linha com formato monetário angolano
        rows5k.push(['ART0005', 'Óleo Especial 5L', '12.500,50 Kz', '9.100,25 Kz', '14%', 'Mercearia', 'un', 'P', 'SIM', '30', '5']);
      } else {
        rows5k.push([`ART${String(i).padStart(4, '0')}`, `Produto Lote ${i}`, i * 100, i * 60, 14, 'Mercearia', 'un', 'P', 'SIM', 25, 5]);
      }
    }

    const xlsx5k = buildMinimalXlsxBytes('Catalogo5K', rows5k);
    const parsed5k = await parseSpreadsheetFileBytes({
      fileName: 'catalogo-5000.xlsx',
      bytes: xlsx5k,
    });
    assert(parsed5k.rows.length === 5000, `Esperadas 5.000 linhas no .xlsx, obtidas ${parsed5k.rows.length}`);

    const tStart = Date.now();
    const staged5k = prepareProductImportBatch({
      parsed: parsedProdXlsx.headers.length > 0 ? parsed5k : parsed5k,
      companyId,
      taxRegime: 'GERAL',
      existingProducts: [
        {
          id: 'existing_art10',
          companyId,
          code: 'ART0010',
          name: 'Artigo Existente',
          category: 'Geral',
          unit: 'un',
          price: 999,
          ivaRate: 14,
          exemptionReason: '',
          active: true,
          createdAtIso: new Date().toISOString(),
          updatedAtIso: new Date().toISOString(),
        },
      ],
      duplicateMode: 'SKIP',
    });
    const elapsedMs = Date.now() - tStart;

    assert(elapsedMs < 3000, `Validação de 5.000 linhas deve concluir rapidamente (<3s, levou ${elapsedMs}ms)`);
    assert(
      staged5k.totalRows === 5000 &&
        staged5k.errorCount === 3 &&
        staged5k.duplicateSkipCount === 1 &&
        staged5k.newCount === 4996,
      `Contagem esperada em 5.000 linhas: 4996 novos, 3 erros, 1 duplicado ignorado (obtido: novos=${staged5k.newCount}, erros=${staged5k.errorCount}, dup=${staged5k.duplicateSkipCount})`
    );

    const row5 = staged5k.rows.find((r) => r.rawCode === 'ART0005');
    assert(
      row5?.product?.price === 12500.5 && row5?.product?.costPrice === 9100.25,
      'Formato decimal angolano "12.500,50 Kz" deve ser convertido exactamente para 12500.5'
    );

    // 3. Desfazer/excluir linhas específicas ANTES da confirmação
    staged5k.excludedRowNumbers = [2, 6]; // rowNumber 2 é ART0001 (linha Excel 2), rowNumber 6 é ART0005
    const applied5k = applyStagedProductImportBatch({
      batch: staged5k,
      existingProducts: [],
    });
    assert(
      applied5k.createdCount === 4994 &&
        applied5k.toSave.every((p) => p.code !== 'ART0001' && p.code !== 'ART0005'),
      'Exclusão pré-confirmação deve impedir a gravação dos artigos desmarcados'
    );

    // 4. Importação de 500 clientes com sequência única CLI-XXXX e validação de NIF
    const custCsvLines = [buildSampleCustomersCsv().split(/\r?\n/)[0]!];
    for (let c = 1; c <= 500; c += 1) {
      custCsvLines.push(
        `Cliente Lote ${c};PARTICULAR;;923${String(c).padStart(6, '0')};;Rua ${c};Luanda;Luanda;Ingombota;0;Pronto pagamento`
      );
    }
    // Cliente empresa sem NIF (erro esperado pela validação fiscal)
    custCsvLines.push('Empresa Sem NIF;EMPRESA;;912000111;;;;Luanda;;;');

    const parsedCust500 = await parseSpreadsheetFileBytes({
      fileName: 'clientes-500.csv',
      bytes: encoder.encode(custCsvLines.join('\r\n')),
    });
    const stagedCust = prepareCustomerImportBatch({
      parsed: parsedCust500,
      companyId,
      existingCustomers: [],
      duplicateMode: 'SKIP',
    });
    assert(
      stagedCust.newCount === 500 && stagedCust.errorCount === 1,
      `Importação de clientes deve validar 500 válidos e rejeitar 1 empresa sem NIF (novos=${stagedCust.newCount}, erros=${stagedCust.errorCount})`
    );
    const appliedCust = applyStagedCustomerImportBatch({
      batch: stagedCust,
      existingCustomers: [],
    });
    const uniqueCodes = new Set(appliedCust.toSave.map((c) => c.internalCode));
    assert(
      appliedCust.createdCount === 500 && uniqueCodes.size === 500,
      'Todos os 500 clientes importados devem receber código interno CLI-XXXX único sem colisões'
    );

    // 5. Renderização segura do Assistente < 10 min (Passos 1..5)
    const compRec = {
      id: companyId,
      normalizedNif: '5401122330',
      profile: JAIMONA_COMPANY,
      status: 'active' as const,
      plan: {
        planTier: 'FREE' as const,
        commercialActive: false,
        maxUsers: null,
        maxInvoicesPerMonth: null,
        updatedAtIso: new Date().toISOString(),
      },
      baseSequence: 0,
      allowManagerCancel: false,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };
    const wizardHtml = renderQuickOnboardingModal({
      mode: 'WIZARD',
      step: 'PRODUCTS',
      hasActiveCompany: true,
      activeCompany: compRec,
      settings: {
        companyId,
        company: JAIMONA_COMPANY,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS',
        defaultDocType: 'FR',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: new Date().toISOString(),
      },
      productsCount: 0,
      customersCount: 1,
      openCashSession: null,
      isSignedIn: false,
      isOnline: false,
      showCreateCompanyForm: false,
      isCreatingCompany: false,
      companyFormError: null,
      productBatch: staged5k,
      productDuplicateMode: 'SKIP',
      productDefaultIvaRate: 14,
      productPreviewFilter: 'ALL',
      productPreviewPage: 1,
      productImportError: null,
      productImportNotice: null,
      isCommittingProducts: false,
      lastUndoableProductImport: null,
      customerBatch: null,
      customerDuplicateMode: 'SKIP',
      customerPreviewFilter: 'ALL',
      customerPreviewPage: 1,
      customerImportError: null,
      customerImportNotice: null,
      isCommittingCustomers: false,
      lastUndoableCustomerImport: null,
      cashPrinterError: null,
      cashPrinterNotice: null,
      canCreateCompany: true,
      canManageProducts: true,
      canImportCustomers: true,
      canManageSettings: true,
      canOperateCash: true,
    });
    assert(
      wizardHtml.includes('Entrada Rápida no Mercado (&lt; 10 minutos)') &&
        wizardHtml.includes('Desfazer carregamento') &&
        wizardHtml.includes('Confirmar Importação (4994 artigos)') &&
        !wizardHtml.includes('window.alert'),
      'Assistente < 10 min deve mostrar pré-visualização, contagem exacta pós-exclusão e controlo de desfazer antes da confirmação'
    );
  });

  await test('5.18 Modo Contabilista: carteira autorizada, IVA/retenções, anulados/rectificados, auditoria, ZIP mensal + SAF-T XSD e A4 dossier', () => {
    const compId = 'comp_contab_test';
    const otherCompId = 'comp_contab_unauth';
    const accUid = 'uid_contabilista_01';
    const roles = buildDefaultCompanyRoles(compId);
    const accMember = {
      id: `${compId}_${accUid}`,
      companyId: compId,
      uid: accUid,
      email: 'contabilista@ocpca.ao',
      displayName: 'Dra. Helena Contabilista',
      role: 'accountant' as const,
      roleId: `role_accountant_${compId}`,
      status: 'active' as const,
      allowInvoiceCancel: false,
      active: true,
      createdAtIso: '2026-11-01T08:00:00.000Z',
      updatedAtIso: '2026-11-01T08:00:00.000Z',
    };
    const accPerms = resolveMemberPermissions(accMember, roles);
    assert(
      accPerms.saft_export &&
        hasPermission(accMember, 'saft_export', roles) &&
        hasPermission(accMember, 'reports_financial', roles) &&
        hasPermission(accMember, 'audit_view', roles) &&
        hasPermission(accMember, 'cost_prices_view', roles) &&
        !hasPermission(accMember, 'pos_sell', roles) &&
        !hasPermission(accMember, 'invoice_cancel', roles) &&
        !hasPermission(accMember, 'master_edit', roles) &&
        !hasPermission(accMember, 'users_manage', roles),
      'Perfil Contabilista deve ter leitura contabilística/auditoria/SAF-T e bloqueio estrito de venda, anulação e edição de utilizadores'
    );

    const compA = {
      id: compId,
      normalizedNif: '5007778889',
      profile: {
        ...JAIMONA_COMPANY,
        legalName: 'Kwanza Consultores, Lda',
        shortName: 'Kwanza Consultores',
        nif: '5007778889',
        taxRegime: 'GERAL' as const,
        specialTaxTerritory: 'AO-CAB' as const,
        isVatRetentionAgent: true,
        defaultWithholdingTax: 6.5,
        accountantName: 'Dra. Helena Contabilista',
        accountantOcpcaNumber: 'OCPCA-4419',
      },
      status: 'active' as const,
      plan: {
        planTier: 'PROFISSIONAL' as const,
        commercialActive: true,
        maxUsers: null,
        maxInvoicesPerMonth: null,
        updatedAtIso: '2026-11-01T08:00:00.000Z',
      },
      baseSequence: 0,
      allowManagerCancel: false,
      ownerUid: 'uid_owner_other',
      ownerEmail: 'socio@kwanza.ao',
      createdAtIso: '2026-11-01T08:00:00.000Z',
      updatedAtIso: '2026-11-01T08:00:00.000Z',
    };
    const compUnauth = {
      ...compA,
      id: otherCompId,
      normalizedNif: '5009990001',
      profile: { ...compA.profile, legalName: 'Empresa Não Autorizada', nif: '5009990001' },
      ownerUid: 'uid_someone_else',
      ownerEmail: 'outro@empresa.ao',
    };

    const viewer = { uid: accUid, email: 'contabilista@ocpca.ao' };
    assert(
      canViewerAccessTenant(compA, [accMember], viewer, false) &&
        !canViewerAccessTenant(compUnauth, [accMember], viewer, false),
      'Carteira multiempresa do contabilista deve mostrar apenas empresas onde possui vínculo autorizado'
    );

    const prodService: Product = {
      id: 'p_srv',
      companyId: compId,
      code: 'SRV01',
      name: 'Consultoria Fiscal Mensal',
      productType: 'S',
      category: 'Serviços',
      unit: 'serv',
      costPrice: 20000,
      price: 100000,
      ivaRate: 14,
      exemptionReason: '',
      active: true,
      priceHistory: [
        {
          changedAtIso: '2026-11-04T09:15:00.000Z',
          previousPrice: 90000,
          newPrice: 100000,
          previousCost: 18000,
          newCost: 20000,
          changedBy: 'Gerente',
        },
      ],
      createdAtIso: '2026-11-01T08:00:00.000Z',
      updatedAtIso: '2026-11-04T09:15:00.000Z',
    };
    const prodRed: Product = {
      id: 'p_red',
      companyId: compId,
      code: 'RED01',
      name: 'Produto Taxa Reduzida 5%',
      productType: 'P',
      category: 'Mercearia',
      unit: 'un',
      price: 10000,
      ivaRate: 5,
      exemptionReason: '',
      active: true,
      createdAtIso: '2026-11-01T08:00:00.000Z',
      updatedAtIso: '2026-11-01T08:00:00.000Z',
    };
    const prodInt: Product = {
      id: 'p_int',
      companyId: compId,
      code: 'INT01',
      name: 'Produto Cabinda 1%',
      productType: 'P',
      category: 'Mercearia',
      unit: 'un',
      price: 10000,
      ivaRate: 1,
      exemptionReason: '',
      active: true,
      createdAtIso: '2026-11-01T08:00:00.000Z',
      updatedAtIso: '2026-11-01T08:00:00.000Z',
    };
    const prodExempt: Product = {
      id: 'p_ise',
      companyId: compId,
      code: 'ISE01',
      name: 'Bem Isento M10',
      productType: 'P',
      category: 'Mercearia',
      unit: 'un',
      price: 5000,
      ivaRate: 0,
      exemptionCode: 'M10',
      exemptionReason: 'Isento Art. 12 CIVA',
      active: true,
      createdAtIso: '2026-11-01T08:00:00.000Z',
      updatedAtIso: '2026-11-01T08:00:00.000Z',
    };

    const customer: Customer = {
      id: 'cust_acc_1',
      companyId: compId,
      internalCode: 'CLI-0001',
      customerType: 'EMPRESA',
      name: 'Banco Atlântico Cliente, SA',
      nif: '5001122334',
      countryCode: 'AO',
      locality: 'Luanda',
      address: 'Av. 4 de Fevereiro',
      phone: '923000111',
      changeHistory: [
        {
          changedAtIso: '2026-11-05T11:00:00.000Z',
          changedBy: 'Admin',
          summary: 'Limite de crédito actualizado',
        },
      ],
      createdAtIso: '2026-11-01T08:00:00.000Z',
      updatedAtIso: '2026-11-05T11:00:00.000Z',
    };

    const supplier: Supplier = {
      id: 'sup_1',
      companyId: compId,
      name: 'Fornecedor Central, Lda',
      nif: '5004455667',
      phone: '912000222',
      address: 'Viana',
      locality: 'Luanda',
    };

    // Factura principal com serviço (14%), reduzida (5%), Cabinda (1%) e isenta M10 (0%)
    const totSale = calculateInvoiceTotals([
      { productId: prodService.id, code: prodService.code, description: prodService.name, unit: 'serv', qty: 1, unitPrice: 100000, discountPct: 0, ivaRate: 14 },
      { productId: prodRed.id, code: prodRed.code, description: prodRed.name, unit: 'un', qty: 1, unitPrice: 10000, discountPct: 0, ivaRate: 5 },
      { productId: prodInt.id, code: prodInt.code, description: prodInt.name, unit: 'un', qty: 1, unitPrice: 10000, discountPct: 0, ivaRate: 1 },
      { productId: prodExempt.id, code: prodExempt.code, description: prodExempt.name, unit: 'un', qty: 1, unitPrice: 5000, discountPct: 0, ivaRate: 0, exemptionCode: 'M10', exemptionReason: 'Isento' },
    ]);
    const invSale: InvoiceRecord = {
      id: 'inv_acc_1',
      companyId: compId,
      number: 'FR A2026/000001',
      seriesCode: 'A2026',
      docType: 'FR',
      issuedAtIso: '2026-11-10T10:00:00.000Z',
      createdAtIso: '2026-11-10T10:00:00.000Z',
      updatedAtIso: '2026-11-10T10:00:00.000Z',
      cashier: '01',
      operator: '001',
      paymentMethod: 'Transferência',
      customerId: customer.id,
      customerName: customer.name,
      customerNif: customer.nif,
      customerLocality: customer.locality,
      merchandiseTotal: totSale.merchandiseTotal,
      discountTotal: 0,
      taxBase14: totSale.taxBase14,
      taxAmount14: totSale.taxAmount14,
      taxBaseIntermediate: totSale.taxBaseIntermediate,
      taxAmountIntermediate: totSale.taxAmountIntermediate,
      taxBaseReduced: totSale.taxBaseReduced,
      taxAmountReduced: totSale.taxAmountReduced,
      taxBase0: totSale.taxBase0,
      taxAmount0: 0,
      taxTotal: totSale.taxTotal,
      grandTotal: totSale.grandTotal,
      amountInWords: totSale.amountInWords,
      amountReceived: totSale.grandTotal,
      changeAmount: 0,
      notes: '',
      status: 'issued',
      reprintCount: 2,
      lastReprintedAtIso: '2026-11-11T14:00:00.000Z',
      lastReprintedBy: 'Caixa 01',
      lines: totSale.lines,
    };

    // Nota de Crédito parcial sobre serviço (20.000 Kz)
    const totNc = calculateInvoiceTotals([
      { productId: prodService.id, code: prodService.code, description: prodService.name, unit: 'serv', qty: 1, unitPrice: 20000, discountPct: 0, ivaRate: 14 },
    ]);
    const invNc: InvoiceRecord = {
      id: 'inv_acc_nc',
      companyId: compId,
      number: 'NC A2026/000001',
      seriesCode: 'A2026',
      docType: 'NC',
      issuedAtIso: '2026-11-12T12:00:00.000Z',
      createdAtIso: '2026-11-12T12:00:00.000Z',
      updatedAtIso: '2026-11-12T12:00:00.000Z',
      cashier: '01',
      operator: '001',
      paymentMethod: 'Transferência',
      customerId: customer.id,
      customerName: customer.name,
      customerNif: customer.nif,
      customerLocality: customer.locality,
      merchandiseTotal: totNc.merchandiseTotal,
      discountTotal: 0,
      taxBase14: totNc.taxBase14,
      taxAmount14: totNc.taxAmount14,
      taxBase0: 0,
      taxAmount0: 0,
      taxTotal: totNc.taxTotal,
      grandTotal: totNc.grandTotal,
      amountInWords: totNc.amountInWords,
      amountReceived: 0,
      changeAmount: 0,
      returnOriginInvoiceId: invSale.id,
      returnOriginNumber: invSale.number,
      notes: 'Acerto de honorários',
      status: 'issued',
      lines: totNc.lines,
    };

    // Documento anulado (excluído do IVA) e Proforma (não fiscal)
    const invCancelled: InvoiceRecord = {
      ...invSale,
      id: 'inv_acc_cancel',
      number: 'FR A2026/000002',
      issuedAtIso: '2026-11-13T10:00:00.000Z',
      status: 'cancelled',
      cancelReason: 'Erro de NIF do cliente',
      cancelledBy: 'Gerente',
      cancelledAtIso: '2026-11-13T10:10:00.000Z',
    };
    const invProforma: InvoiceRecord = {
      ...invSale,
      id: 'inv_acc_fp',
      number: 'FP A2026/000001',
      docType: 'FP',
      issuedAtIso: '2026-11-14T10:00:00.000Z',
      status: 'issued',
    };

    const pkg = buildAccountantMonthlyPackage({
      company: compA.profile,
      invoices: [invSale, invNc, invCancelled, invProforma],
      products: [prodService, prodRed, prodInt, prodExempt],
      customers: [customer],
      suppliers: [supplier],
      purchases: [
        {
          id: 'pur_1',
          companyId: compId,
          number: 'CMP-001',
          supplierId: supplier.id,
          supplierName: supplier.name,
          supplierNif: supplier.nif,
          issuedAtIso: '2026-11-08T10:00:00.000Z',
          lines: [{ productId: prodRed.id, code: prodRed.code, name: prodRed.name, unit: 'un', qty: 5, unitCost: 7000, total: 35000 }],
          totalAmount: 35000,
          amountPaid: 20000,
          amountDue: 15000,
          paymentMethod: 'Crédito',
          warehouseId: 'armazem_principal',
          updateStock: true,
          notes: '',
          operator: '001',
          status: 'recorded',
        },
      ],
      cashSessions: [
        {
          id: 'sess_acc_1',
          companyId: compId,
          cashier: '01',
          operator: '001',
          status: 'closed',
          openingFloat: 10000,
          openedAtIso: '2026-11-10T08:00:00.000Z',
          closedAtIso: '2026-11-10T18:00:00.000Z',
          expectedCash: 10000,
          countedCash: 9800,
          differenceAmount: -200,
          invoiceCount: 1,
          createdAtIso: '2026-11-10T08:00:00.000Z',
          updatedAtIso: '2026-11-10T18:00:00.000Z',
        },
      ],
      securityAuditLogs: [
        {
          id: 'aud_1',
          companyId: compId,
          actorUid: 'uid_mgr',
          actorName: 'Gerente',
          actorRole: 'Gestor',
          action: 'INVOICE_CANCEL',
          targetType: 'invoice',
          targetId: invCancelled.number,
          summary: 'Anulação confirmada em Novembro',
          outcome: 'allowed',
          createdAtIso: '2026-11-13T10:10:00.000Z',
        },
      ],
      yearMonth: '2026-11',
      canViewCostPrices: true,
    });

    const expectedNetVat = roundKz(totSale.taxTotal - totNc.taxTotal);
    assert(
      Math.abs(pkg.vatReport.netVatPayable - expectedNetVat) < 0.02 &&
        pkg.vatReport.cancelledInMonthCount === 1 &&
        pkg.vatReport.nonFiscalProformaCount === 1 &&
        pkg.vatReport.exemptionLines.some((e) => e.exemptionCode === 'M10'),
      `Apuramento de IVA mensal deve reconciliar líquido=${expectedNetVat} e desdobrar isenção M10`
    );

    const expectedNetServiceBase = roundKz(totSale.lines[0]!.lineBase - totNc.lines[0]!.lineBase);
    assert(
      Math.abs(pkg.withholdingReport.netServiceBase - expectedNetServiceBase) < 0.02 &&
        pkg.withholdingReport.isVatRetentionAgent &&
        pkg.withholdingReport.estimatedIiTotal > 0 &&
        pkg.withholdingReport.purchasesDueAmount === 15000,
      'Mapa de retenções deve calcular base de serviços líquida, II 6,5% e dívida a fornecedores'
    );

    assert(
      pkg.cancelledRectified.cancelledCount === 1 &&
        pkg.cancelledRectified.creditNotesCount === 1 &&
        pkg.auxiliaryMaps.cashNetDifference === -200,
      'Relatório de anulados/rectificados e diferença de caixa deve reconciliar exacto'
    );

    const trailNoCost = buildAccountantAuditTrail({
      securityAuditLogs: [],
      products: [prodService],
      customers: [customer],
      invoices: [invSale],
      yearMonth: '2026-11',
      periodMode: 'MONTH',
      canViewCostPrices: false,
    });
    assert(
      trailNoCost.some((t) => t.source === 'price_history' && !t.summary.includes('Custo:')) &&
        trailNoCost.some((t) => t.source === 'customer_history') &&
        trailNoCost.some((t) => t.actionCode === 'INVOICE_REPRINT'),
      'Histórico consolidado deve agregar preços (sem custo se restrito), alterações de clientes e reimpressões'
    );

    const zipOut = buildAccountantMonthlyZipPackage({
      pkg,
      invoices: [invSale, invNc, invCancelled, invProforma],
    });
    assert(
      zipOut.filename === 'Contabilidade_5007778889_2026_11.zip' &&
        zipOut.includedFiles.length === 9 &&
        zipOut.bytes.length > 1000 &&
        zipOut.bytes[0] === 0x50 &&
        zipOut.bytes[1] === 0x4b &&
        pkg.xsdReport.valid,
      'Pacote ZIP mensal deve conter os 9 ficheiros esperados e SAF-T (AO) válido no XSD v1.01_01'
    );

    const months = buildAccountantMonthOptions({ invoices: [invSale] });
    const uiHtml = renderAccountantWorkspaceHtml({
      companyId: compId,
      company: compA.profile,
      activeTab: 'VAT_WITHHOLDING',
      yearMonth: '2026-11',
      monthOptions: months,
      pkg,
      auditItems: pkg.auditEntriesInMonth,
      auditCategory: 'ALL',
      auditPeriodMode: 'MONTH',
      auditSearch: '',
      portfolioItems: [
        {
          company: compA,
          viewerRole: 'accountant',
          viewerRoleLabelPt: 'Contabilista',
          memberDisplayName: 'Dra. Helena Contabilista',
          invoiceCount: 4,
          lastInvoiceIso: '2026-11-14T10:00:00.000Z',
        },
      ],
      portfolioSearch: '',
      canViewCostPrices: true,
      canViewMaster: true,
      canManageUsers: false,
      isOnline: false,
      isSignedIn: false,
      noticeMessage: null,
    });
    const dossierHtml = renderAccountantMonthlyDossierHtml(pkg, compA.profile, true);
    assert(
      uiHtml.includes('Kwanza Consultores') &&
        uiHtml.includes('OCPCA-4419') &&
        !uiHtml.includes('undefined') &&
        !uiHtml.includes('NaN') &&
        dossierHtml.includes('Dossier Contabilístico Mensal') &&
        dossierHtml.includes('Emitido por SILA-Billing'),
      'Interface do Modo Contabilista e Dossier A4 devem renderizar limpos sem undefined/NaN'
    );
  });

  // -------------------------------------------------------------------------
  // 11. INTEGRIDADE OFFLINE, ANTI-DUPLICAÇÃO & RESOLUÇÃO DE CONFLITOS DE SYNC
  // -------------------------------------------------------------------------
  await test('5.21 Integridade Offline: IDs únicos por terminal, lock de concorrência e idempotência de checkout', async () => {
    // 1. Unicidade de IDs em geração simultânea no mesmo milissegundo
    const generated = new Set<string>();
    for (let i = 0; i < 60; i++) {
      generated.add(generateUniqueEntityId('inv', 'term_alpha01'));
    }
    assert(generated.size === 60, 'generateUniqueEntityId deve gerar 60 IDs distintos mesmo em rajada');
    const sampleId = [...generated][0]!;
    assert(
      sampleId.startsWith('inv_') && sampleId.includes('lpha01'),
      'ID gerado deve preservar prefixo e sufixo identificador do terminal'
    );

    // 2. Serialização estrita de concorrência via withTerminalExecutionLock
    const timeline: string[] = [];
    await Promise.all([
      withTerminalExecutionLock('lock_test_offline', async () => {
        timeline.push('A_start');
        await new Promise((r) => setTimeout(r, 15));
        timeline.push('A_end');
      }),
      withTerminalExecutionLock('lock_test_offline', async () => {
        timeline.push('B_start');
        timeline.push('B_end');
      }),
    ]);
    assert(
      timeline.join(',') === 'A_start,A_end,B_start,B_end',
      `withTerminalExecutionLock deve serializar execuções concorrentes (obtido: ${timeline.join(',')})`
    );

    // 3. Idempotência por clientOperationId e janela rápida de carrinho idêntico
    const compId = 'emp_idem_1';
    const opId = generateUniqueEntityId('op', 'term_idem');
    const fp = computeCartFingerprint({
      companyId: compId,
      docType: 'FR',
      customerId: 'cli_consumidor',
      paymentMethod: 'Dinheiro',
      globalDiscountPct: 0,
      grandTotal: 11400,
      cart: [
        {
          productId: 'prod_1',
          code: 'P001',
          description: 'Artigo Teste',
          unit: 'un',
          qty: 1,
          unitPrice: 10000,
          discountPct: 0,
          ivaRate: 14,
        },
      ],
    });

    const recentOp: CommittedCheckoutOpRecord = {
      operationId: opId,
      invoiceId: 'inv_recorded_1',
      invoiceNumber: 'FR A2026/000001',
      cartFingerprint: fp,
      grandTotal: 11400,
      committedAtIso: '2026-11-20T10:00:00.000Z',
    };

    const byOpId = checkDuplicateCheckoutSubmission({
      companyId: compId,
      clientOperationId: opId,
      cartFingerprint: fp,
      existingInvoices: [],
      recentCommittedOps: [recentOp],
      nowMs: Date.parse('2026-11-20T10:05:00.000Z'),
    });
    assert(
      byOpId.duplicate && byOpId.existingInvoiceNumber === 'FR A2026/000001',
      'Deve bloquear submissão repetida com mesmo clientOperationId mesmo após minutos'
    );

    const freshOpId = generateUniqueEntityId('op', 'term_idem');
    const byRapidDoubleClick = checkDuplicateCheckoutSubmission({
      companyId: compId,
      clientOperationId: freshOpId,
      cartFingerprint: fp,
      existingInvoices: [],
      recentCommittedOps: [recentOp],
      nowMs: Date.parse('2026-11-20T10:00:02.000Z'), // 2s após -> dentro da janela de 3.5s
      rapidWindowMs: 3500,
    });
    assert(
      byRapidDoubleClick.duplicate && byRapidDoubleClick.existingInvoiceId === 'inv_recorded_1',
      'Deve bloquear duplo-clique rápido de carrinho idêntico dentro da janela de proteção'
    );

    const allowedAfterWindow = checkDuplicateCheckoutSubmission({
      companyId: compId,
      clientOperationId: freshOpId,
      cartFingerprint: fp,
      existingInvoices: [],
      recentCommittedOps: [recentOp],
      nowMs: Date.parse('2026-11-20T10:00:10.000Z'), // 10s após com novo clientOperationId
      rapidWindowMs: 3500,
    });
    assert(
      !allowedAfterWindow.duplicate,
      'Nova venda deliberada com novo clientOperationId após a janela rápida deve ser permitida'
    );
  });

  await test('5.22 Integridade Offline: cache multi-aba SeriesStorage, piso minLastDocumentNumber e reconciliação aditiva de stock', () => {
    // 1. Simular localStorage multi-aba na memória do Node
    const memStore = new Map<string, string>();
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
        setItem: (k: string, v: string) => {
          memStore.set(k, v);
        },
        removeItem: (k: string) => {
          memStore.delete(k);
        },
      },
    };

    try {
      const compId = 'emp_multitab_1';
      seriesStorage.clearMemoryCache();
      const s = solicitarSerie({
        companyId: compId,
        seriesCode: 'OFF1',
        seriesYear: 2026,
        documentType: 'FR',
        firstDocumentNumber: 1,
        environment: 'SIMULACAO',
        operator: '001',
      });
      const r1 = reservarProximoNumeroFiscal(compId, 'FR', 2026, 'OFF1', { environment: 'SIMULACAO' });
      assert(r1.documentNo === 'FR OFF1/000001', 'Primeira reserva deve ser 000001');

      // Simular outra aba atualizando diretamente o localStorage para lastDocumentNumber=4
      const storageKey = `sila_agt_series_${compId}`;
      const rawArr = JSON.parse(memStore.get(storageKey) || '[]');
      rawArr[0].lastDocumentNumber = 4;
      memStore.set(storageKey, JSON.stringify(rawArr));

      const r2 = reservarProximoNumeroFiscal(compId, 'FR', 2026, 'OFF1', { environment: 'SIMULACAO' });
      assert(
        r2.documentNo === 'FR OFF1/000005' && s.id === r2.seriesId,
        `SeriesStorage deve invalidar cache ao detetar alteração externa no localStorage (obtido ${r2.documentNo})`
      );

      // Piso minLastDocumentNumber impede reutilização mesmo se o contador fosse inferior
      const r3 = reservarProximoNumeroFiscal(compId, 'FR', 2026, 'OFF1', {
        environment: 'SIMULACAO',
        minLastDocumentNumber: 9,
      });
      assert(
        r3.documentNo === 'FR OFF1/000010',
        `minLastDocumentNumber=9 deve avançar imediatamente para 000010 (obtido ${r3.documentNo})`
      );
    } finally {
      seriesStorage.clearMemoryCache();
      if (prevWin === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWin;
      }
    }

    // 2. Reconciliação automática de stock concorrente (10 inicial -> Cloud vendeu 2 = 8; Local vendeu 3 = 7 => esperado 5)
    const baseProd: Product = {
      id: 'prod_stk_1',
      companyId: 'emp_stk',
      code: 'REF-01',
      name: 'Água Mineral 1,5L',
      category: 'Bebidas',
      unit: 'un',
      price: 500,
      ivaRate: 14,
      exemptionReason: '',
      active: true,
      trackStock: true,
      stockQty: 10,
      createdAtIso: '2026-11-20T08:00:00.000Z',
      updatedAtIso: '2026-11-20T08:00:00.000Z',
    };
    const cloudProd: Product = { ...baseProd, stockQty: 8 };
    const localProd: Product = { ...baseProd, stockQty: 7, synced: false, syncState: 'pending' };

    const localMovOut3: StockMovement = {
      id: 'sm_loc_3',
      companyId: 'emp_stk',
      productId: baseProd.id,
      productCode: baseProd.code,
      productName: baseProd.name,
      unit: 'un',
      type: 'SAIDA_VENDA',
      direction: 'OUT',
      qty: 3,
      previousStock: 10,
      newStock: 7,
      warehouseId: 'armazem_principal',
      reason: 'Venda POS Local',
      operator: '001',
      synced: false,
      createdAtIso: '2026-11-20T09:05:00.000Z',
    };
    const cloudMovOut2: StockMovement = {
      id: 'sm_cloud_2',
      companyId: 'emp_stk',
      productId: baseProd.id,
      productCode: baseProd.code,
      productName: baseProd.name,
      unit: 'un',
      type: 'SAIDA_VENDA',
      direction: 'OUT',
      qty: 2,
      previousStock: 10,
      newStock: 8,
      warehouseId: 'armazem_principal',
      reason: 'Venda POS Terminal B',
      operator: '002',
      synced: true,
      createdAtIso: '2026-11-20T09:03:00.000Z',
    };

    const autoReconcile = reconcileConcurrentStock({
      localProduct: localProd,
      cloudProduct: cloudProd,
      localPendingMovements: [localMovOut3],
      cloudMovementsForProduct: [cloudMovOut2],
      localExistingMovementsIds: new Set([localMovOut3.id]),
    });
    assert(
      autoReconcile.mode === 'AUTO_RECONCILED' && autoReconcile.reconciledStockQty === 5,
      `Stock concorrente deve reconciliar automaticamente 8 + (-3) = 5 (obtido: ${autoReconcile.mode} / ${autoReconcile.reconciledStockQty})`
    );

    // Contagem física concorrente exige decisão manual
    const manualConflict = reconcileConcurrentStock({
      localProduct: localProd,
      cloudProduct: cloudProd,
      localPendingMovements: [{ ...localMovOut3, type: 'RECONCILIACAO_FISICA' }],
      cloudMovementsForProduct: [cloudMovOut2],
      localExistingMovementsIds: new Set([localMovOut3.id]),
    });
    assert(
      manualConflict.mode === 'CONFLICT_MANUAL_REQUIRED',
      'Contagem física (RECONCILIACAO_FISICA) concorrente deve exigir confirmação manual'
    );
  });

  await test('5.23 Resolução de Conflitos: análise pré-push, reatribuição de numeração colidente e bifurcação SAF-T', () => {
    const compId = 'emp_conf_1';
    const settings: AppSettings = {
      companyId: compId,
      company: {
        ...JAIMONA_COMPANY,
        nif: '5009991112',
        shortName: 'Loja MultiCaixa',
        legalName: 'Loja MultiCaixa, Lda',
      },
      defaultCashier: '01',
      defaultOperator: '001',
      defaultFormat: 'POS',
      defaultDocType: 'FR',
      defaultNotes: '',
      autoPrintOnEmit: false,
      agtEnvironment: 'SIMULACAO',
      synced: true,
      updatedAtIso: '2026-11-21T08:00:00.000Z',
    };

    const tot = calculateInvoiceTotals([
      { productId: 'p1', code: 'P1', description: 'Café Expresso', unit: 'un', qty: 2, unitPrice: 1500, discountPct: 0, ivaRate: 14 },
    ]);

    const cloudInvPrev: InvoiceRecord = {
      id: 'inv_cloud_0001',
      companyId: compId,
      number: 'FR OFF2/000001',
      seriesCode: 'OFF2',
      seriesEnvironment: 'SIMULACAO',
      docType: 'FR',
      issuedAtIso: '2026-11-21T09:00:00.000Z',
      createdAtIso: '2026-11-21T09:00:00.000Z',
      updatedAtIso: '2026-11-21T09:00:00.000Z',
      cashier: '02',
      operator: '002',
      paymentMethod: 'Dinheiro',
      customerId: 'c1',
      customerName: 'Cliente Cloud',
      customerNif: '999999999',
      customerLocality: 'Luanda',
      merchandiseTotal: tot.merchandiseTotal,
      discountTotal: 0,
      taxBase14: tot.taxBase14,
      taxAmount14: tot.taxAmount14,
      taxBase0: 0,
      taxAmount0: 0,
      taxTotal: tot.taxTotal,
      grandTotal: tot.grandTotal,
      amountInWords: tot.amountInWords,
      amountReceived: tot.grandTotal,
      changeAmount: 0,
      previousInvoiceHash: '',
      saftHash4: 'ABCD',
      saftHashFull: 'full_hash_0001',
      notes: '',
      status: 'issued',
      synced: true,
      lines: tot.lines,
    };

    // Dois terminais offline emitiram o #000002 a partir do mesmo hash anterior!
    const cloudInv2: InvoiceRecord = {
      ...cloudInvPrev,
      id: 'inv_cloud_0002',
      number: 'FR OFF2/000002',
      issuedAtIso: '2026-11-21T10:00:00.000Z',
      createdAtIso: '2026-11-21T10:00:00.000Z',
      updatedAtIso: '2026-11-21T10:00:00.000Z',
      previousInvoiceHash: 'full_hash_0001',
      saftHash4: 'EFGH',
      saftHashFull: 'full_hash_0002_cloud',
    };

    const localCollidingInv2: InvoiceRecord = {
      ...cloudInvPrev,
      id: 'inv_local_0002',
      number: 'FR OFF2/000002',
      cashier: '01',
      operator: '001',
      customerName: 'Cliente Local Offline',
      issuedAtIso: '2026-11-21T10:05:00.000Z',
      createdAtIso: '2026-11-21T10:05:00.000Z',
      updatedAtIso: '2026-11-21T10:05:00.000Z',
      previousInvoiceHash: 'full_hash_0001',
      saftHash4: 'IJKL',
      saftHashFull: 'full_hash_0002_local',
      synced: false,
      syncState: 'pending',
    };

    const sessClosedCloud: CashSession = {
      id: 'sess_conf_1',
      companyId: compId,
      cashier: '01',
      operator: '001',
      status: 'closed',
      openingFloat: 5000,
      openedAtIso: '2026-11-21T08:00:00.000Z',
      closedAtIso: '2026-11-21T18:00:00.000Z',
      countedCash: 15000,
      synced: true,
      createdAtIso: '2026-11-21T08:00:00.000Z',
      updatedAtIso: '2026-11-21T18:00:00.000Z',
    };
    const sessOpenLocal: CashSession = {
      ...sessClosedCloud,
      status: 'open',
      closedAtIso: undefined,
      countedCash: undefined,
      synced: false,
      syncState: 'pending',
    };

    const baseProd: Product = {
      id: 'prod_conf_1',
      companyId: compId,
      code: 'C01',
      name: 'Pão Francês',
      category: 'Padaria',
      unit: 'un',
      price: 100,
      ivaRate: 0,
      exemptionReason: 'Isento Artigo 12',
      active: true,
      trackStock: false,
      stockQty: 0,
      synced: true,
      createdAtIso: '2026-11-21T08:00:00.000Z',
      updatedAtIso: '2026-11-21T08:00:00.000Z',
    };

    const analysis = analyzePrePushSyncConflicts({
      companyId: compId,
      localProducts: [{ ...baseProd, price: 120, synced: false }],
      cloudProducts: [{ ...baseProd, price: 150, synced: true }],
      localCustomers: [],
      cloudCustomers: [],
      localSuppliers: [],
      cloudSuppliers: [],
      localInvoices: [localCollidingInv2],
      cloudInvoices: [cloudInvPrev, cloudInv2],
      localCashSessions: [sessOpenLocal],
      cloudCashSessions: [sessClosedCloud],
      localStockMovements: [],
      cloudStockMovements: [],
      localSettings: settings,
      cloudSettings: null,
      queueEntries: [],
      baselines: {
        'product:prod_conf_1': computeProductFingerprint(baseProd),
      },
      existingConflicts: [],
    });

    assert(
      analysis.blockedEntityKeys.has('invoice:inv_local_0002') &&
        analysis.blockedEntityKeys.has('cash_session:sess_conf_1') &&
        analysis.blockedEntityKeys.has('product:prod_conf_1') &&
        analysis.conflictsToSave.some((c: SyncConflictRecord) => c.type === 'FISCAL_NUMBER_COLLISION') &&
        analysis.conflictsToSave.some((c: SyncConflictRecord) => c.type === 'CASH_SESSION_CONFLICT') &&
        analysis.conflictsToSave.some((c: SyncConflictRecord) => c.type === 'PRODUCT_CONFLICT'),
      'analyzePrePushSyncConflicts deve bloquear fatura colidente, turno fechado e artigo editado concorrentemente'
    );

    // Reatribuir fatura colidente para FR OFF2/000003 mantendo integridade referencial e cadeia SAF-T
    const linkedSm: StockMovement = {
      id: 'sm_link_1',
      companyId: compId,
      productId: 'p1',
      productCode: 'P1',
      productName: 'Café Expresso',
      unit: 'un',
      type: 'SAIDA_VENDA',
      direction: 'OUT',
      qty: 2,
      previousStock: 10,
      newStock: 8,
      warehouseId: 'armazem_principal',
      reason: 'Venda FR OFF2/000002',
      reference: 'FR OFF2/000002',
      invoiceId: localCollidingInv2.id,
      invoiceNumber: localCollidingInv2.number,
      operator: '001',
      createdAtIso: '2026-11-21T10:05:00.000Z',
    };
    const linkedCm: CashMovement = {
      id: 'cm_link_1',
      companyId: compId,
      sessionId: 'sess_conf_1',
      cashier: '01',
      operator: '001',
      type: 'ENTRADA',
      amount: localCollidingInv2.grandTotal,
      paymentMethod: 'Dinheiro',
      reason: 'Venda POS',
      invoiceId: localCollidingInv2.id,
      invoiceNumber: localCollidingInv2.number,
      createdAtIso: '2026-11-21T10:05:00.000Z',
    };

    const reassigned = reassignCollidingLocalInvoice({
      companyId: compId,
      collidingInvoice: localCollidingInv2,
      allInvoices: [cloudInvPrev, cloudInv2, localCollidingInv2],
      existingStockMovements: [linkedSm],
      existingCashMovements: [linkedCm],
    });
    assert(
      reassigned.previousNumber === 'FR OFF2/000002' &&
        reassigned.newNumber === 'FR OFF2/000003' &&
        reassigned.updatedInvoice.previousInvoiceHash === 'full_hash_0002_cloud' &&
        reassigned.updatedInvoice.saftHashFull !== localCollidingInv2.saftHashFull &&
        reassigned.updatedStockMovements[0]?.invoiceNumber === 'FR OFF2/000003' &&
        reassigned.updatedCashMovements[0]?.invoiceNumber === 'FR OFF2/000003',
      `Reatribuição deve gerar FR OFF2/000003 encadeada após full_hash_0002_cloud e atualizar movimentos ligados (obtido: ${reassigned.newNumber})`
    );

    // Detetor de ramificações SAF-T deve capturar bifurcação antes da resolução e limpar após reatribuição
    const forksBefore = detectHashChainForks(compId, [cloudInvPrev, cloudInv2, localCollidingInv2]);
    const forksAfter = detectHashChainForks(compId, [cloudInvPrev, cloudInv2, reassigned.updatedInvoice]);
    assert(
      forksBefore.length === 1 &&
        forksBefore[0]?.type === 'HASH_CHAIN_FORK' &&
        forksAfter.length === 0,
      'detectHashChainForks deve detetar ramificação enquanto ambos apontavam ao mesmo hash e limpar após encadear 000003'
    );
  });

  // -------------------------------------------------------------------------
  // 24. AUDITORIA UX FASE 3: ORIENTAÇÃO INICIAL OPCIONAL, AJUDA CONTEXTUAL & ESTADOS VAZIOS
  // -------------------------------------------------------------------------
  await test('5.24 UX Fase 3: orientação inicial opcional, ajuda contextual sem bibliotecas externas e recuperação de estados vazios', () => {
    const storeMap = new Map<string, string>();
    const memStore = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v);
      },
    };
    assert(readFirstSaleGuideDismissed(memStore) === false, 'Por omissão, orientação de 1.ª venda deve iniciar activa');
    writeFirstSaleGuideDismissed(true, memStore);
    assert(
      storeMap.get(FIRST_SALE_GUIDE_DISMISSED_KEY) === '1' && readFirstSaleGuideDismissed(memStore) === true,
      'Dispensa do guia deve persistir em armazenamento local'
    );

    const desktopStrip = renderFirstUseGuidanceStrip({
      context: 'DESKTOP_POS',
      productsCount: 3,
      invoicesCount: 0,
      dismissed: false,
      canManageCatalog: true,
    });
    assert(
      desktopStrip.includes('Primeira venda em 3 passos') &&
        desktopStrip.includes('data-action="dismiss-first-sale-guide"') &&
        desktopStrip.includes('data-action="open-contextual-help"'),
      'Orientação POS deve apresentar passos claros e botões de ajuda/dispensa'
    );

    assert(
      renderFirstUseGuidanceStrip({
        context: 'DESKTOP_POS',
        productsCount: 3,
        invoicesCount: 1,
        dismissed: false,
      }) === '',
      'Orientação inicial deve desaparecer automaticamente após a 1.ª venda'
    );
    assert(
      renderFirstUseGuidanceStrip({
        context: 'MOBILE_HOME',
        productsCount: 3,
        invoicesCount: 0,
        dismissed: true,
      }) === '',
      'Orientação inicial não deve aparecer depois de dispensada'
    );

    const helpDesktopPos = renderContextualHelpModal({
      contextKey: 'NEW_POS',
      isOnline: false,
      invoicesCount: 0,
      productsCount: 2,
      firstSaleGuideDismissed: true,
      isDesktop: true,
    });
    assert(
      helpDesktopPos.includes('Ajuda · Fazer uma venda (POS e A4)') &&
        helpDesktopPos.includes('Sem internet neste momento') &&
        helpDesktopPos.includes('F4 ou Ctrl+Enter') &&
        helpDesktopPos.includes('data-action="reset-first-sale-guide"') &&
        helpDesktopPos.includes('data-action="close-contextual-help"'),
      'Modal de ajuda contextual Desktop POS deve incluir passos, estado offline, atalhos e reativação do guia'
    );

    const helpMobileMore = renderContextualHelpModal({
      contextKey: 'DOCS',
      isOnline: true,
      invoicesCount: 5,
      productsCount: 2,
      firstSaleGuideDismissed: false,
      isDesktop: false,
    });
    assert(
      helpMobileMore.includes('Ajuda · Documentos emitidos e reimpressão') &&
        !helpMobileMore.includes('Atalhos rápidos de teclado'),
      'Ajuda contextual Mobile não deve mostrar secção de atalhos de teclado'
    );

    const mobileEmptyHome = renderMobileOperationalView({
      activeCompany: {
        id: 'comp_ux_3',
        ownerUid: 'u1',
        ownerEmail: 'ux@sila.ao',
        normalizedNif: '5003069940',
        profile: JAIMONA_COMPANY,
        status: 'active',
        plan: {
          planTier: 'FREE',
          commercialActive: true,
          maxUsers: null,
          maxInvoicesPerMonth: null,
          updatedAtIso: '2026-11-29T10:00:00.000Z',
        },
        baseSequence: 0,
        allowManagerCancel: false,
        synced: false,
        createdAtIso: '2026-11-29T10:00:00.000Z',
        updatedAtIso: '2026-11-29T10:00:00.000Z',
      },
      settings: {
        companyId: 'comp_ux_3',
        company: JAIMONA_COMPANY,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS',
        defaultDocType: 'FR',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: '2026-11-29T10:00:00.000Z',
      },
      companyMasterDraftProfile: null,
      companyMasterDraftSettings: null,
      companyMasterSection: 'ALL',
      companySeries: [],
      canManageCompanySettings: true,
      companyFormError: null,
      companyFormSavedNotice: false,
      showRequestAgtSeriesForm: false,
      confirmFinalizeSeriesId: null,
      agtSeriesErrorMessage: null,
      agtSeriesSuccessMessage: null,
      showEstablishmentForm: false,
      editingEstablishment: null,
      establishmentError: null,
      showWarehouseForm: false,
      editingWarehouse: null,
      warehouseError: null,
      isOnline: false,
      user: null,
      mobileTab: 'HOME',
      mobileCheckoutStep: 'CART',
      cart: [],
      products: [],
      customers: [],
      invoices: [],
      selectedCustomerId: '999999999',
      docType: 'FR',
      paymentMethod: 'Dinheiro',
      amountReceivedInput: '',
      mobileSearchQuery: '',
      mobileProductSearchInput: '',
      lastEmittedInvoice: null,
      showQuickProductModal: false,
      showQuickCustomerModal: false,
      showQuickCompanyModal: false,
      showCustomerPickerModal: false,
      editingMobileProduct: null,
      editingCustomer: null,
      editingCustomerCreditLimitInput: '',
      showCustomerAdvancedFields: false,
      mobileCustomerModalMode: 'QUICK',
      canEditExistingCustomers: false,
      quickCustomerDraft: {
        name: '',
        nif: '',
        phone: '',
        address: '',
        locality: 'Luanda',
      },
      operator: '001',
      canSellPos: true,
      canViewProducts: true,
      canManageProducts: true,
      canViewCustomers: true,
      canViewDocs: true,
      firstSaleGuideDismissed: false,
    });
    assert(
      mobileEmptyHome.includes('data-action="open-contextual-help"') &&
        mobileEmptyHome.includes('registe ou importe os seus artigos antes da primeira venda'),
      'Home mobile sem artigos deve apresentar botão de ajuda contextual e orientação inicial'
    );
  });

  // -------------------------------------------------------------------------
  // 25. AUDITORIA UX FASE 4: INSTRUÇÕES DE VOZ OPCIONAIS OFFLINE SEM AUTOPLAY
  // -------------------------------------------------------------------------
  await test('5.25 UX Fase 4: instruções de voz opcionais offline, sem reprodução automática nem dependência de rede', () => {
    const noSupport = detectVoiceGuidanceCapability({});
    assert(
      noSupport.supported === false && noSupport.offlineLocalPortugueseReady === false,
      'Ambiente sem Web Speech API deve degradar graciosamente sem erros'
    );

    const mockVoices = [
      { lang: 'en-US', name: 'English Remote', localService: false },
      { lang: 'pt-BR', name: 'Portuguese Cloud', localService: false },
      { lang: 'pt-PT', name: 'Joana Local', localService: true },
    ];
    const preferred = selectPreferredPortugueseVoice(mockVoices);
    assert(
      preferred?.name === 'Joana Local' && preferred?.lang === 'pt-PT',
      'Deve dar prioridade a voz portuguesa local (offline) em vez de voz remota'
    );

    let cancelledCount = 0;
    let spokenUtterances: Array<{ text: string; lang: string; rate: number; voice?: unknown }> = [];
    class MockUtterance {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      voice: unknown = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(t: string) {
        this.text = t;
      }
    }
    const mockEnv = {
      speechSynthesis: {
        getVoices: () => mockVoices,
        cancel: () => {
          cancelledCount += 1;
        },
        speak: (u: unknown) => {
          const mu = u as MockUtterance;
          spokenUtterances.push({ text: mu.text, lang: mu.lang, rate: mu.rate, voice: mu.voice });
          mu.onstart?.();
          mu.onend?.();
        },
      },
      SpeechSynthesisUtterance: MockUtterance,
    };

    const readyCap = detectVoiceGuidanceCapability(mockEnv);
    assert(
      readyCap.supported === true &&
        readyCap.offlineLocalPortugueseReady === true &&
        readyCap.matchedVoiceLang === 'pt-PT',
      'Com voz local pt-PT, deve reportar suporte offline pronto'
    );

    const firstSaleScript = buildFirstUseSpeechScript({ productsCount: 4, isDesktop: true });
    const helpScript = buildContextualHelpSpeechScript({ contextKey: 'NEW_POS', isOnline: false });
    assert(
      firstSaleScript.includes('Primeira venda em três passos') &&
        helpScript.includes('Sem internet neste momento') &&
        normalizeSpokenPortuguese('POS · NIF 999') === 'balcão rápido. número fiscal 999',
      'Guião falado deve usar português claro sem siglas confusas'
    );

    let started = false;
    let ended = false;
    const ok = speakPortugueseGuidance(
      helpScript,
      {
        onStart: () => {
          started = true;
        },
        onEnd: () => {
          ended = true;
        },
      },
      mockEnv
    );
    assert(
      ok === true &&
        started &&
        ended &&
        cancelledCount === 1 &&
        spokenUtterances.length === 1 &&
        spokenUtterances[0]?.lang === 'pt-PT' &&
        spokenUtterances[0]?.rate === 0.94,
      'Leitura sob pedido deve cancelar fila anterior, falar com ritmo 0.94 e notificar término'
    );

    stopVoiceGuidance(mockEnv);
    assert(cancelledCount === 2, 'stopVoiceGuidance deve cancelar imediatamente qualquer fala activa');

    const modalWithVoice = renderContextualHelpModal({
      contextKey: 'NEW_POS',
      isOnline: false,
      invoicesCount: 0,
      productsCount: 4,
      firstSaleGuideDismissed: false,
      isDesktop: true,
      voiceCapability: readyCap,
      isSpeakingVoice: false,
    });
    assert(
      modalWithVoice.includes('data-action="speak-contextual-help"') &&
        modalWithVoice.includes('sem reprodução automática nem dependência de rede') &&
        !modalWithVoice.includes('autoplay'),
      'Modal de ajuda deve expor botão manual Ouvir ajuda e zero reprodução automática'
    );

    const modalSpeaking = renderContextualHelpModal({
      contextKey: 'NEW_POS',
      isOnline: false,
      invoicesCount: 0,
      productsCount: 4,
      firstSaleGuideDismissed: false,
      isDesktop: true,
      voiceCapability: readyCap,
      isSpeakingVoice: true,
    });
    assert(
      modalSpeaking.includes('data-action="stop-voice-guide"') &&
        modalSpeaking.includes('Parar leitura'),
      'Durante leitura activa, modal deve mostrar controlo imediato Parar leitura'
    );

    const modalNoVoice = renderContextualHelpModal({
      contextKey: 'NEW_POS',
      isOnline: false,
      invoicesCount: 0,
      productsCount: 4,
      firstSaleGuideDismissed: false,
      isDesktop: true,
      voiceCapability: noSupport,
      isSpeakingVoice: false,
    });
    assert(
      !modalNoVoice.includes('data-action="speak-contextual-help"') &&
        modalNoVoice.includes('Leitura por voz indisponível'),
      'Quando o dispositivo não suporta síntese de voz, não deve mostrar botão enganador'
    );

    const stripWithVoice = renderFirstUseGuidanceStrip({
      context: 'DESKTOP_POS',
      productsCount: 4,
      invoicesCount: 0,
      dismissed: false,
      voiceSupported: true,
      isSpeakingVoice: false,
    });
    assert(
      stripWithVoice.includes('data-action="speak-first-sale-guide"') &&
        !stripWithVoice.includes('autoplay'),
      'Faixa de 1.ª venda com voz suportada deve oferecer botão opcional Ouvir sem autoplay'
    );
  });

  await test('5.16 Consistência Fiscal POS/A4: M10 legal, morada Huambo sem mistura, zero falsa autorização em simulação, QR fiel e limpeza de redundâncias', async () => {
    // 1. Empresa "Bela Vista" no Huambo com endereço mencionando Huambo mesmo se cityCountry legado tivesse Luanda
    const belaVistaProfile: CompanyProfile = {
      ...JAIMONA_COMPANY,
      shortName: 'Bela Vista',
      legalName: 'Bela Vista',
      nif: '5002571293',
      taxRegime: 'GERAL',
      address: 'Cidade Alta, Av. República, casa 5, Huambo',
      municipality: '',
      province: '',
      cityCountry: 'Luanda - Angola',
      website: 'www.vitronis.co.ao',
      tagline: 'Obrigado pela preferência',
    };
    const estBela = createDefaultEstablishmentForCompany(belaVistaProfile);
    assert(
      estBela.province === 'Huambo' && estBela.municipality === 'Huambo',
      `Estabelecimento deve inferir Huambo em vez de Luanda quando o endereço indica Huambo (obtido ${estBela.municipality}/${estBela.province})`
    );
    const locBela = resolveEstablishmentLocality(belaVistaProfile);
    assert(locBela === 'Huambo - Angola', `Localidade resolvida deve ser Huambo - Angola (obtido ${locBela})`);
    const formattedAddr = formatIssuerAddressWithLocality(belaVistaProfile.address, locBela);
    assert(
      formattedAddr === 'Cidade Alta, Av. República, casa 5, Huambo · Angola' &&
        !formattedAddr.includes('Luanda') &&
        (formattedAddr.match(/Huambo/g) || []).length === 1,
      `Endereço formatado não deve misturar Huambo e Luanda nem duplicar Huambo (obtido ${formattedAddr})`
    );

    // 2. Documento simulado isento M10 sem desconto e com nota padrão genérica
    const totals = calculateInvoiceTotals([
      {
        productId: 'p_m10',
        code: 'CB001',
        description: 'Fuba de Milho 25Kg',
        unit: 'sc',
        qty: 1,
        unitPrice: 31000,
        discountPct: 0,
        ivaRate: 0,
        exemptionCode: 'M10',
      },
    ]);
    const belaCleanProfile: CompanyProfile = {
      ...belaVistaProfile,
      municipality: 'Huambo',
      province: 'Huambo',
      cityCountry: 'Huambo - Angola',
      establishments: [estBela],
    };
    const simInv: InvoiceRecord = {
      id: 'inv_sim_bela_vista',
      companyId: 'comp_belavista_test',
      number: 'FR A2026/000001',
      docType: 'FR',
      issuedAtIso: '2026-11-30T01:37:00.000Z',
      createdAtIso: '2026-11-30T01:37:00.000Z',
      updatedAtIso: '2026-11-30T01:37:00.000Z',
      cashier: '01',
      operator: '001',
      paymentMethod: 'Dinheiro',
      customerId: 'cust_direct_belavista',
      customerType: 'CONSUMIDOR_FINAL',
      customerCountryCode: 'AO',
      customerName: 'Cliente de Venda Directa',
      customerNif: 'Consumidor Final',
      customerLocality: 'Huambo - Angola',
      merchandiseTotal: totals.merchandiseTotal,
      discountTotal: 0,
      taxBase14: 0,
      taxAmount14: 0,
      taxBase0: totals.taxBase0,
      taxAmount0: 0,
      taxTotal: 0,
      grandTotal: totals.grandTotal,
      amountInWords: totals.amountInWords,
      amountReceived: totals.grandTotal,
      changeAmount: 0,
      notes: 'Venda directa a retalho.',
      status: 'issued',
      lines: totals.lines,
      seriesCode: 'A2026',
      seriesEnvironment: 'SIMULACAO',
      agtAuthorizationCode: 'AGT-AUT-2026-FR-0F5HIK',
      saftHash4: 'ab12',
      issuerSnapshot: buildInvoiceIssuerSnapshot(belaCleanProfile, {
        companyId: 'comp_belavista_test',
        establishment: estBela,
      }),
    };

    const posHtml = renderDocumentHtml(simInv, 'POS', belaCleanProfile, '', { showViralFooter: true });
    const a4Html = renderDocumentHtml(simInv, 'A4', belaCleanProfile, '', { showViralFooter: true });

    // Mesmo timestamp exacto nos dois renderizadores
    assert(
      posHtml.includes('30/11/2026 01:37') && a4Html.includes('30/11/2026 01:37'),
      'POS e A4 devem exibir exactamente a mesma data/hora de emissão'
    );

    // M10 nunca apresentado como IVA 0% ou 0,00% (ISE)
    for (const [fmt, html] of [
      ['POS', posHtml],
      ['A4', a4Html],
    ] as const) {
      assert(html.includes('Isento — M10'), `${fmt} deve apresentar Isento — M10`);
      assert(
        html.includes('Isento nos termos da alínea a) do n.º 1 do artigo 12.º do CIVA'),
        `${fmt} deve incluir a fundamentação legal completa do artigo 12.º`
      );
      assert(
        !html.includes('IVA 0%') && !html.includes('0,00% (ISE)'),
        `${fmt} não deve apresentar operação isenta M10 como IVA 0% / 0,00% (ISE)`
      );
      assert(
        !html.includes('AGT-AUT-2026-FR-0F5HIK') && !html.includes('123/AGT/2026'),
        `${fmt} em simulação não deve sugerir autorização ou aprovação real AGT (AGT-AUT / 123/AGT/2026)`
      );
      assert(
        !html.includes('Venda directa a retalho.'),
        `${fmt} deve omitir observação genérica padrão sem valor operacional`
      );
      assert(
        !html.includes('Luanda'),
        `${fmt} de empresa no Huambo não deve conter referência espúria a Luanda`
      );
    }

    // POS específico: sem Desc.: 0,00, sem repetição de Cliente de Venda Directa, sem Mercadorias redundante
    assert(!posHtml.includes('Desc.:'), 'POS deve ocultar Desc.: 0,00 quando não há desconto');
    assert(
      !posHtml.includes('Mercadorias:'),
      'POS sem desconto e sem imposto debitado não deve repetir Mercadorias redundante com o total'
    );
    assert(
      posHtml.includes('Pagamento:</span> Dinheiro') && posHtml.includes('Recebido: 31.000,00 Kz'),
      'POS deve manter Pagamento e Recebido'
    );

    // A4 específico: Bela Vista apenas 1x no cabeçalho, ausente no agradecimento, desconto oculto, total de impostos e Liquidado mantidos, website 1x
    const a4HeaderCount = (a4Html.match(/>Bela Vista</g) || []).length;
    assert(a4HeaderCount === 1, `A4 não deve repetir "Bela Vista" duas vezes no cabeçalho (encontradas ${a4HeaderCount})`);
    assert(
      a4Html.includes('OBRIGADO PELA SUA PREFERÊNCIA!</div>') &&
        !a4Html.includes('OBRIGADO PELA SUA PREFERÊNCIA! ·'),
      'A4 não deve repetir o nome da empresa na frase de agradecimento do rodapé'
    );
    assert(!a4Html.includes('>Desconto<'), 'A4 deve ocultar linha Desconto quando for zero');
    assert(
      a4Html.includes('Total de mercadorias') &&
        a4Html.includes('Total de impostos') &&
        a4Html.includes('TOTAL A PAGAR') &&
        a4Html.includes('Liquidado'),
      'A4 deve manter Total de mercadorias, Total de impostos, Total a pagar e Liquidado'
    );
    const websiteOccurrences = (a4Html.match(/www\.vitronis\.co\.ao/g) || []).length;
    assert(websiteOccurrences === 1, `A4 deve exibir o website apenas uma vez (encontradas ${websiteOccurrences})`);

    // QR Code em simulação e chave de cache sensível a cliente/imposto
    const qrSimCanonical = buildAgtQrCanonicalString({
      companyNif: belaCleanProfile.nif,
      customerNif: '999999999',
      documentType: 'FR',
      documentStatus: 'N',
      documentDate: simInv.issuedAtIso,
      documentNo: simInv.number,
      totals: { taxBaseIse: 31000, grandTotal: 31000 },
      signatureJwsPreview: 'ab12',
      environment: 'HOMOLOGACAO',
    });
    const parsedQr = parseAgtQrString(qrSimCanonical);
    assert(
      parsedQr.valid && parsedQr.softwareApprovalNumber === 'SIMULACAO/DEMO',
      'QR de simulação deve marcar R:SIMULACAO/DEMO em vez de sugerir aprovação real 123/AGT/2026'
    );
    const key1 = getInvoiceQrCacheKey(simInv, belaCleanProfile);
    const key2 = getInvoiceQrCacheKey({ ...simInv, customerNif: '5001122334' }, belaCleanProfile);
    assert(key1 !== key2, 'Chave de cache do QR deve mudar quando muda o NIF do cliente');

    // Alerta de NIF societário com 9 dígitos coincidente com prefixo do produtor (500257129 vs 5002571293)
    const nifWarnCheck = evaluateCompanyMasterCompleteness(
      { ...belaCleanProfile, nif: '500257129' },
      { series: [], requireProductionSeriesCheck: false }
    );
    assert(
      nifWarnCheck.warnings.some(
        (w) => w.field === 'nif' && w.message.includes(VITRONIS_INSTITUTIONAL.nif)
      ),
      'Validador deve avisar explicitamente quando NIF de 9 dígitos coincide com prefixo da produtora'
    );

    // Formulário de nova empresa deve expor selects/campos explícitos de Província e Município sem Luanda pré-fixada
    const newModalHtml = renderNewCompanyModal({
      errorMessage: null,
      isSubmitting: false,
      isSignedIn: false,
    });
    assert(
      newModalHtml.includes('name="province"') &&
        newModalHtml.includes('name="municipality"') &&
        !newModalHtml.includes('value="Luanda - Angola"'),
      'Modal de criação de empresa deve usar Província e Município explícitos sem pré-fixar Luanda - Angola'
    );
  });

  await test('5.26 Fotografias Locais de Artigo (320px Proporcional, Auto-Trim & Touch Visível-Only): validação, margens brancas/transparentes, compatibilidade legada e IDB', async () => {
    // 1. Validação estrita de entrada, tamanho proporcional até 320 px, auto-trim seguro e chave multiempresa
    assert(PRODUCT_PHOTO_TARGET_SIZE === 320, 'Alvo de redimensionamento deve ser até 320 px no lado maior');
    assert(!validateProductPhotoFile(null).valid, 'Ficheiro nulo deve ser rejeitado');
    assert(!validateProductPhotoFile({ type: 'image/jpeg', size: 0 }).valid, 'Ficheiro vazio deve ser rejeitado');
    assert(
      !validateProductPhotoFile({
        type: 'image/jpeg',
        size: PRODUCT_PHOTO_MAX_INPUT_BYTES + 1,
      }).valid,
      'Ficheiro acima de 10 MB deve ser rejeitado antes de abrir <canvas>'
    );
    assert(
      !validateProductPhotoFile({ type: 'image/svg+xml', size: 1024 }).valid,
      'SVG deve ser rejeitado por segurança'
    );
    assert(
      !validateProductPhotoFile({ type: 'application/pdf', size: 1024 }).valid,
      'MIME não-imagem deve ser rejeitado'
    );
    assert(
      validateProductPhotoFile({ type: 'image/webp', size: 2048 }).valid &&
        validateProductPhotoFile({ type: '', size: 2048, name: 'artigo.jpg' }).valid,
      'WebP e JPEG com fallback de extensão móvel devem ser aceites'
    );

    const fitSquare = computeProportionalFitSize(1000, 1000);
    assert(
      fitSquare.width === 320 && fitSquare.height === 320,
      'Embalagem quadrada deve escalar proporcionalmente para 320×320 sem cortes'
    );
    const fitBottle = computeProportionalFitSize(600, 1200);
    assert(
      fitBottle.width === 160 && fitBottle.height === 320,
      'Garrafa alta (ex: Óleo) deve escalar proporcionalmente para 160×320 sem faixas laterais desperdiçadas'
    );
    const fitWide = computeProportionalFitSize(1600, 800);
    assert(
      fitWide.width === 320 && fitWide.height === 160,
      'Fotografia horizontal deve escalar proporcionalmente para 320×160'
    );

    // Auto-trim de margens brancas vazias de estúdio vs preservação de fundo colorido/real
    const studioW = 100;
    const studioH = 100;
    const whiteStudioRgba = new Uint8ClampedArray(studioW * studioH * 4);
    for (let i = 0; i < studioW * studioH; i += 1) {
      whiteStudioRgba[i * 4] = 255;
      whiteStudioRgba[i * 4 + 1] = 255;
      whiteStudioRgba[i * 4 + 2] = 255;
      whiteStudioRgba[i * 4 + 3] = 255;
    }
    // Garrafa centrada em x=[35..64], y=[10..89]
    for (let y = 10; y <= 89; y += 1) {
      for (let x = 35; x <= 64; x += 1) {
        const off = (y * studioW + x) * 4;
        whiteStudioRgba[off] = 190;
        whiteStudioRgba[off + 1] = 120;
        whiteStudioRgba[off + 2] = 20;
        whiteStudioRgba[off + 3] = 255;
      }
    }
    const trimmedStudio = detectNonBackgroundBounds(whiteStudioRgba, studioW, studioH);
    assert(
      trimmedStudio.sx >= 30 &&
        trimmedStudio.sx <= 35 &&
        trimmedStudio.sy >= 6 &&
        trimmedStudio.sy <= 10 &&
        trimmedStudio.sw <= 36 &&
        trimmedStudio.sh <= 86,
      'Auto-trim deve eliminar margem branca vazia ao redor da garrafa preservando respiro de ~2%'
    );

    const lifestyleRgba = new Uint8ClampedArray(studioW * studioH * 4);
    for (let i = 0; i < studioW * studioH; i += 1) {
      lifestyleRgba[i * 4] = 120;
      lifestyleRgba[i * 4 + 1] = 85;
      lifestyleRgba[i * 4 + 2] = 55;
      lifestyleRgba[i * 4 + 3] = 255;
    }
    const keptLifestyle = detectNonBackgroundBounds(lifestyleRgba, studioW, studioH);
    assert(
      keptLifestyle.sx === 0 &&
        keptLifestyle.sy === 0 &&
        keptLifestyle.sw === studioW &&
        keptLifestyle.sh === studioH,
      'Foto com fundo real não-branco deve ser mantida integralmente sem trim'
    );

    const containBottle = computeContainRect(600, 1200, 320);
    assert(
      containBottle.dx === 80 && containBottle.dy === 0 && containBottle.dw === 160 && containBottle.dh === 320,
      'computeContainRect mantém compatibilidade para cálculos quadrados quando necessário'
    );
    assert(
      buildProductPhotoKey('comp_A', 'prod_1') !== buildProductPhotoKey('comp_B', 'prod_1'),
      'Chave de foto deve isolar empresas diferentes mesmo com productId idêntico'
    );

    // 2. UI Touch-Only: cartão vertical uniforme com área maximizada h-36 sm:h-44, object-contain, data-photo-slot, reserva neutra sem foto, badge ×qty, sem interruptor "Exibir imagens"
    const touchProd1: Product = {
      id: 'prod_photo_1',
      companyId: 'comp_A',
      code: 'OLE01',
      name: 'Óleo Alimentar 1L',
      category: 'Mercearia',
      unit: 'un',
      price: 2800,
      ivaRate: 14,
      exemptionReason: '',
      trackStock: true,
      stockQty: 18,
      minStockQty: 5,
      active: true,
      createdAtIso: '2026-06-01T09:00:00.000Z',
      updatedAtIso: '2026-06-01T09:00:00.000Z',
    };
    const touchProd2: Product = {
      ...touchProd1,
      id: 'prod_photo_2',
      code: 'ARR01',
      name: 'Arroz Agulha',
      price: 1250,
      stockQty: 0,
    };
    const photoMap = new Map<string, string>([['prod_photo_1', 'blob:http://localhost/oleo-320']]);

    const touchHtml = renderCatalogProductCollection({
      products: [touchProd1, touchProd2],
      cart: [
        {
          productId: touchProd1.id,
          code: touchProd1.code,
          description: touchProd1.name,
          unit: touchProd1.unit,
          qty: 2,
          unitPrice: touchProd1.price,
          discountPct: 0,
          ivaRate: touchProd1.ivaRate,
          exemptionReason: '',
        },
      ],
      mode: 'touch',
      action: 'add-to-cart',
      isSuspended: false,
      photoUrls: photoMap,
    });
    const touchImgMatches = touchHtml.match(/<img\b/g) || [];
    assert(
      touchImgMatches.length === 1 &&
        touchHtml.includes('blob:http://localhost/oleo-320') &&
        touchHtml.includes('data-photo-slot="prod_photo_1"') &&
        touchHtml.includes('data-photo-slot="prod_photo_2"') &&
        touchHtml.includes('h-36 sm:h-44') &&
        touchHtml.includes('object-contain') &&
        touchHtml.includes('loading="lazy"') &&
        touchHtml.includes('×2') &&
        touchHtml.includes('Sem stock') &&
        touchHtml.includes('Disponível · 18 un') &&
        !touchHtml.includes('<svg') &&
        !touchHtml.includes('Exibir imagens'),
      'Modo Touch deve exibir cartão vertical uniforme com área visual maximizada (h-36 sm:h-44), object-contain, data-photo-slot, badge ×qty e zona neutra limpa no artigo sem foto'
    );

    const listWithPhotoMapHtml = renderCatalogProductCollection({
      products: [touchProd1, touchProd2],
      cart: [],
      mode: 'list',
      action: 'add-to-cart',
      isSuspended: false,
      photoUrls: photoMap,
    });
    assert(
      !listWithPhotoMapHtml.includes('<img') && !listWithPhotoMapHtml.includes('Exibir imagens'),
      'Modo Lista nunca deve renderizar fotografias nem interruptor extra'
    );

    // 3. Simulação realista de IndexedDB: migração automática, ciclo de vida, troca de empresa, sync Cloud e falha IDB
    const origIndexedDb = (globalThis as Record<string, unknown>).indexedDB;
    const origIdbKeyRange = (globalThis as Record<string, unknown>).IDBKeyRange;

    type StoreDef = {
      keyPath: string;
      rows: Map<string, Record<string, unknown>>;
      indexes: Map<string, { keyPath: string; unique: boolean }>;
    };

    const createDomList = (names: () => string[]) => ({
      contains: (n: string) => names().includes(n),
      get length() {
        return names().length;
      },
      item: (i: number) => names()[i] ?? null,
    });

    const createInMemoryDbEngine = (initialStores: string[], initialVersion = 1) => {
      let version = initialVersion;
      const stores = new Map<string, StoreDef>();
      for (const s of initialStores) {
        stores.set(s, {
          keyPath: s === 'meta' ? 'key' : 'id',
          rows: new Map(),
          indexes: new Map(
            s === 'meta' ? [] : [['by_company', { keyPath: 'companyId', unique: false }]]
          ),
        });
      }
      let currentDbInstance: Record<string, unknown> | null = null;
      let throwOnReadWriteError: Error | null = null;

      const makeReq = <T>() => {
        const req: Record<string, unknown> = {
          result: undefined as unknown as T,
          error: null as unknown,
          onsuccess: null as ((ev?: unknown) => void) | null,
          onerror: null as ((ev?: unknown) => void) | null,
          onupgradeneeded: null as ((ev?: unknown) => void) | null,
          onblocked: null as ((ev?: unknown) => void) | null,
          transaction: null as unknown,
        };
        return req;
      };

      const wrapTx = (mode: 'readonly' | 'readwrite') => {
        const tx: Record<string, unknown> = {
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          objectStore: (storeName: string) => {
            const def = stores.get(storeName);
            if (!def) throw new Error(`Store inexistente: ${storeName}`);
            return {
              indexNames: createDomList(() => Array.from(def.indexes.keys())),
              createIndex: (name: string, keyPath: string, opts?: { unique?: boolean }) => {
                def.indexes.set(name, { keyPath, unique: Boolean(opts?.unique) });
              },
              get: (key: string) => {
                const r = makeReq<unknown>();
                queueMicrotask(() => {
                  if (throwOnReadWriteError) {
                    r.error = throwOnReadWriteError;
                    (r.onerror as (() => void) | null)?.();
                    return;
                  }
                  r.result = def.rows.get(String(key));
                  (r.onsuccess as (() => void) | null)?.();
                });
                return r;
              },
              getAll: (query?: { value?: string }) => {
                const r = makeReq<unknown[]>();
                queueMicrotask(() => {
                  const all = Array.from(def.rows.values());
                  r.result = query?.value !== undefined
                    ? all.filter((row) => String(row[def.keyPath]) === String(query.value))
                    : all;
                  (r.onsuccess as (() => void) | null)?.();
                });
                return r;
              },
              put: (val: Record<string, unknown>) => {
                if (mode === 'readonly') throw new Error('ReadOnly');
                if (throwOnReadWriteError) throw throwOnReadWriteError;
                const pk = String(val[def.keyPath]);
                def.rows.set(pk, val);
                const r = makeReq<string>();
                queueMicrotask(() => {
                  r.result = pk;
                  (r.onsuccess as (() => void) | null)?.();
                });
                return r;
              },
              delete: (key: string) => {
                if (mode === 'readonly') throw new Error('ReadOnly');
                if (throwOnReadWriteError) throw throwOnReadWriteError;
                def.rows.delete(String(key));
                const r = makeReq<undefined>();
                queueMicrotask(() => {
                  (r.onsuccess as (() => void) | null)?.();
                });
                return r;
              },
              index: (idxName: string) => {
                const idx = def.indexes.get(idxName);
                if (!idx) throw new Error(`Index inexistente: ${idxName}`);
                return {
                  getAll: (query?: { value?: string }) => {
                    const r = makeReq<unknown[]>();
                    queueMicrotask(() => {
                      const all = Array.from(def.rows.values());
                      r.result = query?.value !== undefined
                        ? all.filter((row) => String(row[idx.keyPath]) === String(query.value))
                        : all;
                      (r.onsuccess as (() => void) | null)?.();
                    });
                    return r;
                  },
                  getAllKeys: (query?: { value?: string }) => {
                    const r = makeReq<string[]>();
                    queueMicrotask(() => {
                      const matched: string[] = [];
                      for (const [pk, row] of def.rows.entries()) {
                        if (query?.value === undefined || String(row[idx.keyPath]) === String(query.value)) {
                          matched.push(pk);
                        }
                      }
                      r.result = matched;
                      (r.onsuccess as (() => void) | null)?.();
                    });
                    return r;
                  },
                };
              },
            };
          },
        };
        queueMicrotask(() => {
          if (throwOnReadWriteError) {
            (tx.onerror as (() => void) | null)?.();
          } else {
            (tx.oncomplete as (() => void) | null)?.();
          }
        });
        return tx;
      };

      const makeDbInstance = () => {
        const dbObj: Record<string, unknown> = {
          get version() {
            return version;
          },
          objectStoreNames: createDomList(() => Array.from(stores.keys())),
          onversionchange: null as (() => void) | null,
          onclose: null as (() => void) | null,
          close: () => {
            (dbObj.onclose as (() => void) | null)?.();
          },
          createObjectStore: (name: string, opts: { keyPath: string }) => {
            const def: StoreDef = {
              keyPath: opts.keyPath,
              rows: new Map(),
              indexes: new Map(),
            };
            stores.set(name, def);
            return {
              indexNames: createDomList(() => Array.from(def.indexes.keys())),
              createIndex: (idxName: string, keyPath: string, idxOpts?: { unique?: boolean }) => {
                def.indexes.set(idxName, { keyPath, unique: Boolean(idxOpts?.unique) });
              },
            };
          },
          transaction: (_names: string | string[], mode: 'readonly' | 'readwrite' = 'readonly') =>
            wrapTx(mode),
        };
        currentDbInstance = dbObj;
        return dbObj;
      };

      const factory = {
        open: (_name: string, requestedVersion?: number) => {
          const req = makeReq<Record<string, unknown>>();
          queueMicrotask(() => {
            const dbObj = makeDbInstance();
            req.result = dbObj;
            if (typeof requestedVersion === 'number' && requestedVersion > version) {
              version = requestedVersion;
              req.transaction = wrapTx('readwrite');
              (req.onupgradeneeded as (() => void) | null)?.();
            }
            (req.onsuccess as (() => void) | null)?.();
          });
          return req;
        },
      };

      return {
        factory,
        stores,
        getVersion: () => version,
        closeActive: () => (currentDbInstance?.close as (() => void) | undefined)?.(),
        setWriteError: (err: Error | null) => {
          throwOnReadWriteError = err;
        },
      };
    };

    try {
      (globalThis as Record<string, unknown>).IDBKeyRange = {
        only: (v: unknown) => ({ value: v }),
      };

      // Base pré-existente (v1) sem `product_photos` para validar auto-upgrade seguro
      const legacyStoreNames = [
        'meta',
        'settings',
        'products',
        'customers',
        'invoices',
        'drafts',
        'companies',
        'company_members',
        'company_roles',
        'security_audit_logs',
        'sync_queue',
        'cash_sessions',
        'cash_movements',
        'stock_movements',
        'suppliers',
        'purchases',
      ];
      const engine = createInMemoryDbEngine(legacyStoreNames, 1);
      // Registo pré-existente em `products` deve sobreviver intacto à migração
      engine.stores.get('products')!.rows.set('prod_existing', {
        id: 'prod_existing',
        companyId: 'comp_A',
        code: 'EX01',
        name: 'Produto Pré-Migração',
        category: 'Geral',
        unit: 'un',
        price: 1500,
        ivaRate: 14,
        exemptionReason: '',
        active: true,
        createdAtIso: '2026-06-01T09:00:00.000Z',
        updatedAtIso: '2026-06-01T09:00:00.000Z',
      });

      (globalThis as Record<string, unknown>).indexedDB = engine.factory;

      const blobA1 = new Blob(['webp-a1'], { type: 'image/webp' });
      const blobA2 = new Blob(['jpeg-a2'], { type: 'image/jpeg' });
      const blobB1 = new Blob(['webp-b1'], { type: 'image/webp' });

      // (a) Upgrade automático para v2 criando `product_photos` com índices by_company/by_product e preservando `products`
      const savedA1 = await localDb.saveProductPhoto('comp_A', 'prod_existing', blobA1, 'image/webp');
      assert(
        savedA1 &&
          engine.getVersion() === 2 &&
          engine.stores.has('product_photos') &&
          engine.stores.get('product_photos')!.indexes.has('by_company') &&
          engine.stores.get('product_photos')!.indexes.has('by_product') &&
          engine.stores.get('products')!.rows.has('prod_existing'),
        'Migração IndexedDB deve criar product_photos na versão seguinte sem perder dados existentes'
      );

      // (b) Ciclo de vida + distinção não-destrutiva entre registo legado (legacy_96), 192px e novo (contain_320)
      const readA1 = await localDb.getProductPhoto('comp_A', 'prod_existing');
      assert(
        readA1 !== null &&
          readA1.mimeType === 'image/webp' &&
          resolveProductPhotoVariant(readA1) === 'legacy_96' &&
          (await readA1.blob.text()) === 'webp-a1',
        'Registo antigo sem fitMode deve continuar legível sem migração destrutiva e identificado como legacy_96'
      );
      await localDb.saveProductPhoto('comp_A', 'prod_existing', blobA2, 'image/jpeg', {
        sizePx: 320,
        fitMode: 'contain',
      });
      const batchA = await localDb.getProductPhotosForIds('comp_A', ['prod_existing', 'prod_missing']);
      assert(
        batchA.size === 1 &&
          batchA.get('prod_existing')?.mimeType === 'image/jpeg' &&
          resolveProductPhotoVariant(batchA.get('prod_existing')) === 'contain_320' &&
          batchA.get('prod_existing')?.sizePx === 320 &&
          (await batchA.get('prod_existing')!.blob.text()) === 'jpeg-a2',
        'Atualização explícita deve substituir blob anterior e marcar contain_320'
      );

      // (c) Não-interferência com modelo Product / Sync Cloud: actualizar preço/stock via saveProduct mantém fingerprint fiscal e preserva foto local
      const productBefore = engine.stores.get('products')!.rows.get('prod_existing') as unknown as Product;
      const fp1 = computeProductFingerprint(productBefore);
      const syncedCloudUpdate: Product = {
        ...productBefore,
        price: 1850,
        stockQty: 42,
        syncState: 'synced',
        synced: true,
      };
      await localDb.saveProduct(syncedCloudUpdate, 'comp_A');
      const productAfter = engine.stores.get('products')!.rows.get('prod_existing') as unknown as Product;
      const fp2 = computeProductFingerprint(productAfter);
      const photoAfterCloudSync = await localDb.getProductPhoto('comp_A', 'prod_existing');
      assert(
        fp1 !== fp2 &&
          !('photo' in productAfter) &&
          !('photoUrl' in productAfter) &&
          photoAfterCloudSync !== null &&
          (await photoAfterCloudSync.blob.text()) === 'jpeg-a2',
        'Sync Cloud de artigo deve manter modelo Product limpo e preservar a foto local intacta'
      );

      // (d) Troca e isolamento entre empresas + eliminação em cascata (produto único, lote e empresa)
      await localDb.saveProductPhoto('comp_B', 'prod_existing', blobB1, 'image/webp');
      await localDb.saveProductPhoto('comp_A', 'prod_batch_1', blobA1, 'image/webp');
      await localDb.saveProductPhoto('comp_A', 'prod_batch_2', blobA1, 'image/webp');

      const readB1 = await localDb.getProductPhoto('comp_B', 'prod_existing');
      assert(
        readB1 !== null && (await readB1.blob.text()) === 'webp-b1',
        'Empresa B deve manter a sua própria fotografia isolada da Empresa A'
      );

      await localDb.deleteProduct('prod_batch_1');
      assert(
        (await localDb.getProductPhoto('comp_A', 'prod_batch_1')) === null,
        'Eliminar artigo deve limpar a respetiva fotografia local em cascata'
      );

      await localDb.deleteProductsBatch(['prod_batch_2']);
      assert(
        (await localDb.getProductPhoto('comp_A', 'prod_batch_2')) === null,
        'Eliminar lote de artigos deve limpar fotografias em cascata'
      );

      await localDb.deleteCompanyRollback('comp_A');
      assert(
        (await localDb.getProductPhoto('comp_A', 'prod_existing')) === null &&
          (await localDb.getProductPhoto('comp_B', 'prod_existing')) !== null,
        'Rollback/remoção da Empresa A deve apagar fotos da Empresa A sem afetar Empresa B'
      );

      // Nenhum blob gravado em `meta` fallback
      assert(
        !engine.stores.get('meta')!.rows.has('__fallback_store_product_photos'),
        'Store meta nunca pode receber blobs binários de product_photos'
      );

      // (e) Falha simulada de IndexedDB (QuotaExceededError / open bloqueado) nunca lança nem bloqueia operação
      engine.setWriteError(new DOMException('QuotaExceededError', 'QuotaExceededError'));
      const failWrite = await localDb.saveProductPhoto('comp_B', 'prod_fail', blobB1, 'image/webp');
      const failBatch = await localDb.getProductPhotosForIds('comp_B', ['prod_existing']);
      const failRead = await localDb.getProductPhoto('comp_B', 'prod_existing');
      const failDel = await localDb.deleteProductPhoto('comp_B', 'prod_existing');
      assert(
        failWrite === false &&
          failBatch instanceof Map &&
          failBatch.size === 0 &&
          failRead === null &&
          failDel === false,
        'Falhas de escrita/leitura em IndexedDB devem degradar silenciosamente sem lançar exceções'
      );

      // Simula falha total de abertura do IndexedDB
      engine.closeActive();
      (globalThis as Record<string, unknown>).indexedDB = {
        open: () => {
          const req: Record<string, unknown> = {
            error: new Error('IndexedDB blocked'),
            onsuccess: null as (() => void) | null,
            onerror: null as (() => void) | null,
          };
          queueMicrotask(() => {
            (req.onerror as (() => void) | null)?.();
          });
          return req;
        },
      };
      const blockedWrite = await localDb.saveProductPhoto('comp_B', 'prod_blocked', blobB1, 'image/webp');
      const blockedRead = await localDb.getProductPhoto('comp_B', 'prod_blocked');
      const blockedBatch = await localDb.getProductPhotosForIds('comp_B', ['prod_blocked']);
      await localDb.deleteCompanyProductPhotos('comp_B');
      assert(
        blockedWrite === false && blockedRead === null && blockedBatch.size === 0,
        'Bloqueio total de abertura do IndexedDB deve retornar defaults seguros sem quebrar o runtime'
      );
    } finally {
      if (origIndexedDb === undefined) {
        delete (globalThis as Record<string, unknown>).indexedDB;
      } else {
        (globalThis as Record<string, unknown>).indexedDB = origIndexedDb;
      }
      if (origIdbKeyRange === undefined) {
        delete (globalThis as Record<string, unknown>).IDBKeyRange;
      } else {
        (globalThis as Record<string, unknown>).IDBKeyRange = origIdbKeyRange;
      }
    }
  });

  await test('5.27 Endurecimento de Fotos Locais: cabeçalhos PNG/JPEG/WebP (VP8/VP8L/VP8X), limites 6000px/25MP, falha decode, Escape/ObjectURL, falha gravação e troca rápida', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    assert(PRODUCT_PHOTO_HEADER_READ_BYTES === 65536, 'Leitura de cabeçalho deve limitar-se aos primeiros 64 KB');
    assert(PRODUCT_PHOTO_MAX_SIDE_PX === 6000, 'Limite por lado deve ser 6.000 px');
    assert(PRODUCT_PHOTO_MAX_PIXELS === 25_000_000, 'Limite de área deve ser 25 MP');

    // 1. Restrição estrita a JPEG, PNG e WebP (rejeita HEIC, GIF, AVIF, BMP, SVG)
    for (const rejectedMeta of [
      { type: 'image/heic', size: 4096, name: 'foto.heic' },
      { type: 'image/heif', size: 4096, name: 'foto.heif' },
      { type: 'image/gif', size: 4096, name: 'anim.gif' },
      { type: 'image/avif', size: 4096, name: 'foto.avif' },
      { type: 'image/bmp', size: 4096, name: 'foto.bmp' },
      { type: 'image/svg+xml', size: 4096, name: 'icon.svg' },
      { type: '', size: 4096, name: 'foto.heic' },
    ]) {
      assert(
        !validateProductPhotoFile(rejectedMeta).valid,
        `Formato ${rejectedMeta.type || rejectedMeta.name} deve ser estritamente rejeitado`
      );
    }
    for (const acceptedMeta of [
      { type: 'image/jpeg', size: 2048 },
      { type: 'image/png', size: 2048 },
      { type: 'image/webp', size: 2048 },
      { type: '', size: 2048, name: 'foto.webp' },
      { type: '', size: 2048, name: 'foto.PNG' },
    ]) {
      assert(
        validateProductPhotoFile(acceptedMeta).valid,
        `Formato ${acceptedMeta.type || acceptedMeta.name} deve ser aceite`
      );
    }

    // Builders binários de cabeçalhos reais PNG, JPEG, WebP (VP8, VP8L, VP8X)
    const makePng = (w: number, h: number): Uint8Array<ArrayBuffer> => {
      const b = new Uint8Array(32);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
      b[11] = 13; // IHDR len
      b.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
      b[16] = (w >>> 24) & 0xff;
      b[17] = (w >>> 16) & 0xff;
      b[18] = (w >>> 8) & 0xff;
      b[19] = w & 0xff;
      b[20] = (h >>> 24) & 0xff;
      b[21] = (h >>> 16) & 0xff;
      b[22] = (h >>> 8) & 0xff;
      b[23] = h & 0xff;
      return b;
    };

    const makeJpeg = (w: number, h: number, sofMarker = 0xc0): Uint8Array<ArrayBuffer> => {
      // SOI + APP0 (length 16) + SOFn (length 11)
      const b = new Uint8Array(34);
      b[0] = 0xff;
      b[1] = 0xd8; // SOI
      b[2] = 0xff;
      b[3] = 0xe0; // APP0
      b[4] = 0x00;
      b[5] = 0x10; // len 16 -> próximo marcador em 4 + 16 = 20
      b[20] = 0xff;
      b[21] = sofMarker;
      b[22] = 0x00;
      b[23] = 0x0b; // len 11
      b[24] = 0x08; // precision
      b[25] = (h >>> 8) & 0xff;
      b[26] = h & 0xff;
      b[27] = (w >>> 8) & 0xff;
      b[28] = w & 0xff;
      return b;
    };

    const makeWebpVp8 = (w: number, h: number): Uint8Array<ArrayBuffer> => {
      const b = new Uint8Array(32);
      b.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
      b.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
      b.set([0x56, 0x50, 0x38, 0x20], 12); // "VP8 "
      b[20] = 0x10; // keyframe (bit 0 = 0)
      b[23] = 0x9d;
      b[24] = 0x01;
      b[25] = 0x2a;
      b[26] = w & 0xff;
      b[27] = (w >>> 8) & 0x3f;
      b[28] = h & 0xff;
      b[29] = (h >>> 8) & 0x3f;
      return b;
    };

    const makeWebpVp8l = (w: number, h: number): Uint8Array<ArrayBuffer> => {
      const b = new Uint8Array(28);
      b.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
      b.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
      b.set([0x56, 0x50, 0x38, 0x4c], 12); // "VP8L"
      b[20] = 0x2f; // VP8L signature byte
      const bits = (((h - 1) & 0x3fff) << 14) | ((w - 1) & 0x3fff);
      b[21] = bits & 0xff;
      b[22] = (bits >>> 8) & 0xff;
      b[23] = (bits >>> 16) & 0xff;
      b[24] = (bits >>> 24) & 0xff;
      return b;
    };

    const makeWebpVp8x = (w: number, h: number): Uint8Array<ArrayBuffer> => {
      const b = new Uint8Array(32);
      b.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
      b.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
      b.set([0x56, 0x50, 0x38, 0x58], 12); // "VP8X"
      const wm1 = w - 1;
      const hm1 = h - 1;
      b[24] = wm1 & 0xff;
      b[25] = (wm1 >>> 8) & 0xff;
      b[26] = (wm1 >>> 16) & 0xff;
      b[27] = hm1 & 0xff;
      b[28] = (hm1 >>> 8) & 0xff;
      b[29] = (hm1 >>> 16) & 0xff;
      return b;
    };

    // 2. Cabeçalhos válidos PNG, JPEG (SOF0/SOF2) e WebP (VP8, VP8L, VP8X)
    const pngHdr = extractImageHeaderDimensions(makePng(1024, 768));
    assert(pngHdr?.format === 'png' && pngHdr.width === 1024 && pngHdr.height === 768, 'PNG IHDR válido deve extrair dimensões exactas');

    const jpgSof0 = extractImageHeaderDimensions(makeJpeg(1600, 1200, 0xc0));
    const jpgSof2 = extractImageHeaderDimensions(makeJpeg(1200, 900, 0xc2));
    assert(
      jpgSof0?.format === 'jpeg' &&
        jpgSof0.width === 1600 &&
        jpgSof0.height === 1200 &&
        jpgSof2?.format === 'jpeg' &&
        jpgSof2.width === 1200 &&
        jpgSof2.height === 900,
      'JPEG SOF0 e SOF2 válidos devem extrair dimensões exactas'
    );

    const vp8Hdr = extractImageHeaderDimensions(makeWebpVp8(800, 600));
    const vp8lHdr = extractImageHeaderDimensions(makeWebpVp8l(1280, 720));
    const vp8xHdr = extractImageHeaderDimensions(makeWebpVp8x(1920, 1080));
    assert(
      vp8Hdr?.format === 'webp' &&
        vp8Hdr.width === 800 &&
        vp8Hdr.height === 600 &&
        vp8lHdr?.format === 'webp' &&
        vp8lHdr.width === 1280 &&
        vp8lHdr.height === 720 &&
        vp8xHdr?.format === 'webp' &&
        vp8xHdr.width === 1920 &&
        vp8xHdr.height === 1080,
      'WebP VP8, VP8L e VP8X válidos devem extrair dimensões exactas'
    );

    // 3. Rejeição de > 25 MP, lado > 6.000 px, dimensões zero e cabeçalhos malformados/truncados
    assert(validateImageDimensions(5000, 5000).valid, 'Limite exacto de 25 MP (5000×5000) deve ser aceite');
    assert(!validateImageDimensions(5500, 5500).valid, 'Área > 25 MP (5500×5500) deve ser rejeitada');
    assert(!validateImageDimensions(6001, 100).valid, 'Largura > 6000 px deve ser rejeitada');
    assert(!validateImageDimensions(100, 6001).valid, 'Altura > 6000 px deve ser rejeitada');
    assert(!validateImageDimensions(0, 100).valid && !validateImageDimensions(100, 0).valid, 'Dimensões <= 0 devem ser rejeitadas');

    const bigPngBytes = new Uint8Array(70 * 1024);
    bigPngBytes.set(makePng(6001, 100), 0);
    let oversizedErr = '';
    try {
      await inspectAndValidateImageHeader(new Blob([bigPngBytes], { type: 'image/png' }));
    } catch (err) {
      oversizedErr = err instanceof Error ? err.message : '';
    }
    assert(oversizedErr.includes('6000 px'), 'PNG > 6000 px deve ser rejeitado nos primeiros 64 KB');

    let over25MpErr = '';
    try {
      await inspectAndValidateImageHeader(new Blob([makeWebpVp8x(5500, 5500)], { type: 'image/webp' }));
    } catch (err) {
      over25MpErr = err instanceof Error ? err.message : '';
    }
    assert(over25MpErr.includes('25 MP'), 'WebP VP8X > 25 MP deve ser rejeitado antes de decodificar');

    for (const malformedBytes of [
      new Uint8Array([0x89, 0x50, 0x4e, 0x47]), // PNG truncado
      makePng(0, 100), // PNG largura 0
      makeJpeg(100, 0), // JPEG altura 0
      new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), // JPEG sem SOF
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]), // VP8 truncado
      new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c]), // lixo binário
    ]) {
      let rejectedMalformed = false;
      try {
        await inspectAndValidateImageHeader(new Blob([malformedBytes], { type: 'image/png' }));
      } catch (err) {
        rejectedMalformed =
          err instanceof Error && err.message === UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR;
      }
      assert(rejectedMalformed, 'Cabeçalho malformado, truncado ou com dimensão zero deve falhar com mensagem segura');
    }

    // 4. Falha de decode em createImageBitmap() e bitmap malformado 0×0 pós-decode (sem fallback 1×1)
    const origCreateImageBitmap = (globalThis as Record<string, unknown>).createImageBitmap;
    const origDocument = (globalThis as Record<string, unknown>).document;
    try {
      (globalThis as Record<string, unknown>).document = {
        createElement: () => ({ width: 0, height: 0, getContext: () => null }),
      };

      // Caso A: createImageBitmap rejeita com erro nativo em inglês -> traduzido para PT
      let bitmapCalledOnOversized = false;
      (globalThis as Record<string, unknown>).createImageBitmap = async () => {
        bitmapCalledOnOversized = true;
        throw new Error('The source image could not be decoded.');
      };
      let oversizedPreDecodeBlocked = false;
      try {
        await processProductPhoto(new Blob([bigPngBytes], { type: 'image/png' }));
      } catch (err) {
        oversizedPreDecodeBlocked = err instanceof Error && err.message.includes('6000 px');
      }
      assert(
        oversizedPreDecodeBlocked && !bitmapCalledOnOversized,
        'Cabeçalho > 6000 px deve bloquear antes sequer de chamar createImageBitmap()'
      );

      let decodeErrMsg = '';
      try {
        await processProductPhoto(new Blob([makeJpeg(400, 300)], { type: 'image/jpeg' }));
      } catch (err) {
        decodeErrMsg = err instanceof Error ? err.message : '';
      }
      assert(
        decodeErrMsg === UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR,
        'Falha em createImageBitmap() deve devolver mensagem amigável em português'
      );

      // Caso B: createImageBitmap devolve 0×0 malformado -> rejeita pós-decode antes do canvas 1×1 e fecha bitmap
      let bitmapClosed = false;
      (globalThis as Record<string, unknown>).createImageBitmap = async () => ({
        width: 0,
        height: 0,
        close: () => {
          bitmapClosed = true;
        },
      });
      let postDecodeRejected = false;
      try {
        await processProductPhoto(new Blob([makeWebpVp8(300, 300)], { type: 'image/webp' }));
      } catch (err) {
        postDecodeRejected =
          err instanceof Error && err.message === UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR;
      }
      assert(
        postDecodeRejected && bitmapClosed,
        'Bitmap pós-decode com dimensões <= 0 deve ser rejeitado (sem fallback 1×1) e libertado com close()'
      );

      // Caso C: Simulação completa de canvas proporcional até 320 px (garrafa alta 600×1200 com JPEG fallback, quadrada 1000×1000 e horizontal 1600×800 em WebP)
      let mockBitmapSize = { w: 600, h: 1200 };
      let supportWebp = false;
      const drawCalls: Array<{
        fillStyle: string;
        canvasW: number;
        canvasH: number;
        args: unknown[];
      }> = [];
      (globalThis as Record<string, unknown>).createImageBitmap = async () => ({
        width: mockBitmapSize.w,
        height: mockBitmapSize.h,
        close: () => {},
      });
      (globalThis as Record<string, unknown>).document = {
        createElement: () => {
          const canvasObj = {
            width: 0,
            height: 0,
            getContext: () => ctxState,
            toBlob: (cb: (b: Blob | null) => void, mime: string) => {
              if (mime === 'image/webp' && !supportWebp) {
                cb(null);
              } else {
                cb(new Blob(['img-320-contain'], { type: mime }));
              }
            },
          };
          const ctxState = {
            fillStyle: '',
            imageSmoothingEnabled: false,
            imageSmoothingQuality: 'low',
            clearRect: () => {},
            fillRect: () => {},
            drawImage: (...args: unknown[]) => {
              drawCalls.push({
                fillStyle: ctxState.fillStyle,
                canvasW: canvasObj.width,
                canvasH: canvasObj.height,
                args,
              });
            },
          };
          return canvasObj;
        },
      };
      const processedBottle = await processProductPhoto(
        new Blob([makeJpeg(600, 1200)], { type: 'image/jpeg' })
      );
      supportWebp = true;
      mockBitmapSize = { w: 1000, h: 1000 };
      const processedSquare = await processProductPhoto(
        new Blob([makePng(1000, 1000)], { type: 'image/png' })
      );
      mockBitmapSize = { w: 1600, h: 800 };
      const processedHorizontal = await processProductPhoto(
        new Blob([makeWebpVp8(1600, 800)], { type: 'image/webp' })
      );
      assert(
        processedBottle.mimeType === 'image/jpeg' &&
          processedBottle.sizePx === 320 &&
          processedBottle.fitMode === 'contain' &&
          processedSquare.mimeType === 'image/webp' &&
          processedHorizontal.mimeType === 'image/webp' &&
          drawCalls.length === 3 &&
          drawCalls[0]!.fillStyle === '#ffffff' &&
          drawCalls[0]!.canvasW === 160 &&
          drawCalls[0]!.canvasH === 320 &&
          drawCalls[0]!.args[7] === 160 &&
          drawCalls[0]!.args[8] === 320 &&
          drawCalls[1]!.canvasW === 320 &&
          drawCalls[1]!.canvasH === 320 &&
          drawCalls[2]!.canvasW === 320 &&
          drawCalls[2]!.canvasH === 160,
        'Garrafa alta (160×320), embalagem quadrada (320×320) e foto horizontal (320×160) devem ser desenhadas proporcionalmente sem faixas extras'
      );
    } finally {
      if (origCreateImageBitmap === undefined) {
        delete (globalThis as Record<string, unknown>).createImageBitmap;
      } else {
        (globalThis as Record<string, unknown>).createImageBitmap = origCreateImageBitmap;
      }
      if (origDocument === undefined) {
        delete (globalThis as Record<string, unknown>).document;
      } else {
        (globalThis as Record<string, unknown>).document = origDocument;
      }
    }

    // 5. Verificação de contratos em frontend/app.ts: feedback parcial de falha, Escape/fecho, race no editor, IntersectionObserver visível-only e troca rápida de empresa
    const appTs = fs.readFileSync(path.resolve(process.cwd(), 'frontend/app.ts'), 'utf8');
    assert(
      appTs.includes("Artigo guardado, mas não foi possível gravar a fotografia neste dispositivo.") &&
        appTs.includes('let photoSaveFailed = false;'),
      'product-form deve exibir aviso explícito quando a foto falha mas os dados comerciais são gravados'
    );
    assert(
      appTs.includes('accept="image/jpeg,image/png,image/webp"'),
      'Input de foto no editor deve restringir seletor a JPEG, PNG e WebP'
    );
    assert(
      appTs.includes('this.editingProduct.id !== targetProductId') &&
        appTs.includes('const targetProductId = this.editingProduct.id;'),
      'select-product-photo deve validar se o editor ainda está aberto no mesmo productId após await'
    );
    const escapeBlockIdx = appTs.indexOf('if (this.editingProduct || this.editingCustomer || this.editingSupplier)');
    const escapeBlockSlice = appTs.slice(escapeBlockIdx, escapeBlockIdx + 220);
    assert(
      escapeBlockSlice.includes('this.clearEditingProductPhotoDraft()'),
      'Tecla Escape deve revogar o ObjectURL temporário via clearEditingProductPhotoDraft()'
    );
    const stockPanelIdx = appTs.indexOf("case 'open-stock-movement-panel':");
    const stockPanelSlice = appTs.slice(stockPanelIdx, stockPanelIdx + 900);
    assert(
      stockPanelSlice.includes('this.clearEditingProductPhotoDraft()'),
      'open-stock-movement-panel deve limpar o rascunho de foto ao fechar o editor'
    );
    const scheduleIdx = appTs.indexOf('private scheduleTouchCatalogPhotoLoad(');
    const scheduleSlice = appTs.slice(scheduleIdx, scheduleIdx + 4000);
    assert(
      scheduleSlice.includes('this.ensureProductPhotosLoaded(productIds, targetCompanyId)') &&
        scheduleSlice.includes('expectedCompanyId?: string') &&
        scheduleSlice.includes('if (this.activeCompany.id === targetCompanyId)') &&
        scheduleSlice.includes('this.applyLoadedPhotoToDomSlot(') &&
        !scheduleSlice.includes('remainingBatch'),
      'Carregamento Touch deve validar empresa activa, atualizar slot DOM directamente sem re-render e não carregar catálogo fechado em cadeia'
    );
    assert(
      appTs.includes('this.scheduleVisibleTouchPhotoObserver()') &&
        appTs.includes('new IntersectionObserver(') &&
        appTs.includes('id="pos-touch-catalog-scroll"'),
      'Catálogo Touch deve usar IntersectionObserver pós-paint apenas para os produtos visíveis/abertos na tela'
    );
  });

  await test('5.28 Trial Anónimo por Terminal (72h ou 10 docs), Anti-Bypass Google/Firestore, 2.ª Empresa, Modo Produção e Bloqueio Não-Destrutivo', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const baseStartIso = '2026-12-01T08:00:00.000Z';
    const mkAnonCompany = (id: string, createdAtIso = baseStartIso) => ({
      id,
      normalizedNif: '5003069940',
      profile: {
        ...JAIMONA_COMPANY,
        legalName: 'Comercial Esperança Lda',
        shortName: 'Esperança',
        nif: '5003069940',
      },
      status: 'active' as const,
      plan: {
        planTier: 'FREE' as const,
        commercialActive: false,
        maxUsers: null,
        maxInvoicesPerMonth: null,
        updatedAtIso: createdAtIso,
      },
      baseSequence: 0,
      allowManagerCancel: false,
      synced: false,
      createdAtIso,
      updatedAtIso: createdAtIso,
    });

    const compAnon = mkAnonCompany('comp_trial_1', baseStartIso);
    const baseTrial: AnonymousTerminalTrialRecord = {
      anonTrialStartedAtIso: baseStartIso,
      anonDocumentsCount: 0,
      anonTrialCompanyId: compAnon.id,
      maxObservedIso: baseStartIso,
      updatedAtIso: baseStartIso,
    };

    // 1. Estado inicial ACTIVE (72h / 10 docs)
    const evalActive = evaluateTerminalAnonymousTrial({
      company: compAnon,
      trial: baseTrial,
      authUser: null,
      nowIso: '2026-12-01T12:00:00.000Z',
    });
    assert(
      evalActive.stage === 'ACTIVE' &&
        !evalActive.isExpired &&
        !evalActive.isWarning &&
        !evalActive.isOfficiallyRegistered &&
        evalActive.maxHours === ANON_TRIAL_MAX_HOURS &&
        evalActive.maxDocuments === ANON_TRIAL_MAX_DOCUMENTS &&
        evalActive.remainingDocuments === 10 &&
        evalActive.remainingHours > 67,
      '1.ª empresa anónima deve arrancar imediatamente em estado ACTIVE com limite de 72h / 10 docs'
    );

    // 2. Aviso preventivo quando restam <= 24h OU <= 3 documentos
    const evalWarnByTime = evaluateTerminalAnonymousTrial({
      company: compAnon,
      trial: baseTrial,
      authUser: null,
      nowIso: '2026-12-03T09:00:00.000Z', // +49h -> restam 23h
    });
    assert(
      evalWarnByTime.stage === 'WARNING' &&
        evalWarnByTime.isWarning &&
        !evalWarnByTime.isExpired &&
        evalWarnByTime.warningMessage === ANON_TRIAL_WARNING_MESSAGE,
      'Deve mostrar aviso preventivo exacto quando restam <= 24h'
    );

    const evalWarnByDocs = evaluateTerminalAnonymousTrial({
      company: compAnon,
      trial: { ...baseTrial, anonDocumentsCount: 7 },
      authUser: null,
      nowIso: '2026-12-01T10:00:00.000Z',
    });
    assert(
      evalWarnByDocs.stage === 'WARNING' &&
        evalWarnByDocs.remainingDocuments === 3 &&
        evalWarnByDocs.warningMessage === ANON_TRIAL_WARNING_MESSAGE,
      'Deve mostrar aviso preventivo exacto quando restam <= 3 documentos (7/10 emitidos)'
    );

    // 3. Expiração ao atingir 10 documentos OU 72 horas (o que vencer primeiro)
    const evalExpiredDocs = evaluateTerminalAnonymousTrial({
      company: compAnon,
      trial: { ...baseTrial, anonDocumentsCount: 10 },
      authUser: null,
      nowIso: '2026-12-01T10:00:00.000Z',
    });
    assert(
      evalExpiredDocs.stage === 'EXPIRED' &&
        evalExpiredDocs.isExpired &&
        evalExpiredDocs.expiredReason === 'DOCUMENTS_10' &&
        Boolean(evalExpiredDocs.blockingMessage),
      'Ao atingir 10 documentos efectivos sem Google deve expirar imediatamente por DOCUMENTS_10'
    );

    const expiredTimeTrial: AnonymousTerminalTrialRecord = {
      ...baseTrial,
      anonDocumentsCount: 2,
      maxObservedIso: '2026-12-04T09:00:00.000Z', // +73h observadas
    };
    const evalExpiredTime = evaluateTerminalAnonymousTrial({
      company: compAnon,
      trial: expiredTimeTrial,
      authUser: null,
      nowIso: '2026-12-04T09:00:00.000Z',
    });
    assert(
      evalExpiredTime.stage === 'EXPIRED' &&
        evalExpiredTime.isExpired &&
        evalExpiredTime.expiredReason === 'TIME_72H',
      'Ao atingir 72 horas sem Google deve expirar imediatamente por TIME_72H'
    );

    // 4. Protecção contra recuo do relógio (monotonicidade por maxObservedIso)
    const mergedAfterRollback = mergeTerminalTrialRecords(
      expiredTimeTrial,
      null,
      '2026-12-01T09:00:00.000Z'
    );
    const evalAfterRollback = evaluateTerminalAnonymousTrial({
      company: compAnon,
      trial: mergedAfterRollback,
      authUser: null,
      nowIso: '2026-12-01T09:00:00.000Z',
    });
    assert(
      evalAfterRollback.isExpired && evalAfterRollback.expiredReason === 'TIME_72H',
      'Recuar o relógio do dispositivo após 72h não deve reabrir o período inicial (maxObservedIso monotónico)'
    );

    // 5. Anti-bypass rigoroso: manipulação local sem sessão Google verificada + confirmação Firestore não desbloqueia
    const spoofedLocalCompany = {
      ...compAnon,
      ownerUid: 'uid_spoofed',
      ownerEmail: 'spoof@gmail.com',
      synced: true,
    };
    const spoofedTrial: AnonymousTerminalTrialRecord = {
      ...expiredTimeTrial,
      registeredUid: 'uid_spoofed',
      registeredAtIso: '2026-12-02T00:00:00.000Z',
    };
    assert(
      !evaluateTerminalAnonymousTrial({
        company: spoofedLocalCompany,
        trial: spoofedTrial,
        authUser: null,
        nowIso: '2026-12-04T09:00:00.000Z',
      }).isOfficiallyRegistered &&
        !isCompanyOfficiallyGoogleRegistered({
          company: {
            ...spoofedLocalCompany,
            cloudRegistrationConfirmedAtIso: '2026-12-04T10:00:00.000Z',
            cloudRegistrationConfirmedUid: 'uid_spoofed',
          },
          authUser: { uid: 'uid_spoofed', email: 'spoof@gmail.com', emailVerified: false },
        }).isOfficiallyRegistered &&
        !isCompanyOfficiallyGoogleRegistered({
          company: spoofedLocalCompany, // falta cloudRegistrationConfirmedAtIso / Uid
          authUser: { uid: 'uid_spoofed', email: 'spoof@gmail.com', emailVerified: true },
        }).isOfficiallyRegistered,
      'Bypass local ou conta com emailVerified=false ou sem confirmação real na Cloud nunca pode activar a empresa'
    );

    // Activação legítima: Google verificado + confirmação Cloud -> REGISTERED não-destrutivo
    const officiallyConfirmedCompany = {
      ...spoofedLocalCompany,
      ownerUid: 'uid_google_ok',
      cloudRegistrationConfirmedUid: 'uid_google_ok',
      cloudRegistrationConfirmedAtIso: '2026-12-04T10:05:00.000Z',
    };
    const evalRegistered = evaluateTerminalAnonymousTrial({
      company: officiallyConfirmedCompany,
      trial: evalExpiredDocs.usedDocuments > 0 ? { ...baseTrial, anonDocumentsCount: 10 } : baseTrial,
      authUser: { uid: 'uid_google_ok', email: 'owner@empresa.ao', emailVerified: true },
      nowIso: '2026-12-04T10:06:00.000Z',
    });
    assert(
      evalRegistered.stage === 'REGISTERED' &&
        evalRegistered.isOfficiallyRegistered &&
        !evalRegistered.isExpired &&
        !evalRegistered.requiresGoogleAuthForProduction,
      'Sessão Google verificada + confirmação Cloud deve desbloquear para REGISTERED preservando dados locais'
    );

    // 6. Persistência real IndexedDB + localStorage, 1.ª empresa anónima, bloqueio 2.ª empresa e bloqueio Modo Produção
    const origIndexedDb = (globalThis as Record<string, unknown>).indexedDB;
    const origIdbKeyRange = (globalThis as Record<string, unknown>).IDBKeyRange;
    const origWindow = (globalThis as Record<string, unknown>).window;
    const lsMap = new Map<string, string>();
    const fakeLocalStorage = {
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsMap.set(k, String(v));
      },
      removeItem: (k: string) => {
        lsMap.delete(k);
      },
    };
    const createDomList = (names: () => string[]) => ({
      contains: (n: string) => names().includes(n),
      get length() {
        return names().length;
      },
      item: (i: number) => names()[i] ?? null,
    });
    const storeNames = [
      'meta',
      'settings',
      'products',
      'customers',
      'invoices',
      'drafts',
      'companies',
      'company_members',
      'company_roles',
      'security_audit_logs',
      'sync_queue',
      'cash_sessions',
      'cash_movements',
      'stock_movements',
      'suppliers',
      'purchases',
      'product_photos',
    ];
    type TrialStoreDef = {
      keyPath: string;
      rows: Map<string, Record<string, unknown>>;
      indexes: Map<string, { keyPath: string; unique: boolean }>;
    };
    const memStores = new Map<string, TrialStoreDef>();
    for (const s of storeNames) {
      memStores.set(s, {
        keyPath: s === 'meta' ? 'key' : 'id',
        rows: new Map(),
        indexes: new Map(
          s === 'meta'
            ? []
            : s === 'product_photos'
              ? [['by_company', { keyPath: 'companyId', unique: false }]]
              : [['by_company', { keyPath: 'companyId', unique: false }]]
        ),
      });
    }
    const makeReq = <T>() => ({
      result: undefined as unknown as T,
      error: null as unknown,
      onsuccess: null as ((ev?: unknown) => void) | null,
      onerror: null as ((ev?: unknown) => void) | null,
      onupgradeneeded: null as ((ev?: unknown) => void) | null,
      onblocked: null as ((ev?: unknown) => void) | null,
      transaction: null as unknown,
    });
    const wrapTx = (mode: 'readonly' | 'readwrite') => {
      const tx: Record<string, unknown> = {
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onabort: null as (() => void) | null,
        objectStore: (storeName: string) => {
          const def = memStores.get(storeName);
          if (!def) throw new Error(`Store inexistente: ${storeName}`);
          return {
            indexNames: createDomList(() => Array.from(def.indexes.keys())),
            createIndex: (name: string, keyPath: string, opts?: { unique?: boolean }) => {
              def.indexes.set(name, { keyPath, unique: Boolean(opts?.unique) });
            },
            get: (key: string) => {
              const r = makeReq<unknown>();
              queueMicrotask(() => {
                r.result = def.rows.get(String(key));
                (r.onsuccess as (() => void) | null)?.();
              });
              return r;
            },
            getAll: (query?: { value?: string }) => {
              const r = makeReq<unknown[]>();
              queueMicrotask(() => {
                const all = Array.from(def.rows.values());
                r.result = query?.value !== undefined
                  ? all.filter((row) => String(row[def.keyPath]) === String(query.value))
                  : all;
                (r.onsuccess as (() => void) | null)?.();
              });
              return r;
            },
            put: (val: Record<string, unknown>) => {
              if (mode === 'readonly') throw new Error('ReadOnly');
              const pk = String(val[def.keyPath]);
              def.rows.set(pk, val);
              const r = makeReq<string>();
              queueMicrotask(() => {
                r.result = pk;
                (r.onsuccess as (() => void) | null)?.();
              });
              return r;
            },
            delete: (key: string) => {
              if (mode === 'readonly') throw new Error('ReadOnly');
              def.rows.delete(String(key));
              const r = makeReq<undefined>();
              queueMicrotask(() => {
                (r.onsuccess as (() => void) | null)?.();
              });
              return r;
            },
            index: (idxName: string) => {
              const idx = def.indexes.get(idxName);
              if (!idx) throw new Error(`Index inexistente: ${idxName}`);
              return {
                getAll: (query?: { value?: string }) => {
                  const r = makeReq<unknown[]>();
                  queueMicrotask(() => {
                    const all = Array.from(def.rows.values());
                    r.result = query?.value !== undefined
                      ? all.filter((row) => String(row[idx.keyPath]) === String(query.value))
                      : all;
                    (r.onsuccess as (() => void) | null)?.();
                  });
                  return r;
                },
                getAllKeys: (query?: { value?: string }) => {
                  const r = makeReq<string[]>();
                  queueMicrotask(() => {
                    const matched: string[] = [];
                    for (const [pk, row] of def.rows.entries()) {
                      if (query?.value === undefined || String(row[idx.keyPath]) === String(query.value)) {
                        matched.push(pk);
                      }
                    }
                    r.result = matched;
                    (r.onsuccess as (() => void) | null)?.();
                  });
                  return r;
                },
              };
            },
          };
        },
      };
      queueMicrotask(() => {
        (tx.oncomplete as (() => void) | null)?.();
      });
      return tx;
    };
    (globalThis as Record<string, unknown>).IDBKeyRange = {
      only: (v: unknown) => ({ value: v }),
    };
    (globalThis as Record<string, unknown>).indexedDB = {
      open: (_name: string, requestedVersion = 2) => {
        const req = makeReq<Record<string, unknown>>();
        queueMicrotask(() => {
          req.result = {
            version: requestedVersion,
            objectStoreNames: createDomList(() => Array.from(memStores.keys())),
            onversionchange: null,
            onclose: null,
            close: () => {},
            transaction: (_names: string | string[], mode: 'readonly' | 'readwrite' = 'readonly') =>
              wrapTx(mode),
          };
          (req.onsuccess as (() => void) | null)?.();
        });
        return req;
      },
    };
    (globalThis as Record<string, unknown>).window = {
      ...(typeof origWindow === 'object' && origWindow ? (origWindow as Record<string, unknown>) : {}),
      localStorage: fakeLocalStorage,
    };

    try {
      await localDb.resetTerminalAnonTrialForTests();

      // 6a. 1.ª empresa local arranca imediatamente sem Google
      const firstComp = await registerNewCompanyLocal({
        legalName: 'Kwanza Mercado Inicial Lda',
        shortName: 'Kwanza Mercado',
        nif: '5417012233',
        taxRegime: 'GERAL',
        agtEnvironment: 'SIMULACAO',
        cityCountry: 'Luanda, Angola',
        termsAccepted: true,
      });
      const storedMetaTrial = memStores.get('meta')?.rows.get(ANON_TRIAL_META_KEY)?.value as
        | AnonymousTerminalTrialRecord
        | undefined;
      const storedLsTrial = readTerminalTrialFromLocalStorage();
      assert(
        Boolean(firstComp.id) &&
          storedMetaTrial?.anonTrialCompanyId === firstComp.id &&
          storedLsTrial?.anonTrialCompanyId === firstComp.id &&
          lsMap.has(ANON_TRIAL_LOCALSTORAGE_KEY) &&
          storedMetaTrial?.anonDocumentsCount === 0,
        '1.ª empresa anónima deve persistir o marco inicial em IndexedDB (meta) e localStorage'
      );

      // 6b. 2.ª empresa sem Google é bloqueada no domínio e em registerNewCompanyLocal
      const secondGateBlocked = canStartAdditionalCompanyOnTerminal({
        existingCompaniesCount: 1,
        trial: storedMetaTrial || null,
        authUser: null,
      });
      let secondAnonRejected = false;
      try {
        await registerNewCompanyLocal({
          legalName: 'Segunda Empresa Sem Google Lda',
          shortName: 'Segunda Empresa',
          nif: '5417099988',
          taxRegime: 'GERAL',
          agtEnvironment: 'SIMULACAO',
          cityCountry: 'Luanda, Angola',
          termsAccepted: true,
        });
      } catch (err) {
        secondAnonRejected = err instanceof Error && err.message.includes('Google');
      }
      assert(
        !secondGateBlocked.allowed && secondAnonRejected,
        'Criar 2.ª empresa no mesmo terminal sem conta Google deve ser estritamente bloqueado'
      );

      // 6c. Contagem real de 10 documentos no terminal leva a expiração
      for (let i = 0; i < 10; i++) {
        await localDb.incrementTerminalAnonTrialDocument(
          firstComp.id,
          `2026-12-01T11:0${i % 10}:00.000Z`
        );
      }
      const afterTenDocs = await localDb.getTerminalAnonTrial('2026-12-01T11:30:00.000Z');
      const afterTenLs = readTerminalTrialFromLocalStorage();
      assert(
        afterTenDocs?.anonDocumentsCount === 10 && afterTenLs?.anonDocumentsCount === 10,
        'Contador de documentos efectivos deve sincronizar entre IndexedDB e localStorage'
      );

      // 6d. Modo Produção AGT exige conta Google e confirmação oficial Cloud
      let prodBlockedWithoutGoogle = false;
      try {
        await localDb.saveSettings(
          {
            companyId: firstComp.id,
            company: {
              ...firstComp.profile,
              agtEnvironment: 'PRODUCAO',
            },
            defaultCashier: '01',
            defaultOperator: '001',
            defaultFormat: 'POS',
            defaultDocType: 'FR',
            defaultNotes: '',
            autoPrintOnEmit: false,
            hidePromotionalFooter: false,
            allowCashierPriceEdit: false,
            agtEnvironment: 'PRODUCAO',
            updatedAtIso: '2026-12-01T11:35:00.000Z',
          },
          firstComp.id
        );
      } catch (err) {
        prodBlockedWithoutGoogle =
          err instanceof Error && err.message.includes('Modo Produção (AGT)');
      }
      assert(
        prodBlockedWithoutGoogle,
        'Activar Modo Produção (AGT) sem registo oficial Google/Cloud deve ser bloqueado'
      );

      // 6e. Com conta Google autenticada, criar 2.ª empresa funciona sem apagar a 1.ª
      const secondWithGoogle = await registerNewCompanyLocal({
        legalName: 'Segunda Empresa Google Lda',
        shortName: 'Segunda Google',
        nif: '5417099988',
        taxRegime: 'GERAL',
        agtEnvironment: 'SIMULACAO',
        cityCountry: 'Luanda, Angola',
        ownerUid: 'uid_google_real',
        ownerEmail: 'dono@empresa.ao',
        hasVerifiedGoogleAuth: true,
        termsAccepted: true,
      });
      await localDb.markTerminalAnonTrialRegistered({
        uid: 'uid_google_real',
        email: 'dono@empresa.ao',
        companyId: firstComp.id,
        confirmedAtIso: '2026-12-01T12:00:00.000Z',
      });
      const companiesAfter = memStores.get('companies')?.rows;
      assert(
        Boolean(secondWithGoogle.id) &&
          Boolean(companiesAfter?.has(firstComp.id)) &&
          Boolean(companiesAfter?.has(secondWithGoogle.id)),
        '2.ª empresa com Google autenticado deve ser permitida mantendo intacta a 1.ª empresa'
      );
    } finally {
      if (origIndexedDb === undefined) {
        delete (globalThis as Record<string, unknown>).indexedDB;
      } else {
        (globalThis as Record<string, unknown>).indexedDB = origIndexedDb;
      }
      if (origIdbKeyRange === undefined) {
        delete (globalThis as Record<string, unknown>).IDBKeyRange;
      } else {
        (globalThis as Record<string, unknown>).IDBKeyRange = origIdbKeyRange;
      }
      if (origWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = origWindow;
      }
    }

    // 7. Contratos UI (Banner preventivo, Modal bloqueante sem fechar, SAF-T/consulta livres, 2.ª empresa)
    const warnBannerHtml = renderAnonymousTrialBanner({
      evaluation: evalWarnByDocs,
      isOnline: true,
      isSignedIn: false,
      isSyncing: false,
    });
    assert(
      warnBannerHtml.includes('data-trial-banner="warning"') &&
        warnBannerHtml.includes(ANON_TRIAL_WARNING_MESSAGE) &&
        warnBannerHtml.includes('data-action="trial-continue-google"') &&
        warnBannerHtml.includes('Continuar com Google'),
      'Aviso preventivo deve mostrar mensagem obrigatória e botão Continuar com Google'
    );

    const blockingDesktopHtml = renderAnonymousTrialBlockingPanel({
      evaluation: evalExpiredDocs,
      isOnline: true,
      isSignedIn: false,
      isSyncing: false,
      isMobile: false,
    });
    assert(
      blockingDesktopHtml.includes('data-trial-blocking-modal="true"') &&
        blockingDesktopHtml.includes('data-action="trial-continue-google"') &&
        blockingDesktopHtml.includes('Continuar com Google') &&
        blockingDesktopHtml.includes('Histórico & SAF-T AO') &&
        !blockingDesktopHtml.includes('data-action="close-') &&
        !blockingDesktopHtml.includes('>Fechar<'),
      'Bloqueio Desktop ao expirar não deve ter botão de fechar e deve manter Histórico & SAF-T AO acessíveis'
    );

    const newCompBlockedHtml = renderNewCompanyModal({
      errorMessage: null,
      isSubmitting: false,
      isSignedIn: false,
      requiresGoogleSignIn: true,
      blockReason: 'Para criar uma segunda empresa neste terminal, inicie sessão com a sua conta Google.',
    });
    assert(
      newCompBlockedHtml.includes('Conta Google obrigatória para nova empresa') &&
        newCompBlockedHtml.includes('data-action="trial-continue-google"'),
      'Modal de nova empresa deve exigir conta Google quando já existe empresa inicial no terminal'
    );

    const mobileSaleBlockedHtml = renderMobileOperationalView({
      activeCompany: compAnon,
      settings: {
        companyId: compAnon.id,
        company: compAnon.profile,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS',
        defaultDocType: 'FR',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: baseStartIso,
      },
      companyMasterDraftProfile: null,
      companyMasterDraftSettings: null,
      companyMasterSection: 'ALL',
      companySeries: [],
      canManageCompanySettings: true,
      companyFormError: null,
      companyFormSavedNotice: false,
      showRequestAgtSeriesForm: false,
      confirmFinalizeSeriesId: null,
      agtSeriesErrorMessage: null,
      agtSeriesSuccessMessage: null,
      showEstablishmentForm: false,
      editingEstablishment: null,
      establishmentError: null,
      showWarehouseForm: false,
      editingWarehouse: null,
      warehouseError: null,
      isOnline: true,
      user: null,
      mobileTab: 'SALE',
      mobileCheckoutStep: 'CART',
      cart: [],
      products: [],
      customers: [],
      invoices: [],
      selectedCustomerId: '999999999',
      docType: 'FR',
      paymentMethod: 'Dinheiro',
      amountReceivedInput: '',
      mobileSearchQuery: '',
      mobileProductSearchInput: '',
      lastEmittedInvoice: null,
      showQuickProductModal: false,
      showQuickCustomerModal: false,
      showQuickCompanyModal: false,
      showCustomerPickerModal: false,
      editingMobileProduct: null,
      editingCustomer: null,
      editingCustomerCreditLimitInput: '',
      showCustomerAdvancedFields: false,
      mobileCustomerModalMode: 'QUICK',
      canEditExistingCustomers: false,
      quickCustomerDraft: {
        name: '',
        nif: '',
        phone: '',
        address: '',
        locality: '',
      },
      operator: '001',
      trialEvaluation: evalExpiredDocs,
      requiresGoogleSignInForNewCompany: true,
    });
    assert(
      mobileSaleBlockedHtml.includes('data-trial-blocking-modal="true"') &&
        mobileSaleBlockedHtml.includes('data-action="mobile-tab-docs"') &&
        mobileSaleBlockedHtml.includes('data-action="mobile-open-saft"'),
      'Aba Vender Mobile quando expirada deve exibir bloqueio persistente com acesso a Documentos e SAF-T AO'
    );

    const mobileDocsWhenExpiredHtml = renderMobileOperationalView({
      activeCompany: compAnon,
      settings: {
        companyId: compAnon.id,
        company: compAnon.profile,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS',
        defaultDocType: 'FR',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: baseStartIso,
      },
      companyMasterDraftProfile: null,
      companyMasterDraftSettings: null,
      companyMasterSection: 'ALL',
      companySeries: [],
      canManageCompanySettings: true,
      companyFormError: null,
      companyFormSavedNotice: false,
      showRequestAgtSeriesForm: false,
      confirmFinalizeSeriesId: null,
      agtSeriesErrorMessage: null,
      agtSeriesSuccessMessage: null,
      showEstablishmentForm: false,
      editingEstablishment: null,
      establishmentError: null,
      showWarehouseForm: false,
      editingWarehouse: null,
      warehouseError: null,
      isOnline: true,
      user: null,
      mobileTab: 'DOCS',
      mobileCheckoutStep: 'CART',
      cart: [],
      products: [],
      customers: [],
      invoices: [],
      selectedCustomerId: '999999999',
      docType: 'FR',
      paymentMethod: 'Dinheiro',
      amountReceivedInput: '',
      mobileSearchQuery: '',
      mobileProductSearchInput: '',
      lastEmittedInvoice: null,
      showQuickProductModal: false,
      showQuickCustomerModal: false,
      showQuickCompanyModal: false,
      showCustomerPickerModal: false,
      editingMobileProduct: null,
      editingCustomer: null,
      editingCustomerCreditLimitInput: '',
      showCustomerAdvancedFields: false,
      mobileCustomerModalMode: 'QUICK',
      canEditExistingCustomers: false,
      quickCustomerDraft: {
        name: '',
        nif: '',
        phone: '',
        address: '',
        locality: '',
      },
      operator: '001',
      trialEvaluation: evalExpiredDocs,
      requiresGoogleSignInForNewCompany: true,
    });
    assert(
      mobileDocsWhenExpiredHtml.includes('data-trial-banner="expired"') &&
        !mobileDocsWhenExpiredHtml.includes('data-trial-blocking-modal="true"'),
      'Aba Documentos & SAF-T AO no Mobile deve permanecer 100% desbloqueada mesmo após expiração'
    );

    const wizardCompanyBlockedHtml = renderQuickOnboardingModal({
      mode: 'WIZARD',
      step: 'COMPANY',
      hasActiveCompany: true,
      activeCompany: compAnon,
      settings: {
        companyId: compAnon.id,
        company: compAnon.profile,
        defaultCashier: '01',
        defaultOperator: '001',
        defaultFormat: 'POS',
        defaultDocType: 'FR',
        defaultNotes: '',
        autoPrintOnEmit: false,
        hidePromotionalFooter: false,
        allowCashierPriceEdit: false,
        updatedAtIso: baseStartIso,
      },
      productsCount: 0,
      customersCount: 1,
      openCashSession: null,
      isSignedIn: false,
      isOnline: true,
      showCreateCompanyForm: true,
      isCreatingCompany: false,
      companyFormError: null,
      productBatch: null,
      productDuplicateMode: 'SKIP',
      productDefaultIvaRate: 14,
      productPreviewFilter: 'ALL',
      productPreviewPage: 1,
      productImportError: null,
      productImportNotice: null,
      isCommittingProducts: false,
      lastUndoableProductImport: null,
      customerBatch: null,
      customerDuplicateMode: 'SKIP',
      customerPreviewFilter: 'ALL',
      customerPreviewPage: 1,
      customerImportError: null,
      customerImportNotice: null,
      isCommittingCustomers: false,
      lastUndoableCustomerImport: null,
      cashPrinterError: null,
      cashPrinterNotice: null,
      canCreateCompany: true,
      canManageProducts: true,
      canImportCustomers: true,
      canManageSettings: true,
      canOperateCash: true,
      requiresGoogleSignInForNewCompany: true,
      newCompanyBlockReason: 'Inicie sessão com Google para criar outra empresa.',
    });
    assert(
      wizardCompanyBlockedHtml.includes('data-action="trial-continue-google"'),
      'Assistente rápido ao criar 2.ª empresa sem Google deve exigir autenticação Google'
    );

    // 8. Contratos estáticos em frontend/app.ts e cloudSync.ts:
    // pré-visualização/rascunho não incrementam contador; activação não abre modal de plano pago
    const appTs = fs.readFileSync(path.resolve(process.cwd(), 'frontend/app.ts'), 'utf8');
    const previewIdx = appTs.indexOf('private buildLivePreviewInvoice(');
    const previewSlice = appTs.slice(previewIdx, previewIdx + 2200);
    const testPrintIdx = appTs.indexOf("case 'quick-wizard-test-print':");
    const testPrintSlice = appTs.slice(testPrintIdx, testPrintIdx + 2200);
    const emitIdx = appTs.indexOf('private async emitCurrentInvoice(');
    const syncIdx = appTs.indexOf('private async syncAllWithCloud(', emitIdx);
    const emitSlice = appTs.slice(emitIdx, syncIdx > emitIdx ? syncIdx : emitIdx + 18000);
    const ncIdx = appTs.indexOf('private async submitCreditNoteForm(');
    const ncSlice = appTs.slice(ncIdx, ncIdx + 16000);
    assert(
      !previewSlice.includes('incrementTerminalAnonTrialDocument') &&
        !testPrintSlice.includes('incrementTerminalAnonTrialDocument') &&
        emitSlice.includes('incrementTerminalAnonTrialDocument') &&
        ncSlice.includes('incrementTerminalAnonTrialDocument') &&
        appTs.includes('await this.syncAllWithCloud(false);'),
      'Apenas emissões reais (emitCurrentInvoice / submitCreditNoteForm) devem incrementar documentos anónimos, nunca pré-visualizações/rascunhos; activação Google não deve abrir modal comercial'
    );
  });

  await test('5.29 VITRONIS Dev Sandbox: Dataset completo ponta-a-ponta, PINs RBAC, Air-Gap Cloud e exclusão estrita de Produção', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const ds = buildDevSandboxDataset('2026-12-11T10:00:00.000Z');

    // 1. Identidade institucional & configurações de simulação
    assert(
      ds.company.id === DEV_SANDBOX_COMPANY_ID &&
        ds.company.isDevSandbox === true &&
        ds.company.profile.nif === DEV_SANDBOX_NIF &&
        ds.company.profile.agtEnvironment === 'SIMULACAO' &&
        ds.company.synced === false &&
        isDevSandboxCompany(ds.company) &&
        isDevSandboxCompanyId(ds.company.id),
      'Empresa VITRONIS Dev Sandbox deve ter ID, flag isDevSandbox, NIF e ambiente SIMULACAO isolados'
    );
    assert(
      (ds.company.profile.establishments?.length || 0) >= 2 &&
        (ds.company.profile.warehouses?.length || 0) >= 2,
      'Sandbox deve incluir matriz + filial e respectivos armazéns'
    );

    // 2. Equipa RBAC (Proprietário, Caixa, Gerente) e hashes PBKDF2-SHA256 dos PINs de teste
    assert(ds.members.length === 3, 'Sandbox deve incluir 3 operadores RBAC (Proprietário, Caixa, Gerente)');
    const rolesSet = new Set(ds.members.map((m) => m.role));
    assert(
      rolesSet.has('owner') && rolesSet.has('cashier') && rolesSet.has('manager'),
      'Sandbox deve incluir perfis owner, cashier e manager'
    );
    assert(
      DEV_SANDBOX_TEST_PINS.owner === '123654' &&
        DEV_SANDBOX_TEST_PINS.cashier === '123654' &&
        DEV_SANDBOX_TEST_PINS.manager === '123654' &&
        validatePinFormat('123654').valid,
      'PIN único de desenvolvimento deve ser exactamente 123654 (6 dígitos) para todos os perfis'
    );
    const unifiedDevHash = await hashMemberPin('123654');
    assert(
      (await verifyMemberPinHash(DEV_SANDBOX_TEST_PINS.owner, unifiedDevHash)) &&
        (await verifyMemberPinHash(DEV_SANDBOX_TEST_PINS.cashier, unifiedDevHash)) &&
        (await verifyMemberPinHash(DEV_SANDBOX_TEST_PINS.manager, unifiedDevHash)),
      'PIN único 123654 do Sandbox deve validar deterministicamente via PBKDF2-SHA256 para todos os operadores'
    );

    // 3. Catálogo multi-taxa + IDs das 4 fotos locais
    const prodIds = new Set(ds.products.map((p) => p.id));
    for (const photoProdId of DEV_SANDBOX_PHOTO_PRODUCT_IDS) {
      assert(prodIds.has(photoProdId), `Produto com foto ${photoProdId} deve existir no Sandbox`);
    }
    const taxRates = new Set(ds.products.map((p) => p.ivaRate));
    assert(
      taxRates.has(14) && taxRates.has(5) && taxRates.has(1) && taxRates.has(0),
      'Catálogo do Sandbox deve cobrir taxas 14%, 5%, 1% e 0% (isento)'
    );
    assert(
      ds.products
        .filter((p) => p.ivaRate === 0)
        .every(
          (p) =>
            Boolean(p.exemptionCode && p.exemptionCode.trim()) &&
            Boolean(p.exemptionReason && p.exemptionReason.trim())
        ),
      'Produtos isentos (IVA 0%) no Sandbox devem possuir código e motivo de isenção válidos'
    );

    // 4. Clientes (Consumidor Final, Empresa, Particular, Estrangeiro), Fornecedores, Compras, Séries, Facturas e Caixa
    const custTypes = new Set(ds.customers.map((c) => c.customerType));
    assert(
      custTypes.has('CONSUMIDOR_FINAL') &&
        custTypes.has('EMPRESA') &&
        custTypes.has('PARTICULAR') &&
        custTypes.has('ESTRANGEIRO'),
      'Sandbox deve incluir clientes Consumidor Final, Empresa, Particular e Estrangeiro'
    );
    assert(ds.suppliers.length >= 1 && ds.purchases.length >= 1, 'Sandbox deve incluir fornecedores e compras');
    assert(
      ds.series.some((s) => s.documentType === 'FR' && (s.status === 'U' || s.status === 'A')) &&
        ds.series.some((s) => s.documentType === 'FA' && (s.status === 'A' || s.status === 'U')),
      'Sandbox deve possuir séries FR e FA activas em modo simulação'
    );
    assert(
      ds.invoices.some(
        (i) => i.docType === 'FR' && i.status === 'issued' && Boolean(i.saftHash4 && i.saftHashFull)
      ) &&
        ds.invoices.some((i) => i.docType === 'FP' && Boolean(i.saftHash4 && i.saftHashFull)),
      'Sandbox deve incluir Factura-Recibo e Proforma com hashes fiscais'
    );
    assert(
      ds.cashSessions.some((cs) => cs.status === 'open') &&
        ds.cashMovements.length >= 1 &&
        ds.stockMovements.length >= 1,
      'Sandbox deve incluir turno de caixa aberto e movimentos de caixa/stock'
    );

    // 5. Cloud Air-Gap & Protecção Comercial
    assert(
      canCompanySyncCloudData(ds.company) === false,
      'Sandbox nunca pode ser elegível para sincronização com a Firestore de Produção'
    );
    assert(
      hasPaidCommercialEntitlement(ds.company) === true,
      'Sandbox deve ter acesso completo local sem modais comerciais nem bloqueios'
    );

    // 6. Runtime Gate estrito (Dev vs Produção)
    assert(
      isDevSandboxRuntime({ isViteDev: true }) === true &&
        isDevSandboxRuntime({ hostname: 'ais-dev-demo123.run.app' }) === true &&
        isDevSandboxRuntime({ hostname: 'localhost' }) === true &&
        isDevSandboxRuntime({ hostname: 'silabilling.web.app' }) === false &&
        isDevSandboxRuntime({ hostname: 'ais-pre-demo123.run.app' }) === false &&
        isDevSandboxRuntime({ isViteDev: true, devSandboxFlag: 'false' }) === false,
      'isDevSandboxRuntime deve estar activo apenas em Dev/ais-dev e estritamente desactivado em Produção/ais-pre'
    );

    // Em contexto Node (Produção/não-Dev), canViewerAccessTenant bloqueia Sandbox e ecrã de bloqueio omite dica de PINs
    assert(
      canViewerAccessTenant(ds.company, ds.members, null, false) === false,
      'Fora do runtime Dev, canViewerAccessTenant deve negar acesso ao tenant Sandbox'
    );
    const lockHtmlOutsideDev = renderTerminalLockScreen({
      company: ds.company,
      companies: [ds.company],
      members: ds.members,
      roles: buildDefaultCompanyRoles(ds.company.id),
      selectedMemberId: ds.members[0]!.id,
      pinInput: '',
      newPinConfirmInput: '',
      isSubmitting: false,
      errorMessage: null,
      lockReasonMessage: null,
      isOnline: true,
      isSignedIn: false,
      signedInEmail: '',
      isPlatformAdmin: false,
    });
    assert(
      !lockHtmlOutsideDev.includes('PIN dev:') &&
        !lockHtmlOutsideDev.includes('PINs teste') &&
        !lockHtmlOutsideDev.includes('autofocus'),
      'Fora do runtime Dev, ecrã de bloqueio nunca deve exibir PINs de teste nem autofocus'
    );

    // 7. Contratos de Air-Gap e Tree-Shaking em cloudSync, backendApi, boot.ts e app.ts
    const cloudSyncTs = fs.readFileSync(path.resolve(process.cwd(), 'src/services/cloudSync.ts'), 'utf8');
    const backendApiTs = fs.readFileSync(path.resolve(process.cwd(), 'frontend/services/backendApi.ts'), 'utf8');
    const bootTs = fs.readFileSync(path.resolve(process.cwd(), 'frontend/boot.ts'), 'utf8');
    const appTs = fs.readFileSync(path.resolve(process.cwd(), 'frontend/app.ts'), 'utf8');

    for (const fnName of [
      'ensureCompanyRegisteredCloud',
      'confirmOfficialCompanyRegistrationCloud',
      'upsertCustomerCloudWithDeps',
      'createInvoiceCloud',
      'cancelInvoiceCloud',
      'pullCompanyFromCloud',
    ]) {
      const idx = cloudSyncTs.indexOf(`export async function ${fnName}`);
      assert(idx >= 0, `Função ${fnName} deve existir em cloudSync.ts`);
      const bodySlice = cloudSyncTs.slice(idx, idx + 700);
      assert(
        bodySlice.includes('isDevSandboxCompany') || bodySlice.includes('isDevSandboxCompanyId'),
        `${fnName} em cloudSync.ts deve conter guarda Air-Gap para VITRONIS Dev Sandbox`
      );
    }

    for (const fnName of [
      'submitInvoiceAudit',
      'registerCompanyBackend',
      'cancelInvoiceBackend',
      'downloadCloudBackupJson',
      'fetchCompanyWorkspaceBackend',
      'upsertCustomerBackend',
    ]) {
      const idx = backendApiTs.indexOf(`export async function ${fnName}`);
      assert(idx >= 0, `Função ${fnName} deve existir em backendApi.ts`);
      const bodySlice = backendApiTs.slice(idx, idx + 700);
      assert(
        bodySlice.includes('isDevSandboxCompany') || bodySlice.includes('isDevSandboxCompanyId'),
        `${fnName} em backendApi.ts deve conter guarda Air-Gap para VITRONIS Dev Sandbox`
      );
    }

    assert(
      !bootTs.includes('.jpg') &&
        !appTs.includes('.jpg') &&
        bootTs.includes('import.meta.env.DEV') &&
        bootTs.includes('./dev/devSandboxPhotos') &&
        appTs.includes('import.meta.env.DEV') &&
        appTs.includes('./dev/devSandboxPhotos'),
      'boot.ts e app.ts devem carregar devSandboxPhotos apenas via import() dinâmico sob import.meta.env.DEV sem importar imagens .jpg no bundle principal'
    );
  });

  await test('5.30 Gestor Único PWA (pwaInstallManager): 4 estados, retorno pós-desinstalação, iOS Safari vs in-app/Chrome e manifesto intacto', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    // 1. Regra pura dos 4 estados independentes
    assert(
      resolvePwaInstallState({ isStandalone: true, hasInstalledRelatedApps: true, hasDeferredPrompt: true }) === 'RUNNING_IN_APP' &&
        resolvePwaInstallState({ isStandalone: false, hasInstalledRelatedApps: true, hasDeferredPrompt: true }) === 'INSTALLED_DETECTED' &&
        resolvePwaInstallState({ isStandalone: false, hasInstalledRelatedApps: false, hasDeferredPrompt: true }) === 'INSTALL_PROMPT_AVAILABLE' &&
        resolvePwaInstallState({ isStandalone: false, hasInstalledRelatedApps: false, hasDeferredPrompt: false }) === 'MANUAL_INSTALL_GUIDE',
      'resolvePwaInstallState deve resolver estritamente RUNNING_IN_APP -> INSTALLED_DETECTED -> INSTALL_PROMPT_AVAILABLE -> MANUAL_INSTALL_GUIDE'
    );

    // 2. Deteção de plataforma sem misturar Safari em Chrome/in-app iOS
    const iosSafari = detectPwaBrowserPlatform({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    });
    const iosChrome = detectPwaBrowserPlatform({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1',
    });
    const iosInApp = detectPwaBrowserPlatform({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0.0]',
    });
    const androidChrome = detectPwaBrowserPlatform({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.6312.80 Mobile Safari/537.36',
    });
    const desktopChrome = detectPwaBrowserPlatform({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    });
    const desktopFirefox = detectPwaBrowserPlatform({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0',
    });

    assert(
      iosSafari.platform === 'IOS_SAFARI' &&
        iosSafari.isIOSFamily === true &&
        iosChrome.platform === 'IOS_CHROME_OR_ALT' &&
        iosInApp.platform === 'IOS_IN_APP' &&
        iosInApp.isInAppBrowser === true &&
        androidChrome.platform === 'ANDROID_CHROME_EDGE' &&
        desktopChrome.platform === 'DESKTOP_CHROMIUM' &&
        desktopFirefox.platform === 'DESKTOP_OTHER',
      'Deteção de plataforma PWA deve distinguir iOS Safari, Chrome iOS, in-app browser, Android Chromium, Desktop Chromium e outros'
    );

    // Nunca exibir instruções exclusivas da barra do Safari dentro do Chrome iOS ou Android/Desktop
    const guideIosChrome = buildPwaInstallGuideContent({
      state: 'MANUAL_INSTALL_GUIDE',
      platform: 'IOS_CHROME_OR_ALT',
      lastPromptOutcome: null,
      hasInstalledRelatedAppsSupport: false,
    });
    const guideAndroid = buildPwaInstallGuideContent({
      state: 'MANUAL_INSTALL_GUIDE',
      platform: 'ANDROID_CHROME_EDGE',
      lastPromptOutcome: 'dismissed',
      hasInstalledRelatedAppsSupport: true,
    });
    const guideInstalled = buildPwaInstallGuideContent({
      state: 'INSTALLED_DETECTED',
      platform: 'ANDROID_CHROME_EDGE',
      lastPromptOutcome: null,
      hasInstalledRelatedAppsSupport: true,
    });
    assert(
      !guideIosChrome.steps[0]!.textHtml.includes('do Safari') &&
        !guideAndroid.steps.some((s) => s.textHtml.includes('Safari')) &&
        guideInstalled.title.includes('já instalado') &&
        !guideInstalled.subtitle.toLowerCase().includes('abertura automática'),
      'Guias manuais devem corresponder ao navegador real e INSTALLED_DETECTED deve instruir abertura pelo ícone sem prometer lançamento automático'
    );

    // 3. Simulação de ciclo de vida completo (1ª visita -> prompt aceite/rejeitado -> standalone -> retorno pós-desinstalação -> re-prompt)
    const listeners = new Map<string, Set<EventListener>>();
    let earlyPrompt: BeforeInstallPromptEvent | null = null;
    let standaloneFlag = false;
    let relatedApps: unknown[] = [];

    const mockEnv: PwaInstallEnvironment = {
      getUserAgent: () => 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/123.0.0.0 Mobile Safari/537.36',
      getPlatformString: () => 'Linux armv8l',
      getMaxTouchPoints: () => 5,
      hasMSStream: () => false,
      isStandaloneDisplay: () => standaloneFlag,
      hasRelatedAppsApi: () => true,
      getInstalledRelatedApps: async () => relatedApps,
      getEarlyDeferredPrompt: () => earlyPrompt,
      setEarlyDeferredPrompt: (evt) => {
        earlyPrompt = evt;
      },
      addWindowListener: (type, handler) => {
        if (!listeners.has(`w:${type}`)) listeners.set(`w:${type}`, new Set());
        listeners.get(`w:${type}`)!.add(handler as EventListener);
      },
      removeWindowListener: (type, handler) => {
        listeners.get(`w:${type}`)?.delete(handler as EventListener);
      },
      addDocumentListener: (type, handler) => {
        if (!listeners.has(`d:${type}`)) listeners.set(`d:${type}`, new Set());
        listeners.get(`d:${type}`)!.add(handler as EventListener);
      },
      removeDocumentListener: (type, handler) => {
        listeners.get(`d:${type}`)?.delete(handler as EventListener);
      },
      watchDisplayModeChange: () => () => {},
    };

    const emitWin = (type: string, evt: Event) => {
      for (const fn of listeners.get(`w:${type}`) || []) fn(evt);
    };

    const mgr = new PwaInstallManager(mockEnv);
    mgr.init();
    assert(mgr.getSnapshot().state === 'MANUAL_INSTALL_GUIDE', '1ª visita sem deferredPrompt deve resolver MANUAL_INSTALL_GUIDE');

    // Simula prompt rejeitado (outcome = dismissed) -> limpa referência e cai para MANUAL_INSTALL_GUIDE
    let dismissedPromptCalled = 0;
    const makePromptEvt = (outcome: 'accepted' | 'dismissed'): BeforeInstallPromptEvent =>
      ({
        preventDefault() {},
        prompt: async () => {
          dismissedPromptCalled += 1;
        },
        userChoice: Promise.resolve({ outcome, platform: 'web' }),
      }) as unknown as BeforeInstallPromptEvent;

    emitWin('beforeinstallprompt', makePromptEvt('dismissed'));
    assert(mgr.getSnapshot().state === 'INSTALL_PROMPT_AVAILABLE', 'beforeinstallprompt deve ativar INSTALL_PROMPT_AVAILABLE');

    const resDismiss = await mgr.triggerInstall();
    assert(
      dismissedPromptCalled === 1 &&
        resDismiss.result === 'PROMPT_DISMISSED' &&
        mgr.getSnapshot().state === 'MANUAL_INSTALL_GUIDE' &&
        earlyPrompt === null,
      'Rejeição deve limpar referência de prompt e cair para MANUAL_INSTALL_GUIDE'
    );

    // Simula instalação aceite + confirmação OS via getInstalledRelatedApps
    emitWin('beforeinstallprompt', makePromptEvt('accepted'));
    relatedApps = [{ platform: 'webapp', url: 'https://silabilling.web.app/manifest.webmanifest' }];
    const resAccept = await mgr.triggerInstall();
    assert(
      resAccept.result === 'PROMPT_ACCEPTED' &&
        mgr.getSnapshot().state === 'INSTALLED_DETECTED' &&
        earlyPrompt === null,
      'Aceitação com confirmação getInstalledRelatedApps deve resolver INSTALLED_DETECTED sem flag booleana fixa'
    );

    // Simula abertura em standalone -> RUNNING_IN_APP
    standaloneFlag = true;
    await mgr.refreshState(true);
    assert(mgr.getSnapshot().state === 'RUNNING_IN_APP', 'Modo standalone deve resolver RUNNING_IN_APP');

    // Simula desinstalação externa + retorno ao separador (focus) -> resposta vazia não bloqueia e novo beforeinstallprompt reabilita instalação!
    standaloneFlag = false;
    relatedApps = [];
    emitWin('focus', {} as Event);
    await new Promise((r) => setTimeout(r, 10));
    assert(
      mgr.getSnapshot().state === 'MANUAL_INSTALL_GUIDE',
      'Retorno pós-desinstalação sem confirmação OS não deve permanecer preso em instalado'
    );
    emitWin('beforeinstallprompt', makePromptEvt('accepted'));
    assert(
      mgr.getSnapshot().state === 'INSTALL_PROMPT_AVAILABLE',
      'Novo beforeinstallprompt após desinstalação deve restaurar imediatamente INSTALL_PROMPT_AVAILABLE'
    );
    mgr.destroy();

    // 4. Integridade do Manifesto e eliminação de isInstalled permanente no código fonte
    const viteCfg = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const appTs = fs.readFileSync(path.resolve(process.cwd(), 'frontend/app.ts'), 'utf8');

    assert(
      viteCfg.includes("id: '/'") &&
        viteCfg.includes("start_url: '/'") &&
        viteCfg.includes("scope: '/'") &&
        viteCfg.includes("display: 'standalone'") &&
        viteCfg.includes("client_mode: 'focus-existing'") &&
        !viteCfg.includes('related_applications'),
      'vite.config.ts deve preservar id/start_url/scope/display, usar apenas launch_handler focus-existing e não inventar related_applications'
    );
    assert(
      !indexHtml.includes('__SILA_PWA_INSTALLED__') &&
        !appTs.includes('__SILA_PWA_INSTALLED__') &&
        !appTs.includes('this.isInstalled'),
      'index.html e frontend/app.ts não devem manter flag booleana persistente isInstalled/__SILA_PWA_INSTALLED__'
    );
  });

  console.log(`\n=== FASE 5 CONCLUÍDA: ${passed}/${total} TESTES PASSARAM COM SUCESSO ===\n`);
  return { passed, total };
}

if (typeof process !== 'undefined' && process.argv && process.argv[1]?.includes('phase5ValidationTests')) {
  runPhase5ValidationTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Falha nos testes da Fase 5:', err);
      process.exit(1);
    });
}
