import React, { useMemo, useState } from 'react';
import type { ChangeItem, FileDiff, Lang, ReviewComment } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { buildSplitRows, computeDiff } from '../utils/diff';

interface DiffViewerProps {
  lang: Lang;
  change: ChangeItem;
  file: FileDiff;
  viewMode: 'split' | 'unified';
  editMode: boolean;
  onExitEdit: () => void;
  onSaveDirectEdit: (newHeadLines: string[], note: string) => void;
  onAddComment: (line: number, body: string, suggestion: string | null) => void;
  onToggleResolve: (commentId: string) => void;
  onApplySuggestion: (commentId: string) => void;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({
  lang,
  change,
  file,
  viewMode,
  editMode,
  onExitEdit,
  onSaveDirectEdit,
  onAddComment,
  onToggleResolve,
  onApplySuggestion,
}) => {
  const t = TRANSLATIONS[lang];
  const [activeCommentLine, setActiveCommentLine] = useState<{ line: number; defaultCode: string } | null>(null);
  const [commentBody, setCommentBody] = useState('');
  const [includeSuggestion, setIncludeSuggestion] = useState(false);
  const [suggestionCode, setSuggestionCode] = useState('');

  const [editText, setEditText] = useState(() => file.headLines.join('\n'));
  const [editNote, setEditNote] = useState('Lead inline refinement');

  React.useEffect(() => {
    setEditText(file.headLines.join('\n'));
    setActiveCommentLine(null);
  }, [file.path, change.id, change.patchset, editMode]);

  const ops = useMemo(() => computeDiff(file.baseLines, file.headLines), [file.baseLines, file.headLines]);
  const splitRows = useMemo(() => buildSplitRows(ops), [ops]);

  const openComposer = (line: number, defaultCode: string) => {
    setActiveCommentLine({ line, defaultCode });
    setCommentBody('');
    setIncludeSuggestion(false);
    setSuggestionCode(defaultCode);
  };

  const submitComment = () => {
    if (!activeCommentLine || !commentBody.trim()) return;
    onAddComment(activeCommentLine.line, commentBody.trim(), includeSuggestion ? suggestionCode : null);
    setActiveCommentLine(null);
  };

  const renderCommentCard = (cm: ReviewComment) => (
    <div
      key={cm.id}
      className="my-2.5 mx-3 rounded-2xl overflow-hidden"
      style={{ background: 'var(--bg-white)', boxShadow: 'var(--shadow-card)' }}
    >
      <div
        className="px-4 py-2.5 flex items-center justify-between text-xs"
        style={{ background: 'var(--bg-canvas)', borderBottom: '1px solid var(--border-soft)' }}
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold">{cm.author}</span>
          <span
            className="px-2 py-0.5 rounded-full"
            style={{ background: 'var(--red-tint)', color: 'var(--red-primary)', fontSize: 11 }}
          >
            {cm.role}
          </span>
          <span style={{ color: 'var(--ink-muted)' }}>
            L{cm.line} · {cm.time}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onToggleResolve(cm.id)}
          className="text-xs cursor-pointer font-medium"
          style={{ color: cm.resolved ? 'var(--status-approved)' : 'var(--ink-muted)' }}
        >
          {cm.resolved ? t.resolved : t.markResolved}
        </button>
      </div>
      <div className="px-4 py-3 text-xs leading-relaxed">{cm.body}</div>
      {cm.suggestion && (
        <div className="mx-4 mb-3.5 rounded-xl overflow-hidden" style={{ border: '1px solid var(--border-soft)' }}>
          <div
            className="px-3 py-1.5 flex items-center justify-between text-xs"
            style={{ background: 'var(--bg-canvas)', color: 'var(--ink-muted)', borderBottom: '1px solid var(--border-soft)' }}
          >
            <span>{t.suggestedReplacement}</span>
            {!cm.applied ? (
              <button
                type="button"
                onClick={() => onApplySuggestion(cm.id)}
                className="font-semibold cursor-pointer"
                style={{ color: 'var(--red-primary)' }}
              >
                {t.applySuggestion}
              </button>
            ) : (
              <span style={{ color: 'var(--status-approved)' }}>{t.applied}</span>
            )}
          </div>
          <pre
            className="px-3 py-2 m-0 text-xs font-mono overflow-x-auto"
            style={{ background: 'var(--diff-add-bg)', color: 'var(--diff-add-text)' }}
          >
            + {cm.suggestion}
          </pre>
        </div>
      )}
    </div>
  );

