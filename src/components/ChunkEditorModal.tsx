import { Merge, Scissors, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GrammarRole, PauseType, ThoughtGroup } from '../types';

interface ChunkEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  groups: ThoughtGroup[];
  onSave: (updated: ThoughtGroup[]) => void;
}

const PAUSE_CYCLE: PauseType[] = ['none', 'short', 'full'];
const ROLE_OPTIONS: GrammarRole[] = ['subject', 'verb', 'object', 'modifier', 'connector', 'clause'];

export function ChunkEditorModal({ isOpen, onClose, groups, onSave }: ChunkEditorModalProps) {
  const [draft, setDraft] = useState<ThoughtGroup[]>([]);

  useEffect(() => {
    if (isOpen) {
      setDraft(groups.map((g) => ({ ...g, stressWords: [...g.stressWords], linking: [...g.linking] })));
    }
  }, [isOpen, groups]);

  if (!isOpen) return null;

  function cyclePause(index: number) {
    setDraft((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const nextIdx = (PAUSE_CYCLE.indexOf(item.pause) + 1) % PAUSE_CYCLE.length;
        return { ...item, pause: PAUSE_CYCLE[nextIdx] };
      })
    );
  }

  function updateField(index: number, patch: Partial<ThoughtGroup>) {
    setDraft((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function splitGroup(index: number) {
    const target = draft[index];
    const words = target.text.trim().split(/\s+/);
    if (words.length < 2) return;
    const mid = Math.ceil(words.length / 2);
    const first: ThoughtGroup = {
      ...target,
      id: `${target.id}-a-${Date.now()}`,
      text: words.slice(0, mid).join(' '),
      pause: 'none',
    };
    const second: ThoughtGroup = {
      ...target,
      id: `${target.id}-b-${Date.now()}`,
      text: words.slice(mid).join(' '),
      stressWords: [],
      linking: [],
      note: '',
    };
    setDraft((prev) => [...prev.slice(0, index), first, second, ...prev.slice(index + 1)]);
  }

  function mergeWithNext(index: number) {
    if (index >= draft.length - 1) return;
    const curr = draft[index];
    const next = draft[index + 1];
    if (curr.paragraphIndex !== next.paragraphIndex) return;
    const merged: ThoughtGroup = {
      ...curr,
      text: `${curr.text.trim()} ${next.text.trim()}`,
      pause: next.pause,
      stressWords: Array.from(new Set([...curr.stressWords, ...next.stressWords])).slice(0, 4),
      linking: [...curr.linking, ...next.linking].slice(0, 3),
    };
    setDraft((prev) => [...prev.slice(0, index), merged, ...prev.slice(index + 2)]);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit thought groups"
    >
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="relative z-10 flex max-h-[88vh] w-full flex-col rounded-t-2xl border shadow-xl sm:max-w-3xl sm:rounded-xl"
        style={{
          backgroundColor: 'var(--fr-surface)',
          borderColor: 'var(--fr-border)',
          color: 'var(--fr-ink)',
        }}
      >
        <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: 'var(--fr-border)' }}>
          <div>
            <h2 className="font-display text-lg font-semibold">Edit Thought Groups</h2>
            <p className="text-xs" style={{ color: 'var(--fr-muted)' }}>
              Split long phrases, merge neighbors, toggle pause markers (/ or //), or edit stress words.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center rounded-lg"
            style={{ color: 'var(--fr-muted)' }}
            aria-label="Close chunk editor"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {draft.map((group, idx) => {
            const canMerge = idx < draft.length - 1 && draft[idx + 1].paragraphIndex === group.paragraphIndex;
            const canSplit = group.text.trim().split(/\s+/).length >= 2;
            const pauseLabel = group.pause === 'full' ? '// Full' : group.pause === 'short' ? '/ Short' : 'No pause';

            return (
              <div
                key={group.id}
                className="rounded-lg border p-3"
                style={{
                  borderColor: 'var(--fr-border)',
                  backgroundColor: 'var(--fr-canvas)',
                }}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <span className="font-mono-num text-xs shrink-0" style={{ color: 'var(--fr-muted)' }}>
                    P{group.paragraphIndex + 1} · {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={group.text}
                    onChange={(e) => updateField(idx, { text: e.target.value })}
                    aria-label={`Phrase ${idx + 1}`}
                    className="flex-1 rounded-md border px-2.5 py-1.5 text-sm"
                    style={{
                      backgroundColor: 'var(--fr-surface)',
                      borderColor: 'var(--fr-border)',
                      color: 'var(--fr-ink)',
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => cyclePause(idx)}
                      className="min-h-[32px] cursor-pointer rounded-md border px-2.5 text-xs font-medium whitespace-nowrap"
                      style={{
                        borderColor: group.pause !== 'none' ? 'var(--fr-accent)' : 'var(--fr-border)',
                        color: group.pause !== 'none' ? 'var(--fr-accent)' : 'var(--fr-muted)',
                      }}
                    >
                      {pauseLabel}
                    </button>
                    <select
                      value={group.role}
                      onChange={(e) => updateField(idx, { role: e.target.value as GrammarRole })}
                      aria-label={`Grammar role for phrase ${idx + 1}`}
                      className="min-h-[32px] rounded-md border px-2 text-xs"
                      style={{
                        backgroundColor: 'var(--fr-surface)',
                        borderColor: 'var(--fr-border)',
                        color: 'var(--fr-ink-secondary)',
                      }}
                    >
                      {ROLE_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!canSplit}
                      onClick={() => splitGroup(idx)}
                      title="Split phrase in half"
                      className="flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center rounded-md border disabled:opacity-35"
                      style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-ink-secondary)' }}
                    >
                      <Scissors className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMerge}
                      onClick={() => mergeWithNext(idx)}
                      title="Merge with next phrase"
                      className="flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center rounded-md border disabled:opacity-35"
                      style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-ink-secondary)' }}
                    >
                      <Merge className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={group.stressWords.join(', ')}
                    onChange={(e) =>
                      updateField(idx, {
                        stressWords: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Stress words (comma separated)"
                    className="flex-1 rounded-md border px-2.5 py-1 text-xs"
                    style={{
                      backgroundColor: 'var(--fr-surface)',
                      borderColor: 'var(--fr-border)',
                      color: 'var(--fr-ink-secondary)',
                    }}
                  />
                  <input
                    type="text"
                    value={group.note || ''}
                    onChange={(e) => updateField(idx, { note: e.target.value })}
                    placeholder="Optional prosody note"
                    className="flex-1 rounded-md border px-2.5 py-1 text-xs"
                    style={{
                      backgroundColor: 'var(--fr-surface)',
                      borderColor: 'var(--fr-border)',
                      color: 'var(--fr-ink-secondary)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t px-5 py-3.5" style={{ borderColor: 'var(--fr-border)' }}>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] cursor-pointer rounded-lg border px-4 text-sm font-medium"
            style={{ borderColor: 'var(--fr-border)', color: 'var(--fr-ink-secondary)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft.filter((g) => g.text.trim().length > 0));
              onClose();
            }}
            className="min-h-[40px] cursor-pointer rounded-lg px-5 text-sm font-semibold"
            style={{ backgroundColor: 'var(--fr-accent)', color: 'var(--fr-accent-ink)' }}
          >
            Apply Adjustments
          </button>
        </div>
      </div>
    </div>
  );
}
