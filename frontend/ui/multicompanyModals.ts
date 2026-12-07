import { formatDateTimePt } from '../../src/core/billingEngine';
import {
  ANON_TRIAL_WARNING_MESSAGE,
  type AnonymousTrialEvaluation,
} from '../../src/core/anonymousTrial';
import { formatRoleLabelPt } from '../../src/core/rbac';
import {
  CompanyOperationalStatus,
  CompanyRecord,
  CompanyRole,
  GrowthTriggerReason,
  InvoiceRecord,
  PlanTier,
  VITRONIS_INSTITUTIONAL,
} from '../../src/core/types';
import type { AdminAuditEntry, AdminCompanySummary, AdminOverviewStats } from '../services/backendApi';
import { renderGeometricWatermarkLayer, renderSilaGeometricMark } from './brandIdentity';
import { ANGOLA_PROVINCES } from './companyMasterForm';
import { ICONS } from './icons';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export { formatRoleLabelPt };

export function formatPlanLabelPt(plan: PlanTier): string {
  switch (plan) {
    case 'ESSENCIAL':
      return 'Essencial (Local Ilimitado)';
    case 'PROFISSIONAL':
      return 'Cloud Profissional';
    case 'ENTERPRISE':
      return 'Enterprise';
    default:
      return 'Base Orgânico';
  }
}

export function renderCompanySwitcherDropdown(params: {
  activeCompany: CompanyRecord;
  companies: CompanyRecord[];
  effectiveRole: CompanyRole;
}): string {
  const { activeCompany, companies, effectiveRole } = params;

  return `
    <div class="absolute left-1/2 -translate-x-1/2 top-11 z-40 w-80 bg-white text-slate-900 rounded-lg border border-slate-200 shadow-lg overflow-hidden">
      <div class="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
        <span>Empresas registadas (${companies.length})</span>
        <span>${escapeHtml(formatRoleLabelPt(effectiveRole))}</span>
      </div>

      <div class="max-h-64 overflow-y-auto divide-y divide-slate-100">
        ${
          companies.length === 0
            ? `<div class="px-3 py-5 text-center text-xs text-slate-500">
                Nenhuma empresa associada a esta sessão. Cadastre a sua empresa abaixo para iniciar a faturação.
              </div>`
            : companies
                .map((comp) => {
                  const isActive = comp.id === activeCompany.id;
                  const isSuspended = comp.status === 'suspended';
                  return `
                    <button
                      type="button"
                      data-action="switch-company"
                      data-id="${escapeHtml(comp.id)}"
                      class="w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                        isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }"
                    >
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-900 truncate">
                          <span class="truncate">${escapeHtml(comp.profile.shortName)}</span>
                          ${
                            isSuspended
                              ? `<span class="text-[10px] text-red-600 font-medium shrink-0">· Suspensa</span>`
                              : ''
                          }
                        </div>
                        <div class="text-[10.5px] font-mono text-slate-500 tabular-nums truncate">
                          NIF ${escapeHtml(comp.profile.nif)} · ${escapeHtml(comp.profile.cityCountry)}
                        </div>
                      </div>
                      ${
                        isActive
                          ? `<span class="text-blue-600 shrink-0">${ICONS.check}</span>`
                          : ''
                      }
                    </button>
                  `;
                })
                .join('')
        }
      </div>

      <div class="p-2 bg-slate-50 border-t border-slate-200">
        <button
          type="button"
          data-action="open-new-company-modal"
          class="w-full h-9 px-3 rounded-md bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          ${ICONS.plus}
          <span>Cadastrar nova empresa</span>
        </button>
      </div>
    </div>
  `;
}

