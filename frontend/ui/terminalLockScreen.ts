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

function getMemberInitials(displayName: string): string {
  const parts = String(displayName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'OP';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]!.charAt(0)}${parts[parts.length - 1]!.charAt(0)}`.toUpperCase();
}

const GOOGLE_G_MARK = `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
  <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.24 1.25-.96 2.3-2.04 3l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.4-.18-2.06H12z"/>
  <path fill="#34A853" d="M12 21.5c2.7 0 4.96-.9 6.62-2.42l-3.3-2.56c-.9.6-2.06.96-3.32.96-2.55 0-4.72-1.72-5.5-4.04H3.1v2.64A9.99 9.99 0 0 0 12 21.5z"/>
  <path fill="#4A90E2" d="M6.5 13.44A5.98 5.98 0 0 1 6.18 11.5c0-.67.12-1.32.32-1.94V6.92H3.1A9.99 9.99 0 0 0 2 11.5c0 1.61.39 3.14 1.1 4.58l3.4-2.64z"/>
  <path fill="#FBBC05" d="M12 5.52c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 2.52 14.7 1.5 12 1.5A9.99 9.99 0 0 0 3.1 6.92l3.4 2.64c.78-2.32 2.95-4.04 5.5-4.04z"/>
</svg>`;

function getPinSlotClasses(
  idx: number,
  pinLength: number,
  locked: boolean
): { slotClass: string; dotClass: string; isFilled: boolean; isCursor: boolean } {
  const isFilled = idx < pinLength;
  const isCursor = !locked && idx === pinLength && pinLength < 6;
  const isOptionalSlot = idx >= 4;

  const slotClass = [
    'sila-pin-slot relative h-12 sm:h-[52px] rounded-xl border flex items-center justify-center',
    locked
      ? 'border-red-900/60 bg-slate-950/60 opacity-60'
      : isFilled
        ? 'border-blue-500/70 bg-slate-900/95'
        : isCursor
          ? 'border-slate-600 bg-slate-950/95'
          : isOptionalSlot
            ? 'border-dashed border-slate-800/80 bg-slate-950/55'
            : 'border-slate-800 bg-slate-950/90',
  ].join(' ');

  const dotClass = isFilled
    ? 'sila-pin-dot w-2.5 h-2.5 rounded-full bg-white scale-100 opacity-100 shadow-[0_0_8px_rgba(96,165,250,0.65)]'
    : isOptionalSlot
      ? 'sila-pin-dot w-1 h-1 rounded-full bg-slate-700/70 scale-100 opacity-60'
      : 'sila-pin-dot w-1.5 h-1.5 rounded-full bg-slate-700/80 scale-100 opacity-75';

  return { slotClass, dotClass, isFilled, isCursor };
}

export function syncLockPinSlotsDom(pinValue: string, clearShake = true): void {
  if (typeof document === 'undefined') return;
  const normalizedLen = Math.max(0, Math.min(6, String(pinValue || '').length));
  const shell = document.getElementById('lock-pin-slots-shell');
  if (shell && clearShake) {
    shell.classList.remove('sila-pin-shake');
  }
  const slots = document.querySelectorAll<HTMLElement>('[data-pin-slot]');
  if (slots.length === 0) return;

  const inputEl = document.getElementById('terminal-unlock-pin-input') as HTMLInputElement | null;
  const locked = Boolean(inputEl?.disabled);

  slots.forEach((slotEl) => {
    const idx = Number(slotEl.dataset.pinSlot ?? -1);
    if (idx < 0 || idx > 5) return;
    const { slotClass, dotClass, isFilled, isCursor } = getPinSlotClasses(
      idx,
      normalizedLen,
      locked
    );
    slotEl.className = slotClass;
    slotEl.dataset.filled = isFilled ? 'true' : 'false';
    slotEl.dataset.cursor = isCursor ? 'true' : 'false';
    const dotEl = slotEl.querySelector<HTMLElement>('[data-pin-dot]');
    if (dotEl) {
      dotEl.className = dotClass;
    }
  });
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
  pinErrorShake?: boolean;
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
    pinErrorShake = false,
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

  const companyName = company.profile.shortName || company.profile.legalName;
  const agtEnvLabel =
    company.profile.agtEnvironment === 'PRODUCAO' ? 'Produção AGT' : 'Simulação';
  const connectivityLabel = isOnline ? 'Ligado' : 'Offline';
  const useQuickChips = activeMembers.length > 0 && activeMembers.length <= 5;
  const sanitizedPinLength = Math.max(0, Math.min(6, String(pinInput || '').length));

  const quickChipsHtml = useQuickChips
    ? `<div
        role="radiogroup"
        aria-label="Seleccionar operador"
        class="grid ${activeMembers.length === 1 ? 'grid-cols-1' : 'grid-cols-2'} gap-2"
      >
        ${activeMembers
          .map((m, idx) => {
            const isSelected = selectedMember?.id === m.id;
            const mLock = isPinCurrentlyLocked(m);
            const roleLabel = getMemberRoleDisplayName(m, roles);
            const initials = getMemberInitials(m.displayName);
            const spanFull =
              activeMembers.length > 1 && activeMembers.length % 2 === 1 && idx === 0
                ? 'col-span-2'
                : '';

            const btnStateClass = isSelected
              ? 'border-blue-500/80 bg-blue-950/35 text-white shadow-[inset_0_1px_0_rgba(96,165,250,0.2)]'
              : mLock.locked
                ? 'border-amber-900/60 bg-slate-950/60 text-slate-300 hover:border-amber-700/70'
                : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:bg-slate-900/90 hover:text-white';

            const avatarStateClass = mLock.locked
              ? 'bg-amber-950/70 border-amber-700/60 text-amber-200'
              : isSelected
                ? 'bg-blue-600/25 border-blue-400/50 text-blue-200'
                : 'bg-slate-900 border-slate-700/80 text-slate-300';

            const secondaryText = mLock.locked
              ? `Bloqueado · ${mLock.remainingSeconds}s`
              : roleLabel;

            return `<button
              type="button"
              role="radio"
              aria-checked="${isSelected ? 'true' : 'false'}"
              data-action="select-lock-member"
              data-id="${escapeHtml(m.id)}"
              class="${spanFull} min-h-[48px] px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors duration-150 ${btnStateClass}"
            >
              <span class="w-8 h-8 rounded-lg border text-xs font-bold font-mono flex items-center justify-center shrink-0 ${avatarStateClass}">
                ${escapeHtml(initials)}
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-semibold truncate leading-tight">${escapeHtml(m.displayName)}</span>
                <span class="block text-xs ${mLock.locked ? 'text-amber-300' : isSelected ? 'text-blue-200/80' : 'text-slate-400'} truncate mt-0.5 tabular-nums">${escapeHtml(secondaryText)}</span>
              </span>
            </button>`;
          })
          .join('')}
      </div>`
    : '';

  const memberSelectHtml = `<select
    id="lock-screen-member-select"
    aria-label="Operador"
    ${useQuickChips ? 'class="sr-only" tabindex="-1"' : 'class="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm font-medium text-white focus:outline-none focus:border-blue-500"'}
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
  </select>`;

  const pinSlotsHtml = Array.from({ length: 6 }, (_, idx) => {
    const { slotClass, dotClass, isFilled, isCursor } = getPinSlotClasses(
      idx,
      sanitizedPinLength,
      lockStatus.locked
    );
    return `<div
      data-pin-slot="${idx}"
      data-filled="${isFilled ? 'true' : 'false'}"
      data-cursor="${isCursor ? 'true' : 'false'}"
      class="${slotClass}"
      aria-hidden="true"
    >
      <span data-pin-dot class="${dotClass}"></span>
      <span class="sila-pin-caret absolute bottom-2.5 w-3.5 h-[2px] rounded-full bg-blue-400 opacity-0"></span>
    </div>`;
  }).join('');

  return `
    <div class="no-print relative min-h-dvh w-full sila-bg-grid-dark text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 overflow-x-hidden">
      ${renderGeometricWatermarkLayer('dark', 'center')}
      <div
        class="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full"
        style="background: radial-gradient(circle, rgba(37, 99, 235, 0.11) 0%, rgba(15, 23, 42, 0) 68%);"
        aria-hidden="true"
      ></div>

      <main class="relative z-10 w-full max-w-[420px] mx-auto flex flex-col items-center">
        <!-- Assinatura flutuante da empresa acima do cofre central -->
        <header class="w-full flex flex-col items-center text-center mb-4">
          <div class="flex items-center justify-center gap-2 max-w-full">
            ${renderSilaGeometricMark('w-4 h-4 text-blue-400 shrink-0')}
            ${
              companies.length > 1
                ? `<select
                    id="lock-screen-company-select"
                    aria-label="Seleccionar empresa"
                    class="h-8 max-w-[290px] px-2.5 rounded-lg bg-slate-900/90 border border-slate-800 hover:border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-blue-500 truncate"
                  >
                    ${companies
                      .map(
                        (c) =>
                          `<option value="${escapeHtml(c.id)}" ${c.id === company.id ? 'selected' : ''}>${escapeHtml(
                            c.profile.shortName || c.profile.legalName
                          )} · NIF ${escapeHtml(c.profile.nif)}</option>`
                      )
                      .join('')}
                  </select>`
                : `<div class="flex items-baseline gap-2.5 min-w-0">
                    <h1 class="text-base sm:text-lg font-bold tracking-tight text-white truncate max-w-[220px]">
                      ${escapeHtml(companyName)}
                    </h1>
                    <span class="text-xs sm:text-sm font-mono text-slate-300 tabular-nums shrink-0">NIF ${escapeHtml(company.profile.nif)}</span>
                  </div>`
            }
          </div>

          <div class="mt-1.5 flex items-center justify-center gap-2 text-xs text-slate-400">
            <span>${escapeHtml(agtEnvLabel)}</span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(connectivityLabel)}</span>
            ${
              isPlatformAdmin
                ? `<span aria-hidden="true">·</span>
                   <button
                     type="button"
                     data-action="open-master-admin"
                     class="inline-flex items-center gap-1 text-slate-300 hover:text-white font-medium transition-colors whitespace-nowrap"
                   >
                     ${ICONS.shield}
                     <span>VITRONIS</span>
                   </button>`
                : ''
            }
          </div>
        </header>

        <!-- Cartão Central de Precisão -->
        <section class="relative w-full overflow-hidden sila-vault-card border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-4">
          <div class="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-blue-400/60 to-transparent" aria-hidden="true"></div>

          ${
            activeMembers.length === 0
              ? `<div class="p-3 rounded-xl border border-red-900/60 bg-red-950/40 text-sm text-red-200 leading-relaxed">
                  Nenhum operador activo neste terminal. Contacte o Proprietário ou entre com a conta Google autorizada.
                </div>`
              : `<div class="space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <label for="lock-screen-member-select" class="block text-xs font-semibold tracking-wide text-slate-400">Operador</label>
                    ${
                      useQuickChips && activeMembers.length > 1
                        ? `<span class="hidden sm:inline text-[11px] text-slate-500">Toque para alternar</span>`
                        : ''
                    }
                  </div>
                  ${quickChipsHtml}
                  ${memberSelectHtml}
                </div>`
          }

          ${
            lockReasonMessage
              ? `<div class="px-3.5 py-2.5 rounded-xl bg-amber-950/40 border border-amber-800/60 text-xs sm:text-sm text-amber-200 leading-relaxed">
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
                      ? `<div class="p-3 rounded-xl bg-red-950/60 border border-red-800/80 text-sm text-red-200">${escapeHtml(errorMessage)}</div>`
                      : ''
                  }
                  <form data-form="setup-owner-pin-form" class="space-y-3 pt-1 border-t border-slate-800/70">
                    <input type="hidden" name="memberId" value="${escapeHtml(selectedMember.id)}" />
                    <div>
                      <label for="lock-setup-pin" class="block text-xs font-semibold tracking-wide text-slate-300 mb-1.5">Definir PIN inicial (4 a 6 dígitos)</label>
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
                      <label for="lock-setup-pin-confirm" class="block text-xs font-semibold tracking-wide text-slate-300 mb-1.5">Confirmar PIN</label>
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
                      class="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-950/50"
                    >
                      ${ICONS.shieldCheck}
                      <span>${isSubmitting ? 'A guardar...' : 'Guardar PIN e Desbloquear'}</span>
                    </button>
                  </form>
                `
                : !selectedMember.pinHash
                  ? `<div class="p-3 rounded-xl bg-amber-950/40 border border-amber-800/70 text-sm text-amber-200 leading-relaxed">
                      Operador sem PIN configurado. Solicite definição ao Proprietário ou Administrador.
                    </div>`
                  : activeRecoveryStep === 'VERIFY_GOOGLE'
                    ? `
                      ${
                        errorMessage
                          ? `<div class="p-3 rounded-xl bg-red-950/60 border border-red-800/80 text-sm text-red-200">${escapeHtml(errorMessage)}</div>`
                          : ''
                      }
                      <div class="space-y-3 pt-1 border-t border-slate-800/70">
                        <p class="text-sm text-slate-300 leading-relaxed">
                          Confirme a sua conta Google de Proprietário para redefinir o PIN deste terminal.
                        </p>
                        ${
                          !isOnline
                            ? `<div class="p-3 rounded-xl bg-amber-950/40 border border-amber-800/70 text-sm text-amber-200">
                                Ligação à internet necessária para confirmar a conta Google.
                              </div>`
                            : ''
                        }
                        <button
                          type="button"
                          data-action="lock-owner-recovery-verify-google"
                          ${!isOnline || isSubmitting ? 'disabled' : ''}
                          class="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-950/50"
                        >
                          ${ICONS.shieldCheck}
                          <span>${isSubmitting ? 'A confirmar...' : 'Confirmar com Google'}</span>
                        </button>
                        <button
                          type="button"
                          data-action="lock-owner-recovery-cancel"
                          ${isSubmitting ? 'disabled' : ''}
                          class="w-full h-10 rounded-xl border border-slate-800 bg-slate-950/70 hover:bg-slate-900 text-sm font-medium text-slate-300 transition-colors"
                        >Voltar ao PIN</button>
                      </div>
                    `
                    : activeRecoveryStep === 'SET_NEW_PIN'
                      ? `
                        ${
                          errorMessage
                            ? `<div class="p-3 rounded-xl bg-red-950/60 border border-red-800/80 text-sm text-red-200">${escapeHtml(errorMessage)}</div>`
                            : ''
                        }
                        <div class="px-3 py-2 rounded-xl bg-emerald-950/35 border border-emerald-800/60 text-xs sm:text-sm text-emerald-200 truncate">
                          Identidade confirmada: ${escapeHtml(signedInEmail || 'Google')}
                        </div>
                        <form data-form="recover-owner-pin-form" class="space-y-3">
                          <input type="hidden" name="memberId" value="${escapeHtml(selectedMember.id)}" />
                          <div>
                            <label for="lock-recover-pin" class="block text-xs font-semibold tracking-wide text-slate-300 mb-1.5">Novo PIN (4 a 6 dígitos)</label>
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
                            <label for="lock-recover-pin-confirm" class="block text-xs font-semibold tracking-wide text-slate-300 mb-1.5">Confirmar novo PIN</label>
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
                            class="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-950/50"
                          >
                            ${ICONS.shieldCheck}
                            <span>${isSubmitting ? 'A redefinir...' : 'Redefinir PIN e Desbloquear'}</span>
                          </button>
                          <button
                            type="button"
                            data-action="lock-owner-recovery-cancel"
                            ${isSubmitting ? 'disabled' : ''}
                            class="w-full h-10 rounded-xl border border-slate-800 bg-slate-950/70 hover:bg-slate-900 text-sm font-medium text-slate-300 transition-colors"
                          >Cancelar</button>
                        </form>
                      `
                      : `
                    ${
                      errorMessage
                        ? `<div class="p-3 rounded-xl bg-red-950/60 border border-red-800/80 text-xs sm:text-sm text-red-200 leading-relaxed">${escapeHtml(errorMessage)}</div>`
                        : ''
                    }

                    ${
                      lockStatus.locked
                        ? `<div class="p-3 rounded-xl bg-red-950/55 border border-red-800/80 text-xs sm:text-sm text-red-200 tabular-nums">
                            Bloqueado temporariamente (${lockStatus.remainingSeconds}s).
                          </div>`
                        : ''
                    }

                    <form data-form="terminal-unlock-form" novalidate class="space-y-4 pt-1 border-t border-slate-800/70">
                      <input type="hidden" name="memberId" value="${escapeHtml(selectedMember.id)}" />
                      <div>
                        <label for="terminal-unlock-pin-input" class="block text-xs font-semibold tracking-wide text-slate-400 mb-2">Introduza o seu PIN (4 a 6 dígitos)</label>
                        <div id="lock-pin-slots-shell" class="relative ${pinErrorShake ? 'sila-pin-shake' : ''}">
                          <input
                            type="password"
                            name="pin"
                            id="terminal-unlock-pin-input"
                            inputmode="numeric"
                            pattern="[0-9]*"
                            maxlength="6"
                            ${lockStatus.locked ? 'disabled' : ''}
                            autocomplete="current-password"
                            value="${escapeHtml(pinInput)}"
                            aria-label="Introduza o seu PIN (4 a 6 dígitos)"
                            class="sila-pin-input peer absolute inset-0 w-full h-full opacity-0 z-10 cursor-text disabled:cursor-not-allowed"
                          />
                          <div class="sila-pin-grid grid grid-cols-6 gap-2 sm:gap-2.5 pointer-events-none select-none rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400/75 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#0b1322]">
                            ${pinSlotsHtml}
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        ${isSubmitting || lockStatus.locked ? 'disabled' : ''}
                        class="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all duration-150 shadow-lg shadow-blue-950/50"
                      >
                        ${ICONS.unlock}
                        <span>${isSubmitting ? 'A verificar...' : 'Desbloquear Terminal'}</span>
                      </button>
                      ${
                        isSelectedOwner
                          ? `<button
                              type="button"
                              data-action="lock-owner-recovery-open"
                              class="w-full pt-0.5 text-center text-xs sm:text-sm font-medium text-slate-400 hover:text-blue-300 transition-colors"
                            >Esqueceu o PIN do Proprietário?</button>`
                          : ''
                      }
                    </form>
                  `
          }
        </section>

        <!-- Acção de conta Google centrada discretamente abaixo do cartão -->
        <div class="mt-5 flex items-center justify-center gap-2.5 text-xs sm:text-sm text-slate-400">
          ${
            isSignedIn
              ? `<span class="font-mono text-xs text-slate-300 truncate max-w-[230px]">${escapeHtml(signedInEmail)}</span>
                 <span aria-hidden="true" class="text-slate-600">·</span>
                 <button type="button" data-action="signout-google" class="text-xs sm:text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap">Terminar Sessão</button>`
              : `<button
                   type="button"
                   data-action="signin-google"
                   ${!isOnline ? 'disabled' : ''}
                   class="h-10 px-4 rounded-xl border border-slate-800 bg-slate-900/85 hover:bg-slate-800/90 hover:border-slate-700 disabled:opacity-40 text-xs sm:text-sm font-medium text-slate-200 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                 >
                   ${GOOGLE_G_MARK}
                   <span>Entrar com Google</span>
                 </button>`
          }
        </div>
      </main>
    </div>
  `;
}
