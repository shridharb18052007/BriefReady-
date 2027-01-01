"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useWorkspace } from "@/lib/workspaceContext";
import { SkeletonHandoff } from "@/components/MotionPrimitives";
import {
  DEFAULT_WORKSPACE_PROJECT_ID,
  getWorkspaceSample,
  type FitReportSample,
} from "./sampleData";
import WorkspaceProjectSwitcher from "./WorkspaceProjectSwitcher";

export type FitViewState = "normal" | "loading" | "error" | "cannot_assess";

interface FitPaneProps {
  /** Optional project ID so each project shows strictly its own fit report and hours. */
  projectId?: string;
  /** Optional callback for jumping to the Questions tab when details are missing. */
  onOpenQuestions?: () => void;
  /** Optional prop for programmatically displaying loading/error/cannot-assess states. */
  viewState?: FitViewState;
  /** Optional retry handler when viewState is "error". */
  onRetry?: () => void;
}

const SUGGESTION_META: Record<
  FitReportSample["suggestion"],
  { label: string; style: string; description: string }
> = {
  accept: {
    label: "Accept",
    style: "border-emerald-200 bg-emerald-50 text-emerald-900",
    description: "Skills, budget, and deadline look healthy.",
  },
  ask_first: {
    label: "Ask first",
    style: "border-amber-200 bg-amber-50 text-amber-900",
    description: "Clarify missing or risky points before accepting the project.",
  },
  consider_declining: {
    label: "Consider declining",
    style: "border-rose-200 bg-rose-50 text-rose-900",
    description: "Major gaps or risks appear in this report.",
  },
};

