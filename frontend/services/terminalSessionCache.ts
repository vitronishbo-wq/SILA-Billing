const TERMINAL_SESSION_KEY = 'sila_terminal_session_unlock_v1';
const TOUCH_THROTTLE_MS = 5_000;

interface TerminalSessionSnapshot {
  companyId: string;
  memberId: string;
  unlockedAtMs: number;
  lastActivityMs: number;
}

let lastTouchWriteMs = 0;

function getSessionStorageSafe(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function saveTerminalSessionUnlock(companyId: string, memberId: string): void {
  if (!companyId || !memberId) return;
  const storage = getSessionStorageSafe();
  if (!storage) return;
  const now = Date.now();
  lastTouchWriteMs = now;
  const payload: TerminalSessionSnapshot = {
    companyId,
    memberId,
    unlockedAtMs: now,
    lastActivityMs: now,
  };
  try {
    storage.setItem(TERMINAL_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota/security errors
  }
}

export function touchTerminalSessionUnlock(companyId: string, memberId: string): void {
  if (!companyId || !memberId) return;
  const now = Date.now();
  if (now - lastTouchWriteMs < TOUCH_THROTTLE_MS) return;
  const storage = getSessionStorageSafe();
  if (!storage) return;
  lastTouchWriteMs = now;
  try {
    const raw = storage.getItem(TERMINAL_SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<TerminalSessionSnapshot>;
    if (parsed.companyId !== companyId || parsed.memberId !== memberId) return;
    storage.setItem(
      TERMINAL_SESSION_KEY,
      JSON.stringify({
        companyId,
        memberId,
        unlockedAtMs: typeof parsed.unlockedAtMs === 'number' ? parsed.unlockedAtMs : now,
        lastActivityMs: now,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export function readTerminalSessionUnlock(
  companyId: string,
  inactivityLockMinutes = 10
): string | null {
  if (!companyId) return null;
  const storage = getSessionStorageSafe();
  if (!storage) return null;
  try {
    const raw = storage.getItem(TERMINAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TerminalSessionSnapshot>;
    if (
      !parsed ||
      parsed.companyId !== companyId ||
      typeof parsed.memberId !== 'string' ||
      !parsed.memberId ||
      typeof parsed.lastActivityMs !== 'number'
    ) {
      storage.removeItem(TERMINAL_SESSION_KEY);
      return null;
    }
    const maxIdleMs = Math.max(1, Number(inactivityLockMinutes || 10)) * 60_000;
    if (Date.now() - parsed.lastActivityMs >= maxIdleMs) {
      storage.removeItem(TERMINAL_SESSION_KEY);
      return null;
    }
    return parsed.memberId;
  } catch {
    return null;
  }
}

export function clearTerminalSessionUnlock(): void {
  lastTouchWriteMs = 0;
  const storage = getSessionStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(TERMINAL_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}
