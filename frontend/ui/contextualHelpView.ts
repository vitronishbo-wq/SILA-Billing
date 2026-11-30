import { ICONS } from './icons';
import type { VoiceGuidanceCapability } from './voiceGuidance';

export const FIRST_SALE_GUIDE_DISMISSED_KEY = 'sila_first_sale_guide_dismissed_v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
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

export function readFirstSaleGuideDismissed(storage?: StorageLike | null): boolean {
  const store = storage !== undefined ? storage : getDefaultStorage();
  try {
    return store?.getItem(FIRST_SALE_GUIDE_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeFirstSaleGuideDismissed(
  dismissed: boolean,
  storage?: StorageLike | null
): void {
  const store = storage !== undefined ? storage : getDefaultStorage();
  try {
    store?.setItem(FIRST_SALE_GUIDE_DISMISSED_KEY, dismissed ? '1' : '0');
  } catch {
    // Ignore storage write errors
  }
}

export function buildFirstUseSpeechScript(params: {
  productsCount: number;
  isDesktop: boolean;
}): string {
  if (params.productsCount === 0) {
    return 'Primeiro uso. Cadastre ou importe os seus artigos antes de iniciar a primeira venda.';
  }
  return params.isDesktop
    ? 'Primeira venda em três passos. Passo 1: clique num artigo à esquerda. Passo 2: confirme o cliente e a forma de pagamento. Passo 3: clique em Concluir ou Emitir e Imprimir.'
    : 'Primeira venda em três passos. Passo 1: toque em Vender e adicione os artigos. Passo 2: toque em Ir para pagamento. Passo 3: confirme o valor recebido e conclua a venda.';
}

export function renderFirstUseGuidanceStrip(params: {
  context: 'DESKTOP_POS' | 'MOBILE_HOME' | 'MOBILE_SALE';
  productsCount: number;
  invoicesCount: number;
  dismissed: boolean;
  canManageCatalog?: boolean;
  voiceSupported?: boolean;
  isSpeakingVoice?: boolean;
}): string {
  const {
    context,
    productsCount,
    invoicesCount,
    dismissed,
    canManageCatalog,
    voiceSupported,
    isSpeakingVoice,
  } = params;
  if (invoicesCount > 0 || dismissed) return '';

  const voiceBtnDesktop = voiceSupported
    ? `<button
        type="button"
        data-action="${isSpeakingVoice ? 'stop-voice-guide' : 'speak-first-sale-guide'}"
        aria-label="${isSpeakingVoice ? 'Parar leitura por voz' : 'Ouvir orientação por voz'}"
        class="h-7 px-2 rounded-md border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
      >${isSpeakingVoice ? ICONS.volumeX : ICONS.volume2}<span>${isSpeakingVoice ? 'Parar' : 'Ouvir'}</span></button>`
    : '';

  const voiceBtnMobile = voiceSupported
    ? `<button
        type="button"
        data-action="${isSpeakingVoice ? 'stop-voice-guide' : 'speak-first-sale-guide'}"
        aria-label="${isSpeakingVoice ? 'Parar leitura por voz' : 'Ouvir orientação por voz'}"
        class="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-blue-300 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
      >${isSpeakingVoice ? ICONS.volumeX : ICONS.volume2}<span>${isSpeakingVoice ? 'Parar' : 'Ouvir'}</span></button>`
    : '';

  if (context === 'DESKTOP_POS') {
    const headline =
      productsCount === 0
        ? 'Primeiro uso: cadastre ou importe os seus artigos para começar a vender.'
        : 'Primeira venda em 3 passos: 1) Clique num artigo à esquerda · 2) Confirme o pagamento em baixo · 3) Clique em Concluir ou Emitir e Imprimir.';

    return `
      <div
        role="region"
        aria-label="Orientação inicial opcional"
        class="px-3 py-2 bg-blue-50/90 border-b border-blue-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800 shrink-0"
      >
        <div class="flex items-center gap-2 min-w-0">
          <span class="text-blue-700 shrink-0">${ICONS.helpCircle}</span>
          <span class="font-medium leading-snug">${headline}</span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          ${
            productsCount === 0 && canManageCatalog
              ? `<button
                  type="button"
                  data-action="open-quick-onboarding-wizard"
                  class="h-7 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold whitespace-nowrap"
                >Configurar (&lt; 10 min)</button>`
              : ''
          }
          ${voiceBtnDesktop}
          <button
            type="button"
            data-action="open-contextual-help"
            class="h-7 px-2 rounded-md border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 text-[11px] font-semibold whitespace-nowrap"
          >Guia rápido</button>
          <button
            type="button"
            data-action="dismiss-first-sale-guide"
            aria-label="Dispensar orientação inicial"
            class="h-7 px-2 rounded-md text-slate-600 hover:text-slate-900 hover:bg-blue-100/70 text-[11px] font-medium whitespace-nowrap"
          >Dispensar</button>
        </div>
      </div>
    `;
  }

  // MOBILE_HOME ou MOBILE_SALE (tema escuro operacional)
  const mobileText =
    productsCount === 0
      ? 'Primeiros passos: registe ou importe os seus artigos antes da primeira venda.'
      : context === 'MOBILE_HOME'
        ? 'Primeira venda em 3 passos: 1. Toque em VENDER · 2. Adicione artigos · 3. Receba e conclua.'
        : 'Como concluir: 1. Adicione artigos · 2. Toque em IR PARA PAGAMENTO · 3. Confirme e conclua.';

  return `
    <div
      role="region"
      aria-label="Orientação inicial opcional"
      class="bg-blue-950/55 border border-blue-800/70 rounded-2xl p-3 flex flex-col gap-2 text-xs text-slate-100"
    >
      <div class="flex items-start gap-2">
        <span class="text-blue-300 shrink-0 mt-0.5">${ICONS.helpCircle}</span>
        <p class="leading-relaxed text-slate-100 flex-1">${mobileText}</p>
      </div>
      <div class="flex flex-wrap items-center justify-end gap-2">
        ${
          productsCount === 0 && canManageCatalog
            ? `<button
                type="button"
                data-action="open-quick-onboarding-wizard"
                class="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap"
              >Configurar</button>`
            : ''
        }
        ${voiceBtnMobile}
        <button
          type="button"
          data-action="open-contextual-help"
          class="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-blue-300 text-xs font-semibold whitespace-nowrap"
        >Ver ajuda</button>
        <button
          type="button"
          data-action="dismiss-first-sale-guide"
          class="h-9 px-3 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
        >Entendi</button>
      </div>
    </div>
  `;
}

interface HelpTopic {
  title: string;
  summary: string;
  steps: string[];
  shortcuts?: { key: string; desc: string }[];
}

export function resolveContextualHelpTopic(contextKey: string): HelpTopic {
  switch (contextKey) {
    case 'NEW_POS':
    case 'NEW_A4':
    case 'SALE':
      return {
        title: 'Ajuda · Fazer uma venda (POS e A4)',
        summary: 'Tudo fica guardado neste terminal mesmo sem ligação à internet.',
        steps: [
          'Pesquise ou toque num artigo para o colocar na venda. Use os botões + e - para acertar a quantidade.',
          'Se precisar de factura com nome e NIF, seleccione ou cadastre o cliente em cima. Caso contrário, mantenha Consumidor Final.',
          'Escolha a forma de pagamento (Dinheiro, Multicaixa, Transferência, Crédito ou Combinado) e confira o troco ou valor recebido.',
          'Toque em «Concluir (sem imprimir)» para guardar apenas no sistema, ou «Emitir e Imprimir» para abrir logo o talão ou A4.',
        ],
        shortcuts: [
          { key: 'F2 ou /', desc: 'Ir directamente para a pesquisa de artigos' },
          { key: 'F4 ou Ctrl+Enter', desc: 'Concluir a venda actual' },
          { key: 'Esc', desc: 'Limpar pesquisa ou fechar janelas abertas' },
        ],
      };

    case 'PRODUCTS':
      return {
        title: 'Ajuda · Catálogo de artigos e stock',
        summary: 'Gira preços, taxa de IVA (14% ou Isento) e quantidades disponíveis.',
        steps: [
          'Use «+ Novo Artigo» para registar um produto ou serviço individual com código e preço de venda.',
          'Se já tiver uma lista grande, use «Importar Excel / CSV» para carregar centenas ou milhares de artigos com pré-visualização antes de gravar.',
          'Active «Controlar stock» nos produtos físicos para acompanhar entradas, saídas automáticas nas vendas e alertas de reposição.',
        ],
        shortcuts: [{ key: 'F2', desc: 'Pesquisar artigos no catálogo' }],
      };

    case 'CUSTOMERS':
      return {
        title: 'Ajuda · Clientes e conta corrente',
        summary: 'Registe clientes habituais, empresas com NIF e limites de crédito.',
        steps: [
          'Toque em «+ Novo Cliente» para cadastrar Particular, Empresa (com NIF e morada) ou Cliente Estrangeiro.',
          'Clientes com vendas a crédito ou pagamento parcial aparecem com saldo em dívida para cobrança por WhatsApp ou liquidação.',
        ],
        shortcuts: [{ key: 'F2', desc: 'Pesquisar cliente por nome, NIF ou telefone' }],
      };

    case 'HISTORY':
    case 'DOCS':
      return {
        title: 'Ajuda · Documentos emitidos e reimpressão',
        summary: 'Consulte facturas, recibos, proformas e notas de crédito.',
        steps: [
          'Procure qualquer documento pelo número, nome do cliente ou NIF.',
          'Pode reimprimir em Talão 80mm ou A4, ou enviar o PDF directamente para o WhatsApp do cliente.',
          'Em caso de erro ou devolução, use «Troca / Devolução» ou anule o documento com justificação registada para o SAF-T.',
        ],
        shortcuts: [{ key: 'F2', desc: 'Pesquisar no histórico de documentos' }],
      };

    case 'CASH':
      return {
        title: 'Ajuda · Caixa, trocos e fecho de turno',
        summary: 'Controle o dinheiro esperado na gaveta desde a abertura até ao fecho.',
        steps: [
          'Abra o turno indicando o fundo inicial (trocos na gaveta).',
          'Registe reforços (entradas de troco) ou sangrias (retiradas para cofre) sempre que mexer no numerário.',
          'No fim do dia, conte o dinheiro físico e feche a caixa para apurar imediatamente qualquer diferença entre esperado e contado.',
        ],
      };

    case 'PURCHASES':
      return {
        title: 'Ajuda · Compras a fornecedores',
        summary: 'Registe compras de mercadoria para actualizar stock e contas a pagar.',
        steps: [
          'Escolha o fornecedor, adicione os artigos comprados e confirme o custo unitário.',
          'Ao confirmar, o stock dos artigos aumenta automaticamente e o saldo a pagar fica registado.',
        ],
      };

    case 'FINANCE':
    case 'INDICATORS':
      return {
        title: 'Ajuda · Finanças e inteligência comercial',
        summary: 'Respostas imediatas sobre vendas, recebimentos, margens e stock.',
        steps: [
          'Consulte quanto vendeu, quanto já entrou efectivamente e quanto falta receber de clientes.',
          'Acompanhe artigos mais vendidos, produtos a acabar e margem estimada (quando o custo de aquisição está preenchido).',
        ],
      };

    case 'ACCOUNTANT':
      return {
        title: 'Ajuda · Modo Contabilista e SAF-T (AO)',
        summary: 'Organização mensal preparada para fecho contabilístico e AGT.',
        steps: [
          'Seleccione o mês e o ano pretendidos para gerar mapas de IVA, retenções, anulados e rectificados.',
          'Exporte o ficheiro SAF-T (AO) XML validado ou descarregue o pacote mensal organizado num único clique.',
        ],
      };

    case 'SETTINGS':
      return {
        title: 'Ajuda · Ficha da empresa, séries e impressora',
        summary: 'Configure dados fiscais, logótipo, formato padrão e séries de numeração.',
        steps: [
          'Preencha nome, NIF e morada para que saiam correctamente nos talões 80mm e facturas A4.',
          'Use o assistente «Entrada Rápida (< 10 min)» se quiser importar artigos, clientes e testar a impressora passo a passo.',
        ],
      };

    case 'SYNC':
      return {
        title: 'Ajuda · Funcionamento offline e sincronização',
        summary: 'Pode vender sempre sem internet; nada se perde.',
        steps: [
          'Todas as vendas emitidas sem ligação ficam guardadas no terminal com numeração única.',
          'Quando houver internet e sessão iniciada, o sistema envia os documentos pendentes sem duplicar vendas.',
        ],
      };

    default:
      return {
        title: 'Ajuda · Como usar o SILA-Billing',
        summary: 'Sistema preparado para balcão rápido, loja e telemóvel, mesmo sem internet.',
        steps: [
          'Toque em «Vender» para registar uma venda em segundos.',
          'Use «Produtos» e «Clientes» para gerir preços, stock e contas correntes.',
          'Consulte «Documentos» para reimprimir ou enviar PDF por WhatsApp sem o cliente precisar de instalar nada.',
        ],
      };
  }
}

export function buildContextualHelpSpeechScript(params: {
  contextKey: string;
  isOnline: boolean;
}): string {
  const topic = resolveContextualHelpTopic(params.contextKey);
  const stepsText = topic.steps
    .map((step, idx) => `Passo ${idx + 1}. ${step}`)
    .join(' ');
  const offlineSuffix = params.isOnline
    ? 'Ligação activa. Os dados continuam protegidos localmente.'
    : 'Sem internet neste momento. Pode continuar a vender normalmente.';
  return `${topic.title}. ${topic.summary} ${stepsText} ${offlineSuffix}`;
}

export function renderContextualHelpModal(params: {
  contextKey: string;
  isOnline: boolean;
  invoicesCount: number;
  productsCount: number;
  firstSaleGuideDismissed: boolean;
  isDesktop: boolean;
  voiceCapability?: VoiceGuidanceCapability;
  isSpeakingVoice?: boolean;
  voiceStatusError?: string | null;
}): string {
  const topic = resolveContextualHelpTopic(params.contextKey);
  const voiceCap = params.voiceCapability;

  return `
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sila-contextual-help-title"
      class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div class="w-full max-w-lg bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div class="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-blue-700 shrink-0">${ICONS.helpCircle}</span>
            <h2 id="sila-contextual-help-title" class="text-sm font-bold text-slate-900 truncate">
              ${topic.title}
            </h2>
          </div>
          <button
            type="button"
            data-action="close-contextual-help"
            aria-label="Fechar ajuda"
            class="h-9 w-9 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center shrink-0"
          >${ICONS.close}</button>
        </div>

        <div class="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs text-slate-700 leading-relaxed">
          <p class="text-slate-700 font-medium bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
            ${topic.summary}
          </p>

          <ol class="space-y-2.5">
            ${topic.steps
              .map(
                (step, idx) => `
                  <li class="flex items-start gap-2.5">
                    <span class="h-6 w-6 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">${idx + 1}</span>
                    <span class="pt-0.5 text-slate-800">${step}</span>
                  </li>
                `
              )
              .join('')}
          </ol>

          ${
            params.isDesktop && topic.shortcuts && topic.shortcuts.length > 0
              ? `<div class="pt-2 border-t border-slate-200 space-y-1.5">
                  <div class="text-[11px] font-semibold uppercase tracking-wide text-slate-600">Atalhos rápidos de teclado</div>
                  <div class="space-y-1">
                    ${topic.shortcuts
                      .map(
                        (s) => `
                          <div class="flex items-center justify-between gap-3 py-1">
                            <span class="text-slate-700">${s.desc}</span>
                            <kbd class="px-2 py-0.5 rounded border border-slate-300 bg-slate-100 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap shrink-0">${s.key}</kbd>
                          </div>
                        `
                      )
                      .join('')}
                  </div>
                </div>`
              : ''
          }

          <div class="p-2.5 rounded-lg border ${
            params.isOnline
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              : 'border-amber-200 bg-amber-50/80 text-amber-900'
          } text-[11px] flex items-center gap-2">
            <span class="shrink-0">${params.isOnline ? ICONS.check : ICONS.cloudOff}</span>
            <span>
              ${
                params.isOnline
                  ? 'Ligação activa. Os dados continuam protegidos localmente mesmo se a internet falhar.'
                  : 'Sem internet neste momento. Pode continuar a vender normalmente; tudo fica guardado neste terminal.'
              }
            </span>
          </div>

          ${
            voiceCap
              ? `<div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-700 flex items-center justify-between gap-2">
                  <span class="leading-snug">
                    ${
                      voiceCap.supported
                        ? voiceCap.offlineLocalPortugueseReady
                          ? 'Leitura por voz opcional pronta neste terminal (sem reprodução automática nem dependência de rede).'
                          : 'Leitura por voz opcional do sistema disponível sob pedido (sem reprodução automática).'
                        : voiceCap.reasonIfUnavailable ||
                          'Leitura por voz indisponível neste dispositivo ou navegador.'
                    }
                  </span>
                  ${
                    voiceCap.supported
                      ? `<button
                          type="button"
                          data-action="${params.isSpeakingVoice ? 'stop-voice-guide' : 'speak-contextual-help'}"
                          class="h-8 px-3 rounded-lg border ${
                            params.isSpeakingVoice
                              ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                              : 'border-blue-300 bg-white text-blue-700 hover:bg-blue-50'
                          } text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          ${params.isSpeakingVoice ? ICONS.volumeX : ICONS.volume2}
                          <span>${params.isSpeakingVoice ? 'Parar leitura' : 'Ouvir ajuda'}</span>
                        </button>`
                      : ''
                  }
                </div>`
              : ''
          }
          ${
            params.voiceStatusError
              ? `<div role="alert" class="p-2 rounded-lg border border-amber-200 bg-amber-50 text-[11px] text-amber-900">
                  ${params.voiceStatusError}
                </div>`
              : ''
          }
        </div>

        <div class="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div class="flex items-center gap-2">
            ${
              params.productsCount === 0
                ? `<button
                    type="button"
                    data-action="open-quick-onboarding-wizard"
                    class="h-9 px-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 text-xs font-semibold whitespace-nowrap"
                  >Assistente de início (&lt; 10 min)</button>`
                : params.invoicesCount === 0 && params.firstSaleGuideDismissed
                  ? `<button
                      type="button"
                      data-action="reset-first-sale-guide"
                      class="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium whitespace-nowrap"
                    >Mostrar guia de 1.ª venda</button>`
                  : ''
            }
          </div>
          <button
            type="button"
            data-action="close-contextual-help"
            class="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
          >Fechar ajuda</button>
        </div>
      </div>
    </div>
  `;
}
