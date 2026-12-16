import {
  calculateInvoiceTotals,
  formatDateTimePt,
  formatKzNumber,
  roundKz,
} from '../../src/core/billingEngine';
import {
  resolveActiveEstablishment,
} from '../../src/core/companyValidator';
import type { AgtSeriesRecord } from '../../src/core/fiscalTypes';
import {
  CUSTOMER_TYPE_LABELS,
  FOREIGN_COUNTRY_OPTIONS,
  inferCustomerType,
} from '../../src/core/customerValidator';
import {
  customerHasSignedFiscalDocuments,
  isGenericFinalConsumerNifValue,
  validateNif,
  type ValidateNifResult,
} from '../../src/core/nifValidator';
import {
  buildFinancialIntelligenceSnapshot,
} from '../../src/core/financialIntelligence';
import { searchProductsSmart } from '../../src/core/smartSearch';
import {
  AppSettings,
  CartDraftItem,
  CashMovement,
  CashSession,
  CompanyProfile,
  CompanyRecord,
  Customer,
  CustomerType,
  DEFAULT_IVA_EXEMPTION_REASONS,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_PRODUCT_UNITS,
  DocumentType,
  EstablishmentRecord,
  getDirectCustomerIdForCompany,
  InvoiceRecord,
  PaymentMethod,
  Product,
  PurchaseRecord,
  TaxRate,
  WarehouseRecord,
} from '../../src/core/types';
import {
  CompanyMasterSectionTab,
  renderCompanyMasterSection,
} from './companyMasterForm';
import { renderGeometricWatermarkLayer, renderSilaGeometricMark } from './brandIdentity';
import { renderCustomerMasterForm } from './customerForm';
import { renderMobileFinancialIntelligenceSection } from './financialIntelligenceView';
import { ICONS } from './icons';
import {
  renderExperienceModeSelector,
  type UiExperienceMode,
} from './experienceMode';
import { type AnonymousTrialEvaluation } from '../../src/core/anonymousTrial';
import {
  renderAnonymousTrialBanner,
  renderAnonymousTrialBlockingPanel,
} from './multicompanyModals';

export type MobileTab = 'HOME' | 'SALE' | 'DOCS' | 'CUSTOMERS' | 'MORE' | 'PRODUCTS';
export type MobileCheckoutStep = 'CART' | 'PAYMENT' | 'SUCCESS';

export interface MobileOperationalProps {
  activeCompany: CompanyRecord;
  settings: AppSettings;
  companyMasterDraftProfile: CompanyProfile | null;
  companyMasterDraftSettings: Partial<AppSettings> | null;
  companyMasterSection: CompanyMasterSectionTab;
  companySeries: AgtSeriesRecord[];
  canManageCompanySettings: boolean;
  companyFormError: string | null;
  companyFormSavedNotice: boolean;
  showRequestAgtSeriesForm: boolean;
  confirmFinalizeSeriesId: string | null;
  agtSeriesErrorMessage: string | null;
  agtSeriesSuccessMessage: string | null;
  showEstablishmentForm: boolean;
  editingEstablishment: Partial<EstablishmentRecord> | null;
  establishmentError: string | null;
  showWarehouseForm: boolean;
  editingWarehouse: Partial<WarehouseRecord> | null;
  warehouseError: string | null;
  isOnline: boolean;
  user: { email?: string | null } | null;
  mobileTab: MobileTab;
  mobileCheckoutStep: MobileCheckoutStep;
  cart: CartDraftItem[];
  products: Product[];
  customers: Customer[];
  invoices: InvoiceRecord[];
  cashSessions?: CashSession[];
  cashMovements?: CashMovement[];
  purchases?: PurchaseRecord[];
  selectedCustomerId: string;
  docType: DocumentType;
  paymentMethod: PaymentMethod;
  amountReceivedInput: string;
  splitInputs?: {
    Dinheiro: string;
    Multicaixa: string;
    Transferência: string;
  };
  transferReference?: string;
  isEmitting?: boolean;
  mobileActionFeedback?: {
    message: string;
    isError: boolean;
  } | null;
  mobileSearchQuery: string;
  mobileProductSearchInput: string;
  mobileSaleSearchInput?: string;
  lastEmittedInvoice: InvoiceRecord | null;
  showQuickProductModal: boolean;
  showQuickCustomerModal: boolean;
  showQuickCompanyModal: boolean;
  showCustomerPickerModal: boolean;
  editingMobileProduct: Product | null;
  editingCustomer: Customer | null;
  editingCustomerCreditLimitInput: string;
  showCustomerAdvancedFields: boolean;
  mobileCustomerModalMode: 'QUICK' | 'FULL';
  canEditExistingCustomers: boolean;
  quickCustomerDraft: {
    name: string;
    nif: string;
    phone: string;
    address: string;
    locality: string;
    customerType?: CustomerType;
    countryCode?: string;
    foreignTaxId?: string;
  };
  quickProductError?: string | null;
  quickCustomerError?: string | null;
  confirmedNifWarnings?: boolean;
  operator: string;
  unlockedOperatorName?: string;
  unlockedRoleLabel?: string;
  canSellPos?: boolean;
  canViewProducts?: boolean;
  canManageProducts?: boolean;
  canViewCostPrices?: boolean;
  canViewProfitsMargins?: boolean;
  canViewCustomers?: boolean;
  canCreateCustomers?: boolean;
  canViewDocs?: boolean;
  canExportSaft?: boolean;
  canOperateCash?: boolean;
  canViewReports?: boolean;
  canViewMaster?: boolean;
  masterCompletionPct?: number;
  isMasterProductionReady?: boolean;
  canManageRbac?: boolean;
  canViewSecurityAudit?: boolean;
  canAccessAccountant?: boolean;
  companiesCount?: number;
  syncPendingCount?: number;
  syncMessage?: string | null;
  isSyncing?: boolean;
  firstSaleGuideDismissed?: boolean;
  voiceSupported?: boolean;
  isSpeakingVoice?: boolean;
  trialEvaluation?: AnonymousTrialEvaluation | null;
  requiresGoogleSignInForNewCompany?: boolean;
  showDevSandboxReset?: boolean;
  isResettingDevSandbox?: boolean;
  experienceMode?: UiExperienceMode;
  canUseAdvancedExperienceMode?: boolean;
  productPhotoUrls?: ReadonlyMap<string, string>;
  mobilePreviewOpen?: boolean;
  mobilePreviewHtml?: string;
  mobileCameraScannerOpen?: boolean;
  mobileCameraScannerError?: string | null;
  mobileCameraBarcodeSupported?: boolean;
  quickProductDraft?: {
    code?: string;
    barcode?: string;
    name?: string;
    category?: string;
    costPrice?: string;
    price?: string;
    unit?: string;
    ivaRate?: TaxRate;
    trackStock?: boolean;
    stockQty?: string;
  };
}