  const renderComposer = (line: number) => (
    <div
      className="my-2.5 mx-3 rounded-2xl overflow-hidden"
      style={{ background: 'var(--bg-white)', boxShadow: 'var(--shadow-card)' }}
    >
      <div
        className="px-4 py-2.5 flex items-center justify-between text-xs"
        style={{ background: 'var(--bg-canvas)', borderBottom: '1px solid var(--border-soft)' }}
      >
        <span className="font-medium" style={{ color: 'var(--ink-secondary)' }}>
          {t.commentHeader(line)}
        </span>
        <button type="button" onClick={() => setActiveCommentLine(null)} className="cursor-pointer" style={{ color: 'var(--ink-muted)' }}>
          {t.cancel}
        </button>
      </div>
      <div className="p-3.5 space-y-2.5">
        <textarea
          rows={2}
          value={commentBody}
          onChange={(e) => setCommentBody(e.target.value)}
          placeholder={t.commentPlaceholder}
          className="apple-input w-full p-3 text-xs resize-none"
        />
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs cursor-pointer pl-1" style={{ color: 'var(--ink-secondary)' }}>
            <input
              type="checkbox"
              checked={includeSuggestion}
              onChange={(e) => setIncludeSuggestion(e.target.checked)}
              style={{ accentColor: 'var(--red-primary)' }}
            />
            <span>{t.attachSuggestion}</span>
          </label>
          {includeSuggestion && (
            <input
              type="text"
              value={suggestionCode}
              onChange={(e) => setSuggestionCode(e.target.value)}
              className="apple-input w-full px-3 py-2 text-xs font-mono"
              style={{ color: 'var(--diff-add-text)' }}
            />
          )}
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={submitComment} className="btn-red-pill px-4 py-1.5 text-xs font-semibold cursor-pointer">
            {t.postSuggestion}
          </button>
        </div>
      </div>
    </div>
  );

