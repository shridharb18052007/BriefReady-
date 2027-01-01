"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  FolderPlus,
  LogIn,
  LogOut,
  Menu,
  MessageSquarePlus,
  PanelRight,
  Search,
  User,
  X,
} from "lucide-react";
import ChatPanel from "@/chat/ChatPanel";
import ProfilePanel from "@/profile/ProfilePanel";
import BriefPane from "@/screens/BriefPane";
import ChangesPane from "@/screens/ChangesPane";
import QuestionsPane from "@/screens/QuestionsPane";
import StatusPane from "@/screens/StatusPane";
import FitPane from "@/workspace/FitPane";
import PointsPane from "@/workspace/PointsPane";
import RequestPane from "@/workspace/RequestPane";
import {
  apiFetch,
  assignChatProject,
  createProject,
  createProjectChat,
  createUnassignedChat,
  listProjectChats,
  listProjects,
  listUnassignedChats,
} from "@/lib/api";
import { PROJECT_TYPES, RIGHT_PANEL_TABS, SAMPLE_PROJECTS } from "@/lib/sampleData";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { ApiChat, ApiProject, AuthUser, ProjectType, TabKey } from "@/lib/types";
import { WorkspaceProvider } from "@/lib/workspaceContext";
import ProjectsBoard, {
  mapApiProjectsToBoard,
  mapSampleProjectsToBoard,
} from "./ProjectsBoard";
import { MagneticButton, TabGlideBar } from "./MotionPrimitives";

