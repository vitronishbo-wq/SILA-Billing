import {
  formatRoleLabelPt,
  isPinCurrentlyLocked,
  resolveMemberBaseRole,
  resolveMemberStatus,
} from '../../src/core/rbac';
import {
  DEV_SANDBOX_UNIFIED_PIN,
  isDevSandboxCompany,
  isDevSandboxRuntime,
} from '../../src/core/devSandbox';
import {
  CompanyMember,
  CompanyRecord,
  CompanyRoleDefinition,
} from '../../src/core/types';
import { renderGeometricWatermarkLayer } from './brandIdentity';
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

const LOCK_SCREEN_ROLE_PRIORITY: Record<string, number> = {
  owner: 0,
  admin: 1,
  manager: 2,
  cashier: 3,
  seller: 4,
  warehouse: 5,
  accountant: 6,
};

export function sortLockScreenMembers(members: ReadonlyArray<CompanyMember>): CompanyMember[] {
  return [...members].sort((a, b) => {
    const prioA = LOCK_SCREEN_ROLE_PRIORITY[resolveMemberBaseRole(a)] ?? 99;
    const prioB = LOCK_SCREEN_ROLE_PRIORITY[resolveMemberBaseRole(b)] ?? 99;
    if (prioA !== prioB) return prioA - prioB;
    return String(a.displayName || '').localeCompare(String(b.displayName || ''), 'pt');
  });
}

export function resolveDefaultLockMember(
  members: ReadonlyArray<CompanyMember>,
  selectedMemberId?: string | null
): CompanyMember | null {
  const activeMembers = sortLockScreenMembers(
    members.filter((m) => resolveMemberStatus(m) === 'active')
  );
  if (selectedMemberId) {
    const exact = activeMembers.find((m) => m.id === selectedMemberId);
    if (exact) return exact;
  }
  return activeMembers[0] || null;
}

function getSandboxTestPinForMember(_member: CompanyMember | null): string {
  return DEV_SANDBOX_UNIFIED_PIN;
}

export type LockPillarKey = 'empresas' | 'negocios' | 'informais';

const LOCK_PILLAR_META: Record<
  LockPillarKey,
  { label: string; context: string }
> = {
  empresas: {
    label: 'Empresas',
    context: 'Multi-estabelecimento, séries AGT, gestão fiscal e exportação SAF-T (AO).',
  },
  negocios: {
    label: 'Negócios',
    context: 'Balcão rápido Lista ou Touch, fecho de caixa, clientes e stock em tempo real.',
  },
  informais: {
    label: 'Informais',
    context: 'Modo Simples por fotografia, emissão imediata 80mm e operação offline contínua.',
  },
};

function renderLockPillarIcon(key: LockPillarKey): string {
  if (key === 'empresas') {
    return `<svg class="w-6 h-6 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 21h18" />
      <path d="M5 21V7l8-4v18" />
      <path d="M19 21V11l-6-4" />
      <path d="M9 9v.01M9 12v.01M9 15v.01M9 18v.01" />
      <path d="M16 14v.01M16 17v.01" />
    </svg>`;
  }
  if (key === 'negocios') {
    return `<svg class="w-6 h-6 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 9l1.5-5h15L21 9" />
      <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      <path d="M5 12v9h14v-9" />
      <path d="M9 21v-5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v5" />
    </svg>`;
  }
  return `<svg class="w-6 h-6 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 10h16l-1.5-5h-13L4 10Z" />
    <path d="M6 10v10M18 10v10" />
    <path d="M4 15h16" />
    <path d="M8 10v5M12 10v5M16 10v5" />
  </svg>`;
}

