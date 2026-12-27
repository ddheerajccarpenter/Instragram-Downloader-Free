// Conservative client-side mirror of Postgres `private.looks_sensitive()`.
// The backend remains authoritative and re-validates every item on upload.

export type ContentType = 'text' | 'url' | 'email';

export function classifyContent(content: string): ContentType {
  const trimmed = content.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return 'url';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'email';
  return 'text';
}

export function luhnValid(digits: string): boolean {
  if (digits.length < 12 || !/^[0-9]+$/.test(digits)) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (alt) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function looksSensitive(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  if (/^[0-9]{4,8}$/.test(trimmed)) return true;
  if (/(one[- ]time|verification code|verify code|passcode|security code|2fa code|auth code|login code|\botp\b)/.test(lower)) {
    return true;
  }
  if (/\b(code|pin)\b/.test(lower) && /[0-9]{4,8}/.test(lower) && trimmed.length < 160) {
    return true;
  }
  if (
    /(password|passwd|pass phrase|passphrase|secret key|client secret|api[ _-]?key|access[ _-]?token|refresh[ _-]?token|auth[ _-]?token|bearer [a-z0-9._-]{10,}|authorization:|private key|seed phrase|recovery phrase|recovery code|backup code)/.test(
      lower,
    )
  ) {
    return true;
  }
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(trimmed)) return true;
  if (/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/.test(trimmed)) return true;
  if (/(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}/.test(trimmed)) return true;
  if (/(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/.test(trimmed) || /github_pat_[A-Za-z0-9_]{20,}/.test(trimmed)) {
    return true;
  }
  if (/AKIA[0-9A-Z]{16}/.test(trimmed)) return true;
  if (/AIza[0-9A-Za-z_-]{30,}/.test(trimmed)) return true;
  if (/xox[baprs]-[0-9A-Za-z-]{10,}/.test(trimmed)) return true;
  if (/glpat-[A-Za-z0-9_-]{16,}/.test(trimmed)) return true;
  if (/(cvv|cvc|card number|credit card|debit card|routing number|account number|sort code|ifsc|iban|swift code|upi id|bank account)/.test(lower)) {
    return true;
  }
  if (/^[0-9][0-9 -]{11,25}[0-9]$/.test(trimmed)) {
    if (luhnValid(trimmed.replace(/[^0-9]/g, ''))) return true;
  }
  if (/[0-9]{4}([ -][0-9]{4}){2,3}/.test(trimmed)) return true;

  return false;
}

export function isExpired(expiresAt: string, nowMs = Date.now()): boolean {
  const ts = Date.parse(expiresAt);
  return !Number.isFinite(ts) || ts <= nowMs;
}

export function formatRemaining(expiresAt: string, nowMs = Date.now()): string {
  const diffMs = Date.parse(expiresAt) - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Expired';
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)}m left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h left`;
  const days = Math.floor(hours / 24);
  return `${days}d left`;
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const diffMs = nowMs - Date.parse(iso);
  if (!Number.isFinite(diffMs)) return '';
  if (diffMs < 45_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