function escapeHtml(raw: string): string {
  return (raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderMobileOperationalView(props: MobileOperationalProps): string {
  const { mobileTab, cart } = props;
  const cartItemCount = cart.reduce((acc, c) => acc + c.qty, 0);

  let mainContent = '';
  switch (mobileTab) {
    case 'HOME':
      mainContent = renderMobileHome(props);
      break;
    case 'SALE':
      mainContent = renderMobileSaleWorkspace(props);
      break;
    case 'DOCS':
      mainContent = renderMobileDocs(props);
      break;
    case 'CUSTOMERS':
      mainContent = renderMobileCustomers(props);
      break;
    case 'PRODUCTS':
      mainContent = renderMobileProducts(props);
      break;
    case 'MORE':
      mainContent = renderMobileMore(props);
      break;
  }

  // Auto-geração de código sugerido para novo artigo
  const nextSku = `ART${String(props.products.length + 1).padStart(4, '0')}`;

  return `
    <div class="relative h-dvh w-screen flex flex-col sila-bg-grid-dark text-slate-100 overflow-hidden select-none">
      ${renderGeometricWatermarkLayer('dark', 'corner')}
      ${renderAnonymousTrialBanner({
        evaluation: props.trialEvaluation,
        isOnline: props.isOnline,
        isSignedIn: Boolean(props.user),
        isSyncing: Boolean(props.isSyncing),
        syncMessage: props.syncMessage,
        darkTheme: true,
      })}
      <!-- Conteúdo com scroll independente -->
      <div class="relative z-10 flex-1 overflow-y-auto overscroll-contain pb-20">
        ${mainContent}
      </div>

      <!-- Barra de Navegação Inferior Fixa (Thumb Zone - 5 destinos) -->
      ${renderMobileBottomNav(mobileTab, cartItemCount, props)}

      <!-- Modais Operacionais Mobile -->
      ${
        props.showQuickProductModal
          ? renderMobileProductModal(
              props.editingMobileProduct,
              nextSku,
              props.quickProductError,
              Boolean(props.canViewCostPrices),
              Boolean(props.canViewProfitsMargins),
              props.quickProductDraft
            )
          : ''
      }
      ${props.showQuickCustomerModal ? renderMobileQuickCustomerModal(props) : ''}
      ${props.showQuickCompanyModal ? renderMobileQuickCompanyModal(props) : ''}
      ${props.showCustomerPickerModal ? renderMobileCustomerPickerModal(props) : ''}
      ${props.mobileCameraScannerOpen ? renderMobileCameraScannerModal(props) : ''}
    </div>
  `;
}

// ==================== 1. ECRÃ PRINCIPAL (HOME HUB) ====================
function renderMobileHome(props: MobileOperationalProps): string {
  const { activeCompany, settings, isOnline, invoices } = props;
  const allowAdvanced = props.canUseAdvancedExperienceMode !== false;
  const rawExperienceMode = props.experienceMode ?? 'PRO';
  const experienceMode: UiExperienceMode =
    !allowAdvanced && rawExperienceMode === 'ADVANCED' ? 'PRO' : rawExperienceMode;
  const isSimple = experienceMode === 'SIMPLE';
  const profile = settings.company;
  const companyName =
    profile.shortName ||
    profile.legalName ||
    activeCompany.profile?.shortName ||
    activeCompany.profile?.legalName ||
    'Nova Empresa';
  const activeEst = resolveActiveEstablishment(profile);
  const nif =
    profile.nif ||
    activeCompany.profile?.nif ||
    activeCompany.normalizedNif ||
    '---';
  const envLabel = profile.agtEnvironment === 'PRODUCAO' ? 'Produção AGT' : 'Simulação';

  const canSellPos = Boolean(props.canSellPos);
  const canViewProducts = Boolean(props.canViewProducts);
  const canViewCustomers = Boolean(props.canViewCustomers);
  const canViewMaster = Boolean(props.canViewMaster);
  const canViewDocs = Boolean(props.canViewDocs);
  const canOperateCash = Boolean(props.canOperateCash);
  const canViewFinancialTotals = Boolean(
    props.canViewDocs || props.canViewProfitsMargins || props.canOperateCash
  );
  const canViewReports =
    props.canViewReports ?? Boolean(props.canViewDocs || props.canViewProfitsMargins);

  const openCashCount = (props.cashSessions || []).filter((s) => s.status === 'open').length;

  const intelSnap = canViewFinancialTotals
    ? buildFinancialIntelligenceSnapshot({
        invoices,
        products: props.products,
        customers: props.customers,
        cashSessions: props.cashSessions || [],
        cashMovements: props.cashMovements || [],
        purchases: props.purchases || [],
        permissions: {
          canViewMargins: Boolean(props.canViewCostPrices && props.canViewProfitsMargins),
          canViewCashVariance: Boolean(
            props.canOperateCash || props.canViewDocs || props.canViewProfitsMargins
          ),
          canViewReceivables: Boolean(
            props.canViewDocs ||
              props.canViewCustomers ||
              props.canOperateCash ||
              props.canViewProfitsMargins
          ),
          canViewStockAlerts: Boolean(props.canViewProducts || props.canSellPos),
          ...(!props.canViewDocs && !props.canViewProfitsMargins && props.canOperateCash
            ? { activeCashierFilter: props.settings.defaultCashier || '01' }
            : {}),
        },
      })
    : null;

  const showMasterIncomplete = !isSimple && canViewMaster && !props.isMasterProductionReady;
  const showGooglePrompt = !props.user;
  const showSyncPending =
    Boolean(props.user) &&
    (!activeCompany.synced || (props.syncPendingCount ?? 0) > 0 || Boolean(props.syncMessage));
  const showEmptyCatalogGuide =
    props.products.length === 0 && invoices.length === 0 && !props.firstSaleGuideDismissed;

  const gridTiles = [
    canViewProducts
      ? `<button
          type="button"
          data-action="mobile-go-products"
          class="min-h-[74px] p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 flex flex-col justify-between text-left active:scale-[0.98] transition-all min-w-0"
        >
          <div class="flex items-center justify-between gap-1 text-slate-300">
            <span>${ICONS.package}</span>
            <span class="text-[11px] font-mono tabular-nums text-slate-400">${props.products.length}</span>
          </div>
          <span class="text-xs font-semibold text-white truncate">Produtos</span>
        </button>`
      : '',
    canViewDocs
      ? `<button
          type="button"
          data-action="mobile-go-docs"
          class="min-h-[74px] p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 flex flex-col justify-between text-left active:scale-[0.98] transition-all min-w-0"
        >
          <div class="flex items-center justify-between gap-1 text-slate-300">
            <span>${ICONS.receipt}</span>
            <span class="text-[11px] font-mono tabular-nums text-slate-400">${invoices.length}</span>
          </div>
          <span class="text-xs font-semibold text-white truncate">Documentos</span>
        </button>`
      : '',
    canViewCustomers
      ? `<button
          type="button"
          data-action="mobile-tab-customers"
          class="min-h-[74px] p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 flex flex-col justify-between text-left active:scale-[0.98] transition-all min-w-0"
        >
          <div class="flex items-center justify-between gap-1 text-slate-300">
            <span>${ICONS.users}</span>
            <span class="text-[11px] font-mono tabular-nums text-slate-400">${props.customers.length}</span>
          </div>
          <span class="text-xs font-semibold text-white truncate">Clientes</span>
        </button>`
      : '',
    !isSimple && canOperateCash
      ? `<button
          type="button"
          data-action="mobile-open-cash"
          class="min-h-[74px] p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 flex flex-col justify-between text-left active:scale-[0.98] transition-all min-w-0"
        >
          <div class="flex items-center justify-between gap-1 text-slate-300">
            <span>${ICONS.wallet}</span>
            <span class="text-[11px] font-medium ${openCashCount > 0 ? 'text-emerald-400' : 'text-slate-400'}">${openCashCount > 0 ? 'Aberta' : 'Sessões'}</span>
          </div>
          <span class="text-xs font-semibold text-white truncate">Caixa</span>
        </button>`
      : '',
    !isSimple && canViewMaster
      ? `<button
          type="button"
          data-action="mobile-open-quick-company"
          class="min-h-[74px] p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 flex flex-col justify-between text-left active:scale-[0.98] transition-all min-w-0"
        >
          <div class="flex items-center justify-between gap-1 text-slate-300">
            <span>${ICONS.building}</span>
            <span class="text-[11px] font-mono tabular-nums text-slate-400">${props.isMasterProductionReady ? 'AGT' : `${props.masterCompletionPct ?? 0}%`}</span>
          </div>
          <span class="text-xs font-semibold text-white truncate">Empresa</span>
        </button>`
      : '',
    !isSimple && canViewReports
      ? `<button
          type="button"
          data-action="mobile-open-reports"
          class="min-h-[74px] p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 flex flex-col justify-between text-left active:scale-[0.98] transition-all min-w-0"
        >
          <div class="flex items-center justify-between gap-1 text-slate-300">
            <span>${ICONS.trendingUp}</span>
            <span class="text-[11px] text-slate-400">Resumo</span>
          </div>
          <span class="text-xs font-semibold text-white truncate">Relatórios</span>
        </button>`
      : '',
  ].filter(Boolean);

  return `
    <div class="px-3.5 pt-2 pb-4 flex flex-col gap-3 max-w-lg mx-auto w-full min-w-0">
      <!-- Top Bar em linha única (48px) -->
      <header class="h-12 flex items-center justify-between gap-2 border-b border-slate-800/80 min-w-0">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          ${renderSilaGeometricMark('w-4 h-4 text-blue-400 shrink-0')}
          <div class="min-w-0">
            <h1 class="text-sm font-semibold tracking-tight text-white truncate leading-tight">
              ${escapeHtml(companyName)}
            </h1>
            <p class="text-[11px] text-slate-400 truncate leading-tight">
              ${escapeHtml(props.unlockedOperatorName || props.operator)} · ${escapeHtml(props.unlockedRoleLabel || 'Operador')}
            </p>
          </div>
        </div>
        <div class="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-action="mobile-open-sync"
            title="${isOnline ? 'Ligado · Abrir sincronização' : 'Offline · Abrir sincronização'}"
            class="h-11 px-2 rounded-lg hover:bg-slate-800/80 flex items-center gap-1.5 text-[11px] font-medium active:scale-95 ${
              isOnline ? 'text-emerald-400' : 'text-amber-300'
            }"
          >
            <span class="h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}"></span>
            <span>${isOnline ? 'Online' : 'Offline'}</span>
          </button>
          ${
            props.showDevSandboxReset
              ? `<button
                  type="button"
                  data-action="reset-dev-sandbox"
                  ${props.isResettingDevSandbox ? 'disabled' : ''}
                  title="Repor VITRONIS Dev Sandbox ao estado inicial"
                  aria-label="Repor Sandbox"
                  class="h-11 w-11 rounded-lg text-blue-300 hover:text-white hover:bg-slate-800/80 disabled:opacity-50 flex items-center justify-center active:scale-95"
                >
                  ${ICONS.refresh}
                </button>`
              : ''
          }
          <button
            type="button"
            data-action="open-contextual-help"
            title="Ajuda rápida deste ecrã"
            aria-label="Ajuda rápida deste ecrã"
            class="h-11 w-11 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/80 flex items-center justify-center active:scale-95"
          >
            ${ICONS.helpCircle}
          </button>
          <button
            type="button"
            data-action="lock-terminal-now"
            title="Bloquear terminal"
            aria-label="Bloquear terminal"
            class="h-11 w-11 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/80 flex items-center justify-center active:scale-95"
          >
            ${ICONS.lock}
          </button>
        </div>
      </header>

      <!-- Barra única de contexto (ficha / cloud / orientação vazia) -->
      <section class="rounded-xl bg-slate-900/80 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
        <div class="min-h-[38px] px-3 py-1.5 flex items-center justify-between gap-2">
          ${
            showMasterIncomplete
              ? `<span class="text-[11px] font-medium text-slate-200 truncate tabular-nums">Modo Simulação · Ficha Mestre (${props.masterCompletionPct ?? 0}%)</span>
                 <button
                   type="button"
                   data-action="mobile-open-quick-company"
                   class="min-h-[32px] px-1.5 text-[11px] font-semibold text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
                 >Completar →</button>`
              : `<span class="text-[11px] text-slate-300 font-mono tabular-nums truncate">${escapeHtml(activeEst.code)} · ${escapeHtml(envLabel)} · NIF ${escapeHtml(nif)}</span>
                 ${
                   !isSimple && canViewMaster
                     ? `<button
                         type="button"
                         data-action="mobile-open-quick-company"
                         class="min-h-[32px] px-1.5 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                       >Ficha</button>`
                     : ''
                 }`
          }
        </div>
        ${
          showGooglePrompt
            ? `<div class="min-h-[38px] px-3 py-1.5 flex items-center justify-between gap-2">
                <span class="text-[11px] text-amber-300/95 truncate">Apenas neste telemóvel · entre com Google</span>
                <button
                  type="button"
                  data-action="signin-google"
                  ${!isOnline ? 'disabled' : ''}
                  class="min-h-[32px] px-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 disabled:opacity-40 text-[11px] font-semibold whitespace-nowrap shrink-0"
                >Entrar</button>
              </div>`
            : showSyncPending
              ? `<div class="min-h-[38px] px-3 py-1.5 flex items-center justify-between gap-2">
                  <span class="text-[11px] text-blue-300 truncate tabular-nums">${
                    !activeCompany.synced
                      ? 'Empresa por sincronizar na Cloud'
                      : `${props.syncPendingCount ?? 0} registo(s) por enviar`
                  }</span>
                  <button
                    type="button"
                    data-action="sync-now"
                    ${!isOnline || props.isSyncing ? 'disabled' : ''}
                    class="min-h-[32px] px-2.5 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:bg-blue-600/30 disabled:opacity-40 text-[11px] font-semibold whitespace-nowrap shrink-0"
                  >${props.isSyncing ? 'A enviar...' : 'Sincronizar'}</button>
                </div>`
              : ''
        }
        ${
          showEmptyCatalogGuide
            ? `<div class="min-h-[38px] px-3 py-1.5 flex items-center justify-between gap-2">
                <span class="text-[11px] text-slate-300 truncate">Primeiros passos: registe ou importe os seus artigos antes da primeira venda.</span>
                <div class="flex items-center gap-1 shrink-0">
                  ${
                    props.canManageProducts
                      ? `<button
                          type="button"
                          data-action="open-quick-onboarding-wizard"
                          class="min-h-[32px] px-2 text-[11px] font-semibold text-blue-400 hover:text-blue-300 whitespace-nowrap"
                        >Configurar</button>`
                      : ''
                  }
                  <button
                    type="button"
                    data-action="dismiss-first-sale-guide"
                    aria-label="Dispensar orientação"
                    class="min-h-[32px] px-1.5 text-xs text-slate-400 hover:text-white"
                  >×</button>
                </div>
              </div>`
            : ''
        }
      </section>

      ${
        canViewFinancialTotals && intelSnap
          ? `<!-- Split strip de pulso rápido (~56px) -->
            <section class="rounded-xl bg-slate-900/80 border border-slate-800 grid grid-cols-2 divide-x divide-slate-800/80 overflow-hidden">
              <div class="px-3 py-2.5 min-w-0">
                <span class="text-[11px] text-slate-400 block leading-tight">Vendas hoje</span>
                <span class="text-base font-bold text-white font-mono tabular-nums block mt-0.5 truncate">${formatKzNumber(intelSnap.soldToday.grossTotal)} Kz</span>
              </div>
              <div class="px-3 py-2.5 min-w-0">
                ${
                  canViewDocs
                    ? `<span class="text-[11px] text-slate-400 block leading-tight">Docs · Caixa</span>
                       <span class="text-sm font-semibold text-slate-200 font-mono tabular-nums block mt-1 truncate">${intelSnap.soldToday.docCount} ${intelSnap.soldToday.docCount === 1 ? 'doc' : 'docs'} · <span class="${openCashCount > 0 ? 'text-emerald-400' : 'text-slate-300'}">${openCashCount > 0 ? 'Aberta' : 'Fechada'}</span></span>`
                    : `<span class="text-[11px] text-slate-400 block leading-tight">Caixa</span>
                       <span class="text-sm font-semibold ${openCashCount > 0 ? 'text-emerald-400' : 'text-slate-300'} block mt-1 truncate">${openCashCount > 0 ? 'Turno aberto' : 'Turno fechado'}</span>`
                }
              </div>
            </section>`
          : ''
      }

      <!-- Hierarquia de acções acima da dobra -->
      <section class="flex flex-col gap-2">
        ${
          canSellPos
            ? `<button
                type="button"
                data-action="mobile-go-sale"
                class="w-full h-[52px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-between shadow-sm transition-all"
              >
                <span class="flex items-center gap-2.5">
                  ${ICONS.shoppingCart}
                  <span>Nova Venda · POS</span>
                </span>
                <span class="text-blue-100">${ICONS.chevronRight}</span>
              </button>`
            : ''
        }

        ${
          gridTiles.length > 0
            ? `<div class="grid grid-cols-3 gap-2">
                ${gridTiles.join('')}
              </div>`
            : ''
        }
      </section>

      ${
        !isSimple && canViewFinancialTotals && intelSnap
          ? renderMobileFinancialIntelligenceSection(intelSnap, {
              canAccessProducts: canViewProducts,
              canShareDailyWhatsApp: Boolean(
                props.canViewDocs || props.canOperateCash || props.canViewProfitsMargins
              ),
            })
          : ''
      }
    </div>
  `;
}

// ==================== 2. ECRÃ COMPLETO DE PRODUTOS & STOCK ====================
function renderMobileProducts(props: MobileOperationalProps): string {
  const { products, mobileProductSearchInput } = props;
  const canManageProducts = Boolean(props.canManageProducts);
  const canViewCostPrices = Boolean(props.canViewCostPrices);
  const canViewProfitsMargins = Boolean(props.canViewProfitsMargins);
  const canSellPos = Boolean(props.canSellPos);
  const query = (mobileProductSearchInput || '').trim();

  const filtered = query
    ? searchProductsSmart(products, query).matches
    : products;

  return `
    <div class="px-3.5 pt-2.5 pb-4 flex flex-col gap-3 max-w-lg mx-auto w-full min-w-0">
      <!-- Top Bar (48px) -->
      <div class="min-h-[48px] flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80 min-w-0">
        <div class="flex items-center gap-2 min-w-0">
          <button
            type="button"
            data-action="mobile-tab-home"
            class="h-11 w-11 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white active:scale-95 shrink-0"
            title="Voltar ao início"
            aria-label="Voltar ao início"
          >
            ${ICONS.home}
          </button>
          <div class="min-w-0">
            <h2 class="text-sm font-semibold text-white leading-tight truncate">Artigos e Stock</h2>
            <span class="text-[11px] text-slate-400 font-mono tabular-nums">${products.length} cadastrados</span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          ${
            canManageProducts || canSellPos
              ? `<button
                  type="button"
                  data-action="whatsapp-catalog"
                  title="Enviar catálogo em PDF pelo WhatsApp"
                  class="h-10 px-2.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600 border border-emerald-700/50 text-emerald-300 hover:text-white text-xs font-semibold flex items-center gap-1 active:scale-95 transition-colors"
                >
                  ${ICONS.whatsapp}
                  <span class="hidden sm:inline">Catálogo</span>
                </button>`
              : ''
          }
          ${
            canManageProducts
              ? `<button
                  type="button"
                  data-action="open-bulk-import-products"
                  ${props.trialEvaluation?.isExpired ? 'disabled' : ''}
                  title="Importar artigos em lote por Excel ou CSV"
                  class="h-10 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1 active:scale-95 disabled:opacity-40"
                >
                  ${ICONS.upload}
                  <span>Importar</span>
                </button>
                <button
                  type="button"
                  data-action="mobile-open-quick-product"
                  ${props.trialEvaluation?.isExpired ? 'disabled' : ''}
                  class="h-10 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 active:scale-95 disabled:opacity-40"
                >
                  ${ICONS.plus}
                  <span>Novo</span>
                </button>`
              : ''
          }
        </div>
      </div>

      <!-- Barra de Pesquisa de Artigos + Câmara -->
      <div class="flex items-center gap-2">
        <div class="relative flex-1 min-w-0">
          <input
            type="text"
            id="mobile-product-search-input"
            value="${escapeHtml(mobileProductSearchInput)}"
            placeholder="Procurar por nome inicial ou código..."
            class="w-full h-11 pl-10 pr-11 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
          />
          <span class="absolute left-3 top-3 text-slate-400 pointer-events-none">${ICONS.search}</span>
          ${
            mobileProductSearchInput
              ? `<button
                  type="button"
                  data-action="mobile-clear-product-search"
                  aria-label="Limpar pesquisa"
                  class="h-10 w-10 absolute right-0.5 top-0.5 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
                >${ICONS.close}</button>`
              : ''
          }
        </div>
        <button
          type="button"
          data-action="mobile-open-camera-scanner"
          data-value="PRODUCTS"
          aria-label="Ler código com a câmara"
          title="Ler código de barras com a câmara"
          class="h-11 w-11 rounded-xl bg-blue-600/15 border border-blue-500/40 text-blue-300 hover:bg-blue-600 hover:text-white flex items-center justify-center shrink-0 active:scale-95 transition-colors"
        >
          ${ICONS.camera}
        </button>
      </div>

      <!-- Lista plana de Artigos (visível intencionalmente no módulo Produtos) -->
      ${
        filtered.length === 0
          ? `<div class="p-5 text-center text-xs text-slate-300 bg-slate-900/50 rounded-xl border border-slate-800 flex flex-col items-center gap-2.5">
              <p class="leading-relaxed">
                ${
                  products.length === 0
                    ? 'Ainda não tem artigos cadastrados. Toque em «Novo» ou «Importar» acima para começar.'
                    : query
                      ? `Nenhum artigo encontrado para «${escapeHtml(mobileProductSearchInput)}».`
                      : 'Nenhum artigo disponível no catálogo.'
                }
              </p>
              ${
                products.length === 0 && canManageProducts
                  ? `<div class="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        data-action="mobile-open-quick-product"
                        ${props.trialEvaluation?.isExpired ? 'disabled' : ''}
                        class="min-h-[44px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-40"
                      >+ Novo artigo</button>
                      <button
                        type="button"
                        data-action="open-bulk-import-products"
                        ${props.trialEvaluation?.isExpired ? 'disabled' : ''}
                        class="min-h-[44px] px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold disabled:opacity-40"
                      >Importar Excel / CSV</button>
                    </div>`
                  : query
                    ? `<button
                        type="button"
                        data-action="mobile-clear-product-search"
                        class="min-h-[44px] px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
                      >Limpar pesquisa</button>`
                    : ''
              }
            </div>`
          : `<div class="rounded-xl bg-slate-900/85 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
              ${filtered
                .map((p) => {
                  const cost = canViewCostPrices ? (p.costPrice || 0) : 0;
                  const profit = cost > 0 ? roundKz(p.price - cost) : 0;
                  const marginPct = cost > 0 && p.price > 0 ? roundKz((profit / p.price) * 100) : 0;
                  const isBelowCost = cost > 0 && p.price < cost;

                  return `
                    <div class="p-3 flex flex-col gap-2 ${p.active === false ? 'opacity-65' : ''}">
                      <div class="flex items-start justify-between gap-2 min-w-0">
                        <div class="min-w-0 flex-1">
                          <h3 class="text-sm font-semibold text-white leading-snug truncate">${escapeHtml(p.name)}</h3>
                          <p class="text-[11px] text-slate-400 font-mono tabular-nums truncate mt-0.5">
                            ${escapeHtml(p.code)}${p.barcode ? ` · ${escapeHtml(p.barcode)}` : ''} · ${escapeHtml(p.category || 'Geral')} · ${escapeHtml(p.unit)} · ${p.ivaRate}% ${p.ivaRate === 0 ? escapeHtml(p.exemptionReason || 'Isento') : 'IVA'}
                          </p>
                        </div>
                        ${
                          canManageProducts
                            ? `<button
                                type="button"
                                data-action="mobile-toggle-product-active"
                                data-product-id="${escapeHtml(p.id)}"
                                class="min-h-[32px] px-2 rounded-md text-[11px] font-medium shrink-0 ${
                                  p.active !== false
                                    ? 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-400'
                                    : 'bg-red-950/60 border border-red-900/60 text-red-400'
                                }"
                              >${p.active !== false ? 'Activo' : 'Inactivo'}</button>`
                            : `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 ${
                                p.active !== false
                                  ? 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-400'
                                  : 'bg-red-950/60 border border-red-900/60 text-red-400'
                              }">${p.active !== false ? 'Activo' : 'Inactivo'}</span>`
                        }
                      </div>

                      <div class="flex items-center justify-between gap-2 min-w-0">
                        <div class="min-w-0">
                          <div class="flex items-baseline gap-2 flex-wrap">
                            <span class="text-sm font-bold text-blue-400 font-mono tabular-nums">${formatKzNumber(p.price)} Kz</span>
                            ${
                              canViewCostPrices && cost > 0
                                ? `<span class="text-[11px] text-slate-400 font-mono tabular-nums">Custo ${formatKzNumber(cost)}</span>`
                                : ''
                            }
                            ${
                              canViewCostPrices && cost > 0 && canViewProfitsMargins
                                ? `<span class="text-[11px] font-mono tabular-nums font-medium ${isBelowCost ? 'text-red-400' : 'text-emerald-400'}">${marginPct.toFixed(1)}%</span>`
                                : ''
                            }
                          </div>
                          <div class="text-[11px] font-mono tabular-nums mt-0.5 ${
                            p.trackStock && (p.stockQty || 0) <= (p.minStockQty || 0)
                              ? 'text-amber-400 font-semibold'
                              : 'text-slate-400'
                          }">
                            ${
                              p.trackStock
                                ? `Stock: ${p.stockQty || 0} ${escapeHtml(p.unit)}${(p.stockQty || 0) <= (p.minStockQty || 0) ? ' · Baixo' : ''}`
                                : 'Sem controlo de stock'
                            }
                          </div>
                        </div>

                        <div class="flex items-center gap-1.5 shrink-0">
                          ${
                            canManageProducts
                              ? `<button
                                  type="button"
                                  data-action="mobile-edit-product"
                                  data-product-id="${escapeHtml(p.id)}"
                                  class="h-10 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium flex items-center gap-1 active:scale-95"
                                >
                                  ${ICONS.edit}
                                  <span>Editar</span>
                                </button>`
                              : ''
                          }
                          ${
                            canSellPos
                              ? `<button
                                  type="button"
                                  data-action="mobile-add-product"
                                  data-product-id="${escapeHtml(p.id)}"
                                  class="h-10 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 active:scale-95"
                                >
                                  ${ICONS.plus}
                                  <span>Vender</span>
                                </button>`
                              : ''
                          }
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>`
      }
    </div>
  `;
}

// ==================== 3. ECRÃ DE FATURAÇÃO OPERACIONAL (MOBILE POS) ====================
function renderMobileActionFeedbackBanner(props: MobileOperationalProps): string {
  const fb = props.mobileActionFeedback;
  if (!fb || !fb.message) return '';
  return `
    <div class="px-3.5 pt-3 max-w-lg mx-auto w-full">
      <div
        role="${fb.isError ? 'alert' : 'status'}"
        class="p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
          fb.isError
            ? 'bg-red-950/75 border-red-800 text-red-200'
            : 'bg-emerald-950/75 border-emerald-800 text-emerald-200'
        }"
      >
        <span class="shrink-0 mt-0.5">${fb.isError ? ICONS.ban : ICONS.check}</span>
        <span>${escapeHtml(fb.message)}</span>
      </div>
    </div>
  `;
}

function renderMobileSaleWorkspace(props: MobileOperationalProps): string {
  if (props.trialEvaluation?.isExpired) {
    return `
      <div class="relative min-h-[75dvh]">
        ${renderAnonymousTrialBlockingPanel({
          evaluation: props.trialEvaluation,
          isOnline: props.isOnline,
          isSignedIn: Boolean(props.user),
          isSyncing: Boolean(props.isSyncing),
          syncMessage: props.syncMessage,
          darkTheme: true,
          isMobile: true,
        })}
      </div>
    `;
  }
  const { mobileCheckoutStep } = props;
  if (mobileCheckoutStep === 'PAYMENT') {
    return `${renderMobileActionFeedbackBanner(props)}${renderMobilePaymentStep(props)}`;
  }
  if (mobileCheckoutStep === 'SUCCESS') {
    return renderMobileSuccessStep(props);
  }
  return `${renderMobileActionFeedbackBanner(props)}${renderMobileCartStep(props)}`;
}

function renderMobileCartStep(props: MobileOperationalProps): string {
  const {
    cart,
    products,
    customers,
    selectedCustomerId,
    mobileSaleSearchInput,
  } = props;
  const experienceMode = props.experienceMode ?? 'PRO';
  const isSimple = experienceMode === 'SIMPLE';
  const directCustId = getDirectCustomerIdForCompany(props.activeCompany.id);
  const saleSearchValue = mobileSaleSearchInput ?? '';

  const totals = calculateInvoiceTotals(cart, 0);
  const activeCustomer =
    customers.find((c) => c.id === selectedCustomerId) ||
    customers[0] || {
      id: directCustId,
      name: 'Consumidor final',
      nif: '999999999',
    };

  // Filtragem inteligente para pesquisa na venda mobile (omissão de acentuação, prefixos e códigos)
  const query = saleSearchValue.trim();
  const activeCatalogProducts = products.filter((p) => p.active !== false);
  const searchOutcome = query
    ? searchProductsSmart(activeCatalogProducts, query)
    : { matches: [], suggestions: [], exactCodeMatch: null };
  const searchResults = searchOutcome.matches.slice(0, 12);
  const searchSuggestions =
    searchResults.length === 0 ? searchOutcome.suggestions : [];

  return `
    <div class="px-3.5 pt-2.5 pb-20 flex flex-col gap-3 max-w-lg mx-auto w-full min-w-0">
      <!-- Top Bar da Venda (48px) -->
      <div class="min-h-[48px] flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80 min-w-0">
        <div class="flex items-center gap-2 min-w-0">
          <button
            type="button"
            data-action="mobile-tab-home"
            class="h-11 w-11 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white active:scale-95 shrink-0"
            title="Voltar ao início"
            aria-label="Voltar ao início"
          >
            ${ICONS.home}
          </button>
          <div class="min-w-0">
            <h2 class="text-sm font-semibold text-white leading-tight truncate">Nova venda</h2>
            <span class="text-[11px] text-emerald-400 font-medium truncate block">Funciona offline</span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          ${
            cart.length > 0
              ? `${
                  !isSimple
                    ? `<button
                        type="button"
                        data-action="whatsapp-quote"
                        class="h-10 px-2.5 rounded-lg bg-emerald-600/15 border border-emerald-700/50 text-emerald-300 text-xs font-semibold flex items-center gap-1 active:scale-95"
                        title="Enviar orçamento em PDF pelo WhatsApp"
                      >
                        ${ICONS.whatsapp}
                        <span>Orçamento</span>
                      </button>`
                    : ''
                }
                <button
                  type="button"
                  data-action="mobile-cart-clear"
                  class="h-10 px-2.5 rounded-lg bg-red-950/40 border border-red-900/50 text-red-300 text-xs font-medium flex items-center gap-1 active:scale-95"
                  title="Limpar talão"
                >
                  ${ICONS.trash}
                  <span>Limpar</span>
                </button>`
              : ''
          }
        </div>
      </div>

      <!-- Cliente compacto -->
      <section class="bg-slate-900/85 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2 min-w-0">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <div class="h-8 w-8 rounded-lg bg-slate-800 flex items-center justify-center text-slate-300 shrink-0">
            ${ICONS.user}
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-xs font-semibold text-white truncate">${escapeHtml(activeCustomer.name)}</p>
            <p class="text-[11px] text-slate-400 font-mono tabular-nums truncate">NIF ${escapeHtml(activeCustomer.nif || '999999999')}</p>
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          ${
            activeCustomer.id !== directCustId
              ? `<button
                  type="button"
                  data-action="select-final-consumer"
                  class="min-h-[36px] text-[11px] text-slate-200 hover:text-white font-medium px-2 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center"
                >C. Final</button>`
              : ''
          }
          <button
            type="button"
            data-action="mobile-open-customer-picker"
            class="min-h-[36px] text-xs text-blue-400 hover:text-blue-300 font-medium px-2 rounded-lg hover:bg-slate-800 inline-flex items-center"
          >Alterar</button>
          ${
            props.canCreateCustomers
              ? `<button
                  type="button"
                  data-action="mobile-open-quick-customer"
                  class="min-h-[36px] text-xs text-emerald-400 hover:text-emerald-300 font-medium px-2 rounded-lg hover:bg-slate-800 inline-flex items-center"
                >+ Novo</button>`
              : ''
          }
        </div>
      </section>

      <!-- Barra de Pesquisa Contextual de Artigos (sem catálogo aberto por omissão) -->
      <section class="flex flex-col gap-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-medium text-slate-300">Pesquisar artigo</span>
          ${
            props.canManageProducts
              ? `<button
                  type="button"
                  data-action="mobile-open-quick-product"
                  class="min-h-[36px] text-xs text-emerald-400 hover:text-emerald-300 font-medium px-2 rounded-lg hover:bg-slate-800 inline-flex items-center transition-colors"
                >+ Cadastrar artigo</button>`
              : ''
          }
        </div>

        <div class="flex items-center gap-2">
          <div class="relative flex-1 min-w-0">
            <input
              type="text"
              id="mobile-sale-search-input"
              value="${escapeHtml(saleSearchValue)}"
              placeholder="Nome inicial, sem acentos ou código..."
              class="w-full h-11 pl-10 pr-11 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors"
            />
            <span class="absolute left-3 top-3 text-slate-400 pointer-events-none">${ICONS.search}</span>
            ${
              saleSearchValue
                ? `<button
                    type="button"
                    data-action="mobile-clear-sale-search"
                    aria-label="Limpar pesquisa"
                    class="h-10 w-10 absolute right-0.5 top-0.5 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
                  >${ICONS.close}</button>`
                : ''
            }
          </div>
          <button
            type="button"
            data-action="mobile-open-camera-scanner"
            data-value="SALE"
            aria-label="Ler código com a câmara"
            title="Ler código de barras com a câmara"
            class="h-11 w-11 rounded-xl bg-blue-600/15 border border-blue-500/40 text-blue-300 hover:bg-blue-600 hover:text-white flex items-center justify-center shrink-0 active:scale-95 transition-colors"
          >
            ${ICONS.camera}
          </button>
        </div>

        <!-- Resultados da Pesquisa (se houver query) -->
        ${
          query
            ? `
            <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-800/80 shadow-lg max-h-60 overflow-y-auto">
              ${
                searchResults.length === 0
                  ? searchSuggestions.length > 0
                    ? `<div class="px-3 py-2 text-[11px] text-slate-400 bg-slate-950/60">
                        Sugestões próximas para «${escapeHtml(query)}»:
                      </div>
                      ${searchSuggestions
                        .map(
                          (p) => `
                        <div class="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-800/50">
                          <div class="min-w-0 flex-1">
                            <p class="text-xs font-semibold text-white truncate">${escapeHtml(p.name)}</p>
                            <p class="text-[11px] text-slate-300 font-mono tabular-nums">
                              ${formatKzNumber(p.price)} Kz / ${escapeHtml(p.unit)}
                              ${!isSimple && p.trackStock ? ` · Stock: ${p.stockQty || 0}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            data-action="mobile-add-product"
                            data-product-id="${escapeHtml(p.id)}"
                            class="min-h-[44px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 active:scale-95 shrink-0"
                          >
                            ${ICONS.plus}
                            <span>Adicionar</span>
                          </button>
                        </div>
                      `
                        )
                        .join('')}`
                    : `<div class="p-4 text-center text-xs text-slate-300 space-y-2">
                      <p>Nenhum artigo encontrado para «${escapeHtml(query)}».</p>
                      ${
                        props.canManageProducts
                          ? `<button
                              type="button"
                              data-action="mobile-open-quick-product"
                              class="min-h-[44px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                            >+ Cadastrar este artigo</button>`
                          : ''
                      }
                    </div>`
                  : searchResults
                      .map(
                        (p) => `
                    <div class="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-800/50">
                      <div class="min-w-0 flex-1">
                        <p class="text-xs font-semibold text-white truncate">${escapeHtml(p.name)}</p>
                        <p class="text-[11px] text-slate-300 font-mono tabular-nums">
                          ${formatKzNumber(p.price)} Kz / ${escapeHtml(p.unit)}
                          ${!isSimple && p.trackStock ? ` · Stock: ${p.stockQty || 0}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-action="mobile-add-product"
                        data-product-id="${escapeHtml(p.id)}"
                        class="min-h-[44px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 active:scale-95 shrink-0"
                      >
                        ${ICONS.plus}
                        <span>Adicionar</span>
                      </button>
                    </div>
                  `
                      )
                      .join('')
              }
            </div>
          `
            : ''
        }
      </section>

      <!-- Lista de Artigos no Carrinho -->
      <section class="flex flex-col gap-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-400">
            Itens no carrinho (${cart.length})
          </span>
          ${
            !isSimple && cart.length > 0
              ? `<span class="text-xs text-slate-400 font-mono tabular-nums">Subtotal ${formatKzNumber(totals.merchandiseTotal)} Kz</span>`
              : ''
          }
        </div>

        ${
          cart.length === 0
            ? `
            <div class="p-5 rounded-xl bg-slate-900/50 border border-slate-800 text-center flex flex-col items-center justify-center gap-2">
              <div class="h-9 w-9 rounded-lg bg-slate-800/80 flex items-center justify-center text-slate-300">
                ${ICONS.shoppingCart}
              </div>
              <p class="text-sm font-medium text-slate-200">
                ${products.length === 0 ? 'Ainda não tem artigos para vender' : 'O carrinho está vazio'}
              </p>
              <p class="text-xs text-slate-400 max-w-xs leading-relaxed">
                ${
                  products.length === 0
                    ? 'Cadastre o primeiro artigo ou importe a sua lista para iniciar a venda.'
                    : 'Procure pelas iniciais, código ou leia com a câmara acima para adicionar artigos.'
                }
              </p>
              ${
                products.length === 0 && props.canManageProducts
                  ? `<div class="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        data-action="mobile-open-quick-product"
                        class="min-h-[44px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                      >+ Cadastrar primeiro artigo</button>
                      <button
                        type="button"
                        data-action="open-bulk-import-products"
                        class="min-h-[44px] px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
                      >Importar Excel / CSV</button>
                    </div>`
                  : ''
              }
            </div>
          `
            : `
            <div class="rounded-xl bg-slate-900/85 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
              ${cart
                .map((item) => {
                  const lineTotal = roundKz(item.qty * item.unitPrice * (1 - (item.discountPct || 0) / 100));
                  return `
                    <div class="p-2.5 flex items-center justify-between gap-2 min-w-0">
                      <div class="min-w-0 flex-1">
                        <p class="text-sm font-medium text-white truncate">${escapeHtml(item.description)}</p>
                        <p class="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                          ${formatKzNumber(item.unitPrice)} Kz / ${escapeHtml(item.unit)} · <span class="text-blue-400 font-semibold">${formatKzNumber(lineTotal)} Kz</span>
                        </p>
                      </div>

                      <!-- Stepper Ergonómico (>=44px de toque mínimo) -->
                      <div class="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-action="mobile-qty-decrement"
                          data-product-id="${escapeHtml(item.productId)}"
                          class="h-11 w-11 rounded-lg bg-slate-800 hover:bg-slate-700 active:scale-95 flex items-center justify-center text-white"
                          title="Diminuir"
                          aria-label="Diminuir quantidade"
                        >
                          ${ICONS.minus}
                        </button>
                        <span class="w-7 text-center font-semibold text-sm text-white font-mono tabular-nums">
                          ${item.qty}
                        </span>
                        <button
                          type="button"
                          data-action="mobile-qty-increment"
                          data-product-id="${escapeHtml(item.productId)}"
                          class="h-11 w-11 rounded-lg bg-blue-600 hover:bg-blue-500 active:scale-95 flex items-center justify-center text-white"
                          title="Aumentar"
                          aria-label="Aumentar quantidade"
                        >
                          ${ICONS.plus}
                        </button>
                        <button
                          type="button"
                          data-action="mobile-cart-remove"
                          data-product-id="${escapeHtml(item.productId)}"
                          class="h-11 w-11 rounded-lg text-red-400 hover:bg-red-950/50 active:scale-95 flex items-center justify-center"
                          title="Remover linha"
                          aria-label="Remover artigo"
                        >
                          ${ICONS.trash}
                        </button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `
        }
      </section>

      <!-- Totais Resumidos -->
      ${
        cart.length > 0
          ? `
          <section class="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-col gap-1.5 text-xs">
            ${
              !isSimple
                ? `<div class="flex justify-between text-slate-300">
                    <span>Subtotal mercadorias</span>
                    <span class="font-mono tabular-nums">${formatKzNumber(totals.merchandiseTotal)} Kz</span>
                  </div>
                  ${
                    totals.taxTotal > 0
                      ? `<div class="flex justify-between text-slate-300">
                          <span>IVA geral (14%)</span>
                          <span class="font-mono tabular-nums">${formatKzNumber(totals.taxTotal)} Kz</span>
                        </div>`
                      : ''
                  }`
                : ''
            }
            <div class="flex justify-between text-sm font-bold text-white ${isSimple ? '' : 'pt-1.5 border-t border-slate-800'}">
              <span>Total a pagar</span>
              <span class="text-blue-400 font-mono tabular-nums">${formatKzNumber(totals.grandTotal)} Kz</span>
            </div>
          </section>
        `
          : ''
      }
    </div>

    <!-- Barra compacta de confirmação acima da navegação -->
    <div class="fixed bottom-16 left-0 right-0 px-3 py-2 bg-[#0B1220]/95 backdrop-blur border-t border-slate-800/90 z-30">
      <div class="max-w-lg mx-auto flex items-center gap-3">
        <div class="min-w-0 shrink-0">
          <span class="text-[11px] text-slate-400 block leading-tight">Total</span>
          <span class="text-base font-bold text-white font-mono tabular-nums leading-tight block">
            ${formatKzNumber(totals.grandTotal)} Kz
          </span>
        </div>
        <button
          type="button"
          data-action="mobile-go-checkout"
          ${cart.length === 0 ? 'disabled' : ''}
          class="flex-1 h-11 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all ${
            cart.length > 0
              ? 'bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white'
              : 'bg-slate-800 text-slate-400 cursor-not-allowed'
          }"
        >
          <span>Ir para pagamento</span>
          ${ICONS.chevronRight}
        </button>
      </div>
    </div>
  `;
}

// ==================== 4. ETAPA DE PAGAMENTO (CHECKOUT FOCADO) ====================
function renderMobilePaymentStep(props: MobileOperationalProps): string {
  const { cart, paymentMethod, docType, amountReceivedInput } = props;
  const totals = calculateInvoiceTotals(cart, 0);
  const grandTotal = totals.grandTotal;
  const splitInputs = props.splitInputs || {
    Dinheiro: '',
    Multicaixa: '',
    Transferência: '',
  };
  const transferRef = props.transferReference || '';

  const parseNum = (raw: string): number => {
    const cleaned = (raw || '').replace(/\s/g, '').replace(',', '.');
    const n = parseFloat(cleaned);
    return Number.isFinite(n) && n >= 0 ? roundKz(n) : 0;
  };

  const splitCash = parseNum(splitInputs.Dinheiro);
  const splitMcx = parseNum(splitInputs.Multicaixa);
  const splitTrf = parseNum(splitInputs.Transferência);
  const splitSum = roundKz(splitCash + splitMcx + splitTrf);

  const numericReceived =
    paymentMethod === 'Combinado'
      ? splitSum
      : amountReceivedInput.trim() === ''
        ? grandTotal
        : parseNum(amountReceivedInput);
  const change = Math.max(0, roundKz(numericReceived - grandTotal));
  const missing = Math.max(0, roundKz(grandTotal - numericReceived));

  const methods: { id: PaymentMethod; icon: string }[] = [
    { id: 'Dinheiro', icon: ICONS.wallet },
    { id: 'Multicaixa', icon: ICONS.receipt },
    { id: 'Transferência', icon: ICONS.arrowUpRight },
    { id: 'Combinado', icon: ICONS.exchange },
  ];

  return `
    <div class="px-3.5 pt-2.5 pb-6 flex flex-col gap-3 max-w-lg mx-auto w-full min-w-0">
      <!-- Top Bar (48px) -->
      <div class="min-h-[48px] flex items-center justify-between pb-2 border-b border-slate-800/80">
        <button
          type="button"
          data-action="mobile-back-to-cart"
          class="h-11 px-3 rounded-lg bg-slate-900 border border-slate-800 flex items-center gap-1.5 text-slate-200 hover:text-white text-xs font-semibold active:scale-95"
        >
          ${ICONS.chevronDown}
          <span>Voltar aos artigos</span>
        </button>
        <span class="text-xs text-slate-400 font-mono tabular-nums">${cart.length} ${cart.length === 1 ? 'artigo' : 'artigos'}</span>
      </div>

      <!-- Resumo do Total -->
      <section class="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 text-center">
        <span class="text-xs text-slate-400 block font-medium">Total a pagar</span>
        <h2 class="text-2xl font-bold text-white font-mono tabular-nums mt-0.5">${formatKzNumber(grandTotal)} Kz</h2>
      </section>

      <!-- 1. Método de Pagamento (48px) -->
      <section class="flex flex-col gap-2">
        <span class="text-xs font-semibold text-slate-200">1. Forma de pagamento</span>
        <div class="grid grid-cols-2 gap-2">
          ${methods
            .map(
              (m) => `
            <button
              type="button"
              data-action="mobile-select-payment"
              data-value="${escapeHtml(m.id)}"
              class="h-12 rounded-xl border font-semibold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                paymentMethod === m.id
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-700'
              }"
            >
              ${m.icon}
              <span>${escapeHtml(m.id)}</span>
            </button>
          `
            )
            .join('')}
        </div>
      </section>

      <!-- 2. Valor Recebido / Divisão por Método -->
      ${
        paymentMethod === 'Dinheiro'
          ? `
        <section class="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex flex-col gap-2.5">
          <span class="text-xs font-semibold text-slate-200">2. Confirmar dinheiro entregue</span>

          <!-- Atalhos de Notas Rápidas -->
          <div class="flex flex-wrap gap-1.5">
            <button
              type="button"
              data-action="mobile-set-received"
              data-value="${grandTotal}"
              class="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono tabular-nums text-emerald-300 font-semibold"
            >
              Exacto (${formatKzNumber(grandTotal)})
            </button>
            <button
              type="button"
              data-action="mobile-add-received"
              data-value="1000"
              class="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono tabular-nums text-slate-200"
            >+1.000</button>
            <button
              type="button"
              data-action="mobile-add-received"
              data-value="2000"
              class="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono tabular-nums text-slate-200"
            >+2.000</button>
            <button
              type="button"
              data-action="mobile-add-received"
              data-value="5000"
              class="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono tabular-nums text-slate-200"
            >+5.000</button>
            <button
              type="button"
              data-action="mobile-add-received"
              data-value="10000"
              class="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono tabular-nums text-slate-200"
            >+10.000</button>
          </div>

          <div class="relative">
            <input
              type="text"
              inputmode="decimal"
              id="mobile-amount-received-input"
              value="${escapeHtml(amountReceivedInput)}"
              placeholder="${formatKzNumber(grandTotal)}"
              class="w-full h-11 px-3.5 pr-10 rounded-xl bg-slate-950 border border-slate-700 text-base font-bold text-white font-mono tabular-nums focus:outline-none focus:border-blue-500"
            />
            <span class="absolute right-3.5 top-3 text-xs text-slate-400 font-mono">Kz</span>
          </div>

          <div class="px-3 py-2 rounded-lg ${
            numericReceived >= grandTotal ? 'bg-emerald-950/40 border border-emerald-900/60' : 'bg-amber-950/40 border border-amber-900/60'
          } flex items-center justify-between">
            <span class="text-xs ${numericReceived >= grandTotal ? 'text-emerald-300' : 'text-amber-200'} font-medium">
              ${numericReceived >= grandTotal ? 'Troco a devolver' : 'Falta receber'}
            </span>
            <span class="text-sm font-bold ${numericReceived >= grandTotal ? 'text-emerald-400' : 'text-amber-300'} font-mono tabular-nums">
              ${formatKzNumber(numericReceived >= grandTotal ? change : missing)} Kz
            </span>
          </div>
        </section>
      `
          : paymentMethod === 'Combinado'
            ? `
        <section class="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex flex-col gap-2.5">
          <span class="text-xs font-semibold text-slate-200">2. Dividir valor por pagamento</span>
          ${(['Dinheiro', 'Multicaixa', 'Transferência'] as const)
            .map(
              (m) => `
            <div class="flex items-center gap-2">
              <span class="w-24 text-xs text-slate-200 shrink-0">${m}</span>
              <input
                id="mobile-split-amt-${m}"
                type="text"
                inputmode="decimal"
                data-field="split-amount-live"
                data-id="${m}"
                value="${escapeHtml(splitInputs[m] || '')}"
                placeholder="0,00"
                class="flex-1 min-w-0 h-10 px-3 bg-slate-950 border border-slate-700 rounded-xl text-sm font-mono font-semibold text-white text-right tabular-nums focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                data-action="fill-split-remainder"
                data-value="${m}"
                class="h-10 px-3 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
              >Restante</button>
            </div>
          `
            )
            .join('')}
          <input
            id="mobile-transfer-ref-input"
            type="text"
            maxlength="80"
            data-field="transfer-ref-live"
            value="${escapeHtml(transferRef)}"
            placeholder="Referência da transferência ou comprovativo (opcional)"
            class="w-full h-10 px-3 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
          />
          <div class="px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between text-xs tabular-nums">
            <span class="text-slate-300">Soma: <strong class="font-mono text-white">${formatKzNumber(splitSum)} Kz</strong></span>
            ${
              missing > 0
                ? `<span class="text-amber-300 font-bold font-mono">Falta: ${formatKzNumber(missing)} Kz</span>`
                : `<span class="text-emerald-400 font-bold font-mono">Troco: ${formatKzNumber(change)} Kz</span>`
            }
          </div>
        </section>
      `
            : `
        <section class="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-200">2. Pagamento por ${escapeHtml(paymentMethod)}</span>
            <span class="text-xs font-bold font-mono tabular-nums text-emerald-400">${formatKzNumber(grandTotal)} Kz</span>
          </div>
          <input
            id="mobile-transfer-ref-input"
            type="text"
            maxlength="80"
            data-field="transfer-ref-live"
            value="${escapeHtml(transferRef)}"
            placeholder="${paymentMethod === 'Transferência' ? 'N.º da referência da transferência (opcional)' : 'N.º do comprovativo Multicaixa (opcional)'}"
            class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
          />
        </section>
      `
      }

      <!-- 3. Tipo de Documento Fiscal -->
      <section class="flex flex-col gap-2">
        <span class="text-xs font-semibold text-slate-200">3. Tipo de documento</span>
        <div class="grid grid-cols-2 gap-2">
          ${(['FR', 'FP'] as DocumentType[])
            .map(
              (dt) => `
            <button
              type="button"
              data-action="mobile-select-doctype"
              data-value="${dt}"
              class="h-11 rounded-xl border text-xs font-semibold transition-all active:scale-[0.98] ${
                docType === dt
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-300'
              }"
            >
              ${dt === 'FR' ? 'Factura-Recibo' : 'Proforma (Orçamento)'}
            </button>
          `
            )
            .join('')}
        </div>
      </section>

      <!-- Pré-visualização Retráctil do Talão -->
      <section class="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden">
        <button
          type="button"
          data-action="toggle-mobile-preview"
          aria-expanded="${props.mobilePreviewOpen ? 'true' : 'false'}"
          class="w-full min-h-[44px] px-3 py-2 flex items-center justify-between text-xs font-medium text-slate-200 hover:bg-slate-800/60 transition-colors"
        >
          <span class="flex items-center gap-2">
            ${ICONS.fileA4}
            <span>Pré-visualizar talão</span>
          </span>
          <span class="text-blue-400">${props.mobilePreviewOpen ? 'Ocultar' : 'Abrir'}</span>
        </button>
        ${
          props.mobilePreviewOpen
            ? `<div class="p-3 bg-white text-slate-900 border-t border-slate-800 overflow-x-auto">
                ${
                  props.mobilePreviewHtml ||
                  '<div class="py-4 text-center text-xs text-slate-600">A preparar pré-visualização do talão…</div>'
                }
              </div>`
            : ''
        }
      </section>

      <!-- Finalização -->
      <div class="pt-1 flex flex-col gap-2">
        <button
          type="button"
          data-action="mobile-confirm-emit"
          data-value="print"
          ${props.isEmitting ? 'disabled' : ''}
          class="w-full h-[52px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2"
        >
          ${ICONS.printer}
          <span>${
            props.isEmitting
              ? 'A emitir documento...'
              : docType === 'FP'
                ? 'Emitir proforma e imprimir'
                : 'Emitir e imprimir talão'
          }</span>
        </button>

        <button
          type="button"
          data-action="mobile-confirm-emit"
          data-value="save"
          ${props.isEmitting ? 'disabled' : ''}
          class="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-50 active:scale-[0.98] text-slate-100 text-xs font-semibold flex items-center justify-center gap-2"
        >
          ${ICONS.check}
          <span>${docType === 'FP' ? 'Guardar proforma sem imprimir' : 'Concluir sem imprimir'}</span>
        </button>

        <button
          type="button"
          data-action="mobile-back-to-cart"
          class="w-full min-h-[44px] rounded-xl bg-transparent hover:bg-slate-900 text-slate-400 hover:text-slate-200 text-xs font-medium"
        >
          Voltar para corrigir artigos
        </button>
      </div>
    </div>
  `;
}

// ==================== 5. ETAPA DE SUCESSO DA VENDA ====================
function renderMobileSuccessStep(props: MobileOperationalProps): string {
  const { lastEmittedInvoice } = props;
  const invoice = lastEmittedInvoice;

  if (!invoice) {
    return `
      <div class="p-6 text-center text-slate-400">
        <p>Nenhuma venda recente.</p>
        <button type="button" data-action="mobile-go-sale" class="mt-4 min-h-[44px] px-4 bg-blue-600 text-white rounded-xl text-xs font-semibold">Iniciar venda</button>
      </div>
    `;
  }

  return `
    <div class="px-3.5 pt-4 pb-6 flex flex-col gap-3.5 max-w-lg mx-auto w-full min-w-0 text-center">
      <div class="pt-2 flex flex-col items-center">
        <div class="h-14 w-14 rounded-full bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mb-2">
          ${ICONS.checkCircle2}
        </div>
        <h2 class="text-lg font-bold text-white">Venda concluída</h2>
        <p class="text-xs text-slate-400 mt-0.5">Documento fiscal validado e assinado</p>
      </div>

      <!-- Detalhes do Documento Emitido -->
      <section class="bg-slate-900/90 border border-slate-800 rounded-xl divide-y divide-slate-800/80 text-left overflow-hidden">
        <div class="px-3.5 py-2.5 flex justify-between items-center gap-2">
          <span class="text-xs text-slate-400">Documento</span>
          <span class="text-sm font-semibold text-white font-mono tabular-nums">${escapeHtml(invoice.number)}</span>
        </div>
        <div class="px-3.5 py-2.5 flex justify-between items-center gap-2">
          <span class="text-xs text-slate-400">Cliente</span>
          <span class="text-xs font-medium text-white truncate max-w-[200px]">${escapeHtml(invoice.customerName)}</span>
        </div>
        <div class="px-3.5 py-2.5 flex justify-between items-center gap-2">
          <span class="text-xs text-slate-400">Pagamento</span>
          <span class="text-xs font-medium text-white">${escapeHtml(invoice.paymentMethod)}</span>
        </div>
        <div class="px-3.5 py-3 flex justify-between items-center gap-2">
          <span class="text-sm font-semibold text-white">Total pago</span>
          <span class="text-base font-bold text-emerald-400 font-mono tabular-nums">${formatKzNumber(invoice.grandTotal)} Kz</span>
        </div>
      </section>

      <!-- Ações de Impressão e Partilha -->
      <div class="flex flex-col gap-2">
        <button
          type="button"
          data-action="whatsapp-invoice"
          data-invoice-id="${escapeHtml(invoice.id)}"
          class="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2"
        >
          ${ICONS.whatsapp}
          <span>Enviar PDF pelo WhatsApp</span>
        </button>

        <button
          type="button"
          data-action="mobile-print-receipt"
          data-invoice-id="${escapeHtml(invoice.id)}"
          class="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2"
        >
          ${ICONS.printer}
          <span>Imprimir talão térmico (80mm)</span>
        </button>

        <button
          type="button"
          data-action="mobile-print-a4"
          data-invoice-id="${escapeHtml(invoice.id)}"
          class="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 border border-slate-800"
        >
          ${ICONS.fileA4}
          <span>Ver / imprimir factura A4</span>
        </button>

        <button
          type="button"
          data-action="mobile-start-new-sale"
          class="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2 mt-1"
        >
          ${ICONS.plus}
          <span>Iniciar nova venda</span>
        </button>
      </div>
    </div>
  `;
}

// ==================== 6. ECRÃ DE DOCUMENTOS (HISTÓRICO) ====================
function renderMobileDocs(props: MobileOperationalProps): string {
  const { invoices, mobileSearchQuery } = props;
  const query = (mobileSearchQuery || '').trim().toLowerCase();

  const filtered = query
    ? invoices.filter(
        (i) =>
          i.number.toLowerCase().includes(query) ||
          i.customerName.toLowerCase().includes(query) ||
          (i.customerNif && i.customerNif.toLowerCase().includes(query))
      )
    : invoices;

  return `
    <div class="px-3.5 pt-2.5 pb-4 flex flex-col gap-3 max-w-lg mx-auto w-full min-w-0">
      <div class="min-h-[48px] flex items-center justify-between pb-2 border-b border-slate-800/80">
        <h2 class="text-sm font-semibold text-white">Documentos Emitidos</h2>
        <span class="text-xs text-slate-400 font-mono tabular-nums">${invoices.length} total</span>
      </div>

      <!-- Barra de Pesquisa de Documentos -->
      <div class="relative">
        <input
          type="text"
          id="mobile-docs-search-input"
          value="${escapeHtml(mobileSearchQuery)}"
          placeholder="Pesquisar por número ou cliente..."
          class="w-full h-11 pl-10 pr-11 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
        />
        <span class="absolute left-3 top-3 text-slate-400 pointer-events-none">${ICONS.search}</span>
        ${
          mobileSearchQuery
            ? `<button
                type="button"
                data-action="mobile-clear-docs-search"
                aria-label="Limpar pesquisa"
                class="h-10 w-10 absolute right-0.5 top-0.5 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
              >${ICONS.close}</button>`
            : ''
        }
      </div>

      <!-- Lista plana de Documentos -->
      ${
        filtered.length === 0
          ? `<div class="p-5 text-center text-xs text-slate-300 bg-slate-900/50 rounded-xl border border-slate-800 flex flex-col items-center gap-2.5">
              <p class="leading-relaxed">
                ${
                  invoices.length === 0
                    ? 'Ainda não emitiu documentos. Inicie uma venda para gerar a primeira factura ou proforma.'
                    : `Nenhum documento encontrado para «${escapeHtml(mobileSearchQuery)}».`
                }
              </p>
              ${
                query
                  ? `<button
                      type="button"
                      data-action="mobile-clear-docs-search"
                      class="min-h-[44px] px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
                    >Limpar pesquisa</button>`
                  : ''
              }
            </div>`
          : `<div class="rounded-xl bg-slate-900/85 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
              ${filtered
                .slice(0, 30)
                .map(
                  (inv) => `
              <div class="p-3 flex flex-col gap-2 min-w-0">
                <div class="flex items-center justify-between gap-2 min-w-0">
                  <span class="text-xs font-semibold text-white font-mono tabular-nums truncate">${escapeHtml(inv.number)}</span>
                  <span class="text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0 ${
                    inv.status === 'cancelled'
                      ? 'bg-red-950/60 text-red-300 border border-red-900/60'
                      : 'bg-emerald-950/60 text-emerald-300 border border-emerald-900/60'
                  }">
                    ${inv.status === 'cancelled' ? 'Anulado' : 'Emitido'}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-2 text-xs min-w-0">
                  <span class="truncate text-slate-300 font-medium min-w-0">${escapeHtml(inv.customerName)}</span>
                  <span class="font-bold text-white font-mono tabular-nums shrink-0">${formatKzNumber(inv.grandTotal)} Kz</span>
                </div>
                <div class="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span class="text-[11px] font-mono tabular-nums truncate">${formatDateTimePt(inv.issuedAtIso).slashDate} ${formatDateTimePt(inv.issuedAtIso).time}</span>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-action="whatsapp-invoice"
                      data-invoice-id="${escapeHtml(inv.id)}"
                      class="h-10 px-2.5 rounded-lg bg-emerald-950/50 border border-emerald-800/60 text-emerald-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1 active:scale-95"
                    >
                      ${ICONS.whatsapp}
                      <span>WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      data-action="mobile-print-receipt"
                      data-invoice-id="${escapeHtml(inv.id)}"
                      class="h-10 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-blue-300 hover:text-white text-xs font-medium inline-flex items-center active:scale-95"
                    >Talão</button>
                    <button
                      type="button"
                      data-action="mobile-print-a4"
                      data-invoice-id="${escapeHtml(inv.id)}"
                      class="h-10 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white text-xs font-medium inline-flex items-center active:scale-95"
                    >A4</button>
                  </div>
                </div>
              </div>
            `
                )
                .join('')}
            </div>`
      }
    </div>
  `;
}

// ==================== 7. ECRÃ DE CLIENTES ====================
function renderMobileCustomers(props: MobileOperationalProps): string {
  const { activeCompany, customers, canEditExistingCustomers } = props;
  const canCreateCustomers = Boolean(props.canCreateCustomers);
  const canSellPos = Boolean(props.canSellPos);
  const directCustId = getDirectCustomerIdForCompany(activeCompany.id);

  return `
    <div class="px-3.5 pt-2.5 pb-4 flex flex-col gap-3 max-w-lg mx-auto w-full min-w-0">
      <div class="min-h-[48px] flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80 min-w-0">
        <div class="min-w-0">
          <h2 class="text-sm font-semibold text-white truncate">Clientes</h2>
          <p class="text-[11px] text-slate-400 font-mono tabular-nums">${customers.length} registo(s)</p>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${
            canCreateCustomers
              ? `<button
                  type="button"
                  data-action="open-bulk-import-customers"
                  ${props.trialEvaluation?.isExpired ? 'disabled' : ''}
                  title="Importar clientes por Excel ou CSV"
                  class="h-10 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1 active:scale-95 disabled:opacity-40"
                >
                  ${ICONS.upload}
                  <span>Importar</span>
                </button>
                <button
                  type="button"
                  data-action="mobile-open-quick-customer"
                  data-value="FULL"
                  ${props.trialEvaluation?.isExpired ? 'disabled' : ''}
                  class="h-10 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 active:scale-95 disabled:opacity-40"
                >
                  ${ICONS.plus}
                  <span>Novo</span>
                </button>`
              : ''
          }
        </div>
      </div>

      ${
        customers.length === 0 || customers.every((c) => c.id === directCustId)
          ? `<div class="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-center space-y-2.5">
              <p class="text-xs font-semibold text-white">Sem clientes nominais cadastrados</p>
              <p class="text-xs text-slate-400 leading-relaxed">Pode avançar já a vender para Consumidor Final ou criar um cliente em 1 toque.</p>
              <div class="flex flex-wrap items-center justify-center gap-2">
                ${
                  canSellPos
                    ? `<button
                        type="button"
                        data-action="mobile-select-customer-and-sale"
                        data-customer-id="${escapeHtml(directCustId)}"
                        class="min-h-[44px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                      >Vender como Consumidor Final</button>`
                    : ''
                }
                ${
                  canCreateCustomers
                    ? `<button
                        type="button"
                        data-action="mobile-open-quick-customer"
                        data-value="FULL"
                        ${props.trialEvaluation?.isExpired ? 'disabled' : ''}
                        class="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold"
                      >+ Criar cliente</button>`
                    : ''
                }
              </div>
            </div>`
          : ''
      }

      ${
        customers.length > 0
          ? `<div class="rounded-xl bg-slate-900/85 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
              ${customers
                .map((c) => {
                  const isDirect = c.id === directCustId;
                  const cType = inferCustomerType(c, directCustId);
                  const isInactive = c.active === false;
                  const custOpenDebt = isDirect
                    ? 0
                    : props.invoices
                        .filter(
                          (i) =>
                            i.status === 'issued' &&
                            i.customerId === c.id &&
                            typeof i.amountDue === 'number' &&
                            i.amountDue > 0
                        )
                        .reduce((acc, i) => acc + (i.amountDue || 0), 0);
                  return `
                <div class="p-3 flex items-center justify-between gap-2 min-w-0 ${isInactive ? 'opacity-65' : ''}">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 min-w-0">
                      ${
                        c.internalCode
                          ? `<span class="text-[11px] font-mono text-slate-400 shrink-0">${escapeHtml(c.internalCode)}</span>`
                          : ''
                      }
                      <p class="text-sm font-semibold text-white truncate">${escapeHtml(c.name)}</p>
                    </div>
                    <p class="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                      ${escapeHtml(CUSTOMER_TYPE_LABELS[cType])} · ${
                        cType === 'ESTRANGEIRO'
                          ? `${escapeHtml(c.countryCode || 'OUT')} ${escapeHtml(c.foreignTaxId || c.nif)}`
                          : `NIF: ${escapeHtml(c.nif || 'Consumidor Final')}`
                      }${custOpenDebt > 0 ? ` · Dívida: ${formatKzNumber(custOpenDebt)} Kz` : ''}${isInactive ? ' · Inactivo' : ''}
                    </p>
                    ${c.phone ? `<p class="text-[11px] text-slate-400 font-mono">${escapeHtml(c.phone)}</p>` : ''}
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    ${
                      custOpenDebt > 0
                        ? `<button
                            type="button"
                            data-action="whatsapp-collection"
                            data-customer-id="${escapeHtml(c.id)}"
                            title="Enviar cobrança / aviso de vencimento por WhatsApp"
                            class="h-10 px-2.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600 border border-emerald-700/50 text-emerald-300 hover:text-white text-xs font-semibold flex items-center gap-1 active:scale-95"
                          >${ICONS.whatsapp}<span>Cobrar</span></button>`
                        : ''
                    }
                    ${
                      canEditExistingCustomers && !isDirect
                        ? `<button
                            type="button"
                            data-action="mobile-edit-customer"
                            data-customer-id="${escapeHtml(c.id)}"
                            class="h-10 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium active:scale-95"
                          >Editar</button>`
                        : ''
                    }
                    ${
                      canSellPos
                        ? `<button
                            type="button"
                            data-action="mobile-select-customer-and-sale"
                            data-customer-id="${escapeHtml(c.id)}"
                            ${isInactive ? 'disabled' : ''}
                            class="h-10 px-3 rounded-lg bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white disabled:opacity-35 text-xs font-semibold active:scale-95 transition-colors shrink-0"
                          >Vender</button>`
                        : ''
                    }
                  </div>
                </div>
              `;
                })
                .join('')}
            </div>`
          : ''
      }
    </div>
  `;
}

// ==================== 8. MENU "MAIS" ====================
function renderMobileMore(props: MobileOperationalProps): string {
  const { operator, products } = props;
  const allowAdvanced = props.canUseAdvancedExperienceMode !== false;
  const rawExperienceMode = props.experienceMode ?? 'PRO';
  const experienceMode: UiExperienceMode =
    !allowAdvanced && rawExperienceMode === 'ADVANCED' ? 'PRO' : rawExperienceMode;
  const isSimple = experienceMode === 'SIMPLE';
  const isAdvanced = experienceMode === 'ADVANCED';
  const canViewProducts = Boolean(props.canViewProducts);
  const canManageProducts = Boolean(props.canManageProducts);
  const canViewMaster = Boolean(props.canViewMaster);
  const canExportSaft = Boolean(props.canExportSaft);
  const canOperateCash = Boolean(props.canOperateCash);
  const canManageRbac = Boolean(props.canManageRbac);
  const canViewSecurityAudit = Boolean(props.canViewSecurityAudit);

  const menuRows = [
    canViewProducts
      ? `<button
          type="button"
          data-action="mobile-go-products"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-blue-400 shrink-0">${ICONS.package}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">Catálogo de Artigos e Stock (${products.length})</span>
              <span class="text-[11px] text-slate-400 block truncate">Preços, SKU e inventário</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    !isSimple && (canManageProducts || props.canManageCompanySettings)
      ? `<button
          type="button"
          data-action="open-quick-onboarding-wizard"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-blue-400 shrink-0">${ICONS.upload}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">Entrada Rápida (&lt; 10 min)</span>
              <span class="text-[11px] text-slate-400 block truncate">Importar Excel/CSV, caixa e impressora</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    canManageProducts
      ? `<button
          type="button"
          data-action="mobile-open-quick-product"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-emerald-400 shrink-0">${ICONS.plus}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">Cadastrar Novo Artigo</span>
              <span class="text-[11px] text-slate-400 block truncate">Ficha operacional completa</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    isAdvanced && (canManageRbac || canViewSecurityAudit)
      ? `<button
          type="button"
          data-action="open-rbac-mobile-modal"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-blue-300 shrink-0">${ICONS.users}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">Equipa, Funções e Auditoria</span>
              <span class="text-[11px] text-slate-400 block truncate">Utilizadores, PINs, permissões e segurança</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    isAdvanced && canViewMaster
      ? `<button
          type="button"
          data-action="mobile-open-quick-company"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-indigo-400 shrink-0">${ICONS.building}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">Ficha Mestre e Definições</span>
              <span class="text-[11px] text-slate-400 block truncate">Caixa, impressão, dados fiscais, bancos e séries</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    isAdvanced && props.canAccessAccountant
      ? `<button
          type="button"
          data-action="mobile-open-accountant"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-blue-400 shrink-0">${ICONS.chartBar}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">Modo Contabilista</span>
              <span class="text-[11px] text-slate-400 block truncate">IVA, retenções, SAF-T, pacotes .zip e empresas</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    isAdvanced && canExportSaft
      ? `<button
          type="button"
          data-action="mobile-open-saft"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-amber-400 shrink-0">${ICONS.shieldCheck}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">SAF-T (AO) Oficial XML</span>
              <span class="text-[11px] text-slate-400 block truncate">Exportação mensal e conformidade AGT</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    !isSimple && canOperateCash
      ? `<button
          type="button"
          data-action="mobile-open-cash"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-purple-400 shrink-0">${ICONS.wallet}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">Caixa e Sessões</span>
              <span class="text-[11px] text-slate-400 block truncate">Abertura, reforço e fecho de turno</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    isAdvanced && (canViewMaster || props.canManageCompanySettings)
      ? `<button
          type="button"
          data-action="open-new-company-modal"
          class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="text-blue-300 shrink-0">${ICONS.plus}</span>
            <div class="min-w-0">
              <span class="text-sm font-medium text-white block truncate">Cadastrar Nova Empresa</span>
              <span class="text-[11px] text-slate-400 block truncate">${
                props.requiresGoogleSignInForNewCompany
                  ? 'Requer conta Google para 2.ª empresa'
                  : props.companiesCount
                    ? `${props.companiesCount} empresa(s) neste terminal`
                    : 'Criar nova empresa com NIF único'
              }</span>
            </div>
          </div>
          <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
        </button>`
      : '',
    `<button
      type="button"
      data-action="mobile-open-sync"
      class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
    >
      <div class="flex items-center gap-3 min-w-0">
        <span class="text-teal-400 shrink-0">${ICONS.cloud}</span>
        <div class="min-w-0">
          <span class="text-sm font-medium text-white block truncate">Sincronização Cloud</span>
          <span class="text-[11px] text-slate-400 block truncate">${
            props.user?.email
              ? `${escapeHtml(props.user.email)} · ${props.activeCompany.synced ? 'Empresa na Cloud' : 'Aguarda sincronização'}`
              : 'Iniciar sessão Google para sincronizar'
          }</span>
        </div>
      </div>
      <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
    </button>`,
    `<button
      type="button"
      data-action="open-contextual-help"
      class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
    >
      <div class="flex items-center gap-3 min-w-0">
        <span class="text-blue-300 shrink-0">${ICONS.helpCircle}</span>
        <div class="min-w-0">
          <span class="text-sm font-medium text-white block truncate">Ajuda rápida e guia inicial</span>
          <span class="text-[11px] text-slate-400 block truncate">Passo a passo de utilização e dicas</span>
        </div>
      </div>
      <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
    </button>`,
    `<button
      type="button"
      data-action="mobile-switch-to-desktop"
      class="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/60 active:bg-slate-800"
    >
      <div class="flex items-center gap-3 min-w-0">
        <span class="text-slate-300 shrink-0">${ICONS.panelOpen}</span>
        <div class="min-w-0">
          <span class="text-sm font-medium text-white block truncate">Mudar para Vista Desktop</span>
          <span class="text-[11px] text-slate-400 block truncate">Módulos autorizados para o seu perfil</span>
        </div>
      </div>
      <span class="text-slate-500 shrink-0">${ICONS.chevronRight}</span>
    </button>`,
  ].filter(Boolean);

  return `
    <div class="px-3.5 pt-2.5 pb-4 flex flex-col gap-3 max-w-lg mx-auto w-full min-w-0">
      <div class="min-h-[48px] pb-2 border-b border-slate-800/80 flex items-center justify-between gap-2 min-w-0">
        <div class="min-w-0">
          <h2 class="text-sm font-semibold text-white truncate">Mais opções</h2>
          <p class="text-[11px] text-slate-400 truncate">
            ${escapeHtml(props.unlockedOperatorName || `Op. ${operator}`)} · ${escapeHtml(props.unlockedRoleLabel || 'Operador')}
          </p>
        </div>
        <button
          type="button"
          data-action="lock-terminal-now"
          class="h-10 px-3 rounded-lg bg-red-950/60 border border-red-800/70 text-red-200 text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          ${ICONS.lock}
          <span>Bloquear</span>
        </button>
      </div>

      ${renderExperienceModeSelector({
        mode: experienceMode,
        variant: 'mobile-card',
        allowAdvanced,
        allowAccountant: Boolean(props.canAccessAccountant),
      })}

      <div class="rounded-xl bg-slate-900/85 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
        ${menuRows.join('')}
      </div>
    </div>
  `;
}

// ==================== 9. BARRA DE NAVEGAÇÃO INFERIOR FIXA ====================
function renderMobileBottomNav(
  activeTab: MobileTab,
  cartItemCount: number,
  props: MobileOperationalProps
): string {
  const tabs: { id: MobileTab; label: string; icon: string; badge?: number; visible: boolean }[] = [
    { id: 'HOME', label: 'Início', icon: ICONS.home, visible: true },
    { id: 'SALE', label: 'Vender', icon: ICONS.shoppingCart, badge: cartItemCount, visible: Boolean(props.canSellPos) },
    { id: 'DOCS', label: 'Documentos', icon: ICONS.receipt, visible: Boolean(props.canViewDocs) },
    { id: 'CUSTOMERS', label: 'Clientes', icon: ICONS.users, visible: Boolean(props.canViewCustomers) },
    { id: 'MORE', label: 'Mais', icon: ICONS.menu, visible: true },
  ];

  return `
    <nav class="fixed bottom-0 left-0 right-0 z-40 bg-[#0B1220] border-t border-slate-800/90 flex items-center justify-around h-16 safe-area-bottom">
      ${tabs
        .filter((t) => t.visible)
        .map((t) => {
          const isActive = activeTab === t.id || (t.id === 'MORE' && activeTab === 'PRODUCTS');
          return `
            <button
              type="button"
              data-action="mobile-nav-tab"
              data-tab="${t.id}"
              class="flex-1 h-full flex flex-col items-center justify-center relative min-h-[44px] active:scale-95 transition-transform ${
                isActive ? 'text-blue-400 font-semibold' : 'text-slate-400 font-normal hover:text-slate-200'
              }"
            >
              <div class="relative">
                <span class="w-5 h-5 flex items-center justify-center">${t.icon}</span>
                ${
                  t.badge && t.badge > 0
                    ? `<span class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold font-mono tabular-nums flex items-center justify-center">
                        ${t.badge}
                      </span>`
                    : ''
                }
              </div>
              <span class="text-[11px] tracking-tight mt-1 leading-none truncate max-w-full px-1">${t.label}</span>
              ${isActive ? `<span class="absolute bottom-1 w-1 h-1 rounded-full bg-blue-400"></span>` : ''}
            </button>
          `;
        })
        .join('')}
    </nav>
  `;
}

