import React, { useCallback, useEffect, useState } from 'react';
import type { AdminOrgSettings, ChangeItem, Lang, User, UserRole } from './types';
import { TRANSLATIONS } from './i18n/translations';
import { USE_MOCK } from './api/client';
import { vergeApi } from './api/vergeApi';
import { INITIAL_CHANGES, INITIAL_ORG_SETTINGS, INITIAL_USERS } from './api/mockData';
import { detectDefaultLang, generateAlphanumeric, toWorkEmail } from './utils/validators';
import { LoginView } from './components/LoginView';
import { ForcePasswordView } from './components/ForcePasswordView';
import { AdminView } from './components/AdminView';
import { WorkspaceView } from './components/WorkspaceView';

const TOKEN_KEY = 'verge_jwt_token';

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>(detectDefaultLang);
  const [token, setToken] = useState<string | null>(() => (USE_MOCK ? null : localStorage.getItem(TOKEN_KEY)));
  const [orgSettings, setOrgSettings] = useState<AdminOrgSettings>(INITIAL_ORG_SETTINGS);
  const [passcode, setPasscode] = useState('V9K4M2');
  const [users, setUsers] = useState<User[]>(() => (USE_MOCK ? INITIAL_USERS : []));
  const [changes, setChanges] = useState<ChangeItem[]>(() => (USE_MOCK ? INITIAL_CHANGES : []));
  const [nextChangeNum, setNextChangeNum] = useState(1043);

  const [currentUser, setCurrentUser] = useState<User | null>(() =>
    USE_MOCK ? INITIAL_USERS.find((u) => u.account === '10001') || null : null,
  );
  const [pendingFirstLogin, setPendingFirstLogin] = useState<{ user: User; currentPassword: string } | null>(null);
  const [toast, setToast] = useState<{ msg: string; color: string } | null>(null);

  const t = TRANSLATIONS[lang];

  const notify = useCallback((msg: string, color = 'var(--status-approved)') => {
    setToast({ msg, color });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  const hydrateForUser = useCallback(async (jwt: string, user: User) => {
    if (user.role === 'admin') {
      const [settings, userList] = await Promise.all([
        vergeApi.getAdminSettings(jwt),
        vergeApi.listUsers(jwt),
      ]);
      setOrgSettings(settings);
      setUsers(userList);
    } else {
      const list = await vergeApi.listChanges(jwt);
      if (list.length > 0) {
        const firstDetail = await vergeApi.getChange(jwt, list[0].id);
        setChanges([firstDetail, ...list.slice(1)]);
      } else {
        setChanges([]);
      }
      if (user.role === 'lead') {
        const code = await vergeApi.getPasscode(jwt);
        setPasscode(code);
      }
    }
  }, []);

  // Restore session on page reload in real backend mode
  useEffect(() => {
    if (USE_MOCK || !token) return;
    vergeApi
      .me(token)
      .then(async ({ user, companyEmailDomain }) => {
        setOrgSettings((prev) => ({ ...prev, companyEmailDomain }));
        if (user.mustChangePassword) {
          setPendingFirstLogin({ user, currentPassword: '' });
        } else {
          setCurrentUser(user);
          await hydrateForUser(token, user);
        }
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
      });
  }, [token, hydrateForUser]);

  const handleLangChange = (next: Lang) => {
    setLang(next);
    localStorage.setItem('verge_lang', next);
    document.documentElement.lang = next;
  };

  // Auth handlers
  const handleLogin = async (account: string, password: string): Promise<string | null> => {
    if (USE_MOCK) {
      const found = users.find((u) => u.account === account && u.password === password);
      if (!found) return t.errInvalidCreds;
      if (found.mustChangePassword) {
        setPendingFirstLogin({ user: found, currentPassword: password });
      } else {
        setCurrentUser(found);
      }
      return null;
    }

    try {
      const res = await vergeApi.login(account, password);
      localStorage.setItem(TOKEN_KEY, res.token);
      setToken(res.token);
      setOrgSettings((prev) => ({ ...prev, companyEmailDomain: res.companyEmailDomain }));
      if (res.user.mustChangePassword) {
        setPendingFirstLogin({ user: res.user, currentPassword: password });
      } else {
        setCurrentUser(res.user);
        await hydrateForUser(res.token, res.user);
      }
      return null;
    } catch {
      return t.errInvalidCreds;
    }
  };

  const handleCompleteFirstPassword = async (newPassword: string) => {
    if (!pendingFirstLogin) return;
    if (USE_MOCK) {
      const updatedUser: User = { ...pendingFirstLogin.user, password: newPassword, mustChangePassword: false };
      setUsers((prev) => prev.map((u) => (u.account === updatedUser.account ? updatedUser : u)));
      setCurrentUser(updatedUser);
      setPendingFirstLogin(null);
      return;
    }
    if (!token) return;
    try {
      const updatedUser = await vergeApi.changePassword(token, pendingFirstLogin.currentPassword, newPassword);
      setCurrentUser(updatedUser);
      setPendingFirstLogin(null);
      await hydrateForUser(token, updatedUser);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update password', 'var(--red-primary)');
    }
  };

  const handleSignOut = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setCurrentUser(null);
    setPendingFirstLogin(null);
  };

  // Admin handlers
  const handleUpdateDomain = async (domain: string) => {
    if (USE_MOCK) {
      setOrgSettings((prev) => ({
        ...prev,
        companyEmailDomain: domain,
        smtpHost: `smtp.${domain}`,
        smtpFrom: `no-reply@${domain}`,
      }));
      setUsers((prev) => prev.map((u) => ({ ...u, email: toWorkEmail(u.account, domain) })));
      notify(t.domainSavedToast(domain));
      return;
    }
    if (!token) return;
    try {
      const updated = await vergeApi.updateAdminSettings(token, domain, orgSettings);
      setOrgSettings(updated);
      const refreshed = await vergeApi.listUsers(token);
      setUsers(refreshed);
      notify(t.domainSavedToast(updated.companyEmailDomain));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update domain', 'var(--red-primary)');
    }
  };

  const handleCreateUser = async (
    account: string,
    name: string,
    role: Exclude<UserRole, 'admin'>,
    initialPassword: string,
  ): Promise<string> => {
    if (USE_MOCK) {
      const email = toWorkEmail(account, orgSettings.companyEmailDomain);
      setUsers((prev) => [...prev, { account, name, role, email, password: initialPassword, mustChangePassword: true }]);
      notify(t.emailDispatched(email));
      return initialPassword;
    }
    const res = await vergeApi.createUser(token!, account, name, role);
    setUsers((prev) => [...prev, res.user]);
    notify(t.emailDispatched(res.user.email));
    return res.initialPassword;
  };

  const handleUpdateUser = async (account: string, name: string, role: Exclude<UserRole, 'admin'>) => {
    if (USE_MOCK) {
      setUsers((prev) => prev.map((u) => (u.account === account ? { ...u, name, role } : u)));
      return;
    }
    const updated = await vergeApi.updateUser(token!, account, name, role);
    setUsers((prev) => prev.map((u) => (u.account === account ? updated : u)));
  };

  const handleResetPassword = async (account: string): Promise<string> => {
    if (USE_MOCK) {
      const newPwd = generateAlphanumeric(8, false);
      setUsers((prev) =>
        prev.map((u) => (u.account === account ? { ...u, password: newPwd, mustChangePassword: true } : u)),
      );
      notify(t.emailDispatched(toWorkEmail(account, orgSettings.companyEmailDomain)), 'var(--red-primary)');
      return newPwd;
    }
    const tempPwd = await vergeApi.resetUserPassword(token!, account);
    setUsers((prev) => prev.map((u) => (u.account === account ? { ...u, mustChangePassword: true } : u)));
    notify(t.emailDispatched(toWorkEmail(account, orgSettings.companyEmailDomain)), 'var(--red-primary)');
    return tempPwd;
  };

  const handleDeleteUser = async (account: string) => {
    if (!USE_MOCK && token) {
      await vergeApi.deleteUser(token, account);
    }
    setUsers((prev) => prev.filter((u) => u.account !== account));
    notify(t.userDeleted(account), 'var(--red-primary)');
  };

  // Code Review handlers
  const handleSelectChange = async (changeId: string) => {
    if (USE_MOCK || !token) return;
    const detail = await vergeApi.getChange(token, changeId);
    setChanges((prev) => prev.map((c) => (c.id === changeId ? detail : c)));
  };

  const handleSubmitChange = async (title: string, targetBranch: string, inputPasscode: string): Promise<boolean> => {
    if (!currentUser) return false;
    const sampleFile = {
      path: `src/feature_${Date.now().toString().slice(-4)}.go`,
      base_lines: [] as string[],
      head_lines: [
        'package feature',
        '',
        'import "context"',
        '',
        'func Execute(ctx context.Context) error {',
        '    select {',
        '    case <-ctx.Done():',
        '        return ctx.Err()',
        '    default:',
        '        return nil',
        '    }',
        '}',
      ],
    };

    if (USE_MOCK) {
      if (inputPasscode !== passcode.toUpperCase()) return false;
      const id = String(nextChangeNum);
      setNextChangeNum((n) => n + 1);
      const lead = users.find((u) => u.role === 'lead') || { account: '10001', name: 'Lin Mo' };
      const newItem: ChangeItem = {
        id,
        authorId: currentUser.account,
        authorName: currentUser.name,
        title,
        targetBranch,
        status: 'pending',
        patchset: 1,
        ciLabel: 'CI Pass · 52 tests',
        updatedAt: 'Just now',
        additions: sampleFile.head_lines.length,
        deletions: 0,
        files: [
          {
            path: sampleFile.path,
            additions: sampleFile.head_lines.length,
            deletions: 0,
            baseLines: sampleFile.base_lines,
            headLines: sampleFile.head_lines,
            comments: [],
          },
        ],
        events: [
          {
            actor: `${currentUser.name} (${currentUser.account})`,
            action: 'Submitted Patchset v1',
            time: 'Just now',
            detail: `Target: ${targetBranch} · 6-char passcode verified`,
          },
        ],
      };
      setChanges((prev) => [newItem, ...prev]);
      notify(t.emailDispatched(toWorkEmail(lead.account, orgSettings.companyEmailDomain)));
      return true;
    }

    try {
      const created = await vergeApi.submitChange(token!, title, targetBranch, inputPasscode, [sampleFile]);
      setChanges((prev) => [created, ...prev]);
      notify(t.emailDispatched(`Lead @${orgSettings.companyEmailDomain}`));
      return true;
    } catch {
      return false;
    }
  };

  const handleAddComment = async (
    changeId: string,
    fileIdx: number,
    line: number,
    body: string,
    suggestion: string | null,
  ) => {
    if (!currentUser) return;
    if (!USE_MOCK && token) {
      const targetChange = changes.find((c) => c.id === changeId);
      const targetFile = targetChange?.files[fileIdx];
      if (!targetChange || !targetFile) return;
      await vergeApi.addComment(token, changeId, targetFile.path, line, body, suggestion);
      const updated = await vergeApi.getChange(token, changeId);
      setChanges((prev) => prev.map((c) => (c.id === changeId ? updated : c)));
      notify(t.emailDispatched(toWorkEmail(targetChange.authorId, orgSettings.companyEmailDomain)));
      return;
    }

    let targetAuthorId = '';
    setChanges((prev) =>
      prev.map((c) => {
        if (c.id !== changeId) return c;
        targetAuthorId = c.authorId;
        const files = c.files.map((f, i) =>
          i !== fileIdx
            ? f
            : {
                ...f,
                comments: [
                  ...f.comments,
                  {
                    id: `c-${Date.now()}`,
                    line,
                    author: currentUser.name,
                    role: currentUser.role === 'lead' ? t.roleLead : t.roleDev,
                    time: 'Just now',
                    body,
                    suggestion,
                    resolved: false,
                  },
                ],
              },
        );
        return {
          ...c,
          files,
          events: [
            ...c.events,
            {
              actor: `${currentUser.name} (${currentUser.account})`,
              action: 'Posted inline suggestion',
              time: 'Just now',
              detail: `${c.files[fileIdx].path}:${line}`,
            },
          ],
        };
      }),
    );
    if (targetAuthorId) notify(t.emailDispatched(toWorkEmail(targetAuthorId, orgSettings.companyEmailDomain)));
  };

  const handleToggleResolve = async (changeId: string, fileIdx: number, commentId: string) => {
    if (!USE_MOCK && token) {
      await vergeApi.resolveComment(token, changeId, commentId);
      const updated = await vergeApi.getChange(token, changeId);
      setChanges((prev) => prev.map((c) => (c.id === changeId ? updated : c)));
      return;
    }
    setChanges((prev) =>
      prev.map((c) => {
        if (c.id !== changeId) return c;
        const files = c.files.map((f, i) =>
          i !== fileIdx
            ? f
            : { ...f, comments: f.comments.map((cm) => (cm.id === commentId ? { ...cm, resolved: !cm.resolved } : cm)) },
        );
        return { ...c, files };
      }),
    );
  };

  const handleApplySuggestion = async (changeId: string, fileIdx: number, commentId: string) => {
    if (!currentUser) return;
    if (!USE_MOCK && token) {
      const updated = await vergeApi.applySuggestion(token, changeId, commentId);
      setChanges((prev) => prev.map((c) => (c.id === changeId ? updated : c)));
      notify(t.emailDispatched(toWorkEmail(updated.authorId, orgSettings.companyEmailDomain)));
      return;
    }

    let targetAuthorId = '';
    setChanges((prev) =>
      prev.map((c) => {
        if (c.id !== changeId) return c;
        targetAuthorId = c.authorId;
        const nextPatchset = c.patchset + 1;
        const files = c.files.map((f, i) => {
          if (i !== fileIdx) return f;
          const targetComment = f.comments.find((cm) => cm.id === commentId);
          if (!targetComment || !targetComment.suggestion) return f;
          const headLines = [...f.headLines];
          headLines[targetComment.line - 1] = targetComment.suggestion;
          return {
            ...f,
            headLines,
            comments: f.comments.map((cm) =>
              cm.id === commentId ? { ...cm, applied: true, resolved: true } : cm,
            ),
          };
        });
        return {
          ...c,
          patchset: nextPatchset,
          updatedAt: 'Just now',
          files,
          events: [
            ...c.events,
            {
              actor: `${currentUser.name} (${currentUser.account})`,
              action: `Applied suggestion (Patchset v${nextPatchset})`,
              time: 'Just now',
              detail: c.files[fileIdx].path,
            },
          ],
        };
      }),
    );
    if (targetAuthorId) notify(t.emailDispatched(toWorkEmail(targetAuthorId, orgSettings.companyEmailDomain)));
  };

  const handleDirectEdit = async (changeId: string, fileIdx: number, newHeadLines: string[], note: string) => {
    if (!currentUser) return;
    if (!USE_MOCK && token) {
      const targetChange = changes.find((c) => c.id === changeId);
      const targetFile = targetChange?.files[fileIdx];
      if (!targetChange || !targetFile) return;
      const updated = await vergeApi.directEdit(token, changeId, targetFile.path, newHeadLines, note);
      setChanges((prev) => prev.map((c) => (c.id === changeId ? updated : c)));
      notify(t.emailDispatched(toWorkEmail(updated.authorId, orgSettings.companyEmailDomain)));
      return;
    }

    let targetAuthorId = '';
    setChanges((prev) =>
      prev.map((c) => {
        if (c.id !== changeId) return c;
        targetAuthorId = c.authorId;
        const nextPatchset = c.patchset + 1;
        const files = c.files.map((f, i) => (i !== fileIdx ? f : { ...f, headLines: newHeadLines }));
        return {
          ...c,
          status: c.status === 'rejected' ? 'pending' : c.status,
          patchset: nextPatchset,
          updatedAt: 'Just now',
          files,
          events: [
            ...c.events,
            {
              actor: `${currentUser.name} (${currentUser.account})`,
              action: `Direct Edit (Patchset v${nextPatchset})`,
              time: 'Just now',
              detail: `${c.files[fileIdx].path} · ${note}`,
            },
          ],
        };
      }),
    );
    if (targetAuthorId) notify(t.emailDispatched(toWorkEmail(targetAuthorId, orgSettings.companyEmailDomain)));
  };

  const handleReject = async (changeId: string, reason: string) => {
    if (!currentUser) return;
    if (!USE_MOCK && token) {
      const updated = await vergeApi.rejectChange(token, changeId, reason);
      setChanges((prev) => prev.map((c) => (c.id === changeId ? updated : c)));
      notify(t.emailDispatched(toWorkEmail(updated.authorId, orgSettings.companyEmailDomain)), 'var(--red-primary)');
      return;
    }

    let targetAuthorId = '';
    setChanges((prev) =>
      prev.map((c) => {
        if (c.id !== changeId) return c;
        targetAuthorId = c.authorId;
        return {
          ...c,
          status: 'rejected',
          updatedAt: 'Just now',
          events: [
            ...c.events,
            {
              actor: `${currentUser.name} (${currentUser.account})`,
              action: 'Requested Changes',
              time: 'Just now',
              detail: reason,
            },
          ],
        };
      }),
    );
    if (targetAuthorId) notify(t.emailDispatched(toWorkEmail(targetAuthorId, orgSettings.companyEmailDomain)), 'var(--red-primary)');
  };

  const handleApproveMerge = async (changeId: string) => {
    if (!currentUser) return;
    if (!USE_MOCK && token) {
      const updated = await vergeApi.approveMerge(token, changeId);
      setChanges((prev) => prev.map((c) => (c.id === changeId ? updated : c)));
      notify(t.emailDispatched(toWorkEmail(updated.authorId, orgSettings.companyEmailDomain)));
      return;
    }

    let targetAuthorId = '';
    setChanges((prev) =>
      prev.map((c) => {
        if (c.id !== changeId) return c;
        targetAuthorId = c.authorId;
        return {
          ...c,
          status: 'merged',
          updatedAt: 'Just now',
          events: [
            ...c.events,
            {
              actor: `${currentUser.name} (${currentUser.account})`,
              action: `Approved & Merged → ${c.targetBranch}`,
              time: 'Just now',
              detail: `Patchset v${c.patchset} merged cleanly`,
            },
          ],
        };
      }),
    );
    if (targetAuthorId) notify(t.emailDispatched(toWorkEmail(targetAuthorId, orgSettings.companyEmailDomain)));
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {pendingFirstLogin ? (
        <ForcePasswordView
          lang={lang}
          onLangChange={handleLangChange}
          user={pendingFirstLogin.user}
          onBack={() => setPendingFirstLogin(null)}
          onComplete={handleCompleteFirstPassword}
        />
      ) : !currentUser ? (
        <LoginView lang={lang} onLangChange={handleLangChange} users={users} onLogin={handleLogin} />
      ) : currentUser.role === 'admin' ? (
        <AdminView
          lang={lang}
          onLangChange={handleLangChange}
          orgSettings={orgSettings}
          onUpdateDomain={handleUpdateDomain}
          users={users}
          onCreateUser={handleCreateUser}
          onUpdateUser={handleUpdateUser}
          onResetPassword={handleResetPassword}
          onDeleteUser={handleDeleteUser}
          onSignOut={handleSignOut}
        />
      ) : (
        <WorkspaceView
          lang={lang}
          onLangChange={handleLangChange}
          currentUser={currentUser}
          companyEmailDomain={orgSettings.companyEmailDomain}
          passcode={passcode}
          onUpdatePasscode={async (code) => {
            if (!USE_MOCK && token) {
              const saved = await vergeApi.updatePasscode(token, code);
              setPasscode(saved);
              notify(t.passcodeUpdated(saved), 'var(--red-primary)');
            } else {
              setPasscode(code);
              notify(t.passcodeUpdated(code), 'var(--red-primary)');
            }
          }}
          changes={changes}
          onSelectChange={handleSelectChange}
          onSubmitChange={handleSubmitChange}
          onAddComment={handleAddComment}
          onToggleResolve={handleToggleResolve}
          onApplySuggestion={handleApplySuggestion}
          onDirectEdit={handleDirectEdit}
          onReject={handleReject}
          onApproveMerge={handleApproveMerge}
          onSwitchAccount={handleSignOut}
        />
      )}

      {toast && (
        <div
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-full text-xs flex items-center gap-2.5 shadow-lg"
          style={{ background: 'rgba(29,29,31,0.92)', backdropFilter: 'blur(12px)', color: '#FFFFFF' }}
        >
          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: toast.color }} />
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
};

export default App;
