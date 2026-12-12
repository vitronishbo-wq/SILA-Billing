import { formatKzNumber } from '../../src/core/billingEngine';
import type { CartDraftItem, Product } from '../../src/core/types';
import { ICONS } from './icons';

export type CatalogViewMode = 'list' | 'touch';

export const CATALOG_VIEW_MODE_STORAGE_KEY = 'sila_billing_catalog_view_mode_v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type MatchMediaLike = (query: string) => { matches: boolean };

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted frames/private mode
  }
  return null;
}

function getDefaultMatchMedia(): MatchMediaLike | null {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return (query: string) => window.matchMedia(query);
    }
  } catch {
    // Ignore
  }
  return null;
}

/**
 * Detecção inicial do modo do catálogo apenas quando o utilizador ainda não
 * guardou preferência manual neste dispositivo.
 */
export function resolveInitialCatalogViewMode(matchMediaFn?: MatchMediaLike | null): CatalogViewMode {
  const mm = matchMediaFn !== undefined ? matchMediaFn : getDefaultMatchMedia();
  try {
    if (mm && mm('(pointer: fine)').matches) {
      return 'list';
    }
  } catch {
    // Fallback seguro
  }
  return 'touch';
}

export function readCatalogViewModePreference(
  storage?: StorageLike | null,
  matchMediaFn?: MatchMediaLike | null
): CatalogViewMode {
  const store = storage !== undefined ? storage : getDefaultStorage();
  try {
    const saved = store?.getItem(CATALOG_VIEW_MODE_STORAGE_KEY);
    if (saved === 'list' || saved === 'touch') {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return resolveInitialCatalogViewMode(matchMediaFn);
}

export function writeCatalogViewModePreference(
  mode: CatalogViewMode,
  storage?: StorageLike | null
): void {
  if (mode !== 'list' && mode !== 'touch') return;
  const store = storage !== undefined ? storage : getDefaultStorage();
  try {
    store?.setItem(CATALOG_VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors
  }
}

export function renderCatalogViewModeSelector(mode: CatalogViewMode): string {
  return `
    <div
      class="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80 shrink-0"
      role="group"
      aria-label="Modo de visualização do catálogo"
    >
      <button
        type="button"
        data-action="set-catalog-view-mode"
        data-value="list"
        aria-pressed="${mode === 'list' ? 'true' : 'false'}"
        title="Lista compacta (rato / estilo Excel)"
        class="min-h-[44px] px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
          mode === 'list'
            ? 'bg-white text-slate-900 shadow-xs font-semibold'
            : 'text-slate-600 hover:text-slate-900'
        }"
      >${ICONS.listRows}<span class="hidden sm:inline">Lista</span></button>
      <button
        type="button"
        data-action="set-catalog-view-mode"
        data-value="touch"
        aria-pressed="${mode === 'touch' ? 'true' : 'false'}"
        title="Grelha tátil com fotos grandes (Touch)"
        class="min-h-[44px] px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
          mode === 'touch'
            ? 'bg-white text-slate-900 shadow-xs font-semibold'
            : 'text-slate-600 hover:text-slate-900'
        }"
      >${ICONS.gridCards}<span class="hidden sm:inline">Touch</span></button>
    </div>
  `;
}

function formatCatalogIvaLabel(ivaRate: number): string {
  return ivaRate > 0 ? `${ivaRate}%` : 'Isento';
}

function renderCardStockMeta(prod: Product): string {
  if (!prod.trackStock) return '';
  const qty = prod.stockQty ?? 0;
  const minQty = prod.minStockQty ?? 0;
  if (qty <= 0) {
    return `<span class="text-[11px] font-mono tabular-nums text-red-700 font-semibold shrink-0">Sem stock (0)</span>`;
  }
  if (qty <= minQty) {
    return `<span class="text-[11px] font-mono tabular-nums text-amber-800 font-medium shrink-0">Baixo · ${qty} ${escapeHtml(prod.unit)}</span>`;
  }
  return `<span class="text-[11px] font-mono tabular-nums text-slate-600 shrink-0">Stock: ${qty} ${escapeHtml(prod.unit)}</span>`;
}

function renderListStockCell(prod: Product): string {
  if (!prod.trackStock) {
    return `<span class="text-[11px] font-mono text-slate-500">—</span>`;
  }
  const qty = prod.stockQty ?? 0;
  const minQty = prod.minStockQty ?? 0;
  if (qty <= 0) {
    return `<span class="text-[11px] font-mono tabular-nums text-red-700 font-semibold">0 ${escapeHtml(prod.unit)}</span>`;
  }
  if (qty <= minQty) {
    return `<span class="text-[11px] font-mono tabular-nums text-amber-800 font-medium">${qty} ${escapeHtml(prod.unit)}</span>`;
  }
  return `<span class="text-[11px] font-mono tabular-nums text-slate-700">${qty} ${escapeHtml(prod.unit)}</span>`;
}

function renderTouchCardStockStatus(prod: Product): string {
  if (!prod.trackStock) {
    return `<span class="text-slate-500">Disponível</span>`;
  }
  const qty = prod.stockQty ?? 0;
  const minQty = prod.minStockQty ?? 0;
  if (qty <= 0) {
    return `<span class="text-red-700 font-medium tabular-nums">Sem stock</span>`;
  }
  if (qty <= minQty) {
    return `<span class="text-amber-700 font-medium tabular-nums">Stock baixo · ${qty} ${escapeHtml(prod.unit)}</span>`;
  }
  return `<span class="text-slate-500 tabular-nums">Disponível · ${qty} ${escapeHtml(prod.unit)}</span>`;
}

export function renderCatalogProductCollection(params: {
  products: Product[];
  cart: CartDraftItem[];
  mode: CatalogViewMode;
  action: 'add-to-cart' | 'add-suggested-to-cart';
  isSuspended: boolean;
  isSuggestion?: boolean;
  photoUrls?: ReadonlyMap<string, string>;
  spaciousTouchGrid?: boolean;
  hideTouchTaxMeta?: boolean;
}): string {
  const {
    products,
    cart,
    mode,
    action,
    isSuspended,
    photoUrls,
    spaciousTouchGrid = false,
    hideTouchTaxMeta = false,
  } = params;

  if (mode === 'touch') {
    const gridCols = spaciousTouchGrid
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-3'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2.5';
    return `
      <div class="grid ${gridCols}">
        ${products
          .map((prod) => {
            const inCart = cart.find((c) => c.productId === prod.id);
            const outOfStock = Boolean(prod.trackStock && (prod.stockQty ?? 0) <= 0);
            const photoUrl = photoUrls?.get(prod.id);
            const isExempt = prod.ivaRate === 0;
            return `
              <button
                type="button"
                data-action="${action}"
                data-id="${escapeHtml(prod.id)}"
                ${isSuspended ? 'disabled' : ''}
                class="relative h-full min-h-[44px] p-2.5 rounded-xl border transition-all flex flex-col justify-between text-center active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none ${
                  inCart
                    ? 'bg-white border-blue-600 ring-2 ring-blue-600/20 shadow-xs'
                    : outOfStock
                      ? 'bg-amber-50/25 border-amber-200 hover:border-amber-400'
                      : 'bg-white border-slate-200 hover:border-blue-600 hover:shadow-xs'
                }"
              >
                ${
                  inCart
                    ? `<span class="absolute top-2 right-2 z-10 px-2 py-0.5 rounded-md bg-blue-600 text-white text-xs font-mono font-bold tabular-nums leading-tight shadow-xs">×${inCart.qty}</span>`
                    : ''
                }
                <div
                  data-photo-slot="${escapeHtml(prod.id)}"
                  class="w-full ${spaciousTouchGrid ? 'h-40 sm:h-48' : 'h-36 sm:h-44'} rounded-lg overflow-hidden flex items-center justify-center shrink-0 ${
                    photoUrl ? 'bg-white' : 'bg-slate-100/80 text-slate-400'
                  }"
                >
                  ${
                    photoUrl
                      ? `<img
                          src="${escapeHtml(photoUrl)}"
                          loading="lazy"
                          decoding="async"
                          alt=""
                          class="w-full h-full object-contain"
                        />`
                      : `<span class="text-[11px] font-mono text-slate-500 px-2 py-1 rounded-md bg-white/80 border border-slate-200/70">${escapeHtml(prod.code)}</span>`
                  }
                </div>
                <div class="w-full flex-1 flex flex-col items-center justify-between pt-2.5 gap-1.5 min-w-0">
                  <div class="w-full min-h-[2.35rem] flex items-center justify-center text-xs sm:text-[13px] font-semibold text-slate-900 leading-snug">
                    <span class="line-clamp-2">${escapeHtml(prod.name)}</span>
                  </div>
                  <div class="space-y-0.5 w-full">
                    <div class="text-sm sm:text-base font-bold text-slate-900 font-mono tabular-nums">${formatKzNumber(prod.price)} Kz</div>
                    <div class="text-[11px] leading-tight min-h-[1rem] flex items-center justify-center gap-1.5 flex-wrap">
                      ${renderTouchCardStockStatus(prod)}
                      ${
                        !hideTouchTaxMeta && isExempt
                          ? `<span title="Isento de IVA (0%) — Art.º 12.º do CIVA" class="text-emerald-700 font-medium">· Isento (0%)</span>`
                          : ''
                      }
                    </div>
                  </div>
                </div>
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  }

  // Modo Lista (rato / estilo Excel responsivo: nunca comprime colunas críticas em ecrãs estreitos)
  const showStockColumn = products.some((p) => p.trackStock);

  return `
    <div class="@container border border-slate-200 rounded-lg bg-white divide-y divide-slate-200/80 overflow-hidden">
      <div class="bg-slate-50 px-2.5 py-1.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600 select-none">
        <span class="hidden @md:block w-20 shrink-0">Código</span>
        <span class="flex-1 min-w-0">Artigo</span>
        ${showStockColumn ? `<span class="hidden @sm:block w-20 text-right shrink-0">Stock</span>` : ''}
        <span class="hidden @lg:block w-12 text-center shrink-0">IVA</span>
        <span class="w-24 @sm:w-28 text-right shrink-0">Preço</span>
      </div>
      ${products
        .map((prod) => {
          const inCart = cart.find((c) => c.productId === prod.id);
          const outOfStock = Boolean(prod.trackStock && (prod.stockQty ?? 0) <= 0);
          const ivaLabel = formatCatalogIvaLabel(prod.ivaRate);
          const rowTone = inCart
            ? 'bg-blue-50/75 hover:bg-blue-50'
            : outOfStock
              ? 'bg-amber-50/35 hover:bg-amber-50/60'
              : 'odd:bg-white even:bg-slate-50/45 hover:bg-slate-100/75';
          const titleText = `${prod.code} · ${prod.name}`;

          return `
            <button
              type="button"
              data-action="${action}"
              data-id="${escapeHtml(prod.id)}"
              title="${escapeHtml(titleText)}"
              ${isSuspended ? 'disabled' : ''}
              class="w-full text-left px-3 py-2 min-h-[44px] flex items-center gap-2 transition-colors active:bg-blue-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 disabled:opacity-50 disabled:pointer-events-none ${rowTone}"
            >
              <span class="hidden @md:block w-20 shrink-0 font-mono text-[11px] text-slate-600 tabular-nums truncate">${escapeHtml(prod.code)}</span>
              <span class="flex-1 min-w-0">
                <span class="block text-xs font-medium text-slate-900 leading-snug line-clamp-2 @sm:line-clamp-1">${escapeHtml(prod.name)}</span>
                <span class="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-600 font-mono @md:hidden mt-0.5 leading-tight">
                  <span class="truncate">${escapeHtml(prod.code)}</span>
                  <span aria-hidden="true">·</span>
                  <span ${prod.ivaRate === 0 ? 'title="Isento de IVA (0%) — Art.º 12.º do CIVA"' : ''}>${ivaLabel}</span>
                  ${
                    prod.trackStock
                      ? `<span class="@sm:hidden inline-flex items-center gap-1"><span aria-hidden="true">·</span>${renderCardStockMeta(prod)}</span>`
                      : ''
                  }
                </span>
              </span>
              ${
                showStockColumn
                  ? `<span class="hidden @sm:block w-20 text-right shrink-0 truncate">${renderListStockCell(prod)}</span>`
                  : ''
              }
              <span
                ${prod.ivaRate === 0 ? 'title="Isento de IVA (0%) — Art.º 12.º do CIVA"' : ''}
                class="hidden @lg:block w-14 text-center shrink-0 text-[11px] font-mono tabular-nums ${prod.ivaRate === 0 ? 'text-emerald-700 font-medium' : 'text-slate-600'}"
              >${ivaLabel}</span>
              <span class="w-24 @sm:w-28 text-right shrink-0 font-mono tabular-nums whitespace-nowrap flex items-center justify-end gap-1">
                <span class="text-xs font-semibold text-slate-900">${formatKzNumber(prod.price)} Kz</span>
                ${
                  inCart
                    ? `<span class="text-[11px] font-bold text-blue-600">×${inCart.qty}</span>`
                    : ''
                }
              </span>
            </button>
          `;
        })
        .join('')}
    </div>
  `;
}