export default function AppShell() {
  const router = useRouter();

  // Auth state from GET /auth/me/
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  // Real sidebar state when signed in
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [chatsByProject, setChatsByProject] = useState<Record<string, ApiChat[]>>({});
  const [unassignedChats, setUnassignedChats] = useState<ApiChat[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingChatsFor, setLoadingChatsFor] = useState<string | null>(null);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create forms / button locks
  const [showNewProjectForm, setShowNewProjectForm] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [newProjClient, setNewProjClient] = useState("");
  const [newProjType, setNewProjType] = useState<ProjectType>("graphic_design");
  const [savingProject, setSavingProject] = useState(false);
  const [creatingChat, setCreatingChat] = useState(false);
  const [pendingAssignChatId, setPendingAssignChatId] = useState<string | null>(null);
  const [pendingAssignProject, setPendingAssignProject] = useState<ApiProject | null>(null);
  const [confirmingNewProjAssign, setConfirmingNewProjAssign] = useState(false);

  // Active selection & UI state
  const [activeProjectId, setActiveProjectId] = useState<string | null>(SAMPLE_PROJECTS[0].id);
  const [activeChatId, setActiveChatId] = useState<string | null>(
    SAMPLE_PROJECTS[0].chats[0].id
  );
  const [activeTab, setActiveTab] = useState<TabKey>("points");
  const [projectType, setProjectType] = useState<ProjectType>(
    SAMPLE_PROJECTS[0].project_type
  );
  const [highlightedQuote, setHighlightedQuote] = useState("");
  const [search, setSearch] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const [surfaceMode, setSurfaceMode] = useState<"projects" | "workspace">("projects");

  // Mobile responsive drawers
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const isSignedIn = Boolean(authUser);

  const clearWorkspaceCache = useCallback(() => {
    setProjects([]);
    setChatsByProject({});
    setUnassignedChats([]);
    setProjectsError(null);
    setActionError(null);
    setShowNewProjectForm(false);
    setPendingAssignChatId(null);
    setPendingAssignProject(null);
    setConfirmingNewProjAssign(false);
    setActiveProjectId(null);
    setActiveChatId(null);
    setHighlightedQuote("");
  }, []);

  const loadChatsForProject = useCallback(async (projectId: string) => {
    setLoadingChatsFor(projectId);
    try {
      const chats = await listProjectChats(projectId);
      setChatsByProject((prev) => ({ ...prev, [projectId]: chats }));
      setActiveChatId((current) => current ?? chats[0]?.id ?? null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not load project chats."
      );
    } finally {
      setLoadingChatsFor((prev) => (prev === projectId ? null : prev));
    }
  }, []);

  const loadSignedInSidebar = useCallback(async () => {
    setLoadingProjects(true);
    setProjectsError(null);
    try {
      const [loadedProjects, homeChats] = await Promise.all([
        listProjects(),
        listUnassignedChats(),
      ]);
      setProjects(loadedProjects);
      setUnassignedChats(homeChats);

      if (loadedProjects.length > 0) {
        const first = loadedProjects[0];
        setActiveProjectId(first.id);
        setProjectType(first.project_type);
        await loadChatsForProject(first.id);
      } else {
        setActiveProjectId(null);
        setActiveChatId(homeChats[0]?.id ?? null);
      }
    } catch (err) {
      setProjects([]);
      setUnassignedChats([]);
      setActiveProjectId(null);
      setActiveChatId(null);
      setProjectsError(
        err instanceof Error ? err.message : "Failed to load your projects."
      );
    } finally {
      setLoadingProjects(false);
    }
  }, [loadChatsForProject]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    if (!supabase) return;

    let cancelled = false;

    async function loadSignedInUser() {
      const { data } = await supabase!.auth.getSession();
      if (!data.session) {
        if (!cancelled) {
          setAuthUser(null);
          clearWorkspaceCache();
          setActiveProjectId(SAMPLE_PROJECTS[0].id);
          setActiveChatId(SAMPLE_PROJECTS[0].chats[0].id);
          setProjectType(SAMPLE_PROJECTS[0].project_type);
        }
        return;
      }
      try {
        const me = await apiFetch<AuthUser>("/auth/me/");
        if (!cancelled) {
          setAuthUser((prev) => {
            if (prev && prev.id !== me.id) {
              clearWorkspaceCache();
            }
            return me;
          });
          setAuthError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setAuthUser(null);
          clearWorkspaceCache();
          setAuthError(
            err instanceof Error ? err.message : "Could not verify signed-in user."
          );
        }
      }
    }

    loadSignedInUser();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setAuthUser(null);
        clearWorkspaceCache();
        setActiveProjectId(SAMPLE_PROJECTS[0].id);
        setActiveChatId(SAMPLE_PROJECTS[0].chats[0].id);
        setProjectType(SAMPLE_PROJECTS[0].project_type);
      } else {
        clearWorkspaceCache();
        loadSignedInUser();
      }
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [clearWorkspaceCache]);

  // Fetch real projects & chats whenever authUser becomes active or changes
  useEffect(() => {
    if (!authUser?.id) return;
    clearWorkspaceCache();
    loadSignedInSidebar();
  }, [authUser?.id, clearWorkspaceCache, loadSignedInSidebar]);

  async function handleSignOut() {
    const supabase = createClient();
    if (!supabase) return;
    setSigningOut(true);
    await supabase.auth.signOut();
    setAuthUser(null);
    clearWorkspaceCache();
    setSigningOut(false);
    router.push("/login");
  }

  async function handleSelectRealProject(project: ApiProject) {
    setActiveProjectId(project.id);
    setProjectType(project.project_type);
    setHighlightedQuote("");
    setShowProfile(false);
    setMobileMenuOpen(false);
    setActionError(null);
    setPendingAssignChatId(null);
    setPendingAssignProject(null);

    const cached = chatsByProject[project.id];
    if (cached) {
      setActiveChatId(cached[0]?.id ?? null);
    } else {
      setActiveChatId(null);
      await loadChatsForProject(project.id);
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!isSignedIn || savingProject) return;
    const trimmedName = newProjName.trim();
    if (!trimmedName) {
      setActionError("Please enter a project name.");
      return;
    }

    setSavingProject(true);
    setActionError(null);
    try {
      const created = await createProject({
        name: trimmedName,
        client_name: newProjClient.trim(),
        project_type: newProjType,
      });
      setProjects((prev) => [created, ...prev]);
      setChatsByProject((prev) => ({ ...prev, [created.id]: [] }));
      if (pendingAssignChatId) {
        setPendingAssignProject(created);
      } else {
        setActiveProjectId(created.id);
        setActiveChatId(null);
        setHighlightedQuote("");
        setProjectType(created.project_type);
      }
      setNewProjName("");
      setNewProjClient("");
      setShowNewProjectForm(false);
      setShowProfile(false);
      setMobileMenuOpen(false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not create project."
      );
    } finally {
      setSavingProject(false);
    }
  }

  async function handleNewChat() {
    if (!isSignedIn || creatingChat) return;
    setCreatingChat(true);
    setActionError(null);
    try {
      if (activeProjectId) {
        const created = await createProjectChat(activeProjectId, "New chat");
        setChatsByProject((prev) => ({
          ...prev,
          [activeProjectId]: [created, ...(prev[activeProjectId] ?? [])],
        }));
        setActiveChatId(created.id);
      } else {
        const created = await createUnassignedChat("New chat");
        setUnassignedChats((prev) => [created, ...prev]);
        setActiveChatId(created.id);
      }
      setShowProfile(false);
      setMobileMenuOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not create chat.");
    } finally {
      setCreatingChat(false);
    }
  }

  function handleChatAssigned(assignedChat: ApiChat, targetProjectId: string) {
    setUnassignedChats((prev) => prev.filter((c) => c.id !== assignedChat.id));
    setChatsByProject((prev) => ({
      ...prev,
      [targetProjectId]: [
        assignedChat,
        ...(prev[targetProjectId] ?? []).filter((c) => c.id !== assignedChat.id),
      ],
    }));
    setActiveProjectId(targetProjectId);
    setActiveChatId(assignedChat.id);
    const targetProject = projects.find((p) => p.id === targetProjectId);
    if (targetProject) {
      setProjectType(targetProject.project_type);
    }
    setPendingAssignChatId(null);
    setPendingAssignProject(null);
  }

  async function handleConfirmNewProjectAssign() {
    if (!pendingAssignChatId || !pendingAssignProject || confirmingNewProjAssign) return;
    setConfirmingNewProjAssign(true);
    setActionError(null);
    try {
      const updatedChat = await assignChatProject(
        pendingAssignChatId,
        pendingAssignProject.id,
        true
      );
      handleChatAssigned(updatedChat, pendingAssignProject.id);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not assign chat to project."
      );
    } finally {
      setConfirmingNewProjAssign(false);
    }
  }

  const activeSampleProject = !isSignedIn
    ? SAMPLE_PROJECTS.find((p) => p.id === activeProjectId) ?? SAMPLE_PROJECTS[0]
    : null;

  const activeRealProject = isSignedIn
    ? projects.find((p) => p.id === activeProjectId) ?? null
    : null;

  const activeHeaderTitle = isSignedIn
    ? activeRealProject?.name ?? (activeChatId ? "Home chat" : "No project selected")
    : activeSampleProject?.name ?? "Cake Shop Logo";

  const activeCompleteness = isSignedIn
    ? activeRealProject?.completeness_score ?? 0
    : activeSampleProject?.completeness_score ?? 0;

  const activeTypeLabel =
    PROJECT_TYPES.find((t) => t.value === projectType)?.label ?? "Other";

  const searchLower = search.toLowerCase();
  const filteredSampleProjects = SAMPLE_PROJECTS.filter((p) =>
    p.name.toLowerCase().includes(searchLower)
  );
  const filteredRealProjects = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(searchLower) ||
      p.client_name.toLowerCase().includes(searchLower)
  );
  const filteredUnassignedChats = unassignedChats.filter((c) =>
    c.title.toLowerCase().includes(searchLower)
  );

  function handleSelectQuote(quote: string) {
    setHighlightedQuote(quote);
    setActiveTab("request");
  }

  function renderRightPanelContent() {
    if (
      isSignedIn &&
      !activeProjectId &&
      (activeTab === "request" || activeTab === "points" || activeTab === "fit")
    ) {
      return (
        <div className="flex h-full items-center justify-center p-6 text-center">
          <p className="text-sm text-slate-500">Select a project</p>
        </div>
      );
    }

    const panelProjectId = activeProjectId ?? undefined;
    const panelKey = panelProjectId ?? "none";

    switch (activeTab) {
      case "request":
        return (
          <RequestPane
            key={panelKey}
            projectId={panelProjectId}
            highlightedQuote={highlightedQuote}
          />
        );
      case "points":
        return (
          <PointsPane
            key={panelKey}
            projectId={panelProjectId}
            onSelectQuote={handleSelectQuote}
          />
        );
      case "questions":
        return <QuestionsPane projectId={panelProjectId} />;
      case "fit":
        return (
          <FitPane
            key={panelKey}
            projectId={panelProjectId}
            onOpenQuestions={() => setActiveTab("questions")}
          />
        );
      case "brief":
        return <BriefPane projectId={panelProjectId} />;
      case "changes":
        return <ChangesPane projectId={panelProjectId} />;
      case "status":
        return <StatusPane projectId={panelProjectId} />;
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#1C1E2F] text-[#FAF8F4]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <div>
          <span className="font-display text-xl tracking-tight text-[#FAF8F4]">BriefReady</span>
          <p className="text-[11px] text-[#FAF8F4]/60">
            {isSignedIn ? "Studio workspace" : "Preview · sample data"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-2 p-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isSignedIn && creatingChat}
            onClick={() => {
              if (isSignedIn) {
                handleNewChat();
              } else {
                setShowProfile(false);
                setMobileMenuOpen(false);
              }
            }}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-2 py-2 text-xs font-medium hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            {creatingChat ? "Creating..." : "New chat"}
          </button>
          <MagneticButton
            type="button"
            disabled={isSignedIn && savingProject}
            onClick={() => {
              if (isSignedIn) {
                setShowNewProjectForm((prev) => !prev);
                setActionError(null);
              }
            }}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-[#C24926] px-2 py-2 text-xs font-medium text-white hover:bg-[#A93715] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New project
          </MagneticButton>
        </div>

        {isSignedIn && showNewProjectForm && (
          <form
            onSubmit={handleCreateProject}
            className="space-y-2 rounded-xl border border-slate-700 bg-slate-800/90 p-2.5"
          >
            <input
              type="text"
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="Project name *"
              disabled={savingProject}
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none"
            />
            <input
              type="text"
              value={newProjClient}
              onChange={(e) => setNewProjClient(e.target.value)}
              placeholder="Client name (optional)"
              disabled={savingProject}
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none"
            />
            <select
              value={newProjType}
              onChange={(e) => setNewProjType(e.target.value as ProjectType)}
              disabled={savingProject}
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1.5 text-xs text-white focus:outline-none"
            >
              {PROJECT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <button
                type="submit"
                disabled={savingProject}
                className="flex-1 rounded-md bg-[#d96b43] py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingProject ? "Saving..." : "Save project"}
              </button>
              <button
                type="button"
                disabled={savingProject}
                onClick={() => setShowNewProjectForm(false)}
                className="rounded-md border border-slate-600 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {actionError && (
          <p className="rounded-lg bg-rose-950/70 px-2.5 py-1.5 text-[11px] text-rose-200">
            {actionError}
          </p>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="w-full rounded-lg border border-slate-700 bg-slate-800 py-1.5 pl-8 pr-2 text-xs text-slate-100 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />
        </div>
      </div>

      <nav className="flex-1 space-y-3 overflow-y-auto px-3 pb-4">
        {isSignedIn ? (
          <>
            {filteredUnassignedChats.length > 0 && (
              <div className="space-y-1">
                <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Home chats
                </p>
                {filteredUnassignedChats.map((chat) => (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => {
                      setActiveProjectId(null);
                      setActiveChatId(chat.id);
                      setPendingAssignChatId(null);
                      setPendingAssignProject(null);
                      setShowProfile(false);
                      setMobileMenuOpen(false);
                    }}
                    className={`block w-full truncate rounded px-2 py-1.5 text-left text-xs ${
                      activeProjectId === null && activeChatId === chat.id
                        ? "bg-slate-800 font-medium text-white"
                        : "text-slate-300 hover:bg-slate-800/60"
                    }`}
                  >
                    {chat.title}
                  </button>
                ))}
              </div>
            )}

            <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Projects
            </p>

            {loadingProjects && (
              <p className="px-1 text-xs text-slate-400">Loading projects...</p>
            )}

            {!loadingProjects && projectsError && (
              <div className="space-y-2 rounded-lg border border-rose-900/60 bg-rose-950/40 p-2.5 text-xs text-rose-200">
                <p>{projectsError}</p>
                <button
                  type="button"
                  onClick={loadSignedInSidebar}
                  className="rounded bg-rose-900/70 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-800"
                >
                  Retry
                </button>
              </div>
            )}

            {!loadingProjects && !projectsError && filteredRealProjects.length === 0 && (
              <p className="px-1 text-xs text-slate-400">
                {projects.length === 0
                  ? 'No projects yet. Click "New project" above to create one.'
                  : "No matching projects."}
              </p>
            )}

            {!loadingProjects &&
              !projectsError &&
              filteredRealProjects.map((project) => {
                const projectChats = chatsByProject[project.id] ?? [];
                return (
                  <div key={project.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => handleSelectRealProject(project)}
                      className={`w-full rounded-lg px-2.5 py-2 text-left text-sm transition ${
                        project.id === activeProjectId
                          ? "bg-slate-800 font-medium text-white"
                          : "text-slate-300 hover:bg-slate-800/60"
                      }`}
                    >
                      <div className="truncate">{project.name}</div>
                      {project.client_name && (
                        <div className="truncate text-[11px] text-slate-400">
                          {project.client_name}
                        </div>
                      )}
                    </button>
                    {project.id === activeProjectId && (
                      <div className="ml-3 space-y-0.5 border-l border-slate-800 pl-2">
                        {loadingChatsFor === project.id ? (
                          <p className="px-2 py-1 text-[11px] text-slate-500">
                            Loading chats...
                          </p>
                        ) : projectChats.length === 0 ? (
                          <p className="px-2 py-1 text-[11px] text-slate-500">
                            No chats yet
                          </p>
                        ) : (
                          projectChats.map((chat) => (
                            <button
                              key={chat.id}
                              type="button"
                              onClick={() => {
                                setActiveProjectId(project.id);
                                setActiveChatId(chat.id);
                                setShowProfile(false);
                                setMobileMenuOpen(false);
                              }}
                              className={`block w-full truncate rounded px-2 py-1 text-left text-xs ${
                                activeChatId === chat.id
                                  ? "bg-slate-800/80 font-medium text-white"
                                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                              }`}
                            >
                              {chat.title}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </>
        ) : (
          <>
            <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Projects
            </p>
            {filteredSampleProjects.map((project) => (
              <div key={project.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveProjectId(project.id);
                    setActiveChatId(project.chats[0]?.id ?? null);
                    setProjectType(project.project_type);
                    setShowProfile(false);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full rounded-lg px-2.5 py-2 text-left text-sm transition ${
                    project.id === activeProjectId
                      ? "bg-slate-800 font-medium text-white"
                      : "text-slate-300 hover:bg-slate-800/60"
                  }`}
                >
                  <div>{project.name}</div>
                  <div className="text-[11px] text-slate-400">{project.client_name}</div>
                </button>
                <div className="ml-3 space-y-0.5 border-l border-slate-800 pl-2">
                  {project.chats.map((chat) => (
                    <button
                      key={chat.id}
                      type="button"
                      onClick={() => {
                        setActiveProjectId(project.id);
                        setActiveChatId(chat.id);
                        setShowProfile(false);
                        setMobileMenuOpen(false);
                      }}
                      className="block w-full truncate rounded px-2 py-1 text-left text-xs text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                    >
                      {chat.title}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </nav>

      <div className="space-y-1 border-t border-slate-800 p-3">
        <button
          type="button"
          onClick={() => {
            setShowProfile((prev) => !prev);
            setMobileMenuOpen(false);
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-slate-200 hover:bg-slate-800"
        >
          <User className="h-4 w-4" />
          {isSignedIn ? "Profile" : "Profile (sample)"}
        </button>

        {authError && (
          <p className="rounded-lg bg-amber-950/60 px-2.5 py-1.5 text-[11px] text-amber-200">
            Auth check failed: {authError}
          </p>
        )}

        {authUser ? (
          <div className="space-y-1.5 rounded-lg bg-slate-800/70 p-2.5">
            <div className="flex items-center gap-2">
              {authUser.avatar_url ? (
                <img
                  src={authUser.avatar_url}
                  alt={authUser.display_name}
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-semibold text-white">
                  {(authUser.display_name || authUser.email || "U")[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-white">
                  {authUser.display_name}
                </p>
                <p className="truncate text-[11px] text-slate-400">{authUser.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700 px-2 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
          >
            <LogIn className="h-4 w-4" />
            Sign in with Google
          </Link>
        )}
      </div>
    </div>
  );

  const rightPanelContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 lg:hidden">
        <span className="text-sm font-semibold text-slate-900">
          {activeHeaderTitle}
        </span>
        <button
          type="button"
          onClick={() => setMobilePanelOpen(false)}
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          aria-label="Close panel"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="overflow-x-auto border-b border-[#E3DDD3] bg-[#F5F1EA] px-2 pt-1">
        <TabGlideBar
          tabs={RIGHT_PANEL_TABS}
          activeKey={activeTab}
          onSelect={(key) => setActiveTab(key)}
        />
      </div>

      <div className="flex-1 overflow-y-auto p-4">{renderRightPanelContent()}</div>
    </div>
  );

  const boardProjects = isSignedIn
    ? mapApiProjectsToBoard(filteredRealProjects)
    : mapSampleProjectsToBoard(filteredSampleProjects);

  if (surfaceMode === "projects" && !showProfile) {
    return (
      <WorkspaceProvider
        value={{
          activeProjectId,
          activeChatId,
          isSignedIn,
          authUser,
        }}
      >
        <ProjectsBoard
          isSignedIn={isSignedIn}
          projects={boardProjects}
          unassignedChats={filteredUnassignedChats}
          loading={loadingProjects}
          error={projectsError}
          search={search}
          onSearchChange={setSearch}
          creatingChat={creatingChat}
          onRetry={loadSignedInSidebar}
          onOpenProject={(id) => {
            if (isSignedIn) {
              const proj = projects.find((p) => p.id === id);
              if (proj) {
                void handleSelectRealProject(proj);
              } else {
                setActiveProjectId(id);
              }
            } else {
              setActiveProjectId(id);
              const sample = SAMPLE_PROJECTS.find((p) => p.id === id);
              setActiveChatId(sample?.chats[0]?.id ?? null);
              if (sample) setProjectType(sample.project_type);
            }
            setShowProfile(false);
            setSurfaceMode("workspace");
          }}
          onOpenHomeChat={(chatId) => {
            setActiveProjectId(null);
            setActiveChatId(chatId);
            setPendingAssignChatId(null);
            setPendingAssignProject(null);
            setShowProfile(false);
            setSurfaceMode("workspace");
          }}
          onNewProject={() => {
            setSurfaceMode("workspace");
            if (isSignedIn) setShowNewProjectForm(true);
          }}
          onNewChat={async () => {
            if (!isSignedIn) {
              setShowProfile(false);
              setSurfaceMode("workspace");
              return;
            }
            if (creatingChat) return;
            setCreatingChat(true);
            setActionError(null);
            try {
              const created = await createUnassignedChat("New chat");
              setUnassignedChats((prev) => [created, ...prev]);
              setActiveProjectId(null);
              setActiveChatId(created.id);
              setShowProfile(false);
              setSurfaceMode("workspace");
            } catch (err) {
              setActionError(err instanceof Error ? err.message : "Could not create chat.");
            } finally {
              setCreatingChat(false);
            }
          }}
        />
      </WorkspaceProvider>
    );
  }

  return (
    <WorkspaceProvider
      value={{
        activeProjectId,
        activeChatId,
        isSignedIn,
        authUser,
      }}
    >
      <div className="flex h-screen overflow-hidden bg-slate-50">
        {/* Desktop sidebar */}
        <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

        {/* Mobile sidebar drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="w-72 max-w-[85vw]">{sidebarContent}</div>
            <button
              type="button"
              aria-label="Dismiss sidebar"
              className="flex-1 bg-black/40"
              onClick={() => setMobileMenuOpen(false)}
            />
          </div>
        )}

        {/* Main area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar */}
          <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#E3DDD3] bg-[#FAF8F4] px-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg p-1.5 text-[#525666] hover:bg-[#F5F1EA] lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowProfile(false);
                  setSurfaceMode("projects");
                }}
                className="hidden rounded-lg border border-[#E3DDD3] bg-white px-2.5 py-1 text-xs font-medium text-[#525666] hover:bg-[#F5F1EA] hover:text-[#1C1E26] sm:inline-flex"
              >
                ← Projects
              </button>
              <h1 className="truncate font-display text-xl font-normal text-[#1C1E26] sm:text-2xl">
                {activeHeaderTitle}
              </h1>
              <span className="hidden rounded-full border border-[#E3DDD3] bg-white px-2.5 py-0.5 text-xs font-medium text-[#525666] sm:inline-block">
                {activeTypeLabel}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="rounded-full bg-[#DFF2EA] px-2.5 py-1 text-xs font-semibold text-[#1C1E26]">
                Completeness: {activeCompleteness}%
              </span>
              <button
                type="button"
                title="Export project brief"
                onClick={async () => {
                  if (!isSignedIn || !activeRealProject?.id) return;
                  try {
                    const [pts, brs] = await Promise.all([
                      apiFetch(`/projects/${encodeURIComponent(activeRealProject.id)}/points/`),
                      apiFetch(`/projects/${encodeURIComponent(activeRealProject.id)}/briefs/`),
                    ]);
                    const blob = new Blob(
                      [JSON.stringify({ project: activeRealProject, points: pts, briefs: brs }, null, 2)],
                      { type: "application/json" }
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${activeRealProject.name.replace(/\s+/g, "-").toLowerCase()}-export.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  } catch {
                    // ignore
                  }
                }}
                className="hidden items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:flex"
              >
                <Download className="h-3.5 w-3.5" />
                Export
              </button>
              {isSignedIn && activeRealProject?.id && (
                <button
                  type="button"
                  title="Delete project"
                  onClick={async () => {
                    if (!window.confirm(`Delete "${activeRealProject.name}" and all its files and data?`)) return;
                    await apiFetch(`/projects/${encodeURIComponent(activeRealProject.id)}/`, { method: "DELETE" });
                    setProjects((prev) => prev.filter((p) => p.id !== activeRealProject.id));
                    setActiveProjectId(null);
                    setActiveChatId(null);
                  }}
                  className="hidden items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 sm:flex"
                >
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobilePanelOpen(true)}
                className="flex items-center gap-1 rounded-lg bg-[#C24926] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#A93715] lg:hidden"
                aria-label="Open project panel"
              >
                <PanelRight className="h-3.5 w-3.5" />
                Details
              </button>
            </div>
          </header>

          {/* Centre chat + Desktop right panel */}
          <div className="flex min-h-0 flex-1 bg-[#FAF8F4]">
            <main className="min-w-0 flex-1 bg-[#FAF8F4]">
              {showProfile ? (
                <div className="h-full overflow-y-auto p-4 sm:p-6">
                  <div className="mx-auto max-w-2xl">
                    <ProfilePanel onClose={() => setShowProfile(false)} />
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col">
                  {isSignedIn && pendingAssignProject && pendingAssignChatId === activeChatId && (
                    <div className="border-b border-[#E3DDD3] bg-[#FEF4D8] px-4 py-2.5 text-xs text-[#1C1E26]">
                      <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2">
                        <span>
                          Created <strong>{pendingAssignProject.name}</strong>. Move this chat into{" "}
                          <strong>{pendingAssignProject.name}</strong>?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={confirmingNewProjAssign}
                            onClick={handleConfirmNewProjectAssign}
                            className="rounded-lg bg-[#C24926] px-3 py-1 text-xs font-semibold text-white hover:bg-[#A93715] disabled:opacity-50"
                          >
                            {confirmingNewProjAssign ? "Moving..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            disabled={confirmingNewProjAssign}
                            onClick={() => {
                              setPendingAssignChatId(null);
                              setPendingAssignProject(null);
                            }}
                            className="rounded-lg border border-[#E3DDD3] bg-white px-2.5 py-1 text-xs font-medium text-[#525666] hover:bg-[#F5F1EA]"
                          >
                            Not now
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="min-h-0 flex-1">
                    <ChatPanel
                      projectId={activeProjectId}
                      projectType={projectType}
                      availableProjects={projects}
                      onProjectTypeChange={setProjectType}
                      onActionSelect={(tab) => {
                        setActiveTab(tab);
                        if (typeof window !== "undefined" && window.innerWidth < 1024) {
                          setMobilePanelOpen(true);
                        }
                      }}
                      onChatAssigned={handleChatAssigned}
                      onRequestNewProject={(chatId) => {
                        setPendingAssignChatId(chatId);
                        setPendingAssignProject(null);
                        setShowNewProjectForm(true);
                        setActionError(null);
                        if (typeof window !== "undefined" && window.innerWidth < 1024) {
                          setMobileMenuOpen(true);
                        }
                      }}
                    />
                  </div>
                </div>
              )}
            </main>

            <aside className="hidden w-[390px] shrink-0 border-l border-[#E3DDD3] bg-[#F5F1EA] xl:w-[440px] lg:block">
              {rightPanelContent}
            </aside>
          </div>
        </div>

        {/* Mobile full-screen right panel */}
        {mobilePanelOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">{rightPanelContent}</div>
        )}
      </div>
    </WorkspaceProvider>
  );
}