export function renderNewCompanyModal(params: {
  errorMessage: string | null;
  isSubmitting: boolean;
  isSignedIn: boolean;
  requiresGoogleSignIn?: boolean;
  blockReason?: string | null;
}): string {
  const { errorMessage, isSubmitting, isSignedIn, requiresGoogleSignIn, blockReason } = params;
  const blockedBySecondCompany = Boolean(requiresGoogleSignIn && !isSignedIn);

  return `
    <div class="fixed inset-0 z-50 bg-black/50 overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-4">
      <div class="my-auto bg-white text-slate-900 rounded-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
        <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 class="text-base font-bold text-slate-900">Cadastrar Nova Empresa</h2>
            <p class="text-sm text-slate-600">Registo simplificado · 1 NIF cria apenas 1 empresa no sistema.</p>
          </div>
          <button
            type="button"
            data-action="close-new-company-modal"
            class="h-8 w-8 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >${ICONS.close}</button>
        </div>

        <form data-form="new-company-form" class="p-4 space-y-3 overflow-y-auto">
          ${
            errorMessage
              ? `<div class="p-2.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">${escapeHtml(errorMessage)}</div>`
              : ''
          }
          ${
            blockedBySecondCompany
              ? `<div class="p-3 rounded-lg border border-blue-200 bg-blue-50 text-xs text-blue-950 space-y-2.5">
                  <div class="font-semibold text-blue-900">Conta Google obrigatória para nova empresa</div>
                  <p class="leading-relaxed">${escapeHtml(
                    blockReason ||
                      'Este terminal já iniciou a utilização com uma empresa local. Para criar uma segunda empresa ou reiniciar, entre com a sua conta Google.'
                  )}</p>
                  <button
                    type="button"
                    data-action="trial-continue-google"
                    class="w-full h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2"
                  >Continuar com Google</button>
                </div>`
              : !isSignedIn
                ? `<div class="p-2.5 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-2">
                    <span>Sem conta Google ligada, a empresa funciona em período inicial de 72h ou 10 documentos neste dispositivo.</span>
                    <button
                      type="button"
                      data-action="signin-google"
                      class="h-8 px-3 rounded-md bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >Entrar Google</button>
                  </div>`
                : ''
          }

          <div>
            <label class="block text-[11px] font-medium text-slate-700 mb-1">Designação Social *</label>
            <input
              name="legalName"
              type="text"
              required
              maxlength="160"
              placeholder="Ex: Kiala Comercial, Lda"
              class="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            />
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-medium text-slate-700 mb-1">Nome Curto / Marca *</label>
              <input
                name="shortName"
                type="text"
                required
                maxlength="64"
                placeholder="Ex: KIALA"
                class="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-700 mb-1">NIF Empresarial (Único) *</label>
              <input
                name="nif"
                type="text"
                required
                maxlength="20"
                placeholder="Ex: 5401122330"
                class="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label class="block text-[11px] font-medium text-slate-700 mb-1">Regime de IVA *</label>
            <select
              name="taxRegime"
              required
              class="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 text-slate-900"
            >
              <option value="" selected disabled>Seleccionar regime fiscal de IVA...</option>
              <option value="GERAL">Regime Geral de IVA (14%)</option>
              <option value="SIMPLIFICADO">Regime Simplificado de IVA</option>
              <option value="EXCLUSAO">Regime de Exclusão de IVA</option>
            </select>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-medium text-slate-700 mb-1">Província *</label>
              <select
                name="province"
                required
                class="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 text-slate-900"
              >
                <option value="" selected disabled>Seleccionar província...</option>
                ${ANGOLA_PROVINCES.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-700 mb-1">Município *</label>
              <input
                name="municipality"
                type="text"
                required
                maxlength="80"
                placeholder="Ex: Huambo, Luanda, Lobito"
                class="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-medium text-slate-700 mb-1">Telefone</label>
              <input
                name="phone"
                type="text"
                maxlength="40"
                placeholder="(+244) 9..."
                class="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-700 mb-1">País</label>
              <input
                name="countryLabel"
                type="text"
                readonly
                value="Angola (AO)"
                class="w-full h-9 px-2.5 text-xs bg-slate-100 text-slate-600 border border-slate-200 rounded-md cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label class="block text-[11px] font-medium text-slate-700 mb-1">Endereço Fiscal (Rua / Bairro / N.º)</label>
            <input
              name="address"
              type="text"
              maxlength="160"
              placeholder="Ex: Cidade Alta, Av. República, casa 5"
              class="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            />
          </div>

          <label class="flex items-center gap-2 pt-1 text-xs text-slate-600 cursor-pointer select-none">
            <input
              name="copyStarterCatalog"
              type="checkbox"
              class="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>Incluir artigos base de demonstração (desmarcado inicia catálogo limpo)</span>
          </label>

          <label class="flex items-start gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-snug cursor-pointer select-none">
            <input
              name="acceptTerms"
              type="checkbox"
              required
              checked
              class="h-4 w-4 mt-0.5 rounded border-slate-300 text-blue-600 shrink-0"
            />
            <span>
              Declaro aceitar as condições operacionais e a
              <button type="button" data-action="open-privacy-policy" class="text-blue-600 hover:underline font-medium">Política de Privacidade</button>
              do <strong>SILA-Billing</strong>, dependência institucional de <strong>${escapeHtml(VITRONIS_INSTITUTIONAL.legalName)}</strong> (NIF ${escapeHtml(VITRONIS_INSTITUTIONAL.nif)}), assumindo responsabilidade pelos dados emitidos.
            </span>
          </label>

          <div class="text-[11px] text-slate-500 pt-1">
            Inicia em <strong class="text-slate-700">Simulação</strong> com série <span class="font-mono tabular-nums font-semibold">000001</span> até completar a Ficha Mestre fiscal para Produção${
              isSignedIn ? ' · Identidade vinculada' : ''
            }.
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              data-action="close-new-company-modal"
              class="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
            >Cancelar</button>
            <button
              type="submit"
              ${isSubmitting || blockedBySecondCompany ? 'disabled' : ''}
              class="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >${isSubmitting ? 'A validar NIF...' : 'Criar empresa'}</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderCancelInvoiceModal(params: {
  invoice: InvoiceRecord;
  errorMessage: string | null;
}): string {
  const { invoice, errorMessage } = params;

  return `
    <div class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div class="bg-white rounded-xl border border-slate-200 w-full max-w-sm overflow-hidden shadow-xl">
        <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Anular Documento Emitido</h2>
            <p class="text-[11px] font-mono text-slate-500 tabular-nums">${escapeHtml(invoice.number)} · ${escapeHtml(invoice.customerName)}</p>
          </div>
          <button
            type="button"
            data-action="close-cancel-invoice-modal"
            class="h-8 w-8 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >${ICONS.close}</button>
        </div>

        <form data-form="cancel-invoice-form" class="p-4 space-y-3">
          <input type="hidden" name="invoiceId" value="${escapeHtml(invoice.id)}" />

          ${
            errorMessage
              ? `<div class="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">${escapeHtml(errorMessage)}</div>`
              : ''
          }

          <div>
            <label class="block text-[11px] font-medium text-slate-700 mb-1">Motivo / Justificação de Anulação *</label>
            <textarea
              name="cancelReason"
              required
              minlength="4"
              maxlength="240"
              rows="3"
              placeholder="Ex: Erro no NIF do cliente ou devolução imediata no balcão..."
              class="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-red-600 resize-none"
            ></textarea>
            <p class="text-[10.5px] text-slate-400 mt-1">Esta operação é irreversível e fica registada para auditoria.</p>
          </div>

          <div class="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              data-action="close-cancel-invoice-modal"
              class="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
            >Voltar</button>
            <button
              type="submit"
              class="h-9 px-3.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap"
            >Confirmar anulação</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export type { MasterAdminTab, MasterGovernanceModalParams } from './masterGovernanceModal';

export { renderTenantOnboardingView } from './tenantOnboardingView';

export function renderFriendlyGrowthModal(params: {
  reason: GrowthTriggerReason;
  company: CompanyRecord;
  monthlyUsed: number;
  monthlyLimit: number;
  canActivateCourtesy: boolean;
  isSignedIn: boolean;
  isOnline: boolean;
  isVerifyingPlan: boolean;
  copiedIbanFeedback: boolean;
  noticeMessage: string | null;
}): string {
  const {
    reason,
    company,
    monthlyUsed,
    monthlyLimit,
    canActivateCourtesy,
    isSignedIn,
    isOnline,
    isVerifyingPlan,
    copiedIbanFeedback,
    noticeMessage,
  } = params;

  let kicker = 'Crescimento Empresarial SILA-Billing';
  let headline = `Parabéns pelo movimento da ${company.profile.shortName}`;
  let lead =
    'A sua operação superou o ciclo mensal orgânico. Desbloqueie emissão local ilimitada ou proteção automática na Cloud com ativação institucional imediata.';

  if (reason === 'monthly_limit') {
    kicker = 'Volume Mensal Atingido';
    headline = `Excelente ritmo comercial na ${company.profile.shortName}`;
    lead = `Emitiu ${monthlyUsed} de ${monthlyLimit} documentos incluídos neste mês neste terminal. Para continuar a faturar sem limites todos os meses e emitir documentos sem rodapé promocional, ative o Plano Essencial por apenas 1.000 Kz/mês.`;
  } else if (reason === 'cloud_protection') {
    kicker = 'Proteção e Continuidade na Cloud';
    headline = `Proteja o histórico da ${company.profile.shortName} na nuvem`;
    lead =
      'O armazenamento local no dispositivo funciona a custo zero. Para sincronizar automaticamente faturas, catálogo e clientes na Cloud contra perda ou avaria de equipamento, ative o Plano Cloud Profissional.';
  } else if (reason === 'clean_footer') {
    kicker = 'Identidade Corporativa Limpa';
    headline = 'Documentos exclusivos com a marca da sua empresa';
    lead =
      'A ocultação da assinatura institucional no rodapé dos talões POS 80mm e faturas A4 fica disponível automaticamente a partir do Plano Essencial (1.000 Kz/mês).';
  } else if (reason === 'team_access') {
    kicker = 'Sincronização Multi-Dispositivo na Nuvem';
    headline = 'Convites Cloud e gestão centralizada entre terminais';
    lead =
      'A gestão local de utilizadores, funções, PINs e auditoria está incluída em todos os planos. Para convidar colaboradores em múltiplos dispositivos com sincronização Cloud em tempo real, ative o Plano Cloud Profissional.';
  }

  const waText = encodeURIComponent(
    `Olá VITRONIS! Pretendo ativar o plano comercial no SILA-Billing para a empresa ${company.profile.shortName} (NIF: ${company.profile.nif}). Segue comprovativo.`
  );
  const waHref = `https://wa.me/${VITRONIS_INSTITUTIONAL.whatsappDigits}?text=${waText}`;

  return `
    <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3 sm:p-5">
      <div class="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div class="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div class="space-y-1 min-w-0">
            <div class="text-[11px] font-semibold text-blue-600">${escapeHtml(kicker)}</div>
            <h2 class="text-base font-bold text-slate-900 tracking-tight">${escapeHtml(headline)}</h2>
            <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(lead)}</p>
          </div>
          <button
            type="button"
            data-action="close-growth-modal"
            aria-label="Fechar"
            class="h-8 w-8 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
          >${ICONS.close}</button>
        </div>

        <div class="flex-1 overflow-y-auto p-5 space-y-4">
          ${
            noticeMessage
              ? `<div class="p-3 rounded-lg border border-blue-200 bg-blue-50 text-xs text-blue-900 leading-relaxed">${escapeHtml(noticeMessage)}</div>`
              : ''
          }

          ${
            reason === 'monthly_limit' && canActivateCourtesy
              ? `<div class="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div class="text-xs text-emerald-950 leading-snug">
                    <span class="font-semibold">Está com cliente no balcão agora?</span>
                    Liberamos de imediato +10 documentos de cortesia neste mês para não interromper o seu atendimento.
                  </div>
                  <button
                    type="button"
                    data-action="activate-monthly-courtesy"
                    class="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >Liberar +10 documentos agora</button>
                </div>`
              : ''
          }

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="p-4 rounded-lg border ${
              reason === 'monthly_limit' || reason === 'clean_footer'
                ? 'border-blue-600 bg-blue-50/30'
                : 'border-slate-200 bg-slate-50/60'
            } flex flex-col justify-between space-y-3">
              <div class="space-y-1.5">
                <div class="flex items-baseline justify-between gap-2">
                  <h3 class="text-xs font-bold text-slate-900">Plano Essencial</h3>
                  <span class="text-sm font-bold font-mono text-slate-900 tabular-nums">1.000 Kz <span class="text-[11px] font-normal text-slate-500">/ mês</span></span>
                </div>
                <p class="text-[11px] text-slate-600 leading-relaxed">
                  Ideal para comércio, serviços e retalho com operação 100% local neste dispositivo.
                </p>
                <ul class="space-y-1 text-[11px] text-slate-700 pt-1">
                  <li class="flex items-center gap-1.5"><span class="text-emerald-600">${ICONS.check}</span><span>Faturas POS 80mm e A4 ilimitadas</span></li>
                  <li class="flex items-center gap-1.5"><span class="text-emerald-600">${ICONS.check}</span><span>Documentos limpos sem rodapé promocional</span></li>
                  <li class="flex items-center gap-1.5"><span class="text-emerald-600">${ICONS.check}</span><span>Funcionamento 100% autónomo offline</span></li>
                </ul>
              </div>
            </div>

            <div class="p-4 rounded-lg border ${
              reason === 'cloud_protection' || reason === 'team_access'
                ? 'border-blue-600 bg-blue-50/30'
                : 'border-slate-200 bg-slate-50/60'
            } flex flex-col justify-between space-y-3">
              <div class="space-y-1.5">
                <div class="flex items-baseline justify-between gap-2">
                  <h3 class="text-xs font-bold text-slate-900">Plano Cloud Profissional</h3>
                  <span class="text-xs font-semibold text-blue-700">Sob consulta corporativa</span>
                </div>
                <p class="text-[11px] text-slate-600 leading-relaxed">
                  Para empresas com múltiplos dispositivos, convites Cloud e sincronização centralizada em tempo real.
                </p>
                <ul class="space-y-1 text-[11px] text-slate-700 pt-1">
                  <li class="flex items-center gap-1.5"><span class="text-blue-600">${ICONS.check}</span><span>Tudo do Plano Essencial incluído</span></li>
                  <li class="flex items-center gap-1.5"><span class="text-blue-600">${ICONS.check}</span><span>Sincronização e Backup Cloud automático</span></li>
                  <li class="flex items-center gap-1.5"><span class="text-blue-600">${ICONS.check}</span><span>Convites Cloud e gestão multi-dispositivo</span></li>
                </ul>
              </div>
            </div>
          </div>

          <!-- Dados Institucionais VITRONIS para Ativação Rápida -->
          <div class="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5 text-xs">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div class="font-bold text-slate-900">${escapeHtml(VITRONIS_INSTITUTIONAL.legalName)}</div>
              <div class="font-mono text-[11px] text-slate-600 tabular-nums">Contribuinte: ${escapeHtml(VITRONIS_INSTITUTIONAL.nif)}</div>
            </div>
            <div class="text-[11px] text-slate-500">
              ${escapeHtml(VITRONIS_INSTITUTIONAL.address)} · Tel: ${escapeHtml(VITRONIS_INSTITUTIONAL.phone)} · ${escapeHtml(VITRONIS_INSTITUTIONAL.email)}
            </div>

            <div class="pt-2 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-[10.5px] text-slate-500">Coordenada Bancária Oficial (IBAN BAI)</div>
                <div class="font-mono font-bold text-xs text-slate-900 tabular-nums select-all break-all">${escapeHtml(VITRONIS_INSTITUTIONAL.ibanBai)}</div>
              </div>
              <button
                type="button"
                data-action="copy-vitronis-iban"
                class="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                ${copiedIbanFeedback ? ICONS.check : ICONS.copy}
                <span>${copiedIbanFeedback ? 'IBAN copiado' : 'Copiar IBAN'}</span>
              </button>
            </div>
          </div>
        </div>

        <div class="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div class="flex flex-wrap items-center gap-2">
            <a
              href="${waHref}"
              target="_blank"
              rel="noopener noreferrer"
              class="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              ${ICONS.externalLink}
              <span>Enviar comprovativo no WhatsApp</span>
            </a>

            ${
              isSignedIn
                ? `<button
                    type="button"
                    data-action="verify-plan-activation"
                    ${!isOnline || isVerifyingPlan ? 'disabled' : ''}
                    class="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    ${ICONS.refresh}
                    <span>${isVerifyingPlan ? 'A verificar licença...' : 'Já ativei — Atualizar licença'}</span>
                  </button>`
                : `<button
                    type="button"
                    data-action="signin-google"
                    ${!isOnline ? 'disabled' : ''}
                    class="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-40 whitespace-nowrap transition-colors"
                  >Autenticar conta para sincronizar licença</button>`
            }
          </div>

          <button
            type="button"
            data-action="close-growth-modal"
            class="h-9 px-3 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/60 whitespace-nowrap"
          >Voltar</button>
        </div>
      </div>
    </div>
  `;
}

export function renderAnonymousTrialBanner(params: {
  evaluation: AnonymousTrialEvaluation | null | undefined;
  isOnline: boolean;
  isSignedIn: boolean;
  isSyncing: boolean;
  syncMessage?: string | null;
  darkTheme?: boolean;
}): string {
  const { evaluation, isOnline, isSignedIn, isSyncing, syncMessage, darkTheme } = params;
  if (!evaluation || evaluation.isOfficiallyRegistered) return '';
  if (evaluation.stage !== 'WARNING' && evaluation.stage !== 'EXPIRED') return '';

  const ctaLabel = isSyncing
    ? 'A validar registo...'
    : isSignedIn
      ? 'Confirmar registo na Cloud'
      : 'Continuar com Google';

  if (evaluation.stage === 'WARNING') {
    const hrsLeft = Math.max(0, Math.ceil(evaluation.remainingHours));
    const docsLeft = Math.max(0, evaluation.remainingDocuments);
    const toneClass = darkTheme
      ? 'bg-amber-950/80 border-b border-amber-800/80 text-amber-100'
      : 'bg-amber-50/95 border-b border-amber-200 text-amber-950';
    const metaClass = darkTheme ? 'text-amber-300' : 'text-amber-800';
    const btnClass = darkTheme
      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
      : 'bg-slate-900 hover:bg-slate-800 text-white';

    return `
      <div
        data-trial-banner="warning"
        role="status"
        class="relative z-10 px-3 sm:px-4 py-2 ${toneClass} flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
      >
        <div class="flex flex-wrap items-center gap-2 min-w-0">
          <span class="font-medium">${escapeHtml(evaluation.warningMessage || ANON_TRIAL_WARNING_MESSAGE)}</span>
          <span class="text-[11px] font-mono tabular-nums ${metaClass}">(${docsLeft} doc(s) · ${hrsLeft}h restantes)</span>
        </div>
        <button
          type="button"
          data-action="trial-continue-google"
          ${isSyncing ? 'disabled' : ''}
          class="h-7 px-3 rounded-md ${btnClass} text-[11px] font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >${ctaLabel}</button>
      </div>
    `;
  }

  const expiredBg = darkTheme
    ? 'bg-red-950/95 border-b border-red-800 text-red-100'
    : 'bg-red-50 border-b border-red-200 text-red-950';
  const expiredSub = darkTheme ? 'text-red-200' : 'text-red-800';

  return `
    <div
      data-trial-banner="expired"
      role="alert"
      class="relative z-20 px-3 sm:px-4 py-2.5 ${expiredBg} flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0"
    >
      <div class="min-w-0 space-y-0.5">
        <div class="font-semibold">
          ${escapeHtml(evaluation.blockingMessage || ANON_TRIAL_WARNING_MESSAGE)}
        </div>
        <div class="text-[11px] ${expiredSub}">
          ${
            !isOnline
              ? 'Ligue-se à internet para validar a conta Google e desbloquear novas emissões e cadastros. '
              : syncMessage
                ? `${escapeHtml(syncMessage)} · `
                : ''
          }Consulta e reimpressão de documentos antigos, clientes, artigos e exportação SAF-T AO continuam 100% disponíveis.
        </div>
      </div>
      <button
        type="button"
        data-action="trial-continue-google"
        ${isSyncing ? 'disabled' : ''}
        class="h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
      >${ctaLabel}</button>
    </div>
  `;
}

export function renderAnonymousTrialBlockingPanel(params: {
  evaluation: AnonymousTrialEvaluation;
  isOnline: boolean;
  isSignedIn: boolean;
  isSyncing: boolean;
  syncMessage?: string | null;
  darkTheme?: boolean;
  isMobile?: boolean;
}): string {
  const { evaluation, isOnline, isSignedIn, isSyncing, syncMessage, darkTheme, isMobile } = params;
  if (!evaluation.isExpired || evaluation.isOfficiallyRegistered) return '';

  const cardClass = darkTheme
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subTextClass = darkTheme ? 'text-slate-300' : 'text-slate-600';
  const boxClass = darkTheme
    ? 'bg-slate-950/70 border-slate-800 text-slate-300'
    : 'bg-slate-50 border-slate-200 text-slate-700';
  const secBtnClass = darkTheme
    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
    : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700';

  const ctaLabel = isSyncing
    ? 'A confirmar registo na Cloud...'
    : isSignedIn
      ? 'Confirmar registo com Google'
      : 'Continuar com Google';

  return `
    <div
      data-trial-blocking-modal="true"
      class="absolute inset-0 z-20 ${darkTheme ? 'bg-slate-950/85' : 'bg-slate-900/55'} backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div class="w-full max-w-md rounded-2xl border ${cardClass} p-5 sm:p-6 shadow-2xl space-y-4 my-auto">
        <div class="space-y-1.5">
          <div class="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-600">
            ${ICONS.lock}
            <span>Registo Oficial Obrigatório</span>
          </div>
          <h2 class="text-base sm:text-lg font-bold leading-snug">
            Período inicial concluído neste terminal
          </h2>
          <p class="text-xs sm:text-sm ${subTextClass} leading-relaxed">
            ${escapeHtml(evaluation.blockingMessage || ANON_TRIAL_WARNING_MESSAGE)}
          </p>
        </div>

        <div class="rounded-xl border ${boxClass} p-3 text-xs space-y-1.5">
          <div class="font-semibold">Os seus dados locais estão 100% preservados:</div>
          <ul class="space-y-1 list-disc pl-4">
            <li>Novas emissões fiscais/comerciais e novos cadastros estão pausados até o registo oficial com Google.</li>
            <li>Consulta, reimpressão de documentos antigos, clientes, artigos e exportação SAF-T AO continuam livres.</li>
          </ul>
        </div>

        ${
          !isOnline
            ? `<div class="p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-900">
                Sem ligação à internet neste momento. Ligue-se à internet para autenticar com Google e desbloquear o terminal.
              </div>`
            : syncMessage
              ? `<div class="p-2.5 rounded-lg border border-red-300 bg-red-50 text-xs text-red-800">${escapeHtml(syncMessage)}</div>`
              : ''
        }

        <div class="space-y-2 pt-1">
          <button
            type="button"
            data-action="trial-continue-google"
            ${isSyncing ? 'disabled' : ''}
            class="w-full h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >${ctaLabel}</button>

          <div class="grid grid-cols-2 gap-2 pt-1">
            ${
              isMobile
                ? `<button
                    type="button"
                    data-action="mobile-tab-docs"
                    class="h-9 px-3 rounded-lg border ${secBtnClass} text-xs font-medium cursor-pointer"
                  >Ver Documentos</button>
                  <button
                    type="button"
                    data-action="mobile-open-saft"
                    class="h-9 px-3 rounded-lg border ${secBtnClass} text-xs font-medium cursor-pointer"
                  >Exportar SAF-T AO</button>`
                : `<button
                    type="button"
                    data-action="nav"
                    data-value="HISTORY"
                    class="h-9 px-3 rounded-lg border ${secBtnClass} text-xs font-medium cursor-pointer"
                  >Histórico & SAF-T AO</button>
                  <button
                    type="button"
                    data-action="nav"
                    data-value="CUSTOMERS"
                    class="h-9 px-3 rounded-lg border ${secBtnClass} text-xs font-medium cursor-pointer"
                  >Clientes / Artigos</button>`
            }
          </div>
        </div>
      </div>
    </div>
  `;
}