// ==================== 10. MODAL COMPLETO DE CADASTRAMENTO E EDIÇÃO DE PRODUTOS ====================
function renderMobileProductModal(
  editingProduct: Product | null,
  nextSku: string,
  errorMsg?: string | null,
  canViewCostPrices = false,
  canViewProfitsMargins = false,
  draft?: MobileOperationalProps['quickProductDraft']
): string {
  const isEditing = Boolean(editingProduct);
  const p = editingProduct;

  const currentCode = p ? p.code : draft?.code || nextSku;
  const currentBarcode = p?.barcode || (!p ? draft?.barcode || '' : '');
  const currentName = p?.name || (!p ? draft?.name || '' : '');
  const currentCategory = p?.category || (!p ? draft?.category || 'Geral' : 'Geral');
  const currentUnit = p?.unit || (!p ? draft?.unit || 'un' : 'un');
  const currentCost = canViewCostPrices && p?.costPrice ? String(p.costPrice) : !p && canViewCostPrices ? draft?.costPrice || '' : '';
  const currentPrice = p?.price ? String(p.price) : !p ? draft?.price || '' : '';
  const currentIva = p ? p.ivaRate : draft?.ivaRate ?? 14;
  const currentExemption = p?.exemptionReason || DEFAULT_IVA_EXEMPTION_REASONS[0];
  const currentActive = p ? p.active !== false : true;
  const currentTrackStock = p?.trackStock ?? (!p ? Boolean(draft?.trackStock) : false);
  const currentStockQty = p?.stockQty ? String(p.stockQty) : !p ? draft?.stockQty || '0' : '0';
  const currentMinStock = p?.minStockQty ? String(p.minStockQty) : '5';

  // Pré-cálculo da margem de lucro (apenas se autorizado)
  const numCost = canViewCostPrices ? parseFloat(currentCost.replace(',', '.')) || 0 : 0;
  const numPrice = parseFloat(currentPrice.replace(',', '.')) || 0;
  const profit = numCost > 0 ? roundKz(numPrice - numCost) : 0;
  const marginPct = numCost > 0 && numPrice > 0 ? roundKz((profit / numPrice) * 100) : 0;
  const markupPct = numCost > 0 ? roundKz((profit / numCost) * 100) : 0;
  const isBelowCost = numCost > 0 && numPrice < numCost;

  return `
    <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div class="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-t-3xl sm:rounded-2xl flex flex-col max-h-[92dvh] overflow-hidden shadow-2xl">
        <!-- Header do Modal com SKU e Botão Fechar -->
        <div class="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900/95">
          <div class="flex items-center gap-2">
            <div class="h-8 w-8 rounded-lg bg-blue-600/20 text-blue-400 flex items-center justify-center">
              ${ICONS.package}
            </div>
            <div>
              <h3 class="text-sm font-bold text-white leading-tight">
                ${isEditing ? `Editar Artigo: ${escapeHtml(currentCode)}` : 'Cadastrar Novo Artigo'}
              </h3>
              <p class="text-[11px] text-slate-400">Dados comerciais e IVA</p>
            </div>
          </div>
          <button
            type="button"
            data-action="mobile-close-modals"
            aria-label="Fechar janela"
            class="h-10 w-10 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center active:scale-95"
          >
            ${ICONS.close}
          </button>
        </div>

        <!-- Formulário Scrollável -->
        <form id="mobile-quick-product-form" class="flex-1 overflow-y-auto p-5 flex flex-col gap-4 text-xs">
          ${isEditing ? `<input type="hidden" name="productId" value="${escapeHtml(p!.id)}" />` : ''}
          ${
            errorMsg
              ? `<div class="p-3 rounded-xl bg-red-950/70 border border-red-800/80 text-red-200 text-xs font-medium">${escapeHtml(errorMsg)}</div>`
              : ''
          }

          <!-- SEÇÃO 1: Identificação (Nome, SKU, Código de Barras, Tipo/Categoria) -->
          <div class="flex flex-col gap-2.5">
            <span class="text-[11px] font-bold text-blue-400 uppercase tracking-wider">
              1. Identificação & Códigos (SKU / Barras)
            </span>

            <div>
              <label class="font-medium text-slate-300 block mb-1">Nome / Descrição do Artigo *</label>
              <input
                type="text"
                name="name"
                required
                value="${escapeHtml(currentName)}"
                placeholder="Ex.: Água Mineral Cuca 1.5L ou Consultoria Técnica"
                class="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500 font-medium"
              />
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="font-medium text-slate-300 block mb-1">Código Interno / SKU *</label>
                <div class="relative">
                  <input
                    type="text"
                    name="code"
                    required
                    value="${escapeHtml(currentCode)}"
                    placeholder="Ex.: ART001"
                    class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 font-mono font-bold text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <div>
                <label class="font-medium text-slate-300 block mb-1">Código de Barras (EAN / Leitor)</label>
                <div class="flex items-center gap-1.5">
                  <input
                    type="text"
                    name="barcode"
                    value="${escapeHtml(currentBarcode)}"
                    placeholder="Ex.: 5601234567890"
                    class="w-full min-w-0 h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    data-action="mobile-open-camera-scanner"
                    data-value="PRODUCT_BARCODE"
                    aria-label="Ler código de barras com a câmara"
                    title="Ler código de barras com a câmara"
                    class="h-11 w-11 rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:bg-blue-600 hover:text-white flex items-center justify-center shrink-0 active:scale-95 transition-colors"
                  >
                    ${ICONS.camera}
                  </button>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="font-medium text-slate-300 block mb-1">Tipo de Artigo / Categoria</label>
                <select
                  name="category"
                  class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="Mercadoria Física" ${currentCategory === 'Mercadoria Física' || currentCategory === 'Geral' ? 'selected' : ''}>Mercadoria Física</option>
                  <option value="Serviços" ${currentCategory === 'Serviços' ? 'selected' : ''}>Serviço (Mão de Obra)</option>
                  <option value="Kit / Produto Composto" ${currentCategory === 'Kit / Produto Composto' ? 'selected' : ''}>Produto Composto (Kit)</option>
                  ${DEFAULT_PRODUCT_CATEGORIES.filter((c) => c !== 'Geral' && c !== 'Serviços').map(
                    (cat) => `<option value="${escapeHtml(cat)}" ${currentCategory === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>`
                  ).join('')}
                </select>
              </div>

              <div>
                <label class="font-medium text-slate-300 block mb-1">Unidade de Medida</label>
                <select
                  name="unit"
                  class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:outline-none focus:border-blue-500"
                >
                  <option value="un" ${currentUnit === 'un' ? 'selected' : ''}>un (Unidade)</option>
                  <option value="kg" ${currentUnit === 'kg' ? 'selected' : ''}>kg (Quilograma)</option>
                  <option value="g" ${currentUnit === 'g' ? 'selected' : ''}>g (Grama)</option>
                  <option value="lt" ${currentUnit === 'lt' ? 'selected' : ''}>lt (Litro)</option>
                  <option value="cx" ${currentUnit === 'cx' ? 'selected' : ''}>cx (Caixa)</option>
                  <option value="pct" ${currentUnit === 'pct' ? 'selected' : ''}>pct (Pacote)</option>
                  <option value="hr" ${currentUnit === 'hr' ? 'selected' : ''}>hr (Hora de Serviço)</option>
                  <option value="serv" ${currentUnit === 'serv' ? 'selected' : ''}>serv (Serviço)</option>
                  <option value="mês" ${currentUnit === 'mês' ? 'selected' : ''}>mês (Mensalidade)</option>
                </select>
              </div>
            </div>
          </div>

          <!-- SEÇÃO 2: Preço de Venda & (se autorizado) Custo & Margem -->
          <div class="flex flex-col gap-2.5 pt-2 border-t border-slate-800">
            <span class="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
              ${canViewCostPrices ? '2. Preço de Venda, Custo & Margem de Lucro' : '2. Preço de Venda'}
            </span>

            <div class="grid ${canViewCostPrices ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5">
              ${
                canViewCostPrices
                  ? `<div>
                      <label class="font-medium text-slate-300 block mb-1">Preço de Custo / Aquisição (Kz)</label>
                      <input
                        type="text"
                        inputmode="decimal"
                        id="mobile-product-cost-input"
                        name="costPrice"
                        value="${escapeHtml(currentCost)}"
                        placeholder="Ex.: 1500"
                        class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>`
                  : ''
              }

              <div>
                <label class="font-medium text-slate-300 block mb-1">Preço de Venda ao Público *</label>
                <input
                  type="text"
                  inputmode="decimal"
                  id="mobile-product-price-input"
                  name="price"
                  required
                  value="${escapeHtml(currentPrice)}"
                  placeholder="Ex.: 2500"
                  class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 font-mono tabular-nums font-bold text-blue-400 focus:outline-none focus:border-blue-500 text-sm"
                />
              </div>
            </div>

            ${
              canViewProfitsMargins
                ? `<!-- Painel Dinâmico de Margem de Lucro em Tempo Real -->
                  <div id="mobile-product-margin-readout" class="p-3 rounded-xl ${
                    numCost > 0
                      ? isBelowCost
                        ? 'bg-red-950/50 border border-red-900/60'
                        : 'bg-emerald-950/40 border border-emerald-900/60'
                      : 'bg-slate-950/60 border border-slate-800'
                  } flex items-center justify-between">
                    <div>
                      <span class="text-[10px] text-slate-400 block uppercase tracking-wider">Lucro Unitário Estimado</span>
                      <span class="text-sm font-bold font-mono tabular-nums ${
                        numCost > 0
                          ? isBelowCost
                            ? 'text-red-400'
                            : 'text-emerald-400'
                          : 'text-slate-400'
                      }">
                        ${
                          numCost > 0
                            ? `${profit >= 0 ? '+' : ''}${formatKzNumber(profit)} Kz`
                            : 'Sem custo definido'
                        }
                      </span>
                    </div>
                    ${
                      numCost > 0
                        ? `<div class="text-right">
                            <span class="text-[10px] text-slate-400 block uppercase tracking-wider">Margem s/ Venda</span>
                            <span class="text-xs font-mono font-bold ${isBelowCost ? 'text-red-400' : 'text-emerald-300'}">
                              ${marginPct.toFixed(1)}% · Markup: ${markupPct.toFixed(1)}%
                            </span>
                          </div>`
                        : ''
                    }
                  </div>`
                : ''
            }
          </div>

          <!-- SEÇÃO 3: Fiscalidade & Regime de IVA (Conformidade AGT) -->
          <div class="flex flex-col gap-2.5 pt-2 border-t border-slate-800">
            <span class="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
              3. Fiscalidade, Regime de IVA & Isenção
            </span>

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="font-medium text-slate-300 block mb-1">Taxa de IVA Aplicável</label>
                <select
                  id="mobile-product-ivarate-select"
                  name="ivaRate"
                  class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-medium focus:outline-none focus:border-blue-500"
                >
                  <option value="14" ${currentIva === 14 ? 'selected' : ''}>14% - Taxa Geral (IVA)</option>
                  <option value="0" ${currentIva === 0 ? 'selected' : ''}>0% - Isento (Cesta Básica / CIVA)</option>
                  <option value="7" ${currentIva === 7 ? 'selected' : ''}>7% - Regime Especial</option>
                  <option value="5" ${currentIva === 5 ? 'selected' : ''}>5% - Taxa Reduzida</option>
                  <option value="1" ${currentIva === 1 ? 'selected' : ''}>1% - Cabinda (Lei n.º 14/23)</option>
                </select>
              </div>

              <div>
                <label class="font-medium text-slate-300 block mb-1">Estado do Registo</label>
                <select
                  name="active"
                  class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-medium focus:outline-none focus:border-blue-500"
                >
                  <option value="true" ${currentActive ? 'selected' : ''}>Activo (Visível nas vendas)</option>
                  <option value="false" ${!currentActive ? 'selected' : ''}>Inactivo (Ocultar no POS)</option>
                </select>
              </div>
            </div>

            <!-- Campo de Motivo de Isenção (CIVA) -->
            <div id="mobile-product-exemption-container" class="${currentIva === 0 ? 'block' : 'hidden'}">
              <label class="font-medium text-amber-300 block mb-1">Motivo de Isenção Legal (CIVA) *</label>
              <select
                name="exemptionReason"
                class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-amber-900/80 text-white focus:outline-none focus:border-amber-500"
              >
                ${DEFAULT_IVA_EXEMPTION_REASONS.map(
                  (reason) => `<option value="${escapeHtml(reason)}" ${currentExemption === reason ? 'selected' : ''}>${escapeHtml(reason)}</option>`
                ).join('')}
              </select>
            </div>
          </div>

          <!-- SEÇÃO 4: Gestão de Inventário & Stock -->
          <div class="flex flex-col gap-2.5 pt-2 border-t border-slate-800">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-bold text-purple-400 uppercase tracking-wider">
                4. Controlo de Stock & Inventário
              </span>
              <label class="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  id="mobile-product-trackstock-checkbox"
                  name="trackStock"
                  ${currentTrackStock ? 'checked' : ''}
                  class="h-4 w-4 rounded border-slate-700 bg-slate-950 text-blue-600 focus:ring-0"
                />
                <span class="text-xs text-slate-300">Controlar Stock</span>
              </label>
            </div>

            <div id="mobile-product-stock-fields" class="grid grid-cols-2 gap-2.5 ${currentTrackStock ? 'block' : 'hidden'}">
              <div>
                <label class="font-medium text-slate-300 block mb-1">Qtd em Stock Atual</label>
                <input
                  type="text"
                  inputmode="numeric"
                  name="stockQty"
                  value="${escapeHtml(currentStockQty)}"
                  placeholder="0"
                  class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label class="font-medium text-slate-300 block mb-1">Stock Mínimo (Alerta)</label>
                <input
                  type="text"
                  inputmode="numeric"
                  name="minStockQty"
                  value="${escapeHtml(currentMinStock)}"
                  placeholder="5"
                  class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          <!-- Botões Finais de Ação -->
          <div class="pt-4 border-t border-slate-800 flex gap-2.5">
            <button
              type="submit"
              class="flex-1 h-[52px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-blue-600/30 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
            >
              ${ICONS.check}
              <span>${isEditing ? 'Actualizar Artigo' : 'Guardar Artigo'}</span>
            </button>
            <button
              type="button"
              data-action="mobile-close-modals"
              class="h-[52px] px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs active:scale-95"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

// ==================== 11. MODAIS AUXILIARES (CLIENTE, EMPRESA, SELETOR) ====================

function renderMobileQuickCustomerModal(props: MobileOperationalProps): string {
  const {
    activeCompany,
    mobileCustomerModalMode,
    editingCustomer,
    editingCustomerCreditLimitInput,
    showCustomerAdvancedFields,
    quickCustomerDraft,
    quickCustomerError,
    canEditExistingCustomers,
    settings,
  } = props;
  const directCustId = getDirectCustomerIdForCompany(activeCompany.id);
  const isEditingExisting = Boolean(
    editingCustomer && props.customers.some((c) => c.id === editingCustomer.id)
  );
  const defaultLoc = settings.company.cityCountry || activeCompany.profile.cityCountry || 'Angola';

  if (mobileCustomerModalMode === 'FULL') {
    const customerToRender: Customer = editingCustomer || {
      id: '',
      companyId: activeCompany.id,
      customerType: quickCustomerDraft.customerType || 'PARTICULAR',
      active: true,
      name: quickCustomerDraft.name || '',
      nif: quickCustomerDraft.nif || '',
      countryCode: quickCustomerDraft.countryCode || 'AO',
      foreignTaxId: quickCustomerDraft.foreignTaxId || '',
      phone: quickCustomerDraft.phone || '',
      address: quickCustomerDraft.address || '',
      locality: quickCustomerDraft.locality || defaultLoc,
      paymentTerms: 'IMEDIATO',
      syncState: 'pending',
      synced: false,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };

    const hasSignedDocs = Boolean(
      isEditingExisting &&
        customerToRender.id &&
        customerHasSignedFiscalDocuments(customerToRender.id, props.invoices || [], {
          companyId: activeCompany.id,
        })
    );

    return `
      <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
        <div class="bg-slate-950 border border-slate-800 w-full max-w-lg rounded-t-3xl sm:rounded-2xl p-4 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto">
          <div class="flex items-center justify-between pb-2 border-b border-slate-800 shrink-0">
            <h3 class="text-base font-bold text-white flex items-center gap-2">
              ${ICONS.users}
              <span>${isEditingExisting ? 'Editar Cliente' : 'Cadastro de Cliente'}</span>
            </h3>
            <div class="flex items-center gap-1.5">
              ${
                !isEditingExisting
                  ? `<button type="button" data-action="mobile-toggle-customer-full-form" class="h-8 px-2.5 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-medium">Modo Rápido POS</button>`
                  : ''
              }
              <button type="button" data-action="mobile-close-modals" aria-label="Fechar janela" class="h-10 w-10 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center">
                ${ICONS.close}
              </button>
            </div>
          </div>

          ${renderCustomerMasterForm({
            mode: 'MOBILE',
            companyId: activeCompany.id,
            customer: customerToRender,
            creditLimitInput: editingCustomerCreditLimitInput,
            formId: 'mobile-quick-customer-form',
            isDirectCustomer: customerToRender.id === directCustId,
            showAdvanced: showCustomerAdvancedFields,
            errorMessage: quickCustomerError || null,
            canManage: isEditingExisting ? canEditExistingCustomers : true,
            defaultLocality: defaultLoc,
            isNifLocked: hasSignedDocs,
            confirmedNifWarnings: Boolean(props.confirmedNifWarnings),
          })}
        </div>
      </div>
    `;
  }

  const qType: CustomerType = quickCustomerDraft.customerType || 'PARTICULAR';
  const isForeign = qType === 'ESTRANGEIRO';
  const isEmpresa = qType === 'EMPRESA';
  const confirmedWarnings = Boolean(props.confirmedNifWarnings);
  let quickNifFeedback: ValidateNifResult | null = null;
  if (!isForeign && quickCustomerDraft.nif.trim()) {
    if (isEmpresa) {
      quickNifFeedback = validateNif(quickCustomerDraft.nif, {
        category: 'EMPRESA',
        confirmedWarnings,
      });
    } else if (qType === 'PARTICULAR' && !isGenericFinalConsumerNifValue(quickCustomerDraft.nif)) {
      quickNifFeedback = validateNif(quickCustomerDraft.nif, {
        category: 'SINGULAR_NACIONAL',
        confirmedWarnings,
      });
    }
  }

  return `
    <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div class="bg-slate-900 border border-slate-800 w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 flex flex-col gap-3.5 max-h-[90dvh] overflow-y-auto">
        <div class="flex items-center justify-between pb-2 border-b border-slate-800">
          <h3 class="text-base font-bold text-white flex items-center gap-2">
            ${ICONS.users}
            <span>Cadastro Rápido POS</span>
          </h3>
          <button type="button" data-action="mobile-close-modals" aria-label="Fechar janela" class="h-10 w-10 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center">
            ${ICONS.close}
          </button>
        </div>

        <form id="mobile-quick-customer-form" class="flex flex-col gap-3">
          ${
            quickCustomerError
              ? `<div class="p-3 rounded-xl bg-red-950/70 border border-red-800/80 text-red-200 text-xs font-medium">${escapeHtml(quickCustomerError)}</div>`
              : ''
          }

          <div class="grid grid-cols-3 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
            ${(['PARTICULAR', 'EMPRESA', 'ESTRANGEIRO'] as CustomerType[])
              .map(
                (t) => `<button
                  type="button"
                  data-action="mobile-set-quick-customer-type"
                  data-value="${t}"
                  class="h-9 rounded-lg text-xs font-semibold transition-colors ${
                    qType === t ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }"
                >${escapeHtml(CUSTOMER_TYPE_LABELS[t])}</button>`
              )
              .join('')}
          </div>
          <input type="hidden" name="customerType" value="${qType}" />

          <div>
            <label class="text-xs font-medium text-slate-300 block mb-1">${isEmpresa ? 'Denominação social *' : 'Nome completo *'}</label>
            <input
              type="text"
              name="name"
              required
              value="${escapeHtml(quickCustomerDraft.name || '')}"
              placeholder="${isEmpresa ? 'Nome da empresa' : 'Nome do cliente'}"
              class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          ${
            isForeign
              ? `<div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="text-xs font-medium text-slate-300 block mb-1">País *</label>
                    <select name="countryCode" class="w-full h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500">
                      ${FOREIGN_COUNTRY_OPTIONS.map(
                        (opt) =>
                          `<option value="${opt.code}" ${(quickCustomerDraft.countryCode || 'PT') === opt.code ? 'selected' : ''}>${escapeHtml(opt.name)}</option>`
                      ).join('')}
                    </select>
                  </div>
                  <div>
                    <label class="text-xs font-medium text-slate-300 block mb-1">ID Fiscal *</label>
                    <input
                      type="text"
                      name="foreignTaxId"
                      value="${escapeHtml(quickCustomerDraft.foreignTaxId || '')}"
                      placeholder="NIF / VAT"
                      class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>`
              : `<div>
                  <label class="text-xs font-medium text-slate-300 block mb-1">NIF${isEmpresa ? ' *' : ''}</label>
                  <input
                    type="text"
                    name="nif"
                    value="${escapeHtml(quickCustomerDraft.nif || '')}"
                    placeholder="${isEmpresa ? '5001234567' : 'BI ou NIF (opcional para venda directa)'}"
                    class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-blue-500"
                  />
                  ${
                    quickNifFeedback?.status === 'INVALID'
                      ? `<p class="mt-1 text-[11px] font-medium text-red-300">${escapeHtml(quickNifFeedback.errors[0] || 'NIF inválido.')}</p>`
                      : quickNifFeedback?.status === 'WARNING'
                        ? `<div class="mt-1.5 p-2.5 rounded-xl bg-amber-950/60 border border-amber-700/70 text-amber-200 space-y-1.5 text-[11px]">
                            <p class="font-medium">${escapeHtml(quickNifFeedback.warnings[0] || '')}</p>
                            <label class="flex items-start gap-2 cursor-pointer select-none">
                              <input type="checkbox" name="confirmNifWarning" ${confirmedWarnings ? 'checked' : ''} class="mt-0.5 rounded border-amber-500 text-amber-600" />
                              <span>Confirmo que o NIF introduzido foi verificado e está correcto</span>
                            </label>
                          </div>`
                        : ''
                  }
                </div>`
          }

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-xs font-medium text-slate-300 block mb-1">Telefone</label>
              <input
                type="tel"
                name="phone"
                value="${escapeHtml(quickCustomerDraft.phone || '')}"
                placeholder="+244 ..."
                class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label class="text-xs font-medium text-slate-300 block mb-1">Município / Cidade</label>
              <input
                type="text"
                name="locality"
                value="${escapeHtml(quickCustomerDraft.locality || defaultLoc)}"
                placeholder="Luanda"
                class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label class="text-xs font-medium text-slate-300 block mb-1">Morada${isEmpresa ? ' *' : ''}</label>
            <input
              type="text"
              name="address"
              value="${escapeHtml(quickCustomerDraft.address || '')}"
              placeholder="Rua, bairro, edifício..."
              class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="button"
            data-action="mobile-toggle-customer-full-form"
            class="h-9 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-xs font-medium"
          >
            Abrir ficha completa (5 secções)
          </button>

          <div class="pt-1 flex gap-2">
            <button
              type="submit"
              class="flex-1 h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-md active:scale-[0.98]"
            >
              Guardar e Seleccionar
            </button>
            <button
              type="button"
              data-action="mobile-close-modals"
              class="h-12 px-4 rounded-xl bg-slate-800 text-slate-300 text-xs font-medium"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderMobileQuickCompanyModal(props: MobileOperationalProps): string {
  const {
    activeCompany,
    settings,
    companyMasterDraftProfile,
    companyMasterDraftSettings,
    companyMasterSection,
    companySeries,
    canManageCompanySettings,
    companyFormError,
    companyFormSavedNotice,
    showRequestAgtSeriesForm,
    confirmFinalizeSeriesId,
    agtSeriesErrorMessage,
    agtSeriesSuccessMessage,
    showEstablishmentForm,
    editingEstablishment,
    establishmentError,
    showWarehouseForm,
    editingWarehouse,
    warehouseError,
    operator,
  } = props;

  return `
    <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div class="bg-slate-950 border border-slate-800 w-full max-w-lg rounded-t-3xl sm:rounded-2xl flex flex-col max-h-[94dvh] overflow-hidden shadow-2xl">
        <div class="px-4 py-3 border-b border-slate-800 bg-slate-900 flex items-center justify-between shrink-0">
          <div class="flex items-center gap-2 min-w-0">
            <div class="h-8 w-8 rounded-lg bg-blue-600/20 text-blue-400 flex items-center justify-center shrink-0">
              ${ICONS.building}
            </div>
            <div class="min-w-0">
              <h3 class="text-sm font-bold text-white truncate">Ficha Mestre da Empresa</h3>
              <p class="text-[11px] text-slate-400 truncate">Dados fiscais e séries AGT</p>
            </div>
          </div>
          <button
            type="button"
            data-action="mobile-close-modals"
            class="h-9 w-9 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center shrink-0"
          >
            ${ICONS.close}
          </button>
        </div>

        <div class="flex-1 overflow-y-auto overscroll-contain p-4">
          ${renderCompanyMasterSection({
            mode: 'MOBILE',
            company: activeCompany,
            settings,
            draftProfile: companyMasterDraftProfile,
            draftSettings: companyMasterDraftSettings,
            series: companySeries,
            canManage: canManageCompanySettings,
            activeSection: companyMasterSection,
            formId: 'mobile-quick-company-form',
            showRequestAgtSeriesForm,
            confirmFinalizeSeriesId,
            agtSeriesErrorMessage,
            agtSeriesSuccessMessage,
            showEstablishmentForm,
            editingEstablishment,
            establishmentError,
            showWarehouseForm,
            editingWarehouse,
            warehouseError,
            errorMessage: companyFormError,
            savedNotice: companyFormSavedNotice,
            operator,
          })}
        </div>

        <div class="px-4 py-3 border-t border-slate-800 bg-slate-900/95 flex items-center gap-2 shrink-0">
          <button
            type="submit"
            form="mobile-quick-company-form"
            ${!canManageCompanySettings ? 'disabled' : ''}
            class="flex-1 h-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm shadow-md active:scale-[0.98] flex items-center justify-center gap-2"
          >
            ${ICONS.check}
            <span>${companyFormSavedNotice ? 'Guardado' : 'Guardar Ficha'}</span>
          </button>
          <button
            type="button"
            data-action="mobile-close-modals"
            class="h-12 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderMobileCustomerPickerModal(props: MobileOperationalProps): string {
  const { customers } = props;
  const directCustId = getDirectCustomerIdForCompany(props.activeCompany.id);

  return `
    <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div class="bg-slate-900 border border-slate-800 w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 flex flex-col gap-3 max-h-[85dvh] overflow-hidden">
        <div class="flex items-center justify-between pb-2 border-b border-slate-800">
          <h3 class="text-base font-bold text-white flex items-center gap-2">
            ${ICONS.users}
            <span>Seleccionar Cliente</span>
          </h3>
          <button type="button" data-action="mobile-close-modals" aria-label="Fechar janela" class="h-11 w-11 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center">
            ${ICONS.close}
          </button>
        </div>

        <button
          type="button"
          data-action="mobile-choose-customer"
          data-customer-id="${escapeHtml(directCustId)}"
          class="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white flex items-center justify-between"
        >
          <span>Consumidor Final (Venda Directa — 1 clique)</span>
          <span class="text-blue-400">Selecionar →</span>
        </button>

        <div class="overflow-y-auto divide-y divide-slate-800/80 pr-1 max-h-[55dvh]">
          ${
            customers.length === 0
              ? `<div class="p-4 text-center text-xs text-slate-300">Nenhum cliente cadastrado. Pode avançar já como Consumidor Final acima ou cadastrar um cliente abaixo.</div>`
              : customers
                  .map((c) => {
                    const isInactive = c.active === false;
                    const cType = inferCustomerType(c, directCustId);
                    return `
                  <button
                    type="button"
                    data-action="mobile-choose-customer"
                    data-customer-id="${escapeHtml(c.id)}"
                    ${isInactive ? 'disabled' : ''}
                    class="w-full min-h-[48px] p-3 text-left hover:bg-slate-800/60 disabled:opacity-45 flex items-center justify-between transition-colors"
                  >
                    <div class="min-w-0">
                      <p class="text-sm font-semibold text-white truncate">
                        ${c.internalCode ? `<span class="text-[11px] font-mono text-slate-300 mr-1">${escapeHtml(c.internalCode)}</span>` : ''}${escapeHtml(c.name)}
                      </p>
                      <p class="text-xs text-slate-300 font-mono tabular-nums truncate">
                        ${escapeHtml(CUSTOMER_TYPE_LABELS[cType])} · ${escapeHtml(c.nif || 'Consumidor Final')}${isInactive ? ' · Inactivo' : ''}
                      </p>
                    </div>
                    <span class="text-slate-400 shrink-0">${ICONS.chevronRight}</span>
                  </button>
                `;
                  })
                  .join('')
          }
        </div>

        ${
          props.canCreateCustomers
            ? `<div class="pt-2">
                <button
                  type="button"
                  data-action="mobile-open-quick-customer"
                  data-value="QUICK"
                  class="w-full min-h-[44px] h-11 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  ${ICONS.plus}
                  <span>Cadastrar Outro Cliente</span>
                </button>
              </div>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderMobileCameraScannerModal(props: MobileOperationalProps): string {
  return `
    <div class="fixed inset-0 z-[60] bg-black/90 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div class="bg-slate-900 border border-slate-800 w-full max-w-md rounded-t-3xl sm:rounded-2xl p-4 flex flex-col gap-3 shadow-2xl">
        <div class="flex items-center justify-between pb-2 border-b border-slate-800">
          <div class="flex items-center gap-2">
            <div class="h-8 w-8 rounded-lg bg-blue-600/20 text-blue-400 flex items-center justify-center">
              ${ICONS.camera}
            </div>
            <div>
              <h3 class="text-sm font-bold text-white leading-tight">Leitor por Câmara</h3>
              <p class="text-[11px] text-slate-400">Aponte para o código de barras ou QR</p>
            </div>
          </div>
          <button
            type="button"
            data-action="mobile-close-camera-scanner"
            aria-label="Fechar câmara"
            class="h-10 w-10 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center"
          >
            ${ICONS.close}
          </button>
        </div>

        <div class="relative rounded-xl overflow-hidden bg-black border border-slate-700 aspect-[4/3]">
          <video
            id="mobile-camera-scanner-video"
            autoplay
            playsinline
            muted
            class="w-full h-full object-cover"
          ></video>
          <div class="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 h-24 rounded-xl border-2 border-sky-400/75 shadow-[0_0_0_9999px_rgba(2,6,23,0.38)] flex items-center">
            <div class="w-full h-[2px] bg-red-500/80"></div>
          </div>
        </div>

        ${
          props.mobileCameraScannerError
            ? `<div class="p-2.5 rounded-xl bg-amber-950/60 border border-amber-700/70 text-xs text-amber-200 leading-relaxed">
                ${escapeHtml(props.mobileCameraScannerError)}
              </div>`
            : props.mobileCameraBarcodeSupported === false
              ? `<div class="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-300 leading-relaxed">
                  Leitura automática indisponível neste navegador — introduza o código abaixo.
                </div>`
              : `<p class="text-[11px] text-center text-slate-400">
                  A procurar código automaticamente…
                </p>`
        }

        <form id="mobile-camera-manual-code-form" class="flex items-center gap-2 pt-1">
          <input
            type="text"
            name="scannedCode"
            autocomplete="off"
            placeholder="Ou digite o código de barras / SKU..."
            class="flex-1 min-w-0 h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 font-mono text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            class="h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shrink-0"
          >Usar</button>
        </form>
      </div>
    </div>
  `;
}
