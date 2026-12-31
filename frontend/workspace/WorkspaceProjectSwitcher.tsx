"use client";

import { WORKSPACE_PROJECT_OPTIONS } from "./sampleData";

interface WorkspaceProjectSwitcherProps {
  activeProjectId: string;
  onChange: (projectId: string) => void;
}

/**
 * Sample project switcher shown inside Shourya's workspace screens while
 * AppShell does not yet pass `projectId` down.
 */
export default function WorkspaceProjectSwitcher({
  activeProjectId,
  onChange,
}: WorkspaceProjectSwitcherProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
      <span className="text-[11px] font-medium text-slate-600">
        Sample project
      </span>
      <div className="flex flex-wrap gap-1">
        {WORKSPACE_PROJECT_OPTIONS.map((proj) => {
          const isActive = proj.id === activeProjectId;
          return (
            <button
              key={proj.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(proj.id)}
              className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                isActive
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
              }`}
            >
              {proj.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