export function syncLockPillarContextDom(pillarKey: LockPillarKey | null): void {
  if (typeof document === 'undefined') return;
  const buttons = document.querySelectorAll<HTMLElement>('[data-action="select-lock-pillar"]');
  buttons.forEach((btn) => {
    const key = btn.dataset.value as LockPillarKey | undefined;
    const isActive = Boolean(pillarKey && key === pillarKey);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });

  const captions = document.querySelectorAll<HTMLElement>('[data-lock-pillar-caption]');
  const meta = pillarKey ? LOCK_PILLAR_META[pillarKey] : null;
  captions.forEach((capEl) => {
    if (meta) {
      capEl.textContent = `${meta.label}: ${meta.context}`;
      capEl.classList.remove('opacity-0');
      capEl.classList.add('opacity-100');
    } else {
      capEl.textContent = '';
      capEl.classList.remove('opacity-100');
      capEl.classList.add('opacity-0');
    }
  });
}

const GOOGLE_G_MARK = `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
  <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.24 1.25-.96 2.3-2.04 3l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.4-.18-2.06H12z"/>
  <path fill="#34A853" d="M12 21.5c2.7 0 4.96-.9 6.62-2.42l-3.3-2.56c-.9.6-2.06.96-3.32.96-2.55 0-4.72-1.72-5.5-4.04H3.1v2.64A9.99 9.99 0 0 0 12 21.5z"/>
  <path fill="#4A90E2" d="M6.5 13.44A5.98 5.98 0 0 1 6.18 11.5c0-.67.12-1.32.32-1.94V6.92H3.1A9.99 9.99 0 0 0 2 11.5c0 1.61.39 3.14 1.1 4.58l3.4-2.64z"/>
  <path fill="#FBBC05" d="M12 5.52c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 2.52 14.7 1.5 12 1.5A9.99 9.99 0 0 0 3.1 6.92l3.4 2.64c.78-2.32 2.95-4.04 5.5-4.04z"/>
</svg>`;

const SILA_BRAND_HERO_LOCKUP = `<div class="flex flex-col items-center text-center select-none">
  <div class="inline-flex items-center gap-2.5">
    <svg class="w-9 h-9 sm:w-10 sm:h-10 shrink-0 drop-shadow-[0_4px_16px_rgba(34,167,255,0.45)]" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="silaLockMarkGrad" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#38BDF8" />
          <stop offset="55%" stop-color="#0EA5E9" />
          <stop offset="100%" stop-color="#1D4ED8" />
        </linearGradient>
      </defs>
      <path d="M24 5C13.507 5 5 13.507 5 24c0 4.02 1.25 7.75 3.38 10.82" stroke="url(#silaLockMarkGrad)" stroke-width="4.2" stroke-linecap="round" />
      <path d="M24 43c10.493 0 19-8.507 19-19 0-4.02-1.25-7.75-3.38-10.82" stroke="url(#silaLockMarkGrad)" stroke-width="4.2" stroke-linecap="round" />
      <path d="M14.5 19.5c2.2-3.3 5.8-5 9.8-5 5.2 0 8.9 3.1 8.9 7.2 0 4.8-4.5 6.4-9.4 7.7-4.4 1.1-8.1 2.4-8.1 6.5" stroke="#38BDF8" stroke-width="3.6" stroke-linecap="round" />
      <circle cx="15" cy="24.5" r="2.6" fill="#38BDF8" />
      <circle cx="33" cy="23.5" r="2.6" fill="#0EA5E9" />
    </svg>
    <span class="text-[28px] sm:text-[34px] font-bold tracking-tight leading-none">
      <span class="text-white">Sila</span><span class="text-[#26a6ff]">Billing</span>
    </span>
  </div>
  <p class="mt-1 text-xs sm:text-sm font-medium tracking-wide text-slate-200/90">
    Facturação Descomplicada. Para Todos.
  </p>
</div>`;

