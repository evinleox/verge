import React, { useState } from 'react';
import { ArrowUp, X } from 'lucide-react';
import type { ChangeItem, ChangeStatus, Lang, User } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { PASSCODE_REGEX, generateAlphanumeric, toWorkEmail } from '../utils/validators';
import { LanguageSwitcher } from './LanguageSwitcher';
import { DiffViewer } from './DiffViewer';

interface WorkspaceViewProps {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  currentUser: User;
  companyEmailDomain: string;
  passcode: string;
  onUpdatePasscode: (nextCode: string) => void;
  changes: ChangeItem[];
  onSelectChange?: (changeId: string) => void;
  onSubmitChange: (title: string, targetBranch: string, passcode: string) => Promise<boolean> | boolean;
  onAddComment: (changeId: string, fileIdx: number, line: number, body: string, suggestion: string | null) => void;
  onToggleResolve: (changeId: string, fileIdx: number, commentId: string) => void;
  onApplySuggestion: (changeId: string, fileIdx: number, commentId: string) => void;
  onDirectEdit: (changeId: string, fileIdx: number, newHeadLines: string[], note: string) => void;
  onReject: (changeId: string, reason: string) => void;
  onApproveMerge: (changeId: string) => void;
  onSwitchAccount: () => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  lang,
  onLangChange,
  currentUser,
  companyEmailDomain,
  passcode,
  onUpdatePasscode,
  changes,
  onSelectChange,
  onSubmitChange,
  onAddComment,
  onToggleResolve,
  onApplySuggestion,
  onDirectEdit,
  onReject,
  onApproveMerge,
  onSwitchAccount,
}) => {
  const t = TRANSLATIONS[lang];
  const isLead = currentUser.role === 'lead';

  const [filter, setFilter] = useState<ChangeStatus>('pending');
  const [selectedChangeId, setSelectedChangeId] = useState<string>(changes[0]?.id || '1042');
  const [selectedFileIdx, setSelectedFileIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'split' | 'unified'>('split');
  const [editMode, setEditMode] = useState(false);
  const [showAudit, setShowAudit] = useState(false);
  const [mobileQueueOpen, setMobileQueueOpen] = useState(false);

  // Modals
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitStep, setSubmitStep] = useState<1 | 2>(1);
  const [submitBranch, setSubmitBranch] = useState('main');
  const [submitTitle, setSubmitTitle] = useState('fix(cache): prevent stampede on hot key expiration');
  const [submitPasscode, setSubmitPasscode] = useState('');
  const [submitPasscodeErr, setSubmitPasscodeErr] = useState(false);

  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false);
  const [passcodeDraft, setPasscodeDraft] = useState(passcode);
  const [passcodeErr, setPasscodeErr] = useState(false);

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const selectedChange = changes.find((c) => c.id === selectedChangeId) || changes[0] || null;
  const currentFile = selectedChange?.files[selectedFileIdx] || selectedChange?.files[0] || null;

  const counts = {
    pending: changes.filter((c) => c.status === 'pending').length,
    rejected: changes.filter((c) => c.status === 'rejected').length,
    merged: changes.filter((c) => c.status === 'merged').length,
  };

  const filteredChanges = changes.filter((c) => c.status === filter);

  const statusMeta = (status: ChangeStatus) => {
    if (status === 'pending') return { label: t.statusPending, color: 'var(--status-pending)', bg: 'rgba(196,118,21,0.10)' };
    if (status === 'rejected') return { label: t.statusRejected, color: 'var(--red-primary)', bg: 'var(--red-tint)' };
    return { label: t.statusMerged, color: 'var(--status-approved)', bg: 'rgba(23,128,75,0.10)' };
  };

  const meta = selectedChange ? statusMeta(selectedChange.status) : null;

  const handleFilterChange = (next: ChangeStatus) => {
    setFilter(next);
    const first = changes.find((c) => c.status === next);
    if (first) {
      setSelectedChangeId(first.id);
      setSelectedFileIdx(0);
      setEditMode(false);
      onSelectChange?.(first.id);
    }
  };

  const handleConfirmSubmit = async () => {
    const ok = await onSubmitChange(submitTitle.trim(), submitBranch, submitPasscode.trim().toUpperCase());
    if (!ok) {
      setSubmitPasscodeErr(true);
      return;
    }
    setSubmitModalOpen(false);
    setFilter('pending');
    setEditMode(false);
  };

  const handleSavePasscode = () => {
    const val = passcodeDraft.trim().toUpperCase();
    if (!PASSCODE_REGEX.test(val)) {
      setPasscodeErr(true);
      return;
    }
    onUpdatePasscode(val);
    setPasscodeModalOpen(false);
  };

  const handleConfirmReject = () => {
    if (!selectedChange || !rejectReason.trim()) return;
    onReject(selectedChange.id, rejectReason.trim());
    setRejectModalOpen(false);
    setFilter('rejected');
    setEditMode(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Apple Frosted Glass Topbar — Clean, No Redundant Notification Center */}
      <header className="apple-glass h-14 shrink-0 flex items-center justify-between px-5 gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className="w-7 h-7 rounded-xl flex items-center justify-center text-white font-semibold text-xs shadow-sm"
              style={{ background: 'var(--red-primary)' }}
            >
              V
            </div>
            <span className="text-sm font-semibold tracking-tight">VERGE</span>
          </div>
          <span className="hidden sm:inline text-xs" style={{ color: 'var(--ink-muted)' }}>/</span>
          <div className="hidden sm:flex items-center gap-2 text-xs min-w-0">
            <span className="font-medium truncate">core-engine</span>
            <span
              className="px-2.5 py-0.5 rounded-full font-mono text-xs shrink-0"
              style={{ background: 'var(--red-tint)', color: 'var(--red-primary)' }}
            >
              {t.protectedBranchBadge}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileQueueOpen((v) => !v)}
            className="md:hidden btn-soft-pill px-3 py-1 text-xs cursor-pointer"
          >
            {t.queueBtn}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <LanguageSwitcher lang={lang} onChange={onLangChange} />

          {isLead && (
            <button
              type="button"
              onClick={() => {
                setPasscodeDraft(passcode);
                setPasscodeErr(false);
                setPasscodeModalOpen(true);
              }}
              className="btn-soft-pill px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--red-primary)' }} />
              <span className="hidden lg:inline font-medium">{t.passcodeBtn}</span>
              <span className="font-mono font-semibold tracking-wider" style={{ color: 'var(--red-primary)' }}>
                {passcode}
              </span>
            </button>
          )}

          <div className="flex items-center gap-2 pl-2" style={{ borderLeft: '1px solid var(--border-soft)' }}>
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold text-white"
              style={{ background: 'var(--ink-primary)' }}
            >
              {currentUser.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="hidden md:flex flex-col leading-tight">
              <span className="text-xs font-semibold">{currentUser.name}</span>
              <span className="font-mono" style={{ color: 'var(--ink-muted)', fontSize: 10.5 }}>
                {toWorkEmail(currentUser.account, companyEmailDomain)}
              </span>
            </div>
            <button type="button" onClick={onSwitchAccount} className="btn-soft-pill px-3 py-1.5 text-xs font-medium cursor-pointer">
              {t.switchAccount}
            </button>
          </div>
        </div>
      </header>

      {/* Main Floating Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden p-3.5 gap-3.5 relative">
        {/* Left Queue Rail */}
        <aside
          className={`w-64 lg:w-72 shrink-0 flex-col apple-card overflow-hidden min-h-0 ${
            mobileQueueOpen ? 'flex absolute inset-y-3 left-3 z-40' : 'hidden md:flex'
          }`}
        >
          <div className="p-3" style={{ borderBottom: '1px solid var(--border-soft)' }}>
            <div className="seg-shell grid grid-cols-3 text-xs">
              {(['pending', 'rejected', 'merged'] as const).map((status) => {
                const active = filter === status;
                const label = status === 'pending' ? t.tabPending : status === 'rejected' ? t.tabRejected : t.tabMerged;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => handleFilterChange(status)}
                    className={`py-1.5 text-center font-medium cursor-pointer ${active ? 'seg-active' : ''}`}
                    style={{ color: active ? 'var(--red-primary)' : 'var(--ink-secondary)' }}
                  >
                    {label} <span className="tabular-nums opacity-70">{counts[status]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {filteredChanges.length === 0 ? (
              <div className="p-8 text-center text-xs" style={{ color: 'var(--ink-muted)' }}>
                {t.emptyQueue}
              </div>
            ) : (
              filteredChanges.map((c) => {
                const active = selectedChange?.id === c.id;
                const cMeta = statusMeta(c.status);
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setSelectedChangeId(c.id);
                      setSelectedFileIdx(0);
                      setEditMode(false);
                      setMobileQueueOpen(false);
                      onSelectChange?.(c.id);
                    }}
                    className="p-3.5 rounded-2xl cursor-pointer transition-all"
                    style={{
                      background: active ? 'var(--red-tint-soft)' : 'transparent',
                      boxShadow: active ? 'inset 0 0 0 1px rgba(209,31,45,0.22)' : 'none',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: cMeta.color }} />
                        <span
                          className="font-mono text-xs font-semibold"
                          style={{ color: active ? 'var(--red-primary)' : 'var(--ink-secondary)' }}
                        >
                          #{c.id}
                        </span>
                        <span
                          className="font-mono px-1.5 py-0.5 rounded-full"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--ink-muted)', fontSize: 10.5 }}
                        >
                          v{c.patchset}
                        </span>
                      </div>
                      <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>{c.updatedAt}</span>
                    </div>
                    <div className="text-xs font-medium leading-snug mb-2">{c.title}</div>
                    <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ink-muted)' }}>
                      <span className="truncate">
                        {c.authorName} · {c.authorId}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        <span style={{ color: 'var(--diff-add-text)' }}>+{c.additions}</span>
                        <span className="ml-1" style={{ color: 'var(--diff-del-text)' }}>-{c.deletions}</span>
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 space-y-1.5" style={{ borderTop: '1px solid var(--border-soft)', background: 'var(--bg-canvas)' }}>
            <button
              type="button"
              onClick={() => {
                setSubmitStep(1);
                setSubmitPasscode('');
                setSubmitPasscodeErr(false);
                setSubmitModalOpen(true);
              }}
              className="btn-red-pill w-full py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowUp size={14} />
              <span>{t.devSubmitBtn}</span>
            </button>
            <div className="text-center" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
              {t.devSubmitHint}
            </div>
          </div>
        </aside>

        {/* Center Review Area */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 gap-3 overflow-hidden">
          {!selectedChange || !meta ? (
            <div className="apple-card flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
              <div className="text-sm font-semibold">{t.emptyQueue}</div>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                {t.devSubmitHint}
              </p>
            </div>
          ) : (
            <>
              {/* Change Dossier Card */}
          <div className="apple-card px-5 py-4 shrink-0">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium"
                    style={{ background: meta.bg, color: meta.color }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: meta.color }} />
                    {meta.label}
                  </span>
                  <span className="font-mono text-xs font-semibold" style={{ color: 'var(--red-primary)' }}>
                    #{selectedChange.id}
                  </span>
                  <span
                    className="font-mono text-xs px-2 py-0.5 rounded-full"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
                  >
                    Patchset v{selectedChange.patchset}
                  </span>
                  <span
                    className="text-xs px-2 py-0.5 rounded-full"
                    style={{ background: 'rgba(23,128,75,0.09)', color: 'var(--status-approved)' }}
                  >
                    {selectedChange.ciLabel}
                  </span>
                </div>
                <h1 className="text-base font-semibold tracking-tight leading-snug">{selectedChange.title}</h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                  <span>
                    {t.authorLabel}{' '}
                    <strong className="font-medium" style={{ color: 'var(--ink-primary)' }}>
                      {selectedChange.authorName}
                    </strong>{' '}
                    <span className="font-mono" style={{ color: 'var(--ink-muted)' }}>
                      ({toWorkEmail(selectedChange.authorId, companyEmailDomain)})
                    </span>
                  </span>
                  <span>
                    {t.targetLabel}{' '}
                    <span
                      className="font-mono px-2 py-0.5 rounded-full font-medium"
                      style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
                    >
                      {selectedChange.targetBranch}
                    </span>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {selectedChange.status !== 'merged' && isLead ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditMode((v) => !v)}
                      className="btn-soft-pill px-3.5 py-2 text-xs font-medium cursor-pointer"
                    >
                      {editMode ? t.exitEdit : t.editDirectly}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRejectReason('');
                        setRejectModalOpen(true);
                      }}
                      className="btn-red-soft-pill px-3.5 py-2 text-xs font-semibold cursor-pointer"
                    >
                      {t.requestChanges}
                    </button>
                    <button
                      type="button"
                      disabled={selectedChange.status === 'rejected'}
                      onClick={() => {
                        onApproveMerge(selectedChange.id);
                        setFilter('merged');
                        setEditMode(false);
                      }}
                      className={`btn-red-pill px-4 py-2 text-xs font-semibold cursor-pointer ${
                        selectedChange.status === 'rejected' ? 'opacity-40 cursor-not-allowed' : ''
                      }`}
                    >
                      {t.approveMerge(selectedChange.targetBranch)}
                    </button>
                  </>
                ) : selectedChange.status === 'merged' ? (
                  <div
                    className="px-4 py-2 rounded-full text-xs font-medium"
                    style={{ background: 'rgba(23,128,75,0.10)', color: 'var(--status-approved)' }}
                  >
                    {t.mergedBanner(selectedChange.targetBranch)}
                  </div>
                ) : (
                  <div
                    className="px-4 py-2 rounded-full text-xs"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--ink-muted)' }}
                  >
                    {t.awaitingLead}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* File Strip + View Mode Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {selectedChange.files.map((f, idx) => {
                const active = idx === selectedFileIdx;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedFileIdx(idx)}
                    className="px-3.5 py-1.5 rounded-full text-xs font-mono flex items-center gap-2 cursor-pointer shrink-0 transition-all"
                    style={{
                      background: active ? 'var(--bg-white)' : 'transparent',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                      color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    }}
                  >
                    <span>{f.path}</span>
                    <span className="tabular-nums text-xs">
                      <span style={{ color: 'var(--diff-add-text)' }}>+{f.additions}</span>{' '}
                      <span style={{ color: 'var(--diff-del-text)' }}>-{f.deletions}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="seg-shell flex items-center text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('split')}
                  className={`px-3 py-1 font-medium cursor-pointer ${viewMode === 'split' ? 'seg-active' : ''}`}
                >
                  {t.modeSplit}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('unified')}
                  className={`px-3 py-1 font-medium cursor-pointer ${viewMode === 'unified' ? 'seg-active' : ''}`}
                >
                  {t.modeUnified}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowAudit((v) => !v)}
                className="btn-soft-pill px-3.5 py-1.5 text-xs font-medium cursor-pointer flex items-center gap-1.5"
              >
                <span>{t.activityBtn}</span>
                <span className="font-mono tabular-nums font-semibold" style={{ color: 'var(--red-primary)' }}>
                  {selectedChange.events.length}
                </span>
              </button>
            </div>
          </div>

          {/* Code Viewport + Activity Timeline */}
          <div className="flex-1 flex min-h-0 gap-3.5 overflow-hidden">
            <div className="flex-1 overflow-auto min-w-0">
              {currentFile && (
                <DiffViewer
                  lang={lang}
                  change={selectedChange}
                  file={currentFile}
                  viewMode={viewMode}
                  editMode={editMode}
                  onExitEdit={() => setEditMode(false)}
                  onSaveDirectEdit={(lines, note) => {
                    onDirectEdit(selectedChange.id, selectedFileIdx, lines, note);
                    setEditMode(false);
                  }}
                  onAddComment={(line, body, suggestion) =>
                    onAddComment(selectedChange.id, selectedFileIdx, line, body, suggestion)
                  }
                  onToggleResolve={(cid) => onToggleResolve(selectedChange.id, selectedFileIdx, cid)}
                  onApplySuggestion={(cid) => onApplySuggestion(selectedChange.id, selectedFileIdx, cid)}
                />
              )}
            </div>

            <aside
              className={`w-72 shrink-0 flex-col apple-card overflow-hidden min-h-0 ${
                showAudit ? 'flex' : 'hidden xl:flex'
              }`}
            >
              <div className="px-4 py-3.5 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border-soft)' }}>
                <span className="text-xs font-semibold">{t.auditTitle}</span>
                <span className="text-xs font-mono font-semibold" style={{ color: 'var(--red-primary)' }}>
                  #{selectedChange.id}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {[...selectedChange.events].reverse().map((ev, i) => (
                  <div key={i} className="relative pl-4" style={{ borderLeft: '1.5px solid var(--border-med)' }}>
                    <span
                      className="absolute -left-[4.5px] top-1.5 w-2 h-2 rounded-full"
                      style={{ background: 'var(--red-primary)' }}
                    />
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold">{ev.actor}</span>
                      <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>{ev.time}</span>
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                      {ev.action}
                    </div>
                    <div
                      className="text-xs mt-1.5 font-mono leading-relaxed px-3 py-2 rounded-xl break-words"
                      style={{ background: 'var(--bg-canvas)', color: 'var(--ink-muted)' }}
                    >
                      {ev.detail}
                    </div>
                  </div>
                ))}
              </div>
            </aside>
          </div>
            </>
          )}
        </main>
      </div>

      {/* Developer 2-Step Submit Modal */}
      {submitModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(20,20,22,0.38)', backdropFilter: 'blur(8px)' }}
        >
          <div className="w-full max-w-md overflow-hidden" style={{ background: 'var(--bg-white)', borderRadius: 22, boxShadow: 'var(--shadow-modal)' }}>
            <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{t.submitModalTitle}</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: 'var(--red-tint)', color: 'var(--red-primary)' }}>
                  {t.twoStepTag}
                </span>
              </div>
              <button type="button" onClick={() => setSubmitModalOpen(false)} className="cursor-pointer" style={{ color: 'var(--ink-muted)' }}>
                <X size={16} />
              </button>
            </div>

            {submitStep === 1 ? (
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
                    {t.targetBranchLabel}
                  </label>
                  <select
                    value={submitBranch}
                    onChange={(e) => setSubmitBranch(e.target.value)}
                    className="apple-input w-full px-3.5 py-2.5 text-xs font-mono"
                  >
                    <option value="main">main</option>
                    <option value="release/2.4">release/2.4</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
                    {t.commitMsgLabel}
                  </label>
                  <input
                    type="text"
                    value={submitTitle}
                    onChange={(e) => setSubmitTitle(e.target.value)}
                    className="apple-input w-full px-3.5 py-2.5 text-xs"
                  />
                </div>
                <div className="p-3.5 rounded-2xl text-xs leading-relaxed" style={{ background: 'var(--bg-canvas)', color: 'var(--ink-secondary)' }}>
                  {t.submitStep1Notice}
                </div>
                <div className="pt-1 flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setSubmitModalOpen(false)} className="btn-soft-pill px-4 py-2 text-xs font-medium cursor-pointer">
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!submitTitle.trim()) return;
                      setSubmitPasscode('');
                      setSubmitPasscodeErr(false);
                      setSubmitStep(2);
                    }}
                    className="btn-red-pill px-5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {t.nextVerifyPasscode}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 space-y-4">
                <div className="p-3.5 rounded-2xl space-y-1.5 text-xs" style={{ background: 'var(--bg-canvas)' }}>
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--ink-muted)' }}>{t.targetBranchLabel}</span>
                    <span className="font-mono font-semibold">{submitBranch}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="shrink-0" style={{ color: 'var(--ink-muted)' }}>{t.commitMsgLabel}</span>
                    <span className="truncate">{submitTitle}</span>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5 px-1">
                    <label className="text-xs font-semibold">{t.enterPasscodeLabel}</label>
                    <span className="text-xs font-mono" style={{ color: 'var(--ink-muted)' }}>
                      {t.demoCodeLabel} <span style={{ color: 'var(--red-primary)' }}>{passcode}</span>
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={6}
                    value={submitPasscode}
                    onChange={(e) => {
                      setSubmitPasscode(e.target.value);
                      setSubmitPasscodeErr(false);
                    }}
                    className="apple-input w-full px-4 py-3 text-sm font-mono tracking-[0.25em] uppercase text-center"
                  />
                  {submitPasscodeErr && (
                    <div className="mt-1.5 text-xs pl-1" style={{ color: 'var(--red-primary)' }}>
                      {t.passcodeMismatchErr}
                    </div>
                  )}
                </div>
                <div className="pt-1 flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setSubmitStep(1)} className="btn-soft-pill px-4 py-2 text-xs font-medium cursor-pointer">
                    {t.back}
                  </button>
                  <button type="button" onClick={handleConfirmSubmit} className="btn-red-pill px-5 py-2 text-xs font-semibold cursor-pointer">
                    {t.confirmSubmitBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lead 6-Char Passcode Modal */}
      {passcodeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(20,20,22,0.38)', backdropFilter: 'blur(8px)' }}
        >
          <div className="w-full max-w-sm overflow-hidden" style={{ background: 'var(--bg-white)', borderRadius: 22, boxShadow: 'var(--shadow-modal)' }}>
            <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <span className="text-sm font-semibold">{t.passcodeModalTitle}</span>
              <button type="button" onClick={() => setPasscodeModalOpen(false)} className="cursor-pointer" style={{ color: 'var(--ink-muted)' }}>
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                {t.passcodeRuleDesc}
              </p>
              <div>
                <label className="block text-xs font-medium mb-1.5 pl-1" style={{ color: 'var(--ink-secondary)' }}>
                  {t.activePasscodeLabel}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={passcodeDraft}
                    onChange={(e) => {
                      setPasscodeDraft(e.target.value);
                      setPasscodeErr(false);
                    }}
                    className="apple-input flex-1 px-3.5 py-2.5 text-sm font-mono tracking-[0.22em] uppercase text-center"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPasscodeDraft(generateAlphanumeric(6, true));
                      setPasscodeErr(false);
                    }}
                    className="btn-soft-pill px-3.5 py-2 text-xs font-medium cursor-pointer shrink-0"
                  >
                    {t.randomGen}
                  </button>
                </div>
                {passcodeErr && (
                  <div className="mt-1.5 text-xs pl-1" style={{ color: 'var(--red-primary)' }}>
                    {t.passcodeInvalidErr}
                  </div>
                )}
              </div>
            </div>
            <div className="px-6 py-3.5 flex items-center justify-end gap-2" style={{ background: 'var(--bg-canvas)', borderTop: '1px solid var(--border-soft)' }}>
              <button type="button" onClick={() => setPasscodeModalOpen(false)} className="btn-soft-pill px-4 py-2 text-xs font-medium cursor-pointer">
                {t.cancel}
              </button>
              <button type="button" onClick={handleSavePasscode} className="btn-red-pill px-5 py-2 text-xs font-semibold cursor-pointer">
                {t.savePasscodeBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(20,20,22,0.38)', backdropFilter: 'blur(8px)' }}
        >
          <div className="w-full max-w-md overflow-hidden" style={{ background: 'var(--bg-white)', borderRadius: 22, boxShadow: 'var(--shadow-modal)' }}>
            <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <span className="text-sm font-semibold">{t.rejectModalTitle}</span>
              <button type="button" onClick={() => setRejectModalOpen(false)} className="cursor-pointer" style={{ color: 'var(--ink-muted)' }}>
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                {t.rejectModalDesc}
              </p>
              <textarea
                rows={4}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder={t.rejectPlaceholder}
                className="apple-input w-full p-3.5 text-xs font-mono resize-none"
              />
            </div>
            <div className="px-6 py-3.5 flex items-center justify-end gap-2" style={{ background: 'var(--bg-canvas)', borderTop: '1px solid var(--border-soft)' }}>
              <button type="button" onClick={() => setRejectModalOpen(false)} className="btn-soft-pill px-4 py-2 text-xs font-medium cursor-pointer">
                {t.cancel}
              </button>
              <button type="button" onClick={handleConfirmReject} className="btn-red-pill px-5 py-2 text-xs font-semibold cursor-pointer">
                {t.confirmRejectBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
