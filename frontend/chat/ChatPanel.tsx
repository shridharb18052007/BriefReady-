"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Paperclip, Send, X } from "lucide-react";
import ProjectSuggestionBox from "@/workspace/ProjectSuggestionBox";
import {
  apiFetch,
  assignChatProject,
  suggestChatProject,
  type ProjectSuggestionResponse,
} from "@/lib/api";
import { ACTION_MENU, PROJECT_TYPES, SAMPLE_MESSAGES } from "@/lib/sampleData";
import { useWorkspace } from "@/lib/workspaceContext";
import type { ActionKey, ApiChat, ApiProject, ChatMessage, ProjectType, TabKey } from "@/lib/types";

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
  projectId: string | null;
  projectType: ProjectType;
  availableProjects?: ApiProject[];
  onProjectTypeChange: (value: ProjectType) => void;
  onActionSelect: (tab: TabKey) => void;
  onChatAssigned?: (chat: ApiChat, projectId: string) => void;
  onRequestNewProject?: (chatId: string | null) => void;
}

const THINKING_PHRASES = [
  "Reading client message…",
  "Extracting requirements…",
  "Checking vague wording…",
  "Verifying exact quotes…",
  "Scoring completeness…",
];

function ThinkingIndicator() {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      setIdx((i) => (i + 1) % THINKING_PHRASES.length);
    }, 1600);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="inline-flex items-center gap-2 text-sm text-[#525666]">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C24926]" />
      <span className="animate-pulse font-medium">{THINKING_PHRASES[idx]}</span>
    </span>
  );
}

/**
 * Placeholder component — Owner: Shravani (frontend/chat/).
 * Uses sample data from API.md until wired to chat/AI endpoints.
 */
