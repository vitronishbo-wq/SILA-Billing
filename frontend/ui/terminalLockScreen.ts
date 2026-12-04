import {
  formatRoleLabelPt,
  isPinCurrentlyLocked,
  resolveMemberBaseRole,
  resolveMemberStatus,
} from '../../src/core/rbac';
import {
  CompanyMember,
  CompanyRecord,
  CompanyRoleDefinition,
} from '../../src/core/types';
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

function getMemberRoleDisplayName(
  member: CompanyMember,
  roles: CompanyRoleDefinition[]
): string {
  if (member.roleId) {
    const found = roles.find((r) => r.id === member.roleId);
    if (found) return found.name;
  }
  return formatRoleLabelPt(member.role);
}

export type OwnerPinRecoveryStep = 'NONE' | 'VERIFY_GOOGLE' | 'SET_NEW_PIN';

export function renderTerminalLockScreen(params: {
  company: CompanyRecord;
  companies: CompanyRecord[];
  members: CompanyMember[];
  roles: CompanyRoleDefinition[];
  selectedMemberId: string;
  pinInput: string;
  newPinConfirmInput: string;
  isSubmitting: boolean;
  errorMessage: string | null;
  lockReasonMessage: string | null;
  isOnline: boolean;
  isSignedIn: boolean;
  signedInEmail: string;
  isPlatformAdmin: boolean;
  ownerRecoveryStep?: OwnerPinRecoveryStep;
}): string {
  const {
    company,
    companies,
    members,
    roles,
    selectedMemberId,
    pinInput,
    newPinConfirmInput,
    isSubmitting,
    errorMessage,
    lockReasonMessage,
    isOnline,
    isSignedIn,
    signedInEmail,
    isPlatformAdmin,
    ownerRecoveryStep = 'NONE',
  } = params;

  const activeMembers = members.filter((m) => resolveMemberStatus(m) === 'active');
  const selectedMember =
    activeMembers.find((m) => m.id === selectedMemberId) ||
    activeMembers[0] ||
    null;

  const isSelectedOwner = Boolean(
    selectedMember && resolveMemberBaseRole(selectedMember) === 'owner'
  );
  const isOwnerInitialSetup = Boolean(
    isSelectedOwner && selectedMember && !selectedMember.pinHash
  );
  const activeRecoveryStep: OwnerPinRecoveryStep =
    isSelectedOwner && selectedMember?.pinHash ? ownerRecoveryStep : 'NONE';
  const lockStatus = selectedMember
    ? isPinCurrentlyLocked(selectedMember)
    : { locked: false, remainingSeconds: 0 };

  return `
    <div class="no-print relative min-h-dvh w-full sila-bg-grid-dark text-slate-100 flex flex-col justify-between p-4 sm:p-6 overflow-x-hidden">
      ${renderGeometricWatermarkLayer('dark', 'center')}
      <!-- Topo limpo: apenas empresa activa e controlos operacionais essenciais -->
      <header class="relative z-10 max-w-md w-full mx-auto flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
        <div class="flex items-center gap-2 min-w-0">
          ${renderSilaGeometricMark('w-4 h-4 text-slate-300 shrink-0')}
          <div class="flex items-baseline gap-2 min-w-0">
            <h1 class="text-base font-bold text-white truncate">
              ${escapeHtml(company.profile.shortName || company.profile.legalName)}
            </h1>
            <span class="text-xs font-mono text-slate-400 shrink-0 tabular-nums">NIF ${escapeHtml(company.profile.nif)}</span>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          ${
            companies.length > 1
              ? `<select
                  id="lock-screen-company-select"
                  class="h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
                  aria-label="Seleccionar empresa"
                >
                  ${companies
                    .map(
                      (c) =>
                        `<option value="${escapeHtml(c.id)}" ${c.id === company.id ? 'selected' : ''}>${escapeHtml(
                          c.profile.shortName || c.profile.legalName
                        )} (${escapeHtml(c.profile.nif)})</option>`
                    )
                    .join('')}
                </select>`
              : ''
          }
          ${
            isPlatformAdmin
              ? `<button
                  type="button"
                  data-action="open-master-admin"
                  class="h-9 px-2.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5"
                >
                  ${ICONS.shield}
                  <span>VITRONIS</span>
                </button>`
              : ''
          }
        </div>
      </header>

      <!-- Cartão Único Central: Selector Ultra-Minimalista de Operador + PIN -->
      <main class="relative z-10 max-w-md w-full mx-auto my-auto py-4">
        <section class="relative overflow-hidden bg-slate-900/95 border border-slate-800/90 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xl">
          <div class="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-blue-600/80 to-transparent" aria-hidden="true"></div>
          ${
            activeMembers.length === 0
              ? `<div class="p-3 rounded-xl border border-red-900/60 bg-red-950/40 text-sm text-red-200 leading-relaxed">
                  Nenhum operador activo neste terminal. Contacte o Proprietário ou entre com a conta Google autorizada.
                </div>`
              : `<div>
                  <select
                    id="lock-screen-member-select"
                    aria-label="Operador"
                    class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm font-medium text-white focus:outline-none focus:border-blue-500"
                  >
                    ${activeMembers
                      .map((m) => {
                        const mLock = isPinCurrentlyLocked(m);
                        const roleLabel = getMemberRoleDisplayName(m, roles);
                        const suffix = mLock.locked ? ` · Bloqueado (${mLock.remainingSeconds}s)` : '';
                        return `<option value="${escapeHtml(m.id)}" ${
                          selectedMember?.id === m.id ? 'selected' : ''
                        }>${escapeHtml(m.displayName)} (${escapeHtml(roleLabel)})${suffix}</option>`;
                      })
                      .join('')}
                  </select>
                </div>`
          }

          ${
            lockReasonMessage
              ? `<div class="px-3 py-2.5 rounded-lg bg-amber-950/50 border border-amber-800/70 text-sm text-amber-200 leading-relaxed">
                  ${escapeHtml(lockReasonMessage)}
                </div>`
              : ''
          }

          ${
            !selectedMember
              ? ''
              : isOwnerInitialSetup
                ? `
                  ${
                    errorMessage
                      ? `<div class="p-3 rounded-xl bg-red-950/70 border border-red-800 text-sm text-red-200">${escapeHtml(errorMessage)}</div>`
                      : ''
                  }
                  <form data-form="setup-owner-pin-form" class="space-y-3">
                    <input type="hidden" name="memberId" value="${escapeHtml(selectedMember.id)}" />
                    <div>
                      <label class="block text-sm font-medium text-slate-300 mb-1">Definir PIN inicial (4 a 6 dígitos)</label>
                      <input
                        type="password"
                        name="pin"
                        id="lock-setup-pin"
                        inputmode="numeric"
                        pattern="\\d{4,6}"
                        maxlength="6"
                        required
                        autocomplete="new-password"
                        value="${escapeHtml(pinInput)}"
                        placeholder="••••"
                        class="w-full h-11 px-4 rounded-xl bg-slate-950 border border-slate-700 text-center text-xl font-mono tracking-[0.4em] text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label class="block text-sm font-medium text-slate-300 mb-1">Confirmar PIN</label>
                      <input
                        type="password"
                        name="pinConfirm"
                        id="lock-setup-pin-confirm"
                        inputmode="numeric"
                        pattern="\\d{4,6}"
                        maxlength="6"
                        required
                        autocomplete="new-password"
                        value="${escapeHtml(newPinConfirmInput)}"
                        placeholder="••••"
                        class="w-full h-11 px-4 rounded-xl bg-slate-950 border border-slate-700 text-center text-xl font-mono tracking-[0.4em] text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <button
                      type="submit"
                      ${isSubmitting ? 'disabled' : ''}
                      class="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      ${ICONS.shieldCheck}
                      <span>${isSubmitting ? 'A guardar...' : 'Guardar PIN e Desbloquear'}</span>
                    </button>
                  </form>
                `
                : !selectedMember.pinHash
                  ? `<div class="p-3 rounded-xl bg-amber-950/50 border border-amber-800/80 text-sm text-amber-200 leading-relaxed">
                      Operador sem PIN configurado. Solicite definição ao Proprietário ou Administrador.
                    </div>`
                  : activeRecoveryStep === 'VERIFY_GOOGLE'
                    ? `
                      ${
                        errorMessage
                          ? `<div class="p-3 rounded-xl bg-red-950/70 border border-red-800 text-sm text-red-200">${escapeHtml(errorMessage)}</div>`
                          : ''
                      }
                      <div class="space-y-3">
                        <p class="text-sm text-slate-300 leading-relaxed">
                          Confirme a sua conta Google de Proprietário para redefinir o PIN deste terminal.
                        </p>
                        ${
                          !isOnline
                            ? `<div class="p-3 rounded-xl bg-amber-950/50 border border-amber-800/80 text-sm text-amber-200">
                                Ligação à internet necessária para confirmar a conta Google.
                              </div>`
                            : ''
                        }
                        <button
                          type="button"
                          data-action="lock-owner-recovery-verify-google"
                          ${!isOnline || isSubmitting ? 'disabled' : ''}
                          class="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                        >
                          ${ICONS.shieldCheck}
                          <span>${isSubmitting ? 'A confirmar...' : 'Confirmar com Google'}</span>
                        </button>
                        <button
                          type="button"
                          data-action="lock-owner-recovery-cancel"
                          ${isSubmitting ? 'disabled' : ''}
                          class="w-full h-10 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 text-sm font-medium text-slate-300 transition-colors"
                        >Voltar ao PIN</button>
                      </div>
                    `
                    : activeRecoveryStep === 'SET_NEW_PIN'
                      ? `
                        ${
                          errorMessage
                            ? `<div class="p-3 rounded-xl bg-red-950/70 border border-red-800 text-sm text-red-200">${escapeHtml(errorMessage)}</div>`
                            : ''
                        }
                        <div class="px-3 py-2 rounded-lg bg-emerald-950/40 border border-emerald-800/70 text-sm text-emerald-200 truncate">
                          Identidade confirmada: ${escapeHtml(signedInEmail || 'Google')}
                        </div>
                        <form data-form="recover-owner-pin-form" class="space-y-3">
                          <input type="hidden" name="memberId" value="${escapeHtml(selectedMember.id)}" />
                          <div>
                            <label for="lock-recover-pin" class="block text-sm font-medium text-slate-300 mb-1">Novo PIN (4 a 6 dígitos)</label>
                            <input
                              type="password"
                              name="pin"
                              id="lock-recover-pin"
                              inputmode="numeric"
                              pattern="\\d{4,6}"
                              maxlength="6"
                              required
                              autocomplete="new-password"
                              value="${escapeHtml(pinInput)}"
                              placeholder="••••"
                              class="w-full h-11 px-4 rounded-xl bg-slate-950 border border-slate-700 text-center text-xl font-mono tracking-[0.4em] text-white focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <label for="lock-recover-pin-confirm" class="block text-sm font-medium text-slate-300 mb-1">Confirmar novo PIN</label>
                            <input
                              type="password"
                              name="pinConfirm"
                              id="lock-recover-pin-confirm"
                              inputmode="numeric"
                              pattern="\\d{4,6}"
                              maxlength="6"
                              required
                              autocomplete="new-password"
                              value="${escapeHtml(newPinConfirmInput)}"
                              placeholder="••••"
                              class="w-full h-11 px-4 rounded-xl bg-slate-950 border border-slate-700 text-center text-xl font-mono tracking-[0.4em] text-white focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <button
                            type="submit"
                            ${isSubmitting ? 'disabled' : ''}
                            class="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                          >
                            ${ICONS.shieldCheck}
                            <span>${isSubmitting ? 'A redefinir...' : 'Redefinir PIN e Desbloquear'}</span>
                          </button>
                          <button
                            type="button"
                            data-action="lock-owner-recovery-cancel"
                            ${isSubmitting ? 'disabled' : ''}
                            class="w-full h-10 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 text-sm font-medium text-slate-300 transition-colors"
                          >Cancelar</button>
                        </form>
                      `
                      : `
                    ${
                      errorMessage
                        ? `<div class="p-3 rounded-xl bg-red-950/70 border border-red-800 text-sm text-red-200">${escapeHtml(errorMessage)}</div>`
                        : ''
                    }

                    ${
                      lockStatus.locked
                        ? `<div class="p-3 rounded-xl bg-red-950/60 border border-red-800 text-sm text-red-200">
                            Bloqueado temporariamente (${lockStatus.remainingSeconds}s).
                          </div>`
                        : ''
                    }

                    <form data-form="terminal-unlock-form" class="space-y-3">
                      <input type="hidden" name="memberId" value="${escapeHtml(selectedMember.id)}" />
                      <div>
                        <label for="terminal-unlock-pin-input" class="block text-sm font-medium text-slate-300 mb-1.5">Introduza o seu PIN (4 a 6 dígitos)</label>
                        <input
                          type="password"
                          name="pin"
                          id="terminal-unlock-pin-input"
                          inputmode="numeric"
                          maxlength="6"
                          required
                          ${lockStatus.locked ? 'disabled' : ''}
                          autocomplete="current-password"
                          value="${escapeHtml(pinInput)}"
                          placeholder="••••"
                          class="w-full h-12 px-4 rounded-xl bg-slate-950 border border-slate-700 text-center text-2xl font-mono tracking-[0.45em] text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <!-- Teclado Numérico Táctil Compacto (apagamento tradicional via teclado ou ⌫) -->
                      <div class="grid grid-cols-3 gap-2">
                        ${['1', '2', '3', '4', '5', '6', '7', '8', '9']
                          .map(
                            (d) => `<button
                              type="button"
                              data-action="lock-keypad-digit"
                              data-value="${d}"
                              ${lockStatus.locked ? 'disabled' : ''}
                              class="h-11 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 disabled:opacity-40 text-base font-mono font-bold text-white transition-all"
                            >${d}</button>`
                          )
                          .join('')}
                        <button
                          type="button"
                          data-action="lock-keypad-digit"
                          data-value="0"
                          ${lockStatus.locked ? 'disabled' : ''}
                          class="col-span-2 h-11 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 disabled:opacity-40 text-base font-mono font-bold text-white transition-all"
                        >0</button>
                        <button
                          type="button"
                          data-action="lock-keypad-backspace"
                          ${lockStatus.locked ? 'disabled' : ''}
                          aria-label="Apagar último dígito"
                          title="Apagar dígito"
                          class="h-11 rounded-xl bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 text-sm font-medium text-slate-300"
                        >⌫</button>
                      </div>

                      <button
                        type="submit"
                        ${isSubmitting || lockStatus.locked ? 'disabled' : ''}
                        class="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        ${ICONS.unlock}
                        <span>${isSubmitting ? 'A verificar...' : 'Desbloquear Terminal'}</span>
                      </button>
                      ${
                        isSelectedOwner
                          ? `<button
                              type="button"
                              data-action="lock-owner-recovery-open"
                              class="w-full pt-1 text-center text-sm text-slate-400 hover:text-blue-300 transition-colors"
                            >Esqueceu o PIN do Proprietário?</button>`
                          : ''
                      }
                    </form>
                  `
          }
        </section>
      </main>

      <!-- Rodapé minimalista: apenas sessão Google -->
      <footer class="relative z-10 max-w-md w-full mx-auto pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2 text-sm text-slate-300">
        ${
          isSignedIn
            ? `<span class="font-mono text-sm text-slate-300 truncate">${escapeHtml(signedInEmail)}</span>
               <button type="button" data-action="signout-google" class="h-9 px-3 rounded-lg border border-slate-700 hover:bg-slate-800 text-sm text-slate-200 shrink-0">Terminar Sessão</button>`
            : `<button type="button" data-action="signin-google" ${!isOnline ? 'disabled' : ''} class="h-9 px-3.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-sm text-slate-200">
                 Entrar com Google
               </button>`
        }
      </footer>
    </div>
  `;
}
