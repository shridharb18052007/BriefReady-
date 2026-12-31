"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, FolderPlus, Layers, Sparkles } from "lucide-react";
import { suggestProjectLocal } from "./memoryMatch";
import {
  getWorkspaceSample,
  WORKSPACE_PROJECT_OPTIONS,
  type ProjectSuggestionSample,
  type WorkspaceProjectOption,
} from "./sampleData";

interface ProjectSuggestionBoxProps {
  /** Optional project ID so each sample project stays isolated. */
  projectId?: string;
  /** Real suggestion reply shaped like POST /chats/{id}/suggest-project/. */
  suggestion?: ProjectSuggestionSample | null;
  /** Optional message that triggered the suggestion. */
  message?: string;
  /** When true, displays a text box to test messages using memoryMatch.ts (mirror of memory.py). */
  enableMessageTester?: boolean;
  /** List of user's projects for matching and the "Choose another" picker. */
  availableProjects?: WorkspaceProjectOption[];
  onConfirm?: (suggestedProjectId: string) => void;
  onChooseAnother?: (selectedProjectId: string) => void;
  onNewProject?: () => void;
  onDismiss?: () => void;
}

/**
 * Standalone project suggestion box — Owner: Shourya (frontend/workspace/).
 * Matches messages with `memoryMatch.ts` (exact mirror of backend/profiles/memory.py).
 * Never moves a chat automatically — always waits for Yes, Choose another, or New project.
 */
