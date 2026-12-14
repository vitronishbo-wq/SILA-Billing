export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PwaInstallState =
  | 'RUNNING_IN_APP'
  | 'INSTALLED_DETECTED'
  | 'INSTALL_PROMPT_AVAILABLE'
  | 'MANUAL_INSTALL_GUIDE';

export type PwaBrowserPlatform =
  | 'IOS_SAFARI'
  | 'IOS_CHROME_OR_ALT'
  | 'IOS_IN_APP'
  | 'ANDROID_CHROME_EDGE'
  | 'ANDROID_SAMSUNG'
  | 'ANDROID_OTHER'
  | 'DESKTOP_CHROMIUM'
  | 'DESKTOP_SAFARI'
  | 'DESKTOP_OTHER';

export interface PwaStateResolutionInput {
  isStandalone: boolean;
  hasInstalledRelatedApps: boolean;
  hasDeferredPrompt: boolean;
}

export interface PwaInstallSnapshot {
  state: PwaInstallState;
  platform: PwaBrowserPlatform;
  isIOSFamily: boolean;
  isInAppBrowser: boolean;
  canPromptNatively: boolean;
  hasInstalledRelatedAppsSupport: boolean;
  lastPromptOutcome: 'accepted' | 'dismissed' | null;
  lastInstalledEventAtMs: number | null;
}

export interface PwaGuideStep {
  icon: 'share' | 'plus' | 'check' | 'menu' | 'download' | 'compass';
  textHtml: string;
}

export interface PwaInstallGuideContent {
  title: string;
  subtitle: string;
  warningHtml: string | null;
  steps: PwaGuideStep[];
  footnote: string;
}

export interface PwaInstallEnvironment {
  getUserAgent: () => string;
  getPlatformString: () => string;
  getMaxTouchPoints: () => number;
  hasMSStream: () => boolean;
  isStandaloneDisplay: () => boolean;
  hasRelatedAppsApi: () => boolean;
  getInstalledRelatedApps: () => Promise<ReadonlyArray<unknown>>;
  getEarlyDeferredPrompt: () => BeforeInstallPromptEvent | null;
  setEarlyDeferredPrompt: (evt: BeforeInstallPromptEvent | null) => void;
  addWindowListener: (type: string, handler: EventListenerOrEventListenerObject) => void;
  removeWindowListener: (type: string, handler: EventListenerOrEventListenerObject) => void;
  addDocumentListener: (type: string, handler: EventListenerOrEventListenerObject) => void;
  removeDocumentListener: (type: string, handler: EventListenerOrEventListenerObject) => void;
  watchDisplayModeChange: (cb: () => void) => () => void;
}

/**
 * Regra pura dos 4 estados independentes (sem flag booleana persistente isInstalled).
 * 1. RUNNING_IN_APP: standalone confirmado.
 * 2. INSTALLED_DETECTED: getInstalledRelatedApps() confirmou >= 1 app (vazio NAO prova desinstalacao).
 * 3. INSTALL_PROMPT_AVAILABLE: beforeinstallprompt valido em memoria.
 * 4. MANUAL_INSTALL_GUIDE: fallback honesto e sempre funcional.
 */
export function resolvePwaInstallState(
  input: PwaStateResolutionInput
): PwaInstallState {
  if (input.isStandalone) {
    return 'RUNNING_IN_APP';
  }
  if (input.hasInstalledRelatedApps) {
    return 'INSTALLED_DETECTED';
  }
  if (input.hasDeferredPrompt) {
    return 'INSTALL_PROMPT_AVAILABLE';
  }
  return 'MANUAL_INSTALL_GUIDE';
}

