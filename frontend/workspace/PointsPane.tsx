"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Sparkles,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useWorkspace } from "@/lib/workspaceContext";
import type { PointItem } from "@/lib/types";
import ProjectSuggestionBox from "./ProjectSuggestionBox";
import { renderHighlightedRequest } from "./RequestPane";
import {
  DEFAULT_WORKSPACE_PROJECT_ID,
  getWorkspaceSample,
} from "./sampleData";
import WorkspaceProjectSwitcher from "./WorkspaceProjectSwitcher";

interface PointsPaneProps {
  /** Optional project ID so each project shows strictly its own request and points. */
  projectId?: string;
  /**
   * Kept for backwards compatibility with existing callers (e.g. AppShell).
   * Clicking a point highlights its quote inside the split view WITHOUT switching tabs.
   */
  onSelectQuote?: (quote: string) => void;
}

type FilterKey = "all" | "confirmed" | "unclear" | "missing";

const LABEL_STYLES: Record<PointItem["label"], string> = {
  confirmed: "bg-emerald-100 text-emerald-800 border-emerald-200",
  unclear: "bg-amber-100 text-amber-800 border-amber-200",
  missing: "bg-rose-100 text-rose-800 border-rose-200",
};

const SOURCE_TYPE_LABELS: Record<string, string> = {
  paste: "Paste",
  chat: "Chat",
  pdf: "PDF",
  voice: "Voice",
  extension: "Browser extension",
};

/**
 * Split-view workspace — Owner: Shourya (frontend/workspace/).
 * - Sticky Original Request stays visible on top while point cards scroll below.
 * - Clicking a point highlights its exact quote inline without switching tabs.
 * - If a quote is not found in the original request, highlights nothing and says so.
 * - Includes an internal Sample project switcher until AppShell passes `projectId`,
 *   plus a collapsible Project Suggestion box to test messages directly.
 */
