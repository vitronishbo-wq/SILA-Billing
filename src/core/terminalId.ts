const TERMINAL_DEVICE_STORAGE_KEY = 'sila_terminal_device_id_v1';
let fallbackEphemeralDeviceId = '';
let monotonicIdCounter = 0;

/**
 * Garante um identificador estável por dispositivo/navegador para rastrear origem
 * e eliminar colisões de IDs entre terminais offline.
 */
export function getOrCreateTerminalDeviceId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(TERMINAL_DEVICE_STORAGE_KEY);
      if (existing && /^[a-zA-Z0-9_-]{6,32}$/.test(existing)) {
        return existing;
      }
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.slice(0, 10);
      const generated = `term_${rand}`;
      window.localStorage.setItem(TERMINAL_DEVICE_STORAGE_KEY, generated);
      return generated;
    }
  } catch {
    // Fallback em memória caso localStorage esteja bloqueado
  }
  if (!fallbackEphemeralDeviceId) {
    fallbackEphemeralDeviceId = `term_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }
  return fallbackEphemeralDeviceId;
}

/**
 * Gera identificadores únicos à prova de colisão mesmo em emissões no mesmo milissegundo
 * ou entre múltiplos terminais/abas offline.
 */
export function generateUniqueEntityId(prefix: string, deviceId?: string): string {
  const cleanPrefix =
    String(prefix || 'rec')
      .replace(/[^a-zA-Z0-9_]/g, '')
      .slice(0, 16) || 'rec';
  const cleanDev = String(deviceId || getOrCreateTerminalDeviceId())
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-6);
  monotonicIdCounter = (monotonicIdCounter + 1) % 1_000_000;
  const seqTag = monotonicIdCounter.toString(36).padStart(2, '0');
  const uuidChunk =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : `${Math.random().toString(36).slice(2, 6)}${Math.random().toString(36).slice(2, 6)}`;
  return `${cleanPrefix}_${Date.now()}_${cleanDev}_${seqTag}${uuidChunk}`;
}