export default function ChatPanel({
  projectId,
  projectType,
  availableProjects = [],
  onProjectTypeChange,
  onActionSelect,
  onChatAssigned,
  onRequestNewProject,
}: ChatPanelProps) {
  const { activeChatId, isSignedIn } = useWorkspace();
  const [draft, setDraft] = useState("");
  const [action, setAction] = useState<ActionKey>("analyse_request");

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    isSignedIn ? [] : SAMPLE_MESSAGES
  );
  const [isSending, setIsSending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [uploadState, setUploadState] = useState<UploadState>({ status: "idle" });
  const [showSuggestion, setShowSuggestion] = useState(true);
  const [liveSuggestion, setLiveSuggestion] = useState<ProjectSuggestionResponse | null>(null);
  const [liveSuggestionMessage, setLiveSuggestionMessage] = useState("");
  const [assigningProject, setAssigningProject] = useState(false);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const nextId = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeProjectIdRef = useRef<string | null>(projectId);
  const canSend = draft.trim().length > 0;
  const trimmedProjectId = projectId?.trim();
  const hasRealProjectId = isRealProjectId(trimmedProjectId);
  const isUploading = uploadState.status === "uploading";

  useEffect(() => {
    activeProjectIdRef.current = projectId;
    setUploadState({ status: "idle" });
  }, [projectId]);

  // Never carry a suggestion over when switching chats or projects.
  useEffect(() => {
    setLiveSuggestion(null);
    setLiveSuggestionMessage("");
    setSuggestionError(null);
  }, [activeChatId, projectId, isSignedIn]);

  useEffect(() => {
    if (!isSignedIn) {
      setMessages(SAMPLE_MESSAGES);
      return;
    }
    if (!activeChatId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    apiFetch<Array<{ id: string; role: "user" | "assistant"; content: string; created_at?: string }>>(
      `/chats/${encodeURIComponent(activeChatId)}/messages/`
    )
      .then((rows) => {
        if (cancelled) return;
        setMessages(
          rows.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            timestamp: m.created_at
              ? new Date(m.created_at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "",
          }))
        );
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeChatId, isSignedIn]);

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
        if (result.source_id && result.has_readable_text) {
          await apiFetch(`/projects/${encodeURIComponent(targetProjectId)}/analyze/`, {
            method: "POST",
            body: JSON.stringify({ source_id: result.source_id }),
          });
          window.dispatchEvent(
            new CustomEvent("briefready:project-updated", { detail: { projectId: targetProjectId } })
          );
          if (window.innerWidth >= 1024) onActionSelect("points");
        }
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

  async function sendMessage() {
    const content = draft.trim();
    const chosen = ACTION_MENU.find((item) => item.value === action);
    if (!content || !chosen || isSending) return;

    const timestamp = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const id = ++nextId.current;
    setDraft("");

    setMessages((current) => [
      ...current,
      { id: `local-${id}-user`, role: "user", content, timestamp },
    ]);

    if (!isSignedIn) {
      setMessages((current) => [
        ...current,
        {
          id: `local-${id}-reply`,
          role: "assistant",
          content: `Sample reply (sign in to use live AI): "${chosen.label}" results will appear in the ${chosen.opensTab} tab.`,
          timestamp,
        },
      ]);
      if (window.innerWidth >= 1024) onActionSelect(chosen.opensTab);
      return;
    }

    if (!hasRealProjectId || !trimmedProjectId) {
      if (!activeChatId) {
        setMessages((current) => [
          ...current,
          {
            id: `local-${id}-reply`,
            role: "assistant",
            content: "Please choose or create a project or start a new chat first.",
            timestamp,
          },
        ]);
        return;
      }

      setIsSending(true);
      setSuggestionError(null);
      try {
        await apiFetch(`/chats/${encodeURIComponent(activeChatId)}/messages/`, {
          method: "POST",
          body: JSON.stringify({ role: "user", content }),
        });

        try {
          const suggestion = await suggestChatProject(activeChatId, content);
          setLiveSuggestion(suggestion);
          setLiveSuggestionMessage(content);
        } catch {
          setLiveSuggestion(null);
          setLiveSuggestionMessage("");
          setMessages((current) => [
            ...current,
            {
              id: `local-${id}-reply`,
              role: "assistant",
              content: "Choose a project or create a new one to analyse this message.",
              timestamp,
            },
          ]);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not save message.";
        setMessages((current) => [
          ...current,
          {
            id: `local-${id}-reply`,
            role: "assistant",
            content: `Error: ${msg}`,
            timestamp,
          },
        ]);
      } finally {
        setIsSending(false);
      }
      return;
    }

    setIsSending(true);
    const progressId = `local-${id}-progress`;
    setMessages((current) => [
      ...current,
      {
        id: progressId,
        role: "assistant",
        content: action === "analyse_request" ? "Analysing client request..." : `Running ${chosen.label}...`,
        timestamp,
      },
    ]);

    try {
      if (activeChatId) {
        await apiFetch(`/chats/${encodeURIComponent(activeChatId)}/messages/`, {
          method: "POST",
          body: JSON.stringify({ role: "user", content }),
        });
      }

      let effectiveAction: ActionKey = action;
      if (/will this fit my schedule|fit my schedule|fit report|can i take this/i.test(content)) {
        effectiveAction = "fit_report";
      }
      const targetTab = ACTION_MENU.find((i) => i.value === effectiveAction)?.opensTab ?? chosen.opensTab;

      let replyText = `Done. Opening ${targetTab} tab.`;
      if (effectiveAction === "analyse_request") {
        const source = await apiFetch<{ id: string }>(
          `/projects/${encodeURIComponent(trimmedProjectId)}/sources/`,
          {
            method: "POST",
            body: JSON.stringify({ source_type: "paste", raw_text: content }),
          }
        );
        const analysis = await apiFetch<{ completeness_score?: number; points?: unknown[]; conflicts?: string[] }>(
          `/projects/${encodeURIComponent(trimmedProjectId)}/analyze/`,
          {
            method: "POST",
            body: JSON.stringify({ source_id: source.id, project_type: projectType }),
          }
        );
        const count = Array.isArray(analysis.points) ? analysis.points.length : 0;
        const score = typeof analysis.completeness_score === "number" ? `${analysis.completeness_score}%` : "updated";
        const conflictNote = Array.isArray(analysis.conflicts) && analysis.conflicts.length > 0
          ? ` Warning: ${analysis.conflicts[0]}`
          : "";
        replyText = `Analysed request: ${count} points extracted (completeness ${score}).${conflictNote}`;
      } else if (effectiveAction === "ask_client") {
        const qs = await apiFetch<unknown[]>(
          `/projects/${encodeURIComponent(trimmedProjectId)}/questions/generate/`,
          { method: "POST" }
        );
        replyText = `Generated ${Array.isArray(qs) ? qs.length : 0} ranked questions for the client.`;
      } else if (effectiveAction === "fit_report") {
        const fit = await apiFetch<{ suggestion?: string; completeness_score?: number }>(
          `/projects/${encodeURIComponent(trimmedProjectId)}/fit/`,
          { method: "POST", body: JSON.stringify({}) }
        );
        replyText = `Fit report ready: ${fit.suggestion ?? "assessed"} (completeness ${fit.completeness_score ?? 0}%).`;
      } else if (effectiveAction === "create_brief" || effectiveAction === "workflow_diagram") {
        const brief = await apiFetch<{ version?: number }>(
          `/projects/${encodeURIComponent(trimmedProjectId)}/briefs/`,
          { method: "POST" }
        );
        replyText = `Created Brief v${brief.version ?? 1} with checklist and workflow steps.`;
      } else if (effectiveAction === "check_changes") {
        const ch = await apiFetch<{ changes?: unknown[]; detail?: string }>(
          `/projects/${encodeURIComponent(trimmedProjectId)}/changes/`,
          { method: "POST", body: JSON.stringify({ raw_text: content }) }
        );
        const cnt = Array.isArray(ch.changes) ? ch.changes.length : 0;
        replyText = cnt > 0 ? `Detected ${cnt} scope change(s) against the agreed brief.` : (ch.detail ?? "No scope changes detected.");
      } else if (effectiveAction === "status_update") {
        const st = await apiFetch<{ draft_message?: string }>(
          `/projects/${encodeURIComponent(trimmedProjectId)}/status-draft/`,
          { method: "POST" }
        );
        replyText = st.draft_message ? `Client update drafted:\n\n${st.draft_message}` : "Status update drafted.";
      }

      window.dispatchEvent(
        new CustomEvent("briefready:project-updated", { detail: { projectId: trimmedProjectId } })
      );

      if (activeChatId) {
        await apiFetch(`/chats/${encodeURIComponent(activeChatId)}/messages/`, {
          method: "POST",
          body: JSON.stringify({ role: "assistant", content: replyText }),
        });
      }

      setMessages((current) =>
        current.map((m) => (m.id === progressId ? { ...m, content: replyText } : m))
      );
      if (window.innerWidth >= 1024) onActionSelect(targetTab);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request failed.";
      setMessages((current) =>
        current.map((m) => (m.id === progressId ? { ...m, content: `Error: ${msg}` } : m))
      );
    } finally {
      setIsSending(false);
    }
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
    <div className="flex h-full flex-col bg-[#FAF8F4]">
      {/* Chat thread */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="rounded-xl border border-[#E3DDD3] bg-[#F5F1EA] px-3.5 py-2.5 text-xs text-[#525666]">
            <strong className="text-[#1C1E26]">Privacy notice:</strong> Pasted text is sent to Gemini for AI
            analysis. Remove passwords and ID numbers first.
          </div>

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-[#1C1E2F] text-[#FAF8F4]"
                    : "border border-[#E3DDD3] bg-white text-[#1C1E26]"
                }`}
              >
                {isSending && msg.id.endsWith("-progress") ? (
                  <ThinkingIndicator />
                ) : (
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                )}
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
          {isSignedIn && !hasRealProjectId && activeChatId && liveSuggestion && (
            <div className="space-y-1.5">
              {suggestionError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-800">
                  {suggestionError}
                </p>
              )}
              <ProjectSuggestionBox
                suggestion={liveSuggestion}
                message={liveSuggestionMessage}
                availableProjects={availableProjects}
                onConfirm={async (suggestedProjectId) => {
                  if (assigningProject) return;
                  setAssigningProject(true);
                  setSuggestionError(null);
                  try {
                    const updated = await assignChatProject(
                      activeChatId,
                      suggestedProjectId,
                      true
                    );
                    setLiveSuggestion(null);
                    setLiveSuggestionMessage("");
                    onChatAssigned?.(updated, suggestedProjectId);
                  } catch (err) {
                    setSuggestionError(
                      err instanceof Error ? err.message : "Could not assign chat to project."
                    );
                  } finally {
                    setAssigningProject(false);
                  }
                }}
                onChooseAnother={async (selectedProjectId) => {
                  if (assigningProject) return;
                  setAssigningProject(true);
                  setSuggestionError(null);
                  try {
                    const updated = await assignChatProject(
                      activeChatId,
                      selectedProjectId,
                      true
                    );
                    setLiveSuggestion(null);
                    setLiveSuggestionMessage("");
                    onChatAssigned?.(updated, selectedProjectId);
                  } catch (err) {
                    setSuggestionError(
                      err instanceof Error ? err.message : "Could not assign chat to project."
                    );
                  } finally {
                    setAssigningProject(false);
                  }
                }}
                onNewProject={() => {
                  onRequestNewProject?.(activeChatId);
                }}
                onDismiss={() => {
                  setLiveSuggestion(null);
                  setLiveSuggestionMessage("");
                  setSuggestionError(null);
                }}
              />
            </div>
          )}
          {!isSignedIn && showSuggestion && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500">
                Sample project suggestion — sign in to match against your real projects.
              </p>
              <ProjectSuggestionBox onDismiss={() => setShowSuggestion(false)} />
            </div>
          )}
          {!isSignedIn && !showSuggestion && (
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
        className="border-t border-[#E3DDD3] bg-white p-3 sm:p-4"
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

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Action buttons">
              {ACTION_MENU.map((item) => {
                const active = action === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setAction(item.value);
                      onActionSelect(item.opensTab);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? "border-[#C24926] bg-[#C24926] text-white"
                        : "border-[#E3DDD3] bg-[#F5F1EA] text-[#525666] hover:border-[#C9C0B2] hover:text-[#1C1E26]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-[#525666]">Type:</span>
              <select
                aria-label="Project type"
                value={projectType}
                onChange={(e) => onProjectTypeChange(e.target.value as ProjectType)}
                className="rounded-full border border-[#E3DDD3] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1C1E26]"
              >
                {PROJECT_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>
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
              title="Voice input"
              aria-label="Voice input"
              onClick={() => {
                const win = window as unknown as {
                  SpeechRecognition?: new () => {
                    lang: string;
                    interimResults: boolean;
                    onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
                    onend: () => void;
                    onerror: () => void;
                    start: () => void;
                  };
                  webkitSpeechRecognition?: new () => {
                    lang: string;
                    interimResults: boolean;
                    onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
                    onend: () => void;
                    onerror: () => void;
                    start: () => void;
                  };
                };
                const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
                if (!SpeechRec) return;
                const rec = new SpeechRec();
                rec.lang = "en-US";
                rec.interimResults = false;
                setIsListening(true);
                rec.onresult = (event) => {
                  const transcript = event.results?.[0]?.[0]?.transcript ?? "";
                  if (transcript) setDraft((prev) => (prev ? `${prev} ${transcript}` : transcript));
                };
                rec.onend = () => setIsListening(false);
                rec.onerror = () => setIsListening(false);
                rec.start();
              }}
              className={`rounded-lg p-2 hover:bg-slate-100 hover:text-slate-800 ${
                isListening ? "bg-rose-100 text-rose-700" : "text-slate-500"
              }`}
            >
              <Mic className="h-4 w-4" />
            </button>

            <button
              type="submit"
              title="Send"
              aria-label="Send"
              disabled={!canSend}
              className="disabled:cursor-not-allowed disabled:opacity-40 rounded-xl bg-[#C24926] p-2 text-white hover:bg-[#A93715]"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

