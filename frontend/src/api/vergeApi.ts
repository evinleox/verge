import { apiRequest } from './client';
import type { AdminOrgSettings, ChangeItem, ChangeStatus, FileDiff, ReviewComment, User, UserRole } from '../types';

interface ApiUser {
  account: string;
  name: string;
  role: UserRole;
  email: string;
  must_change_password: boolean;
}

interface ApiSettings {
  company_email_domain: string;
  smtp_host: string;
  smtp_port: number;
  smtp_from: string;
}

interface ApiComment {
  id: string;
  line: number;
  author: string;
  role: string;
  time: string;
  body: string;
  suggestion?: string | null;
  resolved: boolean;
  applied?: boolean;
}

interface ApiFile {
  path: string;
  base_lines: string[];
  head_lines: string[];
  comments: ApiComment[];
  additions: number;
  deletions: number;
}

interface ApiChange {
  id: string;
  author_id: string;
  author_name: string;
  title: string;
  target_branch: string;
  status: ChangeStatus;
  patchset: number;
  ci_label: string;
  updated_at: string;
  additions: number;
  deletions: number;
  files?: ApiFile[];
  events?: { actor: string; action: string; time: string; detail: string }[];
}

function mapUser(u: ApiUser): User {
  return {
    account: u.account,
    name: u.name,
    role: u.role,
    email: u.email,
    mustChangePassword: u.must_change_password,
  };
}

function mapComment(c: ApiComment): ReviewComment {
  return {
    id: c.id,
    line: c.line,
    author: c.author,
    role: c.role,
    time: c.time,
    body: c.body,
    suggestion: c.suggestion ?? null,
    resolved: c.resolved,
    applied: c.applied,
  };
}

function mapFile(f: ApiFile): FileDiff {
  return {
    path: f.path,
    baseLines: f.base_lines || [],
    headLines: f.head_lines || [],
    comments: (f.comments || []).map(mapComment),
    additions: f.additions || 0,
    deletions: f.deletions || 0,
  };
}

function mapChange(c: ApiChange): ChangeItem {
  return {
    id: c.id,
    authorId: c.author_id,
    authorName: c.author_name,
    title: c.title,
    targetBranch: c.target_branch,
    status: c.status,
    patchset: c.patchset,
    ciLabel: c.ci_label || 'CI Pass',
    updatedAt: c.updated_at ? c.updated_at.slice(0, 16).replace('T', ' ') : '',
    additions: c.additions || 0,
    deletions: c.deletions || 0,
    files: (c.files || []).map(mapFile),
    events: c.events || [],
  };
}

function mapSettings(s: ApiSettings): AdminOrgSettings {
  return {
    companyEmailDomain: s.company_email_domain,
    smtpHost: s.smtp_host,
    smtpPort: s.smtp_port,
    smtpFrom: s.smtp_from,
  };
}

