export interface VoiceDescriptorLike {
  lang?: string;
  name?: string;
  localService?: boolean;
  default?: boolean;
}

export interface SpeechSynthesisLike {
  getVoices?: () => VoiceDescriptorLike[];
  speak: (utterance: unknown) => void;
  cancel: () => void;
  speaking?: boolean;
}

export interface VoiceRuntimeEnv {
  speechSynthesis?: SpeechSynthesisLike;
  SpeechSynthesisUtterance?: new (text: string) => {
    lang: string;
    rate: number;
    pitch: number;
    voice?: unknown;
    onstart?: (() => void) | null;
    onend?: (() => void) | null;
    onerror?: ((event: unknown) => void) | null;
  };
}

export interface VoiceGuidanceCapability {
  supported: boolean;
  offlineLocalPortugueseReady: boolean;
  matchedVoiceLang: string | null;
  matchedVoiceName: string | null;
  reasonIfUnavailable?: string;
}

function resolveRuntimeEnv(env?: VoiceRuntimeEnv): VoiceRuntimeEnv {
  if (env) return env;
  if (typeof window === 'undefined') return {};
  return {
    speechSynthesis: (window as unknown as { speechSynthesis?: SpeechSynthesisLike }).speechSynthesis,
    SpeechSynthesisUtterance: (
      window as unknown as {
        SpeechSynthesisUtterance?: VoiceRuntimeEnv['SpeechSynthesisUtterance'];
      }
    ).SpeechSynthesisUtterance,
  };
}

function scoreVoice(voice: VoiceDescriptorLike): number {
  const lang = (voice.lang || '').toLowerCase();
  const isPt = lang === 'pt' || lang.startsWith('pt-') || lang.startsWith('pt_');
  if (!isPt) return voice.localService ? 1 : 0;

  let score = 100;
  if (voice.localService) score += 50;
  if (lang === 'pt-ao') score += 20;
  else if (lang === 'pt-pt') score += 15;
  else if (lang === 'pt-br') score += 10;
  if (voice.default) score += 2;
  return score;
}

export function selectPreferredPortugueseVoice(
  voices: VoiceDescriptorLike[]
): VoiceDescriptorLike | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const ptVoices = voices.filter((v) => {
    const lang = (v.lang || '').toLowerCase();
    return lang === 'pt' || lang.startsWith('pt-') || lang.startsWith('pt_');
  });
  if (ptVoices.length === 0) return null;
  return [...ptVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] || null;
}

export function detectVoiceGuidanceCapability(env?: VoiceRuntimeEnv): VoiceGuidanceCapability {
  const runtime = resolveRuntimeEnv(env);
  if (!runtime.speechSynthesis || !runtime.SpeechSynthesisUtterance) {
    return {
      supported: false,
      offlineLocalPortugueseReady: false,
      matchedVoiceLang: null,
      matchedVoiceName: null,
      reasonIfUnavailable:
        'Leitura por voz indisponível neste dispositivo ou navegador.',
    };
  }

  let voices: VoiceDescriptorLike[] = [];
  try {
    voices = runtime.speechSynthesis.getVoices ? runtime.speechSynthesis.getVoices() : [];
  } catch {
    voices = [];
  }

  const matched = selectPreferredPortugueseVoice(voices);
  const hasAnyLocalVoice = voices.some((v) => Boolean(v.localService));

  return {
    supported: true,
    offlineLocalPortugueseReady: Boolean(
      (matched && matched.localService) || (voices.length === 0 ? false : hasAnyLocalVoice && Boolean(matched))
    ),
    matchedVoiceLang: matched?.lang || null,
    matchedVoiceName: matched?.name || null,
  };
}

export function normalizeSpokenPortuguese(text: string): string {
  return (text || '')
    .replace(/\bPOS\b/g, 'balcão rápido')
    .replace(/\bSAF-T\b/gi, 'ficheiro fiscal SAF-T')
    .replace(/\bIVA\b/g, 'IVA')
    .replace(/\bNIF\b/g, 'número fiscal')
    .replace(/\s*·\s*/g, '. ')
    .replace(/[«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speakPortugueseGuidance(
  rawText: string,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (reason: string) => void;
  },
  env?: VoiceRuntimeEnv
): boolean {
  const text = normalizeSpokenPortuguese(rawText);
  if (!text) return false;

  const runtime = resolveRuntimeEnv(env);
  if (!runtime.speechSynthesis || !runtime.SpeechSynthesisUtterance) {
    callbacks?.onError?.('Leitura por voz indisponível neste dispositivo ou navegador.');
    return false;
  }

  try {
    runtime.speechSynthesis.cancel();
    const utterance = new runtime.SpeechSynthesisUtterance(text);

    let voices: VoiceDescriptorLike[] = [];
    try {
      voices = runtime.speechSynthesis.getVoices ? runtime.speechSynthesis.getVoices() : [];
    } catch {
      voices = [];
    }

    const matched = selectPreferredPortugueseVoice(voices);
    utterance.lang = matched?.lang || 'pt-PT';
    utterance.rate = 0.94;
    utterance.pitch = 1;
    if (matched) {
      utterance.voice = matched;
    }

    utterance.onstart = () => {
      callbacks?.onStart?.();
    };
    utterance.onend = () => {
      callbacks?.onEnd?.();
    };
    utterance.onerror = () => {
      callbacks?.onError?.(
        'Não foi possível reproduzir o áudio neste dispositivo. Verifique o volume ou as vozes instaladas no sistema.'
      );
    };

    runtime.speechSynthesis.speak(utterance);
    return true;
  } catch {
    callbacks?.onError?.('Leitura por voz indisponível neste dispositivo ou navegador.');
    return false;
  }
}

export function stopVoiceGuidance(env?: VoiceRuntimeEnv): void {
  const runtime = resolveRuntimeEnv(env);
  try {
    runtime.speechSynthesis?.cancel();
  } catch {
    // Ignore errors when clearing speech queue
  }
}