export function detectPwaBrowserPlatform(params: {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  hasMSStream?: boolean;
}): {
  platform: PwaBrowserPlatform;
  isIOSFamily: boolean;
  isInAppBrowser: boolean;
} {
  const ua = params.userAgent || '';
  const navPlatform = params.platform || '';
  const touchPoints = params.maxTouchPoints ?? 0;

  const isClassicIOS = /iPad|iPhone|iPod/i.test(ua) && !params.hasMSStream;
  const isModernIPadOS = navPlatform === 'MacIntel' && touchPoints > 1;
  const isIOSFamily = isClassicIOS || isModernIPadOS;

  const isInApp =
    /FBAN|FBAV|Instagram|WhatsApp|Line\/|Musical\.ly|Bytedance|Snapchat|LinkedInApp/i.test(
      ua
    );

  if (isIOSFamily) {
    if (isInApp) {
      return {
        platform: 'IOS_IN_APP',
        isIOSFamily: true,
        isInAppBrowser: true,
      };
    }
    const isAltIOSBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
    if (isAltIOSBrowser) {
      return {
        platform: 'IOS_CHROME_OR_ALT',
        isIOSFamily: true,
        isInAppBrowser: false,
      };
    }
    const isSafariLike = /Safari/i.test(ua);
    return {
      platform: isSafariLike ? 'IOS_SAFARI' : 'IOS_CHROME_OR_ALT',
      isIOSFamily: true,
      isInAppBrowser: false,
    };
  }

  if (/Android/i.test(ua)) {
    if (/SamsungBrowser/i.test(ua)) {
      return {
        platform: 'ANDROID_SAMSUNG',
        isIOSFamily: false,
        isInAppBrowser: isInApp,
      };
    }
    if (/Firefox|Fennec/i.test(ua)) {
      return {
        platform: 'ANDROID_OTHER',
        isIOSFamily: false,
        isInAppBrowser: isInApp,
      };
    }
    if (/Chrome|EdgA|CriOS|Chromium/i.test(ua)) {
      return {
        platform: 'ANDROID_CHROME_EDGE',
        isIOSFamily: false,
        isInAppBrowser: isInApp,
      };
    }
    return {
      platform: 'ANDROID_OTHER',
      isIOSFamily: false,
      isInAppBrowser: isInApp,
    };
  }

  const isDesktopChromium = /Chrome|Chromium|Edg\/|Brave|OPR\//i.test(ua);
  if (isDesktopChromium) {
    return {
      platform: 'DESKTOP_CHROMIUM',
      isIOSFamily: false,
      isInAppBrowser: false,
    };
  }

  const isMacSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Edg/i.test(ua);
  if (isMacSafari) {
    return {
      platform: 'DESKTOP_SAFARI',
      isIOSFamily: false,
      isInAppBrowser: false,
    };
  }

  return {
    platform: 'DESKTOP_OTHER',
    isIOSFamily: false,
    isInAppBrowser: false,
  };
}

