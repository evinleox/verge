import React, { useState } from 'react';
import type { Lang, User } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { PASSWORD_POLICY_REGEX } from '../utils/validators';
import { LanguageSwitcher } from './LanguageSwitcher';

interface ForcePasswordViewProps {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  user: User;
  onBack: () => void;
  onComplete: (newPassword: string) => void;
}

export const ForcePasswordView: React.FC<ForcePasswordViewProps> = ({
  lang,
  onLangChange,
  user,
  onBack,
  onComplete,
}) => {
  const t = TRANSLATIONS[lang];
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!PASSWORD_POLICY_REGEX.test(p1)) {
      setError(t.errPwdPolicy);
      return;
    }
    if (p1 !== p2) {
      setError(t.errPwdMismatch);
      return;
    }
    if (user.password && p1 === user.password) {
      setError(t.errPwdSame);
      return;
    }
    onComplete(p1);
  };

  return (
    <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
      <form onSubmit={handleSubmit} className="w-full max-w-sm apple-card p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span
              className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium mb-2"
              style={{ background: 'var(--red-tint)', color: 'var(--red-primary)' }}
            >
              {t.securityBadge}
            </span>
            <h2 className="text-base font-semibold tracking-tight">{t.forcePwdTitle}</h2>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
              {t.forcePwdDesc(user.account, user.name)}
            </p>
          </div>
          <LanguageSwitcher lang={lang} onChange={onLangChange} />
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
              {t.newPwdLabel}
            </label>
            <input
              type="password"
              value={p1}
              onChange={(e) => setP1(e.target.value)}
              className="apple-input w-full px-3.5 py-2.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
              {t.confirmPwdLabel}
            </label>
            <input
              type="password"
              value={p2}
              onChange={(e) => setP2(e.target.value)}
              className="apple-input w-full px-3.5 py-2.5 text-xs font-mono"
            />
          </div>
          {error && (
            <div className="text-xs pl-1" style={{ color: 'var(--red-primary)' }}>
              {error}
            </div>
          )}
          <div className="pt-1 flex items-center gap-2">
            <button type="button" onClick={onBack} className="btn-soft-pill px-4 py-2 text-xs font-medium cursor-pointer">
              {t.backToLogin}
            </button>
            <button type="submit" className="btn-red-pill flex-1 py-2 text-xs font-semibold cursor-pointer">
              {t.savePwdContinue}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
