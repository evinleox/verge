import React, { useState } from 'react';
import { Check, Copy, Globe, Plus, ShieldCheck, X } from 'lucide-react';
import type { AdminOrgSettings, Lang, User, UserRole } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { DOMAIN_REGEX, NUMERIC_ID_REGEX, generateAlphanumeric, toWorkEmail } from '../utils/validators';
import { LanguageSwitcher } from './LanguageSwitcher';

interface AdminViewProps {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  orgSettings: AdminOrgSettings;
  onUpdateDomain: (domain: string) => void;
  users: User[];
  onCreateUser: (account: string, name: string, role: Exclude<UserRole, 'admin'>, initialPassword: string) => Promise<string> | string;
  onUpdateUser: (account: string, name: string, role: Exclude<UserRole, 'admin'>) => Promise<void> | void;
  onResetPassword: (account: string) => Promise<string> | string;
  onDeleteUser: (account: string) => Promise<void> | void;
  onSignOut: () => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  lang,
  onLangChange,
  orgSettings,
  onUpdateDomain,
  users,
  onCreateUser,
  onUpdateUser,
  onResetPassword,
  onDeleteUser,
  onSignOut,
}) => {
  const t = TRANSLATIONS[lang];
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'lead' | 'dev'>('all');

  // Out-of-the-box Company Email Domain Config
  const [domainInput, setDomainInput] = useState(orgSettings.companyEmailDomain);
  const [domainError, setDomainError] = useState<string | null>(null);

  // User CRUD Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<string | null>(null);
  const [formAccount, setFormAccount] = useState('');
  const [formName, setFormName] = useState('');
  const [formRole, setFormRole] = useState<'dev' | 'lead'>('dev');
  const [formPassword, setFormPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // One-time credential reveal modal (never show plaintext passwords in table)
  const [revealCred, setRevealCred] = useState<{ account: string; name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSaveDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = domainInput.trim().toLowerCase().replace(/^@/, '');
    if (!DOMAIN_REGEX.test(cleaned)) {
      setDomainError(t.errInvalidDomain);
      return;
    }
    setDomainError(null);
    setDomainInput(cleaned);
    onUpdateDomain(cleaned);
  };

  const openCreateModal = () => {
    setEditingAccount(null);
    setFormAccount('');
    setFormName('');
    setFormRole('dev');
    setFormPassword(generateAlphanumeric(8, false));
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (u: User) => {
    setEditingAccount(u.account);
    setFormAccount(u.account);
    setFormName(u.name);
    setFormRole(u.role === 'lead' ? 'lead' : 'dev');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const acc = formAccount.trim();
    const name = formName.trim();
    if (!acc || !name) {
      setFormError(t.errFillAll);
      return;
    }
    if (!editingAccount) {
      if (!NUMERIC_ID_REGEX.test(acc)) {
        setFormError(t.errNumericId);
        return;
      }
      if (users.some((u) => u.account === acc)) {
        setFormError(t.errDupId);
        return;
      }
      const createdPwd = await onCreateUser(acc, name, formRole, formPassword);
      setCopied(false);
      setRevealCred({ account: acc, name, password: createdPwd });
    } else {
      await onUpdateUser(editingAccount, name, formRole);
    }
    setModalOpen(false);
  };

  const filteredUsers = users
    .filter((u) => u.role !== 'admin')
    .filter((u) => roleFilter === 'all' || u.role === roleFilter)
    .filter((u) => {
      const q = search.trim().toLowerCase();
      return !q || u.name.toLowerCase().includes(q) || u.account.includes(q);
    });

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Admin-only Topbar: ZERO code/repo navigation */}
      <header className="apple-glass h-14 shrink-0 flex items-center justify-between px-6">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-7 h-7 rounded-xl flex items-center justify-center text-white font-semibold text-xs shrink-0"
            style={{ background: 'var(--red-primary)' }}
          >
            V
          </div>
          <span className="text-sm font-semibold tracking-tight">VERGE</span>
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>/</span>
          <span className="text-xs font-medium truncate">{t.adminConsole}</span>
          <span
            className="hidden lg:inline px-2.5 py-0.5 rounded-full text-xs font-medium shrink-0"
            style={{ background: 'var(--red-tint)', color: 'var(--red-primary)' }}
          >
            {t.adminScopeBadge}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <LanguageSwitcher lang={lang} onChange={onLangChange} />
          <span className="font-mono text-xs font-semibold pl-2">admin</span>
          <button type="button" onClick={onSignOut} className="btn-soft-pill px-3.5 py-1.5 text-xs font-medium cursor-pointer">
            {t.signOut}
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-6">
        <div className="max-w-5xl mx-auto space-y-5">
          {/* Out-of-the-box Company Email Domain Card */}
          <form onSubmit={handleSaveDomain} className="apple-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                style={{ background: 'var(--red-tint)', color: 'var(--red-primary)' }}
              >
                <Globe size={17} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold tracking-tight">{t.domainCardTitle}</h2>
                <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                  {t.domainCardDesc}
                </p>
                {domainError && (
                  <p className="text-xs mt-1" style={{ color: 'var(--red-primary)' }}>
                    {domainError}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center apple-input px-3 py-2 text-xs font-mono">
                <span style={{ color: 'var(--ink-muted)' }}>@</span>
                <input
                  type="text"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder={t.domainPlaceholder}
                  className="bg-transparent focus:outline-none ml-1 w-40"
                />
              </div>
              <button type="submit" className="btn-red-pill px-4 py-2 text-xs font-semibold cursor-pointer shrink-0">
                {t.saveDomainBtn}
              </button>
            </div>
          </form>

          {/* Employee Directory Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">{t.adminHeading}</h1>
              <p className="text-xs mt-1" style={{ color: 'var(--ink-muted)' }}>
                {t.adminDesc(orgSettings.companyEmailDomain)}
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-red-pill px-5 py-2.5 text-xs font-semibold cursor-pointer shrink-0 inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>{t.addUserBtn.replace(/^\+\s*/, '')}</span>
            </button>
          </div>

          {/* Search & Role Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="apple-input w-full sm:w-72 px-4 py-2 text-xs"
              style={{ background: 'var(--bg-white)', boxShadow: 'var(--shadow-card)' }}
            />
            <div className="seg-shell flex items-center text-xs">
              {(['all', 'lead', 'dev'] as const).map((r) => {
                const active = roleFilter === r;
                const label = r === 'all' ? t.roleAll : r === 'lead' ? t.roleLead : t.roleDev;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`px-3.5 py-1 cursor-pointer font-medium ${active ? 'seg-active' : ''}`}
                    style={{ color: active ? 'var(--red-primary)' : 'var(--ink-secondary)' }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Users Table */}
          <div className="apple-card overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[760px]">
              <thead>
                <tr style={{ color: 'var(--ink-muted)', borderBottom: '1px solid var(--border-soft)' }}>
                  <th className="py-3.5 px-5 font-medium">{t.colEmpId}</th>
                  <th className="py-3.5 px-4 font-medium">{t.colFullName}</th>
                  <th className="py-3.5 px-4 font-medium">{t.colEmail}</th>
                  <th className="py-3.5 px-4 font-medium">{t.colRole}</th>
                  <th className="py-3.5 px-4 font-medium">{t.colStatus}</th>
                  <th className="py-3.5 px-5 font-medium text-right">{t.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center" style={{ color: 'var(--ink-muted)' }}>
                      {t.noUsersFound}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr
                      key={u.account}
                      className="hover:bg-neutral-50/80 transition-colors"
                      style={{ borderBottom: '1px solid var(--border-soft)' }}
                    >
                      <td className="py-3.5 px-5 font-mono font-semibold">{u.account}</td>
                      <td className="py-3.5 px-4 font-medium">{u.name}</td>
                      <td className="py-3.5 px-4 font-mono" style={{ color: 'var(--ink-secondary)' }}>
                        {toWorkEmail(u.account, orgSettings.companyEmailDomain)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className="px-2.5 py-0.5 rounded-full text-xs font-medium"
                          style={{
                            background: u.role === 'lead' ? 'var(--red-tint)' : 'var(--bg-subtle)',
                            color: u.role === 'lead' ? 'var(--red-primary)' : 'var(--ink-secondary)',
                          }}
                        >
                          {u.role === 'lead' ? t.roleLead : t.roleDev}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className="inline-flex items-center gap-1.5 font-medium"
                          style={{ color: u.mustChangePassword ? 'var(--red-primary)' : 'var(--status-approved)' }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ background: u.mustChangePassword ? 'var(--red-primary)' : 'var(--status-approved)' }}
                          />
                          {u.mustChangePassword ? t.statusMustChange : t.statusActive}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="btn-soft-pill px-3 py-1 cursor-pointer"
                        >
                          {t.edit}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const tempPwd = await onResetPassword(u.account);
                            setCopied(false);
                            setRevealCred({ account: u.account, name: u.name, password: tempPwd });
                          }}
                          className="btn-soft-pill px-3 py-1 cursor-pointer"
                        >
                          {t.reset8Pwd}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteUser(u.account)}
                          className="btn-red-soft-pill px-3 py-1 cursor-pointer"
                        >
                          {t.delete}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Create / Edit Employee Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(20,20,22,0.38)', backdropFilter: 'blur(8px)' }}
        >
          <form
            onSubmit={handleSaveUser}
            className="w-full max-w-md overflow-hidden"
            style={{ background: 'var(--bg-white)', borderRadius: 22, boxShadow: 'var(--shadow-modal)' }}
          >
            <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <span className="text-sm font-semibold">
                {editingAccount ? t.editUserModalTitle : t.addUserModalTitle}
              </span>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer" style={{ color: 'var(--ink-muted)' }}>
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
                  {t.colEmpIdNumeric}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  disabled={Boolean(editingAccount)}
                  value={formAccount}
                  onChange={(e) => setFormAccount(e.target.value)}
                  className="apple-input w-full px-3.5 py-2.5 text-xs font-mono disabled:opacity-60"
                  placeholder="10205"
                />
                <div className="mt-1.5 pl-1 text-xs font-mono" style={{ color: 'var(--ink-muted)' }}>
                  {t.autoEmailPrefix}{' '}
                  <span style={{ color: 'var(--red-primary)' }}>
                    {toWorkEmail(formAccount.trim() || '<ID>', orgSettings.companyEmailDomain)}
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
                  {t.colFullName}
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="apple-input w-full px-3.5 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
                  {t.colRole}
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as 'dev' | 'lead')}
                  className="apple-input w-full px-3.5 py-2.5 text-xs"
                >
                  <option value="dev">{t.roleDevOpt}</option>
                  <option value="lead">{t.roleLeadOpt}</option>
                </select>
              </div>
              {!editingAccount && (
                <div>
                  <div className="flex items-center justify-between mb-1.5 px-1">
                    <label className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
                      {t.initialPwdLabel}
                    </label>
                    <span className="text-xs" style={{ color: 'var(--red-primary)' }}>
                      {t.mustChangeFirstLogin}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={formPassword}
                      className="apple-input flex-1 px-3.5 py-2.5 text-xs font-mono tracking-wider"
                    />
                    <button
                      type="button"
                      onClick={() => setFormPassword(generateAlphanumeric(8, false))}
                      className="btn-soft-pill px-3.5 py-2 text-xs font-medium cursor-pointer shrink-0"
                    >
                      {t.regenerate}
                    </button>
                  </div>
                </div>
              )}
              {formError && (
                <div className="text-xs pl-1" style={{ color: 'var(--red-primary)' }}>
                  {formError}
                </div>
              )}
            </div>
            <div
              className="px-6 py-3.5 flex items-center justify-end gap-2"
              style={{ background: 'var(--bg-canvas)', borderTop: '1px solid var(--border-soft)' }}
            >
              <button type="button" onClick={() => setModalOpen(false)} className="btn-soft-pill px-4 py-2 text-xs font-medium cursor-pointer">
                {t.cancel}
              </button>
              <button type="submit" className="btn-red-pill px-5 py-2 text-xs font-semibold cursor-pointer">
                {t.save}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* One-Time Initial / Reset Password Reveal Modal */}
      {revealCred && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(20,20,22,0.38)', backdropFilter: 'blur(8px)' }}
        >
          <div
            className="w-full max-w-sm overflow-hidden"
            style={{ background: 'var(--bg-white)', borderRadius: 22, boxShadow: 'var(--shadow-modal)' }}
          >
            <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} style={{ color: 'var(--red-primary)' }} />
                <span className="text-sm font-semibold">{t.oneTimePwdTitle}</span>
              </div>
              <button type="button" onClick={() => setRevealCred(null)} className="cursor-pointer" style={{ color: 'var(--ink-muted)' }}>
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-2xl text-xs space-y-1" style={{ background: 'var(--bg-canvas)' }}>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ink-muted)' }}>{t.colEmpId}</span>
                  <span className="font-mono font-semibold">{revealCred.account}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ink-muted)' }}>{t.colFullName}</span>
                  <span className="font-medium">{revealCred.name}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ink-muted)' }}>{t.colEmail}</span>
                  <span className="font-mono">{toWorkEmail(revealCred.account, orgSettings.companyEmailDomain)}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div
                  className="flex-1 py-3 px-4 rounded-xl font-mono text-base font-semibold tracking-[0.2em] text-center select-all"
                  style={{ background: 'var(--red-tint-soft)', color: 'var(--red-primary)', border: '1px solid rgba(209,31,45,0.2)' }}
                >
                  {revealCred.password}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(revealCred.password);
                    setCopied(true);
                  }}
                  className="btn-soft-pill px-3.5 py-3 text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                >
                  {copied ? <Check size={14} style={{ color: 'var(--status-approved)' }} /> : <Copy size={14} />}
                  <span>{copied ? t.copied : t.copyPwd}</span>
                </button>
              </div>

              <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                {t.oneTimePwdWarn}
              </p>
            </div>
            <div
              className="px-6 py-3.5 flex justify-end"
              style={{ background: 'var(--bg-canvas)', borderTop: '1px solid var(--border-soft)' }}
            >
              <button type="button" onClick={() => setRevealCred(null)} className="btn-red-pill px-5 py-2 text-xs font-semibold cursor-pointer">
                {t.doneBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