export function buildPwaInstallGuideContent(
  snapshot: Pick<
    PwaInstallSnapshot,
    'state' | 'platform' | 'lastPromptOutcome' | 'hasInstalledRelatedAppsSupport'
  >
): PwaInstallGuideContent {
  if (snapshot.state === 'INSTALLED_DETECTED') {
    const isMobile =
      snapshot.platform === 'ANDROID_CHROME_EDGE' ||
      snapshot.platform === 'ANDROID_SAMSUNG' ||
      snapshot.platform === 'ANDROID_OTHER' ||
      snapshot.platform === 'IOS_SAFARI' ||
      snapshot.platform === 'IOS_CHROME_OR_ALT' ||
      snapshot.platform === 'IOS_IN_APP';

    return {
      title: 'SILA-Billing já instalado neste dispositivo',
      subtitle:
        'O sistema detetou que a aplicação já está instalada neste equipamento. Por segurança do navegador, abra diretamente pela aplicação instalada.',
      warningHtml: null,
      steps: isMobile
        ? [
            {
              icon: 'compass',
              textHtml:
                '<strong>1.</strong> Procure o ícone <strong>SILA-Billing</strong> no ecrã principal ou na lista de aplicações do telemóvel.',
            },
            {
              icon: 'check',
              textHtml:
                '<strong>2.</strong> Toque no ícone para abrir a instalação existente em modo autónomo (inclusive offline).',
            },
            {
              icon: 'menu',
              textHtml:
                '<strong>3.</strong> Se desinstalou há poucos segundos, aguarde um instante e volte a esta janela para atualizar o estado.',
            },
          ]
        : [
            {
              icon: 'compass',
              textHtml:
                '<strong>1.</strong> Abra o <strong>SILA-Billing</strong> pelo ícone no Ambiente de Trabalho, Menu Iniciar ou Dock.',
            },
            {
              icon: 'check',
              textHtml:
                '<strong>2.</strong> No Chrome ou Edge, também pode clicar no ícone <strong>Abrir na app</strong> à direita da barra de endereço.',
            },
            {
              icon: 'menu',
              textHtml:
                '<strong>3.</strong> Se removeu a aplicação recentemente, regresse a este separador após concluir a remoção para voltar a instalar.',
            },
          ],
      footnote:
        'Os navegadores bloqueiam o lançamento automático forçado a partir de páginas web por segurança; utilize o ícone da aplicação já instalada.',
    };
  }

  switch (snapshot.platform) {
    case 'IOS_IN_APP':
      return {
        title: 'Instalar no iPhone / iPad',
        subtitle:
          'Esta página foi aberta dentro do navegador interno de outra aplicação (como WhatsApp, Instagram ou Facebook).',
        warningHtml:
          'Este navegador interno não permite instalar aplicações. Abra primeiro no navegador externo para concluir a instalação.',
        steps: [
          {
            icon: 'menu',
            textHtml:
              '<strong>1.</strong> Toque no menu da aplicação (<strong>⋯</strong>, <strong>Partilhar</strong> ou ícone de bússola no canto).',
          },
          {
            icon: 'compass',
            textHtml:
              '<strong>2.</strong> Escolha <strong>Abrir no Safari</strong> (ou no seu navegador predefinido).',
          },
          {
            icon: 'plus',
            textHtml:
              '<strong>3.</strong> No navegador externo, utilize <strong>Partilhar → Adicionar ao Ecrã Principal</strong>.',
          },
        ],
        footnote: 'Após adicionar ao ecrã principal, o acesso passa a funcionar também offline.',
      };

    case 'IOS_CHROME_OR_ALT':
      return {
        title: 'Instalar no iPhone / iPad',
        subtitle:
          'Está a utilizar o Chrome, Edge ou outro navegador alternativo no iOS/iPadOS.',
        warningHtml:
          'A instalação depende do botão Partilhar da barra deste navegador ou da abertura no Safari.',
        steps: [
          {
            icon: 'share',
            textHtml:
              '<strong>1.</strong> Toque no ícone <strong>Partilhar</strong> na barra de endereço superior do navegador atual.',
          },
          {
            icon: 'plus',
            textHtml:
              '<strong>2.</strong> Deslize a lista e toque em <strong>Adicionar ao Ecrã Principal</strong> (disponível no iOS 16.4 ou superior).',
          },
          {
            icon: 'compass',
            textHtml:
              '<strong>3.</strong> Se a opção não surgir nesta versão do iOS, toque em <strong>Partilhar → Abrir no Safari</strong> e adicione a partir de lá.',
          },
        ],
        footnote:
          'Se já tiver o ícone SILA-Billing instalado no Ecrã Principal, abra diretamente por ele em vez de adicionar um segundo atalho.',
      };

    case 'IOS_SAFARI':
      return {
        title: 'Instalar SILA-Billing no iPhone / iPad',
        subtitle:
          'No iPhone e iPad, a Apple realiza a instalação manualmente pelo menu Partilhar do Safari.',
        warningHtml: null,
        steps: [
          {
            icon: 'share',
            textHtml:
              '<strong>1.</strong> Toque no botão <strong>Partilhar</strong> na barra inferior ou superior do Safari.',
          },
          {
            icon: 'plus',
            textHtml:
              '<strong>2.</strong> Deslize a lista de opções e selecione <strong>Adicionar ao Ecrã Principal</strong>.',
          },
          {
            icon: 'check',
            textHtml:
              '<strong>3.</strong> Confirme em <strong>Adicionar</strong> no canto superior direito para abrir o SILA-Billing em ecrã inteiro.',
          },
        ],
        footnote:
          'O Safari não informa se o atalho foi removido; caso já esteja no Ecrã Principal, abra pelo ícone existente.',
      };

    case 'ANDROID_SAMSUNG':
      return {
        title: 'Instalar SILA-Billing no Samsung Internet',
        subtitle:
          'Adicione o SILA-Billing ao ecrã inicial para abrir em modo autónomo e emitir também offline.',
        warningHtml: null,
        steps: [
          {
            icon: 'menu',
            textHtml:
              '<strong>1.</strong> Toque no botão de menu <strong>≡</strong> no canto inferior direito do Samsung Internet.',
          },
          {
            icon: 'plus',
            textHtml:
              '<strong>2.</strong> Selecione <strong>Adicionar página a</strong> → <strong>Ecrã principal</strong>.',
          },
          {
            icon: 'check',
            textHtml:
              '<strong>3.</strong> Confirme em <strong>Adicionar</strong> para criar o atalho da aplicação.',
          },
        ],
        footnote:
          'Se já estiver instalada no telemóvel, abra pelo ícone existente no ecrã principal ou gaveta de aplicações.',
      };

    case 'ANDROID_CHROME_EDGE':
    case 'ANDROID_OTHER':
      return {
        title: 'Instalar SILA-Billing no Android',
        subtitle:
          snapshot.lastPromptOutcome === 'dismissed'
            ? 'O aviso automático foi dispensado, mas pode instalar em qualquer momento pelo menu do navegador.'
            : 'Instale a aplicação pelo menu do navegador mesmo que o aviso automático não apareça após uma desinstalação recente.',
        warningHtml:
          snapshot.lastPromptOutcome === 'accepted'
            ? 'Pedido de instalação enviado ao Android. Se desinstalou anteriormente e o atalho ainda não apareceu, aguarde alguns segundos ou instale pelo menu ⋮.'
            : null,
        steps: [
          {
            icon: 'menu',
            textHtml:
              '<strong>1.</strong> Toque no menu <strong>⋮</strong> no canto superior direito do navegador.',
          },
          {
            icon: 'download',
            textHtml:
              '<strong>2.</strong> Toque em <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã principal</strong>.',
          },
          {
            icon: 'check',
            textHtml:
              '<strong>3.</strong> Confirme em <strong>Instalar</strong>. Se o navegador mostrar <strong>Abrir SILA-Billing</strong>, a aplicação já está instalada neste aparelho.',
          },
        ],
        footnote:
          'Após desinstalar no Android, o navegador pode pausar temporariamente o aviso automático — o menu ⋮ continua sempre disponível.',
      };

    case 'DESKTOP_SAFARI':
      return {
        title: 'Instalar SILA-Billing no Mac',
        subtitle:
          'No Safari para macOS, pode fixar o SILA-Billing diretamente como aplicação na Dock.',
        warningHtml: null,
        steps: [
          {
            icon: 'menu',
            textHtml:
              '<strong>1.</strong> Na barra de menu superior do Mac, clique em <strong>Ficheiro</strong> (ou <strong>File</strong>).',
          },
          {
            icon: 'plus',
            textHtml:
              '<strong>2.</strong> Selecione <strong>Adicionar à Dock…</strong>.',
          },
          {
            icon: 'check',
            textHtml:
              '<strong>3.</strong> Confirme em <strong>Adicionar</strong> para abrir o SILA-Billing numa janela dedicada.',
          },
        ],
        footnote: 'A base local IndexedDB e o funcionamento offline ficam disponíveis na janela instalada.',
      };

    case 'DESKTOP_CHROMIUM':
      return {
        title: 'Instalar SILA-Billing no Computador',
        subtitle:
          snapshot.lastPromptOutcome === 'dismissed'
            ? 'O pedido de instalação foi cancelado — pode instalar quando quiser através da barra de endereço.'
            : 'Instale ou abra a aplicação diretamente pela barra de endereço do navegador.',
        warningHtml: null,
        steps: [
          {
            icon: 'download',
            textHtml:
              '<strong>1.</strong> Na barra de endereço (à direita), clique no ícone <strong>Instalar SILA-Billing</strong> — ou se já estiver instalada, clique em <strong>Abrir em SILA-Billing</strong>.',
          },
          {
            icon: 'menu',
            textHtml:
              '<strong>2.</strong> Em alternativa, abra o menu <strong>⋮</strong> → <strong>Guardar e partilhar</strong> / <strong>Aplicações</strong> → <strong>Instalar SILA-Billing</strong>.',
          },
          {
            icon: 'check',
            textHtml:
              '<strong>3.</strong> Confirme em <strong>Instalar</strong> para criar o atalho no Ambiente de Trabalho.',
          },
        ],
        footnote:
          'Se removeu a app recentemente neste computador e voltou a esta janela, o ícone da barra de endereço volta a permitir a instalação.',
      };

    case 'DESKTOP_OTHER':
    default:
      return {
        title: 'Usar SILA-Billing como Aplicação',
        subtitle:
          'Este navegador pode não oferecer instalação nativa no ambiente de trabalho, mas todo o terminal offline já funciona nesta janela.',
        warningHtml: null,
        steps: [
          {
            icon: 'compass',
            textHtml:
              '<strong>1.</strong> Pode adicionar esta página aos favoritos para acesso imediato com funcionamento offline ativo.',
          },
          {
            icon: 'download',
            textHtml:
              '<strong>2.</strong> Para atalho dedicado em janela própria no computador, abra este endereço no <strong>Google Chrome</strong> ou <strong>Microsoft Edge</strong> e clique em Instalar na barra de endereço.',
          },
        ],
        footnote: 'Todos os documentos, clientes e artigos guardados localmente permanecem intactos.',
      };
  }
}

