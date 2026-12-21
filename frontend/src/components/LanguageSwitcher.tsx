import React from 'react';
import type { Lang } from '../types';

interface LanguageSwitcherProps {
  lang: Lang;
  onChange: (lang: Lang) => void;
}

const LANGS: { code: Lang; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'zh', label: '中' },
  { code: 'ja', label: '日' },
];

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ lang, onChange }) => {
  return (
    <div className="seg-shell flex items-center text-xs shrink-0" role="group" aria-label="Language">
      {LANGS.map((item) => {
        const active = lang === item.code;
        return (
          <button
            key={item.code}
            type="button"
            onClick={() => onChange(item.code)}
            className={`px-2.5 py-0.5 cursor-pointer font-medium transition-all ${
              active ? 'seg-active' : ''
            }`}
            style={{ color: active ? 'var(--red-primary)' : 'var(--ink-secondary)' }}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
};