export const vergeApi = {
  async login(account: string, password: string) {
    const res = await apiRequest<{ token: string; user: ApiUser; company_email_domain: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ account, password }),
    });
    return { token: res.token, user: mapUser(res.user), companyEmailDomain: res.company_email_domain };
  },

  async me(token: string) {
    const res = await apiRequest<{ user: ApiUser; company_email_domain: string }>('/auth/me', {}, token);
    return { user: mapUser(res.user), companyEmailDomain: res.company_email_domain };
  },

  async changePassword(token: string, currentPassword: string, newPassword: string) {
    const res = await apiRequest<{ ok: boolean; user: ApiUser }>(
      '/auth/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      },
      token,
    );
    return mapUser(res.user);
  },

  // Admin
  async getAdminSettings(token: string) {
    const res = await apiRequest<ApiSettings>('/admin/settings', {}, token);
    return mapSettings(res);
  },

  async updateAdminSettings(token: string, domain: string, current: AdminOrgSettings) {
    const res = await apiRequest<ApiSettings>(
      '/admin/settings',
      {
        method: 'PUT',
        body: JSON.stringify({
          company_email_domain: domain,
          smtp_host: current.smtpHost,
          smtp_port: current.smtpPort,
          smtp_from: `no-reply@${domain}`,
        }),
      },
      token,
    );
    return mapSettings(res);
  },

  async listUsers(token: string) {
    const res = await apiRequest<{ users: ApiUser[] }>('/admin/users', {}, token);
    return (res.users || []).map(mapUser);
  },

  async createUser(token: string, account: string, name: string, role: Exclude<UserRole, 'admin'>) {
    const res = await apiRequest<{ user: ApiUser; initial_password: string }>(
      '/admin/users',
      {
        method: 'POST',
        body: JSON.stringify({ account, name, role }),
      },
      token,
    );
    return { user: mapUser(res.user), initialPassword: res.initial_password };
  },

  async updateUser(token: string, account: string, name: string, role: Exclude<UserRole, 'admin'>) {
    const res = await apiRequest<{ user: ApiUser }>(
      `/admin/users/${encodeURIComponent(account)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ name, role }),
      },
      token,
    );
    return mapUser(res.user);
  },

  async resetUserPassword(token: string, account: string) {
    const res = await apiRequest<{ account: string; temporary_password: string }>(
      `/admin/users/${encodeURIComponent(account)}/reset-password`,
      { method: 'POST' },
      token,
    );
    return res.temporary_password;
  },

  async deleteUser(token: string, account: string) {
    await apiRequest(`/admin/users/${encodeURIComponent(account)}`, { method: 'DELETE' }, token);
  },

  // Passcode
  async getPasscode(token: string) {
    const res = await apiRequest<{ passcode: string }>('/settings/passcode', {}, token);
    return res.passcode;
  },

  async updatePasscode(token: string, passcode: string) {
    const res = await apiRequest<{ passcode: string }>(
      '/settings/passcode',
      { method: 'PUT', body: JSON.stringify({ passcode }) },
      token,
    );
    return res.passcode;
  },

  // Changes
  async listChanges(token: string) {
    const res = await apiRequest<{ changes: ApiChange[] }>('/changes', {}, token);
    return (res.changes || []).map(mapChange);
  },

  async getChange(token: string, id: string) {
    const res = await apiRequest<{ change: ApiChange }>(`/changes/${encodeURIComponent(id)}`, {}, token);
    return mapChange(res.change);
  },

  async submitChange(
    token: string,
    title: string,
    targetBranch: string,
    passcode: string,
    files: { path: string; base_lines: string[]; head_lines: string[] }[],
  ) {
    const res = await apiRequest<{ change: ApiChange }>(
      '/changes',
      {
        method: 'POST',
        body: JSON.stringify({ title, target_branch: targetBranch, passcode, files }),
      },
      token,
    );
    return mapChange(res.change);
  },

  async addComment(token: string, changeId: string, filePath: string, line: number, body: string, suggestion: string | null) {
    const payload: Record<string, unknown> = { file_path: filePath, line, body };
    if (suggestion !== null) payload.suggestion = suggestion;
    const res = await apiRequest<{ comment: ApiComment }>(
      `/changes/${encodeURIComponent(changeId)}/comments`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    );
    return mapComment(res.comment);
  },

  async resolveComment(token: string, changeId: string, commentId: string) {
    const res = await apiRequest<{ comment: ApiComment }>(
      `/changes/${encodeURIComponent(changeId)}/comments/${encodeURIComponent(commentId)}/resolve`,
      { method: 'POST' },
      token,
    );
    return mapComment(res.comment);
  },

  async applySuggestion(token: string, changeId: string, commentId: string) {
    const res = await apiRequest<{ change: ApiChange }>(
      `/changes/${encodeURIComponent(changeId)}/comments/${encodeURIComponent(commentId)}/apply`,
      { method: 'POST' },
      token,
    );
    return mapChange(res.change);
  },

  async directEdit(token: string, changeId: string, filePath: string, headLines: string[], note: string) {
    const res = await apiRequest<{ change: ApiChange }>(
      `/changes/${encodeURIComponent(changeId)}/direct-edit`,
      { method: 'POST', body: JSON.stringify({ file_path: filePath, head_lines: headLines, note }) },
      token,
    );
    return mapChange(res.change);
  },

  async rejectChange(token: string, changeId: string, reason: string) {
    const res = await apiRequest<{ change: ApiChange }>(
      `/changes/${encodeURIComponent(changeId)}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      token,
    );
    return mapChange(res.change);
  },

  async approveMerge(token: string, changeId: string) {
    const res = await apiRequest<{ change: ApiChange }>(
      `/changes/${encodeURIComponent(changeId)}/approve-merge`,
      { method: 'POST' },
      token,
    );
    return mapChange(res.change);
  },
};