const BOTTOM_WAVE_RIBBON = `<svg
  class="no-print pointer-events-none select-none fixed inset-x-0 bottom-0 w-full h-24 sm:h-32 z-0"
  viewBox="0 0 1440 160"
  preserveAspectRatio="none"
  fill="none"
  aria-hidden="true"
>
  <defs>
    <linearGradient id="silaWaveFill" x1="0" y1="80" x2="1440" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0747b6" stop-opacity="0.72" />
      <stop offset="48%" stop-color="#0c66e4" stop-opacity="0.88" />
      <stop offset="100%" stop-color="#06318c" stop-opacity="0.78" />
    </linearGradient>
    <linearGradient id="silaWaveStroke" x1="0" y1="90" x2="1440" y2="70" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.55" />
      <stop offset="50%" stop-color="#38bdf8" stop-opacity="0.95" />
      <stop offset="100%" stop-color="#2563eb" stop-opacity="0.45" />
    </linearGradient>
  </defs>
  <path
    d="M0 108C260 66 520 74 790 106C1060 138 1255 112 1440 42V160H0V108Z"
    fill="url(#silaWaveFill)"
  />
  <path
    d="M0 108C260 66 520 74 790 106C1060 138 1255 112 1440 42"
    stroke="url(#silaWaveStroke)"
    stroke-width="2.5"
  />
  <path
    d="M0 134C320 106 640 116 960 138C1180 153 1340 132 1440 94V160H0V134Z"
    fill="#031233"
    fill-opacity="0.62"
  />
</svg>`;

const GLOBE_ICON = `<svg class="w-4 h-4 text-sky-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="9.5" />
  <path d="M2.5 12h19" />
  <path d="M12 2.5a14 14 0 0 1 0 19a14 14 0 0 1 0-19Z" />
</svg>`;

function renderRightManifestoBlock(variant: 'desktop' | 'mobile'): string {
  const isDesktop = variant === 'desktop';
  const pillarKeys: LockPillarKey[] = ['empresas', 'negocios', 'informais'];

  const pillarsHtml = `<div class="${
    isDesktop
      ? 'grid grid-cols-3 gap-5 max-w-[330px]'
      : 'grid grid-cols-3 gap-3 max-w-[320px] mx-auto'
  }" role="group" aria-label="Perfis da plataforma">
    ${pillarKeys
      .map((key) => {
        const meta = LOCK_PILLAR_META[key];
        return `<button
          type="button"
          data-action="select-lock-pillar"
          data-value="${key}"
          aria-pressed="false"
          class="sila-lock-pillar group flex flex-col items-center gap-2 min-h-[44px] py-1 px-1 rounded-xl focus:outline-none cursor-pointer"
        >
          <span class="sila-lock-pillar-icon w-11 h-11 rounded-xl border border-blue-300/20 bg-[#071940]/65 group-hover:border-sky-400/55 group-hover:bg-blue-500/15 flex items-center justify-center transition-all duration-150">
            ${renderLockPillarIcon(key)}
          </span>
          <span class="sila-lock-pillar-label text-xs sm:text-[13px] font-medium text-slate-200/90 group-hover:text-white whitespace-nowrap">${meta.label}</span>
        </button>`;
      })
      .join('')}
  </div>`;

  return `
    <div class="${isDesktop ? 'text-left' : 'text-center'}">
      <h2
        class="${
          isDesktop
            ? 'text-[clamp(1.65rem,2.3vw,2.35rem)] leading-[1.15] font-bold tracking-tight text-white max-w-[16ch]'
            : 'text-xl sm:text-2xl leading-[1.2] font-bold tracking-tight text-white max-w-[24ch] mx-auto'
        }"
        style="text-wrap: balance;"
      >
        Do grande empresário ao vendedor informal.
      </h2>
      <div class="mt-2 inline-flex flex-col ${isDesktop ? 'items-start' : 'items-center'}">
        <p class="${
          isDesktop ? 'text-[clamp(1.5rem,2.05vw,2.05rem)]' : 'text-lg sm:text-xl'
        } font-bold leading-tight text-[#27a8ff]">
          Uma única solução.
        </p>
        <svg class="${isDesktop ? 'w-56' : 'w-44'} h-3 mt-1 text-[#27a8ff]" viewBox="0 0 220 12" fill="none" aria-hidden="true">
          <path d="M3 8.5C68 2.2 146 1.8 216 6.2" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />
        </svg>
      </div>

      <div class="${isDesktop ? 'mt-7' : 'mt-5'}">
        ${pillarsHtml}
        <p
          data-lock-pillar-caption
          aria-live="polite"
          class="mt-2.5 min-h-[2.25rem] text-xs leading-relaxed text-sky-100/90 transition-opacity duration-150 opacity-0 ${
            isDesktop ? 'max-w-[330px]' : 'max-w-[320px] mx-auto'
          }"
        ></p>
      </div>
    </div>
  `;
}