function createBrowserEnvironment(): PwaInstallEnvironment {
  return {
    getUserAgent: () => (typeof navigator !== 'undefined' ? navigator.userAgent || '' : ''),
    getPlatformString: () =>
      typeof navigator !== 'undefined' ? navigator.platform || '' : '',
    getMaxTouchPoints: () =>
      typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0,
    hasMSStream: () => typeof window !== 'undefined' && 'MSStream' in window,
    isStandaloneDisplay: () => {
      if (typeof window === 'undefined') return false;
      const standaloneMedia =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(display-mode: standalone)').matches ||
            window.matchMedia('(display-mode: window-controls-overlay)').matches
          : false;
      const iosStandalone =
        typeof navigator !== 'undefined' &&
        (navigator as unknown as { standalone?: boolean }).standalone === true;
      return Boolean(standaloneMedia || iosStandalone);
    },
    hasRelatedAppsApi: () =>
      typeof navigator !== 'undefined' &&
      typeof (navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> })
        .getInstalledRelatedApps === 'function',
    getInstalledRelatedApps: async () => {
      if (typeof navigator === 'undefined') return [];
      const navWithRelated = navigator as Navigator & {
        getInstalledRelatedApps?: () => Promise<unknown[]>;
      };
      if (typeof navWithRelated.getInstalledRelatedApps !== 'function') {
        return [];
      }
      try {
        const list = await navWithRelated.getInstalledRelatedApps();
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    getEarlyDeferredPrompt: () =>
      typeof window !== 'undefined'
        ? ((window.__SILA_DEFERRED_PROMPT__ as BeforeInstallPromptEvent | null) ?? null)
        : null,
    setEarlyDeferredPrompt: (evt) => {
      if (typeof window !== 'undefined') {
        window.__SILA_DEFERRED_PROMPT__ = evt;
      }
    },
    addWindowListener: (type, handler) => {
      if (typeof window !== 'undefined') {
        window.addEventListener(type, handler);
      }
    },
    removeWindowListener: (type, handler) => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(type, handler);
      }
    },
    addDocumentListener: (type, handler) => {
      if (typeof document !== 'undefined') {
        document.addEventListener(type, handler);
      }
    },
    removeDocumentListener: (type, handler) => {
      if (typeof document !== 'undefined') {
        document.removeEventListener(type, handler);
      }
    },
    watchDisplayModeChange: (cb) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => {};
      }
      const cleanups: Array<() => void> = [];
      for (const query of ['(display-mode: standalone)', '(display-mode: window-controls-overlay)']) {
        const mq = window.matchMedia(query);
        const listener = () => cb();
        if (typeof mq.addEventListener === 'function') {
          mq.addEventListener('change', listener);
          cleanups.push(() => mq.removeEventListener('change', listener));
        } else if (typeof mq.addListener === 'function') {
          mq.addListener(listener);
          cleanups.push(() => mq.removeListener(listener));
        }
      }
      return () => {
        for (const fn of cleanups) fn();
      };
    },
  };
}

