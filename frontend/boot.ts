import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  computeProgressiveLockout,
  formatRoleLabelPt,
  hashMemberPin,
  isPinCurrentlyLocked,
  resolveMemberBaseRole,
  resolveMemberStatus,
  validatePinFormat,
  verifyMemberPinHash,
  verifyOwnerPinRecoveryEligibility,
} from '../src/core/rbac';
import { isDevSandboxCompany } from '../src/core/devSandbox';
import {
  canCompanySyncCloudData,
  isPlatformAdminEmail,
  type CompanyMember,
  type SecurityAuditAction,
  type SecurityAuditEntry,
} from '../src/core/types';
import {
  auth,
  consumeGoogleRedirectResult,
  formatFirebaseAuthErrorPt,
  isUnauthorizedDomainError,
  reauthenticateWithGoogle,
  signOutFirebase,
} from '../src/services/firebaseAuthBoot';
import {
  bootstrapLocalStore,
  localDb,
  type CompanyWorkspaceBundle,
  type WorkspaceViewerIdentity,
} from '../src/services/localStore';
import {
  initAutonomousPwaUpdater,
  warmOfflineOperationChunks,
} from './services/pwaAutoUpdater';
import { pwaInstallManager } from './services/pwaInstallManager';
import {
  clearTerminalSessionUnlock,
  readTerminalSessionUnlock,
  saveTerminalSessionUnlock,
} from './services/terminalSessionCache';
import { renderSilaGeometricMark } from './ui/brandIdentity';
import { ICONS } from './ui/icons';
import { renderTenantOnboardingView } from './ui/tenantOnboardingView';
import {
  renderTerminalLockScreen,
  resolveDefaultLockMember,
  syncLockPillarContextDom,
  syncLockPinSlotsDom,
  type LockPillarKey,
  type OwnerPinRecoveryStep,
} from './ui/terminalLockScreen';
import type {
  DeferredBootAction,
  PreloadedAppBootState,
  SilaBillingApp,
} from './app';

export class SilaBootController {
  private readonly root: HTMLElement;
  private bundle: CompanyWorkspaceBundle | null = null;
  private user: User | null = null;
  private isOnline: boolean =
    typeof navigator !== 'undefined' ? navigator.onLine : true;
  private isBooting = true;
  private bootError: string | null = null;

  // Estado do ecrã de bloqueio pré-login
  private lockSelectedMemberId: string | null = null;
  private lockPinInput = '';
  private lockPinConfirmInput = '';
  private lockErrorMessage: string | null = null;
  private lockReasonMessage: string | null = null;
  private isUnlockingTerminal = false;
  private lockOwnerRecoveryStep: OwnerPinRecoveryStep = 'NONE';
  private lockOwnerRecoveryVerifiedAtMs = 0;
  private lockOwnerRecoveryVerifiedCompanyId: string | null = null;
  private lockPinErrorShake = false;
  private pinnedLockPillar: LockPillarKey | null = null;

  // Handoff para a app operacional completa
  private fullApp: SilaBillingApp | null = null;
  private handoffPromise: Promise<SilaBillingApp> | null = null;
  private activeUnlockPromise: Promise<void> | null = null;
  private pendingUnlockedMemberId: string | null = null;
  private pendingUnlockedOwnerCloudMember: CompanyMember | null = null;
  private pendingSwitchCompanyId: string | null = null;
  private pendingDeferredAction: DeferredBootAction | null = null;
  private pendingAuditEventsForCloud: SecurityAuditEntry[] = [];
  private destroyed = false;
  private authUnsubscribe: (() => void) | null = null;

