"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  DEFAULT_WORKSPACE_PROJECT_ID,
  getWorkspaceSample,
  type WorkspaceSourceSample,
} from "./sampleData";
import WorkspaceProjectSwitcher from "./WorkspaceProjectSwitcher";

interface RequestPaneProps {
  /** Optional project ID so each project shows strictly its own request text. */
  projectId?: string;
  highlightedQuote?: string;
}

const SOURCE_TYPE_LABELS: Record<string, string> = {
  paste: "Paste",
  chat: "Chat",
  pdf: "PDF",
  voice: "Voice",
  extension: "Browser extension",
};

export function renderHighlightedRequest(
  rawText: string,
  highlightedQuote: string,
  markRef?: React.RefObject<HTMLElement | null>
) {
  const trimmed = highlightedQuote.trim();
  if (!trimmed) return rawText;

  const idx = rawText.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx === -1) return rawText;

  const before = rawText.slice(0, idx);
  const match = rawText.slice(idx, idx + trimmed.length);
  const after = rawText.slice(idx + trimmed.length);

  return (
    <>
      {before}
      <mark
        ref={markRef}
        className="rounded bg-amber-200 px-0.5 font-medium text-slate-900 ring-2 ring-amber-300/70"
      >
        {match}
      </mark>
      {after}
    </>
  );
}

/**
 * Displays the unchanged original request for the active project.
 * Owner: Shourya (frontend/workspace/).
 * Includes an internal Sample project switcher until AppShell passes `projectId`.
 */
export default function RequestPane({
  projectId,
  highlightedQuote = "",
}: RequestPaneProps) {
  const [sampleProjectId, setSampleProjectId] = useState(
    DEFAULT_WORKSPACE_PROJECT_ID
  );
  const effectiveProjectId = projectId ?? sampleProjectId;
  const bundle = getWorkspaceSample(effectiveProjectId);
  const markRef = useRef<HTMLElement | null>(null);
  const [liveSource, setLiveSource] = useState<WorkspaceSourceSample | null>(null);
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLiveSource(null);
    setIsLive(false);

    async function loadSources() {
      try {
        const sources = await apiFetch<
          {
            id: string;
            project_id: string;
            source_type: WorkspaceSourceSample["source_type"];
            title: string;
            raw_text: string;
            received_at: string;
          }[]
        >(`/projects/${effectiveProjectId}/sources/`);
        if (!cancelled && Array.isArray(sources) && sources.length > 0) {
          const first = sources[0];
          setLiveSource({
            id: first.id,
            project_id: first.project_id,
            source_type: first.source_type,
            title: first.title,
            raw_text: first.raw_text,
            received_label: first.received_at
              ? new Date(first.received_at).toLocaleDateString()
              : "Live",
          });
          setIsLive(true);
        }
      } catch {
        // Fallback to per-project sample data when offline / not signed in / 501.
      }
    }

    loadSources();
    return () => {
      cancelled = true;
    };
  }, [effectiveProjectId]);

  useEffect(() => {
    if (highlightedQuote && markRef.current) {
      markRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightedQuote, effectiveProjectId]);

  const source = liveSource ?? bundle?.source;

  if (!source) {
    return (
      <div className="space-y-3">
        {!projectId && (
          <WorkspaceProjectSwitcher
            activeProjectId={effectiveProjectId}
            onChange={setSampleProjectId}
          />
        )}
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Original Request</h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
            Sample data
          </span>
        </div>
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
          No sample request is available for project ID{" "}
          <code className="rounded bg-slate-200 px-1 py-0.5">
            {effectiveProjectId}
          </code>{" "}
          yet. Connect this screen to{" "}
          <code>GET /projects/{effectiveProjectId}/sources/</code> to load it.
        </div>
      </div>
    );
  }

  const trimmedQuote = highlightedQuote.trim();
  const quoteMatches =
    Boolean(trimmedQuote) &&
    source.raw_text.toLowerCase().includes(trimmedQuote.toLowerCase());
  const quoteNotFound = Boolean(trimmedQuote) && !quoteMatches;

  return (
    <div className="space-y-4">
      {!projectId && (
        <WorkspaceProjectSwitcher
          activeProjectId={effectiveProjectId}
          onChange={setSampleProjectId}
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">Original Request</h3>
          <p className="truncate text-[11px] text-slate-500">
            {bundle ? `${bundle.project_name} · ${bundle.client_name}` : source.title || "Project source"}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
          {isLive ? "Live" : "Sample data"}
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="truncate">
            Source: {SOURCE_TYPE_LABELS[source.source_type] ?? source.source_type} (
            unchanged)
          </span>
          <span className="shrink-0">{source.received_label}</span>
        </div>
        <p className="text-sm leading-relaxed text-slate-800">
          {renderHighlightedRequest(source.raw_text, highlightedQuote, markRef)}
        </p>
      </div>

      {quoteNotFound ? (
        <p
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
        >
          Quote &ldquo;{trimmedQuote}&rdquo; was not found in this project&apos;s
          original request — nothing highlighted.
        </p>
      ) : quoteMatches ? (
        <p className="text-xs text-amber-800">
          Highlighting quote: &ldquo;{trimmedQuote}&rdquo;
        </p>
      ) : (
        <p className="text-xs text-slate-500">
          Tip: In the Points tab, click a point with a quote to highlight its exact words
          directly above the cards. Original messages stay unchanged.
        </p>
      )}
    </div>
  );
}
