export type UiExperienceMode = 'SIMPLE' | 'PRO' | 'ADVANCED';

export type ExperienceNavModule =
  | 'NEW_POS'
  | 'NEW_A4'
  | 'CASH'
  | 'CUSTOMERS'
  | 'PRODUCTS'
  | 'PURCHASES'
  | 'FINANCE'
  | 'INDICATORS'
  | 'HISTORY'
  | 'ACCOUNTANT'
  | 'SETTINGS'
  | 'SYNC';

export const UI_EXPERIENCE_MODE_STORAGE_KEY = 'sila_billing_ui_experience_mode_v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ExperienceModeMeta {
  id: UiExperienceMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const UI_EXPERIENCE_MODES: ReadonlyArray<ExperienceModeMeta> = [
  {
    id: 'SIMPLE',
    label: 'Simples',
    shortLabel: 'Simples',
    description: 'Venda directa limpa: catálogo, carrinho essencial, total e pagamento.',
  },
  {
    id: 'PRO',
    label: 'Profissional',
    shortLabel: 'Profissional',
    description: 'Operação de balcão completa com filtros, caixa e pré-visualização retrátil.',
  },
  {
    id: 'ADVANCED',
    label: 'Avançado',
    shortLabel: 'Avançado',
    description: 'Acesso completo a relatórios, gestão fiscal, utilizadores e configurações.',
  },
];

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignorar erro de acesso ao localStorage em modo privado
  }
  return null;
}

export function normalizeUiExperienceMode(value: unknown): UiExperienceMode {
  if (value === 'SIMPLE' || value === 'PRO' || value === 'ADVANCED') {
    return value;
  }
  return 'PRO';
}

export function getAvailableUiExperienceModes(
  allowAdvanced = true
): ReadonlyArray<ExperienceModeMeta> {
  return allowAdvanced
    ? UI_EXPERIENCE_MODES
    : UI_EXPERIENCE_MODES.filter((m) => m.id !== 'ADVANCED');
}

export function coerceExperienceModeForPermissions(
  mode: UiExperienceMode,
  allowAdvanced: boolean
): UiExperienceMode {
  if (!allowAdvanced && mode === 'ADVANCED') {
    return 'PRO';
  }
  return mode;
}

export function readUiExperienceModePreference(storage?: StorageLike | null): UiExperienceMode {
  const store = storage !== undefined ? storage : getDefaultStorage();
  try {
    const raw = store?.getItem(UI_EXPERIENCE_MODE_STORAGE_KEY);
    if (raw === 'SIMPLE' || raw === 'PRO' || raw === 'ADVANCED') {
      return raw;
    }
  } catch {
    // Ignorar falha de leitura
  }
  return 'PRO';
}

export function writeUiExperienceModePreference(
  mode: UiExperienceMode,
  storage?: StorageLike | null
): void {
  if (mode !== 'SIMPLE' && mode !== 'PRO' && mode !== 'ADVANCED') return;
  const store = storage !== undefined ? storage : getDefaultStorage();
  try {
    store?.setItem(UI_EXPERIENCE_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignorar falha de escrita
  }
}

export function getExperienceModeMeta(mode: UiExperienceMode): ExperienceModeMeta {
  return UI_EXPERIENCE_MODES.find((m) => m.id === mode) || UI_EXPERIENCE_MODES[1];
}

/**
 * Define que módulos aparecem na navegação principal em cada perfil de interface.
 * As permissões reais RBAC (canAccessModule) continuam a ser verificadas em todas as rotas.
 */
export function isModuleVisibleInExperienceMode(
  mod: ExperienceNavModule,
  mode: UiExperienceMode
): boolean {
  if (mode === 'ADVANCED') {
    return true;
  }
  if (mode === 'SIMPLE') {
    return mod === 'NEW_POS' || mod === 'HISTORY' || mod === 'SYNC';
  }
  // Modo PRO: núcleo operacional ágil (vendas POS/A4, caixa, clientes, produtos, histórico e sync)
  return (
    mod === 'NEW_POS' ||
    mod === 'NEW_A4' ||
    mod === 'CASH' ||
    mod === 'CUSTOMERS' ||
    mod === 'PRODUCTS' ||
    mod === 'HISTORY' ||
    mod === 'SYNC'
  );
}

/**
 * Seletor compacto único (<select>) para o modo de experiência da interface.
 * Mostra a opção "Avançado" apenas quando o operador desbloqueado possui permissões avançadas.
 */
export function renderExperienceModeSelector(params: {
  mode: UiExperienceMode;
  variant: 'header' | 'mobile-card';
  allowAdvanced?: boolean;
}): string {
  const allowAdvanced = params.allowAdvanced !== false;
  const effectiveMode = coerceExperienceModeForPermissions(params.mode, allowAdvanced);
  const options = getAvailableUiExperienceModes(allowAdvanced);
  const meta = getExperienceModeMeta(effectiveMode);

  if (params.variant === 'mobile-card') {
    return `
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-3 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <label for="mobile-ui-experience-select" class="text-xs font-semibold text-slate-200">
            Modo de Interface
          </label>
          <span class="text-[11px] text-blue-300 font-medium">${meta.label}</span>
        </div>
        <select
          id="mobile-ui-experience-select"
          data-field="ui-experience-mode"
          aria-label="Modo de interface"
          class="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-blue-500"
        >
          ${options
            .map(
              (m) =>
                `<option value="${m.id}" ${effectiveMode === m.id ? 'selected' : ''}>${m.label}</option>`
            )
            .join('')}
        </select>
        <p class="text-[11px] text-slate-400 leading-snug">${meta.description}</p>
      </div>
    `;
  }

  // Variant 'header' (Desktop top bar — 1 seletor compacto sem dispersar botões)
  return `
    <div
      class="inline-flex items-center gap-1.5 bg-slate-900/95 border border-slate-700/80 rounded-lg px-2 h-9 shrink-0"
      title="${meta.label}: ${meta.description}"
    >
      <label for="desktop-ui-experience-select" class="text-[11px] font-medium text-slate-400 whitespace-nowrap select-none">
        Vista
      </label>
      <select
        id="desktop-ui-experience-select"
        data-field="ui-experience-mode"
        aria-label="Modo de experiência da interface"
        class="h-full bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer pr-1"
      >
        ${options
          .map(
            (m) =>
              `<option value="${m.id}" class="bg-slate-900 text-white" ${
                effectiveMode === m.id ? 'selected' : ''
              }>${m.shortLabel}</option>`
          )
          .join('')}
      </select>
    </div>
  `;
}
