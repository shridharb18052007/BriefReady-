"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Sparkles, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { SAMPLE_CHANGES } from "@/lib/sampleData";
import { useWorkspace } from "@/lib/workspaceContext";
import type { ChangeItem } from "@/lib/types";

interface ChangesPaneProps {
  projectId?: string | null;
}

type ChangeRecord = ChangeItem & {
  status?: string;
  approval_status?: string;
  description?: string;
  impact_summary?: string;
  quote?: string;
  estimated_hours?: number | string | null;
  estimated_charge?: number | string | null;
};

export default function ChangesPane({ projectId }: ChangesPaneProps) {
  const { isSignedIn } = useWorkspace();
  const [changes, setChanges] = useState<ChangeRecord[]>(() =>
    isSignedIn ? [] : (SAMPLE_CHANGES as ChangeRecord[])
  );
  const [messageText, setMessageText] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [targetFields, setTargetFields] = useState<Record<string, string>>({});

  const loadChanges = useCallback(async () => {
    if (!isSignedIn) {
      setChanges(SAMPLE_CHANGES);
      return;
    }
    if (!projectId) {
      setChanges([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<ChangeRecord[]>(
        `/projects/${encodeURIComponent(projectId)}/changes/`
      );
      setChanges(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load changes.");
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, projectId]);

  useEffect(() => {
    loadChanges();
  }, [loadChanges]);

  async function handleCheckChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId || !isSignedIn || !messageText.trim()) return;
    setChecking(true);
    setError(null);
    try {
      await apiFetch(`/projects/${encodeURIComponent(projectId)}/changes/`, {
        method: "POST",
        body: JSON.stringify({ raw_text: messageText.trim() }),
      });
      setMessageText("");
      await loadChanges();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to check changes.");
    } finally {
      setChecking(false);
    }
  }

  async function handleDecision(changeId: string, decision: "approved" | "rejected") {
    if (!projectId || !isSignedIn) return;
    try {
      const targetField = targetFields[changeId] || "";
      const updated =
        decision === "approved"
          ? await apiFetch<ChangeRecord | { change?: ChangeRecord }>(
              `/projects/${encodeURIComponent(projectId)}/changes/${encodeURIComponent(changeId)}/approve/`,
              {
                method: "POST",
                body: JSON.stringify(targetField ? { target_field: targetField } : {}),
              }
            )
          : await apiFetch<ChangeRecord>(
              `/projects/${encodeURIComponent(projectId)}/changes/${encodeURIComponent(changeId)}/`,
              {
                method: "PATCH",
                body: JSON.stringify({ approval_status: "rejected" }),
              }
            );
      const nextChange =
        updated && typeof updated === "object" && "id" in updated
          ? (updated as ChangeRecord)
          : updated && typeof updated === "object" && "change" in updated && updated.change
            ? updated.change
            : null;
      if (nextChange) {
        setChanges((prev) => prev.map((c) => (c.id === changeId ? { ...c, ...nextChange } : c)));
      } else {
        await loadChanges();
      }
      window.dispatchEvent(
        new CustomEvent("briefready:project-updated", { detail: { projectId } })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update change.");
    }
  }

  const revisionsDone = changes.filter(
    (c) => (c.approval_status ?? c.status ?? "pending") === "approved"
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">
          Scope &amp; Change Requests
        </h3>
        <span className="rounded-full border border-[#E3DDD3] bg-[#F5F1EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#1C1E26] tabular-nums">
          Revisions: {revisionsDone} approved · {changes.length} from client chat
        </span>
      </div>

      {isSignedIn && projectId && (
        <form onSubmit={handleCheckChanges} className="space-y-2">
          <textarea
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            placeholder="Paste a new client message (e.g. 'also add a menu card')..."
            rows={2}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={checking || !messageText.trim()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#C24926] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#A93715] disabled:opacity-50"
          >
            {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Check Changes
          </button>
        </form>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading changes...
        </div>
      ) : changes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
          No change requests yet.
        </div>
      ) : (
        <div className="space-y-3">
          {changes.map((c) => {
            const approval = c.approval_status ?? c.status ?? "pending";
            return (
            <div key={c.id} className="rounded-xl border border-[#E3DDD3] bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-[#FEF4D8] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#1C1E26]">
                  {c.change_type}
                </span>
                <span className="text-[11px] capitalize text-slate-400">
                  {approval}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-800">{c.summary ?? c.description}</p>
              {(c.quote ?? c.impact_summary) && (
                <p className="mt-1 text-xs text-slate-500">
                  {c.quote ? `Quote: "${c.quote}"` : `Impact: ${c.impact_summary}`}
                </p>
              )}
              {(c.estimated_hours != null || c.estimated_charge != null) && (
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-medium text-[#525666]">
                  {c.estimated_hours != null && (
                    <span className="rounded bg-[#F5F1EA] px-2 py-0.5">
                      Est. hours: {c.estimated_hours}h
                    </span>
                  )}
                  {c.estimated_charge != null && (
                    <span className="rounded bg-[#F5F1EA] px-2 py-0.5">
                      Est. charge: {c.estimated_charge}
                    </span>
                  )}
                </div>
              )}
              {isSignedIn && approval === "pending" && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Affected brief item"
                    value={targetFields[c.id] ?? ""}
                    onChange={(e) =>
                      setTargetFields((prev) => ({ ...prev, [c.id]: e.target.value }))
                    }
                    className="rounded-lg border border-[#E3DDD3] bg-[#FAF8F4] px-2 py-1 text-[11px] text-[#1C1E26]"
                  >
                    <option value="">Auto-match brief item</option>
                    <option value="goal">Goal</option>
                    <option value="deliverables">Deliverables</option>
                    <option value="deadline">Deadline</option>
                    <option value="price">Price</option>
                    <option value="revisions">Revisions</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDecision(c.id, "approved")}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3 w-3" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision(c.id, "rejected")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <X className="h-3 w-3" /> Reject
                  </button>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
