import { describe, expect, it } from 'vitest';
import {
  classifyContent,
  formatRemaining,
  isExpired,
  looksSensitive,
  luhnValid,
} from './sensitive';

describe('classifyContent', () => {
  it('classifies urls, emails, and plain text', () => {
    expect(classifyContent('https://example.com/docs')).toBe('url');
    expect(classifyContent('  http://localhost:3000  ')).toBe('url');
    expect(classifyContent('alice@example.com')).toBe('email');
    expect(classifyContent('Shopping list: milk, bread')).toBe('text');
  });
});

describe('looksSensitive', () => {
  it('blocks OTPs, passwords, API keys, JWTs, private keys, and cards', () => {
    expect(looksSensitive('483920')).toBe(true);
    expect(looksSensitive('Your verification code is 123456')).toBe(true);
    expect(looksSensitive('password: hunter2')).toBe(true);
    expect(looksSensitive('sk_live_abcdefghijklmnop')).toBe(true);
    expect(looksSensitive('-----BEGIN RSA PRIVATE KEY-----')).toBe(true);
    expect(looksSensitive('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123def')).toBe(true);
    expect(looksSensitive('4111 1111 1111 1111')).toBe(true);
  });

  it('allows normal text, URLs, and emails', () => {
    expect(looksSensitive('Meeting notes from Tuesday standup')).toBe(false);
    expect(looksSensitive('https://example.com/article')).toBe(false);
    expect(looksSensitive('contact@example.com')).toBe(false);
    expect(looksSensitive('')).toBe(false);
  });

  it('validates Luhn checksum accurately', () => {
    expect(luhnValid('4111111111111111')).toBe(true);
    expect(luhnValid('4111111111111112')).toBe(false);
    expect(luhnValid('12345')).toBe(false);
  });
});

describe('expiry helpers', () => {
  it('detects expired items and formats remaining duration', () => {
    const now = Date.parse('2026-12-27T12:00:00Z');
    expect(isExpired('2026-12-27T11:59:59Z', now)).toBe(true);
    expect(isExpired('2026-12-27T12:00:01Z', now)).toBe(false);
    expect(formatRemaining('2026-12-27T11:59:00Z', now)).toBe('Expired');
    expect(formatRemaining('2026-12-27T12:30:00Z', now)).toBe('30m left');
    expect(formatRemaining('2026-12-27T18:00:00Z', now)).toBe('6h left');
    expect(formatRemaining('2027-01-11T12:00:00Z', now)).toBe('15d left');
  });
});
