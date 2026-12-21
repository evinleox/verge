export type Lang = 'en' | 'zh' | 'ja';

export type UserRole = 'admin' | 'lead' | 'dev';

export interface User {
  account: string; // Pure digits for employees (e.g. "10001"), or "admin"
  name: string;
  role: UserRole;
  email: string; // Derived: <account>@<companyEmailDomain>
  mustChangePassword: boolean;
  password?: string; // Present only in mock mode for demo visibility
}

export interface AdminOrgSettings {
  companyEmailDomain: string;
  smtpHost: string;
  smtpPort: number;
  smtpFrom: string;
}

export type ChangeStatus = 'pending' | 'rejected' | 'merged';

export interface ReviewComment {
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

export interface FileDiff {
  path: string;
  additions: number;
  deletions: number;
  baseLines: string[];
  headLines: string[];
  comments: ReviewComment[];
}

export interface ReviewEvent {
  actor: string;
  action: string;
  time: string;
  detail: string;
}

export interface ChangeItem {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  targetBranch: string;
  status: ChangeStatus;
  patchset: number;
  ciLabel: string;
  updatedAt: string;
  additions: number;
  deletions: number;
  files: FileDiff[];
  events: ReviewEvent[];
}