export default function ProjectSuggestionBox({
  projectId,
  suggestion,
  message,
  enableMessageTester = false,
  availableProjects,
  onConfirm,
  onChooseAnother,
  onNewProject,
  onDismiss,
}: ProjectSuggestionBoxProps) {
  const sampleBundle = getWorkspaceSample(projectId);
  const projects = availableProjects ?? WORKSPACE_PROJECT_OPTIONS;

  const [testInput, setTestInput] = useState<string>(
    message ?? sampleBundle?.sample_message ?? ""
  );
  const [showPicker, setShowPicker] = useState(false);
  const [selectedId, setSelectedId] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string>("");

  // Reset test message, picker, and status when project changes.
  useEffect(() => {
    const nextBundle = getWorkspaceSample(projectId);
    setTestInput(message ?? nextBundle?.sample_message ?? "");
    setShowPicker(false);
    setSelectedId("");
    setStatusMessage("");
  }, [projectId, message]);

  const liveMatch = useMemo(() => {
    if (!enableMessageTester) return null;
    return suggestProjectLocal(testInput, projects);
  }, [enableMessageTester, testInput, projects]);

  const usingSample = suggestion === undefined;
  const resolvedSuggestion = enableMessageTester
    ? liveMatch
    : usingSample
    ? sampleBundle?.suggestion ?? null
    : suggestion;

  const hasSuggestedProject = Boolean(
    resolvedSuggestion?.suggested_project_id &&
      resolvedSuggestion?.suggested_project_name
  );

  const otherProjects = projects.filter(
    (p) => p.id !== resolvedSuggestion?.suggested_project_id
  );

  const confidencePercent =
    resolvedSuggestion && resolvedSuggestion.confidence > 0
      ? Math.round(resolvedSuggestion.confidence * 100)
      : null;

  function handleYes() {
    if (!resolvedSuggestion?.suggested_project_id) return;
    if (onConfirm) {
      onConfirm(resolvedSuggestion.suggested_project_id);
    } else {
      setStatusMessage(
        `Confirmed: would add this chat to "${resolvedSuggestion.suggested_project_name}". Nothing moved yet.`
      );
    }
  }

  function handleChooseSubmit() {
    if (!selectedId) return;
    const chosen = projects.find((p) => p.id === selectedId);
    if (onChooseAnother) {
      onChooseAnother(selectedId);
    } else {
      setStatusMessage(
        `Confirmed: would add this chat to "${chosen?.name ?? selectedId}". Nothing moved yet.`
      );
    }
    setShowPicker(false);
  }

  function handleNewProject() {
    if (onNewProject) {
      onNewProject();
    } else {
      setStatusMessage(
        "Confirmed: would open the New project dialog. Nothing created yet."
      );
    }
  }

  return (
    <div
      role="region"
      aria-label="Project suggestion"
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-4 w-4 shrink-0 text-[#d96b43]" />
          <p className="text-xs font-semibold text-slate-900">
            {hasSuggestedProject
              ? `This looks like ${resolvedSuggestion!.suggested_project_name}`
              : "Which project is this chat for?"}
          </p>
        </div>
        {(usingSample || enableMessageTester) && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
            Sample data
          </span>
        )}
      </div>

      {enableMessageTester ? (
        <div className="space-y-1.5">
          <label
            htmlFor="suggestion-test-message"
            className="block text-[11px] font-medium text-slate-700"
          >
            Type a test message
          </label>
          <input
            id="suggestion-test-message"
            type="text"
            value={testInput}
            onChange={(e) => {
              setTestInput(e.target.value);
              setStatusMessage("");
            }}
            placeholder="e.g. Can we make the cake shop logo pink?"
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:bg-white focus:outline-none"
          />
          <p className="text-[10px] text-slate-500">
            Matches with the same rules as <code>backend/profiles/memory.py</code>.
          </p>
        </div>
      ) : (
        (message || (usingSample && sampleBundle?.sample_message)) && (
          <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 italic">
            &ldquo;{message ?? sampleBundle?.sample_message}&rdquo;
          </p>
        )
      )}

      <div className="space-y-1 text-xs text-slate-600">
        {hasSuggestedProject ? (
          <>
            <p>
              {resolvedSuggestion!.reason}{" "}
              {confidencePercent !== null && (
                <span className="font-medium text-slate-800">
                  ({confidencePercent}% match)
                </span>
              )}
            </p>
            <p className="text-[11px] text-slate-500">
              Add this chat to{" "}
              <strong className="text-slate-700">
                {resolvedSuggestion!.suggested_project_name}
              </strong>
              ? Waiting for your choice — nothing moves automatically.
            </p>
          </>
        ) : (
          <p>
            {resolvedSuggestion?.reason ??
              "Not sure which project matches this message. Choose an existing project or start a new one."}
          </p>
        )}
      </div>

      {/* Primary actions: Yes, Choose another, New project */}
      <div className="flex flex-wrap items-center gap-2">
        {hasSuggestedProject && (
          <button
            type="button"
            onClick={handleYes}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Check className="h-3.5 w-3.5" />
            Yes
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowPicker((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Layers className="h-3.5 w-3.5" />
          Choose another
        </button>

        <button
          type="button"
          onClick={handleNewProject}
          className="inline-flex items-center gap-1 rounded-lg border border-[#d96b43]/40 bg-orange-50 px-3 py-1.5 text-xs font-medium text-[#9f4120] hover:bg-orange-100"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          New project
        </button>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="ml-auto text-[11px] text-slate-500 hover:text-slate-700"
          >
            Not now
          </button>
        )}
      </div>

      {/* Inline picker for "Choose another" */}
      {showPicker && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <label
            htmlFor="suggestion-project-picker"
            className="block text-[11px] font-medium text-slate-700"
          >
            Select a project
          </label>
          {otherProjects.length === 0 ? (
            <p className="text-xs text-slate-500">No other projects available.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="suggestion-project-picker"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="min-w-[160px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="">Choose a project...</option>
                {otherProjects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                    {project.client_name ? ` (${project.client_name})` : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedId}
                onClick={handleChooseSubmit}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
              >
                Confirm
              </button>
            </div>
          )}
        </div>
      )}

      {statusMessage && (
        <p className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800">
          {statusMessage}
        </p>
      )}
    </div>
  );
}