function formatCurrency(amount: number, currency = "INR") {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

function StatusBadge({ status, label }: { status: string; label: string }) {
  const styles: Record<string, string> = {
    match: "bg-emerald-100 text-emerald-800 border-emerald-200",
    ok: "bg-emerald-100 text-emerald-800 border-emerald-200",
    achievable: "bg-emerald-100 text-emerald-800 border-emerald-200",
    partial: "bg-amber-100 text-amber-800 border-amber-200",
    tight: "bg-amber-100 text-amber-800 border-amber-200",
    gap: "bg-rose-100 text-rose-800 border-rose-200",
    underpriced: "bg-rose-100 text-rose-800 border-rose-200",
    not_achievable: "bg-rose-100 text-rose-800 border-rose-200",
    cannot_assess: "bg-slate-200 text-slate-700 border-slate-300",
  };

  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${styles[status] ?? styles.cannot_assess}`}
    >
      {label}
    </span>
  );
}

/**
 * Project Fit Report UI — Owner: Shourya (frontend/workspace/).
 * - Displays API.md-shaped sample replies ONLY; does NOT calculate fit logic
 *   (fit calculations belong to Om in backend/ai/).
 * - Test state buttons removed from the normal screen (pass `viewState` prop if needed).
 * - Clearly states when user edits hours away from the sample baseline.
 * - Each project carries its own `cannot_assess_fit` sample reply.
 */
export default function FitPane({
  projectId,
  onOpenQuestions,
  viewState = "normal",
  onRetry,
}: FitPaneProps) {
  const { isSignedIn } = useWorkspace();
  const [sampleProjectId, setSampleProjectId] = useState(
    DEFAULT_WORKSPACE_PROJECT_ID
  );
  const effectiveProjectId = projectId ?? sampleProjectId;
  const bundle = isSignedIn ? undefined : getWorkspaceSample(effectiveProjectId);

  const [estimatedHours, setEstimatedHours] = useState<string>(
    bundle ? String(bundle.fit.default_estimated_hours) : "10"
  );
  const [liveFit, setLiveFit] = useState<FitReportSample | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const fetchLiveFit = useCallback(async (hoursVal?: number) => {
    if (!isSignedIn || !projectId) return;
    setLiveLoading(true);
    setLiveError(null);
    try {
      const body =
        typeof hoursVal === "number" && !Number.isNaN(hoursVal) && hoursVal > 0
          ? { estimated_hours: hoursVal }
          : {};
      const data = await apiFetch<FitReportSample>(
        `/projects/${encodeURIComponent(projectId)}/fit/`,
        { method: "POST", body: JSON.stringify(body) }
      );
      setLiveFit(data);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Failed to load fit report.");
    } finally {
      setLiveLoading(false);
    }
  }, [isSignedIn, projectId]);

  // Strictly reset hours whenever the active project changes, and refresh on project/profile updates.
  useEffect(() => {
    const nextBundle = isSignedIn ? undefined : getWorkspaceSample(effectiveProjectId);
    setEstimatedHours(
      nextBundle ? String(nextBundle.fit.default_estimated_hours) : "10"
    );
    setLiveFit(null);
    if (isSignedIn && projectId) {
      fetchLiveFit(10);
    }
    const handleRefresh = () => {
      if (isSignedIn && projectId) {
        fetchLiveFit(Number(estimatedHours) || 10);
      }
    };
    window.addEventListener("briefready:project-updated", handleRefresh);
    window.addEventListener("briefready:profile-updated", handleRefresh);
    return () => {
      window.removeEventListener("briefready:project-updated", handleRefresh);
      window.removeEventListener("briefready:profile-updated", handleRefresh);
    };
  }, [effectiveProjectId, isSignedIn, projectId, fetchLiveFit]);

  const [initialSimLoad, setInitialSimLoad] = useState(false);

  // TODO: replace with real loading — simulated 1s first-visit skeleton handoff
  useEffect(() => {
    if (!isSignedIn) {
      setInitialSimLoad(true);
      const id = window.setTimeout(() => setInitialSimLoad(false), 900);
      return () => window.clearTimeout(id);
    }
  }, [effectiveProjectId, isSignedIn]);

  if (isSignedIn && projectId) {
    if (liveLoading && !liveFit) {
      return (
        <SkeletonHandoff loading={true}>
          <div />
        </SkeletonHandoff>
      );
    }
    if (liveError && !liveFit) {
      return (
        <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <p>{liveError}</p>
          <button
            type="button"
            onClick={() => fetchLiveFit(Number(estimatedHours) || 10)}
            className="rounded-lg bg-rose-700 px-3 py-1 text-white"
          >
            Retry
          </button>
        </div>
      );
    }
  }

  if (!bundle && !liveFit) {
    if (isSignedIn) {
      return (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Project Fit Report</h3>
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
            Select a project to view its fit report.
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
          <h3 className="text-sm font-semibold text-slate-900">Project Fit Report</h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
            Sample data
          </span>
        </div>
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
          No sample fit report is available for project ID{" "}
          <code className="rounded bg-slate-200 px-1 py-0.5">
            {effectiveProjectId}
          </code>{" "}
          yet. Connect this screen to{" "}
          <code>POST /projects/{effectiveProjectId}/fit/</code> to load real results
          from Om&apos;s backend.
        </div>
      </div>
    );
  }

  const activeFit: FitReportSample =
    liveFit ?? (viewState === "cannot_assess" ? bundle!.cannot_assess_fit : bundle!.fit);

  const sampleHours = activeFit.default_estimated_hours ?? 10;
  const parsedHours = Number(estimatedHours);
  const hoursDiffer =
    estimatedHours.trim() === "" ||
    Number.isNaN(parsedHours) ||
    parsedHours !== sampleHours;

  const suggestionInfo = SUGGESTION_META[activeFit.suggestion];
  const currency = activeFit.budget.currency ?? "INR";

  const skillsLabels: Record<FitReportSample["skills"]["status"], string> = {
    match: "Match",
    partial: "Partial match",
    gap: "Skill gap",
    cannot_assess: "Cannot assess yet",
  };
  const budgetLabels: Record<FitReportSample["budget"]["status"], string> = {
    ok: "OK",
    underpriced: "Underpriced",
    cannot_assess: "Cannot assess yet",
  };
  const deadlineLabels: Record<FitReportSample["deadline"]["status"], string> = {
    achievable: "Achievable",
    tight: "Tight",
    not_achievable: "Not achievable",
    cannot_assess: "Cannot assess yet",
  };

  const hasCannotAssess =
    activeFit.skills.status === "cannot_assess" ||
    activeFit.budget.status === "cannot_assess" ||
    activeFit.deadline.status === "cannot_assess";

  return (
    <SkeletonHandoff loading={initialSimLoad}>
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
          <h3 className="text-sm font-semibold text-slate-900">Project Fit Report</h3>
          {bundle && (
            <p className="truncate text-[11px] text-slate-500">
              {bundle.project_name} · {bundle.client_name}
            </p>
          )}
        </div>
        {!liveFit && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
            Sample data
          </span>
        )}
      </div>

      {/* Loading state (prop-driven) */}
      {viewState === "loading" && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
            Loading fit report...
          </div>
          <div className="space-y-2">
            <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
          </div>
        </div>
      )}

      {/* Error state (prop-driven) */}
      {viewState === "error" && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <div>
              <p className="text-sm font-semibold text-rose-900">
                Could not load fit report
              </p>
              <p className="mt-0.5 text-xs text-rose-800">
                The backend endpoint{" "}
                <code>POST /projects/{effectiveProjectId}/fit/</code> is unavailable or
                not implemented yet.
              </p>
            </div>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-900 hover:bg-rose-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Normal & Cannot assess views */}
      {(viewState === "normal" || viewState === "cannot_assess") && (
        <>
          {/* Sample hours (strictly honest — no local math) */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="fit-estimated-hours"
                className="text-xs font-medium text-slate-700"
              >
                Estimated hours
              </label>
              {!isSignedIn && (
                <span className="text-[11px] text-slate-500">
                  Sample baseline: {sampleHours} hrs
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                id="fit-estimated-hours"
                type="number"
                min="1"
                step="0.5"
                value={estimatedHours}
                onChange={(e) => setEstimatedHours(e.target.value)}
                className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
              {isSignedIn && projectId ? (
                <button
                  type="button"
                  onClick={() => fetchLiveFit(Number(estimatedHours) || 10)}
                  disabled={liveLoading}
                  className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {liveLoading ? "Checking..." : "Update Fit"}
                </button>
              ) : hoursDiffer && (
                <button
                  type="button"
                  onClick={() => setEstimatedHours(String(sampleHours))}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Reset to {sampleHours} hrs
                </button>
              )}
            </div>

            <p
              className={`text-[11px] ${
                !isSignedIn && hoursDiffer
                  ? "rounded bg-amber-100 px-2 py-1 font-medium text-amber-950"
                  : "text-slate-500"
              }`}
            >
              {isSignedIn
                ? "Click Update Fit to recalculate for your estimated hours."
                : `Amounts are for ${sampleHours} sample hours and do not update yet.`}
            </p>
          </div>

          {/* Separate Completeness score callout */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
            <span className="text-slate-600">
              Completeness score (kept separate from fit)
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-900">
              {activeFit.completeness_score}%
            </span>
          </div>

          <div className="grid gap-2.5">
            {/* Skills */}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  {activeFit.skills.status === "match" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
                  )}
                  Skills
                </p>
                <StatusBadge
                  status={activeFit.skills.status}
                  label={skillsLabels[activeFit.skills.status]}
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-700">{activeFit.skills.note}</p>
              {Array.isArray((activeFit.skills as { matched_skills?: Array<{ skill: string; match_type: string; reason: string }> }).matched_skills) &&
                ((activeFit.skills as { matched_skills?: Array<{ skill: string; match_type: string; reason: string }> }).matched_skills?.length ?? 0) > 0 && (
                <ul className="mt-2 space-y-1.5">
                  {((activeFit.skills as { matched_skills?: Array<{ skill: string; match_type: string; reason: string }> }).matched_skills ?? []).map((m, idx) => (
                    <li key={idx} className="rounded-lg bg-emerald-50/70 px-2.5 py-1.5 text-xs text-emerald-950">
                      <span className="font-semibold">{m.skill}</span>{" "}
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium capitalize text-emerald-800">
                        {m.match_type}
                      </span>
                      {m.reason ? <span className="text-emerald-900"> — {m.reason}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              {Array.isArray((activeFit.skills as { missing_needs?: string[] }).missing_needs) &&
                ((activeFit.skills as { missing_needs?: string[] }).missing_needs?.length ?? 0) > 0 && (
                <div className="mt-2 rounded-lg bg-rose-50/70 px-2.5 py-1.5 text-xs text-rose-900">
                  <span className="font-semibold">Missing:</span>{" "}
                  {((activeFit.skills as { missing_needs?: string[] }).missing_needs ?? []).join(", ")}
                </div>
              )}
            </div>

            {/* Budget */}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900">Budget</p>
                <StatusBadge
                  status={activeFit.budget.status}
                  label={budgetLabels[activeFit.budget.status]}
                />
              </div>

              {activeFit.budget.status === "cannot_assess" ? (
                <div className="mt-1.5 space-y-1 text-xs text-slate-600">
                  {activeFit.budget.client_budget != null && (
                    <div className="flex justify-between text-slate-800">
                      <span className="text-slate-500">Client budget</span>
                      <span className="font-medium">
                        {formatCurrency(activeFit.budget.client_budget, currency)}
                      </span>
                    </div>
                  )}
                  <p>
                    {activeFit.budget.client_budget == null
                      ? "Client has not stated a budget."
                      : activeFit.budget.expected_min == null
                      ? "Add a minimum project price or hourly rate in your Profile to compare."
                      : activeFit.budget.note ?? "Currencies differ — not compared."}
                  </p>
                </div>
              ) : (
                <div className="mt-2 space-y-1 text-xs text-slate-700">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Client budget</span>
                    <span className="font-medium text-slate-900">
                      {activeFit.budget.client_budget != null
                        ? formatCurrency(activeFit.budget.client_budget, currency)
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      {isSignedIn
                        ? "Expected minimum"
                        : `Expected minimum (${sampleHours} sample hrs)`}
                    </span>
                    <span className="font-medium text-slate-900">
                      {activeFit.budget.expected_min != null
                        ? formatCurrency(activeFit.budget.expected_min, currency)
                        : "—"}
                    </span>
                  </div>
                  {activeFit.budget.difference != null && (
                    <div className="flex justify-between border-t border-slate-100 pt-1">
                      <span className="text-slate-500">Difference</span>
                      <span
                        className={`font-semibold ${
                          activeFit.budget.difference < 0
                            ? "text-rose-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {activeFit.budget.difference < 0 ? "-" : "+"}
                        {formatCurrency(Math.abs(activeFit.budget.difference), currency)}
                      </span>
                    </div>
                  )}
                  {activeFit.budget.note && (
                    <p className="pt-1 text-[11px] text-slate-500">
                      {activeFit.budget.note}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Deadline */}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Clock className="h-3.5 w-3.5 text-slate-500" />
                  Deadline
                </p>
                <StatusBadge
                  status={activeFit.deadline.status}
                  label={deadlineLabels[activeFit.deadline.status]}
                />
              </div>

              {activeFit.deadline.status === "cannot_assess" ? (
                <p className="mt-1.5 text-xs text-slate-600">
                  {activeFit.deadline.note ??
                    "Cannot assess yet — exact delivery date is missing."}
                </p>
              ) : (
                <div className="mt-2 space-y-1 text-xs text-slate-700">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Due date</span>
                    <span className="font-medium text-slate-900">
                      {activeFit.deadline.due_date ?? "To be confirmed"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Available hours</span>
                    <span className="font-medium text-slate-900">
                      {activeFit.deadline.available_hours != null
                        ? `${activeFit.deadline.available_hours} hrs/week`
                        : "—"}
                    </span>
                  </div>
                  {activeFit.deadline.note && (
                    <p className="pt-1 text-[11px] text-slate-600">
                      {activeFit.deadline.note}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Risks */}
          {activeFit.risks.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5" />
                Risks
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-amber-900">
                {activeFit.risks.map((risk, idx) => (
                  <li key={`${effectiveProjectId}-risk-${idx}`}>{risk}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Suggestion */}
          <div className={`rounded-xl border p-3 ${suggestionInfo.style}`}>
            <p className="text-xs font-semibold">Suggestion</p>
            <p className="mt-0.5 text-sm font-semibold">{suggestionInfo.label}</p>
            <p className="mt-1 text-xs opacity-90">{suggestionInfo.description}</p>
          </div>

          {/* Link to Questions tab when something cannot be assessed */}
          {hasCannotAssess && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <span>Missing details? Check the Questions tab first.</span>
              {onOpenQuestions && (
                <button
                  type="button"
                  onClick={onOpenQuestions}
                  className="shrink-0 font-semibold text-slate-900 underline-offset-2 hover:underline"
                >
                  Open Questions
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
    </SkeletonHandoff>
  );
}
