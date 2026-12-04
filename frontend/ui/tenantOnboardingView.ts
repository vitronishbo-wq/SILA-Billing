import { VITRONIS_INSTITUTIONAL } from '../../src/core/types';
import { renderGeometricWatermarkLayer, renderSilaGeometricMark } from './brandIdentity';
import { ICONS } from './icons';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderTenantOnboardingView(params: {
  userEmail: string;
  isSignedIn: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  syncMessage: string | null;
}): string {
  const { userEmail, isSignedIn, isOnline, isSyncing, syncMessage } = params;

  return `
    <div class="relative min-h-full sila-bg-grid-light p-4 sm:p-8 flex items-start sm:items-center justify-center">
      ${renderGeometricWatermarkLayer('light', 'center')}
      <div class="relative z-10 w-full max-w-xl my-auto bg-white border border-slate-200/90 rounded-xl p-5 sm:p-8 space-y-6 sila-card-elevated overflow-hidden">
        <div class="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-blue-600/80 to-transparent" aria-hidden="true"></div>
        <div class="space-y-2">
          <div class="flex items-center gap-2 text-xs font-bold tracking-wide text-blue-600 uppercase">
            ${renderSilaGeometricMark('w-4 h-4 text-slate-900')}
            <span>SILA-Billing · Plataforma Multiempresa</span>
          </div>
          <h1 class="text-xl font-bold text-slate-900 tracking-tight">Cadastre ou sincronize a sua empresa</h1>
          <p class="text-sm text-slate-600 leading-relaxed">
            ${
              isSignedIn
                ? `A conta autenticada (<strong>${escapeHtml(userEmail)}</strong>) ainda não tem nenhuma empresa associada neste terminal. Crie a sua empresa com isolamento próprio ou sincronize empresas já registadas na Cloud.`
                : 'Inicie o seu espaço empresarial isolado para emitir faturas térmicas POS 80mm e A4 com numeração própria.'
            }
          </p>
        </div>

        ${
          syncMessage
            ? `<div class="p-3 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-800">${escapeHtml(syncMessage)}</div>`
            : ''
        }

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm border-y border-slate-100 py-4 tabular-nums">
          <div class="space-y-1">
            <div class="font-semibold text-slate-900">1 NIF = 1 Empresa</div>
            <div class="text-sm text-slate-600 leading-snug">Contribuinte único validado localmente e na Cloud.</div>
          </div>
          <div class="space-y-1">
            <div class="font-semibold text-slate-900">Série 000001</div>
            <div class="text-sm text-slate-600 leading-snug">Numeração, clientes e catálogo 100% isolados.</div>
          </div>
          <div class="space-y-1">
            <div class="font-semibold text-slate-900">POS 80mm &amp; A4</div>
            <div class="text-sm text-slate-600 leading-snug">Operação imediata offline-first e sincronização segura.</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-action="open-quick-onboarding-wizard"
            class="h-11 px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            ${ICONS.play}
            <span>Entrada Rápida (&lt; 10 min)</span>
          </button>

          <button
            type="button"
            data-action="open-new-company-modal"
            class="h-11 px-4 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
          >
            ${ICONS.plus}
            <span>Cadastrar Nova Empresa</span>
          </button>

          ${
            isSignedIn
              ? `<button
                  type="button"
                  data-action="sync-now"
                  ${!isOnline || isSyncing ? 'disabled' : ''}
                  class="h-11 px-3.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
                >
                  ${ICONS.refresh}
                  <span>${isSyncing ? 'A procurar na Cloud...' : 'Procurar empresas na Cloud'}</span>
                </button>
                <button
                  type="button"
                  data-action="signout-google"
                  class="h-11 px-3.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >Trocar de conta</button>`
              : `<button
                  type="button"
                  data-action="signin-google"
                  ${!isOnline ? 'disabled' : ''}
                  class="h-11 px-3.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                >Já tenho empresa na Cloud (Entrar)</button>`
          }
        </div>

        <div class="pt-3 border-t border-slate-100 text-sm text-slate-500 leading-relaxed flex flex-wrap items-center justify-between gap-2">
          <span>
            SILA-Billing · Dependência institucional de <span class="text-slate-700 font-medium">${escapeHtml(VITRONIS_INSTITUTIONAL.legalName)}</span> · Cidade-Alta, ${escapeHtml(VITRONIS_INSTITUTIONAL.city)} · ${escapeHtml(VITRONIS_INSTITUTIONAL.website)}
          </span>
          <button type="button" data-action="open-privacy-policy" class="text-blue-600 hover:underline font-medium">Política de Privacidade</button>
        </div>
      </div>
    </div>
  `;
}
