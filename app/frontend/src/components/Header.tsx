import { useState } from "react";
import { Bot, Sparkles, KeyRound, Layers } from "lucide-react";
import ApiKeyDialog from "./ApiKeyDialog";

interface HeaderProps {
  projectCount: number;
  isLoggedIn?: boolean;
  onOpenProjects?: () => void;
}

export default function Header({
  projectCount,
  isLoggedIn = false,
  onOpenProjects,
}: HeaderProps) {
  const [apiKeyOpen, setApiKeyOpen] = useState(false);

  return (
    <>
      <header className="h-14 border-b border-[#1E2030] bg-[#0D0E12]/80 backdrop-blur-sm flex items-center justify-between px-6 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-lg font-bold text-white tracking-tight">
            AI Software Engineer
          </h1>
          <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 font-medium border border-indigo-500/30">
            MVP
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 mr-2">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Powered by GPT</span>
          </div>
          {isLoggedIn && onOpenProjects && (
            <button
              onClick={onOpenProjects}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-indigo-500/10 transition-colors"
            >
              <Layers className="w-4 h-4" />
              <span className="text-xs">Projects</span>
              {projectCount > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 bg-indigo-500/20 text-indigo-400 rounded-full font-medium">
                  {projectCount}
                </span>
              )}
            </button>
          )}
          {isLoggedIn && (
            <button
              onClick={() => setApiKeyOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-indigo-500/10 transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              <span className="text-xs">API Key</span>
            </button>
          )}
        </div>
      </header>

      <ApiKeyDialog open={apiKeyOpen} onOpenChange={setApiKeyOpen} />
    </>
  );
}
