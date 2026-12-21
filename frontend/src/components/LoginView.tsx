import React, { useState } from 'react';
import type { Lang, User } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { USE_MOCK } from '../api/client';
import { LanguageSwitcher } from './LanguageSwitcher';

interface LoginViewProps {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  users: User[];
  onLogin: (account: string, password: string) => Promise<string | null> | string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({ lang, onLangChange, users, onLogin }) => {
  const t = TRANSLATIONS[lang];
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = await onLogin(account.trim(), password);
    setError(err);
  };

  const quickFill = (targetAccount: string) => {
    const found = users.find((u) => u.account === targetAccount);
    if (!found) return;
    setAccount(found.account);
    setPassword(found.password || '');
    setError(null);
  };

  return (
    <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center text-white font-semibold text-sm shadow-sm"
              style={{ background: 'var(--red-primary)' }}
            >
              V
            </div>
            <div>
              <div className="text-base font-semibold tracking-tight">VERGE</div>
              <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                {t.brandSubtitle}
              </div>
            </div>
          </div>
          <LanguageSwitcher lang={lang} onChange={onLangChange} />
        </div>

        <form onSubmit={handleSubmit} className="apple-card p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight">{t.loginTitle}</h2>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
              {t.loginSubtitle}
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
                {t.accountLabel}
              </label>
              <input
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                className="apple-input w-full px-3.5 py-2.5 text-xs font-mono"
                placeholder="10001 / admin"
                autoComplete="username"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
                {t.passwordLabel}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="apple-input w-full px-3.5 py-2.5 text-xs font-mono"
                placeholder="••••••••"
                autoComplete="current-password"
              />
            </div>
            {error && (
              <div className="text-xs pl-1" style={{ color: 'var(--red-primary)' }}>
                {error}
              </div>
            )}
            <button type="submit" className="btn-red-pill w-full py-2.5 text-xs font-semibold cursor-pointer mt-1">
              {t.signInBtn}
            </button>
          </div>
        </form>

        {USE_MOCK && (
          <div className="apple-card p-4 space-y-2">
            <div className="text-xs font-medium px-1" style={{ color: 'var(--ink-muted)' }}>
              {t.demoHint}
            </div>
            <div className="space-y-1.5 text-xs">
              <button
                type="button"
                onClick={() => quickFill('admin')}
                className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between cursor-pointer text-left transition-colors hover:bg-neutral-100"
                style={{ background: 'var(--bg-canvas)' }}
              >
                <span>
                  <strong className="font-mono" style={{ color: 'var(--red-primary)' }}>admin</strong> · Admin
                </span>
                <span style={{ color: 'var(--ink-muted)' }}>{t.demoAdminDesc}</span>
              </button>
              <button
                type="button"
                onClick={() => quickFill('10001')}
                className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between cursor-pointer text-left transition-colors hover:bg-neutral-100"
                style={{ background: 'var(--bg-canvas)' }}
              >
                <span>
                  <strong className="font-mono">10001</strong> · Lin Mo
                </span>
                <span style={{ color: 'var(--ink-muted)' }}>{t.demoLeadDesc}</span>
              </button>
              <button
                type="button"
                onClick={() => quickFill('10108')}
                className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between cursor-pointer text-left transition-colors hover:bg-neutral-100"
                style={{ background: 'var(--bg-canvas)' }}
              >
                <span>
                  <strong className="font-mono">10108</strong> · Zhou Ning
                </span>
                <span style={{ color: 'var(--red-primary)' }}>{t.demoFirstLoginDesc}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