export default function PointsPane({ projectId, onSelectQuote }: PointsPaneProps) {
  const { isSignedIn } = useWorkspace();
  const [sampleProjectId, setSampleProjectId] = useState(
    DEFAULT_WORKSPACE_PROJECT_ID
  );
  const effectiveProjectId = projectId ?? sampleProjectId;
  const bundle = isSignedIn ? undefined : getWorkspaceSample(effectiveProjectId);

  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [selectedQuote, setSelectedQuote] = useState<string>("");
  const [showSuggestionTester, setShowSuggestionTester] = useState(false);
  const [livePoints, setLivePoints] = useState<PointItem[] | null>(null);
  const [liveSourceText, setLiveSourceText] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);
  const markRef = useRef<HTMLElement | null>(null);

  // Strictly reset highlight, filters, and live cache whenever active project changes.
  useEffect(() => {
    setActiveFilter("all");
    setSelectedPointId(null);
    setSelectedQuote("");
    setLivePoints(null);
    setLiveSourceText(null);
    setIsLive(false);

    let cancelled = false;
    if (!isSignedIn || !projectId) {
      return;
    }

    async function loadLiveWorkspace() {
      try {
        const [sources, points] = await Promise.all([
          apiFetch<{ raw_text: string }[]>(`/projects/${encodeURIComponent(projectId!)}/sources/`),
          apiFetch<PointItem[]>(`/projects/${encodeURIComponent(projectId!)}/points/`),
        ]);
        if (!cancelled) {
          if (Array.isArray(sources) && sources.length > 0) {
            setLiveSourceText(
              sources
                .map((s) => s.raw_text)
                .filter((t) => typeof t === "string" && t.trim().length > 0)
                .join("\n\n---\n\n")
            );
          }
          if (Array.isArray(points)) {
            setLivePoints(points);
            setIsLive(true);
          }
        }
      } catch {
        // Keep empty state for signed-in user; never fall back to sample data.
      }
    }
    loadLiveWorkspace();
    const handleUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ projectId?: string }>).detail;
      if (!detail?.projectId || detail.projectId === projectId) {
        loadLiveWorkspace();
      }
    };
    window.addEventListener("briefready:project-updated", handleUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("briefready:project-updated", handleUpdated);
    };
  }, [effectiveProjectId, isSignedIn, projectId]);

  useEffect(() => {
    if (selectedQuote && markRef.current) {
      markRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [selectedQuote, effectiveProjectId]);

  const [editingPointId, setEditingPointId] = useState<string | null>(null);
  const [editPointText, setEditPointText] = useState("");
  const [editPointLabel, setEditPointLabel] = useState<PointItem["label"]>("confirmed");
  const [savingPoint, setSavingPoint] = useState(false);

  async function handleSavePointEdit(pointId: string) {
    if (!projectId || !editPointText.trim()) return;
    setSavingPoint(true);
    try {
      const updated = await apiFetch<PointItem>(
        `/projects/${encodeURIComponent(projectId)}/points/${encodeURIComponent(pointId)}/`,
        {
          method: "PATCH",
          body: JSON.stringify({
            text: editPointText.trim(),
            label: editPointLabel,
          }),
        }
      );
      setLivePoints((prev) =>
        (prev ?? []).map((p) => (p.id === pointId ? updated : p))
      );
      setEditingPointId(null);
      window.dispatchEvent(
        new CustomEvent("briefready:project-updated", { detail: { projectId } })
      );
    } finally {
      setSavingPoint(false);
    }
  }

  const activePoints = livePoints ?? bundle?.points ?? [];
  const activeRawText = liveSourceText ?? bundle?.source.raw_text ?? "";

  const counts = useMemo(() => {
    return {
      all: activePoints.length,
      confirmed: activePoints.filter((p) => p.label === "confirmed").length,
      unclear: activePoints.filter((p) => p.label === "unclear").length,
      missing: activePoints.filter((p) => p.label === "missing").length,
    };
  }, [activePoints]);

  const filteredPoints = useMemo(() => {
    if (activeFilter === "all") return activePoints;
    return activePoints.filter((p) => p.label === activeFilter);
  }, [activePoints, activeFilter]);

  if (!bundle && !isLive) {
    if (isSignedIn) {
      return (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Points Split View</h3>
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
            No points extracted for this project yet.
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {!projectId && (
          <WorkspaceProjectSwitcher
            activeProjectId={effectiveProjectId}
            onChange={setSampleProjectId}
          />
        )}
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Points Split View</h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
            Sample data
          </span>
        </div>
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
          No sample points are available for project ID{" "}
          <code className="rounded bg-slate-200 px-1 py-0.5">
            {effectiveProjectId}
          </code>{" "}
          yet. Each project stays isolated — connect this screen to{" "}
          <code>GET /projects/{effectiveProjectId}/points/</code> to load real data.
        </div>
      </div>
    );
  }

  const filterTabs: { key: FilterKey; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "confirmed", label: "Confirmed", count: counts.confirmed },
    { key: "unclear", label: "Unclear", count: counts.unclear },
    { key: "missing", label: "Missing", count: counts.missing },
  ];

  const trimmedQuote = selectedQuote.trim();
  const quoteExistsInSource =
    Boolean(trimmedQuote) &&
    activeRawText.toLowerCase().includes(trimmedQuote.toLowerCase());
  const quoteNotFound = Boolean(trimmedQuote) && !quoteExistsInSource;

  function handlePointClick(point: PointItem) {
    if (selectedPointId === point.id) {
      setSelectedPointId(null);
      setSelectedQuote("");
      return;
    }
    setSelectedPointId(point.id);
    setSelectedQuote(point.quote || "");
  }

  return (
    <div className="space-y-4">
      {!projectId && (
        <WorkspaceProjectSwitcher
          activeProjectId={effectiveProjectId}
          onChange={setSampleProjectId}
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">Points Split View</h3>
          <p className="truncate text-[11px] text-slate-500">
            {bundle ? `${bundle.project_name} · ${bundle.client_name}` : `Project ${effectiveProjectId}`}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
          {isLive ? "Live" : "Sample data"}
        </span>
      </div>

      {/* Sticky top pane: stays visible while point cards scroll underneath */}
      <section
        aria-label="Original request"
        className="sticky top-0 z-10 rounded-xl border border-slate-200 bg-slate-50 p-3 shadow-sm"
      >
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="truncate font-medium text-slate-600">
            Original request ·{" "}
            {bundle
              ? SOURCE_TYPE_LABELS[bundle.source.source_type] ?? bundle.source.source_type
              : "Source"}{" "}
            (unchanged)
          </span>
          {trimmedQuote ? (
            <button
              type="button"
              onClick={() => {
                setSelectedPointId(null);
                setSelectedQuote("");
              }}
              className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
            >
              <X className="h-3 w-3" />
              Clear
            </button>
          ) : (
            <span className="shrink-0">{bundle?.source.received_label ?? "Live"}</span>
          )}
        </div>

        <div className="max-h-28 overflow-y-auto rounded-lg bg-white p-2.5 text-sm leading-relaxed text-slate-800 ring-1 ring-slate-200/70">
          {renderHighlightedRequest(
            activeRawText,
            quoteExistsInSource ? trimmedQuote : "",
            markRef
          )}
        </div>

        {quoteNotFound ? (
          <p
            role="alert"
            className="mt-1.5 rounded bg-amber-100 px-2 py-1 text-[11px] font-medium text-amber-950"
          >
            Quote not found in the original request — nothing highlighted.
          </p>
        ) : (
          <p className="mt-1.5 text-[11px] text-slate-500">
            {quoteExistsInSource
              ? `Highlighted exact quote: "${trimmedQuote}"`
              : "Click any point below to highlight its exact words right here."}
          </p>
        )}
      </section>

      {/* Rule reminder */}
      <p className="text-xs text-slate-500">
        Nothing is marked <strong>Confirmed</strong> without the client&apos;s own words
        behind it.
      </p>

      {/* Filters with counts */}
      <div
        className="flex flex-wrap gap-1.5"
        role="tablist"
        aria-label="Filter points by label"
      >
        {filterTabs.map((tab) => {
          const isActive = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveFilter(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                isActive
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom pane: Point cards */}
      <div className="space-y-2">
        {filteredPoints.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
            No {activeFilter} points for this project.
          </div>
        ) : (
          filteredPoints.map((point) => {
            const isSelected = selectedPointId === point.id;
            const isMissing = point.label === "missing";
            const pointQuoteMissing =
              !isMissing &&
              Boolean(point.quote?.trim()) &&
              !activeRawText
                .toLowerCase()
                .includes(point.quote.trim().toLowerCase());

            return (
              <div
                key={point.id}
                className={`rounded-xl border p-3 transition ${
                  isSelected
                    ? pointQuoteMissing
                      ? "border-rose-300 bg-rose-50/40 ring-1 ring-rose-200"
                      : "border-amber-400 bg-amber-50/40 ring-1 ring-amber-300"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handlePointClick(point)}
                  aria-pressed={isSelected}
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      {point.category}
                      {point.flagged && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-700"
                          title="Flagged as vague or needing verification"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          Review
                        </span>
                      )}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${LABEL_STYLES[point.label]}`}
                    >
                      {point.label}
                    </span>
                  </div>

                  <p className="mt-1 text-sm font-medium text-slate-900">
                    {point.text}
                  </p>

                  {isMissing ? (
                    <p className="mt-1.5 rounded bg-rose-50 px-2 py-1 text-xs text-rose-700">
                      Not mentioned by the client
                    </p>
                  ) : point.quote ? (
                    <p
                      className={`mt-1.5 rounded px-2 py-1 text-xs ${
                        pointQuoteMissing
                          ? "bg-rose-100 text-rose-800"
                          : isSelected
                          ? "bg-amber-100 text-amber-950"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {pointQuoteMissing
                        ? `Quote not found in original: "${point.quote}"`
                        : `Quote: "${point.quote}"`}
                    </p>
                  ) : null}

                  {point.edited_by === "user" && (
                    <p className="mt-1 text-[10px] font-medium text-slate-500">
                      Added by you
                    </p>
                  )}
                </button>

                {isLive && projectId && (
                  <div className="mt-2 border-t border-slate-100 pt-2">
                    {editingPointId === point.id ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editPointText}
                          onChange={(e) => setEditPointText(e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-800"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={editPointLabel}
                            onChange={(e) =>
                              setEditPointLabel(e.target.value as PointItem["label"])
                            }
                            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                          >
                            <option value="confirmed">Confirmed</option>
                            <option value="unclear">Unclear</option>
                            <option value="missing">Missing</option>
                          </select>
                          <button
                            type="button"
                            disabled={savingPoint}
                            onClick={() => handleSavePointEdit(point.id)}
                            className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPointId(null)}
                            className="rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPointId(point.id);
                          setEditPointText(point.text);
                          setEditPointLabel(point.label);
                        }}
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                      >
                        Edit / relabel
                      </button>
                    )}
                  </div>
                )}

                {isSelected &&
                  point.quote &&
                  !pointQuoteMissing &&
                  onSelectQuote && (
                    <div className="mt-2 flex justify-end border-t border-amber-200/70 pt-2">
                      <button
                        type="button"
                        onClick={() => onSelectQuote(point.quote)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                      >
                        Open in Request tab
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  )}
              </div>
            );
          })
        )}
      </div>

      {/* Reachable Project Suggestion tester (signed-out sample mode only) */}
      {!isSignedIn && (
        <section className="rounded-xl border border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => setShowSuggestionTester((prev) => !prev)}
            aria-expanded={showSuggestionTester}
            className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100/80"
          >
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#d96b43]" />
              Project suggestion (test box · sample)
            </span>
            {showSuggestionTester ? (
              <ChevronUp className="h-4 w-4 text-slate-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-500" />
            )}
          </button>

          {showSuggestionTester && (
            <div className="border-t border-slate-200 p-2.5">
              <ProjectSuggestionBox
                projectId={effectiveProjectId}
                enableMessageTester
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
