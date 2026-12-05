import { renderGeometricWatermarkLayer, renderSilaGeometricMark } from './brandIdentity';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PLUS_CIRCLE_ICON = `<svg class="w-[18px] h-[18px] shrink-0 text-blue-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>`;

const LOG_IN_ICON = `<svg class="w-[18px] h-[18px] shrink-0 text-slate-800" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/></svg>`;

export function renderTenantOnboardingView(params: {
  userEmail: string;
  isSignedIn: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  syncMessage: string | null;
}): string {
  const { userEmail, isSignedIn, isOnline, isSyncing, syncMessage } = params;
  const cloudAction = isSignedIn ? 'sync-now' : 'signin-google';
  const cloudTitle = isSignedIn && userEmail ? `Conta Cloud: ${escapeHtml(userEmail)}` : '';

  return `
    <div class="relative min-h-full sila-bg-grid-light p-4 sm:p-8 flex items-start sm:items-center justify-center">
      ${renderGeometricWatermarkLayer('light', 'center')}
      <div class="relative z-10 w-full max-w-[660px] my-auto bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-10 space-y-6 sila-card-elevated">
        <div class="text-center space-y-2.5">
          <div class="inline-flex items-center justify-center gap-2 text-sm font-bold tracking-wider text-slate-900 uppercase">
            ${renderSilaGeometricMark('w-5 h-5 text-blue-600')}
            <span>SILA-BILLING</span>
          </div>
          <h1 class="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Vamos começar?</h1>
          <p class="text-sm sm:text-base text-slate-500">
            O seu espaço de facturação, simples e seguro.
          </p>
        </div>

        ${
          syncMessage
            ? `<div class="p-3 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-800 text-center">${escapeHtml(syncMessage)}</div>`
            : ''
        }

        <div class="space-y-3.5">
          <div class="bg-slate-50/90 border border-slate-200/80 rounded-xl p-4 sm:p-5 space-y-3.5">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                ${PLUS_CIRCLE_ICON}
                <h2 class="text-sm sm:text-base font-semibold text-slate-900">Criar nova empresa</h2>
              </div>
              <p class="text-sm text-slate-600">Configure a sua empresa e comece a facturar.</p>
            </div>
            <button
              type="button"
              data-action="open-new-company-modal"
              class="w-full h-11 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-semibold transition-colors cursor-pointer"
            >Começar</button>
          </div>

          <button
            type="button"
            data-action="${cloudAction}"
            ${cloudTitle ? `title="${cloudTitle}"` : ''}
            ${!isOnline || isSyncing ? 'disabled' : ''}
            class="w-full text-left bg-white hover:bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 space-y-1 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <div class="flex items-center gap-2">
              ${LOG_IN_ICON}
              <span class="text-sm sm:text-base font-semibold text-slate-900">Já tenho uma empresa</span>
            </div>
            <p class="text-sm text-slate-600">${
              isSyncing
                ? 'A sincronizar empresas na Cloud...'
                : 'Entrar ou sincronizar uma empresa existente.'
            }</p>
          </button>
        </div>

        <footer class="pt-4 border-t border-slate-100 text-center space-y-2 text-sm text-slate-500">
          <div>SILA-Billing · VITRONIS — Robótica e Controle, Serviços, LDA</div>
          <div>
            <button type="button" data-action="open-privacy-policy" class="text-slate-600 hover:text-slate-900 hover:underline font-medium cursor-pointer">Política de Privacidade</button>
          </div>
        </footer>
      </div>
    </div>
  `;
}