export class PwaInstallManager {
  private readonly env: PwaInstallEnvironment;
  private initialized = false;
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private installedRelatedAppsCount = 0;
  private lastPromptOutcome: 'accepted' | 'dismissed' | null = null;
  private lastInstalledEventAtMs: number | null = null;
  private relatedCheckInFlight: Promise<boolean> | null = null;
  private lastRelatedCheckAtMs = 0;
  private readonly listeners = new Set<(snapshot: PwaInstallSnapshot) => void>();
  private cleanupFns: Array<() => void> = [];

  constructor(env?: PwaInstallEnvironment) {
    this.env = env || createBrowserEnvironment();
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const earlyPrompt = this.env.getEarlyDeferredPrompt();
    if (earlyPrompt && !this.env.isStandaloneDisplay()) {
      this.deferredPrompt = earlyPrompt;
    }

    const onBeforeInstallPrompt: EventListener = (evt) => {
      if (typeof evt.preventDefault === 'function') {
        evt.preventDefault();
      }
      const promptEvt = evt as BeforeInstallPromptEvent;
      this.deferredPrompt = promptEvt;
      this.env.setEarlyDeferredPrompt(promptEvt);
      // Novo beforeinstallprompt invalida qualquer estado anterior de app instalada
      this.installedRelatedAppsCount = 0;
      this.lastInstalledEventAtMs = null;
      this.emit();
      void this.recheckInstalledRelatedApps(true);
    };

    const onAppInstalled: EventListener = () => {
      this.deferredPrompt = null;
      this.env.setEarlyDeferredPrompt(null);
      this.lastPromptOutcome = 'accepted';
      this.lastInstalledEventAtMs = Date.now();
      this.emit();
      void this.recheckInstalledRelatedApps(true);
    };

    const onRevalidateEvent: EventListener = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void this.refreshState(true);
    };