function getPinSlotClasses(
  idx: number,
  pinLength: number,
  locked: boolean
): { slotClass: string; dotClass: string; isFilled: boolean; isCursor: boolean } {
  const isFilled = idx < pinLength;
  const isCursor = !locked && idx === pinLength && pinLength < 6;

  const slotClass = [
    'sila-pin-slot relative h-12 sm:h-[52px] rounded-xl border flex items-center justify-center',
    locked
      ? 'border-red-900/60 bg-[#040d22]/75 opacity-60'
      : isFilled
        ? 'border-sky-400/75 bg-[#081b44]/95'
        : isCursor
          ? 'border-blue-400/45 bg-[#061435]/95'
          : 'border-blue-300/18 bg-[#040f2a]/90',
  ].join(' ');

  const dotClass = isFilled
    ? 'sila-pin-dot w-2.5 h-2.5 rounded-full bg-white scale-100 opacity-100 shadow-[0_0_10px_rgba(56,189,248,0.85)]'
    : 'sila-pin-dot w-1.5 h-1.5 rounded-full bg-slate-500/70 scale-100 opacity-80';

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

  const activeMembers = sortLockScreenMembers(
    members.filter((m) => resolveMemberStatus(m) === 'active')
  );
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
  const isSandboxDev = isDevSandboxRuntime() && isDevSandboxCompany(company);
  const sanitizedPinLength = Math.max(0, Math.min(6, String(pinInput || '').length));

  const memberSelectHtml = `<select
    id="lock-screen-member-select"
    aria-label="Operador"
    class="w-full h-11 px-3.5 rounded-xl bg-[#04102c]/90 border border-blue-300/20 hover:border-blue-300/40 text-sm font-medium text-white focus:outline-none focus:border-sky-400 transition-colors"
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
      <span class="sila-pin-caret absolute bottom-2 w-3.5 h-[2px] rounded-full bg-sky-400 opacity-0"></span>
    </div>`;
  }).join('');

  return `
    <div class="no-print relative min-h-dvh w-full sila-bg-grid-dark sila-lock-stage text-slate-100 flex flex-col justify-center px-4 py-5 sm:px-6 lg:px-10 overflow-x-hidden">
      <!-- Cenário fotográfico limpo à esquerda fundido no fundo azul profundo (#030d24) -->
      <div class="no-print pointer-events-none select-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <img
          src="/lock-hero-backdrop.webp"
          alt=""
          referrerpolicy="no-referrer"
          onerror="this.style.opacity='0'"
          class="hidden lg:block w-[74%] max-w-[1120px] h-full object-cover object-left sila-lock-backdrop-img opacity-90"
        />
        <img
          src="/lock-hero-backdrop.webp"
          alt=""
          referrerpolicy="no-referrer"
          onerror="this.style.opacity='0'"
          class="block lg:hidden w-full h-[46%] object-cover object-top opacity-25"
        />
        <div
          class="absolute inset-0 lg:hidden"
          style="background: linear-gradient(180deg, rgba(3,13,36,0.38) 0%, rgba(3,13,36,0.92) 44%, #030d24 62%);"
        ></div>
        <div
          class="hidden lg:block absolute inset-0"
          style="background: linear-gradient(90deg, rgba(3,13,36,0.08) 0%, rgba(3,13,36,0.34) 33%, rgba(3,13,36,0.88) 49%, #030d24 58%);"
        ></div>
        <div
          class="hidden lg:block absolute inset-x-0 top-0 h-28"
          style="background: linear-gradient(180deg, rgba(3,13,36,0.62) 0%, rgba(3,13,36,0) 100%);"
        ></div>
      </div>

      <div class="opacity-30 pointer-events-none">
        ${renderGeometricWatermarkLayer('dark', 'center')}
      </div>
      ${BOTTOM_WAVE_RIBBON}

      <main class="relative z-10 w-full max-w-[1380px] mx-auto grid grid-cols-1 lg:grid-cols-[1fr_minmax(380px,432px)_1fr] items-center gap-6 lg:gap-8">
        <!-- Coluna 1 (Desktop): respiro para enquadrar a cena comercial à esquerda -->
        <div class="hidden lg:block" aria-hidden="true"></div>

        <!-- Coluna 2 (Centro): Marca SilaBilling, empresa, estado e cofre glassmorphism -->
        <div class="w-full max-w-[432px] mx-auto flex flex-col items-center">
          <div class="mb-3">
            ${SILA_BRAND_HERO_LOCKUP}
          </div>

          <!-- Seletor da empresa e indicadores de estado limpos (sem aparência de separador clicável) -->
          <header class="w-full flex flex-col items-center text-center mb-3.5">
            <div class="flex items-center justify-center gap-2 max-w-full">
              ${
                companies.length > 1
                  ? `<div class="inline-flex items-center gap-2 h-9 px-3 rounded-xl bg-[#07183c]/80 backdrop-blur-md border border-blue-300/20 hover:border-blue-300/35 max-w-full transition-colors">
                      ${GLOBE_ICON}
                      <select
                        id="lock-screen-company-select"
                        aria-label="Seleccionar empresa"
                        class="bg-transparent max-w-[270px] sm:max-w-[320px] text-xs sm:text-sm font-semibold text-white focus:outline-none truncate cursor-pointer"
                      >
                        ${companies
                          .map(
                            (c) =>
                              `<option value="${escapeHtml(c.id)}" class="bg-[#071636] text-white" ${c.id === company.id ? 'selected' : ''}>${escapeHtml(
                                c.profile.shortName || c.profile.legalName
                              )} - NIF ${escapeHtml(c.profile.nif)}</option>`
                          )
                          .join('')}
                      </select>
                    </div>`
                  : `<div class="inline-flex items-center gap-2 h-9 px-3.5 rounded-xl bg-[#07183c]/75 backdrop-blur-md border border-blue-300/18 max-w-full">
                      ${GLOBE_ICON}
                      <h1 class="text-xs sm:text-sm font-bold tracking-tight text-white truncate max-w-[205px]">
                        ${escapeHtml(companyName)}
                      </h1>
                      <span class="text-xs font-mono text-slate-300 tabular-nums shrink-0">NIF ${escapeHtml(company.profile.nif)}</span>
                    </div>`
              }
            </div>

            <div class="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-300/90" aria-label="Estado do terminal">
              <span class="${company.profile.agtEnvironment === 'PRODUCAO' ? 'text-sky-300 font-medium' : 'text-slate-300'}">${escapeHtml(agtEnvLabel)}</span>
              <span aria-hidden="true" class="text-slate-500">·</span>
              <span class="inline-flex items-center gap-1.5 ${isOnline ? 'text-emerald-300/95' : 'text-amber-300'}">
                <span class="w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}" aria-hidden="true"></span>
                <span>${escapeHtml(connectivityLabel)}</span>
              </span>
              ${
                isSandboxDev
                  ? `<span aria-hidden="true" class="text-slate-500">·</span>
                     <span class="text-sky-300/90">Sandbox Dev</span>`
                  : ''
              }
              ${
                isPlatformAdmin
                  ? `<span aria-hidden="true" class="text-slate-500">·</span>
                     <button
                       type="button"
                       data-action="open-master-admin"
                       class="inline-flex items-center gap-1 text-slate-200 hover:text-white font-medium transition-colors whitespace-nowrap"
                     >
                       ${ICONS.shield}
                       <span>VITRONIS</span>
                     </button>`
                  : ''
              }
            </div>
          </header>

          <!-- Cartão Central de Precisão (Glassmorphism) -->
          <section class="relative w-full overflow-hidden sila-vault-card rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div class="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-sky-400/75 to-transparent" aria-hidden="true"></div>

            ${
              activeMembers.length === 0
                ? `<div class="p-3 rounded-xl border border-red-900/60 bg-red-950/45 text-sm text-red-200 leading-relaxed">
                    Nenhum operador activo neste terminal. Contacte o Proprietário ou entre com a conta Google autorizada.
                  </div>`
                : `<div class="space-y-1.5">
                    <label for="lock-screen-member-select" class="block text-xs font-semibold tracking-wide text-slate-300">Operador</label>
                    ${memberSelectHtml}
                  </div>`
            }

            ${
              lockReasonMessage
                ? `<div class="px-3.5 py-2 rounded-xl bg-amber-950/45 border border-amber-700/55 text-xs sm:text-sm text-amber-200 leading-relaxed">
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
                    <form data-form="setup-owner-pin-form" class="space-y-3 pt-1 border-t border-blue-300/15">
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
                          class="w-full h-11 px-4 rounded-xl bg-[#04102c] border border-blue-300/25 text-center text-xl font-mono tracking-[0.4em] text-white focus:outline-none focus:border-sky-400"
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
                          class="w-full h-11 px-4 rounded-xl bg-[#04102c] border border-blue-300/25 text-center text-xl font-mono tracking-[0.4em] text-white focus:outline-none focus:border-sky-400"
                        />
                      </div>
                      <button
                        type="submit"
                        ${isSubmitting ? 'disabled' : ''}
                        class="w-full h-12 rounded-xl sila-lock-cta active:scale-[0.985] disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all duration-150"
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
                        <div class="space-y-3 pt-1 border-t border-blue-300/15">
                          <p class="text-sm text-slate-200 leading-relaxed">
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
                            class="w-full h-12 rounded-xl sila-lock-cta active:scale-[0.985] disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all duration-150"
                          >
                            ${ICONS.shieldCheck}
                            <span>${isSubmitting ? 'A confirmar...' : 'Confirmar com Google'}</span>
                          </button>
                          <button
                            type="button"
                            data-action="lock-owner-recovery-cancel"
                            ${isSubmitting ? 'disabled' : ''}
                            class="w-full h-10 rounded-xl border border-blue-300/20 bg-[#04102c]/70 hover:bg-[#091c47] text-sm font-medium text-slate-200 transition-colors"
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
                          <div class="px-3 py-2 rounded-xl bg-emerald-950/40 border border-emerald-700/60 text-xs sm:text-sm text-emerald-200 truncate">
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
                                class="w-full h-11 px-4 rounded-xl bg-[#04102c] border border-blue-300/25 text-center text-xl font-mono tracking-[0.4em] text-white focus:outline-none focus:border-sky-400"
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
                                class="w-full h-11 px-4 rounded-xl bg-[#04102c] border border-blue-300/25 text-center text-xl font-mono tracking-[0.4em] text-white focus:outline-none focus:border-sky-400"
                              />
                            </div>
                            <button
                              type="submit"
                              ${isSubmitting ? 'disabled' : ''}
                              class="w-full h-12 rounded-xl sila-lock-cta active:scale-[0.985] disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all duration-150"
                            >
                              ${ICONS.shieldCheck}
                              <span>${isSubmitting ? 'A redefinir...' : 'Redefinir PIN e Desbloquear'}</span>
                            </button>
                            <button
                              type="button"
                              data-action="lock-owner-recovery-cancel"
                              ${isSubmitting ? 'disabled' : ''}
                              class="w-full h-10 rounded-xl border border-blue-300/20 bg-[#04102c]/70 hover:bg-[#091c47] text-sm font-medium text-slate-200 transition-colors"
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

                      <form data-form="terminal-unlock-form" novalidate class="space-y-3.5 pt-1 border-t border-blue-300/15">
                        <input type="hidden" name="memberId" value="${escapeHtml(selectedMember.id)}" />
                        <div>
                          <div class="flex items-center justify-between gap-2 mb-2">
                            <label for="terminal-unlock-pin-input" class="block text-xs font-semibold tracking-wide text-slate-300">Introduza o seu PIN (4 a 6 dígitos)</label>
                            ${
                              isSandboxDev
                                ? `<span class="text-[11px] font-mono text-sky-300/95 tabular-nums whitespace-nowrap shrink-0">PIN dev: ${escapeHtml(getSandboxTestPinForMember(selectedMember))}</span>`
                                : ''
                            }
                          </div>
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
                            <div class="sila-pin-grid grid grid-cols-6 gap-2 sm:gap-2.5 pointer-events-none select-none rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-sky-400/75 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#051232]">
                              ${pinSlotsHtml}
                            </div>
                          </div>
                        </div>

                        <button
                          type="submit"
                          ${isSubmitting || lockStatus.locked ? 'disabled' : ''}
                          class="w-full h-12 rounded-xl sila-lock-cta-orange active:scale-[0.985] disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all duration-150"
                        >
                          ${ICONS.unlock}
                          <span>${isSubmitting ? 'A verificar...' : 'Desbloquear Terminal'}</span>
                        </button>
                        ${
                          isSelectedOwner
                            ? `<button
                                type="button"
                                data-action="lock-owner-recovery-open"
                                class="w-full pt-0.5 text-center text-xs sm:text-sm font-medium text-slate-300/90 hover:text-sky-300 transition-colors"
                              >Esqueceu o PIN do Proprietário?</button>`
                            : ''
                        }
                      </form>
                    `
            }
          </section>

          <!-- Acção de conta Google centrada discretamente abaixo do cartão -->
          <div class="mt-4 flex items-center justify-center gap-2.5 text-xs sm:text-sm text-slate-300">
            ${
              isSignedIn
                ? `<span class="font-mono text-xs text-slate-200 truncate max-w-[230px]">${escapeHtml(signedInEmail)}</span>
                   <span aria-hidden="true" class="text-slate-500">·</span>
                   <button type="button" data-action="signout-google" class="text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap">Terminar Sessão</button>`
                : `<button
                     type="button"
                     data-action="signin-google"
                     ${!isOnline ? 'disabled' : ''}
                     class="h-10 px-5 rounded-xl border border-blue-300/22 bg-[#07183c]/75 backdrop-blur-md hover:bg-[#0d2457]/90 hover:border-blue-300/40 active:scale-[0.985] disabled:opacity-40 text-xs sm:text-sm font-medium text-slate-100 inline-flex items-center justify-center gap-2.5 transition-all duration-150 whitespace-nowrap shadow-[0_8px_24px_-12px_rgba(2,8,28,0.85)]"
                   >
                     ${GOOGLE_G_MARK}
                     <span>Entrar com Google</span>
                   </button>`
            }
          </div>

          <!-- Manifesto & 3 Pilares em Tablet/Mobile abaixo do foco de desbloqueio -->
          <aside class="lg:hidden w-full mt-7 pt-5 border-t border-blue-300/15">
            ${renderRightManifestoBlock('mobile')}
          </aside>
        </div>

        <!-- Coluna 3 (Desktop): Manifesto SilaBilling & 3 Pilares interactivos -->
        <aside class="hidden lg:flex flex-col justify-center pl-2 xl:pl-8">
          ${renderRightManifestoBlock('desktop')}
        </aside>
      </main>
    </div>
  `;
}
