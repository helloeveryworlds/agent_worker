import { useState, useCallback, useRef, useEffect } from "react";
import { toast } from "sonner";
import Header from "@/components/Header";
import ChatPanel from "@/components/ChatPanel";
import TerminalPanel, { type StreamLog } from "@/components/TerminalPanel";
import PreviewPanel from "@/components/PreviewPanel";
import FileExplorer, { type FileMap } from "@/components/FileExplorer";
import CodeViewer from "@/components/CodeViewer";
import ProjectsDrawer from "@/components/ProjectsDrawer";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { authApi } from "@/lib/auth";
import { speakText } from "@/lib/tts";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  plan?: string[];
}

interface ProjectInfo {
  id: number;
  title: string;
  status: string;
}

// ---------- SSE Event Types ----------
interface TerminalLogEvent {
  type: "terminal_log";
  content: string;
  log_type: string;
  timestamp: string;
}

interface FileChangeEvent {
  type: "file_change";
  action: "create" | "update";
  path: string;
  content: string;
  timestamp: string;
}

interface ServerStatusEvent {
  type: "server_status";
  status: string;
  port: number;
  url: string;
  timestamp: string;
}

interface BuildCompleteEvent {
  type: "build_complete";
  project_id: number;
  preview_url: string;
  timestamp: string;
}

interface BuildErrorEvent {
  type: "build_error";
  message: string;
  timestamp: string;
}

interface PlanUpdateEvent {
  type: "plan_update";
  plan: string[];
  timestamp: string;
}

interface UsageGuideEvent {
  type: "usage_guide";
  guide: string;
  test_passed: boolean;
  sample_added: boolean;
  timestamp: string;
}

type SSEEvent =
  | TerminalLogEvent
  | FileChangeEvent
  | ServerStatusEvent
  | BuildCompleteEvent
  | BuildErrorEvent
  | PlanUpdateEvent
  | UsageGuideEvent;

// ---------- Helper: Get auth token from localStorage ----------
function getAuthToken(): string | null {
  // The web-sdk stores the token in localStorage under key "token"
  const token = localStorage.getItem("token");
  return token;
}

