import { useState, useRef, useEffect } from "react";
import {
  Send, Bot, User, Loader2, Rocket, ListChecks,
  Pencil, Plus, Trash2, Check, Play, Square, PlusCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  plan?: string[];
}

interface PendingPlan {
  projectId: number;
  plan: string[];
  title: string;
}

interface ChatPanelProps {
  onSubmitPrompt: (prompt: string) => void;
  isBuilding: boolean;
  isPlanLoading?: boolean;
  messages: ChatMessage[];
  pendingPlan?: PendingPlan | null;
  onStartBuild?: (projectId: number, plan: string[]) => void;
  onStopBuild?: () => void;
  onNewProject?: () => void;
  hasActiveProject?: boolean;
  isIterating?: boolean;
}

const EXAMPLE_PROMPTS = [
  "A beautiful todo app with drag-and-drop",
  "A real-time weather dashboard",
  "A 2048 puzzle game",
  "A markdown editor with live preview",
];

// ── Editable plan component ──────────────────────────────────────────────────
function PlanEditor({
  pending,
  onStartBuild,
}: {
  pending: PendingPlan;
  onStartBuild: (projectId: number, plan: string[]) => void;
}) {
  const [steps, setSteps] = useState<string[]>(pending.plan);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");

  const startEdit = (i: number) => {
    setEditingIdx(i);
    setEditValue(steps[i]);
  };

  const saveEdit = () => {
    if (editingIdx === null) return;
    const updated = [...steps];
    updated[editingIdx] = editValue.trim() || steps[editingIdx];
    setSteps(updated);
    setEditingIdx(null);
  };

  const removeStep = (i: number) => setSteps(steps.filter((_, idx) => idx !== i));

  const addStep = () => {
    setSteps([...steps, "New step"]);
    setEditingIdx(steps.length);
    setEditValue("New step");
  };

  return (
    <div className="bg-[#12131A] border border-indigo-500/30 rounded-xl px-3.5 py-3 max-w-[90%]">
      <div className="flex items-center gap-1.5 mb-3 text-indigo-400 font-medium text-sm">
        <ListChecks className="w-3.5 h-3.5" />
        <span>Build plan for "{pending.title.slice(0, 40)}{pending.title.length > 40 ? "…" : ""}"</span>
      </div>

      <ol className="space-y-1.5 mb-3">
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className="mt-1 w-4 h-4 rounded-full bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shrink-0 text-[10px] font-bold text-indigo-400">
              {i + 1}
            </span>
            {editingIdx === i ? (
              <div className="flex-1 flex gap-1">
                <input
                  autoFocus
                  className="flex-1 text-xs bg-[#1A1B23] border border-indigo-500/50 rounded px-2 py-1 text-white outline-none"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && saveEdit()}
                />
                <button onClick={saveEdit} className="text-emerald-400 hover:text-emerald-300 p-1">
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex-1 flex items-start justify-between gap-1 group">
                <span className="text-xs text-slate-300 leading-relaxed">{step}</span>
                <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <button onClick={() => startEdit(i)} className="text-slate-500 hover:text-indigo-400 p-0.5">
                    <Pencil className="w-3 h-3" />
                  </button>
                  {steps.length > 1 && (
                    <button onClick={() => removeStep(i)} className="text-slate-500 hover:text-red-400 p-0.5">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>

      <div className="flex items-center gap-2">
        <button
          onClick={addStep}
          className="flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-400 transition-colors"
        >
          <Plus className="w-3 h-3" /> Add step
        </button>
        <div className="flex-1" />
        <button
          onClick={() => onStartBuild(pending.projectId, steps)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg transition-colors"
        >
          <Play className="w-3 h-3" />
          Start Build
        </button>
      </div>
    </div>
  );
}

// ── Main ChatPanel ────────────────────────────────────────────────────────────
export default function ChatPanel({
  onSubmitPrompt,
  isBuilding,
  isPlanLoading = false,
  messages,
  pendingPlan,
  onStartBuild,
  onStopBuild,
  onNewProject,
  hasActiveProject = false,
  isIterating = false,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, pendingPlan]);

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed || isBuilding || isPlanLoading) return;
    onSubmitPrompt(trimmed);
    setInput("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Disable input only while actively building/planning or plan is pending
  // In iteration mode (isIterating), input stays enabled between updates
  const isDisabled = isBuilding || isPlanLoading || !!pendingPlan;

  return (
    <div className="relative flex flex-col h-full bg-[#0D0E12]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#1E2030] shrink-0 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <Bot className="w-4 h-4 text-indigo-400" />
          Chat
        </h2>
        <div className="flex items-center gap-1.5">
          {isBuilding && onStopBuild && (
            <button
              onClick={onStopBuild}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 border border-red-500/30 hover:border-red-500/50 transition-colors"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          )}
          {!isBuilding && !isPlanLoading && hasActiveProject && onNewProject && (
            <button
              onClick={onNewProject}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10 border border-indigo-500/30 hover:border-indigo-500/50 transition-colors"
            >
              <PlusCircle className="w-3 h-3" />
              New
            </button>
          )}
          {pendingPlan && onNewProject && (
            <button
              onClick={onNewProject}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-500/10 border border-slate-600 hover:border-slate-500 transition-colors"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 p-4" ref={scrollRef}>
        {messages.length === 0 && !pendingPlan ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-12">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center mb-4 border border-indigo-500/20">
              <Rocket className="w-8 h-8 text-indigo-400" />
            </div>
            <h3 className="text-lg font-semibold text-white mb-2">What do you want to build?</h3>
            <p className="text-sm text-slate-400 mb-6 max-w-[280px]">
              Describe your idea and I'll generate a runnable web app in seconds.
            </p>
            <div className="flex flex-col gap-2 w-full max-w-[280px]">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => { setInput(prompt); textareaRef.current?.focus(); }}
                  className="text-left text-xs px-3 py-2 rounded-lg bg-[#12131A] border border-[#1E2030] text-slate-300 hover:border-indigo-500/50 hover:text-white transition-all duration-200"
                >
                  "{prompt}"
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {msg.role === "assistant" && (
                  <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4 text-white" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-indigo-600 text-white rounded-br-sm"
                      : "bg-[#12131A] border border-[#1E2030] text-slate-200 rounded-bl-sm"
                  }`}
                >
                  {msg.plan ? (
                    <div>
                      <div className="flex items-center gap-1.5 mb-2.5 text-indigo-400 font-medium">
                        <ListChecks className="w-3.5 h-3.5" />
                        <span>Build plan:</span>
                      </div>
                      <ol className="space-y-1.5">
                        {msg.plan.map((step, i) => (
                          <li key={i} className="flex items-start gap-2 text-slate-300">
                            <span className="mt-0.5 w-4 h-4 rounded-full bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shrink-0 text-[10px] font-bold text-indigo-400">
                              {i + 1}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ) : (
                    msg.content
                  )}
                </div>
                {msg.role === "user" && (
                  <div className="w-7 h-7 rounded-lg bg-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4 text-slate-300" />
                  </div>
                )}
              </div>
            ))}

            {/* Pending plan — editable before build starts */}
            {pendingPlan && onStartBuild && (
              <div className="flex gap-3 justify-start">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4 text-white" />
                </div>
                <PlanEditor pending={pendingPlan} onStartBuild={onStartBuild} />
              </div>
            )}

            {/* Building indicator */}
            {isBuilding && (
              <div className="flex gap-3">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 text-white" />
                </div>
                <div className="bg-[#12131A] border border-[#1E2030] px-3.5 py-2.5 rounded-xl rounded-bl-sm">
                  <div className="flex items-center gap-2 text-sm text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                    Building your app...
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      {/* Input */}
      <div className="p-4 border-t border-[#1E2030] shrink-0">
        {isPlanLoading && (
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
            Generating plan...
          </div>
        )}
        {pendingPlan && (
          <p className="text-xs text-amber-400/80 mb-2">
            ✏️ Review and edit the plan, then click <strong>Start Build</strong>
          </p>
        )}
        {isIterating && !isBuilding && !pendingPlan && (
          <p className="text-xs text-indigo-400/70 mb-2">
            💬 Describe a change to update the app
          </p>
        )}
        <div className="flex gap-2">
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isBuilding
                ? "Applying changes..."
                : isIterating
                ? "e.g. Change the background to blue, add a delete button..."
                : isPlanLoading
                ? "Generating plan..."
                : "Describe what you want to build..."
            }
            className="min-h-[44px] max-h-[120px] resize-none bg-[#12131A] border-[#1E2030] text-white placeholder:text-slate-500 focus-visible:ring-indigo-500/50 text-sm"
            disabled={isDisabled}
          />
          <Button
            onClick={handleSubmit}
            disabled={!input.trim() || isDisabled}
            size="icon"
            className="h-[44px] w-[44px] bg-indigo-600 hover:bg-indigo-500 shrink-0 disabled:opacity-30"
          >
            {isBuilding || isPlanLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