    this.env.addWindowListener('beforeinstallprompt', onBeforeInstallPrompt);
    this.env.addWindowListener('appinstalled', onAppInstalled);
    this.env.addWindowListener('focus', onRevalidateEvent);
    this.env.addWindowListener('pageshow', onRevalidateEvent);
    this.env.addDocumentListener('visibilitychange', onRevalidateEvent);
    const unwatchDisplay = this.env.watchDisplayModeChange(() => {
      void this.refreshState(true);
    });

    this.cleanupFns = [
      () => this.env.removeWindowListener('beforeinstallprompt', onBeforeInstallPrompt),
      () => this.env.removeWindowListener('appinstalled', onAppInstalled),
      () => this.env.removeWindowListener('focus', onRevalidateEvent),
      () => this.env.removeWindowListener('pageshow', onRevalidateEvent),
      () => this.env.removeDocumentListener('visibilitychange', onRevalidateEvent),
      unwatchDisplay,
    ];

    void this.recheckInstalledRelatedApps(true);
  }

  public destroy(): void {
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
    this.initialized = false;
  }

  public subscribe(listener: (snapshot: PwaInstallSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): PwaInstallSnapshot {
    const isStandalone = this.env.isStandaloneDisplay();
    const detected = detectPwaBrowserPlatform({
      userAgent: this.env.getUserAgent(),
      platform: this.env.getPlatformString(),
      maxTouchPoints: this.env.getMaxTouchPoints(),
      hasMSStream: this.env.hasMSStream(),
    });

    const state = resolvePwaInstallState({
      isStandalone,
      hasInstalledRelatedApps: this.installedRelatedAppsCount > 0,
      hasDeferredPrompt: Boolean(this.deferredPrompt),
    });

    return {
      state,
      platform: detected.platform,
      isIOSFamily: detected.isIOSFamily,
      isInAppBrowser: detected.isInAppBrowser,
      canPromptNatively: state === 'INSTALL_PROMPT_AVAILABLE',
      hasInstalledRelatedAppsSupport: this.env.hasRelatedAppsApi(),
      lastPromptOutcome: this.lastPromptOutcome,
      lastInstalledEventAtMs: this.lastInstalledEventAtMs,
    };
  }

  public async refreshState(forceRelatedCheck = false): Promise<PwaInstallSnapshot> {
    const prevKey = this.serializeSnapshotKey(this.getSnapshot());

    if (!this.deferredPrompt) {
      const earlyPrompt = this.env.getEarlyDeferredPrompt();
      if (earlyPrompt && !this.env.isStandaloneDisplay()) {
        this.deferredPrompt = earlyPrompt;
      }
    }

    await this.recheckInstalledRelatedApps(forceRelatedCheck);
    const nextSnapshot = this.getSnapshot();
    if (this.serializeSnapshotKey(nextSnapshot) !== prevKey) {
      this.emit(nextSnapshot);
    }
    return nextSnapshot;
  }

  private async recheckInstalledRelatedApps(force = false): Promise<boolean> {
    if (!this.env.hasRelatedAppsApi()) {
      this.installedRelatedAppsCount = 0;
      return false;
    }

    const now = Date.now();
    if (!force && now - this.lastRelatedCheckAtMs < 250) {
      return this.installedRelatedAppsCount > 0;
    }

    if (this.relatedCheckInFlight) {
      return this.relatedCheckInFlight;
    }

    this.lastRelatedCheckAtMs = now;
    this.relatedCheckInFlight = (async () => {
      const prevCount = this.installedRelatedAppsCount;
      const apps = await this.env.getInstalledRelatedApps();
      this.installedRelatedAppsCount = apps.length;
      if (this.installedRelatedAppsCount !== prevCount) {
        this.emit();
      }
      return this.installedRelatedAppsCount > 0;
    })().finally(() => {
      this.relatedCheckInFlight = null;
    });

    return this.relatedCheckInFlight;
  }

  public async triggerInstall(): Promise<{
    result:
      | 'RUNNING_IN_APP'
      | 'INSTALLED_DETECTED_GUIDE'
      | 'PROMPT_ACCEPTED'
      | 'PROMPT_DISMISSED'
      | 'MANUAL_GUIDE_REQUIRED';
    snapshot: PwaInstallSnapshot;
  }> {
    const preSnapshot = await this.refreshState(true);

    if (preSnapshot.state === 'RUNNING_IN_APP') {
      return { result: 'RUNNING_IN_APP', snapshot: preSnapshot };
    }

    if (preSnapshot.state === 'INSTALLED_DETECTED') {
      return { result: 'INSTALLED_DETECTED_GUIDE', snapshot: preSnapshot };
    }

    if (preSnapshot.state === 'INSTALL_PROMPT_AVAILABLE' && this.deferredPrompt) {
      const promptEvent = this.deferredPrompt;
      this.deferredPrompt = null;
      this.env.setEarlyDeferredPrompt(null);

      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        this.lastPromptOutcome = choice.outcome;
        if (choice.outcome === 'accepted') {
          this.lastInstalledEventAtMs = Date.now();
          await this.recheckInstalledRelatedApps(true);
          const nextSnapshot = this.getSnapshot();
          this.emit(nextSnapshot);
          return { result: 'PROMPT_ACCEPTED', snapshot: nextSnapshot };
        }
        await this.recheckInstalledRelatedApps(true);
        const nextSnapshot = this.getSnapshot();
        this.emit(nextSnapshot);
        return { result: 'PROMPT_DISMISSED', snapshot: nextSnapshot };
      } catch {
        const fallbackSnapshot = this.getSnapshot();
        this.emit(fallbackSnapshot);
        return { result: 'MANUAL_GUIDE_REQUIRED', snapshot: fallbackSnapshot };
      }
    }

    return { result: 'MANUAL_GUIDE_REQUIRED', snapshot: preSnapshot };
  }

  private serializeSnapshotKey(snap: PwaInstallSnapshot): string {
    return `${snap.state}|${snap.platform}|${snap.lastPromptOutcome ?? ''}`;
  }

  private emit(snapshotOverride?: PwaInstallSnapshot): void {
    const snapshot = snapshotOverride || this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Nunca interrompe outros ouvintes
      }
    }
  }
}

export const pwaInstallManager = new PwaInstallManager();