  // Direct Inline Edit Mode
  if (editMode) {
    return (
      <div className="apple-card p-5 space-y-3.5 max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs flex items-center gap-2">
            <span
              className="px-2.5 py-0.5 rounded-full font-semibold"
              style={{ background: 'var(--red-tint)', color: 'var(--red-primary)' }}
            >
              {t.editModeTitle}
            </span>
            <span className="font-mono" style={{ color: 'var(--ink-muted)' }}>
              {file.path}
            </span>
          </div>
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            {t.editModeSub(change.patchset + 1)}
          </span>
        </div>
        <textarea
          rows={17}
          spellCheck={false}
          value={editText}
          onChange={(e) => setEditText(e.target.value)}
          className="apple-input w-full p-4 text-xs leading-6 font-mono resize-y"
        />
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <input
            type="text"
            value={editNote}
            onChange={(e) => setEditNote(e.target.value)}
            className="apple-input flex-1 px-3.5 py-2 text-xs"
          />
          <div className="flex items-center gap-2">
            <button type="button" onClick={onExitEdit} className="btn-soft-pill px-4 py-2 text-xs font-medium cursor-pointer">
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={() => onSaveDirectEdit(editText.split('\n'), editNote.trim() || 'Lead inline edit')}
              className="btn-red-pill px-5 py-2 text-xs font-semibold cursor-pointer"
            >
              {t.savePatchset(change.patchset + 1)}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Split View: Left (Before) / Right (After) separate rounded blocks
  if (viewMode === 'split') {
    return (
      <div className="min-w-[640px]">
        <div className="grid grid-cols-2 gap-3.5 sticky top-0 z-10" style={{ background: 'var(--bg-canvas)' }}>
          <div
            className="px-4 py-2.5 text-xs flex items-center justify-between"
            style={{ background: 'var(--bg-white)', border: '1px solid var(--border-soft)', borderRadius: '16px 16px 0 0' }}
          >
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--red-primary)' }} />
              <span className="font-semibold">{t.beforeTitle}</span>
              <span className="font-mono" style={{ color: 'var(--ink-muted)' }}>
                Base · {change.targetBranch}
              </span>
            </div>
            <span className="font-mono tabular-nums font-medium" style={{ color: 'var(--diff-del-text)' }}>
              {t.linesRemoved(file.deletions)}
            </span>
          </div>
          <div
            className="px-4 py-2.5 text-xs flex items-center justify-between"
            style={{ background: 'var(--bg-white)', border: '1px solid var(--border-soft)', borderRadius: '16px 16px 0 0' }}
          >
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--status-approved)' }} />
              <span className="font-semibold">{t.afterTitle}</span>
              <span className="font-mono" style={{ color: 'var(--ink-muted)' }}>
                Patchset v{change.patchset}
              </span>
            </div>
            <span style={{ color: 'var(--ink-muted)' }}>{t.hoverHint}</span>
          </div>
        </div>

        <div>
          {splitRows.map((row, idx) => {
            const l = row.left;
            const r = row.right;
            const lBg = !l ? 'var(--diff-empty-bg)' : l.type === 'del' ? 'var(--diff-del-bg)' : 'var(--bg-white)';
            const rBg = !r ? 'var(--diff-empty-bg)' : r.type === 'add' ? 'var(--diff-add-bg)' : 'var(--bg-white)';
            const lGutter = l && l.type === 'del' ? 'var(--diff-del-gutter)' : 'transparent';
            const rGutter = r && r.type === 'add' ? 'var(--diff-add-gutter)' : 'transparent';
            const lineComments = r ? file.comments.filter((cm) => cm.line === r.num) : [];
            const composingHere = Boolean(r && activeCommentLine && activeCommentLine.line === r.num);

            return (
              <React.Fragment key={idx}>
                <div className="diff-row grid grid-cols-2 gap-3.5 text-xs font-mono leading-6">
                  <div
                    className="flex min-w-0"
                    style={{
                      background: lBg,
                      borderLeft: '1px solid var(--border-soft)',
                      borderRight: '1px solid var(--border-soft)',
                      borderBottom: '1px solid rgba(0,0,0,0.025)',
                    }}
                  >
                    <div
                      className="w-10 shrink-0 text-right pr-2 select-none tabular-nums"
                      style={{ background: lGutter, color: 'var(--ink-muted)' }}
                    >
                      {l ? l.num : ''}
                    </div>
                    <div
                      className="w-4 shrink-0 text-center select-none font-semibold"
                      style={{ color: 'var(--diff-del-text)' }}
                    >
                      {l && l.type === 'del' ? '-' : ''}
                    </div>
                    <div
                      className="flex-1 pr-3 whitespace-pre overflow-x-auto"
                      style={{ color: l && l.type === 'del' ? 'var(--diff-del-text)' : 'var(--ink-secondary)' }}
                    >
                      {l ? l.text : ''}
                    </div>
                  </div>

                  <div
                    className="flex min-w-0 relative"
                    style={{
                      background: rBg,
                      borderLeft: '1px solid var(--border-soft)',
                      borderRight: '1px solid var(--border-soft)',
                      borderBottom: '1px solid rgba(0,0,0,0.025)',
                    }}
                  >
                    <div
                      className="w-10 shrink-0 text-right pr-2 select-none tabular-nums relative"
                      style={{ background: rGutter, color: 'var(--ink-muted)' }}
                    >
                      {r && (
                        <>
                          <button
                            type="button"
                            onClick={() => openComposer(r.num, r.text)}
                            className="line-comment-trigger absolute left-0.5 top-1 w-4 h-4 rounded-full flex items-center justify-center text-xs cursor-pointer text-white"
                            style={{ background: 'var(--red-primary)' }}
                          >
                            +
                          </button>
                          <span>{r.num}</span>
                        </>
                      )}
                    </div>
                    <div
                      className="w-4 shrink-0 text-center select-none font-semibold"
                      style={{ color: 'var(--diff-add-text)' }}
                    >
                      {r && r.type === 'add' ? '+' : ''}
                    </div>
                    <div
                      className="flex-1 pr-3 whitespace-pre overflow-x-auto"
                      style={{ color: r && r.type === 'add' ? 'var(--diff-add-text)' : 'var(--ink-primary)' }}
                    >
                      {r ? r.text : ''}
                    </div>
                  </div>
                </div>

                {(lineComments.length > 0 || composingHere) && r && (
                  <div className="grid grid-cols-2 gap-3.5">
                    <div />
                    <div
                      style={{
                        borderLeft: '1px solid var(--border-soft)',
                        borderRight: '1px solid var(--border-soft)',
                        background: 'var(--bg-canvas)',
                      }}
                    >
                      {lineComments.map(renderCommentCard)}
                      {composingHere && renderComposer(r.num)}
                    </div>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <div
            className="h-3"
            style={{ background: 'var(--bg-white)', border: '1px solid var(--border-soft)', borderTop: 'none', borderRadius: '0 0 16px 16px' }}
          />
          <div
            className="h-3"
            style={{ background: 'var(--bg-white)', border: '1px solid var(--border-soft)', borderTop: 'none', borderRadius: '0 0 16px 16px' }}
          />
        </div>
      </div>
    );
  }

  // Unified View
  return (
    <div className="apple-card overflow-hidden">
      <div
        className="px-5 py-3 text-xs flex items-center justify-between"
        style={{ borderBottom: '1px solid var(--border-soft)', color: 'var(--ink-muted)' }}
      >
        <span className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
          {t.unifiedHeader} · {file.path}
        </span>
        <span>{t.hoverHint}</span>
      </div>
      <div>
        {ops.map((op, idx) => {
          const bg = op.type === 'add' ? 'var(--diff-add-bg)' : op.type === 'del' ? 'var(--diff-del-bg)' : 'var(--bg-white)';
          const textColor =
            op.type === 'add' ? 'var(--diff-add-text)' : op.type === 'del' ? 'var(--diff-del-text)' : 'var(--ink-primary)';
          const sign = op.type === 'add' ? '+' : op.type === 'del' ? '-' : ' ';
          const text = op.type === 'del' ? op.left ?? '' : op.right ?? '';
          const lineComments = op.rightNum ? file.comments.filter((cm) => cm.line === op.rightNum) : [];
          const composingHere = Boolean(op.rightNum && activeCommentLine && activeCommentLine.line === op.rightNum);

          return (
            <React.Fragment key={idx}>
              <div
                className="diff-row flex text-xs font-mono leading-6"
                style={{ background: bg, borderBottom: '1px solid rgba(0,0,0,0.025)' }}
              >
                <div className="w-11 shrink-0 text-right pr-2 select-none tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                  {op.leftNum || ''}
                </div>
                <div className="w-11 shrink-0 text-right pr-2 select-none tabular-nums relative" style={{ color: 'var(--ink-muted)' }}>
                  {op.rightNum && (
                    <>
                      <button
                        type="button"
                        onClick={() => openComposer(op.rightNum!, text)}
                        className="line-comment-trigger absolute left-0.5 top-1 w-4 h-4 rounded-full flex items-center justify-center text-xs cursor-pointer text-white"
                        style={{ background: 'var(--red-primary)' }}
                      >
                        +
                      </button>
                      <span>{op.rightNum}</span>
                    </>
                  )}
                </div>
                <div className="w-5 shrink-0 text-center select-none font-semibold" style={{ color: textColor }}>
                  {sign}
                </div>
                <div className="flex-1 pr-4 whitespace-pre overflow-x-auto" style={{ color: textColor }}>
                  {text}
                </div>
              </div>
              {lineComments.map(renderCommentCard)}
              {composingHere && op.rightNum && renderComposer(op.rightNum)}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