  private snapUnlockPinCaretToEnd(inputEl?: HTMLInputElement | null): void {
    const el =
      inputEl ||
      (document.getElementById('terminal-unlock-pin-input') as HTMLInputElement | null);
    if (!el) return;
    const len = el.value.length;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // Ignore selection errors on unsupported browsers
    }
  }

  private readonly onClickBound = (e: MouseEvent) => {
    const rawEl = e.target as HTMLElement | null;
    if (rawEl?.id === 'terminal-unlock-pin-input') {
      this.snapUnlockPinCaretToEnd(rawEl as HTMLInputElement);
    }
    void this.handleClick(e);
  };
  private readonly onFocusInBound = (e: FocusEvent) => {
    const rawEl = e.target as HTMLElement | null;
    if (rawEl?.id === 'terminal-unlock-pin-input') {
      this.snapUnlockPinCaretToEnd(rawEl as HTMLInputElement);
    }
  };
  private readonly onMouseOverBound = (e: MouseEvent) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      '[data-action="select-lock-pillar"]'
    );
    if (target) {
      const key = target.dataset.value as LockPillarKey | undefined;
      if (key === 'empresas' || key === 'negocios' || key === 'informais') {
        syncLockPillarContextDom(key);
      }
    }
  };
  private readonly onMouseOutBound = (e: MouseEvent) => {
    const fromBtn = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      '[data-action="select-lock-pillar"]'
    );
    if (!fromBtn) return;
    const related = e.relatedTarget as HTMLElement | null;
    if (related && related.closest('[data-action="select-lock-pillar"]')) return;
    syncLockPillarContextDom(this.pinnedLockPillar);
  };
  private readonly onInputBound = (e: Event) => {
    this.handleInput(e);
  };
  private readonly onChangeBound = (e: Event) => {
    void this.handleChange(e);
  };
  private readonly onSubmitBound = (e: Event) => {
    void this.handleSubmit(e);
  };
  private readonly onKeyDownBound = (e: KeyboardEvent) => {
    this.handleKeyDown(e);
  };
  private readonly onOnlineBound = () => {
    this.isOnline = true;
    if (!this.destroyed && !this.isBooting) {
      this.render();
      if (this.bundle && !this.bundle.requiresCompanyOnboarding && this.bundle.activeCompany.id) {
        warmOfflineOperationChunks();
      }
    }
  };
  private readonly onOfflineBound = () => {
    this.isOnline = false;
    if (!this.destroyed && !this.isBooting) {
      this.render();
    }
  };

  constructor(root: HTMLElement) {
    this.root = root;
  }

  private getViewerIdentity(): WorkspaceViewerIdentity | null {
    if (!this.user) return null;
    return {
      uid: this.user.uid,
      email: this.user.email,
      supportCompanyId: null,
    };
  }

  public async mount(): Promise<void> {
    // Carrega o CSS principal de forma não bloqueante em paralelo com IndexedDB + Auth
    const cssReady = import('./styles').catch(() => null);

    try {
      pwaInstallManager.init();
    } catch {
      // Ignora em ambientes sem APIs DOM de instalação
    }

    try {
      initAutonomousPwaUpdater({
        canSafelyReload: () => (this.fullApp ? !this.fullApp.isBusyWithCriticalTask() : true),
        beforeReload: () => (this.fullApp ? this.fullApp.flushDraftNow() : Promise.resolve()),
      });
    } catch {
      // Em navegadores legados sem suporte completo a Service Worker, mantém faturação local operacional
    }

    this.root.addEventListener('click', this.onClickBound);
    this.root.addEventListener('focusin', this.onFocusInBound);
    this.root.addEventListener('mouseover', this.onMouseOverBound);
    this.root.addEventListener('mouseout', this.onMouseOutBound);
    this.root.addEventListener('input', this.onInputBound);
    this.root.addEventListener('change', this.onChangeBound);
    this.root.addEventListener('submit', this.onSubmitBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('online', this.onOnlineBound);
    window.addEventListener('offline', this.onOfflineBound);

    try {
      await consumeGoogleRedirectResult().catch(() => null);
      if (typeof auth.authStateReady === 'function') {
        await Promise.race([
          auth.authStateReady(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
        ]);
      }
      this.user = auth.currentUser;
    } catch {
      // Prossegue normalmente em modo local caso Auth esteja indisponível
    }

    try {
      const [data] = await Promise.all([
        bootstrapLocalStore(undefined, this.getViewerIdentity()),
        cssReady,
      ]);
      this.bundle = data;
      this.bootError = null;
      if (import.meta.env.DEV && data && isDevSandboxCompany(data.activeCompany)) {
        void import('./dev/devSandboxPhotos')
          .then((m) => m.seedDevSandboxProductPhotos())
          .catch(() => null);
      }
    } catch (err) {
      await cssReady;
      this.bootError =
        err instanceof Error
          ? err.message
          : 'Não foi possível inicializar o armazenamento local deste terminal.';
    } finally {
      this.isBooting = false;
    }

    if (this.destroyed) return;

    this.root.setAttribute('data-sila-mounted', '1');

    // Se já existe sessão desbloqueada activa neste separador/PWA dentro do prazo de inactividade,
    // restaura a sessão instantaneamente sem exigir reintrodução do PIN.
    const restoredSessionMemberId =
      this.bundle && !this.bundle.requiresCompanyOnboarding && this.bundle.activeCompany.id
        ? readTerminalSessionUnlock(
            this.bundle.activeCompany.id,
            this.bundle.settings.inactivityLockMinutes
          )
        : null;
    const restoredSessionMember =
      restoredSessionMemberId && this.bundle
        ? this.bundle.members.find(
            (m) => m.id === restoredSessionMemberId && resolveMemberStatus(m) === 'active'
          ) || null
        : null;

    if (restoredSessionMember) {
      void this.handoffToFullApp({
        unlockedMemberId: restoredSessionMember.id,
        runInitialCloudAuthSync: Boolean(this.user && this.isOnline),
      });
      return;
    }

    this.render();

    // Nível 2 PWA: Se já existe empresa local neste terminal e há rede, aquece POS/A4 offline em idle
    if (
      this.bundle &&
      !this.bundle.requiresCompanyOnboarding &&
      this.bundle.activeCompany.id &&
      this.isOnline
    ) {
      warmOfflineOperationChunks();
    }

    // Se já houver sessão Google autenticada no arranque (ou se entrar mais tarde), entrega à app completa
    // para reivindicar convites, sincronizar empresas Cloud e activar Firestore sob demanda.
    let lastAuthKey = this.user ? `${this.user.uid}|${this.user.email || ''}` : '';
    if (this.user && this.isOnline) {
      void this.handoffToFullApp({ runInitialCloudAuthSync: true });
      return;
    }

    // Pré-carrega ./app em segundo plano para que a entrada após o PIN seja imediata mesmo offline.
    void import('./app').catch(() => null);

    this.authUnsubscribe = onAuthStateChanged(auth, async (u) => {
      if (this.destroyed) return;
      const nextAuthKey = u ? `${u.uid}|${u.email || ''}` : '';
      const authChanged = nextAuthKey !== lastAuthKey;
      lastAuthKey = nextAuthKey;
      this.user = u;

      if (!u) {
        if (authChanged) {
          clearTerminalSessionUnlock();
          this.lockPinInput = '';
          this.lockPinConfirmInput = '';
          this.lockErrorMessage = null;
          this.lockOwnerRecoveryStep = 'NONE';
          this.lockOwnerRecoveryVerifiedAtMs = 0;
          this.lockOwnerRecoveryVerifiedCompanyId = null;
          this.lockReasonMessage = 'Sessão terminada — introduza o seu PIN de operador.';
          try {
            this.bundle = await bootstrapLocalStore(undefined, null);
          } catch {
            // Mantém estado actual
          }
          this.render();
        }
        return;
      }

      if (authChanged) {
        await this.handoffToFullApp({ runInitialCloudAuthSync: true });
      }
    });
  }

  private destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.authUnsubscribe) {
      this.authUnsubscribe();
      this.authUnsubscribe = null;
    }
    this.root.removeEventListener('click', this.onClickBound);
    this.root.removeEventListener('focusin', this.onFocusInBound);
    this.root.removeEventListener('mouseover', this.onMouseOverBound);
    this.root.removeEventListener('mouseout', this.onMouseOutBound);
    this.root.removeEventListener('input', this.onInputBound);
    this.root.removeEventListener('change', this.onChangeBound);
    this.root.removeEventListener('submit', this.onSubmitBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('online', this.onOnlineBound);
    window.removeEventListener('offline', this.onOfflineBound);
  }

  private async handoffToFullApp(options: {
    unlockedMemberId?: string;
    unlockedOwnerCloudMember?: CompanyMember | null;
    deferredAction?: DeferredBootAction;
    switchCompanyId?: string;
    runInitialCloudAuthSync?: boolean;
  }): Promise<SilaBillingApp> {
    if (options.unlockedMemberId) {
      this.pendingUnlockedMemberId = options.unlockedMemberId;
    }
    if (options.unlockedOwnerCloudMember) {
      this.pendingUnlockedOwnerCloudMember = options.unlockedOwnerCloudMember;
    }
    if (options.switchCompanyId) {
      this.pendingSwitchCompanyId = options.switchCompanyId;
    }
    if (options.deferredAction) {
      this.pendingDeferredAction = options.deferredAction;
    }

    if (this.handoffPromise) {
      return this.handoffPromise.then((app) => {
        if (options.unlockedMemberId) {
          app.applyBootUnlockIfLocked(options.unlockedMemberId);
        }
        return app;
      });
    }

    this.handoffPromise = (async () => {
      // Mantém o controlador boot activo e interactivo enquanto ./app descarrega e compila.
      await import('./styles').catch(() => null);
      const { SilaBillingApp: FullAppClass } = await import('./app');

      // Se houver verificação de PIN em curso no exacto momento em que ./app termina de carregar,
      // aguarda a sua conclusão antes de transferir o estado para o controlador principal.
      if (this.activeUnlockPromise) {
        await this.activeUnlockPromise.catch(() => null);
      }

      const wasPinFocused =
        typeof document !== 'undefined' &&
        document.activeElement?.id === 'terminal-unlock-pin-input';
      const preservedPinInput = this.lockPinInput;
      const preservedPinConfirmInput = this.lockPinConfirmInput;
      const preservedSelectedMemberId = this.lockSelectedMemberId;
      const preservedErrorMessage = this.lockErrorMessage;
      const preservedReasonMessage = this.lockReasonMessage;
      const finalUnlockedMemberId =
        this.pendingUnlockedMemberId || options.unlockedMemberId || null;
      const finalUnlockedOwnerCloudMember =
        this.pendingUnlockedOwnerCloudMember || options.unlockedOwnerCloudMember || null;
      const finalSwitchCompanyId = this.pendingSwitchCompanyId || options.switchCompanyId;
      const finalDeferredAction = this.pendingDeferredAction || options.deferredAction;

      this.destroy();
      const app = new FullAppClass(this.root);
      this.fullApp = app;

      const preloaded: PreloadedAppBootState = {
        user: this.user,
        bundle: this.bundle,
        unlockedMemberId: finalUnlockedMemberId,
        pendingCloudAudits: [...this.pendingAuditEventsForCloud],
        unlockedOwnerCloudMember: finalUnlockedOwnerCloudMember,
        runInitialCloudAuthSync: Boolean(options.runInitialCloudAuthSync),
        lockSelectedMemberId: preservedSelectedMemberId,
        lockPinInput: preservedPinInput,
        lockPinConfirmInput: preservedPinConfirmInput,
        lockErrorMessage: preservedErrorMessage,
        lockReasonMessage: preservedReasonMessage,
        preserveLockPinFocus: wasPinFocused,
      };
      this.pendingAuditEventsForCloud = [];

      await app.mount(preloaded);

      if (finalSwitchCompanyId) {
        await app.triggerDeferredAction({
          action: 'lock-screen-company-select',
          value: finalSwitchCompanyId,
        });
      } else if (finalDeferredAction) {
        await app.triggerDeferredAction(finalDeferredAction);
      }

      return app;
    })();

    return this.handoffPromise;
  }

  private async appendLocalAuditEntry(params: {
    action: SecurityAuditAction;
    targetType: SecurityAuditEntry['targetType'];
    targetId?: string;
    summary: string;
    outcome: 'allowed' | 'denied';
    actorOverride?: CompanyMember | null;
  }): Promise<void> {
    if (!this.bundle || !this.bundle.activeCompany.id) return;
    const actor = params.actorOverride ?? null;
    const actorRole = actor ? resolveMemberBaseRole(actor) : 'system';
    const entry: SecurityAuditEntry = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      companyId: this.bundle.activeCompany.id,
      ...(this.bundle.settings.defaultEstablishmentId
        ? { establishmentId: this.bundle.settings.defaultEstablishmentId }
        : {}),
      actorUid: actor?.uid || this.user?.uid || 'local_terminal',
      ...(actor?.email || this.user?.email
        ? { actorEmail: (actor?.email || this.user?.email || '').toLowerCase() }
        : {}),
      actorName:
        actor?.displayName ||
        this.user?.displayName ||
        this.bundle.settings.defaultOperator ||
        'Terminal',
      actorRole,
      action: params.action,
      targetType: params.targetType,
      ...(params.targetId ? { targetId: params.targetId } : {}),
      summary: params.summary.slice(0, 500),
      outcome: params.outcome,
      createdAtIso: new Date().toISOString(),
      synced: false,
    };

    try {
      await localDb.appendSecurityAudit(entry);
      this.bundle = {
        ...this.bundle,
        securityAuditLogs: [entry, ...this.bundle.securityAuditLogs].slice(0, 500),
      };
    } catch {
      // Mantém execução sem bloquear UI
    }

    if (
      this.user &&
      this.isOnline &&
      canCompanySyncCloudData(this.bundle.activeCompany)
    ) {
      this.pendingAuditEventsForCloud.push(entry);
    }
  }

  private render(): void {
    if (this.destroyed || this.isBooting) return;

    if (!this.bundle) {
      this.root.innerHTML = `
        <div class="min-h-dvh bg-slate-50 flex items-center justify-center p-4">
          <div class="max-w-md w-full bg-white border border-red-200 rounded-xl p-6 space-y-3 shadow-sm">
            <h1 class="text-base font-bold text-slate-900">SILA-Billing · Falha de Inicialização</h1>
            <p class="text-sm text-red-700">${this.bootError || 'Erro ao abrir a base local do navegador.'}</p>
            <button type="button" onclick="window.location.reload()" class="h-10 px-4 rounded-lg bg-slate-900 text-white text-sm font-semibold">Recarregar terminal</button>
          </div>
        </div>
      `;
      return;
    }

    const { activeCompany, companies, members, roles, requiresCompanyOnboarding } =
      this.bundle;

    if (requiresCompanyOnboarding || !activeCompany.id) {
      const onboardingHtml = renderTenantOnboardingView({
        userEmail: this.user?.email || '',
        isSignedIn: Boolean(this.user),
        isOnline: this.isOnline,
        isSyncing: false,
        syncMessage: null,
      });

      this.root.innerHTML = `
        <div class="no-print flex md:hidden min-h-dvh w-full flex-col overflow-x-hidden sila-bg-grid-light text-slate-900">
          <header class="min-h-12 py-1.5 px-3 safe-area-top sila-shell-bar text-white border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <div class="flex items-center gap-2 min-w-0">
              ${renderSilaGeometricMark('w-4 h-4 text-blue-400')}
              <span class="text-sm font-bold tracking-tight whitespace-nowrap">SILA-Billing</span>
              <button
                type="button"
                data-action="open-master-admin"
                aria-label="Administração SILA-Billing"
                class="h-2.5 w-2.5 rounded-sm bg-emerald-600 hover:bg-emerald-500 transition-colors shrink-0"
              ></button>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              ${
                this.user
                  ? `<button
                      type="button"
                      data-action="sync-now"
                      ${!this.isOnline ? 'disabled' : ''}
                      class="h-8 px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      ${ICONS.refresh}
                      <span>Sincronizar</span>
                    </button>`
                  : `<button
                      type="button"
                      data-action="signin-google"
                      ${!this.isOnline ? 'disabled' : ''}
                      class="h-8 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap"
                    >Entrar Google</button>`
              }
            </div>
          </header>
          <div class="flex-1">${onboardingHtml}</div>
        </div>
        <div class="no-print hidden md:flex h-dvh w-screen overflow-hidden flex-col sila-bg-grid-light text-slate-900">
          <header class="h-12 px-4 sila-shell-bar text-white border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
            <div class="flex items-center gap-2">
              ${renderSilaGeometricMark('w-4 h-4 text-blue-400')}
              <span class="text-sm font-bold tracking-tight">SILA-Billing</span>
              <button
                type="button"
                data-action="open-master-admin"
                aria-label="Administração SILA-Billing"
                class="h-2.5 w-2.5 rounded-sm bg-emerald-600 hover:bg-emerald-500 transition-colors"
              ></button>
            </div>
            <div class="flex items-center gap-2">
              ${
                this.user
                  ? `<button
                      type="button"
                      data-action="sync-now"
                      ${!this.isOnline ? 'disabled' : ''}
                      class="h-8 px-3 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 disabled:opacity-40 flex items-center gap-1.5"
                    >
                      ${ICONS.refresh}
                      <span>Sincronizar</span>
                    </button>`
                  : `<button
                      type="button"
                      data-action="signin-google"
                      ${!this.isOnline ? 'disabled' : ''}
                      class="h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-40"
                    >Entrar com Google</button>`
              }
            </div>
          </header>
          <main class="flex-1 overflow-y-auto">${onboardingHtml}</main>
        </div>
      `;
      return;
    }

    const selectedLockMember = resolveDefaultLockMember(
      members,
      this.lockSelectedMemberId
    );

    const wasPinFocused =
      typeof document !== 'undefined' &&
      document.activeElement?.id === 'terminal-unlock-pin-input';

    this.root.innerHTML = renderTerminalLockScreen({
      company: activeCompany,
      companies,
      members,
      roles,
      selectedMemberId: selectedLockMember?.id || '',
      pinInput: this.lockPinInput,
      newPinConfirmInput: this.lockPinConfirmInput,
      isSubmitting: this.isUnlockingTerminal,
      errorMessage: this.lockErrorMessage,
      lockReasonMessage: this.lockReasonMessage,
      isOnline: this.isOnline,
      isSignedIn: Boolean(this.user),
      signedInEmail: this.user?.email || '',
      isPlatformAdmin: Boolean(this.user && isPlatformAdminEmail(this.user.email)),
      ownerRecoveryStep: this.lockOwnerRecoveryStep,
      pinErrorShake: this.lockPinErrorShake,
    });
    this.lockPinErrorShake = false;

    if (wasPinFocused) {
      const nextPinInput = document.getElementById(
        'terminal-unlock-pin-input'
      ) as HTMLInputElement | null;
      if (nextPinInput && !nextPinInput.disabled) {
        nextPinInput.focus();
        this.snapUnlockPinCaretToEnd(nextPinInput);
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.destroyed || this.isBooting || !this.bundle || this.isUnlockingTerminal) return;
    if (this.bundle.requiresCompanyOnboarding || !this.bundle.activeCompany.id) return;

    const isDesktopFinePointer =
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(pointer: fine)').matches;
    if (!isDesktopFinePointer) return;

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const pinInput = document.getElementById(
      'terminal-unlock-pin-input'
    ) as HTMLInputElement | null;
    if (!pinInput || pinInput.disabled) return;

    const rawTarget = (e.target as HTMLElement | null) || (document.activeElement as HTMLElement | null);
    const tag = rawTarget?.tagName || '';
    const isUnlockPinInput = rawTarget?.id === 'terminal-unlock-pin-input';

    if (
      (e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight') &&
      this.lockOwnerRecoveryStep === 'NONE' &&
      (!tag ||
        (tag !== 'SELECT' &&
          tag !== 'TEXTAREA' &&
          !rawTarget?.isContentEditable &&
          (tag !== 'INPUT' || (isUnlockPinInput && this.lockPinInput.length === 0))))
    ) {
      const activeMembers = this.bundle.members.filter(
        (m) => resolveMemberStatus(m) === 'active'
      );
      if (activeMembers.length > 1) {
        e.preventDefault();
        const currentIdx = Math.max(
          0,
          activeMembers.findIndex((m) => m.id === this.lockSelectedMemberId)
        );
        const delta = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
        const nextIdx = (currentIdx + delta + activeMembers.length) % activeMembers.length;
        const nextMember = activeMembers[nextIdx];
        if (nextMember) {
          this.lockSelectedMemberId = nextMember.id;
          this.lockPinInput = '';
          this.lockPinConfirmInput = '';
          this.lockErrorMessage = null;
          this.lockPinErrorShake = false;
          this.render();
          (
            document.getElementById('terminal-unlock-pin-input') as HTMLInputElement | null
          )?.focus();
        }
        return;
      }
    }

    if (
      isUnlockPinInput &&
      this.lockPinInput.length > 0 &&
      (e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'Home')
    ) {
      e.preventDefault();
      this.snapUnlockPinCaretToEnd(pinInput);
      return;
    }

    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      Boolean(rawTarget?.isContentEditable)
    ) {
      return;
    }

    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      pinInput.focus();
      if (this.lockPinInput.length < 6) {
        this.lockPinInput += e.key;
        pinInput.value = this.lockPinInput;
        syncLockPinSlotsDom(this.lockPinInput);
      }
      this.snapUnlockPinCaretToEnd(pinInput);
      return;
    }

    if (e.key === 'Backspace') {
      e.preventDefault();
      pinInput.focus();
      if (this.lockPinInput.length > 0) {
        this.lockPinInput = this.lockPinInput.slice(0, -1);
        pinInput.value = this.lockPinInput;
        syncLockPinSlotsDom(this.lockPinInput);
      }
      this.snapUnlockPinCaretToEnd(pinInput);
      return;
    }

    if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A') {
      e.preventDefault();
      pinInput.form?.requestSubmit();
    }
  }

  private async handleClick(e: MouseEvent): Promise<void> {
    if (this.destroyed || !this.bundle) return;
    const rawEl = e.target as HTMLElement;
    const target = rawEl.closest<HTMLElement>('[data-action]');
    if (!target) return;

    const action = target.dataset.action || '';
    const id = target.dataset.id || '';
    const value = target.dataset.value || '';

    switch (action) {
      case 'select-lock-pillar': {
        if (value === 'empresas' || value === 'negocios' || value === 'informais') {
          this.pinnedLockPillar = this.pinnedLockPillar === value ? null : value;
          syncLockPillarContextDom(this.pinnedLockPillar);
        }
        break;
      }
      case 'select-lock-member': {
        if (!id) break;
        this.lockSelectedMemberId = id;
        this.lockPinInput = '';
        this.lockPinConfirmInput = '';
        this.lockErrorMessage = null;
        this.lockPinErrorShake = false;
        this.lockOwnerRecoveryStep = 'NONE';
        this.lockOwnerRecoveryVerifiedAtMs = 0;
        this.lockOwnerRecoveryVerifiedCompanyId = null;
        this.render();
        (
          document.getElementById('terminal-unlock-pin-input') as HTMLInputElement | null
        )?.focus();
        break;
      }
      case 'lock-owner-recovery-open': {
        const ownerMember = this.bundle.members.find(
          (m) =>
            resolveMemberStatus(m) === 'active' &&
            resolveMemberBaseRole(m) === 'owner' &&
            Boolean(m.pinHash)
        );
        if (!ownerMember) {
          this.lockErrorMessage =
            'Nenhum perfil de Proprietário com PIN activo encontrado.';
          this.render();
          break;
        }
        this.lockSelectedMemberId = ownerMember.id;
        this.lockOwnerRecoveryStep = 'VERIFY_GOOGLE';
        this.lockOwnerRecoveryVerifiedAtMs = 0;
        this.lockOwnerRecoveryVerifiedCompanyId = null;
        this.lockPinInput = '';
        this.lockPinConfirmInput = '';
        this.lockErrorMessage = null;
        this.render();
        break;
      }
      case 'lock-owner-recovery-cancel': {
        this.lockOwnerRecoveryStep = 'NONE';
        this.lockOwnerRecoveryVerifiedAtMs = 0;
        this.lockOwnerRecoveryVerifiedCompanyId = null;
        this.lockPinInput = '';
        this.lockPinConfirmInput = '';
        this.lockErrorMessage = null;
        this.render();
        break;
      }
      case 'lock-owner-recovery-verify-google': {
        if (!this.isOnline) {
          this.lockErrorMessage =
            'Terminal offline. Ligue à internet para confirmar a conta Google do Proprietário.';
          this.render();
          break;
        }
        if (this.isUnlockingTerminal) break;
        this.isUnlockingTerminal = true;
        this.lockErrorMessage = null;
        this.render();
        try {
          await reauthenticateWithGoogle();
          const verifiedUser = auth.currentUser || this.user;
          if (verifiedUser) {
            this.user = verifiedUser;
          }
          const ownerMember =
            this.bundle.members.find(
              (m) =>
                m.id === this.lockSelectedMemberId &&
                resolveMemberStatus(m) === 'active' &&
                resolveMemberBaseRole(m) === 'owner'
            ) ||
            this.bundle.members.find(
              (m) =>
                resolveMemberStatus(m) === 'active' &&
                resolveMemberBaseRole(m) === 'owner'
            ) ||
            null;
          const eligibility = verifyOwnerPinRecoveryEligibility({
            company: this.bundle.activeCompany,
            targetMember: ownerMember,
            googleUser: verifiedUser,
          });
          if (!eligibility.canRecover) {
            this.lockOwnerRecoveryVerifiedAtMs = 0;
            this.lockOwnerRecoveryVerifiedCompanyId = null;
            this.lockOwnerRecoveryStep = 'VERIFY_GOOGLE';
            this.lockErrorMessage = eligibility.message;
            void this.appendLocalAuditEntry({
              action: 'ACCESS_DENIED',
              targetType: 'member',
              targetId: ownerMember?.id,
              summary: `Recuperação de PIN do Proprietário recusada (${eligibility.errorCode}).`,
              outcome: 'denied',
              actorOverride: ownerMember,
            });
          } else {
            this.lockSelectedMemberId = ownerMember!.id;
            this.lockOwnerRecoveryVerifiedAtMs = Date.now();
            this.lockOwnerRecoveryVerifiedCompanyId = this.bundle.activeCompany.id;
            this.lockOwnerRecoveryStep = 'SET_NEW_PIN';
            this.lockPinInput = '';
            this.lockPinConfirmInput = '';
            this.lockErrorMessage = null;
          }
        } catch (err) {
          let autoAuthorized = false;
          if (isUnauthorizedDomainError(err)) {
            try {
              const { requestEnsureAuthDomains } = await import('./services/backendApi');
              const healRes = await requestEnsureAuthDomains();
              autoAuthorized =
                healRes.ok && (healRes.added.length > 0 || healRes.alreadyPresent);
            } catch {
              autoAuthorized = false;
            }
          }
          this.lockErrorMessage = formatFirebaseAuthErrorPt(err, autoAuthorized);
          this.lockOwnerRecoveryStep = 'VERIFY_GOOGLE';
        } finally {
          this.isUnlockingTerminal = false;
          this.render();
        }
        break;
      }
      case 'signout-google': {
        await signOutFirebase().catch(() => null);
        this.user = null;
        this.lockReasonMessage = 'Sessão terminada.';
        try {
          this.bundle = await bootstrapLocalStore(undefined, null);
        } catch {
          // Mantém bundle local
        }
        this.render();
        break;
      }
      case 'open-quick-onboarding-wizard':
      case 'open-new-company-modal':
      case 'sync-now':
      case 'signin-google':
      case 'open-master-admin':
      case 'open-privacy-policy': {
        await this.handoffToFullApp({
          deferredAction: { action, id, value },
        });
        break;
      }
      default:
        break;
    }
  }

  private handleInput(e: Event): void {
    if (this.destroyed) return;
    const el = e.target as HTMLInputElement | null;
    if (!el) return;

    if (
      el.id === 'lock-setup-pin' ||
      el.id === 'lock-recover-pin' ||
      el.id === 'terminal-unlock-pin-input'
    ) {
      this.lockPinInput = el.value.replace(/\D/g, '').slice(0, 6);
      el.value = this.lockPinInput;
      if (el.id === 'terminal-unlock-pin-input') {
        syncLockPinSlotsDom(this.lockPinInput);
        this.snapUnlockPinCaretToEnd(el);
      }
      return;
    }

    if (
      el.id === 'lock-setup-pin-confirm' ||
      el.id === 'lock-recover-pin-confirm'
    ) {
      this.lockPinConfirmInput = el.value.replace(/\D/g, '').slice(0, 6);
      el.value = this.lockPinConfirmInput;
    }
  }

  private async handleChange(e: Event): Promise<void> {
    if (this.destroyed || !this.bundle) return;
    const el = e.target as HTMLSelectElement | null;
    if (!el) return;

    if (el.id === 'lock-screen-company-select' && el.value) {
      await this.handoffToFullApp({ switchCompanyId: el.value });
      return;
    }

    if (el.id === 'lock-screen-member-select' && el.value) {
      this.lockSelectedMemberId = el.value;
      this.lockPinInput = '';
      this.lockPinConfirmInput = '';
      this.lockErrorMessage = null;
      this.lockOwnerRecoveryStep = 'NONE';
      this.lockOwnerRecoveryVerifiedAtMs = 0;
      this.lockOwnerRecoveryVerifiedCompanyId = null;
      this.render();
    }
  }

  private async handleSubmit(e: Event): Promise<void> {
    if (this.destroyed || !this.bundle) return;
    const form = e.target as HTMLFormElement | null;
    if (!form) return;

    const formName = form.dataset.form || '';
    if (
      formName !== 'setup-owner-pin-form' &&
      formName !== 'recover-owner-pin-form' &&
      formName !== 'terminal-unlock-form'
    ) {
      return;
    }

    e.preventDefault();
    const fd = new FormData(form);

    if (formName === 'setup-owner-pin-form') {
      if (this.isUnlockingTerminal) return;
      const memberId = String(fd.get('memberId') || this.lockSelectedMemberId || '').trim();
      const pin = String(fd.get('pin') || this.lockPinInput || '').trim();
      const pinConfirm = String(
        fd.get('pinConfirm') || this.lockPinConfirmInput || ''
      ).trim();

      const targetOwner = this.bundle.members.find(
        (m) =>
          m.id === memberId &&
          resolveMemberStatus(m) === 'active' &&
          resolveMemberBaseRole(m) === 'owner'
      );
      if (!targetOwner || targetOwner.pinHash) {
        this.lockErrorMessage =
          'O PIN inicial do Proprietário já foi configurado.';
        this.render();
        return;
      }

      const pinCheck = validatePinFormat(pin);
      if (!pinCheck.valid) {
        this.lockErrorMessage =
          pinCheck.error || 'O PIN deve ter entre 4 e 6 dígitos numéricos.';
        this.render();
        return;
      }
      if (pin !== pinConfirm) {
        this.lockErrorMessage = 'Os dois PINs introduzidos não coincidem.';
        this.render();
        return;
      }

      this.isUnlockingTerminal = true;
      this.lockErrorMessage = null;
      this.render();
      try {
        const pinHash = await hashMemberPin(pin);
        const nowIso = new Date().toISOString();
        const updatedOwner: CompanyMember = {
          ...targetOwner,
          pinHash,
          pinUpdatedAtIso: nowIso,
          pinFailedAttempts: 0,
          pinLockedUntilIso: undefined,
          updatedAtIso: nowIso,
        };
        await localDb.saveMember(updatedOwner);
        this.bundle = {
          ...this.bundle,
          members: this.bundle.members.map((m) =>
            m.id === updatedOwner.id ? updatedOwner : m
          ),
        };
        this.lockPinInput = '';
        this.lockPinConfirmInput = '';
        this.lockReasonMessage = null;

        if (this.bundle.activeCompany.id) {
          saveTerminalSessionUnlock(this.bundle.activeCompany.id, updatedOwner.id);
        }

        void this.appendLocalAuditEntry({
          action: 'PIN_SETUP',
          targetType: 'member',
          targetId: updatedOwner.id,
          summary: `PIN inicial do Proprietário (${updatedOwner.displayName}) configurado com PBKDF2-SHA256.`,
          outcome: 'allowed',
          actorOverride: updatedOwner,
        });
        void this.appendLocalAuditEntry({
          action: 'PIN_UNLOCK_OK',
          targetType: 'terminal',
          targetId: updatedOwner.id,
          summary: `Terminal desbloqueado por ${updatedOwner.displayName} (Proprietário).`,
          outcome: 'allowed',
          actorOverride: updatedOwner,
        });

        await this.handoffToFullApp({
          unlockedMemberId: updatedOwner.id,
          unlockedOwnerCloudMember: updatedOwner,
        });
      } catch (err) {
        this.lockErrorMessage =
          err instanceof Error
            ? err.message
            : 'Não foi possível guardar o PIN inicial.';
        this.isUnlockingTerminal = false;
        this.render();
      }
      return;
    }

    if (formName === 'recover-owner-pin-form') {
      if (this.isUnlockingTerminal) return;
      const memberId = String(fd.get('memberId') || this.lockSelectedMemberId || '').trim();
      const pin = String(fd.get('pin') || this.lockPinInput || '').trim();
      const pinConfirm = String(
        fd.get('pinConfirm') || this.lockPinConfirmInput || ''
      ).trim();

      const targetOwner = this.bundle.members.find(
        (m) =>
          m.id === memberId &&
          resolveMemberStatus(m) === 'active' &&
          resolveMemberBaseRole(m) === 'owner'
      );
      const isFreshVerification =
        this.lockOwnerRecoveryVerifiedCompanyId === this.bundle.activeCompany.id &&
        Date.now() - this.lockOwnerRecoveryVerifiedAtMs < 5 * 60 * 1000;
      const eligibility = verifyOwnerPinRecoveryEligibility({
        company: this.bundle.activeCompany,
        targetMember: targetOwner,
        googleUser: auth.currentUser || this.user,
      });

      if (!targetOwner || !isFreshVerification || !eligibility.canRecover) {
        this.lockOwnerRecoveryStep = 'VERIFY_GOOGLE';
        this.lockOwnerRecoveryVerifiedAtMs = 0;
        this.lockOwnerRecoveryVerifiedCompanyId = null;
        this.lockErrorMessage = !eligibility.canRecover
          ? eligibility.message
          : 'A confirmação Google expirou. Confirme novamente a identidade do Proprietário.';
        void this.appendLocalAuditEntry({
          action: 'ACCESS_DENIED',
          targetType: 'member',
          targetId: targetOwner?.id || memberId,
          summary:
            'Submissão de recuperação de PIN do Proprietário sem verificação Google activa.',
          outcome: 'denied',
          actorOverride: targetOwner || null,
        });
        this.render();
        return;
      }

      const pinCheck = validatePinFormat(pin);
      if (!pinCheck.valid) {
        this.lockErrorMessage =
          pinCheck.error || 'O PIN deve ter entre 4 e 6 dígitos numéricos.';
        this.render();
        return;
      }
      if (pin !== pinConfirm) {
        this.lockErrorMessage = 'Os dois PINs introduzidos não coincidem.';
        this.render();
        return;
      }

      this.isUnlockingTerminal = true;
      this.lockErrorMessage = null;
      this.render();
      try {
        const pinHash = await hashMemberPin(pin);
        const nowIso = new Date().toISOString();
        const updatedOwner: CompanyMember = {
          ...targetOwner,
          pinHash,
          pinUpdatedAtIso: nowIso,
          pinFailedAttempts: 0,
          pinLockedUntilIso: undefined,
          updatedAtIso: nowIso,
        };
        await localDb.saveMember(updatedOwner);
        this.bundle = {
          ...this.bundle,
          members: this.bundle.members.map((m) =>
            m.id === updatedOwner.id ? updatedOwner : m
          ),
        };
        this.lockPinInput = '';
        this.lockPinConfirmInput = '';
        this.lockReasonMessage = null;
        this.lockOwnerRecoveryStep = 'NONE';
        this.lockOwnerRecoveryVerifiedAtMs = 0;
        this.lockOwnerRecoveryVerifiedCompanyId = null;

        const verifiedEmail = String((auth.currentUser || this.user)?.email || '').trim();
        await this.appendLocalAuditEntry({
          action: 'PIN_SETUP',
          targetType: 'member',
          targetId: updatedOwner.id,
          summary: `PIN do Proprietário (${updatedOwner.displayName}) redefinido após confirmação Google (${verifiedEmail || eligibility.reason}).`,
          outcome: 'allowed',
          actorOverride: updatedOwner,
        });
        await this.appendLocalAuditEntry({
          action: 'PIN_UNLOCK_OK',
          targetType: 'terminal',
          targetId: updatedOwner.id,
          summary: `Terminal desbloqueado após recuperação de PIN por ${updatedOwner.displayName}.`,
          outcome: 'allowed',
          actorOverride: updatedOwner,
        });

        await this.handoffToFullApp({
          unlockedMemberId: updatedOwner.id,
          unlockedOwnerCloudMember: updatedOwner,
        });
      } catch (err) {
        this.lockErrorMessage =
          err instanceof Error
            ? err.message
            : 'Não foi possível redefinir o PIN do Proprietário.';
        this.isUnlockingTerminal = false;
        this.render();
      }
      return;
    }

    if (formName === 'terminal-unlock-form') {
      if (this.isUnlockingTerminal) return;
      const memberId = String(fd.get('memberId') || this.lockSelectedMemberId || '').trim();
      const pin = String(fd.get('pin') || this.lockPinInput || '').trim();
      const member =
        this.bundle.members.find(
          (m) => m.id === memberId && resolveMemberStatus(m) === 'active'
        ) || null;
      if (!member) {
        this.lockErrorMessage = 'Seleccione um operador activo válido.';
        this.render();
        return;
      }
      if (!member.pinHash) {
        this.lockErrorMessage =
          'Este utilizador não possui PIN configurado. Solicite definição ao Proprietário.';
        this.render();
        return;
      }
      const currentLock = isPinCurrentlyLocked(member);
      if (currentLock.locked) {
        this.lockErrorMessage = `Operador temporariamente bloqueado. Aguarde ${currentLock.remainingSeconds} segundo(s).`;
        this.render();
        return;
      }
      const pinCheck = validatePinFormat(pin);
      if (!pinCheck.valid) {
        this.lockPinErrorShake = true;
        this.lockErrorMessage =
          pinCheck.error || 'Introduza o seu PIN de 4 a 6 dígitos.';
        this.render();
        (
          document.getElementById('terminal-unlock-pin-input') as HTMLInputElement | null
        )?.focus();
        return;
      }

      this.isUnlockingTerminal = true;
      this.lockErrorMessage = null;
      this.render();
      let unlockedToHandoff: CompanyMember | null = null;
      const unlockTask = (async () => {
        try {
          const matched = await verifyMemberPinHash(pin, member.pinHash);
          const nowIso = new Date().toISOString();
          if (!matched) {
            const lockout = computeProgressiveLockout(member.pinFailedAttempts || 0);
            const updatedFail: CompanyMember = {
              ...member,
              pinFailedAttempts: lockout.failedAttempts,
              ...(lockout.lockedUntilIso
                ? { pinLockedUntilIso: lockout.lockedUntilIso }
                : { pinLockedUntilIso: undefined }),
              updatedAtIso: nowIso,
            };
            await localDb.saveMember(updatedFail);
            this.bundle = {
              ...this.bundle!,
              members: this.bundle!.members.map((m) =>
                m.id === updatedFail.id ? updatedFail : m
              ),
            };
            this.lockPinInput = '';
            this.lockPinErrorShake = true;
            const lockNote =
              lockout.lockoutSeconds > 0
                ? ` Bloqueado por ${lockout.lockoutSeconds}s (${lockout.failedAttempts} tentativas).`
                : '';
            this.lockErrorMessage = `PIN incorreto para ${member.displayName}.${lockNote}`;
            void this.appendLocalAuditEntry({
              action: lockout.lockoutSeconds > 0 ? 'PIN_LOCKOUT' : 'PIN_UNLOCK_FAIL',
              targetType: 'member',
              targetId: member.id,
              summary: `Tentativa falhada de desbloqueio para ${member.displayName} (tentativa #${lockout.failedAttempts}).`,
              outcome: 'denied',
              actorOverride: member,
            });
            this.isUnlockingTerminal = false;
            this.render();
            (
              document.getElementById('terminal-unlock-pin-input') as HTMLInputElement | null
            )?.focus();
            return;
          }

          const unlockedMember: CompanyMember =
            (member.pinFailedAttempts || 0) > 0 || member.pinLockedUntilIso
              ? {
                  ...member,
                  pinFailedAttempts: 0,
                  pinLockedUntilIso: undefined,
                  updatedAtIso: nowIso,
                }
              : member;
          if (unlockedMember !== member) {
            await localDb.saveMember(unlockedMember).catch(() => null);
            this.bundle = {
              ...this.bundle!,
              members: this.bundle!.members.map((m) =>
                m.id === unlockedMember.id ? unlockedMember : m
              ),
            };
          }
          this.lockPinInput = '';
          this.lockErrorMessage = null;
          this.lockReasonMessage = null;
          this.pendingUnlockedMemberId = unlockedMember.id;
          unlockedToHandoff = unlockedMember;
          if (this.bundle?.activeCompany.id) {
            saveTerminalSessionUnlock(this.bundle.activeCompany.id, unlockedMember.id);
          }

          void this.appendLocalAuditEntry({
            action: 'PIN_UNLOCK_OK',
            targetType: 'terminal',
            targetId: unlockedMember.id,
            summary: `Terminal desbloqueado por ${unlockedMember.displayName} (${formatRoleLabelPt(
              resolveMemberBaseRole(unlockedMember)
            )}).`,
            outcome: 'allowed',
            actorOverride: unlockedMember,
          });
        } catch (err) {
          this.lockErrorMessage =
            err instanceof Error
              ? err.message
              : 'Falha ao validar PIN de operador.';
          this.isUnlockingTerminal = false;
          this.render();
        }
      })();
      this.activeUnlockPromise = unlockTask;
      try {
        await unlockTask;
      } finally {
        if (this.activeUnlockPromise === unlockTask) {
          this.activeUnlockPromise = null;
        }
      }
      if (unlockedToHandoff) {
        await this.handoffToFullApp({
          unlockedMemberId: (unlockedToHandoff as CompanyMember).id,
        });
      }
    }
  }
}
