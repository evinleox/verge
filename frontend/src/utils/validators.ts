import type { Lang } from '../types';

export const PASSCODE_REGEX = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6}$/;
export const NUMERIC_ID_REGEX = /^\d+$/;
export const PASSWORD_POLICY_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
export const DOMAIN_REGEX = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z]{2,})+$/;

export function toWorkEmail(account: string, domain: string): string {
  return `${account}@${domain}`;
}

export function generateAlphanumeric(length: number, upperOnly = false): string {
  const letters = upperOnly
    ? 'ABCDEFGHJKLMNPQRSTUVWXYZ'
    : 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = letters + digits;
  const chars = [
    letters[Math.floor(Math.random() * letters.length)],
    digits[Math.floor(Math.random() * digits.length)],
  ];
  for (let i = 2; i < length; i++) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function detectDefaultLang(): Lang {
  const saved = localStorage.getItem('verge_lang');
  if (saved === 'en' || saved === 'zh' || saved === 'ja') return saved;
  return 'en';
}