export default function BuilderPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [logs, setLogs] = useState<StreamLog[]>([]);
  const [isBuilding, setIsBuilding] = useState(false);
  const [currentProject, setCurrentProject] = useState<ProjectInfo | null>(
    null
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [projectCount, setProjectCount] = useState(0);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<{ projectId: number; plan: string[]; title: string } | null>(null);
  const [isPlanLoading, setIsPlanLoading] = useState(false);
  const [projects, setProjects] = useState<any[]>([]);
  const [projectsDrawerOpen, setProjectsDrawerOpen] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);

  // IDE state
  const [fileTree, setFileTree] = useState<FileMap>({});
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const logIdRef = useRef(0);

  // Check auth on mount
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const user = await authApi.getCurrentUser();
        if (user?.id) {
          setIsLoggedIn(true);
          try {
            const list = await authApi.apiGet("/api/v1/builder/projects", { limit: 100 });
            if (Array.isArray(list)) {
              setProjects(list);
              setProjectCount(list.length);
            }
          } catch {
            // ignore
          }
        }
      } catch {
        // Not logged in
      } finally {
        setIsCheckingAuth(false);
      }
    };
    checkAuth();
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim()) return;
    setLoginLoading(true);
    try {
      await authApi.emailLogin(loginEmail.trim());
      setIsLoggedIn(true);
      try {
        const projects = await authApi.apiGet("/api/v1/builder/projects", { limit: 100 });
        setProjectCount(Array.isArray(projects) ? projects.length : 0);
      } catch {
        // ignore
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.message || "Login failed");
    } finally {
      setLoginLoading(false);
    }
  };

  const addLog = useCallback(
    (content: string, log_type: string, timestamp: string) => {
      const id = `log-${logIdRef.current++}`;
      setLogs((prev) => [...prev, { id, content, log_type, timestamp }]);
    },
    []
  );

  /**
   * Connect to the SSE stream and process events in real-time.
   */
  const connectSSE = useCallback(
    async (projectId: number, updatePrompt?: string) => {
      const token = getAuthToken();
      if (!token) {
        toast.error("Authentication token not found. Please log in again.");
        return;
      }

      // Abort any existing stream
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const baseUrl = window.location.origin;
      let url = `${baseUrl}/api/v1/builder/stream/${projectId}?token=${encodeURIComponent(token)}`;
      if (updatePrompt) {
        url += `&update_prompt=${encodeURIComponent(updatePrompt)}`;
      }

      try {
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "text/event-stream" },
        });

        if (!response.ok) {
          throw new Error(`SSE connection failed: ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error("No response body");

        const decoder = new TextDecoder();
        let buffer = "";

        setIsStreaming(true);

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // Parse SSE events from buffer
          const lines = buffer.split("\n");
          buffer = lines.pop() || ""; // Keep incomplete line in buffer

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              const jsonStr = line.slice(6).trim();
              if (!jsonStr) continue;

              try {
                const event: SSEEvent = JSON.parse(jsonStr);
                handleSSEEvent(event, projectId);
              } catch {
                // Skip malformed JSON
              }
            }
          }
        }
      } catch (err: any) {
        if (err.name === "AbortError") return; // Normal abort
        console.error("SSE error:", err);
        addLog(`❌ Stream error: ${err.message}`, "error", new Date().toISOString());
      } finally {
        setIsStreaming(false);
        setIsBuilding(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleSSEEvent = useCallback(
    (event: SSEEvent, projectId: number) => {
      switch (event.type) {
        case "terminal_log":
          addLog(event.content, event.log_type, event.timestamp);
          break;

        case "file_change":
          setFileTree((prev) => ({
            ...prev,
            [event.path]: event.content,
          }));
          // Auto-select the first file or the main file
          if (
            event.path === "public/index.html" ||
            event.path === "index.html"
          ) {
            setActiveFilePath(event.path);
          } else {
            setActiveFilePath((prev) => prev || event.path);
          }
          break;

        case "server_status":
          addLog(
            `🖥️  Server ${event.status} on port ${event.port}`,
            "success",
            event.timestamp
          );
          break;

        case "build_complete": {
          const previewUrl = event.preview_url.startsWith("http")
            ? event.preview_url
            : `${window.location.origin}${event.preview_url}`;
          setPreviewUrl(previewUrl);
          setPreviewKey((k) => k + 1);

          // Check if this was an iteration (project was already "completed")
          let wasIteration = false;
          setCurrentProject((prev) => {
            wasIteration = prev?.status === "completed";
            return prev ? { ...prev, status: "completed" } : null;
          });

          // Only bump count for brand-new builds
          if (!wasIteration) {
            setProjectCount((prev) => prev + 1);
          }

          // Refresh projects list
          authApi.apiGet("/api/v1/builder/projects", { limit: 100 })
            .then((list) => { if (Array.isArray(list)) setProjects(list); })
            .catch(() => {});

          const doneMsg: ChatMessage = {
            id: `done-${Date.now()}`,
            role: "assistant",
            content: wasIteration
              ? "✅ Changes applied! The preview has been updated."
              : "🎉 Your app is ready! Check the live preview. You can keep chatting to make changes.",
            timestamp: new Date(),
          };
          setMessages((prev) => [...prev, doneMsg]);
          break;
        }

        case "plan_update": {
          const planMsg: ChatMessage = {
            id: `plan-${Date.now()}`,
            role: "assistant",
            content: "Here's my plan:",
            plan: event.plan,
            timestamp: new Date(),
          };
          setMessages((prev) => [...prev, planMsg]);
          break;
        }

        case "build_error": {
          setCurrentProject((prev) => {
            // If this was an iteration (update on a completed project),
            // keep status as "completed" so the user can retry immediately
            if (prev?.status === "completed") return prev;
            return prev ? { ...prev, status: "failed" } : null;
          });
          const errMsg: ChatMessage = {
            id: `err-${Date.now()}`,
            role: "assistant",
            content: `❌ ${event.message}. Try again or rephrase your request.`,
            timestamp: new Date(),
          };
          setMessages((prev) => [...prev, errMsg]);
          toast.error("Update failed — you can try again.");
          break;
        }

        case "usage_guide": {
          const status = event.test_passed ? "✅" : "⚠️";
          const sampleNote = event.sample_added
            ? "\n\n_Sample data has been pre-loaded so you can see it working right away._"
            : "";
          const guideMsg: ChatMessage = {
            id: `guide-${Date.now()}`,
            role: "assistant",
            content: `${status} **How to use your app:**\n\n${event.guide}${sampleNote}`,
            timestamp: new Date(),
          };
          setMessages((prev) => [...prev, guideMsg]);
          speakText(event.guide);
          break;
        }
      }
    },
    [addLog]
  );

  const handleStopBuild = useCallback(() => {
    abortRef.current?.abort();
    setIsBuilding(false);
    setIsStreaming(false);
    setCurrentProject((prev) => {
      const isIter = prev?.status === "completed";
      setMessages((old) => [
        ...old,
        {
          id: `stop-${Date.now()}`,
          role: "assistant" as const,
          content: isIter
            ? "⏹️ Update cancelled. You can try a different change."
            : "⏹️ Build stopped.",
          timestamp: new Date(),
        },
      ]);
      return prev; // keep status unchanged
    });
  }, []);

  const handleNewProject = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setLogs([]);
    setFileTree({});
    setActiveFilePath(null);
    setPreviewUrl(null);
    setCurrentProject(null);
    setPendingPlan(null);
    setIsBuilding(false);
    setIsPlanLoading(false);
    setIsStreaming(false);
    logIdRef.current = 0;
  }, []);

  const handleStartBuild = useCallback(
    async (projectId: number, plan: string[]) => {
      // Save the (possibly edited) plan, then start SSE stream
      try {
        await authApi.apiPatch(`/api/v1/builder/projects/${projectId}/plan`, { plan });
      } catch {
        // Best-effort — stream will use the plan already in DB
      }
      setPendingPlan(null);
      setIsBuilding(true);
      setLogs([]);
      setFileTree({});
      setActiveFilePath(null);
      setPreviewUrl(null);
      logIdRef.current = 0;
      connectSSE(projectId);
    },
    [connectSSE]
  );

  const handleSubmitPrompt = useCallback(
    async (prompt: string) => {
      if (!isLoggedIn) {
        toast.error("Please log in first to start building.");
        return;
      }

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: prompt,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, userMsg]);

      // ── Iteration mode: existing completed project → apply update ──────────
      if (currentProject && currentProject.status === "completed") {
        setIsBuilding(true);
        setIsStreaming(false);
        setLogs([]);
        logIdRef.current = 0;
        connectSSE(currentProject.id, prompt);
        return;
      }

      // ── New project mode: generate plan first ───────────────────────────────
      setIsPlanLoading(true);
      try {
        const result = await authApi.apiPost("/api/v1/builder/plan", { prompt });
        if (!result?.project_id) throw new Error("Failed to generate plan");

        setCurrentProject({ id: result.project_id, title: result.title, status: "planning" });
        setPendingPlan({ projectId: result.project_id, plan: result.plan, title: result.title });
      } catch (err: any) {
        const errorMsg =
          err?.response?.data?.detail || err?.message || "Something went wrong";
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant" as const,
            content: `❌ Failed to start build: ${errorMsg}`,
            timestamp: new Date(),
          },
        ]);
        toast.error("Failed to start build.");
      } finally {
        setIsPlanLoading(false);
      }
    },
    [isLoggedIn, currentProject, connectSSE]
  );

  // Get active file content
  const activeFileContent = activeFilePath
    ? fileTree[activeFilePath] || ""
    : "";

  if (isCheckingAuth) {
    return (
      <div className="h-screen bg-[#0A0B0F] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
          <p className="text-sm text-slate-400">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="h-screen bg-[#0A0B0F] flex flex-col">
        <Header projectCount={0} isLoggedIn={false} />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center max-w-md px-6">
            <div
              className="w-full h-48 rounded-2xl bg-cover bg-center mb-8 opacity-80"
              style={{
                backgroundImage: `url(https://mgx-backend-cdn.metadl.com/generate/images/1048702/2026-03-21/63633870-f6c0-4ec6-aaf8-dd5b099a8545.png)`,
              }}
            />
            <h2 className="text-3xl font-bold text-white mb-3">
              Turn Ideas Into Code
            </h2>
            <p className="text-slate-400 mb-6 leading-relaxed">
              Describe what you want to build, and our AI agents will generate a
              runnable web app in seconds — with real-time code streaming.
            </p>
            <form onSubmit={handleLogin} className="flex flex-col gap-3">
              <input
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="Enter your email"
                required
                className="px-4 py-3 rounded-xl bg-[#1A1B23] border border-[#2E3048] text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
              />
              <button
                type="submit"
                disabled={loginLoading || !loginEmail.trim()}
                className="px-8 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold rounded-xl hover:from-indigo-500 hover:to-purple-500 transition-all duration-200 shadow-lg shadow-indigo-500/25 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loginLoading ? "Signing in..." : "Sign In to Get Started"}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const handleDeleteProject = async (projectId: number) => {
    try {
      await authApi.apiDelete(`/api/v1/builder/projects/${projectId}`);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (currentProject?.id === projectId) {
        setCurrentProject(null);
        setPreviewUrl(null);
        setMessages([]);
        setLogs([]);
      }
      toast.success("Project deleted");
    } catch {
      toast.error("Failed to delete project");
    }
  };

  const handleOpenProject = async (projectId: number) => {
    try {
      // Resume container + fetch full project detail + logs in parallel
      const [resumeRes, detail, logsRes] = await Promise.all([
        authApi.apiPost(`/api/v1/builder/projects/${projectId}/resume`, {}),
        authApi.apiGet(`/api/v1/builder/projects/${projectId}`),
        authApi.apiGet(`/api/v1/builder/logs/${projectId}`, { skip: 0, limit: 200 }),
      ]);

      // Restore preview
      if (resumeRes?.preview_url) {
        const url = resumeRes.preview_url.startsWith("http")
          ? resumeRes.preview_url
          : `${window.location.origin}${resumeRes.preview_url}`;
        setPreviewUrl(url);
        setPreviewKey((k) => k + 1);
      }

      // Restore project info
      if (detail) {
        setCurrentProject({ id: detail.id, title: detail.title, status: detail.status });

        // Restore file tree from generated code
        if (detail.generated_code) {
          setFileTree({ "public/index.html": detail.generated_code });
          setActiveFilePath("public/index.html");
        }
      }

      // Restore terminal logs
      if (logsRes?.items?.length) {
        logIdRef.current = 0;
        const restored: import("@/components/TerminalPanel").StreamLog[] = logsRes.items.map(
          (l: { message: string; log_type: string }) => ({
            id: `log-${logIdRef.current++}`,
            content: l.message,
            type: (l.log_type as "info" | "success" | "error" | "warning" | "system") ?? "info",
          })
        );
        setLogs(restored);
      } else {
        setLogs([]);
      }

      // Add a resume message in chat
      setMessages((prev) => [
        ...prev,
        {
          id: `resume-${Date.now()}`,
          role: "assistant" as const,
          content: `📂 **${detail?.title ?? "Project"}** resumed. Preview is ready.`,
          timestamp: new Date(),
        },
      ]);
    } catch {
      toast.error("Failed to open project preview");
    }
  };

  return (
    <div className="h-screen bg-[#0A0B0F] flex flex-col overflow-hidden">
      <Header
        projectCount={projectCount}
        isLoggedIn={isLoggedIn}
        onOpenProjects={() => setProjectsDrawerOpen(true)}
      />
      <ProjectsDrawer
        open={projectsDrawerOpen}
        onOpenChange={setProjectsDrawerOpen}
        projects={projects}
        onOpenProject={handleOpenProject}
        onDeleteProject={handleDeleteProject}
      />

      <div className="flex-1 min-h-0">
        <ResizablePanelGroup direction="horizontal">
          {/* Left: Chat */}
          <ResizablePanel defaultSize={22} minSize={18} maxSize={35}>
            <ChatPanel
              onSubmitPrompt={handleSubmitPrompt}
              isBuilding={isBuilding}
              isPlanLoading={isPlanLoading}
              messages={messages}
              pendingPlan={pendingPlan}
              onStartBuild={handleStartBuild}
              onStopBuild={handleStopBuild}
              onNewProject={handleNewProject}
              hasActiveProject={!!currentProject}
              isIterating={!!currentProject && currentProject.status === "completed"}
            />
          </ResizablePanel>

          <ResizableHandle className="w-[1px] bg-[#1E2030] hover:bg-indigo-500/50 transition-colors" />

          {/* Middle: File Explorer + Code Viewer */}
          <ResizablePanel defaultSize={43} minSize={30}>
            <ResizablePanelGroup direction="horizontal">
              {/* File Explorer Sidebar */}
              <ResizablePanel defaultSize={28} minSize={15} maxSize={40}>
                <FileExplorer
                  files={fileTree}
                  activeFilePath={activeFilePath}
                  onFileSelect={setActiveFilePath}
                />
              </ResizablePanel>

              <ResizableHandle className="w-[1px] bg-[#1E2030] hover:bg-indigo-500/50 transition-colors" />

              {/* Code Viewer */}
              <ResizablePanel defaultSize={72}>
                <ResizablePanelGroup direction="vertical">
                  {/* Top: Code */}
                  <ResizablePanel defaultSize={60} minSize={30}>
                    <CodeViewer
                      filePath={activeFilePath}
                      content={activeFileContent}
                      isStreaming={isStreaming && activeFilePath === "public/index.html"}
                    />
                  </ResizablePanel>

                  <ResizableHandle className="h-[1px] bg-[#1E2030] hover:bg-indigo-500/50 transition-colors" />

                  {/* Bottom: Terminal */}
                  <ResizablePanel defaultSize={40} minSize={20}>
                    <TerminalPanel logs={logs} isBuilding={isBuilding} />
                  </ResizablePanel>
                </ResizablePanelGroup>
              </ResizablePanel>
            </ResizablePanelGroup>
          </ResizablePanel>

          <ResizableHandle className="w-[1px] bg-[#1E2030] hover:bg-indigo-500/50 transition-colors" />

          {/* Right: Preview */}
          <ResizablePanel defaultSize={35} minSize={20}>
            <PreviewPanel
              previewUrl={previewUrl}
              isBuilding={isBuilding}
              projectStatus={currentProject?.status || "idle"}
              previewKey={previewKey}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  );
}