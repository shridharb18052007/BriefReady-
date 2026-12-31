"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Paperclip, Send, X } from "lucide-react";
import ProjectSuggestionBox from "@/workspace/ProjectSuggestionBox";
import { apiFetch } from "@/lib/api";
import { useWorkspace } from "@/lib/workspaceContext";
import { ACTION_MENU, PROJECT_TYPES, SAMPLE_MESSAGES } from "@/lib/sampleData";
import type { ActionKey, ChatMessage, ProjectType, TabKey } from "@/lib/types";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRealProjectId(value?: string): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

interface PdfUploadResponse {
  source_id: string;
  file_name: string;
  source_type: string;
  extracted_text: string;
  has_readable_text: boolean;
  received_at: string;
}

type UploadState =
  | { status: "idle" }
  | { status: "uploading"; fileName: string }
  | { status: "success"; fileName: string }
  | { status: "error"; message: string };

interface ChatPanelProps {
  projectId?: string | null;
  projectType: ProjectType;
  onProjectTypeChange: (value: ProjectType) => void;
  onActionSelect: (tab: TabKey) => void;
}

/**
 * Placeholder component — Owner: Shravani (frontend/chat/).
 * Uses sample data from API.md until wired to chat/AI endpoints.
 */
export default function ChatPanel({
  projectId: projectIdProp,
  projectType,
  onProjectTypeChange,
  onActionSelect,
}: ChatPanelProps) {
  // AppShell passes no projectId prop, so read the selected project from context.
  const { activeProjectId } = useWorkspace();
  const projectId = projectIdProp ?? activeProjectId ?? undefined;
  const [draft, setDraft] = useState("");
  const [action, setAction] = useState<ActionKey>("analyse_request");

  const [messages, setMessages] = useState<ChatMessage[]>(SAMPLE_MESSAGES);
  const [uploadState, setUploadState] = useState<UploadState>({ status: "idle" });
  const [showSuggestion, setShowSuggestion] = useState(true);
  const nextId = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeProjectIdRef = useRef<string | undefined>(projectId);
  const canSend = draft.trim().length > 0;
  const trimmedProjectId = projectId?.trim();
  const hasRealProjectId = isRealProjectId(trimmedProjectId);
  const isUploading = uploadState.status === "uploading";

  useEffect(() => {
    activeProjectIdRef.current = projectId;
    setUploadState({ status: "idle" });
  }, [projectId]);

  useEffect(() => {
    // Keep the newest message in view, but do not scroll on first load.
    if (nextId.current > 0) endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function handleAttachClick() {
    if (isUploading) return;
    if (!hasRealProjectId) {
      setUploadState({
        status: "error",
        message: "Choose a project before uploading a PDF or text file.",
      });
      return;
    }
    fileInputRef.current?.click();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!hasRealProjectId || !trimmedProjectId) {
      setUploadState({
        status: "error",
        message: "Choose a project before uploading a PDF or text file.",
      });
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadState({
        status: "error",
        message: "File is larger than 10 MB. Please choose a smaller PDF or text file.",
      });
      return;
    }

    const targetProjectId = trimmedProjectId;
    const formData = new FormData();
    formData.append("file", file);
    setUploadState({ status: "uploading", fileName: file.name });

    try {
      const result = await apiFetch<PdfUploadResponse>(
        `/projects/${encodeURIComponent(targetProjectId)}/files/pdf/`,
        {
          method: "POST",
          body: formData,
        }
      );
      if (activeProjectIdRef.current?.trim() === targetProjectId) {
        setUploadState({
          status: "success",
          fileName: result.file_name || file.name,
        });
      }
    } catch (err) {
      if (activeProjectIdRef.current?.trim() === targetProjectId) {
        setUploadState({
          status: "error",
          message: err instanceof Error ? err.message : "File upload failed.",
        });
      }
    }
  }

  function sendMessage() {
    const content = draft.trim();
    const chosen = ACTION_MENU.find((item) => item.value === action);
    if (!content || !chosen) return;

    const timestamp = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const id = ++nextId.current;

    setMessages((current) => [
      ...current,
      { id: `local-${id}-user`, role: "user", content, timestamp },
      {
        id: `local-${id}-reply`,
        role: "assistant",
        content: `Sample reply (AI not connected yet): "${chosen.label}" results will appear in the ${chosen.opensTab} tab.`,
        timestamp,
      },
    ]);
    setDraft("");

    // On small screens the panel covers the chat, so do not open it on Send.
    if (window.innerWidth >= 1024) onActionSelect(chosen.opensTab);
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    sendMessage();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Chat thread (starts with sample messages) */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <strong>Notice:</strong> When AI analysis is connected, pasted text will be
            sent to Gemini. Remove passwords and ID numbers first.{" "}
            <span className="ml-1 rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-500">
              Sample · Shravani
            </span>
          </div>

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-800"
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                <p
                  className={`mt-1 text-[11px] ${
                    msg.role === "user" ? "text-slate-300" : "text-slate-400"
                  }`}
                >
                  {msg.timestamp}
                </p>
              </div>
            </div>
          ))}
          {showSuggestion ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500">
                Sample project suggestion — backend endpoint not built yet. Nothing moves without your confirmation.
              </p>
              <ProjectSuggestionBox onDismiss={() => setShowSuggestion(false)} />
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setShowSuggestion(true)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                Show project suggestion (sample)
              </button>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Message composer */}
      <form
        onSubmit={handleSend}
        className="border-t border-slate-200 bg-white p-3 sm:p-4"
      >
        <div className="mx-auto max-w-2xl space-y-2">
          {uploadState.status !== "idle" && (
            <div
              role={uploadState.status === "error" ? "alert" : "status"}
              className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                uploadState.status === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : uploadState.status === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-slate-50 text-slate-700"
              }`}
            >
              <p className="min-w-0 break-words">
                {uploadState.status === "uploading" && (
                  <>Uploading {uploadState.fileName}...</>
                )}
                {uploadState.status === "success" && (
                  <>Uploaded: {uploadState.fileName}</>
                )}
                {uploadState.status === "error" && uploadState.message}
              </p>
              {!isUploading && (
                <button
                  type="button"
                  onClick={() => setUploadState({ status: "idle" })}
                  aria-label="Dismiss upload message"
                  className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Project type"
              value={projectType}
              onChange={(e) => onProjectTypeChange(e.target.value as ProjectType)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
            >
              {PROJECT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Action menu"
              value={action}
              onChange={(e) => {
                const next = e.target.value as ActionKey;
                setAction(next);
                const item = ACTION_MENU.find((entry) => entry.value === next);
                if (item) onActionSelect(item.opensTab);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
            >
              {ACTION_MENU.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-2 focus-within:border-slate-500">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,application/pdf,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={handleAttachClick}
              disabled={isUploading}
              title="Attach PDF or text file (max 10 MB)"
              aria-label={isUploading ? "Uploading file" : "Attach PDF or text file"}
              className="disabled:cursor-not-allowed disabled:opacity-40 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              {isUploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}
            </button>

            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Message"
              placeholder="Paste a client message or ask a question..."
              className="max-h-32 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />

            <button
              type="button"
              title="Voice input (coming soon)"
              aria-label="Voice input (coming soon)"
              disabled
              className="disabled:opacity-40 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <Mic className="h-4 w-4" />
            </button>

            <button
              type="submit"
              title="Send"
              aria-label="Send"
              disabled={!canSend}
              className="disabled:cursor-not-allowed disabled:opacity-40 rounded-xl bg-slate-900 p-2 text-white hover:bg-slate-800"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

